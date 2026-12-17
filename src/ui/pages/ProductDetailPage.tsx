import {
  ArrowDownUp,
  CalendarClock,
  ClipboardList,
  Flag,
  History,
  ListTodo,
  PackageX,
  Paperclip,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { FEATURES } from '../../app/features'
import { navigate } from '../../app/router'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { RETURN_SIDE_TYPES, closedCases, openCases, type CaseItem } from '../../domain/cases'
import { formatDate, formatTimestamp } from '../../domain/dates'
import { totalBytes } from '../../domain/attachments'
import {
  SOON_WINDOW,
  UPCOMING_DAYS,
  compareTasks,
  daysLeft,
  isActiveProduct,
  isUrgent,
  maintenanceHistory,
  urgencyOf,
  warrantyOf,
  type MaintenanceRecord,
} from '../../domain/deadlines'
import { josa } from '../../domain/korean'
import { CATEGORY_LABEL, DEADLINE_SOURCE_LABEL, PRODUCT_STATUS_LABEL, formatBytes, formatWon } from '../../domain/labels'
import type { CaseType, Deadline, LocalDate } from '../../domain/types'
import { deleteProduct, getProductDetail, summarizeProductDeletion } from '../../services/productService'
import { GroupedAttachmentList } from '../components/attachments'
import { Button, LinkButton } from '../components/Button'
import { CaseRow, CaseStatusBadge, CaseTypeBadge, caseHref } from '../components/cases'
import { DeadlineItem, DueBadge, TypeBadge, WarrantyBadge, type DeadlineActionHandlers } from '../components/deadlines'
import { Badge, InfoRow, SectionCard } from '../components/display'
import { CategoryIcon } from '../components/icons'
import { askConfirm } from '../components/Modal'
import { Timeline, useTimelineOrder } from '../components/Timeline'
import { useTimelineExtra } from '../components/timelineExtra'
import { useAttachmentActions } from '../dialogs/attachmentDialogs'
import { useCaseActions, type CaseActions } from '../dialogs/caseDialogs'
import { useDeadlineActions } from '../dialogs/deadlineDialogs'
import { NotFoundPage } from './NotFoundPage'

function Empty() {
  return <span className="font-normal text-stone-400">미입력</span>
}

const byDue = (a: Deadline, b: Deadline) =>
  Number(a.status !== 'OPEN') - Number(b.status !== 'OPEN') || a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt)

function SectionEmpty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-stone-50 px-4 py-3 text-sm leading-relaxed text-stone-600">{children}</p>
}

