// 단위 테스트 공용 도우미
import { openIdbRepository, type IdbRepository } from '../../src/data/idbRepository'
import { newId } from '../../src/domain/ids'
import type { Attachment, Deadline, Product, ServiceCase, Snapshot, TimelineEvent } from '../../src/domain/types'
import { emptyProductForm, type ProductFormValues } from '../../src/domain/validation'
import type { ServiceContext } from '../../src/services/context'

export const TODAY = '2026-12-16'
export const NOW = '2026-12-16T03:00:00.000Z'

let counter = 0

/** 테스트마다 새 DB 이름으로 연 저장소 (워크스페이스 포함) */
export async function freshRepo(): Promise<IdbRepository> {
  const repo = await openIdbRepository(`afterbuy-test-${process.pid}-${++counter}`)
  await repo.createWorkspace({ name: '테스트', kind: 'PERSONAL' }, NOW)
  return repo
}

export async function ctxOf(repo: IdbRepository, today = TODAY, now = NOW): Promise<ServiceContext> {
  return { repo, snapshot: await repo.loadSnapshot(), today, now }
}

export function form(overrides: Partial<ProductFormValues> = {}): ProductFormValues {
  return { ...emptyProductForm(), ...overrides }
}

export function product(overrides: Partial<Product> = {}): Product {
  return {
    id: newId(),
    name: '무선 이어폰',
    brand: '',
    modelName: '',
    serialNumber: '',
    category: 'ELECTRONICS',
    purchaseDate: '2026-12-08',
    purchasePrice: 159000,
    purchasePlace: '온라인 쇼핑몰',
    description: '',
    status: 'IN_USE',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function deadline(productId: string, overrides: Partial<Deadline> = {}): Deadline {
  return {
    id: newId(),
    productId,
    caseId: null,
    type: 'RETURN_DEADLINE',
    title: '반품 마감',
    dueDate: '2026-12-15',
    status: 'OPEN',
    completedDate: null,
    note: '',
    startDate: null,
    provider: '',
    repeat: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function serviceCase(productId: string, overrides: Partial<ServiceCase> = {}): ServiceCase {
  return {
    id: newId(),
    productId,
    type: 'REPAIR',
    title: '화면 깜빡임 수리',
    description: '',
    status: 'SUBMITTED',
    openedDate: '2026-12-10',
    closedDate: null,
    counterparty: '',
    referenceNumber: '',
    cost: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function event(productId: string, overrides: Partial<TimelineEvent> = {}): TimelineEvent {
  return {
    id: newId(),
    productId,
    caseId: null,
    deadlineId: null,
    type: 'USER_EVENT',
    date: '2026-12-10',
    title: '기록',
    description: '',
    attachmentIds: [],
    data: null,
    origin: 'USER',
    createdAt: NOW,
    ...overrides,
  }
}

export function attachment(productId: string, fileRef: string, overrides: Partial<Attachment> = {}): Attachment {
  return {
    id: newId(),
    productId,
    caseId: null,
    kind: 'RECEIPT',
    fileName: 'receipt.png',
    fileType: 'IMAGE',
    mimeType: 'image/png',
    fileSize: 5,
    fileRef,
    sha256: '',
    note: '',
    createdAt: NOW,
    ...overrides,
  }
}

/** 저장소 없이 도메인 함수만 시험할 때 쓰는 스냅샷 */
export function snapshotOf(partial: Partial<Snapshot>): Snapshot {
  return {
    workspace: { id: 'w', name: '테스트', kind: 'PERSONAL', schemaVersion: 1, createdAt: NOW },
    products: [],
    deadlines: [],
    cases: [],
    events: [],
    attachments: [],
    activity: { lastModifiedAt: null },
    backup: { lastBackupAt: null, lastRestoreAt: null },
    ...partial,
  }
}
