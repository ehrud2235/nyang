// UT-VAL: 입력 검증 (R-01, TC-01/TC-02, E2E-V01의 기준)
import { describe, expect, it } from 'vitest'
import { emptyProductForm, parseMoney, parseOptionalDate, productToForm, validateProduct } from '../../src/domain/validation'
import { TODAY, form, product } from './helpers'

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
