// UT-SVC-A: 첨부 서비스 (R-06 증빙 파일, DATA_MODEL §3 첨부 삭제 규칙)
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { openIdbRepository } from '../../src/data/idbRepository'
import { NotFoundError, ValidationError } from '../../src/domain/errors'
import { MAX_FILE_BYTES } from '../../src/domain/files'
import { emptyCaseForm, emptyRegistrationExtras } from '../../src/domain/validation'
import {
  addAttachments,
  deleteAttachment,
  loadAttachmentBlob,
  planAddAttachments,
  prepareFile,
  updateAttachment,
  type PreparedFile,
} from '../../src/services/attachmentService'
import { changeCaseStatus, createCase, deleteCase } from '../../src/services/caseService'
import { createProduct, deleteProduct, registerProduct } from '../../src/services/productService'
import { addRecord, updateRecord } from '../../src/services/recordService'
import { HEAD, bytes, fakeFile } from './fileFixtures'
import { NOW, TODAY, ctxOf, form, freshRepo } from './helpers'

const hashOf = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

async function ready(name: string, head: Uint8Array, extra = 64): Promise<PreparedFile> {
  const r = await prepareFile(fakeFile(name, head, extra))
  if (!r.ok) throw new Error(r.reason)
  return r.file
}

async function setup() {
  const repo = await freshRepo()
  const p = await createProduct(await ctxOf(repo), form({ name: '무선 이어폰', purchaseDate: '2026-12-01' }))
  return { repo, p }
}

describe('UT-SVC-A-01 파일 준비(검사·해시)', () => {
  it('받는 파일: 형식·크기·SHA-256과 올바른 MIME의 Blob', async () => {
    const original = bytes([...HEAD.png], 'rest-of-image-data')
    const r = await prepareFile(fakeFile('  영수증  사진.png', original))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.file).toMatchObject({ fileName: '영수증 사진.png', fileType: 'IMAGE', mimeType: 'image/png', size: original.length, sha256: hashOf(original) })
    expect(r.file.blob.type).toBe('image/png')
    expect(new Uint8Array(await r.file.blob.arrayBuffer())).toEqual(original)
  })

  it('거부: 0바이트·20MB 초과·HEIC·확장자 불일치 — 사유와 함께', async () => {
    const empty = await prepareFile(fakeFile('빈.png', new Uint8Array(0)))
    expect(empty).toMatchObject({ ok: false, code: 'EMPTY', name: '빈.png', size: 0 })
    const big = await prepareFile(fakeFile('큰.pdf', HEAD.pdf, MAX_FILE_BYTES))
    expect(big).toMatchObject({ ok: false, code: 'TOO_LARGE' })
    expect(!big.ok && big.reason).toContain('20MB')
    expect(await prepareFile(fakeFile('IMG_0001.HEIC', HEAD.heic, 10))).toMatchObject({ ok: false, code: 'HEIC' })
    expect(await prepareFile(fakeFile('보증서.pdf', HEAD.jpeg, 10))).toMatchObject({ ok: false, code: 'MISMATCH' })
  })

  it('읽을 수 없는 파일은 READ_ERROR', async () => {
    const broken = Object.assign(new Blob([HEAD.png as Uint8Array<ArrayBuffer>]), { name: 'a.png' })
    broken.arrayBuffer = () => Promise.reject(new Error('NotReadableError'))
    expect(await prepareFile(broken)).toMatchObject({ ok: false, code: 'READ_ERROR' })
  })
})

