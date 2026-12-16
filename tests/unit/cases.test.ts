// UT-CASE: 관리 건 파생 값과 입력 검사 (R-08)
import { describe, expect, it } from 'vitest'
import { CREATABLE_STATUSES, caseStepIndex, closedCases, isClosedStatus, joinRecordText, lastCaseDate, openCases, splitRecordText } from '../../src/domain/cases'
import { CASE_STATUSES } from '../../src/domain/types'
import { emptyCaseForm, validateCase, validateRecord, validateStatusChange } from '../../src/domain/validation'
import { TODAY, event, product, serviceCase, snapshotOf } from './helpers'

describe('UT-CASE-01 상태와 단계', () => {
  it('완료·거절됨·취소됨만 종료 상태', () => {
    expect(CASE_STATUSES.filter(isClosedStatus)).toEqual(['COMPLETED', 'REJECTED', 'CANCELLED'])
  })
  it('진행 단계: 준비 → 접수 → 대기·진행 → 종료', () => {
    expect(CASE_STATUSES.map(caseStepIndex)).toEqual([0, 1, 2, 2, 3, 3, 3])
  })
})

describe('UT-CASE-02 진행 중·종료 목록', () => {
  const p = product({ name: '모니터' })
  const sold = product({ name: '판 물건', status: 'SOLD' })

  it('준비 중 → 오래 기록이 없는 건 순, 종료 건과 제품 없는 건은 뺀다. 비활성 제품의 건도 보여 준다', () => {
    const a = serviceCase(p.id, { title: '최근 기록', status: 'IN_PROGRESS', openedDate: '2026-12-01' })
    const b = serviceCase(p.id, { title: '오래 기록 없음', status: 'WAITING', openedDate: '2026-12-05' })
    const c = serviceCase(p.id, { title: '준비', status: 'DRAFT', openedDate: TODAY })
    const d = serviceCase(p.id, { title: '끝남', status: 'COMPLETED', closedDate: '2026-12-10' })
    const e = serviceCase(sold.id, { title: '환불 대기', status: 'WAITING', openedDate: '2026-12-08' })
    const orphan = serviceCase('missing', { title: '제품 없음' })
    const snap = snapshotOf({
      products: [p, sold],
      cases: [a, b, c, d, e, orphan],
      events: [event(p.id, { caseId: a.id, date: '2026-12-14' })],
    })
    const items = openCases(snap, TODAY)
    expect(items.map((i) => i.serviceCase.title)).toEqual(['준비', '오래 기록 없음', '환불 대기', '최근 기록'])
    expect(items.find((i) => i.serviceCase.id === a.id)).toMatchObject({ lastDate: '2026-12-14', sinceLast: 2 })
    expect(items.find((i) => i.serviceCase.id === b.id)).toMatchObject({ lastDate: '2026-12-05', sinceLast: 11 })
  })

  it('마지막 기록일은 건의 기록만 보고 후속 일정 기록은 제외한다', () => {
    const c = serviceCase(p.id, { openedDate: '2026-12-10' })
    const snap = snapshotOf({
      products: [p],
      cases: [c],
      events: [
        event(p.id, { caseId: c.id, date: '2026-12-12' }),
        event(p.id, { caseId: c.id, deadlineId: 'd1', date: '2026-12-15' }),
        event(p.id, { caseId: null, date: '2026-12-16' }),
      ],
    })
    expect(lastCaseDate(snap, c)).toBe('2026-12-12')
  })

  it('종료된 건은 종료일 최신순, since 이후만', () => {
    const snap = snapshotOf({
      products: [p],
      cases: [
        serviceCase(p.id, { title: '오래전', status: 'COMPLETED', closedDate: '2026-11-01' }),
        serviceCase(p.id, { title: '어제', status: 'REJECTED', closedDate: '2026-12-15' }),
        serviceCase(p.id, { title: '사흘 전', status: 'CANCELLED', closedDate: '2026-12-13' }),
        serviceCase(p.id, { title: '진행 중', status: 'IN_PROGRESS' }),
      ],
    })
    expect(closedCases(snap, TODAY).map((i) => i.serviceCase.title)).toEqual(['어제', '사흘 전', '오래전'])
    expect(closedCases(snap, TODAY, '2026-12-02').map((i) => i.serviceCase.title)).toEqual(['어제', '사흘 전'])
  })
})

describe('UT-CASE-03 기록 내용 나누기', () => {
  it('첫 줄은 제목, 나머지는 설명', () => {
    expect(splitRecordText('  배송 완료  ')).toEqual({ title: '배송 완료', description: '' })
    expect(splitRecordText('서비스센터 통화\n부품 입고까지 3일\n택배 접수 예정')).toEqual({ title: '서비스센터 통화', description: '부품 입고까지 3일\n택배 접수 예정' })
  })
  it('첫 줄이 길면 잘라 제목으로 쓰고 전체를 설명에 남기며, 다시 합치면 원래 내용이 된다', () => {
    const long = '가'.repeat(70)
    const r = splitRecordText(long)
    expect(r.title).toBe(`${'가'.repeat(59)}…`)
    expect(r.description).toBe(long)
    expect(joinRecordText(r.title, r.description)).toBe(long)
    const multi = '서비스센터 통화\n부품 입고까지 3일'
    const m = splitRecordText(multi)
    expect(joinRecordText(m.title, m.description)).toBe(multi)
  })
})

