import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'

/** 빌드 결과에 넣는 서비스워커 파일 이름 (앱이 './sw.js'로 등록한다) */
export const SW_FILE = 'sw.js'
const TEMPLATE_FILE = 'build/sw-template.js'
const VERSION_SLOT = "'__AFTERBUY_VERSION__'"
const PRECACHE_SLOT = '__AFTERBUY_PRECACHE__'
/** 미리 저장하지 않는 파일: 서비스워커 자신, 소스맵, 운영체제가 만드는 파일 */
const SKIP = (path: string) => path === SW_FILE || path.endsWith('.map') || /(^|\/)(\.DS_Store|Thumbs\.db)$/.test(path)

export interface PrecacheEntry {
  /** 빌드 폴더 기준 경로 ('/' 구분) */
  path: string
  sha256: string
  bytes: number
}

function listFiles(dir: string, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
  )
}

/** 빌드 폴더의 파일 목록과 내용 해시 (경로 순) */
export function precacheEntries(outDir: string): PrecacheEntry[] {
  return listFiles(outDir)
    .filter((path) => !SKIP(path))
    .sort()
    .map((path) => {
      const data = readFileSync(join(outDir, path))
      return { path, sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length }
    })
}

/** 서비스워커 틀과 모든 파일 내용으로 정하는 버전. 내용이 같으면 다시 빌드해도 같은 값이라 새 버전 안내가 뜨지 않는다. */
export function buildVersion(template: string, entries: PrecacheEntry[]): string {
  const hash = createHash('sha256').update(template)
  for (const entry of entries) hash.update(`\n${entry.path}\0${entry.sha256}`)
  return hash.digest('hex').slice(0, 12)
}

export interface RenderedServiceWorker {
  code: string
  version: string
  /** 서비스워커 범위 기준 경로. ''(시작 주소)가 index.html 대신 들어간다. */
  urls: string[]
}

export function renderServiceWorker(template: string, entries: PrecacheEntry[]): RenderedServiceWorker {
  if (!template.includes(VERSION_SLOT) || !template.includes(PRECACHE_SLOT)) throw new Error('서비스워커 틀에 버전·파일 목록 자리가 없습니다')
  if (!entries.some((e) => e.path === 'index.html')) throw new Error('빌드 결과에 index.html이 없습니다')
  const version = buildVersion(template, entries)
  const urls = ['', ...entries.map((e) => e.path).filter((p) => p !== 'index.html')]
  const code = template.replace(VERSION_SLOT, JSON.stringify(version)).replace(PRECACHE_SLOT, JSON.stringify(urls))
  return { code, version, urls }
}

/**
 * 개발 서버가 /sw.js 요청에 돌려주는 서비스워커.
 * 개발 서버와 미리보기 서버는 같은 주소를 쓰므로(DEC-17) 미리보기에서 설치된 서비스워커가 개발 화면을 가릴 수 있다.
 * 브라우저가 업데이트를 확인할 때 이 파일을 받아 곧바로 활성화하고, 자신을 해제한 뒤 열린 탭을 다시 불러온다.
 * 지우는 것은 앱 파일 캐시뿐이며 사용자 데이터(IndexedDB)는 건드리지 않는다.
 */
export const DEV_UNREGISTER_SW = `// 산 다음(AFTERBUY) 개발 서버: 미리보기에서 설치된 서비스워커를 해제한다.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith('afterbuy-')).map((name) => caches.delete(name)))
    await self.registration.unregister()
    const windows = await self.clients.matchAll({ type: 'window' })
    for (const client of windows) client.navigate(client.url)
  })())
})
`

/** 빌드할 때 dist/sw.js를 만든다 (DEC-18). 공개 폴더 파일까지 모두 쓰인 뒤 폴더를 읽어 목록을 만든다. */
export function afterbuyPwa(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'afterbuy:pwa',
    configResolved(resolved) {
      config = resolved
    },
    configureServer(server) {
      // 개발 서버는 늘 주소 맨 앞(/)에서 앱을 연다
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== `/${SW_FILE}`) return next()
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(DEV_UNREGISTER_SW)
      })
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      handler(options) {
        const outDir = options.dir ?? resolve(config.root, config.build.outDir)
        const template = readFileSync(resolve(config.root, TEMPLATE_FILE), 'utf8')
        const entries = precacheEntries(outDir)
        const sw = renderServiceWorker(template, entries)
        writeFileSync(join(outDir, SW_FILE), sw.code)
        const kb = entries.reduce((sum, e) => sum + e.bytes, 0) / 1024
        config.logger.info(`서비스워커 ${SW_FILE}: 버전 ${sw.version}, 미리 저장 ${sw.urls.length}개 (${kb.toFixed(1)} kB)`)
      },
    },
  }
}
