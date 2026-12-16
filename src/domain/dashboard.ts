// Dashboard Aggregator (설계서 5-6)
// 우선순위: 1 기한 지난 미완료 → 2 임박(+ 준비 중 관리 건) → 3 진행 중 관리 건 → 4 예정 일정 → 5 최근 등록. 완료는 별도 영역.
import { closedCases, openCases, type CaseItem } from './cases'
import { addDays } from './dates'
import { RECENT_DONE_DAYS, UPCOMING_DAYS, completedTasks, hiddenInactiveCount, isActiveProduct, isUrgent, openTasks, type TaskItem } from './deadlines'
import type { LocalDate, Product, Snapshot, TimelineEvent } from './types'

export interface DashboardData {
  totalProducts: number
  activeProducts: number
  /** 지금 처리할 일: 기한 지남 → 오늘 → 임박 (마감일 순) */
  urgent: TaskItem[]
  /** 다가오는 일정: 임박 기준 밖이지만 30일 이내 */
  upcoming: TaskItem[]
  /** 30일 안에 할 일이 없을 때 보여 줄 가장 가까운 다음 일정 */
  next: TaskItem | null
  /** 최근 14일 안에 처리(완료·건너뜀)한 일정 */
  recentlyDone: TaskItem[]
  /** 준비 중(아직 접수 전) 관리 건 — 지금 처리할 일에 함께 보여 준다 */
  draftCases: CaseItem[]
  /** 진행 중인 관리 건 (접수됨·대기·진행 중) — 오래 기록이 없는 건부터 */
  activeCases: CaseItem[]
  /** 최근 14일 안에 종료된 관리 건 */
  recentlyClosed: CaseItem[]
  /** 반품 완료·판매·폐기 제품이라 표시하지 않은 일정 수 */
  hiddenInactive: number
  recentProducts: Product[]
  recentActivity: (TimelineEvent & { productName: string })[]
}

export function buildDashboard(snapshot: Snapshot, today: LocalDate): DashboardData {
  const names = new Map(snapshot.products.map((p) => [p.id, p.name]))
  const open = openTasks(snapshot, today)
  const urgent = open.filter(isUrgent)
  const upcoming = open.filter((t) => !isUrgent(t) && t.daysLeft <= UPCOMING_DAYS)
  const later = open.filter((t) => t.daysLeft > UPCOMING_DAYS)
  const cases = openCases(snapshot, today)
  const recentProducts = [...snapshot.products].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)
  const recentActivity = [...snapshot.events]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5)
    .map((e) => ({ ...e, productName: names.get(e.productId) ?? '(삭제된 제품)' }))
  return {
    totalProducts: snapshot.products.length,
    activeProducts: snapshot.products.filter(isActiveProduct).length,
    urgent,
    upcoming,
    next: urgent.length === 0 && upcoming.length === 0 ? (later[0] ?? null) : null,
    recentlyDone: completedTasks(snapshot, today, addDays(today, -RECENT_DONE_DAYS)),
    draftCases: cases.filter((c) => c.serviceCase.status === 'DRAFT'),
    activeCases: cases.filter((c) => c.serviceCase.status !== 'DRAFT'),
    recentlyClosed: closedCases(snapshot, today, addDays(today, -RECENT_DONE_DAYS)),
    hiddenInactive: hiddenInactiveCount(snapshot),
    recentProducts,
    recentActivity,
  }
}

/** 메뉴 배지: 지금 처리할 일 개수 (급한 일정 + 준비 중 관리 건) */
export function urgentCount(snapshot: Snapshot, today: LocalDate): number {
  return openTasks(snapshot, today).filter(isUrgent).length + snapshot.cases.filter((c) => c.status === 'DRAFT' && snapshot.products.some((p) => p.id === c.productId)).length
}
