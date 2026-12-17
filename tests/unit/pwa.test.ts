import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Script, runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEV_UNREGISTER_SW, buildVersion, precacheEntries, renderServiceWorker, type PrecacheEntry } from '../../build/pwa'

const TEMPLATE = readFileSync(new URL('../../build/sw-template.js', import.meta.url), 'utf8')
const SCOPE = 'https://app.test/afterbuy/'

// ---------------------------------------------------------------------------
// 서비스워커 실행 환경 흉내: Cache Storage, 네트워크, self
// ---------------------------------------------------------------------------

const keyOf = (key: string | Request) => (typeof key === 'string' ? key : key.url)

class FakeCache {
  readonly entries = new Map<string, Response>()
  async put(key: string | Request, response: Response) {
    this.entries.set(keyOf(key), response)
  }
  async match(key: string | Request) {
    return this.entries.get(keyOf(key))?.clone()
  }
}

class FakeCacheStorage {
  readonly stores = new Map<string, FakeCache>()
  async open(name: string) {
    let cache = this.stores.get(name)
    if (!cache) {
      cache = new FakeCache()
      this.stores.set(name, cache)
    }
    return cache
  }
  async keys() {
    return [...this.stores.keys()]
  }
  async delete(name: string) {
    return this.stores.delete(name)
  }
  async match(key: string | Request) {
    for (const cache of this.stores.values()) {
      const hit = await cache.match(key)
      if (hit) return hit
    }
    return undefined
  }
}

type Listener = (event: Record<string, unknown>) => void

/** 서버 파일: 범위 기준 경로 → 내용. ''는 index.html로 답한다. */
function makeNetwork(files: Record<string, string>, options: { offline?: () => boolean } = {}) {
  return vi.fn(async (request: Request | { url: string }) => {
    if (options.offline?.()) throw new TypeError('Failed to fetch')
    const url = new URL(request.url)
    const path = url.pathname.startsWith(new URL(SCOPE).pathname) ? url.pathname.slice(new URL(SCOPE).pathname.length) : null
    const body = path === null ? undefined : files[path === '' ? 'index.html' : path]
    return body === undefined ? new Response('없음', { status: 404 }) : new Response(body, { status: 200 })
  })
}

function loadWorker(code: string, network: ReturnType<typeof makeNetwork>, caches = new FakeCacheStorage()) {
  const listeners: Record<string, Listener> = {}
  const self = {
    registration: { scope: SCOPE, unregister: vi.fn(async () => true) },
    location: new URL('sw.js', SCOPE),
    clients: { claim: vi.fn(async () => {}), matchAll: vi.fn(async () => [] as unknown[]) },
    skipWaiting: vi.fn(async () => {}),
    addEventListener: (type: string, fn: Listener) => {
      listeners[type] = fn
    },
  }
  runInNewContext(code, { self, caches, fetch: network, Request, Response, URL })
  const extendable = async (type: string, extra: Record<string, unknown> = {}) => {
    const pending: Promise<unknown>[] = []
    listeners[type]({ waitUntil: (p: Promise<unknown>) => pending.push(Promise.resolve(p)), ...extra })
    await Promise.all(pending)
  }
  /** fetch 이벤트를 보내고, 서비스워커가 답하면 그 응답을, 맡지 않으면 undefined를 돌려준다 */
  const request = (url: string, init: { mode?: string; method?: string } = {}) => {
    let response: Promise<Response> | undefined
    listeners.fetch({
      request: { url, method: init.method ?? 'GET', mode: init.mode ?? 'cors' },
      respondWith: (p: Promise<Response>) => {
        response = Promise.resolve(p)
      },
    })
    return response
  }
  return { self, caches, network, listeners, install: () => extendable('install'), activate: () => extendable('activate'), request }
}

// ---------------------------------------------------------------------------
// 빌드 결과(가짜 dist 폴더)
// ---------------------------------------------------------------------------

let dirs: string[] = []
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
  dirs = []
})

function makeDist(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'afterbuy-dist-'))
  dirs.push(dir)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  return dir
}

const V1_FILES = {
  'index.html': '<html>v1</html>',
  'assets/index-a1.js': 'console.log("v1")',
  'assets/demoService-d1.js': 'export const demo = 1',
  'assets/index-c1.css': 'body{}',
  'favicon.svg': '<svg/>',
  'manifest.webmanifest': '{}',
  'icons/icon-192.png': 'png',
}

function buildWorker(files: Record<string, string>, template = TEMPLATE) {
  return renderServiceWorker(template, precacheEntries(makeDist(files)))
}

