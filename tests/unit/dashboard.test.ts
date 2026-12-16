// UT-DASH: 대시보드 — 우선순위, 중복 없음, 비활성 제품 제외, 다음 일정, 완료 영역, 최근 기록
import { describe, expect, it } from 'vitest'
import { buildDashboard, urgentCount } from '../../src/domain/dashboard'
import { addDays } from '../../src/domain/dates'
import type { Deadline, DeadlineType } from '../../src/domain/types'
import { TODAY, deadline, event, product, serviceCase, snapshotOf } from './helpers'

const due = (days: number) => addDays(TODAY, days)

describe('UT-DASH-01 최근 등록 물건과 최근 활동', () => {
  it('최근 등록순, 활동에는 제품 이름을 붙인다', () => {
    const p1 = product({ name: '이어폰', createdAt: '2026-12-08T00:00:00.000Z' })
    const p2 = product({ name: '키보드', createdAt: '2026-12-10T00:00:00.000Z', status: 'SOLD' })
    const snap = snapshotOf({
      products: [p1, p2],
      events: [event(p1.id, { title: '등록', createdAt: '2026-12-08T00:00:00.000Z' }), event(p2.id, { title: '수정', createdAt: '2026-12-11T00:00:00.000Z' })],
    })
    const d = buildDashboard(snap, TODAY)
    expect(d.totalProducts).toBe(2)
    expect(d.activeProducts).toBe(1)
    expect(d.recentProducts.map((p) => p.name)).toEqual(['키보드', '이어폰'])
    expect(d.recentActivity.map((a) => `${a.productName}:${a.title}`)).toEqual(['키보드:수정', '이어폰:등록'])
  })

  it('최근 등록 물건과 활동은 5개까지만', () => {
    const products = Array.from({ length: 7 }, (_, i) => product({ name: `제품${i}`, createdAt: `2026-12-0${i + 1}T00:00:00.000Z` }))
    const events = products.map((p, i) => event(p.id, { title: `기록${i}`, createdAt: `2026-12-0${i + 1}T00:00:00.000Z` }))
    const d = buildDashboard(snapshotOf({ products, events }), TODAY)
    expect(d.recentProducts.map((p) => p.name)).toEqual(['제품6', '제품5', '제품4', '제품3', '제품2'])
    expect(d.recentActivity.map((e) => e.title)).toEqual(['기록6', '기록5', '기록4', '기록3', '기록2'])
  })
})

describe('UT-DASH-02 지금 처리할 일 / 다가오는 일정', () => {
  const p = product({ name: '이어폰' })
  const dl = (type: DeadlineType, days: number, title: string, overrides: Partial<Deadline> = {}) =>
    deadline(p.id, { type, dueDate: due(days), title, ...overrides })

  const deadlines = [
    dl('MAINTENANCE', 12, '필터 청소'), // 유지보수 임박 기준(7일) 밖 → 다가오는 일정
    dl('RETURN_DEADLINE', 2, '반품 마감'), // 임박
    dl('CUSTOM_REMINDER', -2, '서류 보내기'), // 2일 지남
    dl('WARRANTY_END', 25, '보증 만료'), // 보증 임박 기준 30일 안
    dl('RETURN_DEADLINE', -1, '지난 반품'), // 1일 지남
    dl('CUSTOM_REMINDER', 0, '오늘 할 일'),
    dl('CUSTOM_REMINDER', 66, '먼 일정'), // 30일 밖
    dl('CUSTOM_REMINDER', 1, '끝난 일', { status: 'DONE', completedDate: TODAY }),
  ]
  const d = buildDashboard(snapshotOf({ products: [p], deadlines }), TODAY)

  it('기한 지남 → 오늘 → 임박 순서 (마감일 순)', () => {
    expect(d.urgent.map((t) => t.deadline.title)).toEqual(['서류 보내기', '지난 반품', '오늘 할 일', '반품 마감', '보증 만료'])
    expect(d.urgent.map((t) => t.urgency)).toEqual(['OVERDUE', 'OVERDUE', 'TODAY', 'SOON', 'SOON'])
  })

  it('다가오는 일정은 임박 기준 밖의 30일 이내만, 같은 일정이 두 영역에 나오지 않는다', () => {
    expect(d.upcoming.map((t) => t.deadline.title)).toEqual(['필터 청소'])
    const ids = [...d.urgent, ...d.upcoming].map((t) => t.deadline.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).not.toContain(deadlines[6].id)
    expect(ids).not.toContain(deadlines[7].id)
  })

  it('급한 일이나 30일 안의 일정이 있으면 "다음 일정"은 없다', () => {
    expect(d.next).toBeNull()
    expect(urgentCount(snapshotOf({ products: [p], deadlines }), TODAY)).toBe(5)
  })

  it('30일 안에 할 일이 없으면 가장 가까운 다음 일정을 하나 보여 준다', () => {
    const far = [dl('WARRANTY_END', 400, '보증 만료'), dl('CUSTOM_REMINDER', 45, '먼 할 일'), dl('MAINTENANCE', 31, '정기 점검')]
    const e = buildDashboard(snapshotOf({ products: [p], deadlines: far }), TODAY)
    expect(e.urgent).toEqual([])
    expect(e.upcoming).toEqual([])
    expect(e.next?.deadline.title).toBe('정기 점검')
    expect(urgentCount(snapshotOf({ products: [p], deadlines: far }), TODAY)).toBe(0)
  })

  it('일정이 하나도 없으면 모두 비어 있다', () => {
    const e = buildDashboard(snapshotOf({ products: [p] }), TODAY)
    expect([e.urgent, e.upcoming, e.recentlyDone]).toEqual([[], [], []])
    expect(e.next).toBeNull()
    expect(e.hiddenInactive).toBe(0)
  })
})

