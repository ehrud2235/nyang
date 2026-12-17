import { FolderArchive, LayoutDashboard, ListChecks, Package, Plus, Settings, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { FEATURES } from '../../app/features'
import type { Route } from '../../app/router'
import { useWorkspace } from '../../app/WorkspaceContext'
import { LinkButton } from '../components/Button'
import { Logo } from '../components/icons'

interface NavItem {
  key: 'dashboard' | 'products' | 'tasks' | 'archive'
  href: string
  label: string
  Icon: LucideIcon
  enabled: boolean
}

const NAV: NavItem[] = [
  { key: 'dashboard', href: '#/', label: '대시보드', Icon: LayoutDashboard, enabled: true },
  { key: 'products', href: '#/products', label: '내 물건', Icon: Package, enabled: true },
  { key: 'tasks', href: '#/tasks', label: '관리 센터', Icon: ListChecks, enabled: FEATURES.tasks },
  { key: 'archive', href: '#/archive', label: '보관함', Icon: FolderArchive, enabled: FEATURES.archive },
]

function activeKey(route: Route): NavItem['key'] | 'settings' | null {
  switch (route.name) {
    case 'dashboard':
      return 'dashboard'
    case 'products':
    case 'product':
    case 'productEdit':
    case 'case':
      return 'products'
    case 'tasks':
      return 'tasks'
    case 'archive':
      return 'archive'
    case 'settings':
      return 'settings'
    default:
      return null
  }
}

/** 메뉴 배지 숫자를 화면 낭독기가 읽을 이름 */
const BADGE_LABEL: Partial<Record<NavItem['key'], string>> = { tasks: '급한 일' }

export function Shell({ route, children, badges = {}, banner }: { route: Route; children: ReactNode; badges?: Partial<Record<NavItem['key'], number>>; banner?: ReactNode }) {
  const { snapshot } = useWorkspace()
  const active = activeKey(route)
  const items = NAV.filter((n) => n.enabled)
  const mobileItems = [...items.slice(0, 2), null, ...items.slice(2)]

  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-white lg:flex">
        <div className="px-5 pb-5 pt-6">
          <Logo />
        </div>
        <div className="px-4">
          <LinkButton href="#/products/new" variant="primary" className="w-full" icon={<Plus className="size-4" aria-hidden />}>
            물건 등록
          </LinkButton>
        </div>
        <nav className="mt-5 flex flex-col gap-1 px-3" aria-label="주 메뉴">
          {items.map(({ key, href, label, Icon }) => (
            <a
              key={key}
              href={href}
              aria-current={active === key ? 'page' : undefined}
              className="flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-stone-600 outline-none hover:bg-stone-100 hover:text-ink focus-visible:ring-4 focus-visible:ring-brand-100 aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-700"
            >
              <Icon className="size-5" aria-hidden />
              <span className="flex-1">{label}</span>
              {!!badges[key] && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white" data-testid={`nav-badge-${key}`}>
                  <span aria-hidden>{badges[key]}</span>
                  <span className="sr-only">{BADGE_LABEL[key]} {badges[key]}개</span>
                </span>
              )}
            </a>
          ))}
        </nav>
        <div className="mt-auto border-t border-line p-3">
          <a
            href="#/settings"
            aria-current={active === 'settings' ? 'page' : undefined}
            className="flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-stone-600 hover:bg-stone-100 aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-700"
          >
            <Settings className="size-5" aria-hidden />
            설정·데이터
          </a>
          <p className="px-3 pt-2 text-xs leading-relaxed text-stone-500">
            {snapshot?.workspace.name} · 이 브라우저에만 저장됨
          </p>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-paper/95 px-4 backdrop-blur lg:hidden" data-sticky>
        <Logo compact />
        <a href="#/settings" className="grid size-11 place-items-center rounded-xl text-stone-600 hover:bg-stone-200/60" aria-label="설정·데이터">
          <Settings className="size-5" />
        </a>
      </header>

      {/* 체험 모드·새 버전 안내: 모바일은 머리글 아래, PC는 화면 맨 위에 고정 */}
      {banner && (
        <div className="sticky top-14 z-20 lg:top-0" data-sticky>
          {banner}
        </div>
      )}
      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-14 lg:pt-8">{children}</main>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="주 메뉴"
      >
        <div className="grid" style={{ gridTemplateColumns: `repeat(${mobileItems.length}, minmax(0, 1fr))` }}>
          {mobileItems.map((item) =>
            item === null ? (
              <a key="add" href="#/products/new" className="flex flex-col items-center justify-center gap-0.5 py-1.5" aria-label="물건 등록">
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-600 text-white shadow-md">
                  <Plus className="size-6" aria-hidden />
                </span>
              </a>
            ) : (
              <a
                key={item.key}
                href={item.href}
                aria-current={active === item.key ? 'page' : undefined}
                className="relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-stone-500 aria-[current=page]:text-brand-700"
              >
                <item.Icon className="size-5" aria-hidden />
                {item.label}
                {!!badges[item.key] && (
                  <span className="absolute right-[22%] top-1.5 min-w-4 rounded-full bg-red-600 px-1 text-[10px] leading-4 text-white" data-testid={`nav-badge-${item.key}`}>
                    <span aria-hidden>{badges[item.key]}</span>
                    <span className="sr-only">{BADGE_LABEL[item.key]} {badges[item.key]}개</span>
                  </span>
                )}
              </a>
            ),
          )}
        </div>
      </nav>
    </div>
  )
}
