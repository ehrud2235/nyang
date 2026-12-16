// UT-TL: 타임라인 정렬 / UT-SRCH: 제품 검색 (Phase 1 범위)
import { describe, expect, it } from 'vitest'
import { buildDashboard } from '../../src/domain/dashboard'
import { searchProducts } from '../../src/domain/search'
import { buildTimeline } from '../../src/domain/timeline'
import type { Snapshot } from '../../src/domain/types'
import { NOW, TODAY, event, product } from './helpers'

function snapshotOf(partial: Partial<Snapshot>): Snapshot {
  return {
    workspace: { id: 'w', name: '테스트', kind: 'PERSONAL', schemaVersion: 1, createdAt: NOW },
    products: [],
    deadlines: [],
    cases: [],
    events: [],
    attachments: [],
    activity: { lastModifiedAt: null },
    backup: { lastBackupAt: null, lastRestoreAt: null },
    ...partial,
  }
}

describe('UT-TL-01 타임라인', () => {
  const p = product({ purchaseDate: '2026-12-08' })
  it('날짜순, 같은 날은 구매가 먼저, 그다음 기록 시각순', () => {
    const late = event(p.id, { date: '2026-12-10', title: '늦게 기록', createdAt: '2026-12-10T09:00:00.000Z' })
    const early = event(p.id, { date: '2026-12-10', title: '먼저 기록', createdAt: '2026-12-10T01:00:00.000Z' })
    const sameDay = event(p.id, { date: '2026-12-08', title: '구매 당일', createdAt: '2026-12-08T00:00:00.000Z' })
    const before = event(p.id, { date: '2026-12-01', title: '구매 전 문의' })
    const items = buildTimeline(p, [late, early, sameDay, before])
    expect(items.map((i) => i.title)).toEqual(['구매 전 문의', '제품 구매', '구매 당일', '먼저 기록', '늦게 기록'])
  })
  it('다른 제품의 기록은 제외하고, 관리 건 타임라인에는 구매 항목이 없다', () => {
    // 같은 날짜면 기록 시각으로 정렬되므로 시각을 다르게 둔다 (같으면 무작위 id 순서가 된다)
    const mine = event(p.id, { caseId: 'c1', title: '접수', createdAt: '2026-12-10T01:00:00.000Z' })
    const other = event('other', { title: '남의 기록' })
    const plain = event(p.id, { title: '일반 기록', createdAt: '2026-12-10T02:00:00.000Z' })
    expect(buildTimeline(p, [mine, other, plain]).map((i) => i.title)).toEqual(['제품 구매', '접수', '일반 기록'])
    expect(buildTimeline(p, [mine, other, plain], 'c1').map((i) => i.title)).toEqual(['접수'])
  })
  it('구매일이 없으면 구매 항목도 없다', () => {
    expect(buildTimeline(product({ purchaseDate: null }), [])).toEqual([])
  })
})

describe('UT-SRCH-01 제품 검색', () => {
  const a = product({ name: '무선 이어폰', brand: 'Sony', purchasePlace: '온라인 쇼핑몰', createdAt: '2026-12-08T00:00:00.000Z', purchaseDate: '2026-12-08' })
  const b = product({ name: '기계식 키보드', brand: '로지텍', modelName: 'MX Keys', createdAt: '2026-12-01T00:00:00.000Z', purchaseDate: '2025-11-02' })
  const c = product({ name: '공기청정기', description: '거실용 필터', createdAt: '2026-12-12T00:00:00.000Z', purchaseDate: null })
  const snap = snapshotOf({ products: [a, b, c] })

  it('검색어가 없으면 전체를 최근 등록순으로', () => {
    expect(searchProducts(snap, {}, TODAY).map((r) => r.product.name)).toEqual(['공기청정기', '무선 이어폰', '기계식 키보드'])
  })
  it('대소문자 무시, 여러 단어는 모두 포함해야 한다', () => {
    expect(searchProducts(snap, { text: 'sony' }, TODAY).map((r) => r.product.name)).toEqual(['무선 이어폰'])
    expect(searchProducts(snap, { text: 'mx keys' }, TODAY).map((r) => r.product.name)).toEqual(['기계식 키보드'])
    expect(searchProducts(snap, { text: '키보드 소니' }, TODAY)).toEqual([])
    expect(searchProducts(snap, { text: '  필터 ' }, TODAY).map((r) => r.product.name)).toEqual(['공기청정기'])
  })
  it('정렬: 구매일 최신순(없으면 뒤), 이름순', () => {
    expect(searchProducts(snap, { sort: 'purchaseDate' }, TODAY).map((r) => r.product.name)).toEqual(['무선 이어폰', '기계식 키보드', '공기청정기'])
    expect(searchProducts(snap, { sort: 'name' }, TODAY).map((r) => r.product.name)).toEqual(['공기청정기', '기계식 키보드', '무선 이어폰'])
  })
})

describe('UT-DASH-01 대시보드(Phase 1 범위)', () => {
  it('최근 등록 물건과 최근 활동', () => {
    const p1 = product({ name: '이어폰', createdAt: '2026-12-08T00:00:00.000Z' })
    const p2 = product({ name: '키보드', createdAt: '2026-12-10T00:00:00.000Z', status: 'SOLD' })
    const snap = snapshotOf({
      products: [p1, p2],
      events: [event(p1.id, { title: '등록', createdAt: '2026-12-08T00:00:00.000Z' }), event(p2.id, { title: '수정', createdAt: '2026-12-11T00:00:00.000Z' })],
    })
    const d = buildDashboard(snap)
    expect(d.totalProducts).toBe(2)
    expect(d.activeProducts).toBe(1)
    expect(d.recentProducts.map((p) => p.name)).toEqual(['키보드', '이어폰'])
    expect(d.recentActivity.map((a) => `${a.productName}:${a.title}`)).toEqual(['키보드:수정', '이어폰:등록'])
  })
})
