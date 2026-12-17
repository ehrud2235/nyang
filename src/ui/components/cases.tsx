import { ClipboardList } from 'lucide-react'
import type { ReactNode } from 'react'
import { CASE_STALE_DAYS, CASE_STEPS, caseStepIndex, isClosedStatus, type CaseItem } from '../../domain/cases'
import { formatDate } from '../../domain/dates'
import { CASE_STATUS_LABEL, CASE_TYPE_LABEL } from '../../domain/labels'
import type { CaseStatus, CaseType, ServiceCase } from '../../domain/types'
import { Badge } from './display'
import { productHref } from './ProductCard'

export function caseHref(id: string) {
  return `#/cases/${encodeURIComponent(id)}`
}

/** 진행 중인 건은 파랑, 끝난 건은 회색 (정보 구조 §5) */
export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  return (
    <Badge tone={isClosedStatus(status) ? 'gray' : 'blue'} className={status === 'DRAFT' ? 'ring-1 ring-inset ring-sky-200' : ''}>
      {CASE_STATUS_LABEL[status]}
    </Badge>
  )
}

export function CaseTypeBadge({ type }: { type: CaseType }) {
  return <Badge tone={type === 'RETURN' || type === 'EXCHANGE' ? 'brand' : 'neutral'}>{CASE_TYPE_LABEL[type]}</Badge>
}

/** "오늘 기록" / "마지막 기록 3일 전" */
export function lastRecordLabel(sinceLast: number): string {
  return sinceLast <= 0 ? '오늘 기록' : `마지막 기록 ${sinceLast}일 전`
}

/** 대시보드·관리 센터·상세의 관리 건 한 줄 */
export function CaseRow({ item, showProduct = true, actions }: { item: CaseItem; showProduct?: boolean; actions?: ReactNode }) {
  const c = item.serviceCase
  const closed = isClosedStatus(c.status)
  const stale = !closed && c.status !== 'DRAFT' && item.sinceLast >= CASE_STALE_DAYS
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4" data-testid="case-row" data-type={c.type} data-status={c.status}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <CaseTypeBadge type={c.type} />
          <a href={caseHref(c.id)} className="tap font-semibold text-ink hover:text-brand-700 hover:underline" data-testid="case-link">
            {c.title}
          </a>
          <CaseStatusBadge status={c.status} />
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-stone-500">
          {showProduct && (
            <a href={productHref(item.product.id)} className="tap font-semibold text-stone-700 hover:text-brand-700 hover:underline" data-testid="case-product">
              {item.product.name}
            </a>
          )}
          <span className="inline-flex items-center gap-1">
            <ClipboardList className="size-3.5" aria-hidden />
            {closed ? `${formatDate(c.closedDate, false)} 종료` : `${formatDate(c.openedDate, false)} 시작`}
          </span>
          {c.status === 'DRAFT' ? (
            <span>· 아직 접수 전</span>
          ) : (
            !closed && (
              <span className={stale ? 'font-semibold text-amber-800' : ''} data-testid="case-last">
                · {lastRecordLabel(item.sinceLast)}
              </span>
            )
          )}
        </p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-1.5">{actions}</div>}
    </li>
  )
}

/** 진행 단계: 준비 → 접수 → 대기·진행 → 종료(완료·거절됨·취소됨) */
export function CaseSteps({ serviceCase }: { serviceCase: ServiceCase }) {
  const current = caseStepIndex(serviceCase.status)
  const closed = isClosedStatus(serviceCase.status)
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label="진행 단계" data-testid="case-steps">
      {CASE_STEPS.map((label, i) => {
        const text = i === CASE_STEPS.length - 1 && closed ? CASE_STATUS_LABEL[serviceCase.status] : label
        const reached = i <= current
        const bar = !reached ? 'bg-stone-200' : closed && serviceCase.status !== 'COMPLETED' ? 'bg-stone-400' : 'bg-brand-600'
        return (
          <li key={label} className="min-w-0" aria-current={i === current ? 'step' : undefined}>
            <span className={`block h-1.5 rounded-full ${bar}`} aria-hidden />
            <span className={`mt-1.5 block truncate text-[13px] ${i === current ? 'font-bold text-ink' : reached ? 'text-stone-600' : 'text-stone-400'}`}>{text}</span>
          </li>
        )
      })}
    </ol>
  )
}
