// 내 물건 검색·필터·정렬 (설계서 §03-B, R-11, 정보 구조 "내 물건", DEC-63)
// 검색어는 물건 정보와 사용자가 쓴 이력(관리 건, 사건·상담 기록, 상태 변경·처리 메모, 일정, 첨부 파일)에서 찾는다.
// 자동으로 만든 기록 문구("제품 등록", "정보 수정" 등)는 모든 물건에 걸리므로 찾지 않는다.
import { joinRecordText } from './cases'
import { addDays, addMonths, isValidLocalDate } from './dates'
import { isActiveProduct, summarizeProducts, type ProductSummary, type WarrantyState } from './deadlines'
import { CASE_TYPE_LABEL, PRODUCT_STATUS_LABEL, TIMELINE_TYPE_LABEL } from './labels'
import { CATEGORIES, PRODUCT_STATUSES, type Category, type DeadlineType, type LocalDate, type Product, type Snapshot } from './types'

// ───────────────────────── 글자 다듬기 ─────────────────────────

export function normalize(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** 검색어를 단어로 나눈다. 단어는 모두 들어 있어야 한다 */
export function searchTerms(text: string): string[] {
  return normalize(text).split(' ').filter(Boolean)
}

interface Searchable {
  norm: string
  /** 띄어쓰기를 뺀 것: "무선이어폰"으로 "무선 이어폰"을 찾는다 */
  compact: string
}

function searchable(text: string): Searchable {
  const norm = normalize(text)
  return { norm, compact: norm.replace(/ /g, '') }
}

function contains(s: Searchable, term: string): boolean {
  return s.norm.includes(term) || s.compact.includes(term)
}

// ───────────────────────── 색인 ─────────────────────────

interface HistoryEntry extends Searchable {
  source: string
  text: string
}

interface IndexEntry extends Searchable {
  product: Product
  history: HistoryEntry[]
}

/** 스냅샷마다 한 번 만들어 두고 검색어가 바뀔 때마다 다시 쓴다 (NFR-06) */
export interface SearchIndex {
  snapshot: Snapshot
  entries: IndexEntry[]
}

/** 이력에서 찾았을 때 보여 줄 일정 이름 */
const DEADLINE_SOURCE: Record<DeadlineType, string> = { RETURN_DEADLINE: '반품 마감', WARRANTY_END: '보증', MAINTENANCE: '유지보수', CUSTOM_REMINDER: '할 일' }

function oneLine(s: string): string {
  return s.normalize('NFC').replace(/\s+/g, ' ').trim()
}

function joined(parts: (string | null | undefined)[]): string {
  return parts
    .map((p) => (p ? oneLine(p) : ''))
    .filter(Boolean)
    .join(' · ')
}

export function buildSearchIndex(snapshot: Snapshot): SearchIndex {
  const history = new Map<string, HistoryEntry[]>()
  const add = (productId: string, source: string, text: string) => {
    if (!text) return
    const entry: HistoryEntry = { source, text, ...searchable(text) }
    const list = history.get(productId)
    if (list) list.push(entry)
    else history.set(productId, [entry])
  }
  // 찾은 곳을 보여 줄 때 앞에 둔 것이 먼저 나온다: 관리 건 → 기록·메모(최근 것부터) → 일정 → 첨부
  const cases = [...snapshot.cases].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  for (const c of cases) add(c.productId, `${CASE_TYPE_LABEL[c.type]} 건`, joined([c.title, c.counterparty, c.referenceNumber, c.description]))
  const events = [...snapshot.events].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  for (const e of events) {
    if (e.type === 'USER_EVENT' || e.type === 'CASE_NOTE') add(e.productId, TIMELINE_TYPE_LABEL[e.type], oneLine(joinRecordText(e.title, e.description)))
    else if (e.type === 'CASE_STATUS_CHANGED' || e.type === 'DEADLINE_COMPLETED' || e.type === 'MAINTENANCE_COMPLETED') {
      const note = typeof e.data?.note === 'string' ? e.data.note : ''
      add(e.productId, e.type === 'CASE_STATUS_CHANGED' ? '상태 변경 메모' : '처리 메모', oneLine(note))
    }
  }
  for (const d of snapshot.deadlines) add(d.productId, DEADLINE_SOURCE[d.type], joined([d.title, d.provider, d.note]))
  for (const a of snapshot.attachments) add(a.productId, '첨부 파일', joined([a.fileName, a.note]))

  const entries = snapshot.products.map((product) => ({
    product,
    ...searchable([product.name, product.brand, product.modelName, product.serialNumber, product.purchasePlace, product.description].join(' ')),
    history: history.get(product.id) ?? [],
  }))
  return { snapshot, entries }
}

// ───────────────────────── 이력 일치 표시 ─────────────────────────

export interface HistoryHit {
  /** 찾은 곳: '상담·처리 기록', '수리 건', '첨부 파일' 등 */
  source: string
  /** 찾은 글자 주변 */
  snippet: string
  /** snippet 안에서 찾은 글자의 위치 (못 찾으면 -1) */
  matchStart: number
  matchLength: number
}

/** 긴 글에서 찾은 글자 앞뒤만 잘라 보여 준다 */
export function snippetAround(text: string, term: string, radius = 24): Omit<HistoryHit, 'source'> {
  const display = oneLine(text)
  const lower = display.toLowerCase()
  let at = lower.indexOf(term)
  let length = term.length
  if (at === -1) {
    // 띄어쓰기를 빼고 찾은 경우: 띄어쓰기를 뺀 위치를 원래 위치로 되돌린다
    const pos: number[] = []
    for (let i = 0; i < lower.length; i++) if (lower[i] !== ' ') pos.push(i)
    const compact = pos.map((i) => lower[i]).join('')
    const ci = compact.indexOf(term)
    if (ci !== -1 && term.length > 0) {
      at = pos[ci]!
      length = pos[ci + term.length - 1]! + 1 - at
    }
  }
  if (at === -1) {
    const cut = display.length > radius * 2 ? `${display.slice(0, radius * 2)}…` : display
    return { snippet: cut, matchStart: -1, matchLength: 0 }
  }
  let start = Math.max(0, at - radius)
  let end = Math.min(display.length, at + length + radius)
  // 이모지 같은 글자를 반으로 자르지 않는다
  if (start > 0 && /[\uDC00-\uDFFF]/.test(display[start]!)) start -= 1
  if (end < display.length && /[\uDC00-\uDFFF]/.test(display[end]!)) end += 1
  const head = start > 0 ? '…' : ''
  const tail = end < display.length ? '…' : ''
  return { snippet: `${head}${display.slice(start, end)}${tail}`, matchStart: at - start + head.length, matchLength: length }
}

// ───────────────────────── 필터 ─────────────────────────

export const PERIODS = ['30d', '3m', '1y', 'over1y', 'none', 'custom'] as const
export type Period = (typeof PERIODS)[number]
export const PERIOD_LABEL: Record<Period, string> = {
  '30d': '최근 30일',
  '3m': '최근 3개월',
  '1y': '최근 1년',
  over1y: '1년 넘음',
  none: '구매일 없음',
  custom: '기간 지정',
}

export const STATUS_FILTERS = ['ACTIVE', ...PRODUCT_STATUSES, 'OPEN_CASE', 'OVERDUE'] as const
export type StatusFilter = (typeof STATUS_FILTERS)[number]
export const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  ACTIVE: '관리 중(사용·보관)',
  ...PRODUCT_STATUS_LABEL,
  OPEN_CASE: '진행 중인 관리 건 있음',
  OVERDUE: '기한 지난 일정 있음',
}

