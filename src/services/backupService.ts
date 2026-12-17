// 백업·복구 (설계서 R-12, DATA_MODEL §6, ARCHITECTURE §6, DEC-14·15·55~)
// 만들기: 기록 + 파일(base64) + 체크섬을 JSON 한 파일로. 큰 문자열 하나로 합치지 않고 Blob 조각으로 만든다.
// 검사: 크기 → JSON → 형식·버전 → 체크섬 → 레코드 형식 → ID 중복 → 파일 내용(SHA-256) → 참조. 쓰기 전에 모두 끝낸다.
// 복구: 전체 교체(replaceAll) 또는 합치기(commit) — 어느 쪽이든 트랜잭션 하나. 실패하면 기존 데이터는 그대로다.
import type { ChangeSet, DataBundle, Repository } from '../data/repository'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  CHECKSUM_SCOPE,
  MAX_BACKUP_BYTES,
  checkRecords,
  checksumInput,
  countProblems,
  countsOf,
  planMerge,
  readBackupHeader,
  resolveReferences,
  summarizeExclusions,
  type BackupCounts,
  type BackupFatal,
  type BackupHeader,
  type BackupProblem,
  type BackupRecords,
  type ExclusionSummary,
  type FatalCode,
  type FileManifest,
  type MergeCount,
  type RecordKey,
} from '../domain/backup'
import { SCAN_DEFAULTS, ScanError, bigValueOf, readChunks, restoreStrings, scanJson, type JsonPath, type ScanOptions } from '../domain/jsonScan'
import { formatBytes } from '../domain/labels'
import { newId } from '../domain/ids'
import { sha256Hex } from '../domain/sha256'
import { SCHEMA_VERSION, type BackupMeta, type Snapshot, type Timestamp, type WorkspaceKind } from '../domain/types'

// ───────────── 만들기 ─────────────

/** base64 조각 크기: 3의 배수여야 조각을 이어 붙여도 하나의 base64가 된다 */
const B64_CHUNK = 3 * 8192

function base64Chunks(bytes: Uint8Array): string[] {
  const out: string[] = []
  for (let i = 0; i < bytes.length; i += B64_CHUNK) {
    const sub = bytes.subarray(i, i + B64_CHUNK)
    let binary = ''
    for (let j = 0; j < sub.length; j += 4096) binary += String.fromCharCode.apply(null, sub.subarray(j, j + 4096) as unknown as number[])
    out.push(btoa(binary))
  }
  return out
}

export interface CreatedBackup {
  blob: Blob
  counts: BackupCounts
  /** 저장된 파일 내용이 첨부 정보의 SHA-256과 다른 첨부 수 (백업에는 있는 그대로 넣고 알린다) */
  damagedFiles: number
}

export async function createBackup(repo: Repository, now: Timestamp, onProgress?: (done: number, total: number) => void): Promise<CreatedBackup> {
  const bundle = await repo.exportAll()
  const records: BackupRecords = {
    products: bundle.products,
    deadlines: bundle.deadlines,
    cases: bundle.cases,
    events: bundle.events,
    attachments: bundle.attachments,
  }
  const expected = new Map(bundle.attachments.map((a) => [a.fileRef, a]))
  const manifests: FileManifest[] = []
  const contents: Blob[] = []
  let damagedFiles = 0
  onProgress?.(0, bundle.files.length)
  for (const [i, f] of bundle.files.entries()) {
    const bytes = new Uint8Array(await f.blob.arrayBuffer())
    const sha256 = await sha256Hex(bytes)
    const owner = expected.get(f.id)
    if (owner && owner.sha256 !== sha256) damagedFiles += 1
    manifests.push({ id: f.id, mimeType: owner?.mimeType ?? f.blob.type, size: bytes.length, sha256 })
    // 파일마다 바로 Blob으로 만들어 base64 문자열이 메모리에 쌓이지 않게 한다
    contents.push(new Blob(base64Chunks(bytes)))
    onProgress?.(i + 1, bundle.files.length)
  }

  const token = `@@afterbuy-file-${newId().replace(/-/g, '')}-`
  const data = { ...records, files: manifests.map((m, i) => ({ ...m, base64: `${token}${i}@@` })) }
  const counts = countsOf(records, manifests.map((m) => m.size))
  const doc = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now,
    workspace: { id: bundle.workspace.id, name: bundle.workspace.name, createdAt: bundle.workspace.createdAt },
    counts,
    checksum: { algorithm: 'SHA-256', scope: CHECKSUM_SCOPE, value: await sha256Hex(checksumInput(data)) },
    data,
  }
  // 파일 자리 표시를 실제 base64(Blob)로 바꿔 끼운다
  const pieces = JSON.stringify(doc, null, 2).split(new RegExp(`${token}(\\d+)@@`))
  const parts: BlobPart[] = pieces.map((piece, k) => (k % 2 === 0 ? piece : contents[Number(piece)]!))
  return { blob: new Blob(parts, { type: 'application/json' }), counts, damagedFiles }
}

