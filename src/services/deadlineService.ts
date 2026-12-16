// Deadline Management (설계서 5-2): 반품 마감·보증·유지보수·할 일
// 모든 날짜는 사용자가 확인해 입력한 값이며, 서비스는 날짜를 계산해 만들지 않는다(POL-01, DEC-08).
import { formatDate, offsetTimestamp } from '../domain/dates'
import { NotFoundError, ValidationError } from '../domain/errors'
import { newId } from '../domain/ids'
import { DEADLINE_TYPE_LABEL } from '../domain/labels'
import type { Deadline, DeadlineStatus, LocalDate, Product, Snapshot, TimelineEvent } from '../domain/types'
import { LIMITS, parseRequiredDate, validateDeadline, type DeadlineFields, type DeadlineFormValues } from '../domain/validation'
import type { ChangeSet } from '../data/repository'
import { makeEvent, type ServiceContext } from './context'

const d8 = (date: LocalDate | null) => (date ? formatDate(date, false) : '없음')

/** 등록 기록의 제목·설명 */
function createdEventText(d: DeadlineFields): { title: string; description: string } {
  switch (d.type) {
    case 'RETURN_DEADLINE':
      return { title: '반품 마감일 등록', description: `${d8(d.dueDate)}까지 · 판매자 정책 · 사용자 확인` }
    case 'WARRANTY_END':
      return {
        title: '보증 기간 등록',
        description: [`${d.startDate ? `${d8(d.startDate)} ~ ` : ''}${d8(d.dueDate)}까지`, d.provider].filter(Boolean).join(' · '),
      }
    case 'MAINTENANCE':
      return { title: `유지보수 일정 등록: ${d.title}`, description: `예정일 ${d8(d.dueDate)}` }
    case 'CUSTOM_REMINDER':
      return { title: `할 일 등록: ${d.title}`, description: d8(d.dueDate) }
  }
}

function requireProduct(snapshot: Snapshot, productId: string): Product {
  const p = snapshot.products.find((x) => x.id === productId)
  if (!p) throw new NotFoundError('제품을 찾을 수 없습니다')
  return p
}

function requireDeadline(snapshot: Snapshot, id: string): Deadline {
  const d = snapshot.deadlines.find((x) => x.id === id)
  if (!d) throw new NotFoundError('일정을 찾을 수 없습니다')
  return d
}

export interface DeadlinePlan {
  deadline: Deadline
  changes: ChangeSet
}

/** 검증된 필드로 일정 + 등록 기록을 만든다. eventOffsetMs: 같은 저장 안에서 기록 순서를 정하는 지연 */
export function planCreateDeadline(
  ctx: ServiceContext,
  productId: string,
  fields: DeadlineFields,
  options: { caseId?: string | null; eventOffsetMs?: number } = {},
): DeadlinePlan {
  const deadline: Deadline = {
    id: newId(),
    productId,
    caseId: options.caseId ?? null,
    ...fields,
    status: 'OPEN',
    completedDate: null,
    repeat: null,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  }
  const text = createdEventText(fields)
  const event = makeEvent(
    { productId, caseId: deadline.caseId, deadlineId: deadline.id, type: 'DEADLINE_CREATED', date: ctx.today, ...text },
    offsetTimestamp(ctx.now, options.eventOffsetMs ?? 0),
  )
  return { deadline, changes: { put: { deadlines: [deadline], events: [event] } } }
}

/** caseId를 주면 그 관리 건의 후속 일정으로 연결한다 (같은 제품의 건이어야 한다) */
export async function createDeadline(ctx: ServiceContext, productId: string, values: DeadlineFormValues, options: { caseId?: string | null } = {}): Promise<Deadline> {
  const product = requireProduct(ctx.snapshot, productId)
  if (options.caseId && !ctx.snapshot.cases.some((c) => c.id === options.caseId && c.productId === productId)) {
    throw new NotFoundError('관리 건을 찾을 수 없습니다')
  }
  const r = validateDeadline(values, { purchaseDate: product.purchaseDate })
  if (!r.ok) throw new ValidationError(r.errors)
  const plan = planCreateDeadline(ctx, productId, r.value, { caseId: options.caseId ?? null })
  await ctx.repo.commit(plan.changes, ctx.now)
  return plan.deadline
}

