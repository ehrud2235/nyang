// 관리 건(반품·교환·수리·문의·기타) 파생 값 (설계서 5-3, DATA_MODEL §2.4)
import { diffDays } from './dates'
import { CLOSED_CASE_STATUSES } from './types'
import type { CaseStatus, CaseType, LocalDate, Product, ServiceCase, Snapshot } from './types'

export function isClosedStatus(status: CaseStatus): boolean {
  return CLOSED_CASE_STATUSES.includes(status)
}

export function isOpenCase(c: ServiceCase): boolean {
  return !isClosedStatus(c.status)
}

/** 새로 만들 때 고를 수 있는 상태 (종료 상태로 바로 만들지는 않는다) */
export const CREATABLE_STATUSES: readonly CaseStatus[] = ['DRAFT', 'SUBMITTED', 'WAITING', 'IN_PROGRESS']

/** 진행 단계 표시: 준비 → 접수 → 대기·진행 → 종료 */
export const CASE_STEPS = ['준비', '접수', '대기·진행', '종료'] as const

export function caseStepIndex(status: CaseStatus): number {
  switch (status) {
    case 'DRAFT':
      return 0
    case 'SUBMITTED':
      return 1
    case 'WAITING':
    case 'IN_PROGRESS':
      return 2
    default:
      return 3
  }
}

/** 진행 중인 건에 이 일수 이상 기록이 없으면 눈에 띄게 알린다 (확인 연락이 필요할 수 있음) */
export const CASE_STALE_DAYS = 7

/** 상세 화면에서 반품·교환 칸에 둘 유형 (나머지는 보증 및 수리 칸) */
export const RETURN_SIDE_TYPES: readonly CaseType[] = ['RETURN', 'EXCHANGE']

export interface CaseItem {
  serviceCase: ServiceCase
  product: Product
  /** 이 건의 마지막 기록 날짜 (기록이 없으면 시작일) */
  lastDate: LocalDate
  /** 오늘 - lastDate (일) */
  sinceLast: number
}

/** 이 건에서 가장 최근에 기록된 날짜. 후속 일정 기록은 제외하고 건 자체의 기록만 본다 */
export function lastCaseDate(snapshot: Snapshot, c: ServiceCase): LocalDate {
  let last = c.openedDate
  for (const e of snapshot.events) {
    if (e.caseId === c.id && e.deadlineId === null && e.date > last) last = e.date
  }
  return last
}

function toItem(snapshot: Snapshot, c: ServiceCase, product: Product, today: LocalDate): CaseItem {
  const lastDate = lastCaseDate(snapshot, c)
  return { serviceCase: c, product, lastDate, sinceLast: diffDays(lastDate, today) }
}

/**
 * 진행 중(종료 전) 관리 건. 제품이 반품 완료·판매·폐기 상태여도 보여 준다(환불 대기처럼 끝나지 않은 일이므로, DEC-34).
 * 준비 중 → 오래 기록이 없는 건 → 시작일 순
 */
export function openCases(snapshot: Snapshot, today: LocalDate): CaseItem[] {
  const products = new Map(snapshot.products.map((p) => [p.id, p]))
  const items: CaseItem[] = []
  for (const c of snapshot.cases) {
    const p = products.get(c.productId)
    if (!p || !isOpenCase(c)) continue
    items.push(toItem(snapshot, c, p, today))
  }
  return items.sort(
    (a, b) =>
      Number(b.serviceCase.status === 'DRAFT') - Number(a.serviceCase.status === 'DRAFT') ||
      a.lastDate.localeCompare(b.lastDate) ||
      a.serviceCase.openedDate.localeCompare(b.serviceCase.openedDate) ||
      a.serviceCase.id.localeCompare(b.serviceCase.id),
  )
}

/** 종료된 관리 건 (종료일 최신순). since를 주면 그 날짜 이후에 종료된 것만 */
export function closedCases(snapshot: Snapshot, today: LocalDate, since?: LocalDate): CaseItem[] {
  const products = new Map(snapshot.products.map((p) => [p.id, p]))
  const items: CaseItem[] = []
  for (const c of snapshot.cases) {
    const p = products.get(c.productId)
    if (!p || isOpenCase(c)) continue
    if (since && (c.closedDate ?? '') < since) continue
    items.push(toItem(snapshot, c, p, today))
  }
  return items.sort((a, b) => (b.serviceCase.closedDate ?? '').localeCompare(a.serviceCase.closedDate ?? '') || b.serviceCase.updatedAt.localeCompare(a.serviceCase.updatedAt))
}

/** 기록 내용의 첫 줄을 제목으로, 나머지를 설명으로 나눈다 (제목이 길면 잘라 쓰고 전체를 설명에 남긴다) */
export function splitRecordText(text: string, maxTitle = 60): { title: string; description: string } {
  const trimmed = text.trim()
  const [first = '', ...rest] = trimmed.split('\n')
  const head = first.trim()
  if (head.length > maxTitle) return { title: `${head.slice(0, maxTitle - 1)}…`, description: trimmed }
  return { title: head, description: rest.join('\n').trim() }
}

/** 저장된 기록(제목+설명)을 다시 편집할 내용으로 합친다 */
export function joinRecordText(title: string, description: string): string {
  if (title.endsWith('…') && description.startsWith(title.slice(0, -1))) return description
  return description ? `${title}\n${description}` : title
}
