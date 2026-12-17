import { ClipboardList, Pencil, Trash2 } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useSnapshot } from '../../app/WorkspaceContext'
import { CASE_TYPE_LABEL } from '../../domain/labels'
import type { TimelineItem } from '../../domain/timeline'
import type { Attachment, TimelineEvent } from '../../domain/types'
import { isEditableRecord } from '../../services/recordService'
import { AttachmentChip } from './attachments'
import { Button } from './Button'
import { caseHref } from './cases'

/**
 * 타임라인 항목 아래에 붙는 것: 붙은 파일(누르면 열기), 관리 건으로 가는 링크(제품 타임라인),
 * 직접 남긴 기록의 수정·삭제 버튼. 시스템이 남긴 기록은 고칠 수 없다(DATA_MODEL §3).
 */
export function useTimelineExtra(options: {
  showCaseLink: boolean
  onEdit: (event: TimelineEvent) => void
  onDelete: (event: TimelineEvent) => void
  onOpenAttachment: (attachment: Attachment) => void
}): (item: TimelineItem) => ReactNode {
  const snap = useSnapshot()
  const events = useMemo(() => new Map(snap.events.map((e) => [e.id, e])), [snap.events])
  const cases = useMemo(() => new Map(snap.cases.map((c) => [c.id, c])), [snap.cases])
  const attachments = useMemo(() => new Map(snap.attachments.map((a) => [a.id, a])), [snap.attachments])
  const { showCaseLink, onEdit, onDelete, onOpenAttachment } = options

  return (item) => {
    const event = item.eventId ? events.get(item.eventId) : undefined
    const linked = showCaseLink && item.caseId ? cases.get(item.caseId) : undefined
    const editable = !!event && isEditableRecord(event)
    const files = (event?.attachmentIds ?? []).map((id) => attachments.get(id)).filter((a): a is Attachment => !!a)
    if (!linked && !editable && files.length === 0) return null
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {files.map((a) => (
          <AttachmentChip key={a.id} attachment={a} onOpen={onOpenAttachment} />
        ))}
        {linked && (
          <a
            href={caseHref(linked.id)}
            className="tap-area inline-flex max-w-full items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-100 hover:underline"
            data-testid="timeline-case-link"
          >
            <ClipboardList className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              {CASE_TYPE_LABEL[linked.type]} 건 · {linked.title}
            </span>
          </a>
        )}
        {editable && event && (
          <>
            <Button size="sm" variant="ghost" className="px-2 sm:h-8" onClick={() => onEdit(event)} icon={<Pencil className="size-3.5" aria-hidden />}>
              수정
            </Button>
            <Button size="sm" variant="ghost" className="px-2 sm:h-8" onClick={() => onDelete(event)} icon={<Trash2 className="size-3.5" aria-hidden />}>
              삭제
            </Button>
          </>
        )}
      </div>
    )
  }
}