const FIELD_LABEL: Record<string, string> = {
  title: '제목',
  dueDate: '날짜',
  startDate: '시작일',
  provider: '보증 제공',
  note: '메모',
}

function describeDeadlineChanges(before: Deadline, after: DeadlineFields): string[] {
  const lines: string[] = []
  for (const key of ['title', 'dueDate', 'startDate', 'provider', 'note'] as const) {
    const a = before[key]
    const b = after[key]
    if ((a ?? '') === (b ?? '')) continue
    if (key === 'note') lines.push('메모 변경')
    else if (key === 'dueDate' || key === 'startDate') lines.push(`${FIELD_LABEL[key]}: ${d8(a as LocalDate | null)} → ${d8(b as LocalDate | null)}`)
    else lines.push(`${FIELD_LABEL[key]}: ${a || '없음'} → ${b || '없음'}`)
  }
  return lines
}

export interface DeadlineUpdate {
  deadline: Deadline
  changed: string[]
}

export async function updateDeadline(ctx: ServiceContext, id: string, values: DeadlineFormValues): Promise<DeadlineUpdate> {
  const before = requireDeadline(ctx.snapshot, id)
  const product = requireProduct(ctx.snapshot, before.productId)
  // 종류는 바꾸지 않는다 (반품 마감을 보증으로 바꾸는 식의 변경은 삭제 후 새로 등록)
  const r = validateDeadline({ ...values, type: before.type }, { purchaseDate: product.purchaseDate })
  if (!r.ok) throw new ValidationError(r.errors)
  const changed = describeDeadlineChanges(before, r.value)
  if (changed.length === 0) return { deadline: before, changed }
  const deadline: Deadline = { ...before, ...r.value, updatedAt: ctx.now }
  const event = makeEvent(
    {
      productId: before.productId,
      caseId: before.caseId,
      deadlineId: id,
      type: 'DEADLINE_UPDATED',
      date: ctx.today,
      title: `${before.title} 변경`,
      description: changed.join('\n'),
    },
    ctx.now,
  )
  await ctx.repo.commit({ put: { deadlines: [deadline], events: [event] } }, ctx.now)
  return { deadline, changed }
}

/** 처리 결과 문구 (유형마다 의미가 다르다) */
export function resolutionLabel(type: Deadline['type'], status: Exclude<DeadlineStatus, 'OPEN'>): string {
  if (type === 'RETURN_DEADLINE') return status === 'DONE' ? '처리 완료' : '반품 안 함'
  if (type === 'WARRANTY_END') return status === 'DONE' ? '확인함' : '알림 끔'
  return status === 'DONE' ? '완료' : '건너뜀'
}

export interface ResolveInput {
  status: Exclude<DeadlineStatus, 'OPEN'>
  /** 처리한 날짜 (기본 오늘) */
  date?: string
  note?: string
}

/** 완료(DONE) 또는 건너뜀(SKIPPED) 처리. 타임라인에 처리 기록을 남긴다 */
export async function resolveDeadline(ctx: ServiceContext, id: string, input: ResolveInput): Promise<Deadline> {
  const plan = planResolveDeadline(ctx, id, input)
  await ctx.repo.commit(plan.changes, ctx.now)
  return plan.deadline
}

