// 튜링 고사 온라인 서버: 방(로비) 관리 + 서버 권한 시뮬레이션 + 시점별 정보 필터링
//   npm run dev    → 개발 모드 (Vite 미들웨어, 한 프로세스)
//   npm start      → 배포 모드 (dist/ 정적 파일 서빙). 먼저 npm run build
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { createGame, stepGame, viewFor, publicEvents, applyStudentInput, applyTeacherInput, findSeatByOwner } from '../src/sim/game.js'
import { botTeacherInit } from '../src/sim/botTeacher.js'
import { botCheaterInit } from '../src/sim/botCheater.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DEV = process.argv.includes('--dev')
const PORT = Number(process.env.PORT) || (DEV ? 5173 : 8787)
const HOST = process.env.HOST || '0.0.0.0'

const TICK_MS = 50 // 시뮬레이션·스냅샷 20Hz
const HEARTBEAT_MS = 20000 // 응답 없는 연결 정리
const LOBBY_GRACE_MS = 30000 // 로비에서 끊긴 사람을 기다려 주는 시간 (새로고침 대비)
const SESSION_TTL_MS = 10 * 60 * 1000 // 끊긴 플레이어 기록 보관
const MAX_ROOMS = 200
const MAX_PLAYERS = 12
const MSG_PER_SEC = 90

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

// ---------- HTTP ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

let vite = null
if (DEV) {
  const { createServer } = await import('vite')
  vite = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: { port: PORT + 1 } }, appType: 'spa' })
}

const DIST = path.join(ROOT, 'dist')
const fileCache = new Map() // 경로 → { raw, gz, type }

function loadFile(file) {
  if (fileCache.has(file)) return fileCache.get(file)
  const raw = fs.readFileSync(file)
  const type = MIME[path.extname(file)] || 'application/octet-stream'
  const gz = /text|javascript|json|svg/.test(type) && raw.length > 1024 ? zlib.gzipSync(raw, { level: 9 }) : null
  const entry = { raw, gz, type }
  fileCache.set(file, entry)
  return entry
}

function serveStatic(req, res) {
  let url
  try {
    url = decodeURIComponent((req.url || '/').split('?')[0])
  } catch {
    res.writeHead(400)
    return res.end()
  }
  let file = path.normalize(path.join(DIST, url))
  if (!file.startsWith(DIST)) {
    res.writeHead(403)
    return res.end()
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
  if (!fs.existsSync(file)) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end('dist/ 가 없습니다. 먼저 npm run build 를 실행하세요.')
  }
  const f = loadFile(file)
  const headers = {
    'content-type': f.type,
    // 해시가 붙은 빌드 파일은 영구 캐시, index.html은 매번 확인
    'cache-control': url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  }
  const useGz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '')
  if (f.gz) headers.vary = 'accept-encoding'
  if (useGz) headers['content-encoding'] = 'gzip'
  const body = useGz ? f.gz : f.raw
  headers['content-length'] = body.length
  res.writeHead(200, headers)
  res.end(req.method === 'HEAD' ? undefined : body)
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    let online = 0
    for (const p of players.values()) if (p.connected) online++
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size, online, uptime: Math.round(process.uptime()) }))
  }
  if (vite) vite.middlewares(req, res)
  else serveStatic(req, res)
})

// ---------- 플레이어 / 방 ----------

const rooms = new Map() // 코드 → 방
const players = new Map() // 토큰 → 플레이어 (끊겨도 잠시 보관 → 재접속 시 이어서)
let nextId = 1

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  for (;;) {
    let c = ''
    for (let i = 0; i < 4; i++) c += A[crypto.randomInt(A.length)]
    if (!rooms.has(c)) return c
  }
}

const cleanName = (n) => String(n || '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12) || '익명'

function send(p, msg) {
  if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg))
}

function roomInfo(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    state: room.state,
    settings: room.settings,
    players: [...room.members.values()].map((p) => ({ id: p.id, name: p.name, connected: p.connected })),
  }
}

function broadcastRoom(room) {
  const info = roomInfo(room)
  for (const p of room.members.values()) send(p, { type: 'room', room: info })
}

function connectedMembers(room) {
  return [...room.members.values()].filter((p) => p.connected)
}

function deleteRoom(room) {
  stopGame(room)
  rooms.delete(room.code)
  for (const p of room.members.values()) if (p.room === room) p.room = null
  log(`방 ${room.code} 닫힘`)
}

