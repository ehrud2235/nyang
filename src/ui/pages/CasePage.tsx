// 관리 건 화면: 진행 단계, 상태 변경·기록 추가, 진행 정보, 후속 일정, 첨부 자료, 이 건의 기록 (정보 구조 §3 관리 건)
import { ArrowDownUp, ArrowRightLeft, CalendarClock, ClipboardList, History, MessageSquarePlus, Paperclip, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { useMemo } from 'react'
import { navigate } from '../../app/router'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { isClosedStatus, lastCaseDate } from '../../domain/cases'
import { diffDays, formatDate } from '../../domain/dates'
import { compareAttachments } from '../../domain/attachments'
import { CASE_STATUS_LABEL, CASE_TYPE_LABEL, formatWon } from '../../domain/labels'
import type { Deadline } from '../../domain/types'
import { getCaseDetail } from '../../services/caseService'
import { AttachmentRow } from '../components/attachments'
import { Button } from '../components/Button'
import { CaseStatusBadge, CaseSteps, CaseTypeBadge, lastRecordLabel } from '../components/cases'
import { DeadlineItem } from '../components/deadlines'
import { InfoRow, SectionCard } from '../components/display'
import { productHref } from '../components/ProductCard'
import { Timeline, useTimelineOrder } from '../components/Timeline'
import { useTimelineExtra } from '../components/timelineExtra'
import { useAttachmentActions } from '../dialogs/attachmentDialogs'
import { useCaseActions } from '../dialogs/caseDialogs'
import { useDeadlineActions } from '../dialogs/deadlineDialogs'
import { NotFoundPage } from './NotFoundPage'

function Empty() {
  return <span className="font-normal text-stone-400">미입력</span>
}

const byDue = (a: Deadline, b: Deadline) =>
  Number(a.status !== 'OPEN') - Number(b.status !== 'OPEN') || a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt)

