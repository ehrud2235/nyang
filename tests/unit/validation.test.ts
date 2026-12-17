// UT-VAL: 입력 검증 (R-01, TC-01/TC-02, E2E-V01의 기준)
import { describe, expect, it } from 'vitest'
import {
  deadlineToForm,
  emptyDeadlineForm,
  emptyProductForm,
  emptyRegistrationExtras,
  parseMoney,
  parseOptionalDate,
  productToForm,
  validateDeadline,
  validateProduct,
  validateRegistration,
  validateRegistrationExtras,
} from '../../src/domain/validation'
import { TODAY, deadline, form, product } from './helpers'

describe('UT-VAL-01 금액', () => {
  it.each([
    ['', null],
    ['  ', null],
    ['159000', 159000],
    ['159,000', 159000],
    ['159,000원', 159000],
    [' 1 590 000 ', 1590000],
    ['0', 0],
    ['9999999999', 9999999999],
  ])('%j → %j', (raw, value) => {
    expect(parseMoney(raw)).toEqual({ ok: true, value })
  })
  it.each([
    ['-1000', '0 이상의 금액을 입력하세요'],
    ['12.5', '원 단위 정수로 입력하세요'],
    ['abc', '숫자만 입력하세요'],
    ['1e5', '숫자만 입력하세요'],
    ['10000000000', '금액이 너무 큽니다'],
  ])('%j → 오류', (raw, error) => {
    expect(parseMoney(raw)).toEqual({ ok: false, error })
  })
})

describe('UT-VAL-02 날짜', () => {
  it('빈 값은 null, 올바른 날짜는 그대로', () => {
    expect(parseOptionalDate('')).toEqual({ ok: true, value: null })
    expect(parseOptionalDate('2026-12-08')).toEqual({ ok: true, value: '2026-12-08' })
  })
  it('존재하지 않는 날짜는 오류', () => {
    expect(parseOptionalDate('2026-02-30').ok).toBe(false)
    expect(parseOptionalDate('2026/12/08').ok).toBe(false)
  })
})

describe('UT-VAL-03 제품 입력', () => {
  it('제품명만 있어도 등록할 수 있다', () => {
    const r = validateProduct(form({ name: '무선 이어폰' }), TODAY)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value).toMatchObject({ name: '무선 이어폰', category: 'OTHER', status: 'IN_USE', purchaseDate: null, purchasePrice: null })
    }
  })
  it('앞뒤 공백을 정리한다', () => {
    const r = validateProduct(form({ name: '  키보드 ', brand: ' 로지텍 ', purchasePlace: ' 온라인 ' }), TODAY)
    expect(r.ok && r.value).toMatchObject({ name: '키보드', brand: '로지텍', purchasePlace: '온라인' })
  })
  it('제품명이 비었거나 공백뿐이면 오류', () => {
    for (const name of ['', '   ']) {
      const r = validateProduct(form({ name }), TODAY)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.errors.name).toBe('제품명을 입력하세요')
    }
  })
  it('글자 수 제한', () => {
    const r = validateProduct(form({ name: '가'.repeat(101), brand: 'b'.repeat(61), description: 'x'.repeat(2001) }), TODAY)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['brand', 'description', 'name'])
    expect(validateProduct(form({ name: '가'.repeat(100) }), TODAY).ok).toBe(true)
  })
  it('미래 구매일은 오류, 오늘은 허용', () => {
    const future = validateProduct(form({ name: 'a', purchaseDate: '2026-12-17' }), TODAY)
    expect(!future.ok && future.errors.purchaseDate).toBe('구매일이 오늘 이후입니다. 날짜를 확인하세요')
    expect(validateProduct(form({ name: 'a', purchaseDate: TODAY }), TODAY).ok).toBe(true)
  })
  it('잘못된 가격·날짜·카테고리·상태를 모두 보고한다', () => {
    const r = validateProduct(
      { ...emptyProductForm(), name: 'a', purchasePrice: '-5', purchaseDate: '2026-02-30', category: 'FOOD', status: 'LOST' },
      TODAY,
    )
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['category', 'purchaseDate', 'purchasePrice', 'status'])
  })
  it('저장된 제품을 폼 값으로 바꿨다가 다시 검증하면 같은 값이 된다', () => {
    const p = product({ purchasePrice: 1590000, description: '흰색\n케이스 포함' })
    const r = validateProduct(productToForm(p), TODAY)
    expect(r.ok).toBe(true)
    if (r.ok) {
      const { id: _id, createdAt: _c, updatedAt: _u, ...fields } = p
      expect(r.value).toEqual(fields)
    }
  })
})

