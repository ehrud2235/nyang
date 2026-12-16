// UT-SVC-D: 일정 서비스 (R-04 반품 마감, R-05 보증, R-06 할 일) — 저장·기록·검증
import { describe, expect, it, vi } from 'vitest'
import { NotFoundError, ValidationError } from '../../src/domain/errors'
import { buildTimeline } from '../../src/domain/timeline'
import { emptyDeadlineForm, emptyRegistrationExtras, type DeadlineFormValues } from '../../src/domain/validation'
import type { DeadlineType } from '../../src/domain/types'
import {
  countDeadlineEvents,
  createDeadline,
  deleteDeadline,
  reopenDeadline,
  resolutionLabel,
  resolutionNoteOf,
  resolveDeadline,
  updateDeadline,
} from '../../src/services/deadlineService'
import { createProduct, registerProduct } from '../../src/services/productService'
import { NOW, TODAY, ctxOf, form, freshRepo } from './helpers'

const LATER = '2026-12-16T05:00:00.000Z'

async function setup() {
  const repo = await freshRepo()
  const p = await createProduct(await ctxOf(repo), form({ name: '무선 이어폰', purchaseDate: '2026-12-08' }))
  return { repo, p }
}

function values(type: DeadlineType, overrides: Partial<DeadlineFormValues> = {}): DeadlineFormValues {
  return { ...emptyDeadlineForm(type), ...overrides }
}

describe('UT-SVC-D-01 등록', () => {
  it('반품 마감: 일정(OPEN)과 출처가 적힌 등록 기록을 함께 저장한다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines).toEqual([d])
    expect(d).toMatchObject({ productId: p.id, type: 'RETURN_DEADLINE', title: '반품 마감', dueDate: '2026-12-15', status: 'OPEN', completedDate: null })
    const ev = snap.events.find((e) => e.type === 'DEADLINE_CREATED')!
    expect(ev).toMatchObject({ deadlineId: d.id, productId: p.id, date: TODAY, title: '반품 마감일 등록', description: '2026.12.15까지 · 판매자 정책 · 사용자 확인' })
    repo.close()
  })

  it('보증·유지보수·할 일의 등록 기록 문구', async () => {
    const { repo, p } = await setup()
    await createDeadline(await ctxOf(repo), p.id, values('WARRANTY_END', { startDate: '2026-12-08', dueDate: '2027-12-07', provider: '제조사' }))
    await createDeadline(await ctxOf(repo), p.id, values('MAINTENANCE', { title: '이어팁 교체', dueDate: '2027-03-01' }))
    await createDeadline(await ctxOf(repo), p.id, values('CUSTOM_REMINDER', { title: '', dueDate: '2026-12-20' }))
    const created = (await repo.loadSnapshot()).events.filter((e) => e.type === 'DEADLINE_CREATED').map((e) => `${e.title} | ${e.description}`)
    expect(created.sort()).toEqual(
      ['보증 기간 등록 | 2026.12.08 ~ 2027.12.07까지 · 제조사', '유지보수 일정 등록: 이어팁 교체 | 예정일 2027.03.01', '할 일 등록: 할 일 | 2026.12.20'].sort(),
    )
    repo.close()
  })

  it('잘못된 입력이면 아무것도 저장하지 않는다', async () => {
    const { repo, p } = await setup()
    const err = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-01' })).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ValidationError)
    expect((err as ValidationError).fields.dueDate).toContain('구매일(2026.12.08)보다 이른 날짜')
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines).toEqual([])
    expect(snap.events.map((e) => e.type)).toEqual(['PRODUCT_CREATED'])
    await expect(createDeadline(await ctxOf(repo), 'missing', values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))).rejects.toBeInstanceOf(NotFoundError)
    repo.close()
  })
})

describe('UT-SVC-D-02 수정', () => {
  it('바뀐 항목을 기록하고, 종류는 바꾸지 않는다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('WARRANTY_END', { dueDate: '2027-12-07' }))
    const r = await updateDeadline(await ctxOf(repo, TODAY, LATER), d.id, {
      ...values('RETURN_DEADLINE'),
      title: '보증 만료',
      dueDate: '2028-12-07',
      startDate: '2026-12-08',
      provider: '판매처 연장',
      note: '연장 보증 구입',
    })
    expect(r.changed).toEqual(['날짜: 2027.12.07 → 2028.12.07', '시작일: 없음 → 2026.12.08', '보증 제공: 없음 → 판매처 연장', '메모 변경'])
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines[0]).toMatchObject({ type: 'WARRANTY_END', dueDate: '2028-12-07', provider: '판매처 연장', createdAt: NOW, updatedAt: LATER })
    const ev = snap.events.find((e) => e.type === 'DEADLINE_UPDATED')!
    expect(ev).toMatchObject({ deadlineId: d.id, title: '보증 만료 변경', description: r.changed.join('\n') })
    repo.close()
  })

  it('바뀐 것이 없으면 저장하지 않는다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))
    const before = await repo.loadSnapshot()
    const r = await updateDeadline(await ctxOf(repo, TODAY, LATER), d.id, values('RETURN_DEADLINE', { title: ' 반품 마감 ', dueDate: '2026-12-15' }))
    expect(r.changed).toEqual([])
    expect(await repo.loadSnapshot()).toEqual(before)
    repo.close()
  })

  it('잘못된 입력·없는 일정은 거부한다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('WARRANTY_END', { dueDate: '2027-12-07' }))
    const err = await updateDeadline(await ctxOf(repo), d.id, values('WARRANTY_END', { dueDate: '2027-12-07', startDate: '2028-01-01' })).catch((e: unknown) => e)
    expect((err as ValidationError).fields).toEqual({ startDate: '시작일이 종료일보다 늦습니다' })
    await expect(updateDeadline(await ctxOf(repo), 'missing', values('WARRANTY_END'))).rejects.toBeInstanceOf(NotFoundError)
    expect((await repo.loadSnapshot()).deadlines[0].startDate).toBeNull()
    repo.close()
  })
})

