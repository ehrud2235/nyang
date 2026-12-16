import {
  ArrowRightLeft,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Flag,
  MessageSquareText,
  PackagePlus,
  Paperclip,
  PencilLine,
  ShoppingBag,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { formatDate } from '../../domain/dates'
import { TIMELINE_TYPE_LABEL } from '../../domain/labels'
import type { TimelineItem } from '../../domain/timeline'
import type { TimelineItemType } from '../../domain/types'

const STYLE: Record<TimelineItemType, { Icon: LucideIcon; cls: string }> = {
  PURCHASE_REGISTERED: { Icon: ShoppingBag, cls: 'bg-brand-600 text-white' },
  PRODUCT_CREATED: { Icon: PackagePlus, cls: 'bg-stone-200 text-stone-700' },
  PRODUCT_UPDATED: { Icon: PencilLine, cls: 'bg-stone-100 text-stone-600' },
  DEADLINE_CREATED: { Icon: CalendarClock, cls: 'bg-amber-100 text-amber-800' },
  DEADLINE_UPDATED: { Icon: CalendarClock, cls: 'bg-amber-50 text-amber-700' },
  DEADLINE_COMPLETED: { Icon: CalendarCheck, cls: 'bg-emerald-100 text-emerald-700' },
  MAINTENANCE_COMPLETED: { Icon: Wrench, cls: 'bg-emerald-100 text-emerald-700' },
  CASE_OPENED: { Icon: ClipboardList, cls: 'bg-sky-100 text-sky-700' },
  CASE_STATUS_CHANGED: { Icon: ArrowRightLeft, cls: 'bg-sky-100 text-sky-700' },
  CASE_UPDATED: { Icon: PencilLine, cls: 'bg-sky-50 text-sky-700' },
  CASE_NOTE: { Icon: MessageSquareText, cls: 'bg-sky-50 text-sky-700' },
  ATTACHMENT_ADDED: { Icon: Paperclip, cls: 'bg-stone-100 text-stone-600' },
  USER_EVENT: { Icon: Flag, cls: 'bg-violet-100 text-violet-700' },
}

export function Timeline({
  items,
  renderExtra,
  emptyText = '아직 기록이 없습니다.',
}: {
  items: TimelineItem[]
  renderExtra?: (item: TimelineItem) => ReactNode
  emptyText?: string
}) {
  if (items.length === 0) return <p className="text-sm text-stone-500">{emptyText}</p>
  return (
    <ol className="relative" data-testid="timeline">
      {items.map((item, i) => {
        const { Icon, cls } = STYLE[item.type]
        return (
          <li key={item.key} className="relative flex gap-3 pb-5 last:pb-0" data-type={item.type}>
            {i < items.length - 1 && <span className="absolute left-[17px] top-9 bottom-0 w-px bg-stone-200" aria-hidden />}
            <span className={`relative z-[1] grid size-9 shrink-0 place-items-center rounded-full ${cls}`}>
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <time className="text-sm font-semibold tabular-nums text-stone-500" dateTime={item.date}>
                  {formatDate(item.date)}
                </time>
                <span className="text-xs font-semibold text-stone-400">{TIMELINE_TYPE_LABEL[item.type]}</span>
              </div>
              <p className="font-semibold">{item.title}</p>
              {item.description && <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-stone-600">{item.description}</p>}
              {renderExtra?.(item)}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

const ORDER_KEY = 'afterbuy.timelineOrder'

/** 타임라인 정렬 방향(오래된순·최신순). 화면을 옮겨도 마지막 선택을 기억한다 */
export function useTimelineOrder(): [newestFirst: boolean, toggle: () => void] {
  const [newestFirst, setNewestFirst] = useState(() => {
    try {
      return localStorage.getItem(ORDER_KEY) === 'desc'
    } catch {
      return false
    }
  })
  const toggle = () => {
    const next = !newestFirst
    setNewestFirst(next)
    try {
      localStorage.setItem(ORDER_KEY, next ? 'desc' : 'asc')
    } catch {
      /* 저장할 수 없으면 이번 화면에서만 적용 */
    }
  }
  return [newestFirst, toggle]
}