// 방에서 완전히 빼기 (나가기 버튼, 또는 로비에서 오래 끊김)
function removeFromRoom(p) {
  const room = p.room
  if (!room) return
  clearTimeout(p.removeTimer)
  p.room = null
  if (room.state === 'playing') {
    takeOverByBot(room, p.id)
    room.gone.add(p.id)
  }
  room.members.delete(p.id)
  if (room.state === 'playing') room.members.set(p.id, { id: p.id, name: p.name, connected: false, ghost: true }) // 결과 화면용 이름 유지
  const left = connectedMembers(room)
  if (!left.length) return deleteRoom(room)
  if (room.hostId === p.id) room.hostId = left[0].id
  broadcastRoom(room)
}

function onDisconnect(p) {
  p.connected = false
  p.ws = null
  p.disconnectedAt = Date.now()
  const room = p.room
  if (!room) return
  if (room.state === 'playing') {
    // 게임은 계속된다: 그 자리는 봇이 잠시 맡고, 돌아오면 돌려준다
    takeOverByBot(room, p.id)
    broadcastRoom(room)
  } else {
    broadcastRoom(room)
    clearTimeout(p.removeTimer)
    p.removeTimer = setTimeout(() => {
      if (!p.connected && p.room === room) removeFromRoom(p)
    }, LOBBY_GRACE_MS)
  }
}

// 게임 도중 끊긴 플레이어는 봇이 이어받는다
function takeOverByBot(room, id) {
  const g = room.game
  if (!g || g.phase === 'ended') return
  if (g.teacher.id === id && g.teacher.kind === 'player') {
    g.teacher.kind = 'bot'
    g.teacher.takenOver = true
    g.teacher.bot = botTeacherInit(room.settings.difficulty)
    g.teacher.accuse = null
  }
  const s = findSeatByOwner(g, id)
  if (s && s.kind === 'player') {
    s.kind = 'bot'
    s.takenOver = true
    s.bot = botCheaterInit(room.settings.difficulty)
    s.hold = null
    s.emote = null
  }
}

function restoreFromBot(room, id) {
  const g = room.game
  if (!g || g.phase === 'ended' || room.gone.has(id)) return
  if (g.teacher.id === id && g.teacher.takenOver) {
    g.teacher.kind = 'player'
    g.teacher.takenOver = false
    g.teacher.bot = null
    g.teacher.accuse = null
  }
  const s = findSeatByOwner(g, id)
  if (s && s.takenOver) {
    s.kind = 'player'
    s.takenOver = false
    s.bot = null
    s.hold = null
    s.emote = null
  }
}

function startGame(room) {
  const ps = connectedMembers(room)
  if (!ps.length) return
  const st = room.settings
  let teacherId = st.teacher
  if (teacherId === 'random' || (teacherId !== 'bot' && !ps.some((p) => p.id === teacherId))) {
    teacherId = ps.length >= 2 ? ps[crypto.randomInt(ps.length)].id : 'bot'
  }
  const teacherP = ps.find((p) => p.id === teacherId)
  const humans = ps.filter((p) => p !== teacherP).map((p) => ({ id: p.id, name: p.name, kind: 'player' }))
  for (let i = 0; i < st.extraBots; i++) humans.push({ id: `bot${i}`, name: `봇 ${i + 1}`, kind: 'bot', difficulty: st.difficulty })
  if (!humans.length) humans.push({ id: 'bot0', name: '봇 1', kind: 'bot', difficulty: st.difficulty })
  room.game = createGame({
    humans,
    teacher: teacherP ? { id: teacherP.id, name: teacherP.name, kind: 'player' } : { kind: 'bot', name: '봇 감독관' },
    duration: st.duration,
    difficulty: st.difficulty,
  })
  room.state = 'playing'
  room.lastEv = new Map()
  room.gone = new Set()
  room.endedAt = null
  broadcastRoom(room)
  for (const p of room.members.values()) sendStart(room, p)
  log(`방 ${room.code} 시작: 플레이어 ${ps.length}명, 감독관 ${teacherP ? teacherP.name : '봇'}`)
  let last = Date.now()
  room.timer = setInterval(() => {
    const now = Date.now()
    const dt = Math.min(0.2, (now - last) / 1000)
    last = now
    tick(room, dt)
  }, TICK_MS)
}

function sendStart(room, p) {
  if (!p.connected || !room.game) return
  const viewer = viewerOf(room, p)
  const v = viewFor(room.game, viewer)
  v.role = viewer.role
  // 이전 이벤트는 다시 보내지 않는다
  room.lastEv.set(p.id, room.game.eventSeq)
  send(p, { type: 'start', role: viewer.role, seat: viewer.seat ?? null, view: v })
}