describe('UT-PWA-01 미리 저장 목록과 버전 (빌드)', () => {
  it('빌드 폴더의 파일을 경로 순으로 모으고 서비스워커·소스맵·운영체제 파일은 뺀다', () => {
    const dir = makeDist({ ...V1_FILES, 'sw.js': 'old', 'assets/index-a1.js.map': '{}', '.DS_Store': 'x', 'icons/Thumbs.db': 'x' })
    const entries = precacheEntries(dir)
    expect(entries.map((e) => e.path)).toEqual([
      'assets/demoService-d1.js',
      'assets/index-a1.js',
      'assets/index-c1.css',
      'favicon.svg',
      'icons/icon-192.png',
      'index.html',
      'manifest.webmanifest',
    ])
    expect(entries.find((e) => e.path === 'index.html')).toMatchObject({ bytes: 15, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })
  })

  it('index.html 자리에는 시작 주소("")를 넣고, 자리 표시를 모두 채운다', () => {
    const sw = buildWorker(V1_FILES)
    expect(sw.urls).toEqual(['', 'assets/demoService-d1.js', 'assets/index-a1.js', 'assets/index-c1.css', 'favicon.svg', 'icons/icon-192.png', 'manifest.webmanifest'])
    expect(sw.version).toMatch(/^[0-9a-f]{12}$/)
    expect(sw.code).not.toContain('__AFTERBUY_')
    expect(sw.code).toContain(`const VERSION = "${sw.version}"`)
    expect(() => new Script(sw.code)).not.toThrow()
  })

  it('버전은 내용으로 정한다: 같으면 같고, 파일 하나나 틀이 바뀌면 달라진다', () => {
    const base = buildWorker(V1_FILES).version
    expect(buildWorker({ ...V1_FILES }).version).toBe(base)
    expect(buildWorker({ ...V1_FILES, 'assets/index-a1.js': 'console.log("v1!")' }).version).not.toBe(base)
    expect(buildWorker({ ...V1_FILES, 'icons/icon-512.png': 'png' }).version).not.toBe(base)
    expect(buildWorker(V1_FILES, `${TEMPLATE}\n// 바뀐 틀`).version).not.toBe(base)
    const entries: PrecacheEntry[] = [{ path: 'index.html', sha256: 'a', bytes: 1 }]
    expect(buildVersion('t', entries)).toBe(buildVersion('t', [...entries]))
  })

  it('틀에 자리가 없거나 index.html이 없으면 빌드를 멈춘다', () => {
    const entries = precacheEntries(makeDist(V1_FILES))
    expect(() => renderServiceWorker('const VERSION = 1', entries)).toThrow('자리')
    expect(() => renderServiceWorker(TEMPLATE, entries.filter((e) => e.path !== 'index.html'))).toThrow('index.html')
  })
})

describe('UT-PWA-02 설치: 이 버전 파일 전체를 미리 저장', () => {
  it('모든 파일을 HTTP 캐시를 거치지 않고 받아 버전 캐시에 저장한다', async () => {
    const sw = buildWorker(V1_FILES)
    const worker = loadWorker(sw.code, makeNetwork(V1_FILES))
    await worker.install()
    expect(worker.network).toHaveBeenCalledTimes(sw.urls.length)
    for (const [request] of worker.network.mock.calls) expect((request as Request).cache).toBe('reload')
    const cache = worker.caches.stores.get(`afterbuy-app-${sw.version}`)!
    expect([...cache.entries.keys()].sort()).toEqual(sw.urls.map((u) => SCOPE + u).sort())
    expect(await (await cache.match(SCOPE))!.text()).toBe('<html>v1</html>')
    // 설치만으로는 대기 상태를 건너뛰지 않는다(사용자가 [지금 적용]을 눌러야 한다)
    expect(worker.self.skipWaiting).not.toHaveBeenCalled()
  })

  it('파일 하나라도 받지 못하면 설치를 실패시키고 만들던 캐시를 지운다', async () => {
    const sw = buildWorker(V1_FILES)
    const { 'assets/demoService-d1.js': _missing, ...served } = V1_FILES
    const worker = loadWorker(sw.code, makeNetwork(served))
    await expect(Promise.resolve(worker.install())).rejects.toThrow('demoService-d1.js (404)')
    expect(await worker.caches.keys()).toEqual([])
  })

  it('이동(redirect)을 거친 응답은 이동 표시 없는 응답으로 바꿔 저장한다', async () => {
    const sw = buildWorker(V1_FILES)
    const base = makeNetwork(V1_FILES)
    const network = vi.fn(async (request: Request) => {
      const response = await base(request)
      if (request.url === SCOPE) Object.defineProperty(response, 'redirected', { value: true })
      return response
    }) as unknown as ReturnType<typeof makeNetwork>
    const worker = loadWorker(sw.code, network)
    await worker.install()
    const shell = await worker.caches.stores.get(`afterbuy-app-${sw.version}`)!.match(SCOPE)
    expect(shell!.redirected).toBe(false)
    expect(await shell!.text()).toBe('<html>v1</html>')
  })
})