/** 백업 파일을 내려받게 한 뒤 기록한다. 데이터가 바뀐 것은 아니므로 '마지막 변경'은 그대로 둔다 */
export async function markBackedUp(repo: Repository, backup: BackupMeta, at: Timestamp): Promise<void> {
  await repo.commit({ meta: { backup: { ...backup, lastBackupAt: at } satisfies BackupMeta } }, at, { touchActivity: false })
}

// ───────────── 검사 ─────────────

export interface InspectProgress {
  phase: 'read' | 'files'
  done: number
  total: number
}

export interface BackupInspection {
  fileName: string
  fileSize: number
  header: BackupHeader
  /** 파일에 들어 있는 개수 */
  counts: BackupCounts
  problems: BackupProblem[]
  /** 그대로는 복구할 수 없는 문제가 있다 (문제 항목 제외를 골라야 복구) */
  hasErrors: boolean
  exclusions: ExclusionSummary
  /** 복구할 데이터: 문제가 없으면 파일 전체, 있으면 문제 항목을 뺀 것 */
  restorable: BackupRecords
  restorableCounts: BackupCounts
  /** 복구할 파일 내용 (확인을 마친 것) */
  files: Map<string, Blob>
  /** 내용(크기·SHA-256)이 맞는 파일 수 / 손상된 파일 수 */
  verifiedFiles: number
  damagedFiles: number
  /** 기록 부분의 크기 (저장 공간 확인용) */
  recordBytes: number
}

export type InspectResult = { ok: true; inspection: BackupInspection } | { ok: false; fatal: BackupFatal }

const fail = (code: FatalCode, message: string): InspectResult => ({ ok: false, fatal: { code, message } })

/** 백업 파일에서 첨부 파일 내용(base64)이 들어 있는 자리: data.files[i].base64 */
const isFileContentPath = (path: JsonPath) => path.length === 4 && path[0] === 'data' && path[1] === 'files' && path[3] === 'base64'

