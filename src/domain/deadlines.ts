// 일정에서 파생하는 값: 남은 일수, 긴급도, 보증 상태, 할 일 목록 (DATA_MODEL §4)
// 모든 날짜는 사용자가 입력한 값이다. 여기서는 오늘과의 거리만 계산하고 권리·조건을 판단하지 않는다(POL-02).
import { isOpenCase } from './cases'
import { addDays, addInterval, diffDays } from './dates'
import { REPEAT_UNIT_LABEL } from './labels'
import { ACTIVE_PRODUCT_STATUSES } from './types'
import type { Deadline, DeadlineType, LocalDate, Product, Repeat, RepeatUnit, Snapshot, TimelineEvent } from './types'

/** 유형별 '임박' 기준(일) */
export const SOON_WINDOW: Record<DeadlineType, number> = {
  RETURN_DEADLINE: 3,
  WARRANTY_END: 30,
  MAINTENANCE: 7,
  CUSTOM_REMINDER: 3,
}

/** 대시보드 '다가오는 일정'에 보여 줄 범위(일) */
export const UPCOMING_DAYS = 30
/** 대시보드 '완료된 작업'에 보여 줄 기간(일) */
export const RECENT_DONE_DAYS = 14

/** 같은 날짜일 때 먼저 보여 줄 유형 순서 */
const TYPE_ORDER: Record<DeadlineType, number> = { RETURN_DEADLINE: 0, CUSTOM_REMINDER: 1, MAINTENANCE: 2, WARRANTY_END: 3 }

export type Urgency = 'OVERDUE' | 'TODAY' | 'SOON' | 'LATER'

export function daysLeft(deadline: Pick<Deadline, 'dueDate'>, today: LocalDate): number {
  return diffDays(today, deadline.dueDate)
}

/** OPEN 일정의 긴급도. 완료·건너뜀은 null */
export function urgencyOf(deadline: Deadline, today: LocalDate): Urgency | null {
  if (deadline.status !== 'OPEN') return null
  const left = daysLeft(deadline, today)
  if (left < 0) return 'OVERDUE'
  if (left === 0) return 'TODAY'
  if (left <= SOON_WINDOW[deadline.type]) return 'SOON'
  return 'LATER'
}

export function isActiveProduct(product: Product): boolean {
  return ACTIVE_PRODUCT_STATUSES.includes(product.status)
}

// ───────────────────────── 보증 ─────────────────────────

export type WarrantyState = 'NONE' | 'NOT_STARTED' | 'ACTIVE' | 'EXPIRING' | 'EXPIRED'

export interface WarrantyInfo {
  state: WarrantyState
  /** 상태를 정한 보증 기록 (보증 중이면 지금 적용되는 것) */
  deadline: Deadline | null
  /** 보증이 이어지는 마지막 날 (연장 보증이 바로 이어지면 그 종료일) */
  end: LocalDate | null
  /** end까지 남은 일수 */
  daysLeft: number | null
  /** NOT_STARTED일 때 시작일 */
  start: LocalDate | null
}

const NO_WARRANTY: WarrantyInfo = { state: 'NONE', deadline: null, end: null, daysLeft: null, start: null }

/**
 * 제품의 보증 상태. 보증 기록의 처리 상태(확인함 등)와 관계없이 기간만 본다.
 * - 오늘을 포함하는 보증이 있으면 보증 중. 끝나는 다음 날부터 시작하는 보증(연장 보증)이 있으면 이어서 계산한다.
 * - 없고 앞으로 시작할 보증이 있으면 시작 전, 모두 지났으면 만료.
 */
export function warrantyOf(deadlines: Deadline[], today: LocalDate): WarrantyInfo {
  const ws = deadlines.filter((d) => d.type === 'WARRANTY_END')
  if (ws.length === 0) return NO_WARRANTY
  const starts = (d: Deadline) => d.startDate ?? '0000-01-01'
  const covering = ws.filter((d) => starts(d) <= today && d.dueDate >= today)
  if (covering.length > 0) {
    let current = covering.reduce((a, b) => (b.dueDate > a.dueDate ? b : a))
    let end = current.dueDate
    // 바로 이어지는 보증(시작일 ≤ 종료 다음 날)을 따라간다
    for (;;) {
      const next = ws.filter((d) => d.dueDate > end && d.startDate !== null && d.startDate <= addDays(end, 1))
      if (next.length === 0) break
      end = next.reduce((a, b) => (b.dueDate > a.dueDate ? b : a)).dueDate
    }
    const left = diffDays(today, end)
    return { state: left <= SOON_WINDOW.WARRANTY_END ? 'EXPIRING' : 'ACTIVE', deadline: current, end, daysLeft: left, start: null }
  }
  const future = ws.filter((d) => starts(d) > today)
  if (future.length > 0) {
    const first = future.reduce((a, b) => (starts(b) < starts(a) ? b : a))
    return { state: 'NOT_STARTED', deadline: first, end: first.dueDate, daysLeft: diffDays(today, first.dueDate), start: first.startDate }
  }
  const last = ws.reduce((a, b) => (b.dueDate > a.dueDate ? b : a))
  return { state: 'EXPIRED', deadline: last, end: last.dueDate, daysLeft: diffDays(today, last.dueDate), start: null }
}