/** 칸 안의 관리 건 목록과 만들기 버튼 */
function CaseBlock({
  title,
  items,
  productId,
  buttons,
  actions,
  testId,
}: {
  title: string
  items: CaseItem[]
  productId: string
  buttons: { type: CaseType; label: string }[]
  actions: CaseActions
  testId: string
}) {
  return (
    <div className="mt-4 border-t border-line pt-3" data-testid={testId}>
      {items.length > 0 && (
        <>
          <h3 className="text-sm font-bold text-stone-700">{title}</h3>
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <CaseRow key={item.serviceCase.id} item={item} showProduct={false} />
            ))}
          </ul>
        </>
      )}
      <div className={`flex flex-wrap gap-1.5 ${items.length > 0 ? 'mt-1' : ''}`}>
        {buttons.map((b) => (
          <Button key={b.type} size="sm" onClick={() => actions.create(productId, b.type)} icon={<ClipboardList className="size-4" aria-hidden />}>
            {b.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** 보증 기간 한 줄 */
function WarrantyItem({ deadline, today, actions }: { deadline: Deadline; today: LocalDate; actions: DeadlineActionHandlers }) {
  const left = daysLeft(deadline, today)
  const remindable = deadline.status === 'OPEN' && left <= SOON_WINDOW.WARRANTY_END
  return (
    <li className="py-3 first:pt-0 last:pb-0" data-testid="warranty-item" data-status={deadline.status}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold tabular-nums">
          {deadline.startDate ? `${formatDate(deadline.startDate, false)} ~ ` : '~ '}
          {formatDate(deadline.dueDate, false)}
        </span>
        {deadline.provider && <span className="text-stone-600">· {deadline.provider}</span>}
        {deadline.status !== 'OPEN' && <DueBadge deadline={deadline} today={today} />}
      </div>
      <p className="mt-0.5 text-[13px] text-stone-500">{DEADLINE_SOURCE_LABEL.WARRANTY_END}</p>
      {deadline.note && <p className="mt-1 whitespace-pre-line text-sm text-stone-700">{deadline.note}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {remindable && (
          <Button size="sm" variant="subtle" onClick={() => actions.resolve(deadline, 'DONE')}>
            확인함
          </Button>
        )}
        {deadline.status !== 'OPEN' && (
          <Button size="sm" variant="ghost" onClick={() => actions.reopen(deadline)} icon={<RotateCcw className="size-3.5" aria-hidden />}>
            되돌리기
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => actions.edit(deadline)} icon={<Pencil className="size-3.5" aria-hidden />}>
          수정
        </Button>
      </div>
    </li>
  )
}

const HISTORY_PREVIEW = 3

/** 유지보수 완료 이력: 최근 3건, 나머지는 펼쳐 본다 */
function MaintenanceHistory({ records, today, actions }: { records: MaintenanceRecord[]; today: LocalDate; actions: DeadlineActionHandlers }) {
  const [all, setAll] = useState(false)
  const shown = all ? records : records.slice(0, HISTORY_PREVIEW)
  return (
    <div className="mt-4 border-t border-line pt-3" data-testid="maintenance-history">
      <h3 className="text-sm font-bold text-stone-700">
        완료 이력 <span className="font-semibold tabular-nums text-stone-500">{records.length}건</span>
      </h3>
      <ul className="divide-y divide-line">
        {shown.map(({ deadline: d, resolution: r }) => (
          <li key={d.id} className="py-2.5" data-testid="maintenance-record" data-status={d.status}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold">{d.title}</span>
              <DueBadge deadline={d} today={today} />
              {r.cost !== null && <span className="text-sm tabular-nums text-stone-700">비용 {formatWon(r.cost)}</span>}
              <Button size="sm" variant="ghost" className="ml-auto px-2 sm:h-8" onClick={() => actions.reopen(d)} icon={<RotateCcw className="size-3.5" aria-hidden />}>
                되돌리기
              </Button>
            </div>
            <p className="text-[13px] text-stone-500">
              예정일 {formatDate(d.dueDate, false)}
              {r.nextDueDate && ` · 다음 예정일 ${formatDate(r.nextDueDate, false)}`}
            </p>
            {r.note && <p className="mt-0.5 whitespace-pre-line text-sm text-stone-600">메모: {r.note}</p>}
          </li>
        ))}
      </ul>
      {records.length > HISTORY_PREVIEW && (
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll((v) => !v)}>
          {all ? '최근 이력만 보기' : `이력 ${records.length - HISTORY_PREVIEW}건 더 보기`}
        </Button>
      )}
    </div>
  )
}

/** 모바일·태블릿(한 줄 배치)에서 긴 상세 화면의 구역으로 바로 가는 버튼 (INFORMATION_ARCHITECTURE: 섹션 칩) */
const JUMPS = [
  ['purchase', '구매'],
  ['return', '반품'],
  ['warranty', '보증·수리'],
  ['files', '첨부'],
  ['maintenance', '유지보수'],
  ['timeline', '타임라인'],
] as const

/** 고정된 머리 영역(상단 바·체험 배너) 아래로 구역의 제목이 오게 스크롤하고, 그 구역으로 초점을 옮긴다 */
function jumpToSection(id: string): void {
  const target = document.getElementById(id)
  if (!target) return
  const stickyBottom = Math.max(0, ...Array.from(document.querySelectorAll<HTMLElement>('[data-sticky]'), (e) => e.getBoundingClientRect().bottom))
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: window.scrollY + target.getBoundingClientRect().top - stickyBottom - 12, behavior: reduce ? 'auto' : 'smooth' })
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
}

function SectionJumps() {
  return (
    <nav aria-label="구역 바로가기" className="mb-5 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:hidden" data-testid="section-jumps">
      {JUMPS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => jumpToSection(id)}
          className="h-11 rounded-xl border border-line bg-white px-2 text-sm font-semibold text-stone-700 outline-none hover:bg-stone-50 focus-visible:ring-4 focus-visible:ring-brand-100"
        >
          {label}
        </button>
      ))}
    </nav>
  )
}

