// Dashboard Aggregator (설계서 5-6)
// 우선순위: 1 기한 지난 미완료 → 2 임박 → 3 진행 중 관리 건 → 4 예정 유지보수 → 5 최근 등록
import { ACTIVE_PRODUCT_STATUSES } from './types'
import type { Product, Snapshot, TimelineEvent } from './types'

export interface DashboardData {
  totalProducts: number
  activeProducts: number
  recentProducts: Product[]
  recentActivity: (TimelineEvent & { productName: string })[]
}

export function buildDashboard(snapshot: Snapshot): DashboardData {
  const names = new Map(snapshot.products.map((p) => [p.id, p.name]))
  const recentProducts = [...snapshot.products].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)
  const recentActivity = [...snapshot.events]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)
    .map((e) => ({ ...e, productName: names.get(e.productId) ?? '(삭제된 제품)' }))
  return {
    totalProducts: snapshot.products.length,
    activeProducts: snapshot.products.filter((p) => ACTIVE_PRODUCT_STATUSES.includes(p.status)).length,
    recentProducts,
    recentActivity,
  }
}
