// Service Case Management (설계서 5-3): 관리 건 생성·정보 수정·상태 변경·삭제
// 상태를 바꿀 때마다 날짜·메모와 함께 기록이 남는다. 종료된 건도 다시 열 수 있다.
import { CREATABLE_STATUSES, RETURN_SIDE_TYPES, isClosedStatus } from '../domain/cases'
import { formatDate, offsetTimestamp } from '../domain/dates'
import { NotFoundError, ValidationError } from '../domain/errors'
import { newId } from '../domain/ids'
import { CASE_STATUS_LABEL, CASE_TYPE_LABEL, formatWon } from '../domain/labels'
import { buildTimeline, type TimelineItem } from '../domain/timeline'
import type { CaseStatus, CaseType, Deadline, LocalDate, Product, ServiceCase, Snapshot, TimelineEvent } from '../domain/types'
import {
  productToForm,
  validateCase,
  validateStatusChange,
  type CaseFields,
  type CaseFormValues,
  type StatusChangeValues,
} from '../domain/validation'
import type { ChangeSet } from '../data/repository'
import { planAddAttachments, type FileBatch } from './attachmentService'
import { mergeChanges } from './changes'
import { makeEvent, type ServiceContext } from './context'
import { planResolveDeadline } from './deadlineService'
import { planUpdateProduct } from './productService'

const OPEN_VERB: Record<CaseType, string> = { RETURN: '반품 신청', EXCHANGE: '교환 신청', REPAIR: '수리 접수', INQUIRY: '문의', OTHER: '관리 시작' }
const DRAFT_VERB: Record<CaseType, string> = { RETURN: '반품 준비', EXCHANGE: '교환 준비', REPAIR: '수리 준비', INQUIRY: '문의 준비', OTHER: '관리 준비' }

function requireProduct(snapshot: Snapshot, id: string): Product {
  const p = snapshot.products.find((x) => x.id === id)
  if (!p) throw new NotFoundError('제품을 찾을 수 없습니다')
  return p
}

export function requireCase(snapshot: Snapshot, id: string): ServiceCase {
  const c = snapshot.cases.find((x) => x.id === id)
  if (!c) throw new NotFoundError('관리 건을 찾을 수 없습니다')
  return c
}

/** 시작 기록의 제목·설명 (initialStatus: 만들 때의 상태) */
function openedEventText(c: CaseFields, initialStatus: CaseStatus): { title: string; description: string } {
  return {
    title: `${(initialStatus === 'DRAFT' ? DRAFT_VERB : OPEN_VERB)[c.type]}: ${c.title}`,
    description: [c.counterparty, c.referenceNumber && `접수번호 ${c.referenceNumber}`, c.cost !== null && `비용 ${formatWon(c.cost)}`]
      .filter(Boolean)
      .join(' · '),
  }
}

/** 이 물건의 아직 처리하지 않은 반품 마감 일정 */
export function openReturnDeadlines(snapshot: Snapshot, productId: string): Deadline[] {
  return snapshot.deadlines.filter((d) => d.productId === productId && d.type === 'RETURN_DEADLINE' && d.status === 'OPEN')
}

/** 반품·교환을 신청한(접수 이후) 상태면 반품 마감 일정을 함께 '처리 완료'로 표시할 수 있다 */
export function canResolveReturnDeadlines(type: CaseType, status: CaseStatus): boolean {
  return RETURN_SIDE_TYPES.includes(type) && (status === 'SUBMITTED' || status === 'WAITING' || status === 'IN_PROGRESS' || status === 'COMPLETED')
}

/** 반품 마감 일정을 처리 완료로 표시하는 계획 (관리 건 기록 다음 순서로) */
function planResolveReturns(ctx: ServiceContext, c: Pick<ServiceCase, 'productId' | 'type' | 'status'>, date: LocalDate): ChangeSet[] {
  if (!canResolveReturnDeadlines(c.type, c.status)) {
    throw new ValidationError({ status: '반품·교환을 신청한 건에서만 반품 마감일을 함께 처리할 수 있습니다' })
  }
  return openReturnDeadlines(ctx.snapshot, c.productId).map(
    (d, i) => planResolveDeadline(ctx, d.id, { status: 'DONE', date, note: `${CASE_TYPE_LABEL[c.type]} 신청과 함께 처리` }, i + 1).changes,
  )
}

