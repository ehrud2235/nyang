import { Loader2, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useRoute, type Route } from './app/router'
import { WorkspaceProvider, useWorkspace } from './app/WorkspaceContext'
import { urgentCount } from './domain/dashboard'
import { Button } from './ui/components/Button'
import { ConfirmHost } from './ui/components/Modal'
import { Toaster } from './ui/components/toast'
import { DemoBanner } from './ui/components/demo'
import { UpdateBanner, showUpdateBanner } from './ui/components/pwa'
import { usePwa } from './app/pwa'
import { Shell } from './ui/layout/Shell'
import { FEATURES } from './app/features'
import { ArchivePage } from './ui/pages/ArchivePage'
import { CasePage } from './ui/pages/CasePage'
import { DashboardPage } from './ui/pages/DashboardPage'
import { NotFoundPage } from './ui/pages/NotFoundPage'
import { ProductDetailPage } from './ui/pages/ProductDetailPage'
import { ProductFormPage } from './ui/pages/ProductFormPage'
import { ProductsPage } from './ui/pages/ProductsPage'
import { SettingsPage } from './ui/pages/SettingsPage'
import { TasksPage } from './ui/pages/TasksPage'
import { WelcomePage } from './ui/pages/WelcomePage'

const TITLES: Partial<Record<Route['name'], string>> = {
  dashboard: '대시보드',
  products: '내 물건',
  productNew: '물건 등록',
  productEdit: '물건 수정',
  case: '관리 건',
  tasks: '관리 센터',
  archive: '보관함',
  settings: '설정·데이터',
}

function RouteView({ route }: { route: Route }) {
  switch (route.name) {
    case 'dashboard':
      return <DashboardPage />
    case 'products':
      return <ProductsPage />
    case 'productNew':
      return <ProductFormPage key="new" />
    case 'product':
      return <ProductDetailPage productId={route.id} />
    case 'productEdit':
      return <ProductFormPage key={route.id} productId={route.id} />
    case 'case':
      return <CasePage caseId={route.id} />
    case 'tasks':
      return <TasksPage />
    case 'archive':
      return FEATURES.archive ? <ArchivePage /> : <NotFoundPage />
    case 'settings':
      return <SettingsPage />
    default:
      return <NotFoundPage />
  }
}

function Gate() {
  const { state, reopen, snapshot, today, mode } = useWorkspace()
  const route = useRoute()
  const pwa = usePwa()
  const update = showUpdateBanner(pwa)
  const badges = useMemo(() => (snapshot ? { tasks: urgentCount(snapshot, today) } : {}), [snapshot, today])

  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${TITLES[route.name] ?? '산 다음'} · AFTERBUY`
  }, [route])

  if (state.kind === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center text-stone-500" role="status">
        <span className="flex items-center gap-2">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          불러오는 중…
        </span>
      </div>
    )
  }
  if (state.kind === 'error') {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center" role="alert">
          <TriangleAlert className="mx-auto size-8 text-red-600" aria-hidden />
          <h1 className="mt-3 text-lg font-bold">데이터를 열 수 없습니다</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-stone-600">{state.message}</p>
          <div className="mt-5 flex justify-center gap-2">
            <Button onClick={() => window.location.reload()}>새로고침</Button>
            <Button variant="primary" onClick={() => void reopen()}>
              다시 시도
            </Button>
          </div>
        </div>
      </div>
    )
  }
  if (state.kind === 'onboarding') {
    return (
      <>
        {update && (
          <div className="sticky top-0 z-20" data-sticky>
            <UpdateBanner />
          </div>
        )}
        <WelcomePage />
      </>
    )
  }
  const banner =
    update || mode === 'demo' ? (
      <>
        {update && <UpdateBanner />}
        {mode === 'demo' && <DemoBanner />}
      </>
    ) : undefined
  return (
    <Shell route={route} badges={badges} banner={banner}>
      <RouteView route={route} />
    </Shell>
  )
}

export function App() {
  return (
    <WorkspaceProvider>
      <Gate />
      <ConfirmHost />
      <Toaster />
    </WorkspaceProvider>
  )
}
