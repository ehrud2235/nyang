import { ClipboardCheck, ListChecks, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { completedTasks, hiddenInactiveCount, openTasks, taskGroupOf, type TaskGroup, type TaskItem } from '../../domain/deadlines'
import { DEADLINE_TYPE_LABEL } from '../../domain/labels'
import { normalize } from '../../domain/search'
import { DEADLINE_TYPES, type DeadlineType } from '../../domain/types'
import { resolutionNoteOf } from '../../services/deadlineService'
import { Button, LinkButton } from '../components/Button'
import { TaskRow } from '../components/deadlines'
import { EmptyState, PageHeader } from '../components/display'
import { useDeadlineActions } from '../dialogs/deadlineDialogs'

const GROUPS: { key: TaskGroup; label: string; tone: string }[] = [
  { key: 'OVERDUE', label: '기한 지남', tone: 'text-red-700' },
  { key: 'TODAY', label: '오늘', tone: 'text-amber-800' },
  { key: 'WEEK', label: '7일 이내', tone: 'text-amber-800' },
  { key: 'MONTH', label: '30일 이내', tone: 'text-stone-700' },
  { key: 'LATER', label: '나중', tone: 'text-stone-500' },
]

type Tab = 'open' | 'done'

function matches(item: TaskItem, terms: string[]): boolean {
  if (terms.length === 0) return true
  const d = item.deadline
  const hay = normalize([d.title, d.note, d.provider, item.product.name, DEADLINE_TYPE_LABEL[d.type]].join(' '))
  return terms.every((t) => hay.includes(t))
}

export function TasksPage() {
  const snap = useSnapshot()
  const { today } = useWorkspace()
  const actions = useDeadlineActions()
  const [tab, setTab] = useState<Tab>('open')
  const [type, setType] = useState<DeadlineType | 'ALL'>('ALL')
  const [text, setText] = useState('')

  const open = useMemo(() => openTasks(snap, today), [snap, today])
  const done = useMemo(() => completedTasks(snap, today), [snap, today])
  const hidden = useMemo(() => hiddenInactiveCount(snap), [snap])
  const terms = normalize(text).split(' ').filter(Boolean)
  const source = tab === 'open' ? open : done
  const list = source.filter((t) => (type === 'ALL' || t.deadline.type === type) && matches(t, terms))
  const presentTypes = DEADLINE_TYPES.filter((t) => t !== 'MAINTENANCE' || source.some((x) => x.deadline.type === t))
  const filtered = type !== 'ALL' || terms.length > 0
  const resetFilters = () => {
    setType('ALL')
    setText('')
  }

  if (snap.products.length === 0) {
    return (
      <>
        <PageHeader title="관리 센터" />
        <EmptyState
          icon={<ListChecks className="size-6" aria-hidden />}
          title="먼저 물건을 등록하세요"
          actions={
            <LinkButton href="#/products/new" variant="primary" icon={<Plus className="size-4" aria-hidden />}>
              물건 등록하기
            </LinkButton>
          }
        >
          물건마다 반품 마감일·보증 기간·할 일을 등록하면 이곳에서 한꺼번에 처리할 수 있습니다.
        </EmptyState>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="관리 센터"
        subtitle="반품 마감·보증 만료·할 일을 한곳에서 처리합니다."
        actions={
          <Button variant="primary" onClick={() => actions.create('CUSTOM_REMINDER')} icon={<Plus className="size-4" aria-hidden />}>
            할 일 추가
          </Button>
        }
      />

      <div className="mb-4 flex gap-1 rounded-xl border border-line bg-white p-1" role="tablist" aria-label="할 일 구분">
        {(
          [
            ['open', '해야 할 일', open.length],
            ['done', '완료됨', done.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg text-[15px] font-semibold text-stone-500 aria-selected:bg-brand-50 aria-selected:text-brand-700"
          >
            {label}
            <span className="rounded-full bg-stone-100 px-2 text-xs text-stone-600">{count}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="종류">
          {(['ALL', ...presentTypes] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              onClick={() => setType(t)}
              className="h-9 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-stone-600 aria-pressed:border-brand-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700"
            >
              {t === 'ALL' ? '전체' : DEADLINE_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">할 일 검색</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="제목·물건 이름·메모로 검색"
            className="h-10 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
          />
        </label>
      </div>

      {list.length === 0 ? (
        filtered ? (
          <EmptyState icon={<Search className="size-6" aria-hidden />} title="조건에 맞는 일이 없어요" actions={<Button onClick={resetFilters}>필터 초기화</Button>} />
        ) : tab === 'open' ? (
          <EmptyState
            icon={<ClipboardCheck className="size-6" aria-hidden />}
            title="처리할 일이 없어요"
            actions={
              <Button onClick={() => actions.create('CUSTOM_REMINDER')} icon={<Plus className="size-4" aria-hidden />}>
                할 일 추가
              </Button>
            }
          >
            물건 상세에서 반품 마감일·보증 기간을 등록하면 날짜가 다가올 때 이곳과 대시보드에 나타납니다.
          </EmptyState>
        ) : (
          <EmptyState icon={<ClipboardCheck className="size-6" aria-hidden />} title="아직 처리한 일이 없어요">
            완료하거나 건너뛴 일은 이곳에 모입니다. 잘못 처리했다면 되돌릴 수 있습니다.
          </EmptyState>
        )
      ) : tab === 'open' ? (
        <div className="space-y-5" data-testid="open-tasks">
          {GROUPS.map((g) => {
            const items = list.filter((t) => taskGroupOf(t) === g.key)
            if (items.length === 0) return null
            return (
              <section key={g.key} className="rounded-2xl border border-line bg-white px-5 py-2" aria-label={g.label} data-group={g.key}>
                <h2 className={`pt-2 text-sm font-bold ${g.tone}`}>
                  {g.label} <span className="font-normal text-stone-500">{items.length}</span>
                </h2>
                <ul className="divide-y divide-line">
                  {items.map((t) => (
                    <TaskRow key={t.deadline.id} item={t} today={today} actions={actions} />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white px-5" data-testid="done-tasks">
          {list.map((t) => {
            const note = resolutionNoteOf(snap, t.deadline.id)
            return (
              <TaskRow
                key={t.deadline.id}
                item={t}
                today={today}
                actions={actions}
                extra={note ? <p className="mt-1 whitespace-pre-line text-sm text-stone-600">처리 메모: {note}</p> : undefined}
              />
            )
          })}
        </ul>
      )}

      {tab === 'open' && hidden > 0 && <p className="mt-4 text-[13px] text-stone-500">반품 완료·판매·폐기한 물건의 일정 {hidden}개는 표시하지 않습니다.</p>}
      {actions.dialogs}
    </>
  )
}
