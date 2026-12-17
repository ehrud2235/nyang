import { CalendarClock, Pencil, RotateCcw, ShieldCheck, ShieldOff, ShieldAlert, Clock } from 'lucide-react'
import type { ReactNode } from 'react'
import { dDayLabel, formatDate } from '../../domain/dates'
import { SOON_WINDOW, daysLeft as daysLeftOf, lastDoneOf, repeatLabel, urgencyOf, type TaskItem, type WarrantyInfo } from '../../domain/deadlines'
import { DEADLINE_SOURCE_LABEL, DEADLINE_TYPE_LABEL } from '../../domain/labels'
import type { Deadline, DeadlineType, LocalDate } from '../../domain/types'
import { useSnapshot } from '../../app/WorkspaceContext'
import { resolutionLabel, resolutionNoteOf } from '../../services/deadlineService'
import { Button } from './Button'
import { caseHref } from './cases'
import { Badge, type Tone } from './display'
import { productHref } from './ProductCard'

/** 마감까지 남은 날 또는 처리 결과 */
export function DueBadge({ deadline, today }: { deadline: Deadline; today: LocalDate }) {
  if (deadline.status !== 'OPEN') {
    return (
      <Badge tone={deadline.status === 'DONE' ? 'green' : 'gray'}>
        {resolutionLabel(deadline.type, deadline.status)} {formatDate(deadline.completedDate, false)}
      </Badge>
    )
  }
  const urgency = urgencyOf(deadline, today)
  const left = daysLeftOf(deadline, today)
  const tone: Tone = urgency === 'OVERDUE' ? 'red' : urgency === 'TODAY' || urgency === 'SOON' ? 'amber' : 'neutral'
  const text = urgency === 'TODAY' ? (deadline.type === 'WARRANTY_END' ? '오늘 만료' : '오늘 마감') : dDayLabel(left)
  return (
    <Badge tone={tone} className={urgency === 'TODAY' ? 'font-bold' : ''}>
      {text}
    </Badge>
  )
}

export function WarrantyBadge({ info, showNone = false }: { info: WarrantyInfo; showNone?: boolean }) {
  switch (info.state) {
    case 'NONE':
      return showNone ? <Badge tone="gray">보증 정보 없음</Badge> : null
    case 'ACTIVE':
      return (
        <Badge tone="green">
          <ShieldCheck className="size-3.5" aria-hidden />
          보증 중 · {formatDate(info.end, false)}까지
        </Badge>
      )
    case 'EXPIRING':
      return (
        <Badge tone="amber">
          <ShieldAlert className="size-3.5" aria-hidden />
          보증 곧 만료 · {info.daysLeft === 0 ? '오늘 만료' : `D-${info.daysLeft}`}
        </Badge>
      )
    case 'EXPIRED':
      return (
        <Badge tone="gray">
          <ShieldOff className="size-3.5" aria-hidden />
          보증 만료 · {formatDate(info.end, false)}
        </Badge>
      )
    case 'NOT_STARTED':
      return (
        <Badge tone="blue">
          <Clock className="size-3.5" aria-hidden />
          보증 시작 전 · {formatDate(info.start, false)}부터
        </Badge>
      )
  }
}

const TYPE_TONE: Record<DeadlineType, Tone> = {
  RETURN_DEADLINE: 'brand',
  WARRANTY_END: 'blue',
  MAINTENANCE: 'neutral',
  CUSTOM_REMINDER: 'neutral',
}

export function TypeBadge({ type }: { type: DeadlineType }) {
  return <Badge tone={TYPE_TONE[type]}>{DEADLINE_TYPE_LABEL[type]}</Badge>
}

/** 일정 처리 동작 (화면마다 같은 동작을 쓰도록 useDeadlineActions가 구현) */
export interface DeadlineActionHandlers {
  resolve(deadline: Deadline, status: 'DONE' | 'SKIPPED'): void
  reopen(deadline: Deadline): void
  edit(deadline: Deadline): void
}

/** 유형별 처리 버튼 이름. null이면 그 처리를 제공하지 않는다 */
export function actionLabels(type: DeadlineType): { done: string; skip: string | null } {
  switch (type) {
    case 'RETURN_DEADLINE':
      return { done: '처리 완료', skip: '반품 안 함' }
    case 'WARRANTY_END':
      return { done: '확인함', skip: null }
    default:
      return { done: '완료', skip: '건너뛰기' }
  }
}

export function DeadlineButtons({
  deadline,
  actions,
  today,
  compact = false,
}: {
  deadline: Deadline
  actions: DeadlineActionHandlers
  /** 주면 보증 '확인함'을 만료 30일 전부터만 보여 준다 (먼 보증을 실수로 끄지 않게) */
  today?: LocalDate
  compact?: boolean
}) {
  const size = 'sm' as const
  if (deadline.status !== 'OPEN') {
    return (
      <Button size={size} variant="ghost" onClick={() => actions.reopen(deadline)} icon={<RotateCcw className="size-3.5" aria-hidden />}>
        되돌리기
      </Button>
    )
  }
  const labels = actionLabels(deadline.type)
  const doneTooEarly = deadline.type === 'WARRANTY_END' && today !== undefined && daysLeftOf(deadline, today) > SOON_WINDOW.WARRANTY_END
  return (
    <>
      {!doneTooEarly && (
        <Button size={size} variant="subtle" onClick={() => actions.resolve(deadline, 'DONE')}>
          {labels.done}
        </Button>
      )}
      {labels.skip && (
        <Button size={size} variant="ghost" onClick={() => actions.resolve(deadline, 'SKIPPED')}>
          {labels.skip}
        </Button>
      )}
      <Button size={size} variant="ghost" onClick={() => actions.edit(deadline)} icon={<Pencil className="size-3.5" aria-hidden />} aria-label={`${deadline.title} 수정`}>
        {compact ? null : '수정'}
      </Button>
    </>
  )
}