describe('UT-VAL-04 일정 입력', () => {
  const ctx = { purchaseDate: '2026-12-08' }

  it('제목을 비우면 유형 기본 제목, 공백은 다듬는다', () => {
    const r = validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), title: '  ', dueDate: '2026-12-15', note: ' 박스 보관 ' }, ctx)
    expect(r).toEqual({
      ok: true,
      value: { type: 'RETURN_DEADLINE', title: '반품 마감', dueDate: '2026-12-15', startDate: null, provider: '', note: '박스 보관', repeat: null },
    })
    const m = validateDeadline({ ...emptyDeadlineForm('MAINTENANCE'), title: '', dueDate: '2027-01-01' }, ctx)
    expect(m.ok && m.value.title).toBe('정기 점검')
  })

  it('날짜는 필수이고, 유형에 맞는 문구로 알린다', () => {
    const msg = (type: Parameters<typeof emptyDeadlineForm>[0]) => {
      const r = validateDeadline(emptyDeadlineForm(type), ctx)
      return r.ok ? '' : r.errors.dueDate
    }
    expect(msg('RETURN_DEADLINE')).toBe('반품 마감일을 입력하세요')
    expect(msg('WARRANTY_END')).toBe('보증 종료일을 입력하세요')
    expect(msg('MAINTENANCE')).toBe('다음 예정일을 입력하세요')
    expect(msg('CUSTOM_REMINDER')).toBe('날짜를 입력하세요')
  })

  it('존재하지 않는 날짜·알 수 없는 유형은 거부한다', () => {
    const bad = validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: '2026-02-30' }, ctx)
    expect(bad.ok ? null : Object.keys(bad.errors)).toEqual(['dueDate'])
    const unknown = validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), type: 'REFUND', dueDate: '2026-12-15' }, ctx)
    expect(unknown.ok ? null : unknown.errors.type).toBe('일정 종류를 선택하세요')
  })

  it('반품 마감·보증 종료가 구매일보다 이르면 확인을 요청한다 (할 일·유지보수는 허용)', () => {
    const ret = validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: '2026-12-07' }, ctx)
    expect(ret.ok ? '' : ret.errors.dueDate).toBe('구매일(2026.12.08)보다 이른 날짜입니다. 날짜를 확인하세요')
    expect(validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: '2026-12-08' }, ctx).ok).toBe(true)
    expect(validateDeadline({ ...emptyDeadlineForm('CUSTOM_REMINDER'), dueDate: '2026-12-01' }, ctx).ok).toBe(true)
    // 구매일을 모르면 비교하지 않는다
    expect(validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: '2020-01-01' }, { purchaseDate: null }).ok).toBe(true)
  })

  it('보증: 시작일은 종료일보다 늦을 수 없고, 같은 날은 허용한다', () => {
    const base = { ...emptyDeadlineForm('WARRANTY_END'), dueDate: '2027-12-07', provider: ' 제조사 ' }
    const late = validateDeadline({ ...base, startDate: '2027-12-08' }, ctx)
    expect(late.ok ? '' : late.errors.startDate).toBe('시작일이 종료일보다 늦습니다')
    const same = validateDeadline({ ...base, startDate: '2027-12-07' }, ctx)
    expect(same.ok && same.value).toMatchObject({ startDate: '2027-12-07', provider: '제조사' })
    const badStart = validateDeadline({ ...base, startDate: '2027-13-01' }, ctx)
    expect(badStart.ok ? null : Object.keys(badStart.errors)).toEqual(['startDate'])
  })

  it('보증이 아닌 일정은 시작일·보증 제공을 저장하지 않는다', () => {
    const r = validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: '2026-12-15', startDate: '2026-12-01', provider: '판매자' }, ctx)
    expect(r.ok && r.value).toMatchObject({ startDate: null, provider: '' })
  })

  it('길이 제한: 제목·보증 제공 60자, 메모 1000자', () => {
    const r = validateDeadline(
      { ...emptyDeadlineForm('WARRANTY_END'), dueDate: '2027-12-07', title: '가'.repeat(61), provider: '나'.repeat(61), note: '다'.repeat(1001) },
      ctx,
    )
    expect(r.ok ? [] : Object.keys(r.errors).sort()).toEqual(['note', 'provider', 'title'])
    const ok = validateDeadline({ ...emptyDeadlineForm('WARRANTY_END'), dueDate: '2027-12-07', title: '가'.repeat(60), note: '다'.repeat(1000) }, ctx)
    expect(ok.ok).toBe(true)
  })

  it('저장된 일정을 폼 값으로 되돌릴 수 있다', () => {
    const d = deadline('p', { type: 'WARRANTY_END', title: '보증', dueDate: '2027-12-07', startDate: '2026-12-08', provider: '제조사', note: '영수증 필요' })
    const r = validateDeadline(deadlineToForm(d), ctx)
    expect(r.ok && r.value).toEqual({ type: 'WARRANTY_END', title: '보증', dueDate: '2027-12-07', startDate: '2026-12-08', provider: '제조사', note: '영수증 필요', repeat: null })
  })

  it('유지보수 반복: 비우면 반복 안 함, 1~999 정수와 단위', () => {
    const base = { ...emptyDeadlineForm('MAINTENANCE'), title: '필터 교체', dueDate: '2026-12-20' }
    const none = validateDeadline(base, ctx)
    expect(none.ok && none.value.repeat).toBeNull()
    const six = validateDeadline({ ...base, repeatEvery: ' 6 ', repeatUnit: 'MONTH' }, ctx)
    expect(six.ok && six.value.repeat).toEqual({ every: 6, unit: 'MONTH' })
    expect(validateDeadline({ ...base, repeatEvery: '999', repeatUnit: 'DAY' }, ctx).ok).toBe(true)
    for (const bad of ['0', '-1', '1.5', '1000', '두', '6개월']) {
      const r = validateDeadline({ ...base, repeatEvery: bad, repeatUnit: 'MONTH' }, ctx)
      expect(r.ok ? '' : r.errors.repeatEvery, bad).toBe('반복 주기는 1~999 사이 정수로 입력하세요')
    }
    const unit = validateDeadline({ ...base, repeatEvery: '2', repeatUnit: 'DECADE' }, ctx)
    expect(unit.ok ? '' : unit.errors.repeatEvery).toBe('반복 단위를 선택하세요')
  })

  it('반복은 유지보수에만: 다른 유형은 반복 값을 무시한다', () => {
    const r = validateDeadline({ ...emptyDeadlineForm('CUSTOM_REMINDER'), title: '문의', dueDate: '2026-12-20', repeatEvery: '1', repeatUnit: 'WEEK' }, ctx)
    expect(r.ok && r.value.repeat).toBeNull()
    const m = deadline('p', { type: 'MAINTENANCE', title: '필터 교체', dueDate: '2026-12-20', repeat: { every: 6, unit: 'MONTH' } })
    expect(deadlineToForm(m)).toMatchObject({ repeatEvery: '6', repeatUnit: 'MONTH' })
    const back = validateDeadline(deadlineToForm(m), ctx)
    expect(back.ok && back.value.repeat).toEqual({ every: 6, unit: 'MONTH' })
  })
})

