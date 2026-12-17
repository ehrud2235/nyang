// 백업 파일 형식·검사·복구 계획 (DATA_MODEL §6, ARCHITECTURE §6, DEC-14·15·55~)
// 화면·저장소를 모르는 순수 함수만 둔다. 파일 읽기·해시 계산·저장은 services/backupService.ts가 한다.
import { diffDays, isValidLocalDate, localDateOfTimestamp } from './dates'
import { MAX_FILE_BYTES, attachmentEventTitle } from './files'
import { newId } from './ids'
import { SHA256_HEX } from './sha256'
import {
  ATTACHMENT_KINDS,
  CASE_STATUSES,
  CASE_TYPES,
  CATEGORIES,
  DEADLINE_STATUSES,
  DEADLINE_TYPES,
  EVENT_TYPES,
  FILE_TYPES,
  PRODUCT_STATUSES,
  REPEAT_UNITS,
  SCHEMA_VERSION,
} from './types'
import type { Attachment, Deadline, LocalDate, Product, ServiceCase, Snapshot, TimelineEvent, Timestamp } from './types'

export const BACKUP_FORMAT = 'afterbuy-backup'
export const BACKUP_VERSION = 1
/** 고를 수 있는 백업 파일의 최대 크기 */
export const MAX_BACKUP_BYTES = 1024 * 1024 * 1024
/** 마지막 백업(없으면 관리 공간을 만든 날)에서 이만큼 지나고 바뀐 내용이 있으면 백업을 권한다 */
export const BACKUP_REMIND_DAYS = 14
export const CHECKSUM_SCOPE = 'records+file-manifest'

export const RECORD_KEYS = ['products', 'deadlines', 'cases', 'events', 'attachments'] as const
export type RecordKey = (typeof RECORD_KEYS)[number]
export type BackupStore = RecordKey | 'files'

export interface BackupRecords {
  products: Product[]
  deadlines: Deadline[]
  cases: ServiceCase[]
  events: TimelineEvent[]
  attachments: Attachment[]
}

/** 백업 파일의 files 항목에서 내용(base64)을 뺀 부분 */
export interface FileManifest {
  id: string
  mimeType: string
  size: number
  sha256: string
}

export interface BackupCounts {
  products: number
  deadlines: number
  cases: number
  events: number
  attachments: number
  files: number
  fileBytes: number
}

export interface BackupHeader {
  format: string
  version: number
  schemaVersion: number
  exportedAt: Timestamp
  workspace: { id: string; name: string; createdAt: Timestamp }
  counts: BackupCounts | null
  checksum: { algorithm: 'SHA-256'; scope: string; value: string }
}

export const STORE_LABEL: Record<BackupStore, string> = {
  products: '물건',
  deadlines: '일정',
  cases: '관리 건',
  events: '기록',
  attachments: '첨부',
  files: '파일',
}

// ───────────── 체크섬 ─────────────

/** 키를 정렬한 JSON. 파일을 다시 저장하면서 키 순서·들여쓰기가 바뀌어도 같은 값이 나온다 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`
}

function manifestPart(entry: unknown): unknown {
  if (!isPlainObject(entry)) return entry
  return { id: entry.id, mimeType: entry.mimeType, size: entry.size, sha256: entry.sha256 }
}

/**
 * 체크섬을 계산할 문자열: 기록 전체 + 파일 목록(id·형식·크기·SHA-256).
 * 파일 내용(base64)은 넣지 않는다. 파일 내용은 파일별 SHA-256으로 확인하고, 그 SHA-256은 체크섬에 들어 있다(DEC-55).
 */
export function checksumInput(data: { [K in RecordKey]: unknown[] } & { files: unknown[] }): string {
  return canonicalJson({
    products: data.products,
    deadlines: data.deadlines,
    cases: data.cases,
    events: data.events,
    attachments: data.attachments,
    files: data.files.map(manifestPart),
  })
}

// ───────────── 파일 머리 부분 ─────────────

