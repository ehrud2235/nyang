// Local Persistence Layer의 인터페이스.
// 화면·서비스는 이 인터페이스에만 의존한다. 향후 동기화 백엔드는 같은 인터페이스로 구현을 추가한다. (설계서 RISK-05)
import type {
  Attachment,
  Deadline,
  Product,
  ServiceCase,
  Snapshot,
  StoredFile,
  TimelineEvent,
  Timestamp,
  Workspace,
  WorkspaceKind,
} from '../domain/types'

export interface RecordMap {
  products: Product
  deadlines: Deadline
  cases: ServiceCase
  events: TimelineEvent
  attachments: Attachment
  files: StoredFile
}
export type RecordStore = keyof RecordMap
export const RECORD_STORES: readonly RecordStore[] = ['products', 'deadlines', 'cases', 'events', 'attachments', 'files']

/** 여러 저장소에 걸친 변경 묶음. commit 한 번(단일 트랜잭션)으로 저장된다. */
export interface ChangeSet {
  put?: { [K in RecordStore]?: RecordMap[K][] }
  delete?: { [K in RecordStore]?: string[] }
  meta?: Record<string, unknown>
}

/** 백업용 전체 데이터 (파일 내용 포함) */
export interface DataBundle {
  workspace: Workspace
  products: Product[]
  deadlines: Deadline[]
  cases: ServiceCase[]
  events: TimelineEvent[]
  attachments: Attachment[]
  files: StoredFile[]
}

export interface CommitOptions {
  /** false면 '마지막 변경' 시각을 바꾸지 않는다 (백업 기록처럼 데이터가 바뀌지 않는 저장) */
  touchActivity?: boolean
}

export interface Repository {
  readonly name: string
  getWorkspace(): Promise<Workspace | null>
  createWorkspace(input: { name: string; kind: WorkspaceKind }, now: Timestamp): Promise<Workspace>
  loadSnapshot(): Promise<Snapshot>
  commit(changes: ChangeSet, now: Timestamp, options?: CommitOptions): Promise<void>
  getFile(id: string): Promise<Blob | null>
  /** 첨부 파일까지 포함한 전체 데이터 (백업용) */
  exportAll(): Promise<DataBundle>
  /** 현재 데이터를 모두 지우고 bundle로 교체한다(meta는 함께 저장할 값). 실패하면 아무것도 바뀌지 않는다. */
  replaceAll(bundle: DataBundle, now: Timestamp, meta?: Record<string, unknown>): Promise<void>
  close(): void
}
