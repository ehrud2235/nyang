// 첨부 자료 표시: 한 줄, 목록(종류별 묶음), 이미지 썸네일, 타임라인 칩
import { Download, FileImage, FileText, Paperclip, Pencil, Trash2, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceContext'
import { groupByKind } from '../../domain/attachments'
import { formatDate, localDateOfTimestamp } from '../../domain/dates'
import { extensionOf, openModeOf } from '../../domain/files'
import { ATTACHMENT_KIND_LABEL, CASE_TYPE_LABEL, FILE_TYPE_LABEL, formatBytes } from '../../domain/labels'
import type { Attachment, FileType, Product, ServiceCase } from '../../domain/types'
import { loadAttachmentBlob } from '../../services/attachmentService'
import { caseHref } from './cases'
import { productHref } from './ProductCard'

export interface AttachmentHandlers {
  open(attachment: Attachment): void
  download(attachment: Attachment): void
  edit(attachment: Attachment): void
  remove(attachment: Attachment): void
}

const TYPE_ICON: Record<FileType, LucideIcon> = { IMAGE: FileImage, PDF: FileText, DOCUMENT: FileText }

/** "JPG", "PDF", "HWP" — 확장자가 없으면 파일 유형 */
export function formatLabel(a: Pick<Attachment, 'fileName' | 'fileType'>): string {
  return extensionOf(a.fileName).toUpperCase() || FILE_TYPE_LABEL[a.fileType]
}

const OPEN_HINT = { PREVIEW: '미리 보기', TAB: '새 탭에서 열기', DOWNLOAD: '내려받기' } as const

/** 이미지는 화면에 보일 때만 읽어 작은 그림으로 보여 준다. 나머지는 아이콘 */
export function FileThumb({ attachment, size = 'md' }: { attachment: Attachment; size?: 'md' | 'lg' }) {
  const { repo } = useWorkspace()
  const ref = useRef<HTMLSpanElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const isImage = attachment.fileType === 'IMAGE'
  const { fileRef, mimeType } = attachment

  useEffect(() => {
    if (!isImage || !repo || !ref.current) return
    const el = ref.current
    let cancelled = false
    let objectUrl: string | null = null
    const load = () => {
      loadAttachmentBlob(repo, { fileRef, mimeType })
        .then((blob) => {
          if (cancelled) return
          objectUrl = URL.createObjectURL(blob)
          setUrl(objectUrl)
        })
        .catch(() => undefined)
    }
    let observer: IntersectionObserver | null = null
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer?.disconnect()
            load()
          }
        },
        { rootMargin: '200px' },
      )
      observer.observe(el)
    } else load()
    return () => {
      cancelled = true
      observer?.disconnect()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    // 파일 내용은 fileRef로 정해진다: 메모·종류가 바뀌어도 다시 읽지 않는다
  }, [repo, fileRef, mimeType, isImage])

  const Icon = TYPE_ICON[attachment.fileType]
  const box = size === 'lg' ? 'size-16' : 'size-12'
  return (
    <span ref={ref} className={`grid ${box} shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-stone-50 text-stone-500`} aria-hidden>
      {url ? <img src={url} alt="" className="size-full object-cover" data-testid="attachment-thumb" /> : <Icon className="size-5" />}
    </span>
  )
}