function viewerOf(room, p) {
  const g = room.game
  if (g.teacher.id === p.id) return { role: 'teacher' }
  const s = findSeatByOwner(g, p.id)
  if (s && (s.alive || g.phase === 'ended')) return { role: 'student', seat: s.seat }
  return { role: 'spectator', seat: s ? s.seat : null }
}

function tick(room, dt) {
  const g = room.game
  stepGame(g, dt)
  for (const p of room.members.values()) {
    if (!p.connected) continue
    const viewer = viewerOf(room, p)
    const v = viewFor(g, viewer)
    v.role = viewer.role
    const since = room.lastEv.get(p.id) || 0
    const events = publicEvents(g, since, viewer)
    if (events.length) room.lastEv.set(p.id, events[events.length - 1].id)
    send(p, { type: 'snap', view: v, events })
  }
  if (g.phase === 'ended') {
    if (!room.endedAt) {
      room.endedAt = Date.now()
      log(`방 ${room.code} 종료: ${g.result.winner === 'teacher' ? '감독관' : '학생'} 승리 (${g.result.reason})`)
    } else if (Date.now() - room.endedAt > 2000) {
      stopGame(room)
      room.state = 'ended'
      broadcastRoom(room)
    }
  }
}

function stopGame(room) {
  if (room.timer) clearInterval(room.timer)
  room.timer = null
}

function backToLobby(room) {
  room.state = 'lobby'
  room.game = null
  for (const [id, m] of room.members) {
    if (m.ghost) room.members.delete(id)
    else if (!m.connected) {
      // 게임 중 끊긴 사람은 로비 유예 시간을 다시 준다
      clearTimeout(m.removeTimer)
      m.removeTimer = setTimeout(() => {
        if (!m.connected && m.room === room) removeFromRoom(m)
      }, LOBBY_GRACE_MS)
    }
  }
  broadcastRoom(room)
}

// ---------- WebSocket ----------

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 8 * 1024,
  perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 3 } },
})

server.on('upgrade', (req, socket, head) => {
  if ((req.url || '').split('?')[0] !== '/ws') return socket.destroy()
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
})

wss.on('connection', (ws) => {
  ws.isAlive = true
  ws.player = null
  ws.rate = { t: Date.now(), n: 0 }
  ws.on('pong', () => (ws.isAlive = true))
  ws.on('message', (raw) => {
    const now = Date.now()
    if (now - ws.rate.t > 1000) ws.rate = { t: now, n: 0 }
    if (++ws.rate.n > MSG_PER_SEC) {
      if (ws.rate.n > MSG_PER_SEC * 5) ws.terminate()
      return
    }
    let m
    try {
      m = JSON.parse(raw)
    } catch {
      return
    }
    if (!m || typeof m !== 'object') return
    if (m.type === 'hello') return hello(ws, m)
    if (m.type === 'ping') return ws.send(JSON.stringify({ type: 'pong', t: m.t }))
    if (ws.player) handle(ws.player, m)
  })
  ws.on('close', () => {
    const p = ws.player
    if (p && p.ws === ws) onDisconnect(p)
  })
  ws.on('error', () => {})
})

// 첫 메시지: 새 플레이어 등록 또는 토큰으로 이어하기
function hello(ws, m) {
  if (ws.player) return
  let p = typeof m.token === 'string' ? players.get(m.token) : null
  const resumed = !!p
  if (p) {
    if (p.ws && p.ws !== ws) {
      // 같은 사람이 다른 탭으로 다시 들어옴 → 이전 연결 정리
      const old = p.ws
      old.player = null
      send(p, { type: 'kicked', message: '다른 창에서 같은 자리로 접속해서 이 창은 연결을 끊었습니다.' })
      old.close()
    }
    clearTimeout(p.removeTimer)
  } else {
    p = { id: 'p' + nextId++, token: crypto.randomBytes(16).toString('hex'), name: cleanName(m.name), ws: null, room: null, connected: false }
    players.set(p.token, p)
  }
  p.ws = ws
  p.connected = true
  p.disconnectedAt = null
  ws.player = p
  send(p, { type: 'welcome', id: p.id, token: p.token, resumed: resumed && !!p.room })
  const room = p.room
  if (room) {
    if (room.state === 'playing') restoreFromBot(room, p.id)
    broadcastRoom(room)
    if (room.game && room.state !== 'lobby') sendStart(room, p)
    log(`${p.name} 재접속 (방 ${room.code})`)
  }
}

