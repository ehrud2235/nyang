// PWA 테스트 전용 정적 서버: 빌드 결과(dist)를 내주고, 테스트 중에 끄거나(오프라인) 새 버전 sw.js를 내줄 수 있다.
// 미리보기 서버(5180)는 다른 테스트가 함께 쓰므로 끌 수 없어 따로 띄운다. 주소가 달라 저장소도 따로다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url))

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}

export interface DistServer {
  url: string
  /** 받은 요청 경로 (순서대로) */
  requests: string[]
  /** sw.js 내용을 바꿔서 내준다 (새 버전 흉내). null이면 원래대로 */
  setServiceWorker(transform: ((code: string) => string) | null): void
  /** 서버를 끄고 열린 연결도 끊는다. 여러 번 불러도 된다. */
  stop(): Promise<void>
}

export async function serveDist(): Promise<DistServer> {
  let transform: ((code: string) => string) | null = null
  let stopped = false
  const requests: string[] = []
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
    requests.push(path)
    const file = resolve(DIST, path === '/' ? 'index.html' : `.${path}`)
    if (!file.startsWith(DIST) && `${file}${sep}` !== DIST) {
      res.writeHead(404).end()
      return
    }
    readFile(file).then(
      (data) => {
        const body = path === '/sw.js' && transform ? transform(data.toString('utf8')) : data
        res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
        res.end(body)
      },
      () => res.writeHead(404).end(),
    )
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    setServiceWorker(next) {
      transform = next
    },
    async stop() {
      if (stopped) return
      stopped = true
      server.closeAllConnections()
      await new Promise<void>((done) => server.close(() => done()))
    },
  }
}

/** 새 버전 흉내: 서비스워커 버전 문자열만 바꾼다 (같은 파일을 새 캐시에 다시 저장한다) */
export const nextVersion = (suffix: string) => (code: string) => code.replace(/const VERSION = "([^"]+)"/, `const VERSION = "$1-${suffix}"`)
