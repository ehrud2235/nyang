// IndexedDB 구현 (docs/DATA_MODEL.md §5)
import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { SCHEMA_VERSION } from '../domain/types'
import type {
  ActivityMeta,
  Attachment,
  BackupMeta,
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
import { newId } from '../domain/ids'
import { RECORD_STORES, type ChangeSet, type CommitOptions, type DataBundle, type RecordStore, type Repository } from './repository'

export const DB_VERSION = 1

interface MetaRecord {
  key: string
  value: unknown
}

interface AfterbuySchema extends DBSchema {
  meta: { key: string; value: MetaRecord }
  products: { key: string; value: Product }
  deadlines: { key: string; value: Deadline; indexes: { productId: string; caseId: string } }
  cases: { key: string; value: ServiceCase; indexes: { productId: string } }
  events: { key: string; value: TimelineEvent; indexes: { productId: string; caseId: string } }
  attachments: { key: string; value: Attachment; indexes: { productId: string; caseId: string } }
  files: { key: string; value: StoredFile }
}

type DB = IDBPDatabase<AfterbuySchema>
const ALL_STORES = ['meta', ...RECORD_STORES] as const

export interface OpenOptions {
  /** 다른 탭이 새 버전으로 DB를 열거나(upgrade) DB를 지우려 할 때(delete). 이 탭은 연결을 닫는다 */
  onVersionChange?: (reason: 'upgrade' | 'delete') => void
}

export async function openIdbRepository(name: string, options: OpenOptions = {}): Promise<IdbRepository> {
  const db = await openDB<AfterbuySchema>(name, DB_VERSION, {
    upgrade(database, oldVersion) {
      // 버전별 단계 마이그레이션. 새 버전을 추가할 때는 if (oldVersion < 2) { ... } 를 덧붙인다.
      if (oldVersion < 1) {
        database.createObjectStore('meta', { keyPath: 'key' })
        database.createObjectStore('products', { keyPath: 'id' })
        const deadlines = database.createObjectStore('deadlines', { keyPath: 'id' })
        deadlines.createIndex('productId', 'productId')
        deadlines.createIndex('caseId', 'caseId')
        const cases = database.createObjectStore('cases', { keyPath: 'id' })
        cases.createIndex('productId', 'productId')
        const events = database.createObjectStore('events', { keyPath: 'id' })
        events.createIndex('productId', 'productId')
        events.createIndex('caseId', 'caseId')
        const attachments = database.createObjectStore('attachments', { keyPath: 'id' })
        attachments.createIndex('productId', 'productId')
        attachments.createIndex('caseId', 'caseId')
        database.createObjectStore('files', { keyPath: 'id' })
      }
    },
    blocking(_currentVersion, blockedVersion) {
      db.close()
      options.onVersionChange?.(blockedVersion === null ? 'delete' : 'upgrade')
    },
  })
  return new IdbRepository(name, db)
}

export async function deleteDatabase(name: string): Promise<void> {
  await deleteDB(name)
}

/**
 * DB를 지운다. 이 앱의 다른 탭은 알림을 받고 연결을 닫으므로 보통 바로 지워진다.
 * 연결을 닫지 않는 곳이 있어 막히면(blocked) blockedTimeoutMs 뒤 'blocked'를 돌려준다.
 * 이때 삭제 요청은 취소되지 않고, 막던 연결이 닫히면 그때 지워진다.
 * 큰 DB를 지우는 데 걸리는 시간에는 제한을 두지 않는다(막혔을 때만 기다림을 끊는다).
 */
export function deleteDatabaseSafely(name: string, blockedTimeoutMs = 3000): Promise<'deleted' | 'blocked'> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    deleteDB(name, {
      blocked() {
        timer ??= setTimeout(() => resolve('blocked'), blockedTimeoutMs)
      },
    }).then(
      () => {
        clearTimeout(timer)
        resolve('deleted')
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error('저장소를 지우지 못했습니다'))
      },
    )
  })
}

/**
 * 동기 오류로 묶음을 중단할 때: 트랜잭션을 취소하고, 이미 보낸 요청들의 AbortError를 모두 처리한다.
 * (처리하지 않으면 '처리되지 않은 Promise 거부'가 남는다)
 */
async function abortQuietly(tx: { abort(): void; done: Promise<void> }, pending: Promise<unknown>[]): Promise<void> {
  try {
    tx.abort()
  } catch {
    /* 이미 종료된 트랜잭션 */
  }
  await Promise.allSettled([...pending, tx.done])
}

export class IdbRepository implements Repository {
  readonly name: string
  private db: DB

  constructor(name: string, db: DB) {
    this.name = name
    this.db = db
  }

  async getWorkspace(): Promise<Workspace | null> {
    const rec = await this.db.get('meta', 'workspace')
    return (rec?.value as Workspace | undefined) ?? null
  }

  async createWorkspace(input: { name: string; kind: WorkspaceKind }, now: Timestamp): Promise<Workspace> {
    const existing = await this.getWorkspace()
    if (existing) return existing
    const workspace: Workspace = {
      id: newId(),
      name: input.name,
      kind: input.kind,
      schemaVersion: SCHEMA_VERSION,
      createdAt: now,
    }
    const tx = this.db.transaction('meta', 'readwrite')
    await Promise.all([
      tx.store.put({ key: 'workspace', value: workspace }),
      tx.store.put({ key: 'activity', value: { lastModifiedAt: null } satisfies ActivityMeta }),
      tx.store.put({ key: 'backup', value: { lastBackupAt: null, lastRestoreAt: null } satisfies BackupMeta }),
      tx.done,
    ])
    return workspace
  }