/** base64 → 바이트. 떼어 둔 값(Blob)은 JSON 이스케이프가 남아 있을 수 있다 */
async function decodeBase64(value: string | Blob, size: number): Promise<Uint8Array | null> {
  try {
    if (value instanceof Blob) {
      // 크기가 맞지 않는 값은 읽지 않는다. 다른 프로그램이 \/ 나 \uXXXX로 바꿔 저장했을 수 있어 최대 6배까지 둔다
      const expected = 4 * Math.ceil(size / 3)
      if (value.size < expected || value.size > expected * 6 + 16) return null
    }
    let text = typeof value === 'string' ? value : await value.text()
    if (typeof value !== 'string' && text.includes('\\')) text = JSON.parse(`"${text}"`) as string
    const binary = atob(text)
    if (binary.length !== size) return null
    const out = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

export interface InspectOptions {
  onProgress?: (p: InspectProgress) => void
  maxBytes?: number
  scan?: ScanOptions
  /** 사용자가 확인을 취소하면 AbortError로 멈춘다 */
  signal?: AbortSignal
}

export const isAbortError = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

function checkAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('백업 파일 확인을 취소했습니다.', 'AbortError')
}

export async function inspectBackup(file: Blob & { name?: string }, options: InspectOptions = {}): Promise<InspectResult> {
  const max = options.maxBytes ?? MAX_BACKUP_BYTES
  checkAborted(options.signal)
  // 1) 크기
  if (file.size === 0) return fail('EMPTY', '빈 파일입니다. 백업 파일이 제대로 내려받아졌는지 확인해 주세요.')
  if (file.size > max) return fail('TOO_LARGE', `파일이 너무 큽니다(${formatBytes(file.size)}). 백업 파일은 ${formatBytes(max)}까지 고를 수 있습니다.`)

  // 2) JSON (큰 파일 내용은 떼어 두고 읽는다)
  let scan
  try {
    scan = await scanJson(
      readChunks(file, (done, total) => {
        checkAborted(options.signal)
        options.onProgress?.({ phase: 'read', done, total })
      }),
      options.scan,
    )
  } catch (e) {
    if (isAbortError(e)) throw e
    if (e instanceof ScanError) return fail(e.code, e.message)
    return fail('READ_ERROR', '파일을 읽지 못했습니다. 파일이 옮겨졌거나 다른 프로그램에서 쓰고 있는지 확인해 주세요.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(scan.text)
  } catch {
    return fail('TRUNCATED', 'JSON 형식이 올바르지 않습니다. 파일이 잘렸거나 손상되었습니다.')
  }
  // 떼어 둔 값 가운데 파일 내용(data.files[].base64)이 아닌 것은 되돌린다
  let restoredBytes = 0
  try {
    const budget = (options.scan?.maxTextBytes ?? SCAN_DEFAULTS.maxTextBytes) - scan.text.length
    const r = await restoreStrings(parsed, scan, isFileContentPath, budget)
    parsed = r.value
    restoredBytes = r.restoredBytes
  } catch (e) {
    if (e instanceof ScanError) return fail(e.code, e.message)
    return fail('TRUNCATED', 'JSON 형식이 올바르지 않습니다. 파일이 잘렸거나 손상되었습니다.')
  }

  // 3) 형식·버전
  const head = readBackupHeader(parsed)
  if (!head.ok) return head
  const { header, data } = head.value

  // 4) 체크섬
  if ((await sha256Hex(checksumInput(data))) !== header.checksum.value)
    return fail('CHECKSUM', '백업 파일의 내용이 만들 때와 다릅니다(체크섬 불일치). 파일이 손상되었거나 수정되었습니다.')

  // 5·6) 레코드 형식, ID 중복
  const checked = checkRecords(data)

  // 8) 파일 내용: 크기와 SHA-256 (참조 확인에서 첨부별로 알리기 위해 먼저 한다)
  const valid = new Map<string, FileManifest>()
  const blobs = new Map<string, Blob>()
  const damaged = new Set<string>()
  const mimeOf = new Map(checked.records.attachments.map((a) => [a.fileRef, a.mimeType]))
  for (const [i, f] of checked.files.entries()) {
    checkAborted(options.signal)
    options.onProgress?.({ phase: 'files', done: i, total: checked.files.length })
    const bytes = await decodeBase64(bigValueOf(scan, f.base64) ?? f.base64, f.size)
    if (!bytes || (await sha256Hex(bytes)) !== f.sha256) {
      damaged.add(f.id)
      continue
    }
    valid.set(f.id, { id: f.id, mimeType: f.mimeType, size: f.size, sha256: f.sha256 })
    blobs.set(f.id, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeOf.get(f.id) ?? f.mimeType }))
  }
  options.onProgress?.({ phase: 'files', done: checked.files.length, total: checked.files.length })

  // 7) 참조 (문제 항목을 뺀 데이터도 함께 만든다)
  const resolved = resolveReferences(checked.records, valid, damaged)
  const inFile = {
    products: data.products.length,
    deadlines: data.deadlines.length,
    cases: data.cases.length,
    events: data.events.length,
    attachments: data.attachments.length,
    files: data.files.length,
  }
  const problems = [...checked.problems, ...resolved.problems, ...countProblems(header.counts, inFile)]
  const files = new Map(resolved.fileIds.map((id) => [id, blobs.get(id)!]))
  return {
    ok: true,
    inspection: {
      fileName: file.name ?? '',
      fileSize: file.size,
      header,
      counts: { ...inFile, fileBytes: checked.files.reduce((s, f) => s + f.size, 0) },
      problems,
      hasErrors: problems.some((p) => p.severity === 'error'),
      exclusions: summarizeExclusions(problems),
      restorable: resolved.records,
      restorableCounts: countsOf(
        resolved.records,
        resolved.fileIds.map((id) => valid.get(id)!.size),
      ),
      files,
      verifiedFiles: valid.size,
      damagedFiles: damaged.size,
      recordBytes: scan.text.length + restoredBytes,
    },
  }
}

