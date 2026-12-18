// UT-BK: 백업 만들기·검사·복구 (R-12, NFR-04, DATA_MODEL §6, TC-13·TC-14)
import { afterAll, describe, expect, it } from 'vitest'
import { openIdbRepository, type IdbRepository } from '../../src/data/idbRepository'
import type { Repository } from '../../src/data/repository'
import { backupFileName, backupStatus, canonicalJson, checksumInput } from '../../src/domain/backup'
import { sha256Hex } from '../../src/domain/sha256'
import type { Snapshot } from '../../src/domain/types'
import { emptyCaseForm, emptyDeadlineForm, emptyRegistrationExtras } from '../../src/domain/validation'
import { addAttachments, deleteAttachment, prepareFile, type PreparedFile } from '../../src/services/attachmentService'
import { RestoreBlockedError, createBackup, inspectBackup, markBackedUp, restoreBackup, type BackupInspection } from '../../src/services/backupService'
import { changeCaseStatus, createCase, deleteCase } from '../../src/services/caseService'
import { createDeadline, reopenDeadline, resolveDeadline } from '../../src/services/deadlineService'
import { createProduct, deleteProduct, registerProduct, updateProduct } from '../../src/services/productService'
import { addRecord } from '../../src/services/recordService'
import { HEAD, fakeFile } from './fileFixtures'
import { NOW, TODAY, ctxOf, form, freshRepo, snapshotOf } from './helpers'

let dbCounter = 0
/** 워크스페이스가 없는 새 저장소 (다른 브라우저·새 프로필의 첫 화면) */
const emptyRepo = () => openIdbRepository(`afterbuy-bk-${process.pid}-${++dbCounter}`)

async function file(name: string, head: Uint8Array, extra: number): Promise<PreparedFile> {
  const r = await prepareFile(fakeFile(name, head, extra))
  if (!r.ok) throw new Error(r.reason)
  return r.file
}

/** 서비스로 만든, 여러 기능을 거친 데이터 (삭제·되돌리기 뒤의 상태 포함) */
async function richRepo(): Promise<IdbRepository> {
  const repo = await freshRepo()
  const c = () => ctxOf(repo)
  const receipt = await file('영수증.png', HEAD.png, 300)
  const a = await registerProduct(
    await c(),
    form({ name: '무선 이어폰', purchaseDate: '2026-12-01', purchasePrice: '159000', description: '왼쪽 유닛 "소리" 끊김\n두 번째 줄' }),
    { ...emptyRegistrationExtras(), returnDueDate: '2026-12-15', warrantyStartDate: '2026-12-01', warrantyEndDate: '2027-11-30' },
    { files: [receipt], kind: 'RECEIPT' },
  )
  const repair = await createCase(await c(), a.id, { ...emptyCaseForm('REPAIR', TODAY), title: '소리 끊김 수리', referenceNumber: 'AS-1234' })
  await changeCaseStatus(await c(), repair.id, { status: 'IN_PROGRESS', date: TODAY, note: '센터 입고', cost: '' }, { attach: { files: [await file('수리 접수증.pdf', HEAD.pdf, 60000)], kind: 'REPAIR_DOC' } })
  await addRecord(await c(), { productId: a.id, caseId: repair.id }, { date: TODAY, text: '상담 내용\n다음 주 연락' }, { files: [await file('상담 사진.jpg', HEAD.jpeg, 500)], kind: 'PHOTO' })
  await createDeadline(await c(), a.id, { ...emptyDeadlineForm('CUSTOM_REMINDER'), title: '수리품 찾기', dueDate: '2026-12-24' }, { caseId: repair.id })
  const filter = await createDeadline(await c(), a.id, { ...emptyDeadlineForm('MAINTENANCE'), title: '이어팁 교체', dueDate: '2026-12-20', repeatEvery: '6', repeatUnit: 'MONTH' })
  await resolveDeadline(await c(), filter.id, { status: 'DONE', date: TODAY, cost: '12,000', nextDueDate: '2027-06-16' })
  await reopenDeadline(await c(), filter.id)
  await resolveDeadline(await c(), filter.id, { status: 'DONE', date: TODAY, nextDueDate: '2027-06-16' })

  const b = await createProduct(await c(), form({ name: '공기청정기', purchaseDate: '2026-06-01' }))
  const [first] = await addAttachments(await c(), { productId: b.id }, [await file('설명서.pdf', HEAD.pdf, 900), await file('보증서.png', HEAD.png, 700)], { kind: 'MANUAL' })
  await deleteAttachment(await c(), first!.id)
  await addRecord(await c(), { productId: b.id }, { date: '2026-12-10', text: '필터 냄새' }, { files: [await file('필터.webp', HEAD.webp, 400)], kind: 'PHOTO' })

  const d = await createProduct(await c(), form({ name: '전자레인지' }))
  const inquiry = await createCase(await c(), d.id, { ...emptyCaseForm('INQUIRY', TODAY), title: '문의' })
  await addAttachments(await c(), { productId: d.id, caseId: inquiry.id }, [await file('문의 답변.txt', HEAD.text, 30)], { kind: 'OTHER' })
  await deleteCase(await c(), inquiry.id)

  const gone = await createProduct(await c(), form({ name: '지운 물건' }))
  await addAttachments(await c(), { productId: gone.id }, [await file('지운.png', HEAD.png, 100)], { kind: 'RECEIPT' })
  await deleteProduct(await c(), gone.id)
  return repo
}

