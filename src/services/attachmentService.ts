// Attachment Management (설계서 5-4): 증빙 파일 검사·저장·수정·삭제
// 파일 내용(Blob)은 files 저장소에, 메타데이터는 attachments 저장소에 두고 한 트랜잭션으로 저장한다(DATA_MODEL §2.6).
import { validateAttachmentEdit, type AttachmentEditValues } from '../domain/attachments'
import { NotFoundError, ValidationError } from '../domain/errors'
import {
  HEAD_BYTES,
  MAX_FILE_BYTES,
  MAX_FILES_PER_UPLOAD,
  attachmentEventTitle,
  checkFileSize,
  inspectFile,
  sanitizeFileName,
  tooManyReason,
  type FileRejectCode,
} from '../domain/files'
import { newId } from '../domain/ids'
import { offsetTimestamp } from '../domain/dates'
import { ATTACHMENT_NOTE_MAX } from '../domain/attachments'
import { SHA256_HEX, sha256Hex } from '../domain/sha256'
import { ATTACHMENT_KINDS, FILE_TYPES } from '../domain/types'
import type { Attachment, AttachmentKind, FileType, Snapshot, StoredFile, TimelineEvent } from '../domain/types'
import type { FieldErrors } from '../domain/validation'
import type { ChangeSet, Repository } from '../data/repository'
import { makeEvent, type ServiceContext } from './context'

/** 검사를 마치고 해시를 계산한, 저장할 수 있는 파일 */
export interface PreparedFile {
  fileName: string
  fileType: FileType
  mimeType: string
  size: number
  sha256: string
  blob: Blob
}

export type PrepareResult = { ok: true; file: PreparedFile } | { ok: false; name: string; size: number; code: FileRejectCode; reason: string }

/**
 * 고른 파일을 검사(크기 → 확장자 → 시그니처)하고 SHA-256을 계산한다. 저장은 하지 않는다.
 * 저장할 Blob은 해시를 계산한 바로 그 바이트로 만들어 올바른 MIME 형식을 붙인다.
 */
export async function prepareFile(file: Blob & { name: string }): Promise<PrepareResult> {
  const name = file.name
  const fail = (code: FileRejectCode, reason: string): PrepareResult => ({ ok: false, name, size: file.size, code, reason })
  const sizeProblem = checkFileSize(file.size)
  if (sizeProblem && !sizeProblem.ok) return fail(sizeProblem.code, sizeProblem.reason)
  try {
    const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer())
    const check = inspectFile(name, file.size, head)
    if (!check.ok) return fail(check.code, check.reason)
    const buffer = await file.arrayBuffer()
    const sha256 = await sha256Hex(buffer)
    return {
      ok: true,
      file: { fileName: check.fileName, fileType: check.fileType, mimeType: check.mimeType, size: buffer.byteLength, sha256, blob: new Blob([buffer], { type: check.mimeType }) },
    }
  } catch {
    return fail('READ_ERROR', '파일을 읽지 못했습니다. 파일이 옮겨졌거나 다른 프로그램에서 쓰고 있는지 확인해 주세요.')
  }
}

/** 한 번에 올리는 파일 묶음 (사건·상담 기록, 상태 변경, 등록 폼에 붙일 때) */
export interface FileBatch {
  files: PreparedFile[]
  kind: AttachmentKind
  note?: string
}

export interface AttachTarget {
  productId: string
  caseId?: string | null
}

export interface AttachOptions {
  kind: AttachmentKind
  note?: string
  /** 'ADDED'(기본): 첨부 추가 기록을 남긴다. 'NONE': 사건·상담·상태 변경 기록에 붙이므로 따로 남기지 않는다 */
  event?: 'ADDED' | 'NONE'
  eventOffsetMs?: number
  /** 같은 저장에서 새로 만드는 제품에 붙일 때(등록 폼): 아직 스냅샷에 없으므로 대상 확인을 건너뛴다 */
  newProduct?: boolean
}

export interface AttachmentPlan {
  attachments: Attachment[]
  /** 첨부 추가 기록 (event 'NONE'이면 null) */
  event: TimelineEvent | null
  changes: ChangeSet
}

function requireTarget(snapshot: Snapshot, target: AttachTarget): void {
  if (!snapshot.products.some((p) => p.id === target.productId)) throw new NotFoundError('제품을 찾을 수 없습니다')
  if (target.caseId) {
    const c = snapshot.cases.find((x) => x.id === target.caseId)
    if (!c || c.productId !== target.productId) throw new NotFoundError('관리 건을 찾을 수 없습니다')
  }
}

/** 화면을 거치지 않은 값이 들어와도 잘못된 파일 정보는 저장하지 않는다 */
function assertPrepared(f: PreparedFile): void {
  const valid =
    !!f &&
    typeof f.fileName === 'string' &&
    f.fileName.trim().length > 0 &&
    (FILE_TYPES as readonly string[]).includes(f.fileType) &&
    Number.isInteger(f.size) &&
    f.size > 0 &&
    f.size <= MAX_FILE_BYTES &&
    SHA256_HEX.test(f.sha256) &&
    f.blob instanceof Blob &&
    f.blob.size === f.size
  if (!valid) throw new Error('파일 정보가 올바르지 않아 저장하지 않았습니다. 파일을 다시 골라 주세요.')
}