// ───────────────────────── 할 일 목록 ─────────────────────────

export interface TaskItem {
  deadline: Deadline
  product: Product
  urgency: Urgency | null
  daysLeft: number
}

export function compareTasks(a: TaskItem, b: TaskItem): number {
  if (a.deadline.dueDate !== b.deadline.dueDate) return a.deadline.dueDate < b.deadline.dueDate ? -1 : 1
  const t = TYPE_ORDER[a.deadline.type] - TYPE_ORDER[b.deadline.type]
  if (t !== 0) return t
  return a.deadline.title.localeCompare(b.deadline.title, 'ko') || a.deadline.id.localeCompare(b.deadline.id)
}

function toItem(deadline: Deadline, product: Product, today: LocalDate): TaskItem {
  return { deadline, product, urgency: urgencyOf(deadline, today), daysLeft: daysLeft(deadline, today) }
}

/** 사용 중·보관 중 제품의 OPEN 일정 (마감일 순) — 반품 완료·판매·폐기 제품은 제외(DEC-19) */
export function openTasks(snapshot: Snapshot, today: LocalDate): TaskItem[] {
  const products = new Map(snapshot.products.map((p) => [p.id, p]))
  const items: TaskItem[] = []
  for (const d of snapshot.deadlines) {
    const p = products.get(d.productId)
    if (!p || d.status !== 'OPEN' || !isActiveProduct(p)) continue
    items.push(toItem(d, p, today))
  }
  return items.sort(compareTasks)
}

/** 비활성 제품이라 할 일에서 뺀 OPEN 일정 수 */
export function hiddenInactiveCount(snapshot: Snapshot): number {
  const inactive = new Set(snapshot.products.filter((p) => !isActiveProduct(p)).map((p) => p.id))
  return snapshot.deadlines.filter((d) => d.status === 'OPEN' && inactive.has(d.productId)).length
}

/** 완료·건너뜀 일정 (처리한 날짜 최신순). since를 주면 그 날짜 이후만 */
export function completedTasks(snapshot: Snapshot, today: LocalDate, since?: LocalDate): TaskItem[] {
  const products = new Map(snapshot.products.map((p) => [p.id, p]))
  const items: TaskItem[] = []
  for (const d of snapshot.deadlines) {
    const p = products.get(d.productId)
    if (!p || d.status === 'OPEN') continue
    if (since && (d.completedDate ?? '') < since) continue
    items.push(toItem(d, p, today))
  }
  return items.sort(
    (a, b) =>
      (b.deadline.completedDate ?? '').localeCompare(a.deadline.completedDate ?? '') || b.deadline.updatedAt.localeCompare(a.deadline.updatedAt),
  )
}

export function isUrgent(item: TaskItem): boolean {
  return item.urgency === 'OVERDUE' || item.urgency === 'TODAY' || item.urgency === 'SOON'
}

/** 관리 센터 묶음 */
export type TaskGroup = 'OVERDUE' | 'TODAY' | 'WEEK' | 'MONTH' | 'LATER'

export function taskGroupOf(item: TaskItem): TaskGroup {
  if (item.daysLeft < 0) return 'OVERDUE'
  if (item.daysLeft === 0) return 'TODAY'
  if (item.daysLeft <= 7) return 'WEEK'
  if (item.daysLeft <= UPCOMING_DAYS) return 'MONTH'
  return 'LATER'
}

// ───────────────────────── 제품별 요약 ─────────────────────────

export interface ProductSummary {
  warranty: WarrantyInfo
  /** 가장 가까운 OPEN 일정 (제품 상태와 무관) */
  next: TaskItem | null
  openCount: number
  /** 진행 중(종료 전) 관리 건 수 */
  openCases: number
}

/** 제품마다 보증 상태와 다음 일정. 목록 화면에서 한 번에 계산한다 */
export function summarizeProducts(snapshot: Snapshot, today: LocalDate): Map<string, ProductSummary> {
  const byProduct = new Map<string, Deadline[]>()
  for (const d of snapshot.deadlines) {
    const list = byProduct.get(d.productId)
    if (list) list.push(d)
    else byProduct.set(d.productId, [d])
  }
  const caseCount = new Map<string, number>()
  for (const c of snapshot.cases) if (isOpenCase(c)) caseCount.set(c.productId, (caseCount.get(c.productId) ?? 0) + 1)
  const result = new Map<string, ProductSummary>()
  for (const p of snapshot.products) {
    const ds = byProduct.get(p.id) ?? []
    const open = ds.filter((d) => d.status === 'OPEN').map((d) => toItem(d, p, today)).sort(compareTasks)
    result.set(p.id, {
      warranty: warrantyOf(ds, today),
      next: open[0] ?? null,
      openCount: open.length,
      openCases: caseCount.get(p.id) ?? 0,
    })
  }
  return result
}