const sortById = <T extends { id: string }>(xs: T[]) => [...xs].sort((x, y) => x.id.localeCompare(y.id))
function recordsOf(s: Snapshot) {
  return {
    products: sortById(s.products),
    deadlines: sortById(s.deadlines),
    cases: sortById(s.cases),
    events: sortById(s.events),
    attachments: sortById(s.attachments),
  }
}

async function fileBytes(repo: Repository, s: Snapshot): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const a of s.attachments) {
    const blob = await repo.getFile(a.fileRef)
    out[a.id] = blob ? await sha256Hex(new Uint8Array(await blob.arrayBuffer())) : 'missing'
  }
  return out
}

async function backupOf(repo: Repository) {
  const r = await createBackup(repo, NOW)
  const text = await r.blob.text()
  return { ...r, text, doc: JSON.parse(text) as BackupDoc }
}

interface BackupDoc {
  format: string
  version: number
  counts: Record<string, number>
  checksum: { value: string }
  data: Record<string, Record<string, unknown>[]>
  [k: string]: unknown
}

/** 내용을 고친 뒤 개수·체크섬을 다시 계산한다 (체크섬은 맞지만 내용에 문제가 있는 파일) */
async function resealed(doc: BackupDoc): Promise<Blob> {
  for (const [k, list] of Object.entries(doc.data)) (doc.counts as Record<string, number>)[k] = list.length
  doc.checksum.value = await sha256Hex(checksumInput(doc.data as never))
  return new Blob([JSON.stringify(doc)])
}

async function inspected(blob: Blob, options = {}): Promise<BackupInspection> {
  const r = await inspectBackup(Object.assign(blob, { name: 'backup.json' }), options)
  if (!r.ok) throw new Error(`${r.fatal.code}: ${r.fatal.message}`)
  return r.inspection
}

async function fatalOf(blob: Blob, options = {}) {
  const r = await inspectBackup(blob, options)
  return r.ok ? null : r.fatal
}

