import { ClipboardList, History, LayoutGrid, List, PackageSearch, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { currentHashParams, replaceHashParams } from '../../app/router'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { formatDate } from '../../domain/dates'
import { summarizeProducts } from '../../domain/deadlines'
import { CATEGORY_LABEL } from '../../domain/labels'
import {
  NO_FILTERS,
  PERIODS,
  PERIOD_LABEL,
  PRODUCT_SORTS,
  PRODUCT_SORT_LABEL,
  STATUS_FILTERS,
  STATUS_FILTER_LABEL,
  WARRANTY_FILTERS,
  WARRANTY_FILTER_LABEL,
  activeFilterCount,
  buildSearchIndex,
  listStateFromParams,
  listStateToParams,
  purchasePlaces,
  searchProducts,
  type HistoryHit,
  type Period,
  type ProductFilters,
  type ProductListState,
  type ProductSort,
  type StatusFilter,
  type WarrantyFilter,
} from '../../domain/search'
import { CATEGORIES, type Category } from '../../domain/types'
import { Button, LinkButton } from '../components/Button'
import { NextTaskNote, WarrantyBadge } from '../components/deadlines'
import { Badge, EmptyState, PageHeader } from '../components/display'
import { SelectField, TextField } from '../components/fields'
import { ProductCard, ProductRow } from '../components/ProductCard'

const VIEW_KEY = 'afterbuy.productView'
type View = 'card' | 'list'

function loadView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'card'
  } catch {
    return 'card'
  }
}

const sameState = (a: ProductListState, b: ProductListState) => listStateToParams(a).toString() === listStateToParams(b).toString()

