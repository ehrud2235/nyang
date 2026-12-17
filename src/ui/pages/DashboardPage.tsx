import { Activity, ArrowRightLeft, CalendarRange, CheckCheck, ClipboardList, FileText, MessageSquarePlus, PackageOpen, Plus, Siren, Sparkles } from 'lucide-react'
import { useMemo } from 'react'
import { FEATURES } from '../../app/features'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { backupStatus } from '../../domain/backup'
import { buildDashboard } from '../../domain/dashboard'
import { dDayLabel, formatDate, localDateOfTimestamp, relativeDayLabel } from '../../domain/dates'
import { summarizeProducts } from '../../domain/deadlines'
import { DEADLINE_TYPE_LABEL } from '../../domain/labels'
import { Button, LinkButton } from '../components/Button'
import { CaseRow } from '../components/cases'
import { TaskRow, WarrantyBadge } from '../components/deadlines'
import { Card, PageHeader, SectionCard } from '../components/display'
import { ProductRow, productHref } from '../components/ProductCard'
import { BackupReminderRow } from '../dialogs/backupDialogs'
import { StartDemoButton } from '../components/demo'
import { useCaseActions } from '../dialogs/caseDialogs'
import { useDeadlineActions } from '../dialogs/deadlineDialogs'

function FirstRun({ offerDemo }: { offerDemo: boolean }) {
  const steps = [
    { n: 1, title: '물건 등록', text: '제품명만 있어도 됩니다. 구매일·가격·구매처는 아는 만큼만.' },
    { n: 2, title: '확인한 날짜 입력', text: '판매처·보증서에서 확인한 반품 마감일과 보증 만료일을 적어 두세요.' },
    { n: 3, title: '대시보드에서 할 일 확인', text: '마감이 다가오거나 지난 일, 진행 중인 수리를 먼저 보여 드립니다.' },
  ]
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <PackageOpen className="size-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-2xl font-bold tracking-tight">첫 물건을 등록해 보세요</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-stone-600">
            최근에 산 물건 하나로 시작하면 충분합니다. 등록하고 나면 이곳에 반품 마감, 보증 만료, 수리 진행 상황이 정리됩니다.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <LinkButton href="#/products/new" variant="primary" icon={<Plus className="size-4" aria-hidden />}>
              첫 물건 등록하기
            </LinkButton>
            {offerDemo && <StartDemoButton />}
          </div>
          {offerDemo && <p className="mt-3 text-[13px] leading-relaxed text-stone-500">샘플은 따로 저장되어 내 기록과 섞이지 않고, 체험을 끝내면 지워집니다.</p>}
        </div>
        <ol className="space-y-3">
          {steps.map((s) => (
            <li key={s.n} className="flex gap-3 rounded-xl bg-stone-50 p-4">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">{s.n}</span>
              <span>
                <span className="block font-bold">{s.title}</span>
                <span className="block text-sm text-stone-600">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  )
}

export function DashboardPage() {
  const snap = useSnapshot()
  const { today, mode } = useWorkspace()
  const d = useMemo(() => buildDashboard(snap, today), [snap, today])
  const summaries = useMemo(() => summarizeProducts(snap, today), [snap, today])
  const actions = useDeadlineActions()
  const caseActions = useCaseActions()
  const hasUrgent = d.urgent.length > 0 || d.draftCases.length > 0
  // 백업 권장: 바뀐 내용이 있고 마지막 백업(없으면 만든 날)에서 14일이 지났을 때 (DEC-59)
  const backup = useMemo(() => backupStatus(snap, today), [snap, today])
  // 체험 공간은 백업하지 않으므로 권하지 않는다 (DEC-66)
  const showBackup = FEATURES.backup && mode === 'real' && backup.due
  const doneCount = d.recentlyDone.length + d.recentlyClosed.length

  return (
    <>
      <PageHeader
        title="오늘 확인할 일"
        subtitle={
          <>
            {formatDate(today)} ·{' '}
            <a href="#/products" className="tap font-semibold text-brand-700 underline-offset-2 hover:underline">
              등록한 물건 {d.totalProducts}개
            </a>
            {d.activeProducts < d.totalProducts && (
              <>
                {' '}
                (
                <a href="#/products?status=ACTIVE" className="tap font-semibold text-brand-700 underline-offset-2 hover:underline">
                  사용·보관 중 {d.activeProducts}개
                </a>
                )
              </>
            )}
          </>
        }
        actions={
          d.totalProducts > 0 && (
            <LinkButton href="#/products/new" variant="primary" icon={<Plus className="size-4" aria-hidden />}>
              물건 등록
            </LinkButton>
          )
        }
      />
      {d.totalProducts === 0 ? (
        <FirstRun offerDemo={FEATURES.demo && mode === 'real'} />
      ) : (
        <div className="space-y-5">
          <SectionCard
            title="지금 처리할 일"
            icon={<Siren className="size-5 text-red-600" aria-hidden />}
            description="기한이 지났거나 곧 다가오는 일입니다. 기한이 지난 일부터 보여 줍니다."
            actions={
              <a href="#/tasks" className="tap text-sm font-semibold text-brand-700 hover:underline">
                관리 센터
              </a>
            }
          >
            {hasUrgent ? (
              <ul className="-my-3 divide-y divide-line" data-testid="urgent-tasks">
                {d.urgent.map((t) => (
                  <TaskRow key={t.deadline.id} item={t} today={today} actions={actions} />
                ))}
                {d.draftCases.map((item) => (
                  <CaseRow
                    key={item.serviceCase.id}
                    item={item}
                    actions={
                      <Button size="sm" variant="subtle" onClick={() => caseActions.changeStatus(item.serviceCase)} icon={<ArrowRightLeft className="size-3.5" aria-hidden />}>
                        상태 변경
                      </Button>
                    }
                  />
                ))}
                {showBackup && <BackupReminderRow status={backup} />}
              </ul>
            ) : (
              <>
                <div className="flex items-start gap-3 rounded-xl bg-emerald-50/60 p-4" data-testid="no-urgent">
                  <Sparkles className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
                  <div className="text-[15px]">
                    <p className="font-semibold">급한 일이 없어요</p>
                    {d.next ? (
                      <p className="mt-0.5 text-sm text-stone-600">
                        다음 일정: {DEADLINE_TYPE_LABEL[d.next.deadline.type]} ·{' '}
                        <a href={productHref(d.next.product.id)} className="tap font-semibold hover:underline">
                          {d.next.product.name}
                        </a>{' '}
                        · {formatDate(d.next.deadline.dueDate)} ({dDayLabel(d.next.daysLeft)})
                      </p>
                    ) : (
                      d.upcoming.length === 0 && (
                        <p className="mt-0.5 text-sm text-stone-600">반품 마감일이나 보증 기간을 등록하면 다가올 때 여기에 알려 드립니다.</p>
                      )
                    )}
                  </div>
                </div>
                {showBackup && (
                  <ul className="mt-3 border-t border-line">
                    <BackupReminderRow status={backup} />
                  </ul>
                )}
              </>
            )}
            {d.hiddenInactive > 0 && (
              <p className="mt-3 text-[13px] text-stone-500">반품 완료·판매·폐기한 물건의 일정 {d.hiddenInactive}개는 표시하지 않습니다.</p>
            )}
          </SectionCard>

          {d.activeCases.length > 0 && (
            <SectionCard
              title="진행 중인 관리 건"
              icon={<ClipboardList className="size-5 text-sky-700" aria-hidden />}
              description="반품·교환·수리처럼 아직 끝나지 않은 일입니다. 기록이 오래된 건부터 보여 줍니다."
            >
              <ul className="-my-3 divide-y divide-line" data-testid="active-cases">
                {d.activeCases.map((item) => (
                  <CaseRow
                    key={item.serviceCase.id}
                    item={item}
                    actions={
                      <>
                        <Button
                          size="sm"
                          variant="subtle"
                          onClick={() => caseActions.addRecord({ productId: item.product.id, caseId: item.serviceCase.id })}
                          icon={<MessageSquarePlus className="size-3.5" aria-hidden />}
                        >
                          기록 추가
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => caseActions.changeStatus(item.serviceCase)} icon={<ArrowRightLeft className="size-3.5" aria-hidden />}>
                          상태 변경
                        </Button>
                      </>
                    }
                  />
                ))}
              </ul>
            </SectionCard>
          )}

          {d.upcoming.length > 0 && (
            <SectionCard title="다가오는 일정" icon={<CalendarRange className="size-5 text-brand-600" aria-hidden />} description="30일 안에 있는 일정입니다.">
              <ul className="-my-3 divide-y divide-line" data-testid="upcoming-tasks">
                {d.upcoming.map((t) => (
                  <TaskRow key={t.deadline.id} item={t} today={today} actions={actions} />
                ))}
              </ul>
            </SectionCard>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <SectionCard title="최근 등록한 물건" icon={<FileText className="size-4 text-stone-400" aria-hidden />} actions={<a href="#/products" className="tap text-sm font-semibold text-brand-700 hover:underline">전체 보기</a>}>
              <div className="-mx-5 -mb-5 divide-y divide-line border-t border-line">
                {d.recentProducts.map((p) => {
                  const w = summaries.get(p.id)?.warranty
                  return <ProductRow key={p.id} product={p} extra={w && <WarrantyBadge info={w} />} />
                })}
              </div>
            </SectionCard>
            <SectionCard title="최근 활동" icon={<Activity className="size-4 text-stone-400" aria-hidden />}>
              <ul className="space-y-3" data-testid="recent-activity">
                {d.recentActivity.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <a href={productHref(e.productId)} className="tap font-semibold hover:text-brand-700">
                        {e.productName}
                      </a>
                      <span className="text-stone-700"> · {e.title}</span>
                      {e.type !== 'PRODUCT_CREATED' && e.description && (
                        <span className="block truncate text-[13px] text-stone-500">{e.description.split('\n').join(' / ')}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-stone-400">{relativeDayLabel(today, localDateOfTimestamp(e.createdAt))}</span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>

          {doneCount > 0 && (
            <details className="group rounded-2xl border border-line bg-white" data-testid="recently-done">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 font-bold">
                <CheckCheck className="size-5 text-emerald-600" aria-hidden />
                완료된 작업
                <span className="text-sm font-normal text-stone-500">최근 {14}일 · {doneCount}개</span>
                <span className="ml-auto text-sm font-semibold text-brand-700 group-open:hidden">펼치기</span>
                <span className="ml-auto hidden text-sm font-semibold text-brand-700 group-open:inline">접기</span>
              </summary>
              <ul className="divide-y divide-line px-5 pb-2">
                {d.recentlyDone.map((t) => (
                  <TaskRow key={t.deadline.id} item={t} today={today} actions={actions} />
                ))}
                {d.recentlyClosed.map((item) => (
                  <CaseRow key={item.serviceCase.id} item={item} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {actions.dialogs}
      {caseActions.dialogs}
    </>
  )
}