describe('UT-PWA-03 활성화: 지금 버전과 바로 전 버전 캐시만 남김', () => {
  it('v1 → v2 → v3 순서로 적용하면 v1 캐시만 지우고, 다른 앱의 캐시는 건드리지 않는다', async () => {
    const caches = new FakeCacheStorage()
    await caches.open('other-site-cache')
    const versions: string[] = []
    for (const n of [1, 2, 3]) {
      const files = { ...V1_FILES, 'index.html': `<html>v${n}</html>`, [`assets/index-a${n}.js`]: `v${n}` }
      const sw = buildWorker(files)
      versions.push(sw.version)
      const worker = loadWorker(sw.code, makeNetwork(files), caches)
      await worker.install()
      await worker.activate()
      expect(worker.self.clients.claim).toHaveBeenCalledTimes(1)
    }
    const [v1, v2, v3] = versions
    expect(new Set(versions).size).toBe(3)
    expect((await caches.keys()).sort()).toEqual(['afterbuy-meta', `afterbuy-app-${v2}`, `afterbuy-app-${v3}`, 'other-site-cache'].sort())
    expect(await (await (await caches.open('afterbuy-meta')).match(`${SCOPE}__afterbuy__/versions`))!.json()).toEqual({ current: v3, previous: v2 })
    expect(v1).not.toBe(v3)
  })

  it('설치만 되고 적용되지 않은 버전의 캐시는 다음 활성화 때 지운다', async () => {
    const caches = new FakeCacheStorage()
    const v1 = buildWorker(V1_FILES)
    const w1 = loadWorker(v1.code, makeNetwork(V1_FILES), caches)
    await w1.install()
    await w1.activate()
    // 설치 뒤 대기하다 더 새 버전에 밀린 버전
    await (await caches.open('afterbuy-app-skipped')).put(`${SCOPE}index.html`, new Response('x'))
    const files2 = { ...V1_FILES, 'index.html': '<html>v2</html>' }
    const v2 = buildWorker(files2)
    const w2 = loadWorker(v2.code, makeNetwork(files2), caches)
    await w2.install()
    await w2.activate()
    expect((await caches.keys()).sort()).toEqual(['afterbuy-meta', `afterbuy-app-${v1.version}`, `afterbuy-app-${v2.version}`].sort())
  })

  it('같은 버전이 다시 활성화돼도 바로 전 버전 기록은 그대로 둔다', async () => {
    const caches = new FakeCacheStorage()
    const v1 = buildWorker(V1_FILES)
    const files2 = { ...V1_FILES, 'index.html': '<html>v2</html>' }
    const v2 = buildWorker(files2)
    for (const [sw, files] of [
      [v1, V1_FILES],
      [v2, files2],
      [v2, files2],
    ] as const) {
      const worker = loadWorker(sw.code, makeNetwork(files), caches)
      await worker.install()
      await worker.activate()
    }
    expect(await (await (await caches.open('afterbuy-meta')).match(`${SCOPE}__afterbuy__/versions`))!.json()).toEqual({ current: v2.version, previous: v1.version })
    expect(await caches.keys()).toContain(`afterbuy-app-${v1.version}`)
  })
})