export function ProductDetailPage({ productId }: { productId: string }) {
  const snap = useSnapshot()
  const { run, today } = useWorkspace()
  const detail = useMemo(() => getProductDetail(snap, productId), [snap, productId])
  const cases = useMemo(() => {
    const mine = (i: CaseItem) => i.product.id === productId
    const open = openCases(snap, today).filter(mine)
    return { open, all: [...open, ...closedCases(snap, today).filter(mine)] }
  }, [snap, today, productId])
  const [newestFirst, toggleOrder] = useTimelineOrder()

  const actions = useDeadlineActions()
  const caseActions = useCaseActions()
  const files = useAttachmentActions()
  const renderExtra = useTimelineExtra({
    showCaseLink: true,
    onEdit: caseActions.editRecord,
    onDelete: (e) => void caseActions.removeRecord(e),
    onOpenAttachment: files.open,
  })
  const caseMap = useMemo(() => new Map(snap.cases.map((c) => [c.id, c])), [snap.cases])
  const history = useMemo(() => maintenanceHistory(snap, productId), [snap, productId])

  if (!detail) return <NotFoundPage message="이 물건을 찾을 수 없습니다. 삭제되었거나 다른 탭에서 삭제되었을 수 있습니다." />
  const { product, timeline, deadlines, attachments } = detail
  const returnCases = cases.all.filter((i) => RETURN_SIDE_TYPES.includes(i.serviceCase.type))
  const repairCases = cases.all.filter((i) => !RETURN_SIDE_TYPES.includes(i.serviceCase.type))
  const items = newestFirst ? [...timeline].reverse() : timeline
  const returns = deadlines.filter((d) => d.type === 'RETURN_DEADLINE').sort(byDue)
  const warranties = deadlines.filter((d) => d.type === 'WARRANTY_END').sort(byDue)
  const reminders = deadlines.filter((d) => d.type === 'CUSTOM_REMINDER').sort(byDue)
  const maintenance = deadlines.filter((d) => d.type === 'MAINTENANCE' && d.status === 'OPEN').sort(byDue)
  const warranty = warrantyOf(deadlines, today)
  // 30일 안에 챙길 일만 위에 모아 보여 준다 (먼 보증 만료는 보증 기간 칸과 머리글 배지로 충분). 사용하지 않는 물건은 생략
  const inactive = !isActiveProduct(product)
  const nextTasks = inactive
    ? []
    : deadlines
        .filter((d) => d.status === 'OPEN')
        .map((d) => ({ deadline: d, product, urgency: urgencyOf(d, today), daysLeft: daysLeft(d, today) }))
        .filter((t) => t.daysLeft <= UPCOMING_DAYS)
        .sort(compareTasks)
        .slice(0, 3)
  const nextUrgent = nextTasks.some(isUrgent)
  // 진행 중인 관리 건은 물건 상태와 관계없이 보여 준다 (환불 대기처럼 끝나지 않은 일, DEC-34)
  const nextCases = cases.open.slice(0, 2)

  const remove = async () => {
    const s = summarizeProductDeletion(snap, product.id)
    const linked = [
      s.deadlines && `일정 ${s.deadlines}개`,
      s.cases && `수리·교환 기록 ${s.cases}개`,
      s.attachments && `첨부 파일 ${s.attachments}개(${formatBytes(s.fileBytes)})`,
      s.events && `타임라인 기록 ${s.events}개`,
    ].filter(Boolean)
    const ok = await askConfirm({
      title: '물건을 삭제할까요?',
      danger: true,
      confirmLabel: '삭제',
      message: (
        <>
          <p>
            <strong>{product.name}</strong>과(와) 연결된 모든 기록이 함께 삭제됩니다. 삭제한 뒤에는 되돌릴 수 없습니다.
          </p>
          {linked.length > 0 && (
            <ul className="list-disc rounded-xl bg-red-50 py-2 pl-8 pr-3 text-sm text-red-800">
              {linked.map((l) => (
                <li key={l as string}>{l}</li>
              ))}
            </ul>
          )}
          {FEATURES.backup && <p className="text-sm text-stone-500">필요하면 먼저 설정·데이터에서 백업 파일을 만들어 두세요.</p>}
        </>
      ),
    })
    if (!ok) return
    const r = await run((ctx) => deleteProduct(ctx, product.id), { success: `'${product.name}'${josa(product.name, '을/를')} 삭제했습니다` })
    if (r.ok) navigate({ name: 'products' }, { replace: true })
  }


  return (
    <>
      <nav className="mb-3 text-sm text-stone-500" aria-label="위치">
        <a href="#/products" className="tap hover:text-ink hover:underline">
          내 물건
        </a>
        <span className="mx-1.5" aria-hidden>
          ›
        </span>
        <span className="text-stone-700">{product.name}</span>
      </nav>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <CategoryIcon category={product.category} className="size-6" />
          </span>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold tracking-tight sm:text-[28px]" data-testid="product-name">
              {product.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-stone-600">
              <span>{[CATEGORY_LABEL[product.category], product.brand, product.modelName].filter(Boolean).join(' · ')}</span>
              <Badge tone={product.status === 'IN_USE' ? 'brand' : 'gray'}>{PRODUCT_STATUS_LABEL[product.status]}</Badge>
              <span data-testid="warranty-badge">
                <WarrantyBadge info={warranty} />
              </span>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <LinkButton href={`#/products/${encodeURIComponent(product.id)}/edit`} icon={<Pencil className="size-4" aria-hidden />}>
            수정
          </LinkButton>
          <Button variant="danger" onClick={() => void remove()} icon={<Trash2 className="size-4" aria-hidden />}>
            삭제
          </Button>
        </div>
      </div>

      <SectionJumps />

      {inactive && (
        <p className="mb-5 flex items-start gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm text-stone-600">
          <PackageX className="mt-0.5 size-4 shrink-0 text-stone-400" aria-hidden />
          {PRODUCT_STATUS_LABEL[product.status]} 상태라 이 물건의 일정은 대시보드·관리 센터에 표시하지 않습니다. 기록은 그대로 남아 있습니다.
        </p>
      )}

      {(nextTasks.length > 0 || nextCases.length > 0) && (
        <section
          className={`mb-5 rounded-2xl border px-5 py-4 ${nextUrgent ? 'border-amber-200 bg-amber-50/50' : 'border-line bg-white'}`}
          aria-label="다음 할 일"
          data-testid="next-tasks"
        >
          <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-stone-700">
            <CalendarClock className={`size-4 ${nextUrgent ? 'text-amber-700' : 'text-brand-600'}`} aria-hidden />
            다음 할 일
          </h2>
          <ul className="space-y-1.5">
            {nextTasks.map((t) => (
              <li key={t.deadline.id} className="flex flex-wrap items-center gap-2 text-[15px]">
                <TypeBadge type={t.deadline.type} />
                {(t.deadline.type === 'CUSTOM_REMINDER' || t.deadline.type === 'MAINTENANCE') && <span className="font-semibold">{t.deadline.title}</span>}
                <span className="tabular-nums">{formatDate(t.deadline.dueDate)}</span>
                <DueBadge deadline={t.deadline} today={today} />
              </li>
            ))}
            {nextCases.map((i) => (
              <li key={i.serviceCase.id} className="flex flex-wrap items-center gap-2 text-[15px]" data-testid="next-case">
                <CaseTypeBadge type={i.serviceCase.type} />
                <a href={caseHref(i.serviceCase.id)} className="tap font-semibold hover:text-brand-700 hover:underline">
                  {i.serviceCase.title}
                </a>
                <CaseStatusBadge status={i.serviceCase.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 모바일은 한 줄로 설계서 순서(구매·반품·보증·첨부·유지보수·기본 정보·타임라인), PC는 왼쪽 일정·오른쪽 첨부와 타임라인 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="contents lg:block lg:space-y-5">
          <SectionCard className="order-1" id="purchase" title="구매 정보" icon={<ReceiptText className="size-5 text-brand-600" aria-hidden />}>
            <dl className="divide-y divide-line" data-testid="purchase-info">
              <InfoRow label="구매일">{product.purchaseDate ? formatDate(product.purchaseDate) : <Empty />}</InfoRow>
              <InfoRow label="구매가격">{product.purchasePrice !== null ? formatWon(product.purchasePrice) : <Empty />}</InfoRow>
              <InfoRow label="구매처">{product.purchasePlace || <Empty />}</InfoRow>
            </dl>
          </SectionCard>

          <SectionCard
            className="order-2"
            id="return"
            title="반품 및 교환"
            icon={<RotateCcw className="size-5 text-brand-600" aria-hidden />}
            actions={
              returns.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => actions.create('RETURN_DEADLINE', product.id)} icon={<Plus className="size-4" aria-hidden />}>
                  추가
                </Button>
              )
            }
          >
            {returns.length > 0 ? (
              <ul className="divide-y divide-line" data-testid="return-list">
                {returns.map((d) => (
                  <DeadlineItem key={d.id} deadline={d} today={today} actions={actions} label="반품 마감일" />
                ))}
              </ul>
            ) : (
              <div className="space-y-3">
                <SectionEmpty>판매처의 반품·교환 정책에서 확인한 마감일이 있다면 등록해 두세요. 마감 3일 전부터 대시보드에 알려 드립니다.</SectionEmpty>
                <Button size="sm" onClick={() => actions.create('RETURN_DEADLINE', product.id)} icon={<Plus className="size-4" aria-hidden />}>
                  반품 마감일 추가
                </Button>
              </div>
            )}
            <CaseBlock
              title="반품·교환 진행"
              testId="return-cases"
              items={returnCases}
              productId={product.id}
              actions={caseActions}
              buttons={[
                { type: 'RETURN', label: '반품 신청 기록' },
                { type: 'EXCHANGE', label: '교환 신청 기록' },
              ]}
            />
          </SectionCard>

          <SectionCard
            className="order-3"
            id="warranty"
            title="보증 및 수리"
            icon={<ShieldCheck className="size-5 text-brand-600" aria-hidden />}
            actions={
              warranties.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => actions.create('WARRANTY_END', product.id)} icon={<Plus className="size-4" aria-hidden />}>
                  보증 추가
                </Button>
              )
            }
          >
            {warranties.length > 0 ? (
              <>
                <div className="mb-3">
                  <WarrantyBadge info={warranty} />
                </div>
                <ul className="divide-y divide-line" data-testid="warranty-list">
                  {warranties.map((d) => (
                    <WarrantyItem key={d.id} deadline={d} today={today} actions={actions} />
                  ))}
                </ul>
              </>
            ) : (
              <div className="space-y-3">
                <SectionEmpty>보증서나 제조사 안내에서 확인한 보증 기간을 등록하면 만료 30일 전부터 알려 드립니다.</SectionEmpty>
                <Button size="sm" onClick={() => actions.create('WARRANTY_END', product.id)} icon={<Plus className="size-4" aria-hidden />}>
                  보증 기간 추가
                </Button>
              </div>
            )}
            <CaseBlock
              title="수리·문의 진행"
              testId="repair-cases"
              items={repairCases}
              productId={product.id}
              actions={caseActions}
              buttons={[
                { type: 'REPAIR', label: '수리 접수' },
                { type: 'INQUIRY', label: '문의 기록' },
              ]}
            />
          </SectionCard>

          <SectionCard
            className="order-5"
            id="maintenance"
            title="유지보수 및 할 일"
            icon={<Wrench className="size-5 text-brand-600" aria-hidden />}
            actions={
              <>
                <Button size="sm" variant="ghost" onClick={() => actions.create('MAINTENANCE', product.id)} icon={<Plus className="size-4" aria-hidden />}>
                  유지보수 추가
                </Button>
                <Button size="sm" variant="ghost" onClick={() => actions.create('CUSTOM_REMINDER', product.id)} icon={<Plus className="size-4" aria-hidden />}>
                  할 일 추가
                </Button>
              </>
            }
          >
            <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-stone-700">유지보수 일정</h3>
            {maintenance.length > 0 ? (
              <ul className="divide-y divide-line" data-testid="maintenance-list">
                {maintenance.map((d) => (
                  <DeadlineItem key={d.id} deadline={d} today={today} actions={actions} label={d.title} />
                ))}
              </ul>
            ) : (
              <SectionEmpty>
                {history.length > 0
                  ? '예정된 유지보수가 없습니다. 다음에 할 일이 있으면 [유지보수 추가]로 등록하세요.'
                  : '필터 교체·점검·소모품 교체처럼 주기적으로 할 일을 등록해 두세요. 반복 주기를 정하면 완료할 때 다음 날짜를 제안합니다.'}
              </SectionEmpty>
            )}
            {history.length > 0 && <MaintenanceHistory records={history} today={today} actions={actions} />}
            <div className="mt-4 border-t border-line pt-3">
              <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-stone-700">
                <ListTodo className="size-4 text-stone-500" aria-hidden />
                할 일
              </h3>
              {reminders.length > 0 ? (
                <ul className="divide-y divide-line" data-testid="reminder-list">
                  {reminders.map((d) => (
                    <DeadlineItem key={d.id} deadline={d} today={today} actions={actions} label={d.title} />
                  ))}
                </ul>
              ) : (
                <SectionEmpty>판매자 문의, 서류 챙기기처럼 이 물건과 관련해 챙길 일을 날짜와 함께 적어 두세요.</SectionEmpty>
              )}
            </div>
          </SectionCard>

          <SectionCard className="order-6" title="기본 정보" icon={<Tag className="size-5 text-brand-600" aria-hidden />}>
            <dl className="divide-y divide-line">
              <InfoRow label="제조사">{product.brand || <Empty />}</InfoRow>
              <InfoRow label="모델명">{product.modelName || <Empty />}</InfoRow>
              <InfoRow label="시리얼 번호">{product.serialNumber ? <span className="font-mono text-[14px]">{product.serialNumber}</span> : <Empty />}</InfoRow>
              <InfoRow label="메모">{product.description ? <span className="whitespace-pre-line font-normal">{product.description}</span> : <Empty />}</InfoRow>
              <InfoRow label="등록">{formatTimestamp(product.createdAt)}</InfoRow>
              {product.updatedAt !== product.createdAt && <InfoRow label="마지막 수정">{formatTimestamp(product.updatedAt)}</InfoRow>}
            </dl>
          </SectionCard>
        </div>

        <div className="contents lg:block lg:space-y-5">
          <SectionCard
            className="order-4"
            id="files"
            title="첨부 자료"
            icon={<Paperclip className="size-5 text-brand-600" aria-hidden />}
            description={attachments.length > 0 ? `${attachments.length}개 · ${formatBytes(totalBytes(attachments))}` : undefined}
            actions={
              <Button size="sm" onClick={() => files.upload({ productId: product.id })} icon={<Upload className="size-4" aria-hidden />}>
                파일 추가
              </Button>
            }
          >
            {attachments.length > 0 ? (
              <GroupedAttachmentList attachments={attachments} handlers={files} cases={caseMap} />
            ) : (
              <SectionEmpty>영수증·보증서·제품 사진을 올려 두면 보증·수리 때 바로 찾을 수 있어요. 사진·PDF·문서를 20MB까지 올릴 수 있습니다.</SectionEmpty>
            )}
          </SectionCard>

          <SectionCard
            className="order-7"
            id="timeline"
            title="전체 타임라인"
            icon={<History className="size-5 text-brand-600" aria-hidden />}
            description="구매부터 수정·일정·수리 기록까지 날짜 순서로 보여 줍니다."
            actions={
              <>
                {timeline.length > 1 && (
                  <Button size="sm" variant="ghost" onClick={toggleOrder} icon={<ArrowDownUp className="size-4" aria-hidden />}>
                    {newestFirst ? '최신순' : '오래된순'}
                  </Button>
                )}
                <Button size="sm" onClick={() => caseActions.addRecord({ productId: product.id })} icon={<Flag className="size-4" aria-hidden />}>
                  사건 기록
                </Button>
              </>
            }
          >
            <Timeline items={items} renderExtra={renderExtra} emptyText="구매일을 입력하면 구매 기록부터 시작합니다. 고장·분실처럼 이 물건에 일어난 일은 [사건 기록]으로 남기세요." />
          </SectionCard>
        </div>
      </div>
      {actions.dialogs}
      {caseActions.dialogs}
      {files.dialogs}
    </>
  )
}