function handle(p, m) {
  const room = p.room
  switch (m.type) {
    case 'create': {
      if (rooms.size >= MAX_ROOMS) return send(p, { type: 'error', message: '서버에 방이 너무 많습니다. 잠시 후 다시 시도하세요.' })
      if (room) removeFromRoom(p)
      p.name = cleanName(m.name)
      const r = {
        code: makeCode(),
        members: new Map([[p.id, p]]),
        hostId: p.id,
        state: 'lobby',
        settings: { duration: 180, teacher: 'random', extraBots: 0, difficulty: 'normal' },
        game: null,
        timer: null,
        lastEv: new Map(),
        gone: new Set(),
      }
      rooms.set(r.code, r)
      p.room = r
      broadcastRoom(r)
      log(`방 ${r.code} 생성 (${p.name})`)
      break
    }
    case 'join': {
      const r = rooms.get(String(m.code || '').toUpperCase().trim())
      if (!r) return send(p, { type: 'error', message: '그런 방이 없습니다. 코드를 확인하세요.' })
      if (r === room) return broadcastRoom(r)
      if (r.members.size >= MAX_PLAYERS) return send(p, { type: 'error', message: '방이 꽉 찼습니다.' })
      if (room) removeFromRoom(p)
      p.name = cleanName(m.name)
      p.room = r
      r.members.set(p.id, p)
      broadcastRoom(r)
      // 진행 중이면 관전자로 합류
      if (r.game && r.state !== 'lobby') sendStart(r, p)
      break
    }
    case 'leave':
      removeFromRoom(p)
      send(p, { type: 'left' })
      break
    case 'rename':
      p.name = cleanName(m.name)
      if (room) broadcastRoom(room)
      break
    case 'settings': {
      if (!room || room.hostId !== p.id || room.state === 'playing') return
      const s = m.settings || {}
      const st = room.settings
      if ([120, 180, 240].includes(s.duration)) st.duration = s.duration
      if (['easy', 'normal', 'hard'].includes(s.difficulty)) st.difficulty = s.difficulty
      if (Number.isInteger(s.extraBots) && s.extraBots >= 0 && s.extraBots <= 3) st.extraBots = s.extraBots
      if (typeof s.teacher === 'string' && (s.teacher === 'random' || s.teacher === 'bot' || room.members.has(s.teacher))) st.teacher = s.teacher
      broadcastRoom(room)
      break
    }
    case 'start':
      if (!room || room.hostId !== p.id || room.state === 'playing') return
      startGame(room)
      break
    case 'lobby':
      if (!room || room.hostId !== p.id || room.state === 'playing') return
      backToLobby(room)
      break
    case 'input': {
      if (!room || room.state !== 'playing' || !room.game) return
      const g = room.game
      if (m.teacher && typeof m.teacher === 'object' && g.teacher.id === p.id && g.teacher.kind === 'player') {
        const now = Date.now()
        applyTeacherInput(g, m.teacher, (now - (p.lastTI || now - 50)) / 1000)
        p.lastTI = now
      }
      if (m.student && typeof m.student === 'object') {
        const s = findSeatByOwner(g, p.id)
        if (s && s.kind === 'player') applyStudentInput(g, s.seat, m.student)
      }
      break
    }
  }
}

// 응답 없는 연결 정리 + 오래 끊긴 플레이어 기록 삭제
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate()
      continue
    }
    ws.isAlive = false
    ws.ping()
  }
  const now = Date.now()
  // 아무도 접속해 있지 않은 방은 2분 뒤 정리 (게임 중이어도)
  for (const room of rooms.values()) {
    if (connectedMembers(room).length) room.emptySince = null
    else if (!room.emptySince) room.emptySince = now
    else if (now - room.emptySince > 2 * 60 * 1000) deleteRoom(room)
  }
  for (const [token, p] of players) {
    if (!p.connected && p.disconnectedAt && now - p.disconnectedAt > SESSION_TTL_MS) {
      if (p.room) removeFromRoom(p)
      players.delete(token)
    }
  }
}, HEARTBEAT_MS)

function shutdown(sig) {
  log(`${sig} 받음 — 서버 종료`)
  clearInterval(heartbeat)
  for (const ws of wss.clients) {
    try {
      ws.send(JSON.stringify({ type: 'error', message: '서버가 재시작됩니다. 잠시 후 다시 접속하세요.' }))
      ws.close(1012)
    } catch {}
  }
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 3000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

server.listen(PORT, HOST, () => {
  log(`튜링 고사 서버: http://localhost:${PORT}  (${DEV ? '개발' : '배포'} 모드)`)
})
