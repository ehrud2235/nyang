// UT-MNT: 유지보수 반복 일정·완료 이력·다음 예정일 제안 (R-09, TC-11, DEC-08)
import { describe, expect, it } from 'vitest'
import { lastDoneOf, maintenanceHistory, repeatLabel, resolutionOf, suggestNextDue } from '../../src/domain/deadlines'
import { ValidationError } from '../../src/domain/errors'
import { emptyDeadlineForm, type DeadlineFormValues } from '../../src/domain/validation'
import {
  autoNextDeadline,
  createDeadline,
  reopenDeadline,
  resolutionNoteOf,
  resolveDeadline,
  updateDeadline,
} from '../../src/services/deadlineService'
import { createProduct } from '../../src/services/productService'
import { TODAY, ctxOf, deadline, form, freshRepo, snapshotOf } from './helpers'

const t = (ms: number) => `2026-12-16T03:00:00.${String(ms).padStart(3, '0')}Z`

function filter(overrides: Partial<DeadlineFormValues> = {}): DeadlineFormValues {
  return { ...emptyDeadlineForm('MAINTENANCE'), title: '필터 교체', dueDate: '2026-12-20', repeatEvery: '6', repeatUnit: 'MONTH', note: '정품 필터', ...overrides }
}

async function setup() {
  const repo = await freshRepo()
  const p = await createProduct(await ctxOf(repo), form({ name: '공기청정기', purchaseDate: '2026-06-01' }))
  const d = await createDeadline(await ctxOf(repo), p.id, filter())
  return { repo, p, d }
}

describe('UT-MNT-01 반복 표시와 다음 예정일 제안', () => {
  it('반복 문구', () => {
    expect(repeatLabel({ every: 6, unit: 'MONTH' })).toBe('6개월마다')
    expect(repeatLabel({ every: 1, unit: 'MONTH' })).toBe('매월')
    expect(repeatLabel({ every: 1, unit: 'WEEK' })).toBe('매주')
    expect(repeatLabel({ every: 2, unit: 'YEAR' })).toBe('2년마다')
    expect(repeatLabel({ every: 10, unit: 'DAY' })).toBe('10일마다')
  })

  it('완료하면 완료한 날 + 주기', () => {
    const d = deadline('p', { type: 'MAINTENANCE', dueDate: '2026-12-20', repeat: { every: 6, unit: 'MONTH' } })
    expect(suggestNextDue(d, 'DONE', '2026-12-16')).toBe('2027-06-16')
    expect(suggestNextDue({ ...d, repeat: { every: 2, unit: 'WEEK' } }, 'DONE', '2026-12-25')).toBe('2027-01-08')
    expect(suggestNextDue({ ...d, repeat: { every: 1, unit: 'YEAR' } }, 'DONE', '2028-02-29')).toBe('2029-02-28')
  })

  it('건너뛰면 원래 예정일에서 주기를 잇고, 처리한 날 이후의 첫 날짜 (월말 보정이 쌓이지 않음)', () => {
    const d = deadline('p', { type: 'MAINTENANCE', dueDate: '2026-01-31', repeat: { every: 1, unit: 'MONTH' } })
    expect(suggestNextDue(d, 'SKIPPED', '2026-01-20')).toBe('2026-02-28')
    expect(suggestNextDue(d, 'SKIPPED', '2026-03-15')).toBe('2026-03-31')
    expect(suggestNextDue(d, 'SKIPPED', '2026-03-31')).toBe('2026-04-30')
  })

  it('반복이 없거나 유지보수가 아니면 제안하지 않는다', () => {
    expect(suggestNextDue(deadline('p', { type: 'MAINTENANCE', repeat: null }), 'DONE', TODAY)).toBeNull()
    expect(suggestNextDue(deadline('p', { type: 'CUSTOM_REMINDER', repeat: { every: 1, unit: 'WEEK' } }), 'DONE', TODAY)).toBeNull()
  })
})