export const WARRANTY_FILTERS = ['COVERED', 'EXPIRING', 'EXPIRED', 'NOT_STARTED', 'NONE'] as const
export type WarrantyFilter = (typeof WARRANTY_FILTERS)[number]
export const WARRANTY_FILTER_LABEL: Record<WarrantyFilter, string> = {
  COVERED: '보증 중',
  EXPIRING: '30일 안에 만료',
  EXPIRED: '만료됨',
  NOT_STARTED: '시작 전',
  NONE: '보증 정보 없음',
}

export interface ProductFilters {
  category: Category | null
  period: Period | null
  /** 기간 지정일 때만 쓴다 (둘 다 포함) */
  from: LocalDate | null
  to: LocalDate | null
  /** 구매처 (normalize한 값) */
  place: string | null
  status: StatusFilter | null
  warranty: WarrantyFilter | null
}

export const NO_FILTERS: ProductFilters = { category: null, period: null, from: null, to: null, place: null, status: null, warranty: null }

/** 실제로 결과를 거르는 필터 수 (기간 지정인데 날짜가 비었으면 세지 않는다) */
export function activeFilterCount(f: ProductFilters): number {
  const period = f.period !== null && (f.period !== 'custom' || f.from !== null || f.to !== null)
  return [f.category !== null, period, f.place !== null, f.status !== null, f.warranty !== null].filter(Boolean).length
}

