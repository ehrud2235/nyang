import { ClipboardList, LayoutGrid, List, PackageSearch, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { summarizeProducts } from '../../domain/deadlines'
import type { ProductSort } from '../../domain/search'
import { searchProducts } from '../../services/productService'
import { Button, LinkButton } from '../components/Button'
import { NextTaskNote, WarrantyBadge } from '../components/deadlines'
import { Badge, EmptyState, PageHeader } from '../components/display'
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

export function ProductsPage() {
  const snap = useSnapshot()
  const { today } = useWorkspace()
  const [text, setText] = useState('')
  const [sort, setSort] = useState<ProductSort>('recent')
  const [view, setView] = useState<View>(loadView)
  const results = useMemo(() => searchProducts(snap, { text, sort }, today), [snap, text, sort, today])
  const summaries = useMemo(() => summarizeProducts(snap, today), [snap, today])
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
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">검색</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="제품명, 제조사, 모델명, 구매처로 검색"
            className="h-11 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
          />
        </label>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as ProductSort)}
          aria-label="정렬"
          className="h-11 rounded-xl border border-line bg-white px-3 text-[15px] outline-none focus:ring-4 focus:ring-brand-100"
        >
          <option value="recent">최근 등록순</option>
          <option value="purchaseDate">구매일 최신순</option>
          <option value="name">이름순</option>
        </select>
        <div className="flex rounded-xl border border-line bg-white p-1" role="group" aria-label="보기 방식">
          <button
            type="button"
            onClick={() => changeView('card')}
            aria-pressed={view === 'card'}
            className="grid size-9 place-items-center rounded-lg text-stone-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700"
            aria-label="카드로 보기"
          >
            <LayoutGrid className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => changeView('list')}
            aria-pressed={view === 'list'}
            className="grid size-9 place-items-center rounded-lg text-stone-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700"
            aria-label="목록으로 보기"
          >
            <List className="size-4" />
          </button>
        </div>
      </div>

      <p className="mb-3 text-sm text-stone-500" aria-live="polite">
        {text ? `검색 결과 ${results.length}개` : `전체 ${results.length}개`}
      </p>

      {results.length === 0 ? (
        <EmptyState icon={<Search className="size-6" aria-hidden />} title="조건에 맞는 물건이 없어요" actions={<Button onClick={() => setText('')}>검색어 지우기</Button>}>
          다른 검색어로 찾아보세요.
        </EmptyState>
      ) : view === 'card' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((r) => (
            <ProductCard key={r.product.id} product={r.product} extra={extraOf(r.product.id)} note={noteOf(r.product.id)} />
          ))}
        </div>
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {results.map((r) => (
            <ProductRow key={r.product.id} product={r.product} extra={extraOf(r.product.id)} note={noteOf(r.product.id)} />
          ))}
        </div>
      )}
    </>
  )
}