describe('UT-BK-01 백업 만들기와 검사', () => {
  it('여러 기능을 거친 데이터의 백업은 문제없이 검사를 통과하고, 개수·체크섬·파일이 맞다', async () => {
    const repo = await richRepo()
    const snap = await repo.loadSnapshot()
    const { doc, counts, damagedFiles } = await backupOf(repo)
    expect(doc).toMatchObject({ format: 'afterbuy-backup', version: 1, schemaVersion: 1, exportedAt: NOW, workspace: { name: '테스트' } })
    expect(counts).toMatchObject({ products: 3, cases: snap.cases.length, events: snap.events.length, attachments: snap.attachments.length, files: snap.attachments.length })
    expect(damagedFiles).toBe(0)
    expect(doc.checksum.value).toBe(await sha256Hex(checksumInput(doc.data as never)))
    // 파일 내용은 base64로, 원본과 같은 SHA-256
    for (const f of doc.data.files!) expect(await sha256Hex(Uint8Array.from(atob(f.base64 as string), (ch) => ch.charCodeAt(0)))).toBe(f.sha256)

    const ins = await inspected(new Blob([JSON.stringify(doc)]))
    expect(ins.problems).toEqual([])
    expect(ins.hasErrors).toBe(false)
    expect(ins.restorableCounts).toEqual(counts)
    expect(recordsOf(snapshotOf(ins.restorable))).toEqual(recordsOf(snap))
    repo.close()
  })

  it('들여쓰기·키 순서를 바꿔 다시 저장한 파일도 같은 체크섬으로 확인된다', async () => {
    const repo = await richRepo()
    const { doc } = await backupOf(repo)
    const reverseKeys = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(reverseKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverseKeys(x)])) : v
    const ins = await inspected(new Blob([JSON.stringify(reverseKeys(doc), null, 4)]))
    expect(ins.problems).toEqual([])
    repo.close()
  })

  it('긴 파일 내용은 따로 떼어 읽고, \\/ 이스케이프가 있어도 같은 파일로 복원한다', async () => {
    const repo = await richRepo()
    const { text, doc } = await backupOf(repo)
    const escaped = text.replace(/\//g, '\\/')
    const ins = await inspected(new Blob([escaped]), { scan: { threshold: 64 } })
    expect(ins.problems).toEqual([])
    expect(ins.files.size).toBe(doc.data.files!.length)
    for (const f of doc.data.files!) {
      const blob = ins.files.get(f.id as string)!
      expect(await sha256Hex(new Uint8Array(await blob.arrayBuffer()))).toBe(f.sha256)
    }
    repo.close()
  })

  it('다른 프로그램이 파일 내용(base64)을 모두 \\uXXXX로 바꿔 저장해도 같은 파일로 복원한다', async () => {
    const repo = await richRepo()
    const { text, doc } = await backupOf(repo)
    const uEscape = (b64: string) => Array.from(b64, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')
    const rewritten = text.replace(/("base64":\s*")([^"]*)(")/g, (_, open: string, b64: string, close: string) => open + uEscape(b64) + close)
    expect(rewritten.length).toBeGreaterThan(text.length * 2)
    expect(JSON.parse(rewritten)).toEqual(doc)
    const ins = await inspected(new Blob([rewritten]), { scan: { threshold: 64 } })
    expect(ins.problems).toEqual([])
    expect(ins.verifiedFiles).toBe(doc.data.files!.length)
    for (const f of doc.data.files!) {
      const blob = ins.files.get(f.id as string)!
      expect(await sha256Hex(new Uint8Array(await blob.arrayBuffer()))).toBe(f.sha256)
    }
    repo.close()
  })

  it('백업 파일 이름은 지역 시각, 백업 기록은 마지막 변경을 바꾸지 않는다', async () => {
    expect(backupFileName(new Date(2026, 11, 6, 9, 5))).toBe('afterbuy-backup-20261206-0905.json')
    const repo = await richRepo()
    const before = await repo.loadSnapshot()
    await markBackedUp(repo, before.backup, '2026-12-16T05:00:00.000Z')
    const after = await repo.loadSnapshot()
    expect(after.backup.lastBackupAt).toBe('2026-12-16T05:00:00.000Z')
    expect(after.activity).toEqual(before.activity)
    repo.close()
  })
})

describe('UT-BK-02 복구: 새 브라우저(관리 공간 없음)에서 전체 복구', () => {
  it('기록·연결·파일 내용(SHA-256)이 모두 같다 (시나리오 F)', async () => {
    const repo = await richRepo()
    const snap = await repo.loadSnapshot()
    const original = await fileBytes(repo, snap)
    const { blob } = await createBackup(repo, NOW)
    const target = await emptyRepo()
    expect(await target.getWorkspace()).toBeNull()
    const ins = await inspected(blob)
    const summary = await restoreBackup(target, null, ins, { mode: 'REPLACE', allowExclusions: false, now: '2026-12-17T01:00:00.000Z', kind: 'PERSONAL' })
    expect(summary.counts.products).toBe(3)
    const restored = await target.loadSnapshot()
    expect(restored.workspace).toMatchObject({ id: snap.workspace.id, name: '테스트', kind: 'PERSONAL', createdAt: snap.workspace.createdAt })
    expect(recordsOf(restored)).toEqual(recordsOf(snap))
    expect(await fileBytes(target, restored)).toEqual(original)
    expect(Object.values(original)).not.toContain('missing')
    // 복구한 상태 = 백업 파일 내용: 백업 이후 바뀐 것 없음
    expect(restored.backup).toEqual({ lastBackupAt: '2026-12-17T01:00:00.000Z', lastRestoreAt: '2026-12-17T01:00:00.000Z' })
    expect(backupStatus(restored, '2027-02-01').changedSinceBackup).toBe(false)
    repo.close()
    target.close()
  })

  it('전체 교체는 지금 데이터를 모두 지우고 백업으로 바꾼다', async () => {
    const source = await richRepo()
    const { blob } = await createBackup(source, NOW)
    const repo = await freshRepo()
    const own = await createProduct(await ctxOf(repo), form({ name: '지금 있는 물건' }))
    await restoreBackup(repo, await repo.loadSnapshot(), await inspected(blob), { mode: 'REPLACE', allowExclusions: false, now: NOW, kind: 'PERSONAL' })
    const after = await repo.loadSnapshot()
    expect(after.products.map((p) => p.id)).not.toContain(own.id)
    expect(recordsOf(after)).toEqual(recordsOf(await source.loadSnapshot()))
    source.close()
    repo.close()
  })
})

describe('UT-BK-03 쓸 수 없는 파일은 거부한다', () => {
  it('빈 파일, 너무 큰 파일, JSON이 아닌 파일, 잘린 파일', async () => {
    const repo = await richRepo()
    const { text } = await backupOf(repo)
    expect((await fatalOf(new Blob([])))?.code).toBe('EMPTY')
    expect((await fatalOf(new Blob([text]), { maxBytes: 1000 }))?.code).toBe('TOO_LARGE')
    expect((await fatalOf(new Blob([HEAD.png as Uint8Array<ArrayBuffer>])))?.code).toBe('NOT_JSON')
    expect((await fatalOf(new Blob(['   [1, 2, 3]'])))?.code).toBe('NOT_JSON')
    // 파일 내용(base64) 중간에서 끊긴 파일
    const cut = text.slice(0, text.indexOf('"base64"') + 40)
    expect(await fatalOf(new Blob([cut]))).toMatchObject({ code: 'TRUNCATED', message: expect.stringContaining('끊겨') })
    // 따옴표 밖에서 끊긴 파일
    expect((await fatalOf(new Blob([text.slice(0, text.length - 3)])))?.code).toBe('TRUNCATED')
    repo.close()
  })

  it('다른 형식, 새 버전, 체크섬 없음, 내용 변조(체크섬 불일치)', async () => {
    const repo = await richRepo()
    const { doc } = await backupOf(repo)
    const variant = (change: (d: BackupDoc) => void) => {
      const copy = structuredClone(doc)
      change(copy)
      return new Blob([JSON.stringify(copy)])
    }
    expect((await fatalOf(variant((d) => (d.format = 'other-app'))))?.code).toBe('NOT_BACKUP')
    expect((await fatalOf(new Blob(['{"hello": "world"}'])))?.code).toBe('NOT_BACKUP')
    expect(await fatalOf(variant((d) => (d.version = 2)))).toMatchObject({ code: 'NEWER_VERSION', message: expect.stringContaining('새로운 버전') })
    expect((await fatalOf(variant((d) => delete (d as Record<string, unknown>).checksum)))?.code).toBe('BAD_HEADER')
    expect((await fatalOf(variant((d) => delete d.data.events)))?.code).toBe('BAD_HEADER')
    const tampered = await fatalOf(variant((d) => (d.data.products![0]!.name = '바꾼 이름')))
    expect(tampered).toMatchObject({ code: 'CHECKSUM', message: expect.stringContaining('체크섬 불일치') })
    // 첨부 정보(SHA-256)를 바꾸는 것도 체크섬이 잡는다
    expect((await fatalOf(variant((d) => (d.data.files![0]!.sha256 = '0'.repeat(64)))))?.code).toBe('CHECKSUM')
    repo.close()
  })
})

describe('UT-BK-04 체크섬은 맞지만 문제가 있는 항목', () => {
  it('형식 오류 물건: 그대로는 복구하지 않고, 문제 항목 제외를 고르면 딸린 항목까지 빼고 복구한다', async () => {
    const source = await richRepo()
    const { doc } = await backupOf(source)
    const bad = doc.data.products!.find((p) => p.name === '무선 이어폰')!
    bad.category = 'SPACESHIP'
    const ins = await inspected(await resealed(doc))
    expect(ins.hasErrors).toBe(true)
    expect(ins.problems[0]).toMatchObject({ code: 'SCHEMA', store: 'products', message: '물건 ‘무선 이어폰’: 카테고리 허용되지 않는 값입니다' })
    expect(ins.problems.filter((p) => p.code === 'MISSING_PRODUCT').length).toBeGreaterThan(3)

    const repo = await freshRepo()
    const own = await createProduct(await ctxOf(repo), form({ name: '그대로 있어야 할 물건' }))
    const before = await repo.loadSnapshot()
    await expect(restoreBackup(repo, before, ins, { mode: 'REPLACE', allowExclusions: false, now: NOW, kind: 'PERSONAL' })).rejects.toBeInstanceOf(RestoreBlockedError)
    expect(recordsOf(await repo.loadSnapshot())).toEqual(recordsOf(before))

    await restoreBackup(repo, before, ins, { mode: 'REPLACE', allowExclusions: true, now: NOW, kind: 'PERSONAL' })
    const after = await repo.loadSnapshot()
    expect(after.products.map((p) => p.name).sort()).toEqual(['공기청정기', '전자레인지'])
    expect(after.products.some((p) => p.id === own.id)).toBe(false)
    expect([...after.deadlines, ...after.cases, ...after.events, ...after.attachments].every((r) => r.productId !== bad.id)).toBe(true)
    expect(ins.exclusions.byStore.products).toBe(1)
    // 남은 데이터는 다시 백업해 검사해도 문제가 없다
    expect((await inspected((await createBackup(repo, NOW)).blob)).problems).toEqual([])
    source.close()
    repo.close()
  })

  it('같은 ID: 내용이 같으면 하나만(경고), 다르면 둘 다 문제', async () => {
    const repo = await richRepo()
    const { doc } = await backupOf(repo)
    const p = doc.data.products!.find((x) => x.name === '공기청정기')!
    doc.data.products!.push(structuredClone(p))
    const same = await inspected(await resealed(structuredClone(doc)))
    expect(same.hasErrors).toBe(false)
    expect(same.problems).toEqual([expect.objectContaining({ code: 'SAME_DUPLICATE', severity: 'warning' })])
    expect(same.restorable.products).toHaveLength(3)

    doc.data.products![doc.data.products!.length - 1]!.name = '다른 이름'
    const conflict = await inspected(await resealed(doc))
    expect(conflict.problems[0]).toMatchObject({ code: 'DUPLICATE', severity: 'error', store: 'products' })
    expect(conflict.restorable.products.map((x) => x.name).sort()).toEqual(['무선 이어폰', '전자레인지'])
    repo.close()
  })

  it('긴 글자(떼어 읽은 값)도 원래 값으로 검사해 형식 오류로 알린다', async () => {
    const repo = await richRepo()
    const { doc } = await backupOf(repo)
    doc.data.products!.find((p) => p.name === '공기청정기')!.description = '가'.repeat(20001)
    const ins = await inspected(await resealed(doc), { scan: { threshold: 1000 } })
    expect(ins.problems.filter((p) => p.code === 'SCHEMA')).toEqual([
      expect.objectContaining({ store: 'products', message: '물건 ‘공기청정기’: 메모·설명 20000자를 넘습니다' }),
    ])
    expect(ins.restorable.products.map((p) => p.name).sort()).toEqual(['무선 이어폰', '전자레인지'])
    repo.close()
  })

  it('머리에 적힌 개수가 실제와 다르면 경고만 하고 실제 내용을 따른다', async () => {
    const repo = await richRepo()
    const { doc } = await backupOf(repo)
    doc.counts.products = 99
    const ins = await inspected(new Blob([JSON.stringify(doc)]))
    expect(ins.hasErrors).toBe(false)
    expect(ins.problems).toEqual([expect.objectContaining({ code: 'COUNTS', severity: 'warning', message: expect.stringContaining('물건 99 → 3') })])
    expect(ins.restorableCounts.products).toBe(3)
    repo.close()
  })

  it('없는 물건을 가리키는 일정, 파일이 없는 첨부, 손상된 파일 내용, 끊긴 연결, 쓰지 않는 파일', async () => {
    const repo = await richRepo()
    const { doc } = await backupOf(repo)
    const d = doc.data
    d.deadlines![0]!.productId = 'no-such-product'
    // 파일 목록에서 하나를 뺀다 → 그 첨부는 파일 없음
    const removed = d.files!.shift()!
    const missingOwner = d.attachments!.find((a) => a.fileRef === removed.id)!
    // 다른 파일은 내용(base64)만 바꾼다 → 체크섬은 맞지만 파일별 SHA-256이 다르다
    const victim = d.files![0]!
    const victimOwner = d.attachments!.find((a) => a.fileRef === victim.id)!
    victim.base64 = btoa('x'.repeat(victim.size as number))
    // 관리 건 연결만 끊긴 기록
    const note = d.events!.find((e) => e.type === 'CASE_NOTE')!
    note.caseId = 'no-such-case'
    // 아무 첨부도 쓰지 않는 파일
    d.files!.push({ id: 'orphan', mimeType: 'text/plain', size: 2, sha256: await sha256Hex('hi'), base64: btoa('hi') })

    const ins = await inspected(await resealed(doc))
    const codes = ins.problems.map((p) => `${p.code}:${p.severity}:${p.action}`)
    expect(codes).toContain('MISSING_PRODUCT:error:excluded')
    expect(codes).toContain('MISSING_FILE:error:excluded')
    expect(codes).toContain('FILE_DAMAGED:error:excluded')
    expect(codes).toContain('BROKEN_LINK:error:unlinked')
    expect(codes).toContain('ORPHAN_FILE:warning:skipped')
    expect(ins.problems.find((p) => p.code === 'MISSING_FILE')?.id).toBe(missingOwner.id)
    expect(ins.problems.find((p) => p.code === 'FILE_DAMAGED')?.id).toBe(victimOwner.id)

    // 문제 항목 제외: 첨부는 빠지고, 그 첨부를 가리키던 기록은 연결만 풀린다(첨부 추가 기록은 제목을 고치거나 뺀다)
    const r = ins.restorable
    expect(r.attachments.map((a) => a.id)).not.toContain(missingOwner.id)
    expect(r.attachments.map((a) => a.id)).not.toContain(victimOwner.id)
    expect(r.events.find((e) => e.id === note.id)?.caseId).toBeNull()
    const ids = new Set(r.attachments.map((a) => a.id))
    expect(r.events.every((e) => e.attachmentIds.every((x) => ids.has(x)))).toBe(true)
    expect(r.events.filter((e) => e.type === 'ATTACHMENT_ADDED').every((e) => e.attachmentIds.length > 0)).toBe(true)
    expect([...ins.files.keys()].sort()).toEqual(r.attachments.map((a) => a.fileRef).sort())

    const target = await emptyRepo()
    await restoreBackup(target, null, ins, { mode: 'REPLACE', allowExclusions: true, now: NOW, kind: 'PERSONAL' })
    expect((await inspected((await createBackup(target, NOW)).blob)).problems).toEqual([])
    repo.close()
    target.close()
  })
})

describe('UT-BK-05 합치기', () => {
  it('없는 것은 더하고, 같은 것은 건너뛰고, 더 최근에 고친 쪽을 남긴다', async () => {
    const repo = await richRepo()
    const backup = await inspected((await createBackup(repo, NOW)).blob)
    const snap = await repo.loadSnapshot()
    const earphone = snap.products.find((p) => p.name === '무선 이어폰')!
    const cleaner = snap.products.find((p) => p.name === '공기청정기')!

    // 지금 데이터: 이어폰은 백업 뒤에 고치고(더 최근), 공기청정기는 지웠다
    await updateProduct(await ctxOf(repo, TODAY, '2026-12-16T09:00:00.000Z'), earphone.id, form({ name: '무선 이어폰 (수리 후)', purchaseDate: '2026-12-01' }))
    await deleteProduct(await ctxOf(repo), cleaner.id)
    const current = await repo.loadSnapshot()
    const summary = await restoreBackup(repo, current, backup, { mode: 'MERGE', allowExclusions: false, now: '2026-12-16T10:00:00.000Z', kind: 'PERSONAL' })
    const merged = await repo.loadSnapshot()
    expect(merged.products.find((p) => p.id === earphone.id)?.name).toBe('무선 이어폰 (수리 후)')
    expect(summary.merge?.products).toEqual({ added: 1, updated: 0, same: 1, keptLocal: 1 })
    // 지운 공기청정기는 기록·첨부·파일과 함께 다시 들어온다
    const back = merged.products.find((p) => p.id === cleaner.id)!
    expect(back).toBeTruthy()
    for (const a of merged.attachments.filter((x) => x.productId === cleaner.id)) {
      const blob = await repo.getFile(a.fileRef)
      expect(await sha256Hex(new Uint8Array(await blob!.arrayBuffer()))).toBe(a.sha256)
    }
    expect(merged.backup.lastRestoreAt).toBe('2026-12-16T10:00:00.000Z')
    expect(merged.backup.lastBackupAt).toBe(current.backup.lastBackupAt)
    // 합친 결과도 연결이 온전하다
    expect((await inspected((await createBackup(repo, NOW)).blob)).problems).toEqual([])
    repo.close()
  })

  it('백업 쪽이 더 최근이면 바꾸고, 이름·구매일이 같은 다른 물건은 알려 준다', async () => {
    const repo = await freshRepo()
    const p = await createProduct(await ctxOf(repo), form({ name: '노트북', purchaseDate: '2026-11-01' }))
    const other = await freshRepo()
    await createProduct(await ctxOf(other), form({ name: '노트북', purchaseDate: '2026-11-01' }))
    // other에 p를 옮겨 와서 더 최근에 고친다
    await restoreBackup(other, await other.loadSnapshot(), await inspected((await createBackup(repo, NOW)).blob), { mode: 'MERGE', allowExclusions: false, now: NOW, kind: 'PERSONAL' })
    await updateProduct(await ctxOf(other, TODAY, '2026-12-16T08:00:00.000Z'), p.id, form({ name: '노트북 (메모리 증설)', purchaseDate: '2026-11-01' }))

    const summary = await restoreBackup(repo, await repo.loadSnapshot(), await inspected((await createBackup(other, NOW)).blob), { mode: 'MERGE', allowExclusions: false, now: NOW, kind: 'PERSONAL' })
    expect(summary.merge?.products).toEqual({ added: 1, updated: 1, same: 0, keptLocal: 0 })
    expect(summary.similarProducts).toEqual(['노트북'])
    expect((await repo.loadSnapshot()).products.find((x) => x.id === p.id)?.name).toBe('노트북 (메모리 증설)')
    repo.close()
    other.close()
  })

  it('바뀐 것이 없으면 마지막 변경 시각도 그대로다', async () => {
    const repo = await richRepo()
    const ins = await inspected((await createBackup(repo, NOW)).blob)
    const before = await repo.loadSnapshot()
    const summary = await restoreBackup(repo, before, ins, { mode: 'MERGE', allowExclusions: false, now: '2026-12-16T11:00:00.000Z', kind: 'PERSONAL' })
    expect(Object.values(summary.merge!).every((m) => m.added === 0 && m.updated === 0 && m.keptLocal === 0)).toBe(true)
    const after = await repo.loadSnapshot()
    expect(after.activity).toEqual(before.activity)
    expect(recordsOf(after)).toEqual(recordsOf(before))
    repo.close()
  })

  it('백업의 새 첨부가 지금 쓰는 파일 ID를 가리켜도 지금 파일은 덮지 않고 새 ID로 저장한다', async () => {
    const local = await freshRepo()
    const washer = await createProduct(await ctxOf(local), form({ name: '세탁기' }))
    const [mine] = await addAttachments(await ctxOf(local), { productId: washer.id }, [await file('세탁기 영수증.png', HEAD.png, 300)], { kind: 'RECEIPT' })
    const other = await freshRepo()
    const dryer = await createProduct(await ctxOf(other), form({ name: '건조기' }))
    const [theirs] = await addAttachments(await ctxOf(other), { productId: dryer.id }, [await file('건조기 영수증.png', HEAD.png, 900)], { kind: 'RECEIPT' })
    expect(theirs!.sha256).not.toBe(mine!.sha256)
    // 백업 파일 안에서 건조기 첨부의 파일 ID를 세탁기 첨부의 파일 ID로 바꾼다 (손으로 고친 파일 등)
    const { doc } = await backupOf(other)
    for (const a of doc.data.attachments!) if (a.id === theirs!.id) a.fileRef = mine!.fileRef
    for (const f of doc.data.files!) if (f.id === theirs!.fileRef) f.id = mine!.fileRef
    const ins = await inspected(await resealed(doc))
    expect(ins.problems).toEqual([])

    await restoreBackup(local, await local.loadSnapshot(), ins, { mode: 'MERGE', allowExclusions: false, now: NOW, kind: 'PERSONAL' })
    const merged = await local.loadSnapshot()
    const hashes = await fileBytes(local, merged)
    expect(hashes[mine!.id]).toBe(mine!.sha256)
    expect(hashes[theirs!.id]).toBe(theirs!.sha256)
    expect(merged.attachments.find((a) => a.id === theirs!.id)?.fileRef).not.toBe(mine!.fileRef)
    expect((await inspected((await createBackup(local, NOW)).blob)).problems).toEqual([])
    local.close()
    other.close()
  })
})

describe('UT-BK-06 쓰는 중에 실패하면 기존 데이터는 그대로다 (NFR-04)', () => {
  /** 마지막 파일을 쓸 때 실패하는 저장소 */
  function failingOnWrite(repo: IdbRepository): Repository {
    return Object.assign(Object.create(repo) as IdbRepository, {
      replaceAll: (bundle: Parameters<Repository['replaceAll']>[0], now: string, meta?: Record<string, unknown>) =>
        repo.replaceAll({ ...bundle, files: [...bundle.files, { id: '', blob: new Blob(['x']) }] }, now, meta),
      commit: (changes: Parameters<Repository['commit']>[0], now: string, options?: Parameters<Repository['commit']>[2]) =>
        repo.commit({ ...changes, put: { ...changes.put, files: [...(changes.put?.files ?? []), { id: '', blob: new Blob(['x']) }] } }, now, options),
    })
  }

  it('전체 교체·합치기 모두 롤백되어 기록과 파일이 그대로 남는다', async () => {
    const source = await richRepo()
    const ins = await inspected((await createBackup(source, NOW)).blob)
    const repo = await freshRepo()
    const own = await createProduct(await ctxOf(repo), form({ name: '지금 있는 물건' }))
    await addAttachments(await ctxOf(repo), { productId: own.id }, [await file('내 영수증.png', HEAD.png, 50)], { kind: 'RECEIPT' })
    const before = await repo.loadSnapshot()
    const filesBefore = await fileBytes(repo, before)

    // 마지막 파일을 쓰다가 실패 → 그 앞에 쓴 기록·파일까지 모두 되돌려진다
    await expect(restoreBackup(failingOnWrite(repo), before, ins, { mode: 'REPLACE', allowExclusions: false, now: NOW, kind: 'PERSONAL' })).rejects.toThrow('잘못된 레코드(files)')
    await expect(restoreBackup(failingOnWrite(repo), before, ins, { mode: 'MERGE', allowExclusions: false, now: NOW, kind: 'PERSONAL' })).rejects.toThrow('잘못된 레코드(files)')
    const after = await repo.loadSnapshot()
    expect(recordsOf(after)).toEqual(recordsOf(before))
    expect(after.backup).toEqual(before.backup)
    expect(await fileBytes(repo, after)).toEqual(filesBefore)
    source.close()
    repo.close()
  })
})

describe('UT-BK-07 백업 권장', () => {
  // 날짜 경계는 사용자 기기의 시간대로 센다. 고정 UTC 시각은 음수 시간대에서 전날이 되므로, 현지 시각으로 만든다.
  const at = (month: number, day: number, hour = 10) => new Date(2026, month - 1, day, hour).toISOString()
  const ws = { id: 'w', name: '테스트', kind: 'PERSONAL' as const, schemaVersion: 1, createdAt: at(12, 1) }
  const status = (over: Partial<Snapshot>, today: string) => backupStatus(snapshotOf({ workspace: ws, ...over }), today)
  const one = [{ id: 'p' } as Snapshot['products'][number]]

  it('물건이 없으면 권하지 않는다', () => {
    expect(status({ activity: { lastModifiedAt: at(12, 2) } }, '2027-03-01').due).toBe(false)
  })

  it('백업한 적이 없으면 관리 공간을 만든 지 14일부터 권한다', () => {
    const over = { products: one, activity: { lastModifiedAt: at(12, 2) } }
    expect(status(over, '2026-12-14')).toMatchObject({ changedSinceBackup: true, daysSince: 13, due: false })
    expect(status(over, '2026-12-15')).toMatchObject({ daysSince: 14, due: true })
  })

  it('마지막 백업 뒤에 바뀐 것이 있고 14일이 지났을 때만', () => {
    const backedUp = { lastBackupAt: at(12, 10), lastRestoreAt: null }
    expect(status({ products: one, backup: backedUp, activity: { lastModifiedAt: at(12, 9) } }, '2027-06-01')).toMatchObject({ changedSinceBackup: false, due: false })
    const changed = { products: one, backup: backedUp, activity: { lastModifiedAt: at(12, 11) } }
    expect(status(changed, '2026-12-23').due).toBe(false)
    expect(status(changed, '2026-12-24').due).toBe(true)
  })

  it('하루의 끝과 시작: 현지 자정 직전에 만든 공간은 그날로 센다', () => {
    const late = { ...ws, createdAt: new Date(2026, 11, 1, 23, 59, 59).toISOString() }
    const early = { ...ws, createdAt: new Date(2026, 11, 2, 0, 0, 1).toISOString() }
    const over = { products: one, activity: { lastModifiedAt: at(12, 3) } }
    expect(backupStatus(snapshotOf({ workspace: late, ...over }), '2026-12-15')).toMatchObject({ daysSince: 14, due: true })
    expect(backupStatus(snapshotOf({ workspace: early, ...over }), '2026-12-15')).toMatchObject({ daysSince: 13, due: false })
  })

  it('정렬된 JSON은 키 순서와 무관하다', () => {
    expect(canonicalJson({ b: 1, a: [{ d: null, c: '가' }], e: undefined })).toBe('{"a":[{"c":"가","d":null}],"b":1}')
  })
})

describe('UT-BK-07 백업 권장 · 사용자 지역 날짜 기준', () => {
  const original = process.env.TZ
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })
  // 같은 순간(UTC 2026-12-01 15:30)에 서울은 2일 00:30, LA는 1일 07:30
  const createdAt = new Date(Date.UTC(2026, 11, 1, 15, 30, 0)).toISOString()
  const snap = () => snapshotOf({ workspace: { id: 'w', name: '테스트', kind: 'PERSONAL', schemaVersion: 1, createdAt }, products: [{ id: 'p' } as Snapshot['products'][number]], activity: { lastModifiedAt: createdAt } })

  it.each([
    ['Asia/Seoul', 13, false],
    ['America/Los_Angeles', 14, true],
    ['Pacific/Kiritimati', 13, false],
    ['Pacific/Pago_Pago', 14, true],
  ] as const)('%s: 2026-12-15에 %i일째, 권장 %s', (tz, days, due) => {
    process.env.TZ = tz
    expect(backupStatus(snap(), '2026-12-15')).toMatchObject({ daysSince: days, due })
  })
})