// ───────────────────────── 처리 기록·유지보수 ─────────────────────────

const RESOLUTION_EVENTS = new Set(['DEADLINE_COMPLETED', 'MAINTENANCE_COMPLETED'])

/** 일정의 가장 최근 처리 기록 (완료·건너뜀·유지보수 완료) */
export function latestResolutionEvent(snapshot: Snapshot, deadlineId: string): TimelineEvent | null {
  let latest: TimelineEvent | null = null
  for (const e of snapshot.events) {
    if (e.deadlineId !== deadlineId || !RESOLUTION_EVENTS.has(e.type)) continue
    if (!latest || e.createdAt > latest.createdAt) latest = e
  }
  return latest
}

export interface ResolutionInfo {
  note: string
  /** 유지보수 완료 비용 */
  cost: number | null
  /** 처리하면서 정한 다음 예정일 */
  nextDueDate: LocalDate | null
}

/** 처리 기록에 남긴 메모·비용·다음 예정일 (처리 메모는 일정의 메모와 따로 둔다, DEC-28) */
export function resolutionOf(snapshot: Snapshot, deadlineId: string): ResolutionInfo {
  const data = latestResolutionEvent(snapshot, deadlineId)?.data ?? {}
  return {
    note: typeof data.note === 'string' ? data.note : '',
    cost: typeof data.cost === 'number' ? data.cost : null,
    nextDueDate: typeof data.nextDueDate === 'string' ? data.nextDueDate : null,
  }
}

const EVERY_ONE: Record<RepeatUnit, string> = { DAY: '매일', WEEK: '매주', MONTH: '매월', YEAR: '매년' }

/** "6개월마다", 주기가 1이면 "매월" */
export function repeatLabel(repeat: Repeat): string {
  return repeat.every === 1 ? EVERY_ONE[repeat.unit] : `${repeat.every}${REPEAT_UNIT_LABEL[repeat.unit]}마다`
}

/**
 * 반복 유지보수의 다음 예정일 제안 (DEC-08: 제안만 하고, 사용자가 확인·수정한 값을 저장한다).
 * - 완료: 완료한 날 + 주기
 * - 건너뜀: 원래 예정일에서 주기를 이어 가되, 처리한 날 이후가 되는 첫 날짜
 * 반복이 없거나 유지보수가 아니면 null
 */
export function suggestNextDue(deadline: Pick<Deadline, 'type' | 'dueDate' | 'repeat'>, status: 'DONE' | 'SKIPPED', resolvedOn: LocalDate): LocalDate | null {
  if (deadline.type !== 'MAINTENANCE' || !deadline.repeat) return null
  const { every, unit } = deadline.repeat
  if (status === 'DONE') return addInterval(resolvedOn, every, unit)
  // 매번 원래 날짜에서 계산해 월말 보정이 쌓이지 않게 한다 (1/31 → 2/28 → 3/31)
  for (let k = 1; k <= 10_000; k++) {
    const next = addInterval(deadline.dueDate, every * k, unit)
    if (next > resolvedOn) return next
  }
  return addInterval(resolvedOn, every, unit)
}

export interface MaintenanceRecord {
  deadline: Deadline
  resolution: ResolutionInfo
}

/** 제품의 유지보수 처리 이력 (처리한 날짜 최신순). 되돌린 처리는 일정이 다시 열려 있으므로 빠진다 */
export function maintenanceHistory(snapshot: Snapshot, productId: string): MaintenanceRecord[] {
  return snapshot.deadlines
    .filter((d) => d.productId === productId && d.type === 'MAINTENANCE' && d.status !== 'OPEN')
    .sort((a, b) => (b.completedDate ?? '').localeCompare(a.completedDate ?? '') || b.updatedAt.localeCompare(a.updatedAt))
    .map((deadline) => ({ deadline, resolution: resolutionOf(snapshot, deadline.id) }))
}

/** 같은 제품·같은 이름의 유지보수를 마지막으로 완료한 날 ("지난번 완료") */
export function lastDoneOf(snapshot: Snapshot, deadline: Deadline): LocalDate | null {
  let last: LocalDate | null = null
  for (const d of snapshot.deadlines) {
    if (d.id === deadline.id || d.productId !== deadline.productId || d.type !== 'MAINTENANCE' || d.status !== 'DONE' || d.title !== deadline.title) continue
    if (d.completedDate && (!last || d.completedDate > last)) last = d.completedDate
  }
  return last
}
