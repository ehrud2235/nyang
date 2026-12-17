import {
  Car,
  Laptop,
  Package,
  ReceiptText,
  Refrigerator,
  Shirt,
  ShoppingBasket,
  Sofa,
  type LucideIcon,
} from 'lucide-react'
import type { Category } from '../../domain/types'

export const CATEGORY_ICON: Record<Category, LucideIcon> = {
  ELECTRONICS: Laptop,
  APPLIANCE: Refrigerator,
  FURNITURE: Sofa,
  FASHION: Shirt,
  HOUSEHOLD: ShoppingBasket,
  VEHICLE: Car,
  OTHER: Package,
}

export function CategoryIcon({ category, className = 'size-5' }: { category: Category; className?: string }) {
  const Icon = CATEGORY_ICON[category]
  return <Icon className={className} aria-hidden />
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <a href="#/" className="flex min-h-11 items-center gap-2.5 rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-brand-100" aria-label="산 다음 대시보드">
      <span className="grid size-9 place-items-center rounded-xl bg-brand-600 text-white shadow-sm">
        <ReceiptText className="size-5" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className="block text-[17px] font-extrabold tracking-tight">산 다음</span>
        {!compact && <span className="block text-[11px] font-medium text-stone-500">AFTERBUY · 구매 이후 관리</span>}
      </span>
    </a>
  )
}