describe('UT-MNT-02 반복 유지보수 등록·수정', () => {
  it('반복 주기를 저장하고 등록 기록에 남긴다', async () => {
    const { repo, d } = await setup()
    expect(d).toMatchObject({ type: 'MAINTENANCE', title: '필터 교체', repeat: { every: 6, unit: 'MONTH' }, status: 'OPEN' })
    const snap = await repo.loadSnapshot()
    expect(snap.events.find((e) => e.type === 'DEADLINE_CREATED')).toMatchObject({ title: '유지보수 일정 등록: 필터 교체', description: '예정일 2026.12.20 · 6개월마다' })
    repo.close()
  })

  it('주기를 바꾸면 변경 기록에 남는다', async () => {
    const { repo, d } = await setup()
    const r = await updateDeadline(await ctxOf(repo), d.id, filter({ repeatEvery: '1', repeatUnit: 'YEAR' }))
    expect(r.changed).toEqual(['반복: 6개월마다 → 매년'])
    const off = await updateDeadline(await ctxOf(repo), d.id, filter({ repeatEvery: '' }))
    expect(off.changed).toEqual(['반복: 매년 → 반복 안 함'])
    expect(off.deadline.repeat).toBeNull()
    repo.close()
  })
})

describe('UT-MNT-03 완료: 이력·비용·다음 일정 (TC-11, 시나리오 D)', () => {
  it('완료 기록과 다음 일정을 한 번에 저장한다', async () => {
    const { repo, p, d } = await setup()
    await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: TODAY, note: '필터 2개 교체', cost: '35,000', nextDueDate: '2027-06-16' })
    const snap = await repo.loadSnapshot()
    const done = snap.deadlines.find((x) => x.id === d.id)!
    expect(done).toMatchObject({ status: 'DONE', completedDate: TODAY, note: '정품 필터' })
    const next = snap.deadlines.find((x) => x.id !== d.id)!
    expect(next).toMatchObject({ productId: p.id, type: 'MAINTENANCE', title: '필터 교체', dueDate: '2027-06-16', status: 'OPEN', note: '정품 필터', repeat: { every: 6, unit: 'MONTH' } })
    const ev = snap.events.find((e) => e.type === 'MAINTENANCE_COMPLETED')!
    expect(ev).toMatchObject({
      deadlineId: d.id,
      date: TODAY,
      title: '필터 교체 완료',
      description: '유지보수 2026.12.20\n필터 2개 교체\n비용 35,000원\n다음 예정일 2027.06.16',
      data: { status: 'DONE', note: '필터 2개 교체', cost: 35000, nextDueDate: '2027-06-16', nextDeadlineId: next.id },
    })
    // 처리 기록 → 다음 일정 등록 기록 순서
    const created = snap.events.find((e) => e.deadlineId === next.id && e.type === 'DEADLINE_CREATED')!
    expect(ev.createdAt < created.createdAt).toBe(true)
    expect(resolutionOf(snap, d.id)).toEqual({ note: '필터 2개 교체', cost: 35000, nextDueDate: '2027-06-16' })
    expect(resolutionNoteOf(snap, d.id)).toBe('필터 2개 교체')
    repo.close()
  })

  it('다음 예정일을 비우면 다음 일정을 만들지 않는다', async () => {
    const { repo, d } = await setup()
    await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: TODAY, nextDueDate: '' })
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines).toHaveLength(1)
    expect(snap.events.find((e) => e.type === 'MAINTENANCE_COMPLETED')?.data).toMatchObject({ cost: null, nextDueDate: null, nextDeadlineId: null })
    repo.close()
  })

  it('잘못된 비용·다음 예정일은 거부하고 아무것도 바꾸지 않는다', async () => {
    const { repo, d } = await setup()
    const before = await repo.loadSnapshot()
    for (const [input, key, msg] of [
      [{ cost: '-1' }, 'cost', '0 이상의 금액을 입력하세요'],
      [{ nextDueDate: '2026-12-16' }, 'nextDueDate', '다음 예정일은 처리한 날짜(2026.12.16) 이후여야 합니다'],
      [{ nextDueDate: '2026-12-01' }, 'nextDueDate', '다음 예정일은 처리한 날짜(2026.12.16) 이후여야 합니다'],
      [{ nextDueDate: '2027-02-30' }, 'nextDueDate', '올바른 날짜가 아닙니다 (YYYY-MM-DD)'],
    ] as const) {
      const e = (await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: TODAY, ...input }).catch((x: unknown) => x)) as ValidationError
      expect(e).toBeInstanceOf(ValidationError)
      expect(e.fields[key]).toBe(msg)
    }
    expect(await repo.loadSnapshot()).toEqual(before)
    repo.close()
  })

  it('건너뛰기도 다음 일정을 만들 수 있고, 처리 기록은 일정 처리로 남는다', async () => {
    const { repo, d } = await setup()
    await resolveDeadline(await ctxOf(repo), d.id, { status: 'SKIPPED', date: TODAY, note: '필터 재고 없음', nextDueDate: '2027-06-20' })
    const snap = await repo.loadSnapshot()
    expect(snap.events.find((e) => e.deadlineId === d.id && e.type === 'DEADLINE_COMPLETED')).toMatchObject({
      title: '필터 교체 건너뜀',
      data: { status: 'SKIPPED', cost: null, nextDueDate: '2027-06-20' },
    })
    expect(snap.deadlines.filter((x) => x.status === 'OPEN').map((x) => x.dueDate)).toEqual(['2027-06-20'])
    repo.close()
  })

  it('유지보수가 아닌 일정은 비용·다음 예정일을 받지 않는다', async () => {
    const { repo, p } = await setup()
    const r = await createDeadline(await ctxOf(repo), p.id, { ...emptyDeadlineForm('CUSTOM_REMINDER'), title: '문의', dueDate: '2026-12-18' })
    await resolveDeadline(await ctxOf(repo), r.id, { status: 'DONE', date: TODAY, cost: '1000', nextDueDate: '2027-01-01' })
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines.filter((x) => x.type === 'CUSTOM_REMINDER')).toHaveLength(1)
    expect(snap.events.find((e) => e.deadlineId === r.id && e.type === 'DEADLINE_COMPLETED')?.data).toEqual({ status: 'DONE', note: null })
    repo.close()
  })
})

