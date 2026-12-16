import type { Repository } from '../data/repository'
import { newId } from '../domain/ids'
import type { EventType, LocalDate, Snapshot, TimelineEvent, Timestamp } from '../domain/types'

/** 서비스 호출에 필요한 현재 상태. today는 사용자 지역 날짜, now는 기록 시각. */
export interface ServiceContext {
  repo: Repository
  snapshot: Snapshot
  today: LocalDate
  now: Timestamp
}

export interface EventInput {
  productId: string
  type: EventType
  date: LocalDate
  title: string
  description?: string
  caseId?: string | null
  deadlineId?: string | null
  attachmentIds?: string[]
  data?: Record<string, unknown> | null
  origin?: 'SYSTEM' | 'USER'
}

export function makeEvent(input: EventInput, now: Timestamp): TimelineEvent {
  return {
    id: newId(),
    productId: input.productId,
    caseId: input.caseId ?? null,
    deadlineId: input.deadlineId ?? null,
    type: input.type,
    date: input.date,
    title: input.title,
    description: input.description ?? '',
    attachmentIds: input.attachmentIds ?? [],
    data: input.data ?? null,
    origin: input.origin ?? 'SYSTEM',
    createdAt: now,
  }
}
