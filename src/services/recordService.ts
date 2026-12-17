// 사용자 기록: 제품 타임라인의 사건 기록(USER_EVENT)과 관리 건의 상담·처리 기록(CASE_NOTE)
// 이미 일어난 일을 날짜와 함께 남긴다. 직접 남긴 기록만 고치거나 지울 수 있다(DATA_MODEL §3).
import { joinRecordText, splitRecordText } from '../domain/cases'
import { NotFoundError, ValidationError } from '../domain/errors'
import type { TimelineEvent } from '../domain/types'
import { validateRecord, type RecordValues } from '../domain/validation'
import { planAddAttachments, type FileBatch } from './attachmentService'
import { mergeChanges } from './changes'
import { makeEvent, type ServiceContext } from './context'

export interface RecordTarget {
  productId: string
  caseId?: string | null
}

function caseStart(ctx: ServiceContext, target: RecordTarget) {
  if (!ctx.snapshot.products.some((p) => p.id === target.productId)) throw new NotFoundError('제품을 찾을 수 없습니다')
  if (!target.caseId) return undefined
  const c = ctx.snapshot.cases.find((x) => x.id === target.caseId)
  if (!c || c.productId !== target.productId) throw new NotFoundError('관리 건을 찾을 수 없습니다')
  return c.openedDate
}

/** 파일을 함께 주면 기록에 붙인다(첨부는 같은 제품·관리 건에 연결되고, 따로 '첨부 추가' 기록을 남기지 않는다) */
export async function addRecord(ctx: ServiceContext, target: RecordTarget, values: RecordValues, attach?: FileBatch): Promise<TimelineEvent> {
  const notBefore = caseStart(ctx, target)
  const r = validateRecord(values, ctx.today, notBefore)
  if (!r.ok) throw new ValidationError(r.errors)
  const plan = attach && attach.files.length > 0 ? planAddAttachments(ctx, target, attach.files, { kind: attach.kind, note: attach.note, event: 'NONE' }) : null
  const event = makeEvent(
    {
      productId: target.productId,
      caseId: target.caseId ?? null,
      type: target.caseId ? 'CASE_NOTE' : 'USER_EVENT',
      date: r.value.date,
      ...splitRecordText(r.value.text),
      attachmentIds: plan ? plan.attachments.map((a) => a.id) : [],
      origin: 'USER',
    },
    ctx.now,
  )
  await ctx.repo.commit(mergeChanges(plan?.changes ?? {}, { put: { events: [event] } }), ctx.now)
  return event
}

export function isEditableRecord(e: Pick<TimelineEvent, 'origin' | 'type'>): boolean {
  return e.origin === 'USER' && (e.type === 'USER_EVENT' || e.type === 'CASE_NOTE')
}

function requireRecord(ctx: ServiceContext, id: string): TimelineEvent {
  const e = ctx.snapshot.events.find((x) => x.id === id)
  if (!e) throw new NotFoundError('기록을 찾을 수 없습니다')
  if (!isEditableRecord(e)) throw new Error('직접 남긴 기록만 고치거나 지울 수 있습니다')
  return e
}

/** 편집 화면에 넣을 값 */
export function recordToValues(e: TimelineEvent): RecordValues {
  return { date: e.date, text: joinRecordText(e.title, e.description) }
}

export interface RecordAttachmentChanges {
  /** 새로 붙일 파일 */
  add?: FileBatch
  /** 이 기록에서 연결만 끊을 첨부 (파일은 지우지 않고 첨부 자료·보관함에 남는다) */
  unlink?: string[]
}

export async function updateRecord(
  ctx: ServiceContext,
  id: string,
  values: RecordValues,
  attach: RecordAttachmentChanges = {},
): Promise<{ event: TimelineEvent; changed: boolean }> {
  const before = requireRecord(ctx, id)
  const target = { productId: before.productId, caseId: before.caseId }
  const notBefore = caseStart(ctx, target)
  const r = validateRecord(values, ctx.today, notBefore)
  if (!r.ok) throw new ValidationError(r.errors)
  const text = splitRecordText(r.value.text)
  const unlink = new Set(attach.unlink ?? [])
  const add = attach.add && attach.add.files.length > 0 ? planAddAttachments(ctx, target, attach.add.files, { kind: attach.add.kind, note: attach.add.note, event: 'NONE' }) : null
  const attachmentIds = [...before.attachmentIds.filter((x) => !unlink.has(x)), ...(add ? add.attachments.map((a) => a.id) : [])]
  const sameAttachments = attachmentIds.length === before.attachmentIds.length && attachmentIds.every((x, i) => x === before.attachmentIds[i])
  if (sameAttachments && before.date === r.value.date && before.title === text.title && before.description === text.description) return { event: before, changed: false }
  // 기록 시각(createdAt)은 그대로 두어 같은 날 안의 순서를 유지한다
  const event: TimelineEvent = { ...before, date: r.value.date, ...text, attachmentIds }
  await ctx.repo.commit(mergeChanges(add?.changes ?? {}, { put: { events: [event] } }), ctx.now)
  return { event, changed: true }
}

export async function deleteRecord(ctx: ServiceContext, id: string): Promise<void> {
  requireRecord(ctx, id)
  await ctx.repo.commit({ delete: { events: [id] } }, ctx.now)
}
