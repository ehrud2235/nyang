// UT-DL: 일정 파생값 — 긴급도(유형별 임박 기준), 보증 상태 5종, 할 일 정렬·제외, 묶음, 제품별 요약
import { afterAll, describe, expect, it } from 'vitest'
import { addDays, todayLocal } from '../../src/domain/dates'
import {
  SOON_WINDOW,
  completedTasks,
  daysLeft,
  hiddenInactiveCount,
  isUrgent,
  openTasks,
  summarizeProducts,
  taskGroupOf,
  urgencyOf,
  warrantyOf,
  type TaskItem,
} from '../../src/domain/deadlines'
import { DEADLINE_TYPES, type Deadline, type DeadlineType } from '../../src/domain/types'
import { TODAY, deadline, product, serviceCase, snapshotOf } from './helpers'

const p = product()
const due = (days: number) => addDays(TODAY, days)
const dl = (type: DeadlineType, days: number, overrides: Partial<Deadline> = {}) => deadline(p.id, { type, dueDate: due(days), ...overrides })

describe('UT-DL-01 남은 일수·긴급도', () => {
  it('남은 일수는 달·해가 바뀌어도 달력 날짜 차이다', () => {
    expect(daysLeft({ dueDate: '2027-01-02' }, '2026-12-30')).toBe(3)
    expect(daysLeft({ dueDate: '2026-12-15' }, TODAY)).toBe(-1)
    expect(daysLeft({ dueDate: '2028-03-01' }, '2028-02-28')).toBe(2) // 윤년
  })

  it.each(DEADLINE_TYPES)('%s: 지남 / 오늘 / 임박 경계 / 경계 다음 날', (type) => {
    const w = SOON_WINDOW[type]
    expect(urgencyOf(dl(type, -1), TODAY)).toBe('OVERDUE')
    expect(urgencyOf(dl(type, 0), TODAY)).toBe('TODAY')
    expect(urgencyOf(dl(type, 1), TODAY)).toBe('SOON')
    expect(urgencyOf(dl(type, w), TODAY)).toBe('SOON')
    expect(urgencyOf(dl(type, w + 1), TODAY)).toBe('LATER')
  })

  it('유형별 임박 기준: 반품 3일, 보증 30일, 유지보수 7일, 할 일 3일', () => {
    expect(SOON_WINDOW).toEqual({ RETURN_DEADLINE: 3, WARRANTY_END: 30, MAINTENANCE: 7, CUSTOM_REMINDER: 3 })
  })

  it('처리한 일정(완료·건너뜀)은 긴급도가 없다', () => {
    expect(urgencyOf(dl('RETURN_DEADLINE', -5, { status: 'DONE', completedDate: TODAY }), TODAY)).toBeNull()
    expect(urgencyOf(dl('RETURN_DEADLINE', 1, { status: 'SKIPPED', completedDate: TODAY }), TODAY)).toBeNull()
  })

  it('지남·오늘·임박만 급한 일이다', () => {
    const item = (u: TaskItem['urgency']) => ({ urgency: u }) as TaskItem
    expect(['OVERDUE', 'TODAY', 'SOON', 'LATER', null].map((u) => isUrgent(item(u as TaskItem['urgency'])))).toEqual([true, true, true, false, false])
  })
})

