// 데이터 모델 정의 (docs/DATA_MODEL.md 와 1:1 대응)

/** 시간대 없는 지역 달력 날짜 'YYYY-MM-DD' */
export type LocalDate = string
/** UTC ISO 8601 시각 (Date.prototype.toISOString) */
export type Timestamp = string

export const SCHEMA_VERSION = 1

export const CATEGORIES = ['ELECTRONICS', 'APPLIANCE', 'FURNITURE', 'FASHION', 'HOUSEHOLD', 'VEHICLE', 'OTHER'] as const
export type Category = (typeof CATEGORIES)[number]

export const PRODUCT_STATUSES = ['IN_USE', 'STORED', 'RETURNED', 'SOLD', 'DISPOSED'] as const
export type ProductStatus = (typeof PRODUCT_STATUSES)[number]
/** 관리 중(일정·할 일 대상)인 상태 */
export const ACTIVE_PRODUCT_STATUSES: readonly ProductStatus[] = ['IN_USE', 'STORED']

export type WorkspaceKind = 'PERSONAL' | 'DEMO'
export interface Workspace {
  id: string
  name: string
  kind: WorkspaceKind
  schemaVersion: number
  createdAt: Timestamp
}

export interface Product {
  id: string
  name: string
  brand: string
  modelName: string
  serialNumber: string
  category: Category
  purchaseDate: LocalDate | null
  purchasePrice: number | null
  purchasePlace: string
  description: string
  status: ProductStatus
  createdAt: Timestamp
  updatedAt: Timestamp
}

export const DEADLINE_TYPES = ['RETURN_DEADLINE', 'WARRANTY_END', 'MAINTENANCE', 'CUSTOM_REMINDER'] as const
export type DeadlineType = (typeof DEADLINE_TYPES)[number]
export const DEADLINE_STATUSES = ['OPEN', 'DONE', 'SKIPPED'] as const
export type DeadlineStatus = (typeof DEADLINE_STATUSES)[number]
export const REPEAT_UNITS = ['DAY', 'WEEK', 'MONTH', 'YEAR'] as const
export type RepeatUnit = (typeof REPEAT_UNITS)[number]
export interface Repeat {
  every: number
  unit: RepeatUnit
}

export interface Deadline {
  id: string
  productId: string
  caseId: string | null
  type: DeadlineType
  title: string
  dueDate: LocalDate
  status: DeadlineStatus
  completedDate: LocalDate | null
  note: string
  startDate: LocalDate | null
  provider: string
  repeat: Repeat | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export const CASE_TYPES = ['RETURN', 'EXCHANGE', 'REPAIR', 'INQUIRY', 'OTHER'] as const
export type CaseType = (typeof CASE_TYPES)[number]
export const CASE_STATUSES = ['DRAFT', 'SUBMITTED', 'WAITING', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const
export type CaseStatus = (typeof CASE_STATUSES)[number]
export const CLOSED_CASE_STATUSES: readonly CaseStatus[] = ['COMPLETED', 'REJECTED', 'CANCELLED']

export interface ServiceCase {
  id: string
  productId: string
  type: CaseType
  title: string
  description: string
  status: CaseStatus
  openedDate: LocalDate
  closedDate: LocalDate | null
  counterparty: string
  referenceNumber: string
  cost: number | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export const EVENT_TYPES = [
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'DEADLINE_CREATED',
  'DEADLINE_UPDATED',
  'DEADLINE_COMPLETED',
  'MAINTENANCE_COMPLETED',
  'CASE_OPENED',
  'CASE_STATUS_CHANGED',
  'CASE_UPDATED',
  'CASE_NOTE',
  'ATTACHMENT_ADDED',
  'USER_EVENT',
] as const
export type EventType = (typeof EVENT_TYPES)[number]
/** 저장하지 않고 구매일에서 파생하는 타임라인 항목 */
export type TimelineItemType = EventType | 'PURCHASE_REGISTERED'

export interface TimelineEvent {
  id: string
  productId: string
  caseId: string | null
  deadlineId: string | null
  type: EventType
  date: LocalDate
  title: string
  description: string
  attachmentIds: string[]
  data: Record<string, unknown> | null
  origin: 'SYSTEM' | 'USER'
  createdAt: Timestamp
}

export const ATTACHMENT_KINDS = ['RECEIPT', 'PHOTO', 'WARRANTY', 'MANUAL', 'REPAIR_DOC', 'OTHER'] as const
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number]
export const FILE_TYPES = ['IMAGE', 'PDF', 'DOCUMENT'] as const
export type FileType = (typeof FILE_TYPES)[number]

export interface Attachment {
  id: string
  productId: string
  caseId: string | null
  kind: AttachmentKind
  fileName: string
  fileType: FileType
  mimeType: string
  fileSize: number
  fileRef: string
  sha256: string
  note: string
  createdAt: Timestamp
}

export interface StoredFile {
  id: string
  blob: Blob
}

export interface ActivityMeta {
  lastModifiedAt: Timestamp | null
}
export interface BackupMeta {
  lastBackupAt: Timestamp | null
  lastRestoreAt: Timestamp | null
}

/** 화면이 사용하는 전체 상태(파일 내용 제외) */
export interface Snapshot {
  workspace: Workspace
  products: Product[]
  deadlines: Deadline[]
  cases: ServiceCase[]
  events: TimelineEvent[]
  attachments: Attachment[]
  activity: ActivityMeta
  backup: BackupMeta
}