export type FatalCode =
  | 'EMPTY'
  | 'TOO_LARGE'
  | 'READ_ERROR'
  | 'NOT_JSON'
  | 'TRUNCATED'
  | 'BAD_ENCODING'
  | 'TOO_MUCH_TEXT'
  | 'VALUE_TOO_LONG'
  | 'NOT_BACKUP'
  | 'NEWER_VERSION'
  | 'BAD_HEADER'
  | 'CHECKSUM'

/** 파일 전체를 쓸 수 없는 문제 (복구하지 않는다) */
export interface BackupFatal {
  code: FatalCode
  message: string
}

export interface ParsedBackup {
  header: BackupHeader
  data: { [K in RecordKey]: unknown[] } & { files: unknown[] }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/
export function isTimestamp(v: unknown): v is Timestamp {
  return typeof v === 'string' && TIMESTAMP_RE.test(v) && !Number.isNaN(Date.parse(v))
}

const fatal = (code: FatalCode, message: string) => ({ ok: false as const, fatal: { code, message } })

/** 형식·버전·머리 정보를 확인한다 (DATA_MODEL §6의 3단계) */
export function readBackupHeader(parsed: unknown): { ok: true; value: ParsedBackup } | { ok: false; fatal: BackupFatal } {
  if (!isPlainObject(parsed) || parsed.format !== BACKUP_FORMAT)
    return fatal('NOT_BACKUP', '산 다음(AFTERBUY) 백업 파일이 아닙니다. 설정·데이터의 [백업 파일 만들기]로 만든 파일을 골라 주세요.')
  const { version, schemaVersion } = parsed
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || typeof schemaVersion !== 'number' || !Number.isInteger(schemaVersion) || schemaVersion < 1)
    return fatal('BAD_HEADER', '백업 파일의 버전 정보가 올바르지 않습니다. 파일이 손상되었을 수 있습니다.')
  if (version > BACKUP_VERSION || schemaVersion > SCHEMA_VERSION)
    return fatal('NEWER_VERSION', '더 새로운 버전의 앱에서 만든 백업입니다. 앱을 최신 버전으로 연 뒤 복구해 주세요.')
  const ws = parsed.workspace
  if (!isTimestamp(parsed.exportedAt) || !isPlainObject(ws) || typeof ws.id !== 'string' || !ws.id || typeof ws.name !== 'string' || !isTimestamp(ws.createdAt))
    return fatal('BAD_HEADER', '백업 파일의 머리 정보(만든 시각·관리 공간)가 올바르지 않습니다. 파일이 손상되었을 수 있습니다.')
  const cs = parsed.checksum
  if (!isPlainObject(cs) || cs.algorithm !== 'SHA-256' || typeof cs.value !== 'string' || !SHA256_HEX.test(cs.value))
    return fatal('BAD_HEADER', '백업 파일에 무결성 확인 정보(체크섬)가 없습니다. 파일이 손상되었거나 수정되었습니다.')
  const data = parsed.data
  if (!isPlainObject(data) || ![...RECORD_KEYS, 'files'].every((k) => Array.isArray(data[k])))
    return fatal('BAD_HEADER', '백업 파일의 데이터 부분이 올바르지 않습니다. 파일이 손상되었을 수 있습니다.')
  const c = parsed.counts
  const counts =
    isPlainObject(c) && (['products', 'deadlines', 'cases', 'events', 'attachments', 'files', 'fileBytes'] as const).every((k) => typeof c[k] === 'number')
      ? (c as unknown as BackupCounts)
      : null
  return {
    ok: true,
    value: {
      header: {
        format: BACKUP_FORMAT,
        version,
        schemaVersion,
        exportedAt: parsed.exportedAt,
        workspace: { id: ws.id, name: ws.name.trim().slice(0, 40) || '내 물건', createdAt: ws.createdAt },
        counts,
        checksum: { algorithm: 'SHA-256', scope: typeof cs.scope === 'string' ? cs.scope : '', value: cs.value },
      },
      data: data as ParsedBackup['data'],
    },
  }
}