describe('UT-DL-02 보증 상태', () => {
  const w = (start: number | null, end: number, overrides: Partial<Deadline> = {}) =>
    dl('WARRANTY_END', end, { startDate: start === null ? null : due(start), ...overrides })

  it('보증 기록이 없으면 NONE (다른 일정은 보지 않는다)', () => {
    expect(warrantyOf([], TODAY).state).toBe('NONE')
    expect(warrantyOf([dl('RETURN_DEADLINE', 5)], TODAY).state).toBe('NONE')
  })

  it('보증 중: 남은 기간이 30일보다 길면 ACTIVE', () => {
    const d = w(-8, 357)
    expect(warrantyOf([d], TODAY)).toEqual({ state: 'ACTIVE', deadline: d, end: due(357), daysLeft: 357, start: null })
  })

  it('만료 30일 전부터 만료일 당일까지 EXPIRING, 다음 날부터 EXPIRED', () => {
    expect(warrantyOf([w(-100, 31)], TODAY).state).toBe('ACTIVE')
    expect(warrantyOf([w(-100, 30)], TODAY)).toMatchObject({ state: 'EXPIRING', daysLeft: 30 })
    expect(warrantyOf([w(-100, 0)], TODAY)).toMatchObject({ state: 'EXPIRING', daysLeft: 0 })
    expect(warrantyOf([w(-100, -1)], TODAY)).toMatchObject({ state: 'EXPIRED', daysLeft: -1, end: due(-1) })
  })

  it('시작일이 오늘 이후면 NOT_STARTED, 시작일이 오늘이면 보증 중', () => {
    const later = w(1, 400)
    expect(warrantyOf([later], TODAY)).toEqual({ state: 'NOT_STARTED', deadline: later, end: due(400), daysLeft: 400, start: due(1) })
    expect(warrantyOf([w(0, 400)], TODAY).state).toBe('ACTIVE')
  })

  it('시작일이 없으면 종료일까지 보증 중으로 본다', () => {
    expect(warrantyOf([w(null, 100)], TODAY).state).toBe('ACTIVE')
  })

  it('확인함·알림 끔으로 처리해도 기간으로만 판단한다', () => {
    expect(warrantyOf([w(-8, 357, { status: 'DONE', completedDate: TODAY })], TODAY).state).toBe('ACTIVE')
    expect(warrantyOf([w(-100, 10, { status: 'SKIPPED', completedDate: TODAY })], TODAY).state).toBe('EXPIRING')
  })

  it('바로 이어지는 연장 보증은 마지막 종료일까지 이어서 계산한다', () => {
    const base = w(-30, 20) // 20일 남음 → 혼자면 EXPIRING
    const ext = w(21, 750) // 종료 다음 날 시작
    const ext2 = w(740, 1000) // 겹쳐서 시작
    const info = warrantyOf([ext2, base, ext], TODAY)
    expect(info).toMatchObject({ state: 'ACTIVE', deadline: base, end: due(1000), daysLeft: 1000 })
  })

  it('하루라도 비는 연장 보증은 잇지 않는다', () => {
    const base = w(-30, 20)
    const gap = w(22, 750)
    expect(warrantyOf([base, gap], TODAY)).toMatchObject({ state: 'EXPIRING', end: due(20), deadline: base })
  })

  it('겹치는 보증 중에서는 가장 늦게 끝나는 것을 쓴다', () => {
    const short = w(-30, 20)
    const long = w(-10, 200)
    expect(warrantyOf([short, long], TODAY)).toMatchObject({ state: 'ACTIVE', deadline: long, end: due(200) })
  })

  it('모두 지났으면 가장 늦게 끝난 보증, 모두 시작 전이면 가장 먼저 시작하는 보증', () => {
    const old1 = w(-800, -400)
    const old2 = w(-400, -10)
    expect(warrantyOf([old2, old1], TODAY)).toMatchObject({ state: 'EXPIRED', deadline: old2, end: due(-10) })
    const f1 = w(30, 400)
    const f2 = w(10, 300)
    expect(warrantyOf([f1, f2], TODAY)).toMatchObject({ state: 'NOT_STARTED', deadline: f2, start: due(10) })
  })

  it('지난 보증과 시작 전 보증만 있으면 시작 전이 우선이다', () => {
    expect(warrantyOf([w(-400, -10), w(10, 400)], TODAY).state).toBe('NOT_STARTED')
  })
})