/** 처리 계획 (다른 저장과 한 번에 묶을 때 사용). eventOffsetMs: 같은 저장 안에서 기록 순서를 정하는 지연 */
export function planResolveDeadline(ctx: ServiceContext, id: string, input: ResolveInput, eventOffsetMs = 0): DeadlinePlan {
  const before = requireDeadline(ctx.snapshot, id)
  if (before.status !== 'OPEN') throw new Error('이미 처리한 일정입니다. 최신 내용으로 화면을 바꿨습니다.')
  const errors: Record<string, string> = {}
  const date = parseRequiredDate(input.date ?? ctx.today, '처리한 날짜를 입력하세요')
  if (!date.ok) errors.date = date.error
  else if (date.value > ctx.today) errors.date = '오늘 이후 날짜로 처리할 수 없습니다'
  const note = (input.note ?? '').trim()
  if (note.length > LIMITS.note) errors.note = `메모는 ${LIMITS.note}자 이하로 입력하세요`
  if (Object.keys(errors).length > 0 || !date.ok) throw new ValidationError(errors)

  // 처리 메모는 일정의 메모를 바꾸지 않고 처리 기록(타임라인)에 남긴다
  const deadline: Deadline = { ...before, status: input.status, completedDate: date.value, updatedAt: ctx.now }
  const outcome = resolutionLabel(before.type, input.status)
  const event: TimelineEvent = makeEvent(
    {
      productId: before.productId,
      caseId: before.caseId,
      deadlineId: id,
      type: 'DEADLINE_COMPLETED',
      date: date.value,
      title: before.type === 'RETURN_DEADLINE' && input.status === 'SKIPPED' ? '반품 안 함' : `${before.title} ${outcome}`,
      description: [`${DEADLINE_TYPE_LABEL[before.type]} ${d8(before.dueDate)}`, note].filter(Boolean).join('\n'),
      data: { status: input.status, note: note || null },
    },
    offsetTimestamp(ctx.now, eventOffsetMs),
  )
  return { deadline, changes: { put: { deadlines: [deadline], events: [event] } } }
}

/** 처리한 일정을 다시 할 일로 되돌린다 */
export async function reopenDeadline(ctx: ServiceContext, id: string): Promise<Deadline> {
  const before = requireDeadline(ctx.snapshot, id)
  if (before.status === 'OPEN') return before
  const deadline: Deadline = { ...before, status: 'OPEN', completedDate: null, updatedAt: ctx.now }
  const event = makeEvent(
    {
      productId: before.productId,
      caseId: before.caseId,
      deadlineId: id,
      type: 'DEADLINE_UPDATED',
      date: ctx.today,
      title: `${before.title} 다시 열기`,
      description: `${resolutionLabel(before.type, before.status)} 처리를 취소했습니다`,
    },
    ctx.now,
  )
  await ctx.repo.commit({ put: { deadlines: [deadline], events: [event] } }, ctx.now)
  return deadline
}

/** 일정과 그 일정의 기록을 함께 삭제한다 (DATA_MODEL §3) */
export function planDeleteDeadline(snapshot: Snapshot, id: string): ChangeSet {
  requireDeadline(snapshot, id)
  return {
    delete: {
      deadlines: [id],
      events: snapshot.events.filter((e) => e.deadlineId === id).map((e) => e.id),
    },
  }
}

export function countDeadlineEvents(snapshot: Snapshot, id: string): number {
  return snapshot.events.filter((e) => e.deadlineId === id).length
}

export async function deleteDeadline(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.repo.commit(planDeleteDeadline(ctx.snapshot, id), ctx.now)
}

/** 처리 기록에 남긴 메모 (가장 최근 처리 기준) */
export function resolutionNoteOf(snapshot: Snapshot, deadlineId: string): string {
  let latest: TimelineEvent | null = null
  for (const e of snapshot.events) {
    if (e.deadlineId !== deadlineId || e.type !== 'DEADLINE_COMPLETED') continue
    if (!latest || e.createdAt > latest.createdAt) latest = e
  }
  const note = latest?.data?.note
  return typeof note === 'string' ? note : ''
}

