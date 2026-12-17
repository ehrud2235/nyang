// 첨부할 파일 고르기: 선택·끌어다 놓기, 파일마다 검사 결과(받음·거부 사유·중복)를 바로 보여 준다
import { AlertTriangle, CheckCircle2, Loader2, Paperclip, Upload, X, XCircle } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from '../../app/WorkspaceContext'
import { formatDate, localDateOfTimestamp } from '../../domain/dates'
import { ACCEPT_ATTRIBUTE, ALLOWED_FORMATS_TEXT, MAX_FILES_PER_UPLOAD, tooManyReason } from '../../domain/files'
import { ATTACHMENT_KIND_LABEL, FILE_TYPE_LABEL, formatBytes } from '../../domain/labels'
import { ATTACHMENT_KINDS, type Attachment, type AttachmentKind, type CaseType } from '../../domain/types'
import { prepareFile, type PreparedFile } from '../../services/attachmentService'
import { Button } from './Button'
import { storageShortage } from './fileActions'
import { SelectField } from './fields'

export interface PendingFile {
  key: string
  name: string
  size: number
  state: 'checking' | 'ready' | 'rejected'
  reason?: string
  file?: PreparedFile
  /** 이미 있는 파일과 내용이 같아도 추가하기로 했다 */
  force: boolean
}

export interface PendingFiles {
  items: PendingFile[]
  /** 아직 검사 중인 파일이 있다 */
  busy: boolean
  add(files: Iterable<File>): void
  remove(key: string): void
  setForce(key: string, force: boolean): void
}

let seq = 0

/** 고른 파일 목록과 검사 상태. 검사(형식·해시)는 고르는 즉시 시작한다 */
export function usePendingFiles(): PendingFiles {
  const [items, setItems] = useState<PendingFile[]>([])
  const itemsRef = useRef<PendingFile[]>([])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const update = useCallback((fn: (list: PendingFile[]) => PendingFile[]) => {
    itemsRef.current = fn(itemsRef.current)
    setItems(itemsRef.current)
  }, [])

  const add = useCallback(
    (files: Iterable<File>) => {
      let room = MAX_FILES_PER_UPLOAD - itemsRef.current.filter((p) => p.state !== 'rejected').length
      const entries: PendingFile[] = []
      const toCheck: [string, File][] = []
      for (const f of files) {
        const key = `pending-${++seq}`
        if (room <= 0) {
          entries.push({ key, name: f.name, size: f.size, state: 'rejected', reason: tooManyReason(), force: false })
          continue
        }
        room -= 1
        entries.push({ key, name: f.name, size: f.size, state: 'checking', force: false })
        toCheck.push([key, f])
      }
      update((list) => [...list, ...entries])
      for (const [key, f] of toCheck) {
        void prepareFile(f).then((r) => {
          if (!alive.current) return
          update((list) =>
            list.map((p) => (p.key !== key ? p : r.ok ? { ...p, state: 'ready', name: r.file.fileName, file: r.file } : { ...p, state: 'rejected', reason: r.reason })),
          )
        })
      }
    },
    [update],
  )

  return {
    items,
    busy: items.some((p) => p.state === 'checking'),
    add,
    remove: useCallback((key: string) => update((list) => list.filter((p) => p.key !== key)), [update]),
    setForce: useCallback((key: string, force: boolean) => update((list) => list.map((p) => (p.key === key ? { ...p, force } : p))), [update]),
  }
}

interface DuplicateInfo {
  /** 같은 물건에 이미 있는 같은 내용의 첨부 */
  existing?: Attachment
  /** 이번에 함께 고른 파일 중 앞의 것과 같다 */
  sameAs?: string
}

