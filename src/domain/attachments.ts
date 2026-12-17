// 첨부 자료(보관함) 파생 값 (설계서 §03-F, 5-4)
import { ATTACHMENT_KIND_LABEL } from './labels'
import { normalize } from './search'
import { ATTACHMENT_KINDS } from './types'
import type { Attachment, AttachmentKind, Product, ServiceCase, Snapshot } from './types'
import type { FieldErrors, Result } from './validation'

export const ATTACHMENT_NOTE_MAX = 300

/** 보관함에 보여 줄 첨부 한 줄 (연결된 제품·관리 건 포함) */
export interface AttachmentItem {
  attachment: Attachment
  product: Product
  serviceCase: ServiceCase | null
}

/** 최근에 올린 것부터 */
export function compareAttachments(a: Attachment, b: Attachment): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
  return a.fileName.localeCompare(b.fileName, 'ko') || a.id.localeCompare(b.id)
}

/** 제품이 있는 첨부만 (제품이 없는 첨부는 정상 데이터에 없다) */
export function attachmentItems(snapshot: Snapshot): AttachmentItem[] {
  const products = new Map(snapshot.products.map((p) => [p.id, p]))
  const cases = new Map(snapshot.cases.map((c) => [c.id, c]))
  const items: AttachmentItem[] = []
  for (const attachment of snapshot.attachments) {
    const product = products.get(attachment.productId)
    if (!product) continue
    items.push({ attachment, product, serviceCase: attachment.caseId ? (cases.get(attachment.caseId) ?? null) : null })
  }
  return items.sort((x, y) => compareAttachments(x.attachment, y.attachment))
}

export interface ArchiveQuery {
  kind?: AttachmentKind | 'ALL'
  text?: string
}

/** 보관함 검색: 파일 이름·메모·종류·제품(이름·제조사·모델)·관리 건 제목. 낱말마다 모두 들어 있어야 한다 */
export function filterAttachments(items: AttachmentItem[], query: ArchiveQuery): AttachmentItem[] {
  const terms = normalize(query.text ?? '')
    .split(' ')
    .filter(Boolean)
  return items.filter(({ attachment: a, product: p, serviceCase: c }) => {
    if (query.kind && query.kind !== 'ALL' && a.kind !== query.kind) return false
    if (terms.length === 0) return true
    const hay = normalize([a.fileName, a.note, ATTACHMENT_KIND_LABEL[a.kind], p.name, p.brand, p.modelName, c?.title ?? ''].join(' '))
    return terms.every((t) => hay.includes(t))
  })
}

export function countByKind(items: { attachment: Attachment }[]): Record<AttachmentKind, number> {
  const counts = Object.fromEntries(ATTACHMENT_KINDS.map((k) => [k, 0])) as Record<AttachmentKind, number>
  for (const { attachment } of items) counts[attachment.kind] += 1
  return counts
}

/** 종류별 묶음 (영수증 → 사진 → 보증서 → 설명서 → 수리 내역서 → 기타). 빈 묶음은 빼고, 묶음 안은 최근 것부터 */
export function groupByKind(attachments: Attachment[]): { kind: AttachmentKind; items: Attachment[] }[] {
  return ATTACHMENT_KINDS.map((kind) => ({ kind, items: attachments.filter((a) => a.kind === kind).sort(compareAttachments) })).filter(
    (g) => g.items.length > 0,
  )
}

export function totalBytes(attachments: Pick<Attachment, 'fileSize'>[]): number {
  return attachments.reduce((sum, a) => sum + a.fileSize, 0)
}

/** 같은 제품에 내용이 같은(SHA-256) 파일이 이미 있으면 그 첨부들 */
export function duplicatesOf(snapshot: Snapshot, productId: string, sha256: string): Attachment[] {
  return snapshot.attachments.filter((a) => a.productId === productId && a.sha256 === sha256)
}

export interface AttachmentEditValues {
  kind: string
  note: string
}

export type AttachmentEditFields = Pick<Attachment, 'kind' | 'note'>

export function validateAttachmentEdit(v: AttachmentEditValues): Result<AttachmentEditFields> {
  const errors: FieldErrors = {}
  const kind = (ATTACHMENT_KINDS as readonly string[]).includes(v.kind) ? (v.kind as AttachmentKind) : null
  if (!kind) errors.kind = '자료 종류를 선택하세요'
  const note = v.note.trim()
  if (note.length > ATTACHMENT_NOTE_MAX) errors.note = `메모는 ${ATTACHMENT_NOTE_MAX}자 이하로 입력하세요`
  if (Object.keys(errors).length > 0 || !kind) return { ok: false, errors }
  return { ok: true, value: { kind, note } }
}