/** 첨부 한 줄. 이름을 누르면 종류에 맞게 연다(이미지 미리 보기·PDF 새 탭·문서 내려받기) */
export function AttachmentRow({
  attachment,
  product,
  serviceCase,
  handlers,
}: {
  attachment: Attachment
  /** 주면 물건 이름 링크를 함께 보여 준다(보관함) */
  product?: Product
  /** 주면 관리 건 링크를 함께 보여 준다 */
  serviceCase?: ServiceCase
  handlers: AttachmentHandlers
}) {
  const a = attachment
  const iconButton = 'inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 hover:text-ink sm:size-9 sm:min-w-9 sm:px-0'
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]" data-testid="attachment-row" data-kind={a.kind}>
      <span className="row-span-2 sm:row-span-1">
        <FileThumb attachment={a} />
      </span>
      <div className="min-w-0">
        <button
          type="button"
          onClick={() => handlers.open(a)}
          className="tap max-w-full break-all text-left font-semibold text-ink hover:text-brand-700 hover:underline"
          title={OPEN_HINT[openModeOf(a.fileType)]}
          data-testid="attachment-open"
        >
          {a.fileName}
        </button>
        <p className="text-[13px] text-stone-500">
          {ATTACHMENT_KIND_LABEL[a.kind]} · {formatLabel(a)} · {formatBytes(a.fileSize)} · {formatDate(localDateOfTimestamp(a.createdAt), false)} 추가
        </p>
        {(product || serviceCase) && (
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-[13px]">
            {product && (
              <a href={productHref(product.id)} className="tap font-semibold text-stone-700 hover:text-brand-700 hover:underline" data-testid="attachment-product">
                {product.name}
              </a>
            )}
            {serviceCase && (
              <a href={caseHref(serviceCase.id)} className="tap font-semibold text-sky-800 hover:underline" data-testid="attachment-case">
                {CASE_TYPE_LABEL[serviceCase.type]} 건 · {serviceCase.title}
              </a>
            )}
          </p>
        )}
        {a.note && <p className="mt-0.5 whitespace-pre-line break-words text-sm text-stone-600">{a.note}</p>}
      </div>
      <div className="col-start-2 mt-1 flex flex-wrap gap-1 sm:col-start-3 sm:row-start-1 sm:mt-0 sm:flex-nowrap">
        <button type="button" className={iconButton} onClick={() => handlers.download(a)} aria-label={`${a.fileName} 내려받기`}>
          <Download className="size-4" aria-hidden />
          <span className="sm:sr-only">내려받기</span>
        </button>
        <button type="button" className={iconButton} onClick={() => handlers.edit(a)} aria-label={`${a.fileName} 정보 수정`}>
          <Pencil className="size-4" aria-hidden />
          <span className="sm:sr-only">수정</span>
        </button>
        <button type="button" className={`${iconButton} hover:!text-red-700`} onClick={() => handlers.remove(a)} aria-label={`${a.fileName} 삭제`}>
          <Trash2 className="size-4" aria-hidden />
          <span className="sm:sr-only">삭제</span>
        </button>
      </div>
    </li>
  )
}

/** 물건 상세: 종류별로 묶어 보여 준다 */
export function GroupedAttachmentList({ attachments, handlers, cases }: { attachments: Attachment[]; handlers: AttachmentHandlers; cases?: Map<string, ServiceCase> }) {
  return (
    <div className="space-y-3" data-testid="attachment-list">
      {groupByKind(attachments).map((g) => (
        <section key={g.kind} aria-label={`${ATTACHMENT_KIND_LABEL[g.kind]} ${g.items.length}개`}>
          <h3 className="text-[13px] font-bold text-stone-500">
            {ATTACHMENT_KIND_LABEL[g.kind]} <span className="font-semibold tabular-nums">{g.items.length}</span>
          </h3>
          <ul className="divide-y divide-line">
            {g.items.map((a) => (
              <AttachmentRow key={a.id} attachment={a} handlers={handlers} serviceCase={a.caseId ? cases?.get(a.caseId) : undefined} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** 타임라인 항목에 붙은 파일: 누르면 연다 */
export function AttachmentChip({ attachment, onOpen }: { attachment: Attachment; onOpen: (a: Attachment) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(attachment)}
      className="tap-area inline-flex max-w-full items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-200"
      title={OPEN_HINT[openModeOf(attachment.fileType)]}
      data-testid="timeline-attachment"
    >
      <Paperclip className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{attachment.fileName}</span>
    </button>
  )
}
