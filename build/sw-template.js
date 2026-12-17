// 산 다음(AFTERBUY) 서비스워커 틀.
// build/pwa.ts가 빌드할 때 버전과 미리 저장할 파일 목록을 채워 dist/sw.js로 내보낸다 (DEC-18, DEC-67).
//
// - 설치: 이 버전의 파일 전체를 캐시에 미리 저장한다. 하나라도 실패하면 설치하지 않는다(지금 버전이 그대로 동작한다).
// - 새 버전은 대기한다. 사용자가 화면의 [지금 적용]을 누르거나 이 앱의 탭을 모두 닫으면 바뀐다(작성 중인 내용 보호).
// - 앱 주소로 이동(새로고침 포함): 이 버전의 index.html을 캐시에서 준다. 화면과 파일의 버전이 늘 같다.
// - 정적 파일: 캐시에 있으면 캐시, 없으면 네트워크.
// - 활성화: 지금 버전과 바로 전 버전의 캐시만 남긴다. 다른 탭이 아직 전 버전 화면일 수 있어서다.
// - 사용자 데이터(IndexedDB)는 다루지 않는다.
'use strict'

const VERSION = '__AFTERBUY_VERSION__'
/** 범위(scope) 기준 상대 경로. ''는 앱 시작 주소(index.html)다. */
const PRECACHE = __AFTERBUY_PRECACHE__
const CACHE_PREFIX = 'afterbuy-app-'
const CACHE = CACHE_PREFIX + VERSION
const META_CACHE = 'afterbuy-meta'
const META_KEY = '__afterbuy__/versions'
const SHELL = ''

const precached = new Set(PRECACHE)

function absolute(path) {
  return new URL(path, self.registration.scope).href
}

/** 범위 안의 주소면 범위 기준 경로, 아니면 null. 검색어(?)와 해시(#)는 보지 않는다. */
function pathInScope(url) {
  const scope = self.registration.scope
  const href = url.origin + url.pathname
  return href.startsWith(scope) ? href.slice(scope.length) : null
}

/** 이동(redirect)을 거친 응답은 내비게이션에 그대로 쓸 수 없어 새 응답으로 바꿔 저장한다 */
async function withoutRedirect(response) {
  if (!response.redirected) return response
  const body = await response.blob()
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
}

async function precache() {
  const cache = await caches.open(CACHE)
  try {
    await Promise.all(
      PRECACHE.map(async (path) => {
        const response = await fetch(new Request(absolute(path), { cache: 'reload', credentials: 'same-origin' }))
        if (!response.ok) throw new Error(`미리 저장하지 못했습니다: ${path || 'index.html'} (${response.status})`)
        await cache.put(absolute(path), await withoutRedirect(response))
      }),
    )
  } catch (error) {
    await caches.delete(CACHE)
    throw error
  }
}

async function readVersions(meta) {
  const saved = await meta.match(absolute(META_KEY))
  if (!saved) return {}
  try {
    return await saved.json()
  } catch {
    return {}
  }
}

async function activate() {
  const meta = await caches.open(META_CACHE)
  const versions = await readVersions(meta)
  const next = versions.current === VERSION ? versions : { current: VERSION, previous: versions.current || null }
  await meta.put(absolute(META_KEY), new Response(JSON.stringify(next), { headers: { 'content-type': 'application/json' } }))
  const keep = new Set([CACHE])
  if (next.previous) keep.add(CACHE_PREFIX + next.previous)
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && !keep.has(name)).map((name) => caches.delete(name)))
  await self.clients.claim()
}

async function appShell(request) {
  const cached = await (await caches.open(CACHE)).match(absolute(SHELL))
  if (cached) return cached
  try {
    return await fetch(request)
  } catch (error) {
    const older = await caches.match(absolute(SHELL))
    if (older) return older
    throw error
  }
}

async function fromCache(request, path) {
  const key = absolute(path)
  const cached = (await (await caches.open(CACHE)).match(key)) || (await caches.match(key))
  return cached || fetch(request)
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(activate())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = pathInScope(url)
  if (path === null) return
  if (request.mode === 'navigate') {
    if (path === SHELL || path === 'index.html') event.respondWith(appShell(request))
    return
  }
  // assets/ 아래는 전 버전 화면이 늦게 부르는 파일일 수 있어 전 버전 캐시까지 찾아본다
  if (precached.has(path) || path.startsWith('assets/')) event.respondWith(fromCache(request, path))
})

self.addEventListener('message', (event) => {
  const data = event.data || {}
  if (data.type === 'SKIP_WAITING') self.skipWaiting()
  else if (data.type === 'GET_VERSION' && event.ports && event.ports[0]) event.ports[0].postMessage({ version: VERSION })
})
