// Timeline Engine: 저장된 이벤트 + 파생 이벤트(구매)를 시간순으로 통합한다. (설계서 5-5, DEC-10)
import { formatWon } from './labels'
import type { LocalDate, Product, TimelineEvent, TimelineItemType, Timestamp } from './types'

export interface TimelineItem {
  key: string
  eventId: string | null
  type: TimelineItemType
  date: LocalDate
  title: string
  description: string
  attachmentIds: string[]
  caseId: string | null
  deadlineId: string | null
  origin: 'SYSTEM' | 'USER'
  data: Record<string, unknown> | null
  createdAt: Timestamp
}

export function purchaseItem(product: Product): TimelineItem | null {
  if (!product.purchaseDate) return null
  const detail = [product.purchasePlace, product.purchasePrice !== null ? formatWon(product.purchasePrice) : '']
    .filter(Boolean)
    .join(' · ')
  return {
    key: `purchase:${product.id}`,
    eventId: null,
    type: 'PURCHASE_REGISTERED',
    date: product.purchaseDate,
    title: '제품 구매',
    description: detail,
    attachmentIds: [],
    caseId: null,
    deadlineId: null,
    origin: 'SYSTEM',
    data: null,
    createdAt: '',
  }
}

export function eventToItem(e: TimelineEvent): TimelineItem {
  return {
    key: e.id,
    eventId: e.id,
    type: e.type,
    date: e.date,
    title: e.title,
    description: e.description,
    attachmentIds: e.attachmentIds,
    caseId: e.caseId,
    deadlineId: e.deadlineId,
    origin: e.origin,
    data: e.data,
    createdAt: e.createdAt,
  }
}

/** 날짜 → (같은 날이면) 구매가 먼저 → 기록 시각 → id 순 */
export function compareTimelineItems(a: TimelineItem, b: TimelineItem): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1
  const ap = a.type === 'PURCHASE_REGISTERED' ? 0 : 1
  const bp = b.type === 'PURCHASE_REGISTERED' ? 0 : 1
  if (ap !== bp) return ap - bp
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
}

export function buildTimeline(product: Product, events: TimelineEvent[], caseId?: string): TimelineItem[] {
  const items = events
    .filter((e) => e.productId === product.id && (caseId === undefined || e.caseId === caseId))
    .map(eventToItem)
  if (caseId === undefined) {
    const p = purchaseItem(product)
    if (p) items.push(p)
  }
  return items.sort(compareTimelineItems)
}