describe('UT-MNT-04 되돌리기', () => {
  it('손대지 않은 다음 일정은 함께 지운다', async () => {
    const { repo, d } = await setup()
    await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: TODAY, nextDueDate: '2027-06-16' })
    const mid = await repo.loadSnapshot()
    const next = autoNextDeadline(mid, d.id)!
    expect(next.dueDate).toBe('2027-06-16')
    await reopenDeadline(await ctxOf(repo, TODAY, t(5)), d.id)
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines.map((x) => [x.id, x.status])).toEqual([[d.id, 'OPEN']])
    expect(snap.events.some((e) => e.deadlineId === next.id)).toBe(false)
    expect(snap.events.find((e) => e.type === 'DEADLINE_UPDATED')?.description).toBe('완료 처리를 취소했습니다\n함께 만든 다음 일정(2027.06.16)을 지웠습니다')
    expect(maintenanceHistory(snap, d.productId)).toEqual([])
    repo.close()
  })

  it('수정한 다음 일정은 남긴다', async () => {
    const { repo, d } = await setup()
    await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: TODAY, nextDueDate: '2027-06-16' })
    const next = autoNextDeadline(await repo.loadSnapshot(), d.id)!
    await updateDeadline(await ctxOf(repo, TODAY, t(5)), next.id, filter({ dueDate: '2027-07-01' }))
    expect(autoNextDeadline(await repo.loadSnapshot(), d.id)).toBeNull()
    await reopenDeadline(await ctxOf(repo, TODAY, t(9)), d.id)
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines.filter((x) => x.status === 'OPEN').map((x) => x.dueDate).sort()).toEqual(['2026-12-20', '2027-07-01'])
    repo.close()
  })
})

describe('UT-MNT-05 이력과 지난번 완료일', () => {
  it('처리한 유지보수를 최신순으로, 지난번 완료는 같은 이름 기준', () => {
    const a = deadline('p', { type: 'MAINTENANCE', title: '필터 교체', status: 'DONE', completedDate: '2026-06-10', dueDate: '2026-06-12' })
    const b = deadline('p', { type: 'MAINTENANCE', title: '필터 교체', status: 'SKIPPED', completedDate: '2026-09-01', dueDate: '2026-09-01' })
    const c = deadline('p', { type: 'MAINTENANCE', title: '필터 교체', status: 'OPEN', dueDate: '2026-12-20' })
    const other = deadline('p', { type: 'MAINTENANCE', title: '센서 청소', status: 'DONE', completedDate: '2026-11-01' })
    const reminder = deadline('p', { type: 'CUSTOM_REMINDER', status: 'DONE', completedDate: '2026-12-01' })
    const elsewhere = deadline('q', { type: 'MAINTENANCE', title: '필터 교체', status: 'DONE', completedDate: '2026-12-01' })
    const snap = snapshotOf({ deadlines: [a, b, c, other, reminder, elsewhere] })
    expect(maintenanceHistory(snap, 'p').map((r) => r.deadline.id)).toEqual([other.id, b.id, a.id])
    expect(lastDoneOf(snap, c)).toBe('2026-06-10')
    expect(lastDoneOf(snap, other)).toBeNull()
  })
})
