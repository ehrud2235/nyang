import { useSyncExternalStore } from 'react'

/**
 * 오프라인 사용(서비스워커)과 새 버전 안내 상태 (DEC-18, DEC-67).
 * - 서비스워커는 build/pwa.ts가 빌드할 때 만든 ./sw.js다. 개발 모드에서는 등록하지 않는다.
 * - 새 버전은 설치된 뒤 대기한다. 사용자가 [지금 적용]을 눌러야 이 탭을 새로 불러온다.
 * - 다른 탭에서 적용하면 이 탭은 새로 불러오지 않고 안내만 한다(작성 중인 내용 보호).
 */
export type OfflineStatus =
  | 'checking' // 아직 확인 전
  | 'preparing' // 서비스워커 설치 중: 다음에 열 때부터 오프라인 사용 가능
  | 'ready' // 이 화면이 서비스워커 아래에서 동작: 인터넷 없이 열 수 있음
  | 'unavailable' // 브라우저나 주소(보안 연결 아님) 때문에 쓸 수 없음
  | 'dev' // 개발 모드
  | 'error' // 등록 실패
export type UpdateStatus = 'none' | 'available' | 'appliedElsewhere'
export type UpdateCheck = 'found' | 'none' | 'failed' | 'unavailable'

export interface PwaState {
  offline: OfflineStatus
  update: UpdateStatus
  /** [나중에]를 눌러 이번 화면에서만 숨김 */
  dismissed: boolean
  /** 이 화면을 맡은 서비스워커의 빌드 식별자 */
  build: string | null
  /** 브라우저가 설치 창을 띄울 수 있음 (Chrome·Edge) */
  installable: boolean
  /** 설치한 앱 창으로 실행 중 */
  standalone: boolean
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE

let state: PwaState = { offline: 'checking', update: 'none', dismissed: false, build: null, installable: false, standalone: false }
const listeners = new Set<() => void>()
let registration: ServiceWorkerRegistration | null = null
let applying = false
let installPrompt: InstallPromptEvent | null = null
let lastCheck = 0

function patch(next: Partial<PwaState>) {
  state = { ...state, ...next }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function usePwa(): PwaState {
  return useSyncExternalStore(subscribe, () => state)
}

/** 지금 화면을 맡은 서비스워커에게 빌드 식별자를 묻는다 */
async function readBuild() {
  const controller = navigator.serviceWorker.controller
  if (!controller) return
  const channel = new MessageChannel()
  const reply = new Promise<string | null>((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 3000)
    channel.port1.onmessage = (event: MessageEvent<{ version?: unknown }>) => {
      window.clearTimeout(timer)
      resolve(typeof event.data?.version === 'string' ? event.data.version : null)
    }
  })
  controller.postMessage({ type: 'GET_VERSION' }, [channel.port2])
  const build = await reply
  if (build) patch({ build })
}

function checkNow(reg: ServiceWorkerRegistration) {
  lastCheck = Date.now()
  return reg.update()
}

function track(reg: ServiceWorkerRegistration) {
  registration = reg
  const controlled = !!navigator.serviceWorker.controller
  patch({ offline: controlled ? 'ready' : 'preparing' })
  if (controlled) void readBuild()
  if (reg.waiting && controlled) patch({ update: 'available' })
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing
    worker?.addEventListener('statechange', () => {
      // 처음 설치(이 화면을 맡은 서비스워커가 없음)는 새 버전이 아니다
      if (worker.state === 'installed' && navigator.serviceWorker.controller && state.update === 'none') patch({ update: 'available', dismissed: false })
    })
  })
  // 오래 열어 두는 화면도 새 버전을 알 수 있게 한 시간마다, 다시 볼 때(10분 넘게 지났으면) 확인한다
  lastCheck = Date.now()
  window.setInterval(() => void checkNow(reg).catch(() => {}), HOUR)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * MINUTE) void checkNow(reg).catch(() => {})
  })
}

/** main.tsx에서 한 번 부른다 */
export function startPwa({ production }: { production: boolean }) {
  patch({ standalone: window.matchMedia?.('(display-mode: standalone)').matches ?? false })
  window.addEventListener('beforeinstallprompt', (event) => {
    installPrompt = event as InstallPromptEvent
    patch({ installable: true })
  })
  window.addEventListener('appinstalled', () => {
    installPrompt = null
    patch({ installable: false })
  })

  if (!production) return patch({ offline: 'dev' })
  // 보안 연결(https, localhost)이 아닌 주소에서는 브라우저가 서비스워커를 주지 않는다
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker) return patch({ offline: 'unavailable' })
  const container = navigator.serviceWorker

  let controlled = !!container.controller
  container.addEventListener('controllerchange', () => {
    if (applying) {
      window.location.reload()
      return
    }
    if (controlled) {
      // 다른 탭에서 새 버전을 적용했다. 이 탭은 이전 버전 화면이므로 새로고침을 권한다.
      patch({ update: 'appliedElsewhere', dismissed: false })
      return
    }
    controlled = true
    patch({ offline: 'ready' })
    void readBuild()
  })

  const register = () => {
    container.register('./sw.js').then(track, () => patch({ offline: 'error' }))
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

/** 대기 중인 새 버전을 적용하고 이 탭을 새로 불러온다 */
export function applyUpdate() {
  const waiting = registration?.waiting
  if (!waiting) {
    window.location.reload()
    return
  }
  applying = true
  waiting.postMessage({ type: 'SKIP_WAITING' })
  // 서비스워커가 바뀌었다는 알림이 오지 않아도 잠시 뒤 새로 불러온다
  window.setTimeout(() => window.location.reload(), 4000)
}

export function dismissUpdate() {
  patch({ dismissed: true })
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  const reg = registration
  if (!reg) return 'unavailable'
  try {
    await checkNow(reg)
  } catch {
    return 'failed'
  }
  if (reg.installing || reg.waiting) {
    patch({ dismissed: false })
    return 'found'
  }
  return 'none'
}

/** 브라우저의 앱 설치 창을 띄운다. 설치했으면 true */
export async function promptInstall(): Promise<boolean> {
  const event = installPrompt
  if (!event) return false
  installPrompt = null
  patch({ installable: false })
  await event.prompt()
  const choice = await event.userChoice
  return choice.outcome === 'accepted'
}