/** 검색 조건을 주소(#/products?…)와 맞춘다: 상세에서 돌아오거나 새로 고쳐도 같은 결과 */
function useListState(): [ProductListState, (next: ProductListState) => void] {
  const [state, setState] = useState<ProductListState>(() => listStateFromParams(currentHashParams()))
  useEffect(() => replaceHashParams(listStateToParams(state)), [state])
  useEffect(() => {
    // 메뉴의 [내 물건]이나 뒤로 가기처럼 주소가 바뀌면 그 조건을 따른다
    const onHash = () => {
      if ((window.location.hash.split('?')[0] || '#/') !== '#/products') return
      const next = listStateFromParams(currentHashParams())
      setState((prev) => (sameState(prev, next) ? prev : next))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return [state, setState]
}

/** 이력에서 찾은 경우: 어디서 찾았는지와 찾은 글자 주변 */
function HistoryMatch({ hit, compact = false }: { hit: HistoryHit; compact?: boolean }) {
  const { snippet, matchStart, matchLength } = hit
  const body =
    matchStart < 0 ? (
      snippet
    ) : (
      <>
        {snippet.slice(0, matchStart)}
        <mark className="rounded bg-amber-100 px-0.5 text-ink">{snippet.slice(matchStart, matchStart + matchLength)}</mark>
        {snippet.slice(matchStart + matchLength)}
      </>
    )
  return (
    <p className={`flex gap-1.5 text-[13px] text-stone-600 ${compact ? 'truncate' : 'rounded-lg bg-stone-50 px-2 py-1.5'}`} data-testid="history-match">
      <History className="mt-0.5 size-3.5 shrink-0 text-stone-400" aria-hidden />
      <span className={compact ? 'truncate' : 'min-w-0'}>
        <span className="font-semibold text-stone-700">이력에서 일치 · {hit.source}</span> {body}
      </span>
    </p>
  )
}

interface Chip {
  key: string
  label: string
  clear: Partial<ProductFilters>
}

function chipsOf(f: ProductFilters, placeLabel: (key: string) => string): Chip[] {
  const chips: Chip[] = []
  if (f.category) chips.push({ key: 'cat', label: `카테고리: ${CATEGORY_LABEL[f.category]}`, clear: { category: null } })
  if (f.period && f.period !== 'custom') chips.push({ key: 'period', label: `구매일: ${PERIOD_LABEL[f.period]}`, clear: { period: null } })
  if (f.period === 'custom' && (f.from || f.to))
    chips.push({ key: 'period', label: `구매일: ${f.from ? formatDate(f.from, false) : '처음'} ~ ${f.to ? formatDate(f.to, false) : '지금'}`, clear: { period: null, from: null, to: null } })
  if (f.place) chips.push({ key: 'place', label: `구매처: ${placeLabel(f.place)}`, clear: { place: null } })
  if (f.status) chips.push({ key: 'status', label: `관리 상태: ${STATUS_FILTER_LABEL[f.status]}`, clear: { status: null } })
  if (f.warranty) chips.push({ key: 'warranty', label: `보증: ${WARRANTY_FILTER_LABEL[f.warranty]}`, clear: { warranty: null } })
  return chips
}

export function ProductsPage() {
  const snap = useSnapshot()
  const { today } = useWorkspace()
  const [state, setState] = useListState()
  const { text, sort, filters } = state
  const [view, setView] = useState<View>(loadView)
  const [panelOpen, setPanelOpen] = useState(false)
  const deferredText = useDeferredValue(text)

  const index = useMemo(() => buildSearchIndex(snap), [snap])
  const summaries = useMemo(() => summarizeProducts(snap, today), [snap, today])
  const places = useMemo(() => purchasePlaces(snap.products), [snap.products])
  const results = useMemo(
    () => searchProducts(snap, { text: deferredText, sort, filters }, today, { index, summaries }),
    [snap, deferredText, sort, filters, today, index, summaries],
  )
  const filterCount = activeFilterCount(filters)
  const placeLabel = (key: string) => places.find((p) => p.key === key)?.label ?? key
  const chips = chipsOf(filters, placeLabel)
  // 결과는 미뤄 계산한 검색어로 만들므로 개수 문구도 같은 검색어를 따른다 (입력 직후 '500개 찾음'이 잠깐 보이지 않게)
  const searching = deferredText.trim() !== '' || filterCount > 0

  const update = (patch: Partial<ProductListState>) => setState({ ...state, ...patch })
  const setFilter = (patch: Partial<ProductFilters>) => update({ filters: { ...filters, ...patch } })
  const resetAll = () => update({ text: '', filters: NO_FILTERS })
  const closePanel = () => {
    setPanelOpen(false)
    document.getElementById('product-filter-toggle')?.focus()
  }

  const extraOf = (id: string) => {
    const s = summaries.get(id)
    const w = s?.warranty
    const cases = s?.openCases ?? 0
    if ((!w || w.state === 'NONE') && cases === 0) return undefined
    return (
      <>
        {w && w.state !== 'NONE' && <WarrantyBadge info={w} />}
        {cases > 0 && (
          <Badge tone="blue">
            <ClipboardList className="size-3.5" aria-hidden />
            진행 중 관리 건 {cases}
          </Badge>
        )}
      </>
    )
  }
  const noteOf = (id: string) => {
    const next = summaries.get(id)?.next
    return next ? <NextTaskNote item={next} today={today} /> : undefined
  }

  const changeView = (v: View) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* 저장 못 해도 동작에는 영향 없음 */
    }
  }

  if (snap.products.length === 0) {
    return (
      <>
        <PageHeader title="내 물건" />
        <EmptyState
          icon={<PackageSearch className="size-6" aria-hidden />}
          title="아직 등록한 물건이 없어요"
          actions={
            <LinkButton href="#/products/new" variant="primary" icon={<Plus className="size-4" aria-hidden />}>
              물건 등록하기
            </LinkButton>
          }
        >
          최근에 산 물건부터 등록해 보세요. 반품 마감과 보증 기간을 함께 적어 두면 놓치지 않게 알려 드립니다.
        </EmptyState>
      </>
    )
  }

  const rangeError = filters.period === 'custom' && filters.from && filters.to && filters.from > filters.to ? '시작일이 끝일보다 늦습니다' : undefined

  return (
    <>
      <PageHeader
        title="내 물건"
        subtitle={`${snap.products.length}개 등록됨`}
        actions={
          <LinkButton href="#/products/new" variant="primary" icon={<Plus className="size-4" aria-hidden />}>
            물건 등록
          </LinkButton>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">검색</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
          <input
            type="search"
            value={text}
            maxLength={100}
            onChange={(e) => update({ text: e.target.value })}
            placeholder="제품명, 구매처, 상담 내용, 파일 이름으로 검색"
            className="h-11 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
          />
        </label>
        <div className="flex min-w-0 items-center gap-2">
          <Button
            id="product-filter-toggle"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-controls="product-filters"
            icon={<SlidersHorizontal className="size-4" aria-hidden />}
            className={filterCount > 0 ? 'border-brand-500 text-brand-700' : ''}
          >
            필터
            {filterCount > 0 && ' '}
            {filterCount > 0 && (
              <span className="rounded-full bg-brand-600 px-1.5 text-xs leading-5 text-white">
                <span aria-hidden>{filterCount}</span>
                <span className="sr-only">{filterCount}개 적용됨</span>
              </span>
            )}
          </Button>
          <select
            value={sort}
            onChange={(e) => update({ sort: e.target.value as ProductSort })}
            aria-label="정렬"
            className="h-11 min-w-0 rounded-xl border border-line bg-white px-3 text-[15px] outline-none focus:ring-4 focus:ring-brand-100"
          >
            {PRODUCT_SORTS.map((s) => (
              <option key={s} value={s}>
                {PRODUCT_SORT_LABEL[s]}
              </option>
            ))}
          </select>
          <div className="flex shrink-0 rounded-xl border border-line bg-white" role="group" aria-label="보기 방식">
            <button
              type="button"
              onClick={() => changeView('card')}
              aria-pressed={view === 'card'}
              className="grid size-11 place-items-center rounded-[11px] text-stone-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700"
              aria-label="카드로 보기"
            >
              <LayoutGrid className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => changeView('list')}
              aria-pressed={view === 'list'}
              className="grid size-11 place-items-center rounded-[11px] text-stone-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700"
              aria-label="목록으로 보기"
            >
              <List className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {panelOpen && (
        <div id="product-filters" role="group" aria-label="필터" className="mb-3 grid grid-cols-1 gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <SelectField label="카테고리" name="filterCategory" value={filters.category ?? ''} onChange={(e) => setFilter({ category: (e.target.value || null) as Category | null })}>
            <option value="">전체</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </SelectField>
          <div className="flex min-w-0 flex-col gap-2">
            <SelectField
              label="구매일"
              name="filterPeriod"
              value={filters.period ?? ''}
              onChange={(e) => {
                const period = (e.target.value || null) as Period | null
                setFilter({ period, ...(period === 'custom' ? {} : { from: null, to: null }) })
              }}
            >
              <option value="">전체</option>
              {PERIODS.map((p) => (
                <option key={p} value={p}>
                  {PERIOD_LABEL[p]}
                </option>
              ))}
            </SelectField>
            {filters.period === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <TextField type="date" label="시작" name="filterFrom" value={filters.from ?? ''} onChange={(e) => setFilter({ from: e.target.value || null })} error={rangeError} />
                <TextField type="date" label="끝" name="filterTo" value={filters.to ?? ''} onChange={(e) => setFilter({ to: e.target.value || null })} />
              </div>
            )}
          </div>
          <SelectField
            label="구매처"
            name="filterPlace"
            value={filters.place ?? ''}
            onChange={(e) => setFilter({ place: e.target.value || null })}
            disabled={places.length === 0}
            hint={places.length === 0 ? '구매처를 적은 물건이 없어요' : undefined}
          >
            <option value="">전체</option>
            {places.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label} ({p.count})
              </option>
            ))}
            {filters.place && !places.some((p) => p.key === filters.place) && <option value={filters.place}>{filters.place} (0)</option>}
          </SelectField>
          <SelectField label="관리 상태" name="filterStatus" value={filters.status ?? ''} onChange={(e) => setFilter({ status: (e.target.value || null) as StatusFilter | null })}>
            <option value="">전체</option>
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {STATUS_FILTER_LABEL[s]}
              </option>
            ))}
          </SelectField>
          <SelectField label="보증" name="filterWarranty" value={filters.warranty ?? ''} onChange={(e) => setFilter({ warranty: (e.target.value || null) as WarrantyFilter | null })}>
            <option value="">전체</option>
            {WARRANTY_FILTERS.map((w) => (
              <option key={w} value={w}>
                {WARRANTY_FILTER_LABEL[w]}
              </option>
            ))}
          </SelectField>
          {/* 모바일에서는 필터가 화면을 길게 차지하므로, 고른 뒤 바로 결과로 돌아갈 수 있게 한다 */}
          <Button variant="primary" className="sm:hidden" onClick={closePanel}>
            결과 {results.length}개 보기
          </Button>
        </div>
      )}

      {chips.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="적용한 필터">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilter(c.clear)}
              className="inline-flex h-11 items-center gap-1 rounded-full bg-brand-50 pl-3 pr-2 text-sm font-semibold text-brand-700 hover:bg-brand-100 sm:h-9"
              aria-label={`${c.label} 필터 해제`}
            >
              {c.label}
              <X className="size-3.5" aria-hidden />
            </button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => update({ filters: NO_FILTERS })}>
            필터 모두 해제
          </Button>
        </div>
      )}

      <p className="mb-3 text-sm text-stone-500" aria-live="polite" data-testid="result-count">
        {searching ? `${results.length}개 찾음 · 전체 ${snap.products.length}개` : `전체 ${results.length}개`}
      </p>

      {results.length === 0 ? (
        <EmptyState
          icon={<Search className="size-6" aria-hidden />}
          title="조건에 맞는 물건이 없어요"
          actions={filterCount > 0 ? <Button onClick={resetAll}>필터 초기화</Button> : <Button onClick={() => update({ text: '' })}>검색어 지우기</Button>}
        >
          {filterCount > 0 ? '필터를 줄이거나 다른 검색어로 찾아보세요.' : '다른 검색어로 찾아보세요. 상담 내용이나 파일 이름으로도 찾을 수 있어요.'}
        </EmptyState>
      ) : view === 'card' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((r) => (
            <ProductCard
              key={r.product.id}
              product={r.product}
              extra={extraOf(r.product.id)}
              note={noteOf(r.product.id)}
              match={r.historyMatch && <HistoryMatch hit={r.historyMatch} />}
            />
          ))}
        </div>
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {results.map((r) => (
            <ProductRow
              key={r.product.id}
              product={r.product}
              extra={extraOf(r.product.id)}
              note={noteOf(r.product.id)}
              match={r.historyMatch && <HistoryMatch hit={r.historyMatch} compact />}
            />
          ))}
        </div>
      )}
    </>
  )
}