export interface CreateCaseOptions {
  /** 반품·교환 신청 건이면 이 물건의 반품 마감 일정을 시작일 날짜로 '처리 완료' 표시한다 */
  resolveReturnDeadlines?: boolean
}

export async function createCase(ctx: ServiceContext, productId: string, values: CaseFormValues, options: CreateCaseOptions = {}): Promise<ServiceCase> {
  requireProduct(ctx.snapshot, productId)
  const r = validateCase(values, ctx.today, CREATABLE_STATUSES)
  if (!r.ok) throw new ValidationError(r.errors)
  const serviceCase: ServiceCase = { id: newId(), productId, ...r.value, closedDate: null, createdAt: ctx.now, updatedAt: ctx.now }
  const event = makeEvent(
    { productId, caseId: serviceCase.id, type: 'CASE_OPENED', date: serviceCase.openedDate, ...openedEventText(r.value, r.value.status), data: { status: r.value.status } },
    ctx.now,
  )
  const parts: ChangeSet[] = [{ put: { cases: [serviceCase], events: [event] } }]
  if (options.resolveReturnDeadlines) parts.push(...planResolveReturns(ctx, serviceCase, serviceCase.openedDate))
  await ctx.repo.commit(mergeChanges(...parts), ctx.now)
  return serviceCase
}

const d8 = (date: LocalDate | null) => (date ? formatDate(date, false) : '없음')

function describeCaseChanges(before: ServiceCase, after: CaseFields): string[] {
  const lines: string[] = []
  if (before.type !== after.type) lines.push(`종류: ${CASE_TYPE_LABEL[before.type]} → ${CASE_TYPE_LABEL[after.type]}`)
  if (before.title !== after.title) lines.push(`제목: ${before.title} → ${after.title}`)
  if (before.openedDate !== after.openedDate) lines.push(`시작일: ${d8(before.openedDate)} → ${d8(after.openedDate)}`)
  if (before.counterparty !== after.counterparty) lines.push(`상대방: ${before.counterparty || '없음'} → ${after.counterparty || '없음'}`)
  if (before.referenceNumber !== after.referenceNumber) lines.push(`접수번호: ${before.referenceNumber || '없음'} → ${after.referenceNumber || '없음'}`)
  if (before.cost !== after.cost) lines.push(`비용: ${before.cost === null ? '없음' : formatWon(before.cost)} → ${after.cost === null ? '없음' : formatWon(after.cost)}`)
  if (before.description !== after.description) lines.push('설명 변경')
  return lines
}

export interface CaseUpdate {
  serviceCase: ServiceCase
  changed: string[]
}

