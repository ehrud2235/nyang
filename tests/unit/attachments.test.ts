// UT-ARCH: 보관함 목록·검색·종류별 묶음 (설계서 §03-F)
import { describe, expect, it } from 'vitest'
import { attachmentItems, countByKind, duplicatesOf, filterAttachments, groupByKind, totalBytes, validateAttachmentEdit } from '../../src/domain/attachments'
import { attachment, product, serviceCase, snapshotOf } from './helpers'

const earphone = product({ id: 'p1', name: '무선 이어폰', brand: '소리전자' })
const monitor = product({ id: 'p2', name: '모니터', modelName: 'M27' })
const repair = serviceCase('p2', { id: 'c1', title: '화면 깜빡임 수리' })
const receipt = attachment('p1', 'f1', { id: 'a1', kind: 'RECEIPT', fileName: '영수증.jpg', note: '카드 결제', createdAt: '2026-12-01T00:00:00.000Z', sha256: 'x'.repeat(64), fileSize: 100 })
const photo = attachment('p1', 'f2', { id: 'a2', kind: 'PHOTO', fileName: '상자 사진.png', createdAt: '2026-12-03T00:00:00.000Z', fileSize: 250 })
const repairDoc = attachment('p2', 'f3', { id: 'a3', kind: 'REPAIR_DOC', fileName: '내역서.pdf', caseId: 'c1', createdAt: '2026-12-02T00:00:00.000Z', fileSize: 50 })
const orphan = attachment('gone', 'f4', { id: 'a4' })
const snap = snapshotOf({ products: [earphone, monitor], cases: [repair], attachments: [receipt, photo, repairDoc, orphan] })

describe('UT-ARCH-01 보관함 목록', () => {
  it('최근에 올린 것부터, 제품·관리 건을 함께 (제품 없는 첨부는 뺀다)', () => {
    const items = attachmentItems(snap)
    expect(items.map((i) => i.attachment.id)).toEqual(['a2', 'a3', 'a1'])
    expect(items[1]).toMatchObject({ product: { id: 'p2' }, serviceCase: { id: 'c1' } })
    expect(items[0].serviceCase).toBeNull()
  })

  it('종류 필터와 검색(파일 이름·메모·종류·제품·모델·관리 건)', () => {
    const items = attachmentItems(snap)
    const ids = (q: Parameters<typeof filterAttachments>[1]) => filterAttachments(items, q).map((i) => i.attachment.id)
    expect(ids({ kind: 'RECEIPT' })).toEqual(['a1'])
    expect(ids({ kind: 'ALL', text: '' })).toEqual(['a2', 'a3', 'a1'])
    expect(ids({ text: '카드' })).toEqual(['a1'])
    expect(ids({ text: '이어폰' })).toEqual(['a2', 'a1'])
    expect(ids({ text: '소리전자 사진' })).toEqual(['a2'])
    expect(ids({ text: 'm27' })).toEqual(['a3'])
    expect(ids({ text: '깜빡임' })).toEqual(['a3'])
    expect(ids({ text: '수리 내역서' })).toEqual(['a3'])
    expect(ids({ kind: 'PHOTO', text: '모니터' })).toEqual([])
  })

  it('종류별 개수·묶음·용량', () => {
    expect(countByKind(attachmentItems(snap))).toEqual({ RECEIPT: 1, PHOTO: 1, WARRANTY: 0, MANUAL: 0, REPAIR_DOC: 1, OTHER: 0 })
    const groups = groupByKind([photo, receipt, repairDoc])
    expect(groups.map((g) => g.kind)).toEqual(['RECEIPT', 'PHOTO', 'REPAIR_DOC'])
    expect(totalBytes([receipt, photo, repairDoc])).toBe(400)
  })

  it('같은 제품의 같은 내용(SHA-256)만 중복으로 본다', () => {
    expect(duplicatesOf(snap, 'p1', 'x'.repeat(64)).map((a) => a.id)).toEqual(['a1'])
    expect(duplicatesOf(snap, 'p2', 'x'.repeat(64))).toEqual([])
  })
})

describe('UT-ARCH-02 첨부 정보 수정 검사', () => {
  it('종류는 6가지 중 하나, 메모는 300자까지', () => {
    expect(validateAttachmentEdit({ kind: 'MANUAL', note: ' 설명서 ' })).toEqual({ ok: true, value: { kind: 'MANUAL', note: '설명서' } })
    expect(validateAttachmentEdit({ kind: 'MANUAL', note: '가'.repeat(300) }).ok).toBe(true)
    const r = validateAttachmentEdit({ kind: 'BILL', note: '가'.repeat(301) })
    expect(r.ok ? {} : r.errors).toEqual({ kind: '자료 종류를 선택하세요', note: '메모는 300자 이하로 입력하세요' })
  })
})
