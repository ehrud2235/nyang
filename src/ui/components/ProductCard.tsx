import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDate } from '../../domain/dates'
import { CATEGORY_LABEL, PRODUCT_STATUS_LABEL, formatWon } from '../../domain/labels'
import { ACTIVE_PRODUCT_STATUSES, type Product } from '../../domain/types'
import { Badge } from './display'
import { CategoryIcon } from './icons'

export function productHref(id: string) {
  return `#/products/${encodeURIComponent(id)}`
}

function StatusBadge({ product }: { product: Product }) {
  if (ACTIVE_PRODUCT_STATUSES.includes(product.status) && product.status === 'IN_USE') return null
  return <Badge tone="gray">{PRODUCT_STATUS_LABEL[product.status]}</Badge>
}

function purchaseLine(p: Product): string {
  return [p.purchaseDate ? formatDate(p.purchaseDate, false) : '구매일 미입력', p.purchasePrice !== null ? formatWon(p.purchasePrice) : null, p.purchasePlace || null]
    .filter(Boolean)
    .join(' · ')
}

/** 카드 보기 */
export function ProductCard({ product, extra, note, match }: { product: Product; extra?: ReactNode; note?: ReactNode; match?: ReactNode }) {
  return (
    <a
      href={productHref(product.id)}
      className="defer-paint group flex h-full flex-col rounded-2xl border border-line bg-white p-4 outline-none transition hover:border-brand-500/50 hover:shadow-md focus-visible:ring-4 focus-visible:ring-brand-100"
      data-testid="product-card"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-600">
          <CategoryIcon category={product.category} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold group-hover:text-brand-700">{product.name}</p>
          <p className="truncate text-sm text-stone-500">{[CATEGORY_LABEL[product.category], product.brand, product.modelName].filter(Boolean).join(' · ')}</p>
        </div>
        <StatusBadge product={product} />
      </div>
      <p className="mt-3 text-sm text-stone-600">{purchaseLine(product)}</p>
      {extra && <div className="mt-3 flex flex-wrap gap-1.5">{extra}</div>}
      {note && <div className="mt-2 text-[13px] text-stone-500">{note}</div>}
      {match && <div className="mt-2">{match}</div>}
    </a>
  )
}

/** 목록 보기 */
export function ProductRow({ product, extra, note, match }: { product: Product; extra?: ReactNode; note?: ReactNode; match?: ReactNode }) {
  return (
    <a
      href={productHref(product.id)}
      className="defer-paint group flex items-center gap-3 px-4 py-3 outline-none [contain-intrinsic-size:auto_4.5rem] hover:bg-stone-50 focus-visible:bg-brand-50"
      data-testid="product-row"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-600">
        <CategoryIcon category={product.category} className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <span className="truncate font-bold group-hover:text-brand-700">{product.name}</span>
          <StatusBadge product={product} />
        </p>
        <p className="truncate text-sm text-stone-500">{purchaseLine(product)}</p>
        {note && <div className="truncate text-[13px] text-stone-500">{note}</div>}
        {match}
      </div>
      {extra && <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">{extra}</div>}
      <ChevronRight className="size-4 shrink-0 text-stone-400" aria-hidden />
    </a>
  )
}
