// 입력값 검증. 화면(즉시 피드백)과 서비스(저장 직전 재검증)가 같은 함수를 쓴다.
import { isValidLocalDate } from './dates'
import { CATEGORIES, PRODUCT_STATUSES } from './types'
import type { Category, LocalDate, Product, ProductStatus } from './types'

export type FieldErrors = Record<string, string>
export type Result<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors }

export const LIMITS = {
  name: 100,
  shortText: 60,
  title: 80,
  note: 1000,
  description: 2000,
  maxMoney: 9_999_999_999,
} as const

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

/** 금액: 빈 값은 null, 콤마·공백·'원' 허용, 원 단위 정수만 */
export function parseMoney(raw: string): Parsed<number | null> {
  const s = raw.replace(/[,\s]/g, '').replace(/원$/, '')
  if (s === '') return { ok: true, value: null }
  if (/^-/.test(s)) return { ok: false, error: '0 이상의 금액을 입력하세요' }
  if (/^\d+\.\d+$/.test(s)) return { ok: false, error: '원 단위 정수로 입력하세요' }
  if (!/^\d+$/.test(s)) return { ok: false, error: '숫자만 입력하세요' }
  const n = Number(s)
  if (!Number.isSafeInteger(n) || n > LIMITS.maxMoney) return { ok: false, error: '금액이 너무 큽니다' }
  return { ok: true, value: n }
}

/** 선택 날짜: 빈 값은 null */
export function parseOptionalDate(raw: string): Parsed<LocalDate | null> {
  const s = raw.trim()
  if (s === '') return { ok: true, value: null }
  if (!isValidLocalDate(s)) return { ok: false, error: '올바른 날짜가 아닙니다 (YYYY-MM-DD)' }
  return { ok: true, value: s }
}

export function parseRequiredDate(raw: string, emptyMessage: string): Parsed<LocalDate> {
  const r = parseOptionalDate(raw)
  if (!r.ok) return r
  if (r.value === null) return { ok: false, error: emptyMessage }
  return { ok: true, value: r.value }
}

function checkLength(errors: FieldErrors, key: string, value: string, max: number, label: string) {
  if (value.length > max) errors[key] = `${label}은(는) ${max}자 이하로 입력하세요`
}

// ───────────────────────── 제품 ─────────────────────────

export interface ProductFormValues {
  name: string
  category: string
  brand: string
  modelName: string
  serialNumber: string
  purchaseDate: string
  purchasePrice: string
  purchasePlace: string
  description: string
  status: string
}

export type ProductFields = Pick<
  Product,
  | 'name'
  | 'brand'
  | 'modelName'
  | 'serialNumber'
  | 'category'
  | 'purchaseDate'
  | 'purchasePrice'
  | 'purchasePlace'
  | 'description'
  | 'status'
>

export function emptyProductForm(): ProductFormValues {
  return {
    name: '',
    category: 'OTHER',
    brand: '',
    modelName: '',
    serialNumber: '',
    purchaseDate: '',
    purchasePrice: '',
    purchasePlace: '',
    description: '',
    status: 'IN_USE',
  }
}

export function productToForm(p: Product): ProductFormValues {
  return {
    name: p.name,
    category: p.category,
    brand: p.brand,
    modelName: p.modelName,
    serialNumber: p.serialNumber,
    purchaseDate: p.purchaseDate ?? '',
    purchasePrice: p.purchasePrice === null ? '' : p.purchasePrice.toLocaleString('ko-KR'),
    purchasePlace: p.purchasePlace,
    description: p.description,
    status: p.status,
  }
}

export function validateProduct(v: ProductFormValues, today: LocalDate): Result<ProductFields> {
  const errors: FieldErrors = {}
  const name = v.name.trim()
  if (!name) errors.name = '제품명을 입력하세요'
  checkLength(errors, 'name', name, LIMITS.name, '제품명')

  if (!(CATEGORIES as readonly string[]).includes(v.category)) errors.category = '카테고리를 선택하세요'
  if (!(PRODUCT_STATUSES as readonly string[]).includes(v.status)) errors.status = '상태를 선택하세요'

  const brand = v.brand.trim()
  const modelName = v.modelName.trim()
  const serialNumber = v.serialNumber.trim()
  const purchasePlace = v.purchasePlace.trim()
  const description = v.description.trim()
  checkLength(errors, 'brand', brand, LIMITS.shortText, '제조사')
  checkLength(errors, 'modelName', modelName, LIMITS.shortText, '모델명')
  checkLength(errors, 'serialNumber', serialNumber, LIMITS.shortText, '시리얼 번호')
  checkLength(errors, 'purchasePlace', purchasePlace, LIMITS.shortText, '구매처')
  checkLength(errors, 'description', description, LIMITS.description, '메모')

  const date = parseOptionalDate(v.purchaseDate)
  if (!date.ok) errors.purchaseDate = date.error
  else if (date.value && date.value > today) errors.purchaseDate = '구매일이 오늘 이후입니다. 날짜를 확인하세요'

  const price = parseMoney(v.purchasePrice)
  if (!price.ok) errors.purchasePrice = price.error

  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return {
    ok: true,
    value: {
      name,
      brand,
      modelName,
      serialNumber,
      category: v.category as Category,
      purchaseDate: date.ok ? date.value : null,
      purchasePrice: price.ok ? price.value : null,
      purchasePlace,
      description,
      status: v.status as ProductStatus,
    },
  }
}