describe('UT-SVC-D-03 처리(완료·건너뜀)', () => {
  it('완료: 처리 날짜와 메모를 처리 기록에 남기고 일정 메모는 그대로 둔다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15', note: '박스 보관' }))
    const done = await resolveDeadline(await ctxOf(repo, TODAY, LATER), d.id, { status: 'DONE', date: '2026-12-14', note: ' 택배 반송 ' })
    expect(done).toMatchObject({ status: 'DONE', completedDate: '2026-12-14', note: '박스 보관', updatedAt: LATER })
    const snap = await repo.loadSnapshot()
    const ev = snap.events.find((e) => e.type === 'DEADLINE_COMPLETED')!
    expect(ev).toMatchObject({
      deadlineId: d.id,
      date: '2026-12-14',
      title: '반품 마감 처리 완료',
      description: '반품 마감 2026.12.15\n택배 반송',
      data: { status: 'DONE', note: '택배 반송' },
    })
    expect(resolutionNoteOf(snap, d.id)).toBe('택배 반송')
    repo.close()
  })

  it('유형마다 처리 문구가 다르다 (반품 안 함 / 확인함 / 건너뜀)', async () => {
    expect(resolutionLabel('RETURN_DEADLINE', 'DONE')).toBe('처리 완료')
    expect(resolutionLabel('RETURN_DEADLINE', 'SKIPPED')).toBe('반품 안 함')
    expect(resolutionLabel('WARRANTY_END', 'DONE')).toBe('확인함')
    expect(resolutionLabel('WARRANTY_END', 'SKIPPED')).toBe('알림 끔')
    expect(resolutionLabel('MAINTENANCE', 'DONE')).toBe('완료')
    expect(resolutionLabel('CUSTOM_REMINDER', 'SKIPPED')).toBe('건너뜀')

    const { repo, p } = await setup()
    const r = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))
    const c = await createDeadline(await ctxOf(repo), p.id, values('CUSTOM_REMINDER', { title: '서류 보내기', dueDate: '2026-12-20' }))
    await resolveDeadline(await ctxOf(repo), r.id, { status: 'SKIPPED' })
    await resolveDeadline(await ctxOf(repo), c.id, { status: 'SKIPPED' })
    const titles = (await repo.loadSnapshot()).events.filter((e) => e.type === 'DEADLINE_COMPLETED').map((e) => e.title)
    expect(titles.sort()).toEqual(['반품 안 함', '서류 보내기 건너뜀'].sort())
    // 날짜를 안 주면 오늘
    expect((await repo.loadSnapshot()).deadlines.every((d) => d.completedDate === TODAY)).toBe(true)
    repo.close()
  })

  it('미래 날짜·잘못된 날짜·긴 메모는 거부하고 저장하지 않는다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))
    const before = await repo.loadSnapshot()
    const future = await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: '2026-12-17' }).catch((e: unknown) => e)
    expect((future as ValidationError).fields).toEqual({ date: '오늘 이후 날짜로 처리할 수 없습니다' })
    const bad = await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: '2026-13-01', note: '가'.repeat(1001) }).catch((e: unknown) => e)
    expect(Object.keys((bad as ValidationError).fields).sort()).toEqual(['date', 'note'])
    const empty = await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE', date: '' }).catch((e: unknown) => e)
    expect((empty as ValidationError).fields).toEqual({ date: '처리한 날짜를 입력하세요' })
    expect(await repo.loadSnapshot()).toEqual(before)
    repo.close()
  })

  it('이미 처리한 일정은 다시 처리하지 않는다 (다른 화면에서 먼저 처리한 경우)', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))
    await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE' })
    await expect(resolveDeadline(await ctxOf(repo), d.id, { status: 'SKIPPED' })).rejects.toThrow('이미 처리한 일정입니다')
    expect((await repo.loadSnapshot()).events.filter((e) => e.type === 'DEADLINE_COMPLETED')).toHaveLength(1)
    repo.close()
  })
})