/** 정보 수정. 상태는 바꾸지 않는다(상태 변경은 날짜·메모가 남는 별도 동작) */
export async function updateCase(ctx: ServiceContext, id: string, values: CaseFormValues): Promise<CaseUpdate> {
  const before = requireCase(ctx.snapshot, id)
  const r = validateCase({ ...values, status: before.status }, ctx.today, [before.status])
  if (!r.ok) throw new ValidationError(r.errors)
  // 시작일은 이 건의 다른 기록이나 종료일보다 늦을 수 없다
  const own = ctx.snapshot.events.filter((e) => e.caseId === id && e.type !== 'CASE_OPENED' && e.type !== 'CASE_UPDATED' && e.deadlineId === null)
  const earliest = [...own.map((e) => e.date), ...(before.closedDate ? [before.closedDate] : [])].sort()[0]
  if (earliest && r.value.openedDate > earliest) {
    throw new ValidationError({ openedDate: `이 건의 기록(${formatDate(earliest, false)})보다 늦을 수 없습니다` })
  }
  const changed = describeCaseChanges(before, r.value)
  if (changed.length === 0) return { serviceCase: before, changed }

  const serviceCase: ServiceCase = { ...before, ...r.value, status: before.status, updatedAt: ctx.now }
  const events: TimelineEvent[] = []
  // 시작 기록은 바뀐 시작일·제목에 맞춘다 (만들 때의 상태 표현은 유지)
  const opened = ctx.snapshot.events.find((e) => e.caseId === id && e.type === 'CASE_OPENED')
  if (opened) {
    const initial = (opened.data?.status as CaseStatus | undefined) ?? 'SUBMITTED'
    events.push({ ...opened, date: serviceCase.openedDate, ...openedEventText(r.value, initial) })
  }
  events.push(
    makeEvent(
      { productId: before.productId, caseId: id, type: 'CASE_UPDATED', date: ctx.today, title: '관리 건 정보 수정', description: changed.join('\n') },
      ctx.now,
    ),
  )
  await ctx.repo.commit({ put: { cases: [serviceCase], events } }, ctx.now)
  return { serviceCase, changed }
}

/** 이 건의 마지막 상태 변경 날짜 (없으면 undefined) */
export function lastStatusChangeDate(snapshot: Snapshot, caseId: string): LocalDate | undefined {
  let last: LocalDate | undefined
  for (const e of snapshot.events) {
    if (e.caseId === caseId && e.type === 'CASE_STATUS_CHANGED' && (!last || e.date > last)) last = e.date
  }
  return last
}

export interface StatusChangeOptions {
  /** 반품 건을 완료할 때 제품 상태도 '반품 완료'로 바꾼다 */
  markProductReturned?: boolean
  /** 반품·교환을 신청한 상태로 바꿀 때 반품 마감 일정을 그 날짜로 '처리 완료' 표시한다 */
  resolveReturnDeadlines?: boolean
  /** 상태 변경 기록에 붙일 파일 (수리 내역서 등). 관리 건의 첨부가 된다 */
  attach?: FileBatch
}

/** 상태 변경: 날짜(오늘 이전, 시작일 이후)·메모·완료 비용을 기록한다. 종료 상태면 종료일, 다시 열면 종료일을 지운다 */
export async function changeCaseStatus(ctx: ServiceContext, id: string, values: StatusChangeValues, options: StatusChangeOptions = {}): Promise<ServiceCase> {
  const before = requireCase(ctx.snapshot, id)
  const r = validateStatusChange(values, before, ctx.today, lastStatusChangeDate(ctx.snapshot, id))
  if (!r.ok) throw new ValidationError(r.errors)
  const { status, date, note } = r.value
  const cost = status === 'COMPLETED' ? r.value.cost : null
  const closing = isClosedStatus(status)
  const reopening = isClosedStatus(before.status) && !closing
  const serviceCase: ServiceCase = {
    ...before,
    status,
    closedDate: closing ? date : null,
    cost: cost ?? before.cost,
    updatedAt: ctx.now,
  }
  const from = CASE_STATUS_LABEL[before.status]
  const to = CASE_STATUS_LABEL[status]
  // 수리 내역서처럼 상태 변경과 함께 받은 파일은 이 기록에 붙인다
  const attached = options.attach && options.attach.files.length > 0 ? planAddAttachments(ctx, { productId: before.productId, caseId: id }, options.attach.files, { kind: options.attach.kind, note: options.attach.note, event: 'NONE' }) : null
  const event = makeEvent(
    {
      productId: before.productId,
      caseId: id,
      type: 'CASE_STATUS_CHANGED',
      date,
      title: reopening ? `다시 열기: ${from} → ${to}` : `${from} → ${to}`,
      description: [note, cost !== null && `비용 ${formatWon(cost)}`].filter(Boolean).join('\n'),
      attachmentIds: attached ? attached.attachments.map((a) => a.id) : [],
      data: { from: before.status, to: status, note: note || null, cost },
    },
    ctx.now,
  )
  const parts: ChangeSet[] = [attached?.changes ?? {}, { put: { cases: [serviceCase], events: [event] } }]
  // 같은 저장 안에서 상태 변경 기록 → 반품 마감 처리 기록 → 제품 수정 기록 순서가 되도록 시각을 1ms씩 늦춘다
  const returns = options.resolveReturnDeadlines ? planResolveReturns(ctx, serviceCase, date) : []
  parts.push(...returns)
  if (options.markProductReturned) {
    if (before.type !== 'RETURN' || status !== 'COMPLETED') throw new ValidationError({ status: '반품 건을 완료할 때만 제품 상태를 함께 바꿀 수 있습니다' })
    const product = requireProduct(ctx.snapshot, before.productId)
    if (product.status !== 'RETURNED') {
      parts.push(planUpdateProduct({ ...ctx, now: offsetTimestamp(ctx.now, returns.length + 1) }, product.id, { ...productToForm(product), status: 'RETURNED' }).changes)
    }
  }
  await ctx.repo.commit(mergeChanges(...parts), ctx.now)
  return serviceCase
}

