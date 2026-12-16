import { Activity, FileText, PackageOpen, Plus } from 'lucide-react'
import { useMemo } from 'react'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { buildDashboard } from '../../domain/dashboard'
import { formatDate, localDateOfTimestamp, relativeDayLabel } from '../../domain/dates'
import { LinkButton } from '../components/Button'
import { Card, PageHeader, SectionCard } from '../components/display'
import { ProductRow, productHref } from '../components/ProductCard'

function FirstRun() {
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
          </div>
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
  const { today } = useWorkspace()
  const d = useMemo(() => buildDashboard(snap), [snap])

  return (
    <>
      <PageHeader
        title="오늘 확인할 일"
        subtitle={
          <>
            {formatDate(today)} · 등록한 물건{' '}
            <a href="#/products" className="font-semibold text-brand-700 underline-offset-2 hover:underline">
              {d.totalProducts}개
            </a>
            {d.activeProducts < d.totalProducts && <> (사용·보관 중 {d.activeProducts}개)</>}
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
        <FirstRun />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <SectionCard title="최근 등록한 물건" icon={<FileText className="size-4 text-stone-400" aria-hidden />} actions={<a href="#/products" className="text-sm font-semibold text-brand-700 hover:underline">전체 보기</a>}>
            <div className="-mx-5 -mb-5 divide-y divide-line border-t border-line">
              {d.recentProducts.map((p) => (
                <ProductRow key={p.id} product={p} />
              ))}
            </div>
          </SectionCard>
          <SectionCard title="최근 활동" icon={<Activity className="size-4 text-stone-400" aria-hidden />}>
            <ul className="space-y-3" data-testid="recent-activity">
              {d.recentActivity.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <a href={productHref(e.productId)} className="font-semibold hover:text-brand-700">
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
      )}
    </>
  )
}