describe('UT-SVC-D-04 되돌리기', () => {
  it('할 일로 되돌리고 기록을 남긴다. 다시 처리하면 최신 처리 메모를 쓴다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))
    await resolveDeadline(await ctxOf(repo, TODAY, '2026-12-16T03:00:01.000Z'), d.id, { status: 'DONE', note: '처음 메모' })
    const reopened = await reopenDeadline(await ctxOf(repo, TODAY, '2026-12-16T03:00:02.000Z'), d.id)
    expect(reopened).toMatchObject({ status: 'OPEN', completedDate: null })
    let snap = await repo.loadSnapshot()
    expect(snap.events.find((e) => e.type === 'DEADLINE_UPDATED')).toMatchObject({ title: '반품 마감 다시 열기', description: '처리 완료 처리를 취소했습니다' })

    await resolveDeadline(await ctxOf(repo, TODAY, '2026-12-16T03:00:03.000Z'), d.id, { status: 'SKIPPED' })
    snap = await repo.loadSnapshot()
    expect(resolutionNoteOf(snap, d.id)).toBe('')
    expect(snap.events.filter((e) => e.deadlineId === d.id).map((e) => e.type)).toHaveLength(4)
    repo.close()
  })

  it('열린 일정을 되돌리면 아무것도 하지 않는다', async () => {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, values('CUSTOM_REMINDER', { dueDate: '2026-12-20' }))
    const before = await repo.loadSnapshot()
    expect(await reopenDeadline(await ctxOf(repo), d.id)).toEqual(d)
    expect(await repo.loadSnapshot()).toEqual(before)
    repo.close()
  })
})

describe('UT-SVC-D-05 삭제', () => {
  it('일정과 그 일정의 기록만 지운다', async () => {
    const { repo, p } = await setup()
    const keep = await createDeadline(await ctxOf(repo), p.id, values('WARRANTY_END', { dueDate: '2027-12-07' }))
    const d = await createDeadline(await ctxOf(repo), p.id, values('RETURN_DEADLINE', { dueDate: '2026-12-15' }))
    await resolveDeadline(await ctxOf(repo), d.id, { status: 'DONE' })
    await reopenDeadline(await ctxOf(repo), d.id)
    expect(countDeadlineEvents(await repo.loadSnapshot(), d.id)).toBe(3)

    await deleteDeadline(await ctxOf(repo), d.id)
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines.map((x) => x.id)).toEqual([keep.id])
    expect(snap.events.filter((e) => e.deadlineId === d.id)).toEqual([])
    expect(snap.events.map((e) => e.type).sort()).toEqual(['DEADLINE_CREATED', 'PRODUCT_CREATED'])
    await expect(deleteDeadline(await ctxOf(repo), d.id)).rejects.toBeInstanceOf(NotFoundError)
    repo.close()
  })
})

describe('UT-SVC-D-06 등록 폼에서 반품·보증 함께 저장', () => {
  it('제품·반품 마감·보증을 한 번에 저장하고, 기록은 등록 → 반품 → 보증 순서', async () => {
    const repo = await freshRepo()
    const commit = vi.spyOn(repo, 'commit')
    const p = await registerProduct(await ctxOf(repo), form({ name: '무선 이어폰', purchaseDate: '2026-12-08' }), {
      returnDueDate: '2026-12-15',
      warrantyStartDate: '2026-12-08',
      warrantyEndDate: '2027-12-07',
      warrantyProvider: '제조사',
    })
    expect(commit).toHaveBeenCalledTimes(1)
    const snap = await repo.loadSnapshot()
    expect(snap.products).toEqual([p])
    expect(snap.deadlines.map((d) => d.type).sort()).toEqual(['RETURN_DEADLINE', 'WARRANTY_END'])
    expect(snap.deadlines.every((d) => d.productId === p.id && d.status === 'OPEN')).toBe(true)
    const timeline = buildTimeline(p, snap.events).map((i) => i.title)
    expect(timeline).toEqual(['제품 구매', '제품 등록', '반품 마감일 등록', '보증 기간 등록'])
    repo.close()
  })

  it('날짜를 비우면 제품만 저장한다', async () => {
    const repo = await freshRepo()
    await registerProduct(await ctxOf(repo), form({ name: '키보드' }), emptyRegistrationExtras())
    const snap = await repo.loadSnapshot()
    expect(snap.products).toHaveLength(1)
    expect(snap.deadlines).toEqual([])
    repo.close()
  })

  it('제품과 일정 오류를 한 번에 알려 주고 아무것도 저장하지 않는다', async () => {
    const repo = await freshRepo()
    const err = await registerProduct(await ctxOf(repo), form({ name: ' ', purchaseDate: '2026-12-08' }), {
      ...emptyRegistrationExtras(),
      returnDueDate: '2026-12-01',
      warrantyStartDate: '2027-01-01',
    }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ValidationError)
    expect(Object.keys((err as ValidationError).fields).sort()).toEqual(['name', 'returnDueDate', 'warrantyEndDate'])
    const snap = await repo.loadSnapshot()
    expect([snap.products, snap.deadlines, snap.events]).toEqual([[], [], []])
    repo.close()
  })
})