describe('UT-VAL-05 등록 폼의 반품·보증 날짜', () => {
  it('모두 비우면 일정을 만들지 않는다', () => {
    expect(validateRegistrationExtras(emptyRegistrationExtras(), '2026-12-08')).toEqual({ ok: true, value: { returnDeadline: null, warranty: null } })
  })

  it('반품 마감일과 보증 기간을 각각 만든다', () => {
    const r = validateRegistrationExtras(
      { returnDueDate: '2026-12-15', warrantyStartDate: '2026-12-08', warrantyEndDate: '2027-12-07', warrantyProvider: '제조사' },
      '2026-12-08',
    )
    expect(r).toEqual({
      ok: true,
      value: {
        returnDeadline: { type: 'RETURN_DEADLINE', title: '반품 마감', dueDate: '2026-12-15', startDate: null, provider: '', note: '', repeat: null },
        warranty: { type: 'WARRANTY_END', title: '보증 만료', dueDate: '2027-12-07', startDate: '2026-12-08', provider: '제조사', note: '', repeat: null },
      },
    })
  })

  it('보증 시작일이나 제공처만 적고 종료일을 비우면 종료일을 요구한다', () => {
    const r = validateRegistrationExtras({ ...emptyRegistrationExtras(), warrantyStartDate: '2026-12-08' }, '2026-12-08')
    expect(r.ok ? {} : r.errors).toEqual({ warrantyEndDate: '보증 종료일을 입력하세요' })
    const q = validateRegistrationExtras({ ...emptyRegistrationExtras(), warrantyProvider: '제조사' }, null)
    expect(q.ok ? {} : Object.keys(q.errors)).toEqual(['warrantyEndDate'])
  })

  it('필드별 오류: 반품일이 구매일보다 이름, 보증 시작 > 종료', () => {
    const r = validateRegistrationExtras(
      { returnDueDate: '2026-12-01', warrantyStartDate: '2027-12-08', warrantyEndDate: '2027-12-07', warrantyProvider: '' },
      '2026-12-08',
    )
    expect(r.ok ? {} : r.errors).toEqual({
      returnDueDate: '구매일(2026.12.08)보다 이른 날짜입니다. 날짜를 확인하세요',
      warrantyStartDate: '시작일이 종료일보다 늦습니다',
    })
  })
})