describe('UT-SVC-A-02 첨부 저장과 다시 열기', () => {
  it('첨부·파일·첨부 추가 기록을 한 번에 저장하고, 같은 내용을 돌려준다', async () => {
    const { repo, p } = await setup()
    const a = await ready('영수증.jpg', HEAD.jpeg, 1000)
    const b = await ready('보증서.pdf', HEAD.pdf, 2000)
    const saved = await addAttachments(await ctxOf(repo), { productId: p.id }, [a, b], { kind: 'RECEIPT', note: ' 카드 영수증 ' })
    const snap = await repo.loadSnapshot()
    expect(snap.attachments).toHaveLength(2)
    expect(saved[0]).toMatchObject({ productId: p.id, caseId: null, kind: 'RECEIPT', fileName: '영수증.jpg', fileType: 'IMAGE', fileSize: a.size, sha256: a.sha256, note: '카드 영수증', createdAt: NOW })
    expect(saved[1]).toMatchObject({ fileName: '보증서.pdf', fileType: 'PDF', mimeType: 'application/pdf' })
    const ev = snap.events.filter((e) => e.type === 'ATTACHMENT_ADDED')
    expect(ev).toHaveLength(1)
    expect(ev[0]).toMatchObject({ date: TODAY, title: '첨부 추가: 영수증.jpg 외 1개', attachmentIds: saved.map((x) => x.id), caseId: null, origin: 'SYSTEM' })

    for (const [att, prepared] of [
      [saved[0], a],
      [saved[1], b],
    ] as const) {
      const blob = await loadAttachmentBlob(repo, att)
      expect(blob.type).toBe(att.mimeType)
      expect(hashOf(new Uint8Array(await blob.arrayBuffer()))).toBe(prepared.sha256)
    }
    repo.close()
  })

  it('저장소를 닫았다 다시 열어도 파일 내용이 그대로다 (TC-04·TC-09)', async () => {
    const { repo, p } = await setup()
    const a = await ready('사진.webp', HEAD.webp, 5000)
    const [saved] = await addAttachments(await ctxOf(repo), { productId: p.id }, [a], { kind: 'PHOTO' })
    repo.close()
    const again = await openIdbRepository(repo.name)
    const snap = await again.loadSnapshot()
    expect(snap.attachments).toEqual([saved])
    const blob = await loadAttachmentBlob(again, saved)
    expect(hashOf(new Uint8Array(await blob.arrayBuffer()))).toBe(a.sha256)
    again.close()
  })

  it('관리 건에 붙이면 첨부와 기록 모두 그 건에 연결된다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, { ...emptyCaseForm('REPAIR', TODAY), title: '한쪽 소리 안 남' })
    const [saved] = await addAttachments(await ctxOf(repo), { productId: p.id, caseId: c.id }, [await ready('접수증.png', HEAD.png)], { kind: 'REPAIR_DOC' })
    const snap = await repo.loadSnapshot()
    expect(saved.caseId).toBe(c.id)
    expect(snap.events.find((e) => e.type === 'ATTACHMENT_ADDED')).toMatchObject({ caseId: c.id, attachmentIds: [saved.id] })
    repo.close()
  })
})

describe('UT-SVC-A-03 잘못된 요청은 저장하지 않는다', () => {
  it('종류·메모·개수 오류', async () => {
    const { repo, p } = await setup()
    const f = await ready('a.png', HEAD.png)
    const err = async (fn: () => Promise<unknown>) => (await fn().catch((e: unknown) => e)) as ValidationError
    const kind = await err(async () => addAttachments(await ctxOf(repo), { productId: p.id }, [f], { kind: 'NOPE' as never }))
    expect(kind.fields).toEqual({ kind: '자료 종류를 선택하세요' })
    const note = await err(async () => addAttachments(await ctxOf(repo), { productId: p.id }, [f], { kind: 'PHOTO', note: '가'.repeat(301) }))
    expect(note.fields).toEqual({ note: '메모는 300자 이하로 입력하세요' })
    const none = await err(async () => addAttachments(await ctxOf(repo), { productId: p.id }, [], { kind: 'PHOTO' }))
    expect(none.fields).toEqual({ files: '올릴 파일을 고르세요' })
    const many = await err(async () => addAttachments(await ctxOf(repo), { productId: p.id }, Array(11).fill(f), { kind: 'PHOTO' }))
    expect(many.fields?.files).toContain('한 번에 10개까지')
    const snap = await repo.loadSnapshot()
    expect(snap.attachments).toEqual([])
    expect(snap.events.filter((e) => e.type === 'ATTACHMENT_ADDED')).toEqual([])
    repo.close()
  })

  it('없는 제품, 다른 제품의 관리 건, 변조된 파일 정보', async () => {
    const { repo, p } = await setup()
    const other = await createProduct(await ctxOf(repo), form({ name: '키보드' }))
    const c = await createCase(await ctxOf(repo), other.id, { ...emptyCaseForm('REPAIR', TODAY), title: '키 불량' })
    const f = await ready('a.png', HEAD.png)
    await expect(addAttachments(await ctxOf(repo), { productId: 'missing' }, [f], { kind: 'PHOTO' })).rejects.toBeInstanceOf(NotFoundError)
    await expect(addAttachments(await ctxOf(repo), { productId: p.id, caseId: c.id }, [f], { kind: 'PHOTO' })).rejects.toBeInstanceOf(NotFoundError)
    await expect(addAttachments(await ctxOf(repo), { productId: p.id }, [{ ...f, sha256: 'abc' }], { kind: 'PHOTO' })).rejects.toThrow('파일 정보가 올바르지 않아')
    await expect(addAttachments(await ctxOf(repo), { productId: p.id }, [{ ...f, size: f.size + 1 }], { kind: 'PHOTO' })).rejects.toThrow('파일 정보가 올바르지 않아')
    await expect(addAttachments(await ctxOf(repo), { productId: p.id }, [{ ...f, fileType: 'EXE' as never }], { kind: 'PHOTO' })).rejects.toThrow('파일 정보가 올바르지 않아')
    expect((await repo.loadSnapshot()).attachments).toEqual([])
    repo.close()
  })
})