// ───────────── 복구 ─────────────

export type RestoreMode = 'REPLACE' | 'MERGE'

export interface RestoreOptions {
  mode: RestoreMode
  /** 문제 항목을 빼고 복구하기로 사용자가 골랐다 */
  allowExclusions: boolean
  now: Timestamp
  /** 복구할 저장소의 종류 (실제 / 체험) */
  kind: WorkspaceKind
}

export interface RestoreSummary {
  mode: RestoreMode
  /** 전체 교체: 복구한 개수 */
  counts: BackupCounts
  /** 합치기: 종류별 추가·갱신·같음·지금 것 유지 */
  merge: Record<RecordKey, MergeCount> | null
  similarProducts: string[]
  excluded: ExclusionSummary
}

export class RestoreBlockedError extends Error {
  constructor() {
    super('문제 항목이 있어 복구하지 않았습니다. 문제 항목을 빼고 복구하려면 그 선택지를 고른 뒤 다시 시도해 주세요.')
    this.name = 'RestoreBlockedError'
  }
}

/**
 * current가 없으면(시작 화면) 전체 교체만 한다.
 * 전체 교체 뒤에는 지금 데이터가 백업 파일과 같으므로 '마지막 백업'도 복구 시각으로 둔다(DEC-58).
 */
export async function restoreBackup(repo: Repository, current: Snapshot | null, inspection: BackupInspection, options: RestoreOptions): Promise<RestoreSummary> {
  if (inspection.hasErrors && !options.allowExclusions) throw new RestoreBlockedError()
  const { restorable, files, header } = inspection
  const excluded = inspection.hasErrors ? inspection.exclusions : { excluded: 0, unlinked: 0, byStore: {} }

  if (options.mode === 'REPLACE' || !current) {
    const bundle: DataBundle = {
      workspace: { id: header.workspace.id, name: header.workspace.name, kind: options.kind, schemaVersion: SCHEMA_VERSION, createdAt: header.workspace.createdAt },
      ...restorable,
      files: [...files].map(([id, blob]) => ({ id, blob })),
    }
    await repo.replaceAll(bundle, options.now, { backup: { lastBackupAt: options.now, lastRestoreAt: options.now } satisfies BackupMeta })
    return { mode: 'REPLACE', counts: inspection.restorableCounts, merge: null, similarProducts: [], excluded }
  }

  const plan = planMerge(current, restorable)
  const put: NonNullable<ChangeSet['put']> = {}
  for (const key of ['products', 'deadlines', 'cases', 'events', 'attachments'] as const) {
    if (plan.put[key].length) (put as Record<string, unknown[]>)[key] = plan.put[key]
  }
  if (plan.files.length) put.files = plan.files.map((f) => ({ id: f.id, blob: files.get(f.from)! }))
  const changed = Object.keys(put).length > 0
  await repo.commit({ put, meta: { backup: { ...current.backup, lastRestoreAt: options.now } satisfies BackupMeta } }, options.now, { touchActivity: changed })
  return {
    mode: 'MERGE',
    counts: countsOf(plan.put, plan.files.map((f) => files.get(f.from)!.size)),
    merge: plan.stats,
    similarProducts: plan.similarProducts,
    excluded,
  }
}