/** 중복 판단은 물건을 바꿀 수 있으므로(보관함) 그때그때 계산한다 */
export function useDuplicates(items: PendingFile[], productId: string | null): Map<string, DuplicateInfo> {
  const snap = useSnapshot()
  return useMemo(() => {
    const result = new Map<string, DuplicateInfo>()
    const seen = new Map<string, string>()
    for (const p of items) {
      if (p.state !== 'ready' || !p.file) continue
      const existing = productId ? snap.attachments.find((a) => a.productId === productId && a.sha256 === p.file?.sha256) : undefined
      const sameAs = seen.get(p.file.sha256)
      if (existing || sameAs) result.set(p.key, { existing, sameAs })
      if (!sameAs) seen.set(p.file.sha256, p.name)
    }
    return result
  }, [items, productId, snap.attachments])
}

/** 저장할 파일: 검사를 통과했고, 중복이면 '그래도 추가'를 고른 것 */
export function selectedFiles(items: PendingFile[], duplicates: Map<string, DuplicateInfo>): PreparedFile[] {
  return items.filter((p) => p.state === 'ready' && p.file && (!duplicates.has(p.key) || p.force)).map((p) => p.file as PreparedFile)
}

/** 맥락에 맞는 기본 자료 종류: 수리 건이면 수리 내역서, 물건이면 영수증 */
export function defaultKind(context: { caseType?: CaseType; record?: boolean } = {}): AttachmentKind {
  if (context.caseType === 'REPAIR') return 'REPAIR_DOC'
  if (context.caseType) return 'OTHER'
  return context.record ? 'PHOTO' : 'RECEIPT'
}

export function KindField({ value, onChange, error, label = '자료 종류' }: { value: AttachmentKind; onChange: (k: AttachmentKind) => void; error?: string; label?: string }) {
  return (
    <SelectField label={label} name="kind" value={value} error={error} onChange={(e) => onChange(e.target.value as AttachmentKind)}>
      {ATTACHMENT_KINDS.map((k) => (
        <option key={k} value={k}>
          {ATTACHMENT_KIND_LABEL[k]}
        </option>
      ))}
    </SelectField>
  )
}

/**
 * 파일 고르기. compact: 기록·상태 변경 대화상자처럼 좁은 곳에서는 작은 버튼으로 보여 준다.
 * 끌어다 놓기는 두 모양 모두 된다.
 */
export function FilePicker({
  pending,
  productId,
  compact = false,
  error,
}: {
  pending: PendingFiles
  productId: string | null
  compact?: boolean
  error?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const duplicates = useDuplicates(pending.items, productId)
  const choose = () => inputRef.current?.click()

  return (
    <div
      data-testid="file-picker"
      data-field="files"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (e.dataTransfer.files.length === 0) return
        e.preventDefault()
        setDragging(false)
        pending.add(e.dataTransfer.files)
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        tabIndex={-1}
        aria-label="첨부할 파일 선택"
        data-testid="file-input"
        onChange={(e) => {
          if (e.target.files) pending.add(e.target.files)
          e.target.value = ''
        }}
      />
      {compact ? (
        <div className={`rounded-xl ${dragging ? 'bg-brand-50 ring-2 ring-brand-300' : ''}`}>
          <Button size="sm" onClick={choose} icon={<Paperclip className="size-4" aria-hidden />}>
            파일 첨부
          </Button>
          <span className="ml-2 text-[13px] text-stone-500">사진·PDF·문서, 20MB까지</span>
        </div>
      ) : (
        <div
          className={`flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
            dragging ? 'border-brand-500 bg-brand-50' : error ? 'border-red-300 bg-red-50/40' : 'border-stone-300 bg-stone-50'
          }`}
        >
          <Button onClick={choose} icon={<Upload className="size-4" aria-hidden />} data-autofocus>
            파일 선택
          </Button>
          <p className="text-[13px] leading-relaxed text-stone-500">
            <span className="hidden sm:inline">여기로 끌어다 놓아도 됩니다. </span>
            {ALLOWED_FORMATS_TEXT} · 파일당 20MB, 한 번에 {MAX_FILES_PER_UPLOAD}개까지
          </p>
        </div>
      )}
      {error && <p className="mt-1.5 text-sm text-red-700">{error}</p>}
      {pending.items.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="고른 파일" aria-live="polite">
          {pending.items.map((p) => (
            <PendingRow key={p.key} item={p} duplicate={duplicates.get(p.key)} onRemove={() => pending.remove(p.key)} onForce={(v) => pending.setForce(p.key, v)} />
          ))}
        </ul>
      )}
    </div>
  )
}