describe('UT-SVC-A-04 첨부 삭제', () => {
  it('파일·메타데이터·혼자 남은 첨부 추가 기록을 지운다', async () => {
    const { repo, p } = await setup()
    const [a] = await addAttachments(await ctxOf(repo), { productId: p.id }, [await ready('a.png', HEAD.png)], { kind: 'PHOTO' })
    await deleteAttachment(await ctxOf(repo), a.id)
    const snap = await repo.loadSnapshot()
    expect(snap.attachments).toEqual([])
    expect(snap.events.filter((e) => e.type === 'ATTACHMENT_ADDED')).toEqual([])
    expect(await repo.getFile(a.fileRef)).toBeNull()
    repo.close()
  })

  it('같이 올린 파일이 남으면 기록 제목을 고치고, 다른 기록의 연결도 끊는다', async () => {
    const { repo, p } = await setup()
    const [a, b] = await addAttachments(await ctxOf(repo), { productId: p.id }, [await ready('a.png', HEAD.png), await ready('b.pdf', HEAD.pdf)], {
      kind: 'RECEIPT',
    })
    const rec = await addRecord(await ctxOf(repo), { productId: p.id }, { date: TODAY, text: '배송 완료' }, { files: [await ready('상자.jpg', HEAD.jpeg)], kind: 'PHOTO' })
    const linked = { ...rec, attachmentIds: [...rec.attachmentIds, a.id] }
    await repo.commit({ put: { events: [linked] } }, NOW)

    await deleteAttachment(await ctxOf(repo), a.id)
    const snap = await repo.loadSnapshot()
    expect(snap.attachments.map((x) => x.id).sort()).toEqual([b.id, rec.attachmentIds[0]].sort())
    expect(snap.events.find((e) => e.type === 'ATTACHMENT_ADDED')).toMatchObject({ title: '첨부 추가: b.pdf', attachmentIds: [b.id], data: { kind: 'RECEIPT', count: 1 } })
    expect(snap.events.find((e) => e.id === rec.id)?.attachmentIds).toEqual(rec.attachmentIds)
    expect(await repo.getFile(b.fileRef)).not.toBeNull()
    repo.close()
  })

  it('없는 첨부를 지우려 하면 알린다', async () => {
    const { repo } = await setup()
    await expect(deleteAttachment(await ctxOf(repo), 'missing')).rejects.toBeInstanceOf(NotFoundError)
    repo.close()
  })
})