export function CasePage({ caseId }: { caseId: string }) {
  const snap = useSnapshot()
  const { today } = useWorkspace()
  const detail = useMemo(() => getCaseDetail(snap, caseId), [snap, caseId])
  const caseActions = useCaseActions()
  const deadlineActions = useDeadlineActions()
  const [newestFirst, toggleOrder] = useTimelineOrder()
  const files = useAttachmentActions()
  const renderExtra = useTimelineExtra({
    showCaseLink: false,
    onEdit: caseActions.editRecord,
    onDelete: (e) => void caseActions.removeRecord(e),
    onOpenAttachment: files.open,
  })
  const attachments = useMemo(() => snap.attachments.filter((a) => a.caseId === caseId).sort(compareAttachments), [snap.attachments, caseId])

  if (!detail) return <NotFoundPage message="이 관리 건을 찾을 수 없습니다. 삭제되었거나 다른 탭에서 삭제되었을 수 있습니다." />
  const { serviceCase: c, product, followUps, timeline } = detail
  const closed = isClosedStatus(c.status)
  const items = newestFirst ? [...timeline].reverse() : timeline
  const sinceLast = diffDays(lastCaseDate(snap, c), today)
  const followUpList = [...followUps].sort(byDue)

  const remove = async () => {
    if (await caseActions.remove(c)) navigate({ name: 'product', id: product.id }, { replace: true })
  }

  return (
    <>
      <nav className="mb-3 flex flex-wrap items-center text-sm text-stone-500" aria-label="위치">
        <a href="#/products" className="tap hover:text-ink hover:underline">
          내 물건
        </a>
        <span className="mx-1.5" aria-hidden>
          ›
        </span>
        <a href={productHref(product.id)} className="tap hover:text-ink hover:underline">
          {product.name}
        </a>
        <span className="mx-1.5" aria-hidden>
          ›
        </span>
        <span className="text-stone-700">{CASE_TYPE_LABEL[c.type]} 건</span>
      </nav>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky-50 text-sky-700">
            <ClipboardList className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold tracking-tight sm:text-[28px]" data-testid="case-title">
              {c.title}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-stone-600">
              <CaseTypeBadge type={c.type} />
              <span data-testid="case-status">
                <CaseStatusBadge status={c.status} />
              </span>
              <a href={productHref(product.id)} className="tap font-semibold text-stone-700 hover:text-brand-700 hover:underline" data-testid="case-product">
                {product.name}
              </a>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => caseActions.changeStatus(c)} icon={<ArrowRightLeft className="size-4" aria-hidden />}>
            상태 변경
          </Button>
          <Button onClick={() => caseActions.addRecord({ productId: product.id, caseId: c.id })} icon={<MessageSquarePlus className="size-4" aria-hidden />}>
            기록 추가
          </Button>
          <Button variant="ghost" onClick={() => caseActions.edit(c)} icon={<Pencil className="size-4" aria-hidden />}>
            정보 수정
          </Button>
          <Button variant="danger" onClick={() => void remove()} icon={<Trash2 className="size-4" aria-hidden />}>
            삭제
          </Button>
        </div>
      </div>

      <section className="mb-5 rounded-2xl border border-line bg-white px-5 py-4" aria-label="진행 상황">
        <CaseSteps serviceCase={c} />
        <p className="mt-3 text-sm text-stone-600" data-testid="case-progress">
          {closed
            ? `${formatDate(c.openedDate, false)} 시작 · ${formatDate(c.closedDate, false)} ${CASE_STATUS_LABEL[c.status]}`
            : c.status === 'DRAFT'
              ? `${formatDate(c.openedDate, false)}부터 준비 중 · 접수했다면 상태를 '접수됨'으로 바꾸세요`
              : `${formatDate(c.openedDate, false)} 시작 · ${lastRecordLabel(sinceLast)}`}
        </p>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-5">
          <SectionCard title="진행 정보" icon={<ClipboardList className="size-5 text-brand-600" aria-hidden />}>
            <dl className="divide-y divide-line" data-testid="case-info">
              <InfoRow label="종류">{CASE_TYPE_LABEL[c.type]}</InfoRow>
              <InfoRow label="상태">{CASE_STATUS_LABEL[c.status]}</InfoRow>
              <InfoRow label="시작일">{formatDate(c.openedDate)}</InfoRow>
              {c.closedDate && <InfoRow label="종료일">{formatDate(c.closedDate)}</InfoRow>}
              <InfoRow label="접수처·상대방">{c.counterparty || <Empty />}</InfoRow>
              <InfoRow label="접수번호">{c.referenceNumber ? <span className="font-mono text-[14px]">{c.referenceNumber}</span> : <Empty />}</InfoRow>
              <InfoRow label="비용">{c.cost !== null ? formatWon(c.cost) : <Empty />}</InfoRow>
              <InfoRow label="설명">{c.description ? <span className="whitespace-pre-line font-normal">{c.description}</span> : <Empty />}</InfoRow>
            </dl>
          </SectionCard>

          <SectionCard
            title="후속 일정"
            icon={<CalendarClock className="size-5 text-brand-600" aria-hidden />}
            actions={
              followUpList.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => deadlineActions.create('CUSTOM_REMINDER', product.id, c.id)} icon={<Plus className="size-4" aria-hidden />}>
                  추가
                </Button>
              )
            }
          >
            {followUpList.length > 0 ? (
              <ul className="divide-y divide-line" data-testid="follow-up-list">
                {followUpList.map((d) => (
                  <DeadlineItem key={d.id} deadline={d} today={today} actions={deadlineActions} label={d.title} showCase={false} />
                ))}
              </ul>
            ) : (
              <div className="space-y-3">
                <p className="rounded-xl bg-stone-50 px-4 py-3 text-sm leading-relaxed text-stone-600">
                  수리품 찾으러 가기, 판매자 회신 확인처럼 이 건과 관련해 챙길 날짜를 등록하세요. 대시보드와 관리 센터에서 함께 알려 드립니다.
                </p>
                <Button size="sm" onClick={() => deadlineActions.create('CUSTOM_REMINDER', product.id, c.id)} icon={<Plus className="size-4" aria-hidden />}>
                  후속 일정 추가
                </Button>
              </div>
            )}
          </SectionCard>

          <SectionCard
            id="files"
            title="첨부 자료"
            icon={<Paperclip className="size-5 text-brand-600" aria-hidden />}
            actions={
              <Button size="sm" onClick={() => files.upload({ productId: product.id, caseId: c.id })} icon={<Upload className="size-4" aria-hidden />}>
                파일 추가
              </Button>
            }
          >
            {attachments.length > 0 ? (
              <ul className="divide-y divide-line" data-testid="attachment-list">
                {attachments.map((a) => (
                  <AttachmentRow key={a.id} attachment={a} handlers={files} />
                ))}
              </ul>
            ) : (
              <p className="rounded-xl bg-stone-50 px-4 py-3 text-sm leading-relaxed text-stone-600">
                접수증·수리 내역서·견적서·상담 화면 캡처처럼 이 건의 증빙을 올려 두세요. 물건의 첨부 자료와 보관함에서도 함께 보입니다.
              </p>
            )}
          </SectionCard>
        </div>

        <div>
          <SectionCard
            title="진행 기록"
            icon={<History className="size-5 text-brand-600" aria-hidden />}
            description="상태 변경과 상담·처리 내용을 날짜순으로 보여 줍니다."
            actions={
              timeline.length > 1 && (
                <Button size="sm" variant="ghost" onClick={toggleOrder} icon={<ArrowDownUp className="size-4" aria-hidden />}>
                  {newestFirst ? '최신순' : '오래된순'}
                </Button>
              )
            }
          >
            <Timeline items={items} renderExtra={renderExtra} />
            <Button
              size="sm"
              className="mt-4"
              onClick={() => caseActions.addRecord({ productId: product.id, caseId: c.id })}
              icon={<MessageSquarePlus className="size-4" aria-hidden />}
            >
              상담·처리 기록 추가
            </Button>
          </SectionCard>
        </div>
      </div>
      {caseActions.dialogs}
      {deadlineActions.dialogs}
      {files.dialogs}
    </>
  )
}