function PendingRow({ item, duplicate, onRemove, onForce }: { item: PendingFile; duplicate?: DuplicateInfo; onRemove: () => void; onForce: (v: boolean) => void }) {
  const { state } = item
  const tone = state === 'rejected' ? 'border-red-200 bg-red-50/50' : duplicate ? 'border-amber-200 bg-amber-50/50' : 'border-line bg-white'
  return (
    <li className={`rounded-xl border px-3 py-2 ${tone}`} data-testid="pending-file" data-state={duplicate && state === 'ready' ? 'duplicate' : state}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0" aria-hidden>
          {state === 'checking' && <Loader2 className="size-4 animate-spin text-stone-400" />}
          {state === 'ready' && !duplicate && <CheckCircle2 className="size-4 text-emerald-600" />}
          {state === 'ready' && duplicate && <AlertTriangle className="size-4 text-amber-600" />}
          {state === 'rejected' && <XCircle className="size-4 text-red-600" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-all text-sm font-semibold">{item.name}</p>
          <p className="text-[13px] text-stone-500">
            {formatBytes(item.size)}
            {item.file && ` · ${FILE_TYPE_LABEL[item.file.fileType]}`}
            {state === 'checking' && ' · 확인 중…'}
            {state === 'ready' && !duplicate && ' · 올릴 수 있음'}
            {state === 'rejected' && ' · 올릴 수 없음'}
          </p>
          {state === 'rejected' && <p className="mt-0.5 text-[13px] leading-relaxed text-red-700">{item.reason}</p>}
          {state === 'ready' && duplicate && (
            <div className="mt-0.5 text-[13px] leading-relaxed text-amber-900">
              {duplicate.existing ? (
                <p>
                  이 물건에 내용이 같은 파일이 이미 있습니다: {duplicate.existing.fileName} ({formatDate(localDateOfTimestamp(duplicate.existing.createdAt), false)} 추가)
                </p>
              ) : (
                <p>함께 고른 &lsquo;{duplicate.sameAs}&rsquo;와(과) 내용이 같습니다.</p>
              )}
              <label className="mt-1 inline-flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={item.force} onChange={(e) => onForce(e.target.checked)} className="size-4 accent-brand-600" />
                그래도 추가
              </label>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="-mr-1 grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-ink sm:size-9"
          aria-label={`${item.name} 빼기`}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </li>
  )
}

/** 기록·상태 변경 대화상자의 작은 첨부 칸: 파일을 고르면 자료 종류 칸이 나온다 */
export function AttachFilesField({
  pending,
  productId,
  kind,
  onKind,
  error,
}: {
  pending: PendingFiles
  productId: string
  kind: AttachmentKind
  onKind: (k: AttachmentKind) => void
  error?: string
}) {
  return (
    <div className="space-y-3">
      <FilePicker pending={pending} productId={productId} compact error={error} />
      {pending.items.length > 0 && <KindField label="첨부 자료 종류" value={kind} onChange={onKind} />}
    </div>
  )
}

/** 저장 전에 고른 파일을 확인한다: 아직 검사 중이거나 공간이 모자라면 안내 문구 */
export async function attachProblem(pending: PendingFiles, files: PreparedFile[]): Promise<string | null> {
  if (pending.busy) return '파일을 확인하고 있습니다. 잠시 뒤 다시 눌러 주세요.'
  if (files.length === 0) return null
  return storageShortage(files.reduce((sum, f) => sum + f.size, 0))
}

/** 저장 안내 끝에 붙일 말: 올리지 않은 파일 수 */
export function skippedNote(pending: PendingFiles, files: PreparedFile[]): string {
  const skipped = pending.items.length - files.length
  return skipped > 0 ? ` (파일 ${skipped}개는 올리지 않음)` : ''
}
