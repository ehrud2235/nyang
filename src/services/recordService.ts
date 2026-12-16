// 사용자 기록: 제품 타임라인의 사건 기록(USER_EVENT)과 관리 건의 상담·처리 기록(CASE_NOTE)
// 이미 일어난 일을 날짜와 함께 남긴다. 직접 남긴 기록만 고치거나 지울 수 있다(DATA_MODEL §3).
import { joinRecordText, splitRecordText } from '../domain/cases'
import { NotFoundError, ValidationError } from '../domain/errors'
import type { TimelineEvent } from '../domain/types'
import { validateRecord, type RecordValues } from '../domain/validation'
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

export async function addRecord(ctx: ServiceContext, target: RecordTarget, values: RecordValues): Promise<TimelineEvent> {
  const notBefore = caseStart(ctx, target)
  const r = validateRecord(values, ctx.today, notBefore)
  if (!r.ok) throw new ValidationError(r.errors)
  const event = makeEvent(
    {
      productId: target.productId,
      caseId: target.caseId ?? null,
      type: target.caseId ? 'CASE_NOTE' : 'USER_EVENT',
      date: r.value.date,
      ...splitRecordText(r.value.text),
      origin: 'USER',
    },
    ctx.now,
  )
  await ctx.repo.commit({ put: { events: [event] } }, ctx.now)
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

export async function updateRecord(ctx: ServiceContext, id: string, values: RecordValues): Promise<{ event: TimelineEvent; changed: boolean }> {
  const before = requireRecord(ctx, id)
  const notBefore = caseStart(ctx, { productId: before.productId, caseId: before.caseId })
  const r = validateRecord(values, ctx.today, notBefore)
  if (!r.ok) throw new ValidationError(r.errors)
  const text = splitRecordText(r.value.text)
  if (before.date === r.value.date && before.title === text.title && before.description === text.description) return { event: before, changed: false }
  // 기록 시각(createdAt)은 그대로 두어 같은 날 안의 순서를 유지한다
  const event: TimelineEvent = { ...before, date: r.value.date, ...text }
  await ctx.repo.commit({ put: { events: [event] } }, ctx.now)
  return { event, changed: true }
}

export async function deleteRecord(ctx: ServiceContext, id: string): Promise<void> {
  requireRecord(ctx, id)
  await ctx.repo.commit({ delete: { events: [id] } }, ctx.now)
}
