// 제품 검색·필터·정렬 (설계서 §03-B, R-11)
import type { Product, Snapshot } from './types'

export type ProductSort = 'recent' | 'purchaseDate' | 'name'

export interface ProductQuery {
  text?: string
  sort?: ProductSort
}

export interface ProductSearchResult {
  product: Product
  /** 이력(관리 건·기록·첨부)에서만 일치한 경우 그 내용 */
  historyMatch: string | null
}

export function normalize(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
}

function productHaystack(p: Product): string {
  return normalize([p.name, p.brand, p.modelName, p.serialNumber, p.purchasePlace, p.description].join(' '))
}

export function sortProducts(list: ProductSearchResult[], sort: ProductSort): ProductSearchResult[] {
  const arr = [...list]
  if (sort === 'name') arr.sort((a, b) => a.product.name.localeCompare(b.product.name, 'ko'))
  else if (sort === 'purchaseDate')
    arr.sort((a, b) => (b.product.purchaseDate ?? '').localeCompare(a.product.purchaseDate ?? ''))
  else arr.sort((a, b) => b.product.createdAt.localeCompare(a.product.createdAt))
  return arr
}

export function searchProducts(snapshot: Snapshot, query: ProductQuery, _today: string): ProductSearchResult[] {
  const terms = normalize(query.text ?? '')
    .split(' ')
    .filter(Boolean)
  const results: ProductSearchResult[] = []
  for (const product of snapshot.products) {
    if (terms.length === 0) {
      results.push({ product, historyMatch: null })
      continue
    }
    const hay = productHaystack(product)
    if (terms.every((t) => hay.includes(t))) results.push({ product, historyMatch: null })
  }
  return sortProducts(results, query.sort ?? 'recent')
}