describe('UT-VAL-06 등록 폼 전체', () => {
  const extras = { ...emptyRegistrationExtras(), returnDueDate: '2026-12-01' }
  it('제품명 오류가 있어도 반품일과 구매일 비교 결과를 함께 알려 준다', () => {
    const r = validateRegistration(form({ name: '', purchaseDate: '2026-12-08' }), extras, TODAY)
    expect(r.ok ? {} : r.errors).toEqual({ name: '제품명을 입력하세요', returnDueDate: '구매일(2026.12.08)보다 이른 날짜입니다. 날짜를 확인하세요' })
  })
  it('구매일 자체가 잘못됐으면 그 오류만 알리고 비교하지 않는다', () => {
    const r = validateRegistration(form({ name: '이어폰', purchaseDate: '2026-12-31' }), extras, TODAY)
    expect(r.ok ? {} : Object.keys(r.errors)).toEqual(['purchaseDate'])
  })
  it('모두 올바르면 제품 값과 일정 값을 돌려준다', () => {
    const r = validateRegistration(form({ name: '이어폰', purchaseDate: '2026-12-08' }), { ...extras, returnDueDate: '2026-12-15' }, TODAY)
    expect(r.ok && [r.value.product.name, r.value.deadlines.returnDeadline?.dueDate, r.value.deadlines.warranty]).toEqual(['이어폰', '2026-12-15', null])
  })
})