describe('UT-SVC-A-05 종류·메모 수정', () => {
  it('바뀐 것만 저장하고, 기록은 남기지 않는다', async () => {
    const { repo, p } = await setup()
    const [a] = await addAttachments(await ctxOf(repo), { productId: p.id }, [await ready('a.png', HEAD.png)], { kind: 'OTHER' })
    const same = await updateAttachment(await ctxOf(repo), a.id, { kind: 'OTHER', note: '  ' })
    expect(same.changed).toBe(false)
    const r = await updateAttachment(await ctxOf(repo), a.id, { kind: 'WARRANTY', note: ' 1년 보증 ' })
    expect(r).toMatchObject({ changed: true, attachment: { kind: 'WARRANTY', note: '1년 보증', fileName: 'a.png', sha256: a.sha256 } })
    const snap = await repo.loadSnapshot()
    expect(snap.attachments).toEqual([r.attachment])
    expect(snap.events.filter((e) => e.type === 'ATTACHMENT_ADDED')).toHaveLength(1)
    const bad = (await updateAttachment(await ctxOf(repo), a.id, { kind: 'X', note: '가'.repeat(301) }).catch((e: unknown) => e)) as ValidationError
    expect(Object.keys(bad.fields)).toEqual(['kind', 'note'])
    repo.close()
  })
})

describe('UT-SVC-A-06 기록·상태 변경·등록 폼에 붙이기', () => {
  it('상담 기록에 붙인 파일: 관리 건 첨부가 되고 따로 첨부 기록을 남기지 않는다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, { ...emptyCaseForm('REPAIR', TODAY), title: '한쪽 소리 안 남', openedDate: '2026-12-10' })
    const note = await addRecord(await ctxOf(repo), { productId: p.id, caseId: c.id }, { date: '2026-12-12', text: '센터 방문' }, { files: [await ready('접수증.png', HEAD.png)], kind: 'REPAIR_DOC' })
    let snap = await repo.loadSnapshot()
    expect(note.attachmentIds).toHaveLength(1)
    expect(snap.attachments[0]).toMatchObject({ id: note.attachmentIds[0], caseId: c.id, kind: 'REPAIR_DOC' })
    expect(snap.events.filter((e) => e.type === 'ATTACHMENT_ADDED')).toEqual([])

    // 연결만 끊으면 파일은 남는다. 새 파일은 더 붙일 수 있다
    const more = await ready('견적서.pdf', HEAD.pdf)
    const r = await updateRecord(await ctxOf(repo), note.id, { date: '2026-12-12', text: '센터 방문' }, { unlink: [note.attachmentIds[0]], add: { files: [more], kind: 'REPAIR_DOC' } })
    snap = await repo.loadSnapshot()
    expect(r.changed).toBe(true)
    expect(snap.attachments).toHaveLength(2)
    const added = snap.attachments.find((a) => a.fileName === '견적서.pdf')!
    expect(r.event.attachmentIds).toEqual([added.id])
    expect(r.event.createdAt).toBe(note.createdAt)
    repo.close()
  })

  it('상태 변경에 붙인 수리 내역서', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, { ...emptyCaseForm('REPAIR', TODAY), title: '한쪽 소리 안 남', openedDate: '2026-12-10' })
    await changeCaseStatus(await ctxOf(repo), c.id, { status: 'COMPLETED', date: TODAY, note: '유닛 교체', cost: '0' }, { attach: { files: [await ready('수리내역서.pdf', HEAD.pdf)], kind: 'REPAIR_DOC' } })
    const snap = await repo.loadSnapshot()
    const ev = snap.events.find((e) => e.type === 'CASE_STATUS_CHANGED')!
    expect(ev.attachmentIds).toEqual([snap.attachments[0].id])
    expect(snap.attachments[0]).toMatchObject({ caseId: c.id, kind: 'REPAIR_DOC', fileName: '수리내역서.pdf' })
    repo.close()
  })

  it('등록 폼: 제품·일정·첨부를 한 번에, 기록 순서는 등록 → 반품 마감 → 첨부', async () => {
    const repo = await freshRepo()
    const p = await registerProduct(
      await ctxOf(repo),
      form({ name: '무선 이어폰', purchaseDate: '2026-12-01' }),
      { ...emptyRegistrationExtras(), returnDueDate: '2026-12-08' },
      { files: [await ready('영수증.jpg', HEAD.jpeg)], kind: 'RECEIPT' },
    )
    const snap = await repo.loadSnapshot()
    expect(snap.attachments).toHaveLength(1)
    expect(snap.attachments[0]).toMatchObject({ productId: p.id, kind: 'RECEIPT' })
    const order = [...snap.events].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((e) => e.type)
    expect(order).toEqual(['PRODUCT_CREATED', 'DEADLINE_CREATED', 'ATTACHMENT_ADDED'])
    const created = snap.events.map((e) => e.createdAt)
    expect(new Set(created).size).toBe(3)
    repo.close()
  })

  it('등록 폼에서 제품 입력이 틀리면 파일도 저장하지 않는다', async () => {
    const repo = await freshRepo()
    const err = await registerProduct(await ctxOf(repo), form({ name: '' }), emptyRegistrationExtras(), { files: [await ready('a.png', HEAD.png)], kind: 'RECEIPT' }).catch(
      (e: unknown) => e,
    )
    expect(err).toBeInstanceOf(ValidationError)
    const snap = await repo.loadSnapshot()
    expect(snap.products).toEqual([])
    expect(snap.attachments).toEqual([])
    expect((await repo.exportAll()).files).toEqual([])
    repo.close()
  })
})