// ───────────── 기록 검사 ─────────────

export type ProblemCode =
  | 'SCHEMA'
  | 'DUPLICATE'
  | 'SAME_DUPLICATE'
  | 'MISSING_PRODUCT'
  | 'MISSING_FILE'
  | 'FILE_DAMAGED'
  | 'FILE_MISMATCH'
  | 'SHARED_FILE'
  | 'BROKEN_LINK'
  | 'EMPTY_EVENT'
  | 'ORPHAN_FILE'
  | 'COUNTS'

export interface BackupProblem {
  code: ProblemCode
  /** error: 그대로는 복구하지 않는다(문제 항목 제외를 고르면 복구). warning: 복구에 지장 없음 */
  severity: 'error' | 'warning'
  /** 문제 항목 제외 복구 때의 처리: 빼기 / 연결만 풀기 / 건너뛰기(중복·연결 없는 파일) */
  action: 'excluded' | 'unlinked' | 'skipped'
  store: BackupStore
  id: string
  message: string
}

type Check = (v: unknown) => string | null
const SHORT = 1000
const LONG = 20000

const idCheck: Check = (v) => (typeof v === 'string' && v.length >= 1 && v.length <= 100 ? null : 'ID가 올바르지 않습니다')
const text =
  (max: number, min = 0): Check =>
  (v) =>
    typeof v !== 'string' ? '글자가 아닙니다' : v.trim().length < min ? '비어 있습니다' : v.length > max ? `${max}자를 넘습니다` : null
const oneOf =
  (values: readonly string[]): Check =>
  (v) =>
    typeof v === 'string' && values.includes(v) ? null : '허용되지 않는 값입니다'
const nullable =
  (check: Check): Check =>
  (v) =>
    v === null ? null : check(v)
const localDate: Check = (v) => (isValidLocalDate(v) ? null : '날짜 형식이 올바르지 않습니다')
const timestamp: Check = (v) => (isTimestamp(v) ? null : '시각 형식이 올바르지 않습니다')
const money: Check = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9_999_999_999 ? null : '금액이 올바르지 않습니다')
const integer =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? null : '숫자가 허용 범위를 벗어났습니다'
const sha: Check = (v) => (typeof v === 'string' && SHA256_HEX.test(v) ? null : 'SHA-256 값이 올바르지 않습니다')
const repeat: Check = (v) =>
  isPlainObject(v) && !integer(1, 999)(v.every) && !oneOf(REPEAT_UNITS)(v.unit) ? null : '반복 주기가 올바르지 않습니다'
const idList: Check = (v) => (Array.isArray(v) && v.length <= 1000 && v.every((x) => !idCheck(x)) ? null : '연결 목록이 올바르지 않습니다')
const dataCheck: Check = (v) => (v === null || isPlainObject(v) ? null : '추가 정보 형식이 올바르지 않습니다')