export interface CaseDeletionSummary {
  /** 함께 지워지는 기록 수 (상태 변경·상담·후속 일정 기록) */
  records: number
  followUps: number
  /** 제품에 남는 첨부 수 */
  attachments: number
}

function followUpIds(snapshot: Snapshot, caseId: string): Set<string> {
  return new Set(snapshot.deadlines.filter((d) => d.caseId === caseId).map((d) => d.id))
}

export function summarizeCaseDeletion(snapshot: Snapshot, id: string): CaseDeletionSummary {
  const follow = followUpIds(snapshot, id)
  return {
    records: snapshot.events.filter((e) => (e.caseId === id && e.type !== 'ATTACHMENT_ADDED') || (e.deadlineId !== null && follow.has(e.deadlineId))).length,
    followUps: follow.size,
    attachments: snapshot.attachments.filter((a) => a.caseId === id).length,
  }
}

/** 관리 건 삭제: 건·기록·후속 일정(과 그 기록)을 지우고, 첨부와 첨부 기록은 제품에 남긴다 (DATA_MODEL §3, DEC-20) */
export function planDeleteCase(snapshot: Snapshot, id: string): ChangeSet {
  requireCase(snapshot, id)
  const follow = followUpIds(snapshot, id)
  const deleteEvents: string[] = []
  const keepEvents: TimelineEvent[] = []
  for (const e of snapshot.events) {
    const ofFollowUp = e.deadlineId !== null && follow.has(e.deadlineId)
    if (e.caseId !== id && !ofFollowUp) continue
    if (e.type === 'ATTACHMENT_ADDED' && !ofFollowUp) keepEvents.push({ ...e, caseId: null })
    else deleteEvents.push(e.id)
  }
  const attachments = snapshot.attachments.filter((a) => a.caseId === id).map((a) => ({ ...a, caseId: null }))
  const put: ChangeSet['put'] = {}
  if (attachments.length) put.attachments = attachments
  if (keepEvents.length) put.events = keepEvents
  return { put, delete: { cases: [id], deadlines: [...follow], events: deleteEvents } }
}

export async function deleteCase(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.repo.commit(planDeleteCase(ctx.snapshot, id), ctx.now)
}

export interface CaseDetail {
  serviceCase: ServiceCase
  product: Product
  followUps: Deadline[]
  timeline: TimelineItem[]
}

export function getCaseDetail(snapshot: Snapshot, id: string): CaseDetail | null {
  const serviceCase = snapshot.cases.find((c) => c.id === id)
  if (!serviceCase) return null
  const product = snapshot.products.find((p) => p.id === serviceCase.productId)
  if (!product) return null
  return {
    serviceCase,
    product,
    followUps: snapshot.deadlines.filter((d) => d.caseId === id),
    timeline: buildTimeline(product, snapshot.events, id),
  }
}