describe('UT-SVC-A-07 삭제 연쇄 (TC-03)', () => {
  it('제품을 지우면 파일 내용까지 지우고, 다른 제품의 파일은 남긴다', async () => {
    const { repo, p } = await setup()
    const other = await createProduct(await ctxOf(repo), form({ name: '키보드' }))
    const [mine] = await addAttachments(await ctxOf(repo), { productId: p.id }, [await ready('a.png', HEAD.png)], { kind: 'PHOTO' })
    const [theirs] = await addAttachments(await ctxOf(repo), { productId: other.id }, [await ready('b.png', HEAD.png)], { kind: 'PHOTO' })
    await deleteProduct(await ctxOf(repo), p.id)
    expect(await repo.getFile(mine.fileRef)).toBeNull()
    expect(await repo.getFile(theirs.fileRef)).not.toBeNull()
    expect((await repo.loadSnapshot()).attachments).toEqual([theirs])
    repo.close()
  })

  it('관리 건을 지우면 상담 기록에 붙인 파일도 제품에 남는다 (DEC-20)', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, { ...emptyCaseForm('REPAIR', TODAY), title: '한쪽 소리 안 남', openedDate: '2026-12-10' })
    await addRecord(await ctxOf(repo), { productId: p.id, caseId: c.id }, { date: TODAY, text: '센터 방문' }, { files: [await ready('접수증.png', HEAD.png)], kind: 'REPAIR_DOC' })
    await deleteCase(await ctxOf(repo), c.id)
    const snap = await repo.loadSnapshot()
    expect(snap.cases).toEqual([])
    expect(snap.attachments).toHaveLength(1)
    expect(snap.attachments[0].caseId).toBeNull()
    expect(await repo.getFile(snap.attachments[0].fileRef)).not.toBeNull()
    repo.close()
  })
})

describe('UT-SVC-A-08 계획 함수', () => {
  it("event 'NONE'이면 첨부 기록 없이, 아니면 지정한 지연으로 기록 시각을 정한다", async () => {
    const { repo, p } = await setup()
    const ctx = await ctxOf(repo)
    const f = await ready('a.png', HEAD.png)
    const silent = planAddAttachments(ctx, { productId: p.id }, [f], { kind: 'PHOTO', event: 'NONE' })
    expect(silent.event).toBeNull()
    expect(silent.changes.put?.events).toBeUndefined()
    const later = planAddAttachments(ctx, { productId: p.id }, [f], { kind: 'PHOTO', eventOffsetMs: 3 })
    expect(later.event?.createdAt).toBe('2026-12-16T03:00:00.003Z')
    expect(later.changes.put?.files?.[0]).toMatchObject({ id: later.attachments[0].fileRef })
    repo.close()
  })
})