function inPeriod(p: Product, f: ProductFilters, today: LocalDate): boolean {
  const d = p.purchaseDate
  switch (f.period) {
    case null:
      return true
    case '30d':
      return d !== null && d >= addDays(today, -30)
    case '3m':
      return d !== null && d >= addMonths(today, -3)
    case '1y':
      return d !== null && d >= addMonths(today, -12)
    case 'over1y':
      return d !== null && d < addMonths(today, -12)
    case 'none':
      return d === null
    case 'custom':
      if (f.from === null && f.to === null) return true
      return d !== null && (f.from === null || d >= f.from) && (f.to === null || d <= f.to)
  }
}

const WARRANTY_MATCH: Record<WarrantyFilter, readonly WarrantyState[]> = {
  COVERED: ['ACTIVE', 'EXPIRING'],
  EXPIRING: ['EXPIRING'],
  EXPIRED: ['EXPIRED'],
  NOT_STARTED: ['NOT_STARTED'],
  NONE: ['NONE'],
}

function matchesStatus(p: Product, s: ProductSummary | undefined, filter: StatusFilter): boolean {
  switch (filter) {
    case 'ACTIVE':
      return isActiveProduct(p)
    case 'OPEN_CASE':
      return (s?.openCases ?? 0) > 0
    case 'OVERDUE':
      // 대시보드·관리 센터와 같은 기준: 관리 중인 물건의 기한 지난 일정 (DEC-19)
      return isActiveProduct(p) && !!s?.next && s.next.daysLeft < 0
    default:
      return p.status === filter
  }
}

export interface PlaceOption {
  key: string
  label: string
  count: number
}

/** 구매처 선택지: 대소문자·띄어쓰기만 다른 이름은 하나로 묶고, 가장 많이 쓴 표기를 보여 준다 */
export function purchasePlaces(products: readonly Product[]): PlaceOption[] {
  const groups = new Map<string, Map<string, number>>()
  for (const p of products) {
    const label = oneLine(p.purchasePlace)
    if (!label) continue
    const key = normalize(label)
    const spellings = groups.get(key) ?? new Map<string, number>()
    spellings.set(label, (spellings.get(label) ?? 0) + 1)
    groups.set(key, spellings)
  }
  const out: PlaceOption[] = []
  for (const [key, spellings] of groups) {
    let best = ''
    let count = 0
    let bestCount = -1
    for (const [label, n] of spellings) {
      count += n
      if (n > bestCount || (n === bestCount && label.localeCompare(best, 'ko') < 0)) {
        best = label
        bestCount = n
      }
    }
    out.push({ key, label: best, count })
  }
  return out.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'))
}

// ───────────────────────── 정렬 ─────────────────────────

export const PRODUCT_SORTS = ['recent', 'purchaseDate', 'name', 'warranty'] as const
export type ProductSort = (typeof PRODUCT_SORTS)[number]
export const PRODUCT_SORT_LABEL: Record<ProductSort, string> = {
  recent: '최근 등록순',
  purchaseDate: '구매일 최신순',
  name: '이름순',
  warranty: '보증 만료 임박순',
}

export interface ProductSearchResult {
  product: Product
  /** 검색어 일부를 물건 정보가 아닌 이력에서 찾았을 때, 찾은 곳 */
  historyMatch: HistoryHit | null
}

/** 보증 만료 임박순: 보증 중(끝나는 날이 가까운 순) → 시작 전 → 만료(최근 만료부터) → 정보 없음 */
const WARRANTY_RANK: Record<WarrantyState, number> = { EXPIRING: 0, ACTIVE: 0, NOT_STARTED: 1, EXPIRED: 2, NONE: 3 }

export function sortProducts(list: ProductSearchResult[], sort: ProductSort, summaries?: Map<string, ProductSummary>): ProductSearchResult[] {
  const arr = [...list]
  const recent = (a: Product, b: Product) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)
  if (sort === 'name') arr.sort((a, b) => a.product.name.localeCompare(b.product.name, 'ko') || recent(a.product, b.product))
  else if (sort === 'purchaseDate')
    arr.sort((a, b) => (b.product.purchaseDate ?? '').localeCompare(a.product.purchaseDate ?? '') || recent(a.product, b.product))
  else if (sort === 'warranty') {
    const w = (p: Product) => summaries?.get(p.id)?.warranty
    arr.sort((a, b) => {
      const wa = w(a.product)
      const wb = w(b.product)
      const ra = WARRANTY_RANK[wa?.state ?? 'NONE']
      const rb = WARRANTY_RANK[wb?.state ?? 'NONE']
      if (ra !== rb) return ra - rb
      const ea = wa?.end ?? ''
      const eb = wb?.end ?? ''
      if (ea !== eb) return ra === 2 ? eb.localeCompare(ea) : ea.localeCompare(eb)
      return recent(a.product, b.product)
    })
  } else arr.sort((a, b) => recent(a.product, b.product))
  return arr
}

