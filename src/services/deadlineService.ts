// Deadline Management (설계서 5-2): 반품 마감·보증·유지보수·할 일
// 모든 날짜는 사용자가 확인해 입력한 값이며, 서비스는 날짜를 계산해 만들지 않는다(POL-01, DEC-08).
import { formatDate, offsetTimestamp } from '../domain/dates'
import { latestResolutionEvent, repeatLabel, resolutionOf } from '../domain/deadlines'
import { NotFoundError, ValidationError } from '../domain/errors'
import { newId } from '../domain/ids'
import { DEADLINE_TYPE_LABEL, formatWon } from '../domain/labels'
import type { Deadline, DeadlineStatus, LocalDate, Product, Repeat, Snapshot, TimelineEvent } from '../domain/types'
import { LIMITS, parseMoney, parseRequiredDate, validateDeadline, type DeadlineFields, type DeadlineFormValues, type FieldErrors } from '../domain/validation'
import type { ChangeSet } from '../data/repository'
import { mergeChanges } from './changes'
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
      return { title: `유지보수 일정 등록: ${d.title}`, description: [`예정일 ${d8(d.dueDate)}`, d.repeat && repeatLabel(d.repeat)].filter(Boolean).join(' · ') }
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
    repeat: fields.type === 'MAINTENANCE' ? (fields.repeat ?? null) : null,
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

const repeatText = (r: Repeat | null) => (r ? repeatLabel(r) : '반복 안 함')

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
  if (repeatText(before.repeat) !== repeatText(after.repeat)) lines.push(`반복: ${repeatText(before.repeat)} → ${repeatText(after.repeat)}`)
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
  /** 유지보수 완료 비용 (원, 선택) */
  cost?: string
  /** 유지보수: 다음 예정일. 주면 같은 이름·반복의 다음 일정을 함께 만든다. 비우면 만들지 않는다 */
  nextDueDate?: string
}

/** 완료(DONE) 또는 건너뜀(SKIPPED) 처리. 타임라인에 처리 기록을 남긴다 */
export async function resolveDeadline(ctx: ServiceContext, id: string, input: ResolveInput): Promise<Deadline> {
  const plan = planResolveDeadline(ctx, id, input)
  await ctx.repo.commit(plan.changes, ctx.now)
  return plan.deadline
}

export interface ResolvePlan extends DeadlinePlan {
  /** 유지보수를 처리하면서 함께 만든 다음 일정 */
  next: Deadline | null
}