describe('UT-PWA-04 요청 처리', () => {
  async function installed(files = V1_FILES, options: { offline?: () => boolean } = {}) {
    const sw = buildWorker(files)
    const worker = loadWorker(sw.code, makeNetwork(files, options))
    await worker.install()
    await worker.activate()
    worker.network.mockClear()
    return { sw, worker }
  }

  it('앱 주소로 이동하면 네트워크를 쓰지 않고 이 버전의 index.html을 준다 (검색어가 붙어도 같다)', async () => {
    const { worker } = await installed()
    for (const url of [SCOPE, `${SCOPE}index.html`, `${SCOPE}?from=home`]) {
      const response = await worker.request(url, { mode: 'navigate' })
      expect(await response!.text()).toBe('<html>v1</html>')
    }
    expect(worker.network).not.toHaveBeenCalled()
  })

  it('미리 저장한 파일은 캐시에서 주고, 범위 밖·다른 출처·GET이 아닌 요청·목록에 없는 파일은 맡지 않는다', async () => {
    const { worker } = await installed()
    expect(await (await worker.request(`${SCOPE}assets/index-a1.js`))!.text()).toBe('console.log("v1")')
    expect(await (await worker.request(`${SCOPE}icons/icon-192.png?v=2`))!.text()).toBe('png')
    expect(worker.network).not.toHaveBeenCalled()
    expect(worker.request(`${SCOPE}icons/icon-192.png`, { mode: 'navigate' })).toBeUndefined()
    expect(worker.request('https://app.test/other/', { mode: 'navigate' })).toBeUndefined()
    expect(worker.request('https://cdn.example/x.js')).toBeUndefined()
    expect(worker.request(`${SCOPE}assets/index-a1.js`, { method: 'POST' })).toBeUndefined()
    expect(worker.request(`${SCOPE}robots.txt`)).toBeUndefined()
  })

  it('assets/ 아래 파일은 전 버전 캐시까지 찾고, 어디에도 없으면 네트워크로 받는다', async () => {
    const caches = new FakeCacheStorage()
    const v1 = loadWorker(buildWorker(V1_FILES).code, makeNetwork(V1_FILES), caches)
    await v1.install()
    await v1.activate()
    const files2 = { ...V1_FILES, 'index.html': '<html>v2</html>', 'assets/demoService-d2.js': 'v2 demo' }
    delete (files2 as Record<string, string>)['assets/demoService-d1.js']
    const v2 = loadWorker(buildWorker(files2).code, makeNetwork(files2), caches)
    await v2.install()
    await v2.activate()
    v2.network.mockClear()
    // 아직 전 버전인 다른 탭이 늦게 부르는 파일
    expect(await (await v2.request(`${SCOPE}assets/demoService-d1.js`))!.text()).toBe('export const demo = 1')
    expect(v2.network).not.toHaveBeenCalled()
    expect((await v2.request(`${SCOPE}assets/unknown-x.js`))!.status).toBe(404)
    expect(v2.network).toHaveBeenCalledTimes(1)
  })

  it('이 버전의 index.html이 캐시에서 지워졌으면 네트워크, 그것도 안 되면 남은 캐시의 index.html을 준다', async () => {
    let offline = false
    const { sw, worker } = await installed(V1_FILES, { offline: () => offline })
    worker.caches.stores.get(`afterbuy-app-${sw.version}`)!.entries.delete(SCOPE)
    expect(await (await worker.request(SCOPE, { mode: 'navigate' }))!.text()).toBe('<html>v1</html>')
    expect(worker.network).toHaveBeenCalledTimes(1)
    offline = true
    await expect(Promise.resolve(worker.request(SCOPE, { mode: 'navigate' }))).rejects.toThrow('Failed to fetch')
    await (await worker.caches.open('afterbuy-app-older')).put(SCOPE, new Response('<html>older</html>'))
    expect(await (await worker.request(SCOPE, { mode: 'navigate' }))!.text()).toBe('<html>older</html>')
  })
})

describe('UT-PWA-05 화면과 주고받는 메시지', () => {
  it('[지금 적용]은 대기를 건너뛰게 하고, 버전을 물으면 답한다', async () => {
    const sw = buildWorker(V1_FILES)
    const worker = loadWorker(sw.code, makeNetwork(V1_FILES))
    worker.listeners.message({ data: { type: 'HELLO' }, ports: [] })
    worker.listeners.message({ data: null, ports: [] })
    expect(worker.self.skipWaiting).not.toHaveBeenCalled()
    worker.listeners.message({ data: { type: 'SKIP_WAITING' }, ports: [] })
    expect(worker.self.skipWaiting).toHaveBeenCalledTimes(1)
    const port = { postMessage: vi.fn() }
    worker.listeners.message({ data: { type: 'GET_VERSION' }, ports: [port] })
    expect(port.postMessage).toHaveBeenCalledWith({ version: sw.version })
    expect(() => worker.listeners.message({ data: { type: 'GET_VERSION' }, ports: [] })).not.toThrow()
  })
})

describe('UT-PWA-06 개발 서버용 해제 서비스워커', () => {
  it('바로 활성화해 앱 캐시만 지우고, 자신을 해제한 뒤 열린 탭을 다시 불러온다', async () => {
    const caches = new FakeCacheStorage()
    for (const name of ['afterbuy-app-v1', 'afterbuy-meta', 'other-site-cache']) await caches.open(name)
    const worker = loadWorker(DEV_UNREGISTER_SW, makeNetwork({}), caches)
    const client = { url: 'http://localhost:5180/#/products', navigate: vi.fn() }
    worker.self.clients.matchAll.mockResolvedValue([client])
    worker.listeners.install({})
    expect(worker.self.skipWaiting).toHaveBeenCalled()
    await worker.activate()
    expect(await caches.keys()).toEqual(['other-site-cache'])
    expect(worker.self.registration.unregister).toHaveBeenCalled()
    expect(client.navigate).toHaveBeenCalledWith('http://localhost:5180/#/products')
  })
})