// ───────────────────────── 검색 ─────────────────────────

export interface ProductQuery {
  text?: string
  sort?: ProductSort
  filters?: Partial<ProductFilters>
}

export interface SearchContext {
  index?: SearchIndex
  summaries?: Map<string, ProductSummary>
}

function historyHit(entry: IndexEntry, remaining: string[]): HistoryHit | null {
  let best: HistoryEntry | null = null
  let bestCount = 0
  for (const h of entry.history) {
    const n = remaining.filter((t) => contains(h, t)).length
    if (n > bestCount) {
      best = h
      bestCount = n
    }
  }
  if (!best) return null
  const hit = best
  const term = remaining.find((t) => contains(hit, t))!
  return { source: hit.source, ...snippetAround(hit.text, term) }
}

export function searchProducts(snapshot: Snapshot, query: ProductQuery, today: LocalDate, context: SearchContext = {}): ProductSearchResult[] {
  const index = context.index && context.index.snapshot === snapshot ? context.index : buildSearchIndex(snapshot)
  const summaries = context.summaries ?? summarizeProducts(snapshot, today)
  const f: ProductFilters = { ...NO_FILTERS, ...query.filters }
  const terms = searchTerms(query.text ?? '')
  const results: ProductSearchResult[] = []
  for (const entry of index.entries) {
    const p = entry.product
    if (f.category !== null && p.category !== f.category) continue
    if (!inPeriod(p, f, today)) continue
    if (f.place !== null && normalize(p.purchasePlace) !== f.place) continue
    const s = summaries.get(p.id)
    if (f.status !== null && !matchesStatus(p, s, f.status)) continue
    if (f.warranty !== null && !WARRANTY_MATCH[f.warranty].includes(s?.warranty.state ?? 'NONE')) continue
    if (terms.length === 0) {
      results.push({ product: p, historyMatch: null })
      continue
    }
    const remaining = terms.filter((t) => !contains(entry, t))
    if (remaining.length === 0) {
      results.push({ product: p, historyMatch: null })
      continue
    }
    // 물건 정보에 없는 단어는 모두 이력 어딘가에 있어야 한다
    if (!remaining.every((t) => entry.history.some((h) => contains(h, t)))) continue
    results.push({ product: p, historyMatch: historyHit(entry, remaining) })
  }
  return sortProducts(results, query.sort ?? 'recent', summaries)
}

// ───────────────────────── 주소에 담기 ─────────────────────────

/** 화면 주소(#/products?…)의 검색 조건. 상세에서 돌아와도 같은 결과를 보여 준다 */
export interface ProductListState {
  text: string
  sort: ProductSort
  filters: ProductFilters
}

export const DEFAULT_LIST_STATE: ProductListState = { text: '', sort: 'recent', filters: NO_FILTERS }

function oneOf<T extends string>(values: readonly T[], v: string | null): T | null {
  return v !== null && (values as readonly string[]).includes(v) ? (v as T) : null
}

export function listStateFromParams(params: URLSearchParams): ProductListState {
  const date = (v: string | null) => (v && isValidLocalDate(v) ? v : null)
  const place = params.get('place')
  const period = oneOf(PERIODS, params.get('period'))
  return {
    text: (params.get('q') ?? '').slice(0, 100),
    sort: oneOf(PRODUCT_SORTS, params.get('sort')) ?? 'recent',
    filters: {
      category: oneOf(CATEGORIES, params.get('cat')),
      period,
      from: period === 'custom' ? date(params.get('from')) : null,
      to: period === 'custom' ? date(params.get('to')) : null,
      place: place ? normalize(place) || null : null,
      status: oneOf(STATUS_FILTERS, params.get('status')),
      warranty: oneOf(WARRANTY_FILTERS, params.get('warranty')),
    },
  }
}

export function listStateToParams(state: ProductListState): URLSearchParams {
  const p = new URLSearchParams()
  const f = state.filters
  if (state.text.trim()) p.set('q', state.text)
  if (state.sort !== 'recent') p.set('sort', state.sort)
  if (f.category) p.set('cat', f.category)
  if (f.period) p.set('period', f.period)
  if (f.period === 'custom' && f.from) p.set('from', f.from)
  if (f.period === 'custom' && f.to) p.set('to', f.to)
  if (f.place) p.set('place', f.place)
  if (f.status) p.set('status', f.status)
  if (f.warranty) p.set('warranty', f.warranty)
  return p
}
