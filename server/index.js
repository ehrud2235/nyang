// 튜링 고사 온라인 서버: 방(로비) 관리 + 서버 권한 시뮬레이션 + 시점별 정보 필터링
//   npm run dev    → 개발 모드 (Vite 미들웨어, 한 프로세스)
//   npm start      → 배포 모드 (dist/ 정적 파일 서빙). 먼저 npm run build
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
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
const TICK_MS = 50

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
function serveStatic(req, res) {
  const url = decodeURIComponent((req.url || '/').split('?')[0])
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
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size }))
  }
  if (vite) vite.middlewares(req, res)
  else serveStatic(req, res)
})

// ---------- 방 ----------

const rooms = new Map()
let nextId = 1

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  for (;;) {
    let c = ''
    for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)]
    if (!rooms.has(c)) return c
  }
}

const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 12) || '익명'

function send(p, msg) {
  if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg))
}

function roomInfo(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    state: room.state,
    settings: room.settings,
    players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, connected: p.connected })),
  }
}

function broadcastRoom(room) {
  const info = roomInfo(room)
  for (const p of room.players.values()) send(p, { type: 'room', room: info })
}

function leaveRoom(p) {
  const room = p.room
  if (!room) return
  p.room = null
  p.connected = false
  if (room.state === 'playing') takeOverByBot(room, p.id) // 결과 화면까지 이름은 남겨둔다
  else room.players.delete(p.id)
  const left = [...room.players.values()].filter((x) => x.connected)
  if (!left.length) {
    stopGame(room)
    rooms.delete(room.code)
    return
  }
  if (room.hostId === p.id) room.hostId = left[0].id
  broadcastRoom(room)
}

// 게임 도중 나간 플레이어는 봇이 이어받는다
function takeOverByBot(room, id) {
  const g = room.game
  if (!g) return
  if (g.teacher.id === id && g.teacher.kind === 'player') {
    g.teacher.kind = 'bot'
    g.teacher.name += ' (봇)'
    g.teacher.bot = botTeacherInit(room.settings.difficulty)
  }
  const s = findSeatByOwner(g, id)
  if (s && s.kind === 'player') {
    s.kind = 'bot'
    s.bot = botCheaterInit(room.settings.difficulty)
    s.hold = null
  }
}

function startGame(room) {
  const players = [...room.players.values()].filter((p) => p.connected)
  if (!players.length) return
  const st = room.settings
  let teacherId = st.teacher
  if (teacherId === 'random' || (teacherId !== 'bot' && !players.some((p) => p.id === teacherId))) {
    teacherId = players.length >= 2 ? players[Math.floor(Math.random() * players.length)].id : 'bot'
  }
  const teacherP = players.find((p) => p.id === teacherId)
  const humans = players.filter((p) => p !== teacherP).map((p) => ({ id: p.id, name: p.name, kind: 'player' }))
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
  room.endedAt = null
  broadcastRoom(room)
  for (const p of room.players.values()) {
    const viewer = viewerOf(room, p)
    send(p, { type: 'start', role: viewer.role, seat: viewer.seat ?? null, view: viewFor(room.game, viewer) })
  }
  let last = Date.now()
  room.timer = setInterval(() => {
    const now = Date.now()
    const dt = Math.min(0.2, (now - last) / 1000)
    last = now
    tick(room, dt)
  }, TICK_MS)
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
  for (const p of room.players.values()) {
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
    if (!room.endedAt) room.endedAt = Date.now()
    else if (Date.now() - room.endedAt > 2000) {
      clearInterval(room.timer)
      room.timer = null
      room.state = 'ended'
      broadcastRoom(room)
    }
  }
}

function stopGame(room) {
  if (room.timer) clearInterval(room.timer)
  room.timer = null
}

// ---------- WebSocket ----------

const wss = new WebSocketServer({ noServer: true })
server.on('upgrade', (req, socket, head) => {
  if ((req.url || '').split('?')[0] !== '/ws') return socket.destroy()
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
})

wss.on('connection', (ws) => {
  const p = { id: 'p' + nextId++, name: '익명', ws, room: null, connected: true }
  send(p, { type: 'welcome', id: p.id })
  ws.on('message', (raw) => {
    let m
    try {
      m = JSON.parse(raw)
    } catch {
      return
    }
    handle(p, m)
  })
  ws.on('close', () => {
    p.connected = false
    leaveRoom(p)
  })
})

function handle(p, m) {
  const room = p.room
  switch (m.type) {
    case 'create': {
      if (room) leaveRoom(p)
      p.name = cleanName(m.name)
      const r = {
        code: makeCode(),
        players: new Map([[p.id, p]]),
        hostId: p.id,
        state: 'lobby',
        settings: { duration: 180, teacher: 'random', extraBots: 0, difficulty: 'normal' },
        game: null,
        timer: null,
      }
      rooms.set(r.code, r)
      p.room = r
      p.connected = true
      broadcastRoom(r)
      break
    }
    case 'join': {
      const r = rooms.get(String(m.code || '').toUpperCase().trim())
      if (!r) return send(p, { type: 'error', message: '그런 방이 없습니다.' })
      if (r.players.size >= 12) return send(p, { type: 'error', message: '방이 꽉 찼습니다.' })
      if (room) leaveRoom(p)
      p.name = cleanName(m.name)
      p.room = r
      p.connected = true
      r.players.set(p.id, p)
      broadcastRoom(r)
      if (r.state === 'playing' && r.game) {
        // 진행 중이면 관전자로 합류
        send(p, { type: 'start', role: 'spectator', seat: null, view: viewFor(r.game, { role: 'spectator' }) })
      }
      break
    }
    case 'leave':
      leaveRoom(p)
      send(p, { type: 'left' })
      break
    case 'settings': {
      if (!room || room.hostId !== p.id || room.state === 'playing') return
      const s = m.settings || {}
      const st = room.settings
      if ([120, 180, 240].includes(s.duration)) st.duration = s.duration
      if (['easy', 'normal', 'hard'].includes(s.difficulty)) st.difficulty = s.difficulty
      if (Number.isInteger(s.extraBots) && s.extraBots >= 0 && s.extraBots <= 3) st.extraBots = s.extraBots
      if (typeof s.teacher === 'string') st.teacher = s.teacher
      broadcastRoom(room)
      break
    }
    case 'start':
      if (!room || room.hostId !== p.id || room.state === 'playing') return
      startGame(room)
      break
    case 'lobby':
      if (!room || room.hostId !== p.id || room.state === 'playing') return
      room.state = 'lobby'
      room.game = null
      for (const [id, x] of room.players) if (!x.connected) room.players.delete(id)
      broadcastRoom(room)
      break
    case 'input': {
      if (!room || room.state !== 'playing' || !room.game) return
      const g = room.game
      if (m.teacher && g.teacher.id === p.id && g.teacher.kind === 'player') {
        const now = Date.now()
        applyTeacherInput(g, m.teacher, (now - (p.lastTI || now - 50)) / 1000)
        p.lastTI = now
      }
      if (m.student) {
        const s = findSeatByOwner(g, p.id)
        if (s && s.kind === 'player') applyStudentInput(g, s.seat, m.student)
      }
      break
    }
  }
}

server.listen(PORT, HOST, () => {
  console.log(`튜링 고사 서버: http://localhost:${PORT}  (${DEV ? '개발' : '배포'} 모드)`)
})