describe('UT-DL-03 할 일 목록', () => {
  const stored = product({ name: '보관 중 제품', status: 'STORED' })
  const sold = product({ name: '판매한 제품', status: 'SOLD' })
  const returned = product({ name: '반품한 제품', status: 'RETURNED' })

  it('마감일 → 유형(반품·할 일·유지보수·보증) → 제목 순으로 정렬한다', () => {
    const a = dl('WARRANTY_END', 2, { title: '보증' })
    const b = dl('RETURN_DEADLINE', 2, { title: '반품' })
    const c = dl('CUSTOM_REMINDER', 2, { title: '나' })
    const d = dl('CUSTOM_REMINDER', 2, { title: '가' })
    const e = dl('MAINTENANCE', 2, { title: '점검' })
    const f = dl('WARRANTY_END', -3, { title: '지난 보증' })
    const snap = snapshotOf({ products: [p], deadlines: [a, b, c, d, e, f] })
    expect(openTasks(snap, TODAY).map((t) => t.deadline.title)).toEqual(['지난 보증', '반품', '가', '나', '점검', '보증'])
  })

  it('처리한 일정과 반품 완료·판매·폐기 제품의 일정은 빼고, 보관 중 제품은 포함한다', () => {
    const snap = snapshotOf({
      products: [p, stored, sold, returned],
      deadlines: [
        dl('RETURN_DEADLINE', 1, { title: '열림' }),
        dl('RETURN_DEADLINE', 1, { title: '완료', status: 'DONE', completedDate: TODAY }),
        deadline(stored.id, { title: '보관 제품 일정', dueDate: due(5) }),
        deadline(sold.id, { title: '판매 제품 일정', dueDate: due(1) }),
        deadline(returned.id, { title: '반품 제품 일정', dueDate: due(1) }),
        deadline(returned.id, { title: '반품 제품 완료', dueDate: due(1), status: 'DONE', completedDate: TODAY }),
        deadline('missing', { title: '제품 없는 일정' }),
      ],
    })
    const items = openTasks(snap, TODAY)
    expect(items.map((t) => t.deadline.title)).toEqual(['열림', '보관 제품 일정'])
    expect(items[1].product).toBe(stored)
    expect(items[0]).toMatchObject({ urgency: 'SOON', daysLeft: 1 })
    expect(hiddenInactiveCount(snap)).toBe(2)
  })

  it('처리한 일정은 처리한 날짜 최신순, since 이후만 고를 수 있다 (비활성 제품 포함)', () => {
    const snap = snapshotOf({
      products: [p, sold],
      deadlines: [
        dl('RETURN_DEADLINE', -5, { title: '5일 전 처리', status: 'DONE', completedDate: due(-5) }),
        dl('CUSTOM_REMINDER', -1, { title: '어제 건너뜀', status: 'SKIPPED', completedDate: due(-1) }),
        deadline(sold.id, { title: '오늘 처리', status: 'DONE', completedDate: TODAY }),
        dl('CUSTOM_REMINDER', 3, { title: '열림' }),
        dl('MAINTENANCE', -20, { title: '20일 전', status: 'DONE', completedDate: due(-20) }),
      ],
    })
    expect(completedTasks(snap, TODAY).map((t) => t.deadline.title)).toEqual(['오늘 처리', '어제 건너뜀', '5일 전 처리', '20일 전'])
    expect(completedTasks(snap, TODAY, due(-14)).map((t) => t.deadline.title)).toEqual(['오늘 처리', '어제 건너뜀', '5일 전 처리'])
    expect(completedTasks(snap, TODAY)[0].urgency).toBeNull()
  })

  it('관리 센터 묶음: 지남 / 오늘 / 7일 / 30일 / 나중', () => {
    const group = (days: number) => taskGroupOf({ daysLeft: days } as TaskItem)
    expect([-30, -1, 0, 1, 7, 8, 30, 31, 400].map(group)).toEqual(['OVERDUE', 'OVERDUE', 'TODAY', 'WEEK', 'WEEK', 'MONTH', 'MONTH', 'LATER', 'LATER'])
  })
})

describe('UT-DL-04 제품별 요약', () => {
  it('제품마다 보증 상태, 가장 가까운 열린 일정, 열린 일정 수', () => {
    const other = product({ name: '다른 제품', status: 'DISPOSED' })
    const empty = product({ name: '일정 없음' })
    const warranty = dl('WARRANTY_END', 357, { startDate: due(-8) })
    const ret = dl('RETURN_DEADLINE', -1)
    const done = dl('CUSTOM_REMINDER', -3, { status: 'DONE', completedDate: TODAY })
    const otherTask = deadline(other.id, { dueDate: due(4), type: 'CUSTOM_REMINDER', title: '정리' })
    const cases = [serviceCase(p.id, { status: 'IN_PROGRESS' }), serviceCase(p.id, { status: 'COMPLETED', closedDate: TODAY }), serviceCase(other.id, { status: 'DRAFT' })]
    const s = summarizeProducts(snapshotOf({ products: [p, other, empty], deadlines: [warranty, ret, done, otherTask], cases }), TODAY)
    expect(s.get(p.id)).toMatchObject({ warranty: { state: 'ACTIVE', end: due(357) }, openCount: 2, openCases: 1 })
    expect(s.get(other.id)!.openCases).toBe(1)
    expect(s.get(p.id)!.next!.deadline).toBe(ret)
    // 비활성 제품도 자기 요약은 보여 준다 (할 일 목록에서만 뺀다)
    expect(s.get(other.id)!.next!.deadline).toBe(otherTask)
    expect(s.get(empty.id)).toEqual({ warranty: { state: 'NONE', deadline: null, end: null, daysLeft: null, start: null }, next: null, openCount: 0, openCases: 0 })
  })
})

describe('UT-DL-05 사용자 지역 날짜 기준', () => {
  const original = process.env.TZ
  afterAll(() => {
    process.env.TZ = original
  })
  // 같은 순간(UTC 2026-12-15 15:30)에 서울은 16일 00:30, LA는 15일 07:30
  const instant = new Date(Date.UTC(2026, 11, 15, 15, 30, 0))
  const ret = deadline(p.id, { dueDate: '2026-12-16' })

  it.each([
    ['Asia/Seoul', 'TODAY', 0],
    ['America/Los_Angeles', 'SOON', 1],
    ['Pacific/Kiritimati', 'TODAY', 0],
    ['Pacific/Pago_Pago', 'SOON', 1],
  ] as const)('%s: 마감일 2026-12-16 → %s (남은 %i일)', (tz, urgency, left) => {
    process.env.TZ = tz
    const today = todayLocal(instant)
    expect(urgencyOf(ret, today)).toBe(urgency)
    expect(daysLeft(ret, today)).toBe(left)
  })
})