  async loadSnapshot(): Promise<Snapshot> {
    const tx = this.db.transaction(['meta', 'products', 'deadlines', 'cases', 'events', 'attachments'], 'readonly')
    const [meta, products, deadlines, cases, events, attachments] = await Promise.all([
      tx.objectStore('meta').getAll(),
      tx.objectStore('products').getAll(),
      tx.objectStore('deadlines').getAll(),
      tx.objectStore('cases').getAll(),
      tx.objectStore('events').getAll(),
      tx.objectStore('attachments').getAll(),
      tx.done,
    ])
    const m = new Map(meta.map((r) => [r.key, r.value]))
    const workspace = m.get('workspace') as Workspace | undefined
    if (!workspace) throw new Error('워크스페이스가 없습니다')
    return {
      workspace,
      products,
      deadlines,
      cases,
      events,
      attachments,
      activity: (m.get('activity') as ActivityMeta | undefined) ?? { lastModifiedAt: null },
      backup: (m.get('backup') as BackupMeta | undefined) ?? { lastBackupAt: null, lastRestoreAt: null },
    }
  }

  async commit(changes: ChangeSet, now: Timestamp, options: CommitOptions = {}): Promise<void> {
    const touched = new Set<string>(['meta'])
    for (const s of Object.keys(changes.put ?? {})) touched.add(s)
    for (const s of Object.keys(changes.delete ?? {})) touched.add(s)
    const tx = this.db.transaction([...touched] as (typeof ALL_STORES)[number][], 'readwrite')
    const pending: Promise<unknown>[] = []
    try {
      for (const [store, items] of Object.entries(changes.put ?? {}) as [RecordStore, { id: string }[]][]) {
        for (const item of items ?? []) {
          if (!item || typeof item.id !== 'string' || !item.id) throw new Error(`잘못된 레코드(${store})`)
          pending.push(tx.objectStore(store).put(item as never))
        }
      }
      for (const [store, ids] of Object.entries(changes.delete ?? {}) as [RecordStore, string[]][]) {
        for (const id of ids ?? []) pending.push(tx.objectStore(store).delete(id))
      }
      for (const [key, value] of Object.entries(changes.meta ?? {})) {
        pending.push(tx.objectStore('meta').put({ key, value }))
      }
      if (options.touchActivity !== false) pending.push(tx.objectStore('meta').put({ key: 'activity', value: { lastModifiedAt: now } satisfies ActivityMeta }))
    } catch (error) {
      await abortQuietly(tx, pending)
      throw error
    }
    await Promise.all([...pending, tx.done])
  }

  async getFile(id: string): Promise<Blob | null> {
    const rec = await this.db.get('files', id)
    return rec?.blob ?? null
  }

  async exportAll(): Promise<DataBundle> {
    const tx = this.db.transaction(ALL_STORES as unknown as (typeof ALL_STORES)[number][], 'readonly')
    const [meta, products, deadlines, cases, events, attachments, files] = await Promise.all([
      tx.objectStore('meta').getAll(),
      tx.objectStore('products').getAll(),
      tx.objectStore('deadlines').getAll(),
      tx.objectStore('cases').getAll(),
      tx.objectStore('events').getAll(),
      tx.objectStore('attachments').getAll(),
      tx.objectStore('files').getAll(),
      tx.done,
    ])
    const workspace = meta.find((r) => r.key === 'workspace')?.value as Workspace | undefined
    if (!workspace) throw new Error('워크스페이스가 없습니다')
    return { workspace, products, deadlines, cases, events, attachments, files }
  }

  async replaceAll(bundle: DataBundle, now: Timestamp, extraMeta: Record<string, unknown> = {}): Promise<void> {
    const tx = this.db.transaction(ALL_STORES as unknown as (typeof ALL_STORES)[number][], 'readwrite')
    const pending: Promise<unknown>[] = []
    try {
      for (const s of RECORD_STORES) pending.push(tx.objectStore(s).clear())
      const put = <K extends RecordStore>(store: K, items: DataBundle[K]) => {
        for (const item of items as { id: string }[]) {
          if (!item || typeof item.id !== 'string' || !item.id) throw new Error(`잘못된 레코드(${store})`)
          pending.push(tx.objectStore(store).put(item as never))
        }
      }
      put('products', bundle.products)
      put('deadlines', bundle.deadlines)
      put('cases', bundle.cases)
      put('events', bundle.events)
      put('attachments', bundle.attachments)
      put('files', bundle.files)
      const meta = tx.objectStore('meta')
      pending.push(meta.put({ key: 'workspace', value: bundle.workspace }))
      pending.push(meta.put({ key: 'activity', value: { lastModifiedAt: now } satisfies ActivityMeta }))
      for (const [key, value] of Object.entries(extraMeta)) pending.push(meta.put({ key, value }))
    } catch (error) {
      await abortQuietly(tx, pending)
      throw error
    }
    await Promise.all([...pending, tx.done])
  }

  close(): void {
    this.db.close()
  }
}