const SCHEMAS: Record<BackupStore, Record<string, Check>> = {
  products: {
    id: idCheck,
    name: text(SHORT, 1),
    brand: text(SHORT),
    modelName: text(SHORT),
    serialNumber: text(SHORT),
    category: oneOf(CATEGORIES),
    purchaseDate: nullable(localDate),
    purchasePrice: nullable(money),
    purchasePlace: text(SHORT),
    description: text(LONG),
    status: oneOf(PRODUCT_STATUSES),
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  deadlines: {
    id: idCheck,
    productId: idCheck,
    caseId: nullable(idCheck),
    type: oneOf(DEADLINE_TYPES),
    title: text(SHORT, 1),
    dueDate: localDate,
    status: oneOf(DEADLINE_STATUSES),
    completedDate: nullable(localDate),
    note: text(LONG),
    startDate: nullable(localDate),
    provider: text(SHORT),
    repeat: nullable(repeat),
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  cases: {
    id: idCheck,
    productId: idCheck,
    type: oneOf(CASE_TYPES),
    title: text(SHORT, 1),
    description: text(LONG),
    status: oneOf(CASE_STATUSES),
    openedDate: localDate,
    closedDate: nullable(localDate),
    counterparty: text(SHORT),
    referenceNumber: text(SHORT),
    cost: nullable(money),
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  events: {
    id: idCheck,
    productId: idCheck,
    caseId: nullable(idCheck),
    deadlineId: nullable(idCheck),
    type: oneOf(EVENT_TYPES),
    date: localDate,
    title: text(SHORT),
    description: text(LONG),
    attachmentIds: idList,
    data: dataCheck,
    origin: oneOf(['SYSTEM', 'USER']),
    createdAt: timestamp,
  },
  attachments: {
    id: idCheck,
    productId: idCheck,
    caseId: nullable(idCheck),
    kind: oneOf(ATTACHMENT_KINDS),
    fileName: text(SHORT, 1),
    fileType: oneOf(FILE_TYPES),
    mimeType: text(200, 1),
    fileSize: integer(1, MAX_FILE_BYTES),
    fileRef: idCheck,
    sha256: sha,
    note: text(LONG),
    createdAt: timestamp,
  },
  files: {
    id: idCheck,
    mimeType: text(200),
    size: integer(0, MAX_FILE_BYTES),
    sha256: sha,
    base64: (v) => (typeof v === 'string' ? null : '파일 내용이 없습니다'),
  },
}

const FIELD_LABEL: Record<string, string> = {
  id: 'ID',
  productId: '물건 연결',
  caseId: '관리 건 연결',
  deadlineId: '일정 연결',
  name: '이름',
  title: '제목',
  brand: '제조사',
  modelName: '모델명',
  serialNumber: '시리얼 번호',
  purchasePlace: '구매처',
  description: '메모·설명',
  note: '메모',
  provider: '보증 제공',
  counterparty: '상대방',
  referenceNumber: '접수번호',
  fileType: '파일 형식',
  mimeType: '파일 형식(MIME)',
  fileRef: '파일 연결',
  origin: '기록 출처',
  data: '추가 정보',
  category: '카테고리',
  status: '상태',
  type: '종류',
  kind: '자료 종류',
  purchaseDate: '구매일',
  purchasePrice: '구매가격',
  dueDate: '날짜',
  completedDate: '처리한 날짜',
  startDate: '시작일',
  openedDate: '시작일',
  closedDate: '종료일',
  date: '날짜',
  cost: '비용',
  repeat: '반복',
  fileName: '파일 이름',
  fileSize: '파일 크기',
  size: '파일 크기',
  sha256: 'SHA-256',
  createdAt: '만든 시각',
  updatedAt: '고친 시각',
  attachmentIds: '첨부 연결',
  base64: '파일 내용',
}

/** 문제 안내에 쓰는 이름: "물건 '무선 이어폰'" */
function describe(store: BackupStore, record: unknown): string {
  const r = isPlainObject(record) ? record : {}
  const name = store === 'products' ? r.name : store === 'attachments' ? r.fileName : store === 'files' ? null : r.title
  if (typeof name === 'string' && name.trim()) {
    const short = Array.from(name.trim()).slice(0, 30).join('')
    return `${STORE_LABEL[store]} ‘${short}${short.length < name.trim().length ? '…' : ''}’`
  }
  const id = typeof r.id === 'string' ? r.id.slice(0, 8) : '?'
  return `${STORE_LABEL[store]}(ID ${id})`
}

function problem(code: ProblemCode, store: BackupStore, record: unknown, detail: string, severity: BackupProblem['severity'] = 'error', action: BackupProblem['action'] = 'excluded'): BackupProblem {
  const id = isPlainObject(record) && typeof record.id === 'string' ? record.id : ''
  return { code, severity, action, store, id, message: `${describe(store, record)}: ${detail}` }
}

/** 없어도 되는 필드가 빠져 있을 때 채울 값 (예전 버전 백업 대비): null → 빈 글자 → 빈 목록 순 */
function fallbackFor(check: Check): { value: unknown } | null {
  for (const value of [null, '', []]) if (check(value) === null) return { value }
  return null
}

/** 형식이 맞으면 정해진 필드만 남긴 레코드, 아니면 첫 오류 */
export function checkRecord(store: BackupStore, record: unknown): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  if (!isPlainObject(record)) return { ok: false, error: '항목 형식이 올바르지 않습니다' }
  const value: Record<string, unknown> = {}
  for (const [field, check] of Object.entries(SCHEMAS[store])) {
    let v = record[field]
    if (v === undefined) {
      const fallback = fallbackFor(check)
      if (!fallback) return { ok: false, error: `${FIELD_LABEL[field] ?? field} 값이 없습니다` }
      v = fallback.value
    }
    const err = check(v)
    if (err) return { ok: false, error: `${FIELD_LABEL[field] ?? field} ${err}` }
    value[field] = v
  }
  return { ok: true, value }
}

export interface RawFileEntry extends FileManifest {
  /** base64 문자열, 또는 따로 떼어 둔 값의 표시 문자열 */
  base64: string
}

export interface CheckedRecords {
  records: BackupRecords
  files: RawFileEntry[]
  problems: BackupProblem[]
}

/** 레코드 형식(5단계)과 ID 중복(6단계) */
export function checkRecords(data: ParsedBackup['data']): CheckedRecords {
  const problems: BackupProblem[] = []
  const take = <T>(store: BackupStore): T[] => {
    const valid: { raw: unknown; value: Record<string, unknown> }[] = []
    for (const raw of data[store]) {
      const r = checkRecord(store, raw)
      if (r.ok) valid.push({ raw, value: r.value })
      else problems.push(problem('SCHEMA', store, raw, r.error))
    }
    // 같은 ID: 내용까지 같으면 하나만 남기고, 다르면 어느 쪽이 맞는지 알 수 없어 모두 뺀다
    const byId = new Map<string, Record<string, unknown>[]>()
    for (const { value } of valid) {
      const id = value.id as string
      byId.set(id, [...(byId.get(id) ?? []), value])
    }
    const out: T[] = []
    for (const [, group] of byId) {
      const first = group[0]!
      if (group.length === 1) out.push(first as T)
      else if (group.every((g) => canonicalJson(g) === canonicalJson(first))) {
        out.push(first as T)
        problems.push(problem('SAME_DUPLICATE', store, first, `똑같은 항목이 ${group.length}번 들어 있어 하나만 복구합니다`, 'warning', 'skipped'))
      } else problems.push(problem('DUPLICATE', store, first, `같은 ID로 내용이 다른 항목이 ${group.length}개 있어 어느 것이 맞는지 알 수 없습니다`))
    }
    return out
  }
  const records: BackupRecords = {
    products: take<Product>('products'),
    deadlines: take<Deadline>('deadlines'),
    cases: take<ServiceCase>('cases'),
    events: take<TimelineEvent>('events'),
    attachments: take<Attachment>('attachments'),
  }
  const files = take<RawFileEntry>('files')
  return { records, files, problems }
}

// ───────────── 참조 확인과 정리 ─────────────

export interface ResolvedRecords {
  records: BackupRecords
  /** 복구할 파일 ID (남은 첨부가 가리키는 것만) */
  fileIds: string[]
  problems: BackupProblem[]
}

/**
 * 참조 무결성(7단계). 문제 항목을 뺐을 때 남는 데이터도 함께 만든다:
 * 물건이 없는 항목·파일이 없거나 손상된 첨부는 빼고, 없는 관리 건·일정·첨부로의 연결은 푼다(DEC-57).
 * 문제가 하나도 없으면 records는 입력과 같다.
 * files: 내용 확인(8단계)을 통과한 파일, damaged: 내용이 손상된 파일 ID
 */
export function resolveReferences(input: BackupRecords, files: ReadonlyMap<string, FileManifest>, damaged: ReadonlySet<string> = new Set()): ResolvedRecords {
  const problems: BackupProblem[] = []
  const productIds = new Set(input.products.map((p) => p.id))
  const hasProduct = (store: RecordKey, r: { productId: string }) => {
    if (productIds.has(r.productId)) return true
    problems.push(problem('MISSING_PRODUCT', store, r, '연결된 물건이 백업에 없습니다'))
    return false
  }
  /** 같은 물건의 레코드를 가리키면 연결 유지 */
  const linked = (owners: Map<string, string>, id: string | null, productId: string) => id === null || owners.get(id) === productId

  const cases = input.cases.filter((c) => hasProduct('cases', c))
  const caseOwner = new Map(cases.map((c) => [c.id, c.productId]))

  const deadlines = input.deadlines
    .filter((d) => hasProduct('deadlines', d))
    .map((d) => {
      if (linked(caseOwner, d.caseId, d.productId)) return d
      problems.push(problem('BROKEN_LINK', 'deadlines', d, '연결된 관리 건이 없습니다(연결을 풀고 복구)', 'error', 'unlinked'))
      return { ...d, caseId: null }
    })
  const deadlineOwner = new Map(deadlines.map((d) => [d.id, d.productId]))

  const usedRefs = new Set<string>()
  const attachments: Attachment[] = []
  for (const a of input.attachments) {
    if (!hasProduct('attachments', a)) continue
    const f = files.get(a.fileRef)
    if (!f) {
      problems.push(
        damaged.has(a.fileRef)
          ? problem('FILE_DAMAGED', 'attachments', a, '파일 내용이 손상되었습니다(SHA-256 불일치)')
          : problem('MISSING_FILE', 'attachments', a, '파일 내용이 백업에 없습니다'),
      )
      continue
    }
    if (f.sha256 !== a.sha256 || f.size !== a.fileSize) {
      problems.push(problem('FILE_MISMATCH', 'attachments', a, '첨부 정보(크기·SHA-256)와 파일 내용이 다릅니다'))
      continue
    }
    if (usedRefs.has(a.fileRef)) {
      problems.push(problem('SHARED_FILE', 'attachments', a, '다른 첨부와 같은 파일을 가리킵니다'))
      continue
    }
    usedRefs.add(a.fileRef)
    if (linked(caseOwner, a.caseId, a.productId)) attachments.push(a)
    else {
      problems.push(problem('BROKEN_LINK', 'attachments', a, '연결된 관리 건이 없습니다(연결을 풀고 복구)', 'error', 'unlinked'))
      attachments.push({ ...a, caseId: null })
    }
  }
  const attachmentOwner = new Map(attachments.map((a) => [a.id, a.productId]))
  const fileNames = new Map(input.attachments.map((a) => [a.id, a.fileName]))

  const events: TimelineEvent[] = []
  for (const e of input.events) {
    if (!hasProduct('events', e)) continue
    let next = e
    const broken: string[] = []
    if (!linked(caseOwner, e.caseId, e.productId)) {
      next = { ...next, caseId: null }
      broken.push('관리 건')
    }
    if (!linked(deadlineOwner, e.deadlineId, e.productId)) {
      next = { ...next, deadlineId: null }
      broken.push('일정')
    }
    const kept = e.attachmentIds.filter((id) => attachmentOwner.get(id) === e.productId)
    if (kept.length !== e.attachmentIds.length) {
      if (e.type === 'ATTACHMENT_ADDED' && kept.length === 0) {
        problems.push(problem('EMPTY_EVENT', 'events', e, '이 기록의 첨부가 모두 복구되지 않습니다'))
        continue
      }
      next = { ...next, attachmentIds: kept }
      if (e.type === 'ATTACHMENT_ADDED')
        next = { ...next, title: attachmentEventTitle(kept.map((id) => fileNames.get(id) ?? '')), data: { ...(e.data ?? {}), count: kept.length } }
      broken.push('첨부')
    }
    if (broken.length) problems.push(problem('BROKEN_LINK', 'events', e, `연결된 ${broken.join('·')} 일부가 없습니다(연결을 풀고 복구)`, 'error', 'unlinked'))
    events.push(next)
  }

  for (const [id, f] of files) {
    if (!usedRefs.has(id)) problems.push(problem('ORPHAN_FILE', 'files', f, '이 파일을 쓰는 첨부가 없어 복구하지 않습니다', 'warning', 'skipped'))
  }
  for (const id of damaged) {
    if (!input.attachments.some((a) => a.fileRef === id)) problems.push(problem('ORPHAN_FILE', 'files', { id }, '손상된 파일이지만 쓰는 첨부가 없어 영향이 없습니다', 'warning', 'skipped'))
  }

  return { records: { products: input.products, deadlines, cases, events, attachments }, fileIds: [...usedRefs], problems }
}

export function countsOf(records: BackupRecords, fileSizes: number[]): BackupCounts {
  return {
    products: records.products.length,
    deadlines: records.deadlines.length,
    cases: records.cases.length,
    events: records.events.length,
    attachments: records.attachments.length,
    files: fileSizes.length,
    fileBytes: fileSizes.reduce((s, n) => s + n, 0),
  }
}

/** 머리 정보의 개수와 실제 개수가 다르면 경고 (체크섬은 데이터만 덮는다) */
export function countProblems(header: BackupCounts | null, actual: { [K in BackupStore]: number }): BackupProblem[] {
  if (!header) return []
  const diff = (['products', 'deadlines', 'cases', 'events', 'attachments', 'files'] as const).filter((k) => header[k] !== actual[k])
  if (diff.length === 0) return []
  return [
    {
      code: 'COUNTS',
      severity: 'warning',
      action: 'skipped',
      store: 'products',
      id: '',
      message: `파일 머리에 적힌 개수와 실제 개수가 다릅니다(${diff.map((k) => `${STORE_LABEL[k]} ${header[k]} → ${actual[k]}`).join(', ')}). 실제 들어 있는 것을 기준으로 합니다`,
    },
  ]
}

export interface ExclusionSummary {
  excluded: number
  unlinked: number
  byStore: Partial<Record<BackupStore, number>>
}

/** 문제 항목 제외 복구 때 빠지는 수 */
export function summarizeExclusions(problems: BackupProblem[]): ExclusionSummary {
  const out: ExclusionSummary = { excluded: 0, unlinked: 0, byStore: {} }
  for (const p of problems) {
    if (p.severity !== 'error') continue
    if (p.action === 'unlinked') out.unlinked += 1
    else if (p.action === 'excluded') {
      out.excluded += 1
      out.byStore[p.store] = (out.byStore[p.store] ?? 0) + 1
    }
  }
  return out
}

// ───────────── 합치기 ─────────────

export interface MergeCount {
  added: number
  updated: number
  same: number
  keptLocal: number
}

export interface MergePlan {
  put: BackupRecords
  /** 저장할 파일: id(저장할 ID) ← from(백업 안의 ID) */
  files: { id: string; from: string }[]
  stats: Record<RecordKey, MergeCount>
  /** 이름·구매일이 같은데 ID가 다른 물건 (따로 추가된다) */
  similarProducts: string[]
}

/**
 * 합치기 (DEC-15): 없는 ID는 추가, 같은 ID·같은 내용은 건너뛰기, 내용이 다르면 updatedAt이 더 최근인 쪽.
 * 기록·첨부는 고친 시각이 없어 지금 것을 남긴다. 지운 기록도 백업에 있으면 다시 들어온다.
 */
export function planMerge(current: Pick<Snapshot, 'products' | 'deadlines' | 'cases' | 'events' | 'attachments'>, incoming: BackupRecords): MergePlan {
  const put: BackupRecords = { products: [], deadlines: [], cases: [], events: [], attachments: [] }
  const stats = Object.fromEntries(RECORD_KEYS.map((k) => [k, { added: 0, updated: 0, same: 0, keptLocal: 0 }])) as Record<RecordKey, MergeCount>
  const localRefs = new Set(current.attachments.map((a) => a.fileRef))
  const files: MergePlan['files'] = []

  const mergeStore = <T extends { id: string }>(key: RecordKey, local: T[], items: T[], newer?: (a: T, b: T) => boolean) => {
    const byId = new Map(local.map((r) => [r.id, r]))
    const target = put[key] as unknown as T[]
    for (const r of items) {
      const l = byId.get(r.id)
      if (!l) {
        target.push(r)
        stats[key].added += 1
      } else if (canonicalJson(l) === canonicalJson(r)) stats[key].same += 1
      else if (newer && newer(r, l)) {
        target.push(r)
        stats[key].updated += 1
      } else stats[key].keptLocal += 1
    }
  }
  const byUpdatedAt = (a: { updatedAt: string }, b: { updatedAt: string }) => a.updatedAt > b.updatedAt
  mergeStore('products', current.products, incoming.products, byUpdatedAt)
  mergeStore('deadlines', current.deadlines, incoming.deadlines, byUpdatedAt)
  mergeStore('cases', current.cases, incoming.cases, byUpdatedAt)
  mergeStore('events', current.events, incoming.events)
  mergeStore('attachments', current.attachments, incoming.attachments)

  // 새로 들어오는 첨부의 파일. 지금 쓰는 파일 ID와 겹치면(사실상 없음) 새 ID로 저장해 기존 파일을 덮지 않는다
  put.attachments = put.attachments.map((a) => {
    if (!localRefs.has(a.fileRef)) {
      files.push({ id: a.fileRef, from: a.fileRef })
      return a
    }
    const id = newId()
    files.push({ id, from: a.fileRef })
    return { ...a, fileRef: id }
  })

  const localKeys = new Set(current.products.map((p) => `${p.name.trim()}|${p.purchaseDate ?? ''}`))
  const localIds = new Set(current.products.map((p) => p.id))
  const similarProducts = put.products.filter((p) => !localIds.has(p.id) && localKeys.has(`${p.name.trim()}|${p.purchaseDate ?? ''}`)).map((p) => p.name)
  return { put, files, stats, similarProducts }
}

// ───────────── 백업 권장 ─────────────

export interface BackupStatus {
  lastBackupAt: Timestamp | null
  lastRestoreAt: Timestamp | null
  /** 마지막 백업 뒤에 바뀐 내용이 있다 */
  changedSinceBackup: boolean
  /** 마지막 백업(없으면 관리 공간을 만든 날)에서 지난 일수 */
  daysSince: number
  /** 대시보드에 백업 권장을 보인다 */
  due: boolean
}

export function backupStatus(snapshot: Pick<Snapshot, 'products' | 'activity' | 'backup' | 'workspace'>, today: LocalDate): BackupStatus {
  const { lastBackupAt, lastRestoreAt } = snapshot.backup
  const modified = snapshot.activity.lastModifiedAt
  const changedSinceBackup = snapshot.products.length > 0 && modified !== null && (lastBackupAt === null || modified > lastBackupAt)
  const reference = lastBackupAt ?? snapshot.workspace.createdAt
  const daysSince = Math.max(0, diffDays(localDateOfTimestamp(reference), today))
  return { lastBackupAt, lastRestoreAt, changedSinceBackup, daysSince, due: changedSinceBackup && daysSince >= BACKUP_REMIND_DAYS }
}

/** 백업 파일의 예상 크기: 기록 JSON(들여쓰기 포함) + 파일 내용 base64(원래 크기의 약 4/3) + 파일 정보 */
export function estimateBackupBytes(records: BackupRecords): number {
  const json = new TextEncoder().encode(JSON.stringify(records, null, 2)).length
  const files = records.attachments.reduce((sum, a) => sum + 4 * Math.ceil(a.fileSize / 3) + 220, 0)
  return json + files + 600
}

/** afterbuy-backup-20261216-1005.json (지역 시각) */
export function backupFileName(at: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `afterbuy-backup-${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}.json`
}