/** 대시보드·관리 센터의 할 일 한 줄 */
export function TaskRow({
  item,
  today,
  actions,
  showProduct = true,
  extra,
}: {
  item: TaskItem
  today: LocalDate
  actions: DeadlineActionHandlers
  showProduct?: boolean
  extra?: ReactNode
}) {
  const d = item.deadline
  const snap = useSnapshot()
  const linkedCase = d.caseId ? snap.cases.find((c) => c.id === d.caseId) : undefined
  const showTitle = d.type === 'CUSTOM_REMINDER' || d.type === 'MAINTENANCE' || d.title !== DEADLINE_TYPE_LABEL[d.type]
  return (
    <li className="defer-paint flex flex-col gap-2 py-3 [contain-intrinsic-size:auto_5rem] sm:flex-row sm:items-center sm:gap-4" data-testid="task-row" data-type={d.type} data-status={d.status}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <TypeBadge type={d.type} />
          {showTitle && <span className="font-semibold">{d.title}</span>}
          {showProduct && (
            <a href={productHref(item.product.id)} className="tap font-semibold text-ink hover:text-brand-700 hover:underline" data-testid="task-product">
              {item.product.name}
            </a>
          )}
          <DueBadge deadline={d} today={today} />
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-stone-500">
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="size-3.5" aria-hidden />
            {formatDate(d.dueDate)}
          </span>
          <span>· {DEADLINE_SOURCE_LABEL[d.type]}</span>
          {d.type === 'MAINTENANCE' && d.repeat && <span data-testid="task-repeat">· {repeatLabel(d.repeat)}</span>}
          {linkedCase && (
            <a href={caseHref(linkedCase.id)} className="tap font-semibold text-sky-800 hover:underline" data-testid="task-case">
              · 관리 건: {linkedCase.title}
            </a>
          )}
        </p>
        {extra}
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        <DeadlineButtons deadline={d} actions={actions} today={today} compact />
      </div>
    </li>
  )
}

/** 목록 카드의 '다음 일정' 한 줄 */
export function NextTaskNote({ item, today }: { item: TaskItem; today: LocalDate }) {
  const d = item.deadline
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="next-task">
      <span>
        다음 일정: {d.type === 'CUSTOM_REMINDER' || d.type === 'MAINTENANCE' ? d.title : DEADLINE_TYPE_LABEL[d.type]} {formatDate(d.dueDate, false)}
      </span>
      <DueBadge deadline={d} today={today} />
    </span>
  )
}

/** 상세 화면의 반품 마감·할 일 한 줄 (메모·처리 메모 포함) */
export function DeadlineItem({
  deadline,
  today,
  actions,
  label,
  showCase = true,
}: {
  deadline: Deadline
  today: LocalDate
  actions: DeadlineActionHandlers
  label: string
  /** 관리 건의 후속 일정이면 그 건으로 가는 링크를 보여 준다 (관리 건 화면에서는 끈다) */
  showCase?: boolean
}) {
  const snap = useSnapshot()
  const resolutionNote = deadline.status !== 'OPEN' ? resolutionNoteOf(snap, deadline.id) : ''
  const linkedCase = showCase && deadline.caseId ? snap.cases.find((c) => c.id === deadline.caseId) : undefined
  const maintenance = deadline.type === 'MAINTENANCE'
  const lastDone = maintenance && deadline.status === 'OPEN' ? lastDoneOf(snap, deadline) : null
  return (
    <li className="py-3 first:pt-0 last:pb-0" data-testid="deadline-item" data-type={deadline.type} data-status={deadline.status}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{label}</span>
        <span className="tabular-nums">{formatDate(deadline.dueDate)}</span>
        <DueBadge deadline={deadline} today={today} />
      </div>
      <p className="mt-0.5 text-[13px] text-stone-500">
        {DEADLINE_SOURCE_LABEL[deadline.type]}
        {maintenance && <span data-testid="repeat-label"> · {deadline.repeat ? repeatLabel(deadline.repeat) : '반복 안 함'}</span>}
        {lastDone && <span data-testid="last-done"> · 지난번 완료 {formatDate(lastDone, false)}</span>}
        {linkedCase && (
          <a href={caseHref(linkedCase.id)} className="tap font-semibold text-sky-800 hover:underline" data-testid="task-case">
            {' '}
            · 관리 건: {linkedCase.title}
          </a>
        )}
      </p>
      {deadline.note && <p className="mt-1 whitespace-pre-line text-sm text-stone-700">{deadline.note}</p>}
      {resolutionNote && <p className="mt-1 whitespace-pre-line text-sm text-stone-600">처리 메모: {resolutionNote}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <DeadlineButtons deadline={deadline} actions={actions} />
      </div>
    </li>
  )
}