/** 첨부 + 파일 내용(+ 첨부 추가 기록)을 만든다. 저장은 호출한 쪽이 한 번에 한다 */
export function planAddAttachments(ctx: ServiceContext, target: AttachTarget, files: PreparedFile[], options: AttachOptions): AttachmentPlan {
  if (!options.newProduct) requireTarget(ctx.snapshot, target)
  const errors: FieldErrors = {}
  if (files.length === 0) errors.files = '올릴 파일을 고르세요'
  else if (files.length > MAX_FILES_PER_UPLOAD) errors.files = tooManyReason()
  if (!(ATTACHMENT_KINDS as readonly string[]).includes(options.kind)) errors.kind = '자료 종류를 선택하세요'
  const note = (options.note ?? '').trim()
  if (note.length > ATTACHMENT_NOTE_MAX) errors.note = `메모는 ${ATTACHMENT_NOTE_MAX}자 이하로 입력하세요`
  if (Object.keys(errors).length > 0) throw new ValidationError(errors)
  files.forEach(assertPrepared)

  const attachments: Attachment[] = files.map((f) => ({
    id: newId(),
    productId: target.productId,
    caseId: target.caseId ?? null,
    kind: options.kind,
    fileName: sanitizeFileName(f.fileName),
    fileType: f.fileType,
    mimeType: f.mimeType,
    fileSize: f.size,
    fileRef: newId(),
    sha256: f.sha256,
    note,
    createdAt: ctx.now,
  }))
  const stored: StoredFile[] = attachments.map((a, i) => ({ id: a.fileRef, blob: files[i].blob }))
  const event =
    options.event === 'NONE'
      ? null
      : makeEvent(
          {
            productId: target.productId,
            caseId: target.caseId ?? null,
            type: 'ATTACHMENT_ADDED',
            date: ctx.today,
            title: attachmentEventTitle(attachments.map((a) => a.fileName)),
            attachmentIds: attachments.map((a) => a.id),
            data: { kind: options.kind, count: attachments.length },
          },
          offsetTimestamp(ctx.now, options.eventOffsetMs ?? 0),
        )
  return { attachments, event, changes: { put: { attachments, files: stored, ...(event ? { events: [event] } : {}) } } }
}

/** 제품(과 관리 건)에 파일을 첨부하고 '첨부 추가' 기록을 남긴다 */
export async function addAttachments(ctx: ServiceContext, target: AttachTarget, files: PreparedFile[], options: Omit<AttachOptions, 'event' | 'newProduct'>): Promise<Attachment[]> {
  const plan = planAddAttachments(ctx, target, files, options)
  await ctx.repo.commit(plan.changes, ctx.now)
  return plan.attachments
}

function requireAttachment(snapshot: Snapshot, id: string): Attachment {
  const a = snapshot.attachments.find((x) => x.id === id)
  if (!a) throw new NotFoundError('첨부 파일을 찾을 수 없습니다. 다른 탭에서 삭제되었을 수 있습니다.')
  return a
}

/** 종류·메모 수정. 바뀐 것이 없으면 저장하지 않는다 */
export async function updateAttachment(ctx: ServiceContext, id: string, values: AttachmentEditValues): Promise<{ attachment: Attachment; changed: boolean }> {
  const before = requireAttachment(ctx.snapshot, id)
  const r = validateAttachmentEdit(values)
  if (!r.ok) throw new ValidationError(r.errors)
  if (before.kind === r.value.kind && before.note === r.value.note) return { attachment: before, changed: false }
  const attachment: Attachment = { ...before, ...r.value }
  await ctx.repo.commit({ put: { attachments: [attachment] } }, ctx.now)
  return { attachment, changed: true }
}

/**
 * 첨부 삭제 (DATA_MODEL §3): 파일·메타데이터를 지우고, 기록의 attachmentIds에서 뺀다.
 * '첨부 추가' 기록은 남은 파일이 없으면 지우고, 있으면 남은 파일 이름으로 제목을 고친다.
 */
export function planDeleteAttachment(snapshot: Snapshot, id: string): ChangeSet {
  const target = requireAttachment(snapshot, id)
  const names = new Map(snapshot.attachments.map((a) => [a.id, a.fileName]))
  const putEvents: TimelineEvent[] = []
  const deleteEvents: string[] = []
  for (const e of snapshot.events) {
    if (!e.attachmentIds.includes(id)) continue
    const rest = e.attachmentIds.filter((x) => x !== id && names.has(x))
    if (e.type === 'ATTACHMENT_ADDED') {
      if (rest.length === 0) deleteEvents.push(e.id)
      else putEvents.push({ ...e, attachmentIds: rest, title: attachmentEventTitle(rest.map((x) => names.get(x) ?? '')), data: { ...e.data, count: rest.length } })
    } else {
      putEvents.push({ ...e, attachmentIds: rest })
    }
  }
  return {
    ...(putEvents.length ? { put: { events: putEvents } } : {}),
    delete: { attachments: [id], files: [target.fileRef], events: deleteEvents },
  }
}

export async function deleteAttachment(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.repo.commit(planDeleteAttachment(ctx.snapshot, id), ctx.now)
}

/** 저장된 파일 내용. 형식(MIME)을 붙여 돌려준다 (미리 보기·새 탭·내려받기) */
export async function loadAttachmentBlob(repo: Repository, attachment: Pick<Attachment, 'fileRef' | 'mimeType'>): Promise<Blob> {
  const blob = await repo.getFile(attachment.fileRef)
  if (!blob) throw new NotFoundError('파일 내용을 찾을 수 없습니다. 다른 탭에서 삭제되었을 수 있습니다.')
  return blob.type === attachment.mimeType ? blob : new Blob([blob], { type: attachment.mimeType })
}
