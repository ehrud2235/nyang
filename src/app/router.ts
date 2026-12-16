// 해시 라우터 (DEC-06). 정적 호스팅에서 서버 설정 없이 새로고침·딥링크가 동작한다.
import { useMemo, useSyncExternalStore } from 'react'

export type Route =
  | { name: 'dashboard' }
  | { name: 'products' }
  | { name: 'productNew' }
  | { name: 'product'; id: string }
  | { name: 'productEdit'; id: string }
  | { name: 'case'; id: string }
  | { name: 'tasks' }
  | { name: 'archive' }
  | { name: 'settings' }
  | { name: 'notFound'; path: string }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0] || '/'
  const seg = path
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s)
      } catch {
        return s
      }
    })
  const [a, b, c] = seg
  if (seg.length === 0) return { name: 'dashboard' }
  if (a === 'products') {
    if (seg.length === 1) return { name: 'products' }
    if (seg.length === 2 && b === 'new') return { name: 'productNew' }
    if (seg.length === 2 && b) return { name: 'product', id: b }
    if (seg.length === 3 && b && c === 'edit') return { name: 'productEdit', id: b }
  }
  if (a === 'cases' && seg.length === 2 && b) return { name: 'case', id: b }
  if (seg.length === 1 && (a === 'tasks' || a === 'archive' || a === 'settings')) return { name: a }
  return { name: 'notFound', path }
}

export function toHash(route: Route): string {
  switch (route.name) {
    case 'dashboard':
      return '#/'
    case 'products':
      return '#/products'
    case 'productNew':
      return '#/products/new'
    case 'product':
      return `#/products/${encodeURIComponent(route.id)}`
    case 'productEdit':
      return `#/products/${encodeURIComponent(route.id)}/edit`
    case 'case':
      return `#/cases/${encodeURIComponent(route.id)}`
    case 'tasks':
    case 'archive':
    case 'settings':
      return `#/${route.name}`
    case 'notFound':
      return `#${route.path}`
  }
}

export function navigate(to: Route, options: { replace?: boolean } = {}): void {
  const hash = toHash(to)
  if (options.replace) {
    history.replaceState(history.state, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    window.location.hash = hash
  }
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return useMemo(() => parseHash(hash), [hash])
}