/** 처리 계획 (다른 저장과 한 번에 묶을 때 사용). eventOffsetMs: 같은 저장 안에서 기록 순서를 정하는 지연 */
export function planResolveDeadline(ctx: ServiceContext, id: string, input: ResolveInput, eventOffsetMs = 0): ResolvePlan {
  const before = requireDeadline(ctx.snapshot, id)
  if (before.status !== 'OPEN') throw new Error('이미 처리한 일정입니다. 최신 내용으로 화면을 바꿨습니다.')
  const maintenance = before.type === 'MAINTENANCE'
  const errors: FieldErrors = {}
  const date = parseRequiredDate(input.date ?? ctx.today, '처리한 날짜를 입력하세요')
  if (!date.ok) errors.date = date.error
  else if (date.value > ctx.today) errors.date = '오늘 이후 날짜로 처리할 수 없습니다'
  const note = (input.note ?? '').trim()
  if (note.length > LIMITS.note) errors.note = `메모는 ${LIMITS.note}자 이하로 입력하세요`
  // 비용·다음 예정일은 유지보수에만 받는다 (DEC-08: 다음 예정일은 사용자가 확인한 값)
  const cost = maintenance && input.status === 'DONE' ? parseMoney(input.cost ?? '') : ({ ok: true, value: null } as const)
  if (!cost.ok) errors.cost = cost.error
  let nextDue: LocalDate | null = null
  if (maintenance && (input.nextDueDate ?? '').trim()) {
    const next = parseRequiredDate(input.nextDueDate ?? '', '다음 예정일을 입력하세요')
    if (!next.ok) errors.nextDueDate = next.error
    else if (date.ok && next.value <= date.value) errors.nextDueDate = `다음 예정일은 처리한 날짜(${d8(date.value)}) 이후여야 합니다`
    else nextDue = next.value
  }
  if (Object.keys(errors).length > 0 || !date.ok || !cost.ok) throw new ValidationError(errors)

  // 처리 메모는 일정의 메모를 바꾸지 않고 처리 기록(타임라인)에 남긴다
  const deadline: Deadline = { ...before, status: input.status, completedDate: date.value, updatedAt: ctx.now }
  const outcome = resolutionLabel(before.type, input.status)
  // 다음 일정: 같은 이름·메모·반복, 같은 관리 건. 등록 기록은 처리 기록 바로 뒤에 둔다
  const nextPlan = nextDue
    ? planCreateDeadline(
        ctx,
        before.productId,
        { type: 'MAINTENANCE', title: before.title, dueDate: nextDue, startDate: null, provider: '', note: before.note, repeat: before.repeat },
        { caseId: before.caseId, eventOffsetMs: eventOffsetMs + 1 },
      )
    : null
  const completedMaintenance = maintenance && input.status === 'DONE'
  const event: TimelineEvent = makeEvent(
    {
      productId: before.productId,
      caseId: before.caseId,
      deadlineId: id,
      type: completedMaintenance ? 'MAINTENANCE_COMPLETED' : 'DEADLINE_COMPLETED',
      date: date.value,
      title: before.type === 'RETURN_DEADLINE' && input.status === 'SKIPPED' ? '반품 안 함' : `${before.title} ${outcome}`,
      description: [
        `${DEADLINE_TYPE_LABEL[before.type]} ${d8(before.dueDate)}`,
        note,
        cost.value !== null && `비용 ${formatWon(cost.value)}`,
        nextDue && `다음 예정일 ${d8(nextDue)}`,
      ]
        .filter(Boolean)
        .join('\n'),
      data: maintenance
        ? { status: input.status, note: note || null, cost: cost.value, nextDueDate: nextDue, nextDeadlineId: nextPlan?.deadline.id ?? null }
        : { status: input.status, note: note || null },
    },
    offsetTimestamp(ctx.now, eventOffsetMs),
  )
  return {
    deadline,
    next: nextPlan?.deadline ?? null,
    changes: mergeChanges({ put: { deadlines: [deadline], events: [event] } }, nextPlan?.changes ?? {}),
  }
}

/**
 * 유지보수를 처리하면서 자동으로 만든 다음 일정 중, 그 뒤로 손대지 않은 것.
 * 처리를 되돌리면 함께 지운다(같은 일정이 둘이 되지 않게). 수정·처리한 다음 일정은 남긴다.
 */
export function autoNextDeadline(snapshot: Snapshot, id: string): Deadline | null {
  const d = snapshot.deadlines.find((x) => x.id === id)
  if (!d || d.status === 'OPEN') return null
  const nextId = latestResolutionEvent(snapshot, id)?.data?.nextDeadlineId
  if (typeof nextId !== 'string') return null
  const next = snapshot.deadlines.find((x) => x.id === nextId)
  if (!next || next.status !== 'OPEN' || next.updatedAt !== next.createdAt) return null
  if (snapshot.events.some((e) => e.deadlineId === next.id && e.type !== 'DEADLINE_CREATED')) return null
  return next
}

/** 처리한 일정을 다시 할 일로 되돌린다 */
export async function reopenDeadline(ctx: ServiceContext, id: string): Promise<Deadline> {
  const before = requireDeadline(ctx.snapshot, id)
  if (before.status === 'OPEN') return before
  const deadline: Deadline = { ...before, status: 'OPEN', completedDate: null, updatedAt: ctx.now }
  const next = autoNextDeadline(ctx.snapshot, id)
  const event = makeEvent(
    {
      productId: before.productId,
      caseId: before.caseId,
      deadlineId: id,
      type: 'DEADLINE_UPDATED',
      date: ctx.today,
      title: `${before.title} 다시 열기`,
      description: [
        `${resolutionLabel(before.type, before.status)} 처리를 취소했습니다`,
        next && `함께 만든 다음 일정(${d8(next.dueDate)})을 지웠습니다`,
      ]
        .filter(Boolean)
        .join('\n'),
    },
    ctx.now,
  )
  await ctx.repo.commit(mergeChanges({ put: { deadlines: [deadline], events: [event] } }, next ? planDeleteDeadline(ctx.snapshot, next.id) : {}), ctx.now)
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

/** 처리 기록에 남긴 메모 (가장 최근 처리 기준, 유지보수 완료 포함) */
export function resolutionNoteOf(snapshot: Snapshot, deadlineId: string): string {
  return resolutionOf(snapshot, deadlineId).note
}