describe('UT-CASE-04 관리 건 입력', () => {
  it('제목 필수, 공백 다듬기, 비용은 금액 규칙', () => {
    const ok = validateCase({ ...emptyCaseForm('REPAIR', TODAY), title: ' 화면 깜빡임 ', counterparty: ' 서비스센터 ', cost: '30,000' }, TODAY, CREATABLE_STATUSES)
    expect(ok).toEqual({
      ok: true,
      value: { type: 'REPAIR', title: '화면 깜빡임', status: 'SUBMITTED', openedDate: TODAY, counterparty: '서비스센터', referenceNumber: '', cost: 30000, description: '' },
    })
    const bad = validateCase({ ...emptyCaseForm('REPAIR', TODAY), title: ' ', cost: '-1' }, TODAY, CREATABLE_STATUSES)
    expect(bad.ok ? {} : bad.errors).toEqual({ title: '제목을 입력하세요 (예: 화면 깜빡임 수리)', cost: '0 이상의 금액을 입력하세요' })
  })

  it('시작일은 필수이고 오늘 이후일 수 없다', () => {
    const future = validateCase({ ...emptyCaseForm('REPAIR', TODAY), title: '수리', openedDate: '2026-12-17' }, TODAY, CREATABLE_STATUSES)
    expect(future.ok ? '' : future.errors.openedDate).toBe('시작일은 오늘 이후일 수 없습니다')
    const empty = validateCase({ ...emptyCaseForm('REPAIR', TODAY), title: '수리', openedDate: '' }, TODAY, CREATABLE_STATUSES)
    expect(empty.ok ? '' : empty.errors.openedDate).toBe('시작일을 입력하세요')
  })

  it('만들 때 종료 상태·알 수 없는 종류는 고를 수 없다', () => {
    const closed = validateCase({ ...emptyCaseForm('REPAIR', TODAY), title: '수리', status: 'COMPLETED' }, TODAY, CREATABLE_STATUSES)
    expect(closed.ok ? '' : closed.errors.status).toBe('상태를 선택하세요')
    const unknown = validateCase({ ...emptyCaseForm('REPAIR', TODAY), title: '수리', type: 'REFUND' }, TODAY, CREATABLE_STATUSES)
    expect(unknown.ok ? '' : unknown.errors.type).toBe('관리 건 종류를 선택하세요')
  })

  it('길이 제한: 제목 80, 상대방·접수번호 60, 설명 2000', () => {
    const r = validateCase(
      { ...emptyCaseForm('REPAIR', TODAY), title: '가'.repeat(81), counterparty: '나'.repeat(61), referenceNumber: '1'.repeat(61), description: '다'.repeat(2001) },
      TODAY,
      CREATABLE_STATUSES,
    )
    expect(r.ok ? [] : Object.keys(r.errors).sort()).toEqual(['counterparty', 'description', 'referenceNumber', 'title'])
  })
})

describe('UT-CASE-05 상태 변경 입력', () => {
  const current = serviceCase('p', { status: 'SUBMITTED', openedDate: '2026-12-10' })
  const base = { status: 'IN_PROGRESS', date: TODAY, note: '', cost: '' }

  it('같은 상태·미래 날짜·시작일보다 이른 날짜는 거부한다', () => {
    const same = validateStatusChange({ ...base, status: 'SUBMITTED' }, current, TODAY)
    expect(same.ok ? '' : same.errors.status).toBe('지금과 같은 상태입니다')
    const future = validateStatusChange({ ...base, date: '2026-12-17' }, current, TODAY)
    expect(future.ok ? '' : future.errors.date).toBe('오늘 이후 날짜로 기록할 수 없습니다')
    const early = validateStatusChange({ ...base, date: '2026-12-09' }, current, TODAY)
    expect(early.ok ? '' : early.errors.date).toBe('시작일(2026.12.10)보다 이를 수 없습니다')
  })

  it('시작일 당일·메모·비용', () => {
    const r = validateStatusChange({ status: 'COMPLETED', date: '2026-12-10', note: ' 메인보드 교체 ', cost: '45000' }, current, TODAY)
    expect(r).toEqual({ ok: true, value: { status: 'COMPLETED', date: '2026-12-10', note: '메인보드 교체', cost: 45000 } })
    const bad = validateStatusChange({ ...base, note: '가'.repeat(1001), cost: 'abc' }, current, TODAY)
    expect(bad.ok ? [] : Object.keys(bad.errors).sort()).toEqual(['cost', 'note'])
  })
})

describe('UT-CASE-06 기록 입력', () => {
  it('내용 필수, 날짜는 오늘까지, 관리 건 기록은 시작일 이후', () => {
    expect(validateRecord({ date: TODAY, text: ' 배송 완료 ' }, TODAY)).toEqual({ ok: true, value: { date: TODAY, text: '배송 완료' } })
    const empty = validateRecord({ date: TODAY, text: '  ' }, TODAY)
    expect(empty.ok ? '' : empty.errors.text).toBe('내용을 입력하세요')
    const future = validateRecord({ date: '2026-12-17', text: '예정' }, TODAY)
    expect(future.ok ? '' : future.errors.date).toContain("앞으로 할 일은 '할 일'로 등록하세요")
    const early = validateRecord({ date: '2026-12-09', text: '통화' }, TODAY, '2026-12-10')
    expect(early.ok ? '' : early.errors.date).toBe('관리 건 시작일(2026.12.10)보다 이를 수 없습니다')
    const long = validateRecord({ date: TODAY, text: '가'.repeat(2001) }, TODAY)
    expect(long.ok ? '' : long.errors.text).toBe('내용은 2000자 이하로 입력하세요')
  })
})
