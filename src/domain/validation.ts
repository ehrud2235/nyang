// 입력값 검증. 화면(즉시 피드백)과 서비스(저장 직전 재검증)가 같은 함수를 쓴다.
import { formatDate, isValidLocalDate } from './dates'
import { withJosa } from './korean'
import { DEADLINE_DEFAULT_TITLE } from './labels'
import { CATEGORIES, DEADLINE_TYPES, PRODUCT_STATUSES } from './types'
import type { Category, Deadline, DeadlineType, LocalDate, Product, ProductStatus } from './types'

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
  if (value.length > max) errors[key] = `${withJosa(label, '은/는')} ${max}자 이하로 입력하세요`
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

// ───────────────────────── 일정 ─────────────────────────

export interface DeadlineFormValues {
  type: string
  title: string
  dueDate: string
  startDate: string
  provider: string
  note: string
}

export type DeadlineFields = Pick<Deadline, 'type' | 'title' | 'dueDate' | 'startDate' | 'provider' | 'note'>

export function emptyDeadlineForm(type: DeadlineType): DeadlineFormValues {
  return { type, title: DEADLINE_DEFAULT_TITLE[type], dueDate: '', startDate: '', provider: '', note: '' }
}

export function deadlineToForm(d: Deadline): DeadlineFormValues {
  return { type: d.type, title: d.title, dueDate: d.dueDate, startDate: d.startDate ?? '', provider: d.provider, note: d.note }
}

/** 유형별 날짜 입력란 이름 */
export const DUE_DATE_LABEL: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '반품 마감일',
  WARRANTY_END: '보증 종료일',
  MAINTENANCE: '다음 예정일',
  CUSTOM_REMINDER: '날짜',
}

export interface DeadlineContext {
  /** 제품 구매일: 반품 마감·보증 종료일이 이보다 이르면 입력 실수로 본다 */
  purchaseDate: LocalDate | null
}

/**
 * 일정 입력 검증. 날짜는 사용자가 확인한 값을 그대로 받고, 계산하거나 추정하지 않는다(POL-01).
 * 오류 키: type, title, dueDate, startDate, provider, note
 */
export function validateDeadline(v: DeadlineFormValues, context: DeadlineContext): Result<DeadlineFields> {
  const errors: FieldErrors = {}
  const type = (DEADLINE_TYPES as readonly string[]).includes(v.type) ? (v.type as DeadlineType) : null
  if (!type) errors.type = '일정 종류를 선택하세요'
  const title = v.title.trim() || (type ? DEADLINE_DEFAULT_TITLE[type] : '')
  checkLength(errors, 'title', title, LIMITS.shortText, '제목')
  checkLength(errors, 'note', v.note.trim(), LIMITS.note, '메모')

  const due = parseRequiredDate(v.dueDate, `${withJosa(type ? DUE_DATE_LABEL[type] : '날짜', '을/를')} 입력하세요`)
  if (!due.ok) errors.dueDate = due.error

  const isWarranty = type === 'WARRANTY_END'
  const start = isWarranty ? parseOptionalDate(v.startDate) : ({ ok: true, value: null } as const)
  if (!start.ok) errors.startDate = start.error
  else if (start.value && due.ok && start.value > due.value) errors.startDate = '시작일이 종료일보다 늦습니다'
  const provider = isWarranty ? v.provider.trim() : ''
  checkLength(errors, 'provider', provider, LIMITS.shortText, '보증 제공')

  if (due.ok && !errors.dueDate && context.purchaseDate && (type === 'RETURN_DEADLINE' || type === 'WARRANTY_END') && due.value < context.purchaseDate) {
    errors.dueDate = `구매일(${formatDate(context.purchaseDate, false)})보다 이른 날짜입니다. 날짜를 확인하세요`
  }

  if (Object.keys(errors).length > 0 || !type || !due.ok || !start.ok) return { ok: false, errors }
  return { ok: true, value: { type, title, dueDate: due.value, startDate: start.value, provider, note: v.note.trim() } }
}

// ───────────────────────── 등록 폼의 반품·보증 입력 ─────────────────────────

export interface RegistrationExtras {
  returnDueDate: string
  warrantyStartDate: string
  warrantyEndDate: string
  warrantyProvider: string
}

export function emptyRegistrationExtras(): RegistrationExtras {
  return { returnDueDate: '', warrantyStartDate: '', warrantyEndDate: '', warrantyProvider: '' }
}

export interface RegistrationDeadlines {
  returnDeadline: DeadlineFields | null
  warranty: DeadlineFields | null
}

/** 등록 폼에서 함께 입력한 반품 마감일·보증 기간 검증. 비워 두면 만들지 않는다 */
export function validateRegistrationExtras(v: RegistrationExtras, purchaseDate: LocalDate | null): Result<RegistrationDeadlines> {
  const errors: FieldErrors = {}
  let returnDeadline: DeadlineFields | null = null
  let warranty: DeadlineFields | null = null

  if (v.returnDueDate.trim()) {
    const r = validateDeadline({ ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: v.returnDueDate }, { purchaseDate })
    if (r.ok) returnDeadline = r.value
    else if (r.errors.dueDate) errors.returnDueDate = r.errors.dueDate
  }

  const wantsWarranty = [v.warrantyStartDate, v.warrantyEndDate, v.warrantyProvider].some((x) => x.trim())
  if (wantsWarranty) {
    const r = validateDeadline(
      { ...emptyDeadlineForm('WARRANTY_END'), dueDate: v.warrantyEndDate, startDate: v.warrantyStartDate, provider: v.warrantyProvider },
      { purchaseDate },
    )
    if (r.ok) warranty = r.value
    else {
      if (r.errors.dueDate) errors.warrantyEndDate = r.errors.dueDate
      if (r.errors.startDate) errors.warrantyStartDate = r.errors.startDate
      if (r.errors.provider) errors.warrantyProvider = r.errors.provider
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return { ok: true, value: { returnDeadline, warranty } }
}

export interface RegistrationInput {
  product: ProductFields
  deadlines: RegistrationDeadlines
}

/**
 * 등록 폼 전체 검사. 제품 입력에 다른 오류가 있어도 구매일 자체가 올바르면
 * 반품·보증 날짜를 구매일과 비교해, 고칠 곳을 한 번에 모두 알려 준다.
 */
export function validateRegistration(v: ProductFormValues, extras: RegistrationExtras, today: LocalDate): Result<RegistrationInput> {
  const product = validateProduct(v, today)
  const purchase = parseOptionalDate(v.purchaseDate)
  const purchaseDate = product.ok ? product.value.purchaseDate : !product.errors.purchaseDate && purchase.ok ? purchase.value : null
  const deadlines = validateRegistrationExtras(extras, purchaseDate)
  if (!product.ok || !deadlines.ok) {
    return { ok: false, errors: { ...(product.ok ? {} : product.errors), ...(deadlines.ok ? {} : deadlines.errors) } }
  }
  return { ok: true, value: { product: product.value, deadlines: deadlines.value } }
}
