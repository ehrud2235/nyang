// 온라인 서버 프로토콜 점검. 서버를 켠 상태에서:
//   node scripts/online-test.mjs [ws://localhost:8787/ws]
import WebSocket from 'ws'
import { seatPos } from '../src/sim/constants.js'

const URL = process.argv[2] || 'ws://localhost:8787/ws'
const HTTP = URL.replace(/^ws/, 'http').replace(/\/ws$/, '')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (label, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`)
  if (!ok) failed++
}

function client(name, token = null) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(URL)
    const c = { ws, name, last: {}, snaps: 0, closed: false, all: [], evs: [] }
    c.send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m))
    c.until = async (type, pred = () => true, ms = 3000) => {
      const t0 = Date.now()
      while (Date.now() - t0 < ms) {
        const m = c.all.findLast((x) => x.type === type && pred(x))
        if (m) return m
        await wait(25)
      }
      return null
    }
    ws.on('message', (d) => {
      const m = JSON.parse(d)
      c.last[m.type] = m
      if (m.type === 'snap') {
        c.snaps++
        for (const e of m.events || []) c.evs.push(e)
      } else c.all.push(m)
    })
    ws.on('close', () => (c.closed = true))
    ws.on('error', rej)
    ws.on('open', async () => {
      c.send({ type: 'hello', token, name })
      const w = await c.until('welcome')
      c.id = w.id
      c.token = w.token
      res(c)
    })
  })
}

const A = await client('선생')
const B = await client('철수')
const C = await client('영희')
check('hello → welcome (새 플레이어)', !!(A.id && A.token && !A.last.welcome.resumed))

A.send({ type: 'create', name: '선생' })
const code = (await A.until('room')).room.code
B.send({ type: 'join', code, name: '철수' })
C.send({ type: 'join', code, name: '영희' })
await A.until('room', (m) => m.room.players.length === 3)
check('방 생성 + 참가', A.last.room.room.players.length === 3, `code=${code}`)

C.send({ type: 'start' })
await wait(150)
check('방장이 아니면 시작 불가', A.last.room.room.state === 'lobby')
A.send({ type: 'join', code: 'ZZZZ', name: '선생' })
check('없는 방 참가 → 오류', !!(await A.until('error')))

A.send({ type: 'settings', settings: { teacher: A.id, duration: 120, extraBots: 1 } })
await A.until('room', (m) => m.room.settings.teacher === A.id)
A.send({ type: 'start' })
const sa = await A.until('start')
const sb = await B.until('start')
await C.until('start')
check('역할 배정', sa.role === 'teacher' && sb.role === 'student', `B 자리 ${sb.seat + 1}번`)

await wait(4200) // 카운트다운
const tv = A.last.snap.view
check('감독관 화면에 인간 표시 없음', !tv.students.some((s) => s.alive && 'human' in s))
check('감독관 화면에 시야 밖 학생 가림', tv.students.some((s) => !s.vis), `가려진 학생 ${tv.students.filter((s) => !s.vis).length}명`)
check('학생만 자기 정보(me) 받음', !!B.last.snap.view.me && !tv.me)

B.send({ type: 'input', student: { hold: 'lap' } })
await wait(300)
check('학생 입력 반영', B.last.snap.view.me.pose === 'lap')
check('감독관에게 커닝페이퍼 같은 표시 정보 없음', A.last.snap.view.students.every((s) => !('paper' in s)))
B.send({ type: 'input', student: { hold: null } })

const before = A.last.snap.view.teacher
A.send({ type: 'input', teacher: { x: 6, z: 6, angle: 0 } })
await wait(200)
const after = A.last.snap.view.teacher
check('감독관 순간이동 차단', Math.hypot(after.x - before.x, after.z - before.z) < 0.8)
B.send({ type: 'input', teacher: { angle: 3, accuse: 0 } })
await wait(120)
check('학생이 감독관 조종 불가', A.last.snap.view.teacher.accuse === null)

const s0 = A.snaps
await wait(1000)
check('스냅샷 약 20Hz', A.snaps - s0 >= 15, `${A.snaps - s0}/s`)

// 기습 재난 문자
B.send({ type: 'input', student: { toggle: true } })
A.send({ type: 'input', teacher: { alert: true } })
await wait(1800)
check('시험 초반 10초는 재난 문자 잠금', !A.last.snap.view.alert && A.last.snap.view.teacher.skill.uses === 2)
check('학생이 폰을 진동으로 전환', B.last.snap.view.me.phoneMode === 'vibe')
const elapsed = () => A.last.snap.view.duration - A.last.snap.view.timeLeft
while (elapsed() < 10.3) await wait(100)
B.send({ type: 'input', teacher: { alert: true } })
await wait(200)
check('학생은 재난 문자를 못 보냄', !A.last.snap.view.alert)
A.send({ type: 'input', teacher: { alert: true } })
await wait(300)
const al = A.last.snap.view.alert
check('재난 문자 발송', !!al && A.last.snap.view.teacher.skill.uses === 1)
check('숨긴 폰 수만큼 울림 (AI는 폰 없음)', al && al.phones.length === A.last.snap.view.humansLeft, `울린 폰 ${al?.phones.length}`)
check('폰 위치·자리 번호는 안 보냄 (들리는 크기만)', al && al.phones.every((p) => Object.keys(p).sort().join() === 'mode,vol'))
const alertEv = A.evs.find((e) => e.type === 'alert')
check('재난 문자 이벤트에도 위치 없음', alertEv && !('pings' in alertEv) && !('phones' in alertEv))
check('진동 폰은 진동으로 울림', al && al.phones.some((p) => p.mode === 'vibe'))
check('내 폰은 나한테 크게 들림', Math.max(...B.last.snap.view.alert.phones.map((p) => p.vol)) >= 0.95)
// B는 울리는 폰을 끈다, A(감독관)는 C 자리 쪽으로 걸어간다 → 소리가 커져야 한다
B.send({ type: 'input', student: { toggle: true } })
const loud = () => A.last.snap.view.alert.phones.reduce((v, p) => v + p.vol, 0)
const cSeat = seatPos((await C.until('start')).seat)
const loud0 = loud()
const goTo = async (x, z) => {
  for (let i = 0; i < 40; i++) {
    const T = A.last.snap.view.teacher
    const dx = x - T.x
    const dz = z - T.z
    const d = Math.hypot(dx, dz)
    if (d < 0.15) return
    const k = Math.min(1, 0.22 / d)
    A.send({ type: 'input', teacher: { x: T.x + dx * k, z: T.z + dz * k } })
    await wait(80)
  }
}
const aisleX = cSeat.x + (cSeat.x > 0 ? -1.2 : 1.2)
await goTo(aisleX, -4.4)
await goTo(aisleX, cSeat.z)
const loud1 = loud()
check('감독관이 다가가면 소리가 커짐', loud1 > loud0 + 0.15, `${loud0.toFixed(2)} → ${loud1.toFixed(2)}`)
check('울리는 폰 끄기', B.last.snap.view.me.phoneRinging === false && B.evs.some((e) => e.type === 'phoneOff'))
const mine = (c) => c.evs.filter((e) => e.type === 'myPhone')
check('내 폰이 울렸다는 알림은 본인에게만', mine(B).length === 1 && mine(B)[0].seat === sb.seat && mine(C).length === 1 && mine(A).length === 0)
A.send({ type: 'input', teacher: { alert: true } })
await wait(200)
check('울리는 중엔 다시 못 보냄', A.last.snap.view.teacher.skill.uses === 1)

// 끊겼다가 토큰으로 복귀
const bSeat = sb.seat
B.ws.terminate()
const offline = await A.until('room', (m) => m.room.players.some((p) => p.id === B.id && !p.connected))
check('끊긴 학생 표시', !!offline)
const B2 = await client('철수', B.token)
check('토큰으로 이어하기', B2.id === B.id && B2.last.welcome.resumed === true)
const sb2 = await B2.until('start')
check('같은 자리로 복귀', sb2 && sb2.seat === bSeat && sb2.role === 'student')
B2.send({ type: 'input', student: { hold: 'palm' } })
await wait(300)
check('복귀 후 다시 조작 가능 (봇에게서 돌려받음)', B2.last.snap.view.me.pose === 'palm')
B2.send({ type: 'input', student: { hold: null } })

// 같은 토큰으로 다른 창 접속 → 이전 창은 kicked
const B3 = await client('철수', B.token)
await wait(200)
check('중복 접속 시 이전 창 정리', !!B2.all.find((m) => m.type === 'kicked') && B3.id === B.id)

// 이상한 메시지 / 폭주
A.ws.send('not json')
A.ws.send(JSON.stringify({ type: 'input', teacher: 'x' }))
await wait(100)
check('잘못된 메시지에도 연결 유지', !A.closed)
const spam = await client('스팸')
for (let i = 0; i < 600; i++) spam.ws.send(JSON.stringify({ type: 'rename', name: 'x' + i }))
await wait(400)
check('메시지 폭주 시 연결 끊음', spam.closed)

const h = await (await fetch(HTTP + '/health')).json()
check('/health', h.ok === true, JSON.stringify(h))

for (const c of [A, B3, C]) c.ws.close()
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과')
process.exit(failed ? 1 : 0)
