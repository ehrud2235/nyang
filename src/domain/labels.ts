import type {
  AttachmentKind,
  CaseStatus,
  CaseType,
  Category,
  DeadlineStatus,
  DeadlineType,
  FileType,
  ProductStatus,
  RepeatUnit,
  TimelineItemType,
} from './types'

export const CATEGORY_LABEL: Record<Category, string> = {
  ELECTRONICS: '전자기기',
  APPLIANCE: '가전제품',
  FURNITURE: '가구 및 인테리어',
  FASHION: '의류 및 액세서리',
  HOUSEHOLD: '생활용품',
  VEHICLE: '자동차 및 이동수단',
  OTHER: '기타',
}

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  IN_USE: '사용 중',
  STORED: '보관 중',
  RETURNED: '반품 완료',
  SOLD: '판매·양도',
  DISPOSED: '폐기',
}

export const DEADLINE_TYPE_LABEL: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '반품 마감',
  WARRANTY_END: '보증 만료',
  MAINTENANCE: '유지보수',
  CUSTOM_REMINDER: '할 일',
}

/** 정보 출처 (설계서 중요 정책: 판매자 정책 · 제조사 보증 · 개인 일정 분리) */
export const DEADLINE_SOURCE_LABEL: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '판매자 정책 · 사용자 확인',
  WARRANTY_END: '보증 조건 · 사용자 확인',
  MAINTENANCE: '개인 관리 일정',
  CUSTOM_REMINDER: '개인 할 일',
}

export const DEADLINE_DEFAULT_TITLE: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '반품 마감',
  WARRANTY_END: '보증 만료',
  MAINTENANCE: '정기 점검',
  CUSTOM_REMINDER: '할 일',
}

export const DEADLINE_STATUS_LABEL: Record<DeadlineStatus, string> = {
  OPEN: '진행 중',
  DONE: '완료',
  SKIPPED: '건너뜀',
}

export const REPEAT_UNIT_LABEL: Record<RepeatUnit, string> = {
  DAY: '일',
  WEEK: '주',
  MONTH: '개월',
  YEAR: '년',
}

export const CASE_TYPE_LABEL: Record<CaseType, string> = {
  RETURN: '반품',
  EXCHANGE: '교환',
  REPAIR: '수리',
  INQUIRY: '문의',
  OTHER: '기타',
}

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  DRAFT: '준비 중',
  SUBMITTED: '접수됨',
  WAITING: '회신·입고 대기',
  IN_PROGRESS: '진행 중',
  COMPLETED: '완료',
  REJECTED: '거절됨',
  CANCELLED: '취소됨',
}

export const ATTACHMENT_KIND_LABEL: Record<AttachmentKind, string> = {
  RECEIPT: '구매 영수증',
  PHOTO: '제품 사진',
  WARRANTY: '보증서',
  MANUAL: '사용 설명서',
  REPAIR_DOC: '수리 내역서',
  OTHER: '기타 문서',
}

export const FILE_TYPE_LABEL: Record<FileType, string> = {
  IMAGE: '이미지',
  PDF: 'PDF',
  DOCUMENT: '문서',
}

export const TIMELINE_TYPE_LABEL: Record<TimelineItemType, string> = {
  PURCHASE_REGISTERED: '구매',
  PRODUCT_CREATED: '등록',
  PRODUCT_UPDATED: '정보 수정',
  DEADLINE_CREATED: '일정 등록',
  DEADLINE_UPDATED: '일정 변경',
  DEADLINE_COMPLETED: '일정 처리',
  MAINTENANCE_COMPLETED: '유지보수',
  CASE_OPENED: '관리 건',
  CASE_STATUS_CHANGED: '상태 변경',
  CASE_UPDATED: '관리 건 수정',
  CASE_NOTE: '상담·처리 기록',
  ATTACHMENT_ADDED: '첨부',
  USER_EVENT: '사건 기록',
}

/** 제품 필드 이름 (수정 이력 표시용) */
export const PRODUCT_FIELD_LABEL: Record<string, string> = {
  name: '제품명',
  brand: '제조사',
  modelName: '모델명',
  serialNumber: '시리얼 번호',
  category: '카테고리',
  purchaseDate: '구매일',
  purchasePrice: '구매가격',
  purchasePlace: '구매처',
  description: '메모',
  status: '상태',
}

export function formatWon(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${value.toLocaleString('ko-KR')}원`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