describe('UT-DASH-03 비활성 제품', () => {
  it('반품 완료·판매·폐기 제품의 일정은 빼고 개수만 알린다', () => {
    const active = product({ name: '쓰는 중' })
    const returned = product({ name: '반품함', status: 'RETURNED' })
    const disposed = product({ name: '버림', status: 'DISPOSED' })
    const snap = snapshotOf({
      products: [active, returned, disposed],
      deadlines: [
        deadline(active.id, { dueDate: due(-1), title: '내 일정' }),
        deadline(returned.id, { dueDate: due(-1), title: '반품한 제품 마감' }),
        deadline(disposed.id, { type: 'WARRANTY_END', dueDate: due(10), title: '버린 제품 보증' }),
      ],
    })
    const d = buildDashboard(snap, TODAY)
    expect(d.urgent.map((t) => t.deadline.title)).toEqual(['내 일정'])
    expect(d.hiddenInactive).toBe(2)
    expect(d.activeProducts).toBe(1)
    expect(urgentCount(snap, TODAY)).toBe(1)
  })
})

describe('UT-DASH-04 완료된 작업', () => {
  it('최근 14일 안에 처리한 일정만 처리한 날짜 최신순', () => {
    const p = product()
    const snap = snapshotOf({
      products: [p],
      deadlines: [
        deadline(p.id, { title: '14일 전', status: 'DONE', completedDate: due(-14) }),
        deadline(p.id, { title: '15일 전', status: 'DONE', completedDate: due(-15) }),
        deadline(p.id, { title: '오늘', status: 'SKIPPED', completedDate: TODAY }),
        deadline(p.id, { title: '열림', dueDate: due(40) }),
      ],
    })
    expect(buildDashboard(snap, TODAY).recentlyDone.map((t) => t.deadline.title)).toEqual(['오늘', '14일 전'])
  })
})

describe('UT-DASH-05 관리 건', () => {
  it('준비 중 건은 지금 처리할 일·배지에 더하고, 진행 중 건은 오래 기록이 없는 건부터, 최근 종료 건은 따로', () => {
    const p = product({ name: '모니터' })
    const returned = product({ name: '반품한 이어폰', status: 'RETURNED' })
    const draft = serviceCase(p.id, { title: '반품 준비', type: 'RETURN', status: 'DRAFT', openedDate: TODAY })
    const fresh = serviceCase(p.id, { title: '최근 진행', status: 'IN_PROGRESS', openedDate: due(-2) })
    const stale = serviceCase(p.id, { title: '오래 대기', status: 'WAITING', openedDate: due(-9) })
    const refund = serviceCase(returned.id, { title: '환불 대기', type: 'RETURN', status: 'WAITING', openedDate: due(-5) })
    const closed = serviceCase(p.id, { title: '끝난 수리', status: 'COMPLETED', closedDate: due(-3) })
    const old = serviceCase(p.id, { title: '오래전 수리', status: 'COMPLETED', closedDate: due(-20) })
    const orphanDraft = serviceCase('missing', { title: '제품 없음', status: 'DRAFT' })
    const snap = snapshotOf({
      products: [p, returned],
      cases: [draft, fresh, stale, refund, closed, old, orphanDraft],
      deadlines: [deadline(p.id, { dueDate: due(1), title: '반품 마감' })],
    })
    const d = buildDashboard(snap, TODAY)
    expect(d.draftCases.map((c) => c.serviceCase.title)).toEqual(['반품 준비'])
    expect(d.activeCases.map((c) => [c.serviceCase.title, c.sinceLast])).toEqual([
      ['오래 대기', 9],
      ['환불 대기', 5],
      ['최근 진행', 2],
    ])
    expect(d.recentlyClosed.map((c) => c.serviceCase.title)).toEqual(['끝난 수리'])
    expect(urgentCount(snap, TODAY)).toBe(2) // 반품 마감(임박) + 준비 중 건 (제품 없는 건은 세지 않음)
  })
})
