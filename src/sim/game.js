// 게임 규칙 엔진. 서버(온라인)와 브라우저(혼자 하기)가 같은 코드를 돌린다.
import { SEATS, COLS, EXAM, CHEAT, TEACHER, PHONE, ALERT, ALERT_MSGS, HOLD_POSES, EMOTES, SUS_POSES, seatPos, seatLabel } from './constants.js'
import { shuffle, inCone, dist, clamp, moveCircle, turnToward, wrapAngle, rand, chance } from './geom.js'
import { aiInit, aiStep, poseDuration } from './ai.js'
import { botTeacherInit, botTeacherStep } from './botTeacher.js'
import { botCheaterInit, botCheaterStep } from './botCheater.js'
import { phoneVolume } from './alert.js'

/**
 * opts.humans: [{ id, name, kind: 'player' | 'bot' }]  — AI인 척하는 인간 학생들
 * opts.teacher: { id, name, kind: 'player' | 'bot' }
 */
export function createGame(opts = {}) {
  const duration = opts.duration ?? EXAM.duration
  const passScore = opts.passScore ?? EXAM.passScore
  const difficulty = opts.difficulty ?? 'normal'
  const seats = []
  for (let i = 0; i < SEATS; i++) {
    const p = seatPos(i)
    seats.push({
      seat: i,
      col: p.col,
      row: p.row,
      x: p.x,
      z: p.z,
      pose: 'write',
      poseT: Math.random() * 2,
      poseDur: 0.5 + Math.random() * 4,
      alive: true,
      dead: null, // 'caught' | 'failed' | 'innocent'
      human: false,
      kind: 'ai',
      ownerId: null,
      name: null,
      ai: aiInit(),
      answered: 0,
      answerAcc: Math.random(),
      // 인간 전용
      memory: 0,
      cheatAcc: 0,
      writeAcc: 0,
      sheetLeft: CHEAT.sheetAnswers,
      palmLeft: CHEAT.palmAnswers,
      hold: null,
      emote: null,
      emoteT: 0,
      paper: false,
      phoneMode: 'ring', // 'ring' 소리 | 'vibe' 진동
      toggleT: 0, // >0 이면 폰을 꺼내 만지는 중
      toggleAct: null, // 'mode' 소리↔진동 | 'off' 울리는 폰 끄기
      rx: null, // AI: 예약된 반응 (근처에서 폰이 울릴 때)
      outcome: null,
      bot: null,
      look: 0, // 1 = 지금 선생님 시야 안
    })
  }
  const order = shuffle([...Array(SEATS).keys()])
  ;(opts.humans || []).forEach((h, k) => {
    const s = seats[order[k]]
    s.human = true
    s.kind = h.kind || 'player'
    s.ownerId = h.id
    s.name = h.name || `학생${k + 1}`
    if (s.kind === 'bot') s.bot = botCheaterInit(h.difficulty || difficulty)
  })
  const tk = opts.teacher || { kind: 'bot' }
  const g = {
    t: 0,
    phase: 'countdown',
    countdown: opts.countdown ?? EXAM.countdown,
    duration,
    timeLeft: duration,
    passScore,
    difficulty,
    seats,
    teacher: {
      x: TEACHER.spawn.x,
      z: TEACHER.spawn.z,
      angle: TEACHER.spawn.angle,
      alive: true,
      kind: tk.kind || 'bot',
      id: tk.id ?? null,
      name: tk.name || '감독관',
      accuse: null, // { seat, t }
      catches: 0,
      walking: 0,
      skill: { uses: ALERT.uses, cd: 0 }, // 기습 재난 문자
      wantAlert: false,
      bot: tk.kind === 'bot' || !tk.kind ? botTeacherInit(difficulty) : null,
    },
    alert: null, // { id, t, dur, msg, phones: [{ seat, mode, off }] } — 폰 위치는 서버 안에만
    alertSeq: 0,
    events: [],
    eventSeq: 0,
    result: null,
  }
  return g
}

export function pushEvent(g, type, data = {}) {
  const e = { id: ++g.eventSeq, t: g.t, type, ...data }
  g.events.push(e)
  if (g.events.length > 60) g.events.splice(0, g.events.length - 60)
  return e
}

export function setPose(s, pose, dur = 999) {
  if (s.pose !== pose) {
    s.pose = pose
    s.poseT = 0
    s.cheatAcc = 0
  }
  s.poseDur = dur
}

export function neighborOf(g, s, pose) {
  // lookL = 화면 왼쪽 = col-1, lookR = col+1
  const dc = pose === 'lookL' ? -1 : pose === 'lookR' ? 1 : 0
  if (!dc) return null
  const c = s.col + dc
  if (c < 0 || c >= COLS) return null
  return g.seats[s.row * COLS + c]
}

export function canCopyFrom(s, n) {
  return !!n && n.alive && n.answered > s.answered + s.memory
}

export function humansAlive(g) {
  return g.seats.filter((s) => s.human && s.alive).length
}

export function findSeatByOwner(g, id) {
  return g.seats.find((s) => s.human && s.ownerId === id) || null
}

// ---------- 입력 ----------

export function applyStudentInput(g, seatIdx, input) {
  const s = g.seats[seatIdx]
  if (!s || !s.human || !s.alive) return
  if ('hold' in input) {
    s.hold = HOLD_POSES.includes(input.hold) ? input.hold : null
    if (s.hold) s.emote = null
  }
  if (input.emote && EMOTES.includes(input.emote) && !s.hold) {
    s.emote = input.emote
    s.emoteT = poseDuration(input.emote, 1)
  }
  if (input.toggle === true) startPhoneToggle(g, s)
}

// 폰 만지기: 평소엔 소리↔진동 전환, 재난 문자로 울리는 중이면 끄기. 그동안 폰을 꺼내 봐야 한다 (들키면 끝)
export function startPhoneToggle(g, s) {
  if (g.phase !== 'exam' || !s.alive || s.toggleT > 0) return
  const off = !!ringingPhone(g, s)
  s.toggleAct = off ? 'off' : 'mode'
  s.toggleT = off ? ALERT.silenceTime : PHONE.toggleTime
  s.emote = null
}

export function ringingPhone(g, s) {
  return g.alert ? g.alert.phones.find((p) => p.seat === s.seat && !p.off) || null : null
}

// 플레이어 선생님은 위치/시선을 직접 보낸다 (서버는 속도·충돌만 검증)
export function applyTeacherInput(g, input, dtSince = 0.1) {
  const T = g.teacher
  if (!T.alive || g.phase === 'ended') return
  if (typeof input.x === 'number' && typeof input.z === 'number') {
    const maxStep = TEACHER.speed * Math.max(dtSince, 0.05) * 1.6 + 0.05
    let dx = input.x - T.x
    let dz = input.z - T.z
    const d = Math.hypot(dx, dz)
    if (d > maxStep) {
      dx *= maxStep / d
      dz *= maxStep / d
    }
    const p = moveCircle(T.x, T.z, dx, dz)
    T.walking = Math.hypot(p.x - T.x, p.z - T.z) > 0.002 ? 1 : 0
    T.x = p.x
    T.z = p.z
  }
  if (typeof input.angle === 'number') {
    const maxTurn = TEACHER.turnRate * Math.max(dtSince, 0.05) * 1.6 + 0.05
    T.angle = turnToward(T.angle, wrapAngle(input.angle), maxTurn)
  }
  if ('accuse' in input) setAccuse(g, input.accuse)
  if (input.alert === true) triggerAlert(g)
}

// ---------- 감독관 스킬: 기습 재난 문자 ----------

export function alertReady(g) {
  const T = g.teacher
  return g.phase === 'exam' && T.alive && !g.alert && T.skill.uses > 0 && T.skill.cd <= 0 && g.duration - g.timeLeft >= ALERT.firstAt
}

// 모든 폰에 재난 문자가 온다. AI는 폰이 없으니 조용하고, 숨겨 둔 폰만 울린다.
// 어디서 울리는지는 아무에게도 보내지 않는다 — 각자 위치에서 들리는 크기만 보낸다.
export function triggerAlert(g) {
  if (!alertReady(g)) return false
  const T = g.teacher
  T.skill.uses--
  T.skill.cd = ALERT.cooldown
  const phones = []
  for (const s of g.seats) {
    if (!s.human || !s.alive) continue
    phones.push({ seat: s.seat, mode: s.phoneMode, off: false })
    if (s.ownerId != null) pushEvent(g, 'myPhone', { seat: s.seat, mode: s.phoneMode, private: true })
    // 바로 옆에서 폰이 크게 울리면 AI도 놀라서 고개를 들기도 한다
    if (s.phoneMode === 'ring') {
      for (const o of g.seats) {
        if (o.human || !o.alive || o.rx) continue
        if (dist(o.x, o.z, s.x, s.z) <= ALERT.startle && chance(0.3)) o.rx = { pose: 'lookUp', delay: rand(0.2, 0.8) }
      }
    }
  }
  g.alert = { id: ++g.alertSeq, t: 0, dur: ALERT.dur, msg: Math.floor(Math.random() * ALERT_MSGS.length), phones: shuffle(phones) }
  pushEvent(g, 'alert', { alertId: g.alert.id, msg: g.alert.msg })
  return true
}

export function setAccuse(g, seat) {
  const T = g.teacher
  if (seat === null || seat === undefined || g.phase !== 'exam') {
    T.accuse = null
    return
  }
  if (!T.accuse || T.accuse.seat !== seat) T.accuse = { seat, t: 0 }
}

export function canAccuse(g, seat) {
  const T = g.teacher
  const s = g.seats[seat]
  if (!s || !s.alive || !T.alive || g.phase !== 'exam') return false
  return inCone(T, s.x, s.z) && dist(T.x, T.z, s.x, s.z) <= TEACHER.catchRange
}

// ---------- 진행 ----------

export function stepGame(g, dt) {
  dt = Math.min(dt, 0.1)
  g.t += dt
  if (g.phase === 'ended') return
  const T = g.teacher

  if (g.phase === 'countdown') {
    g.countdown -= dt
    for (const s of g.seats) s.poseT += dt
    if (g.countdown <= 0) {
      g.phase = 'exam'
      pushEvent(g, 'start')
    }
    return
  }

  g.timeLeft = Math.max(0, g.timeLeft - dt)
  if (g.alert) {
    g.alert.t += dt
    if (g.alert.t >= g.alert.dur) g.alert = null
  } else if (T.skill.cd > 0) T.skill.cd = Math.max(0, T.skill.cd - dt)
  if (T.alive && T.bot) botTeacherStep(g, dt)
  if (T.wantAlert) {
    T.wantAlert = false
    triggerAlert(g)
  }

  for (const s of g.seats) {
    if (!s.alive) {
      s.poseT += dt
      continue
    }
    s.poseT += dt
    s.look = T.alive && inCone(T, s.x, s.z) ? 1 : 0
    if (!s.human) aiStep(g, s, dt, setPose)
    else {
      if (s.bot) botCheaterStep(g, s, dt)
      humanStep(g, s, dt)
    }
  }

  // 적발 (꾹 누르기)
  if (T.accuse) {
    if (!canAccuse(g, T.accuse.seat)) T.accuse.t = Math.max(0, T.accuse.t - dt * 2)
    else {
      T.accuse.t += dt
      if (T.accuse.t >= TEACHER.accuseHold) resolveAccuse(g, T.accuse.seat)
    }
  }

  if (g.phase !== 'ended' && humansAlive(g) === 0) finish(g, 'allCaught')
  if (g.phase !== 'ended' && g.timeLeft <= 0) finish(g, 'time')
}

function humanStep(g, s, dt) {
  if (s.emote) {
    s.emoteT -= dt
    if (s.emoteT <= 0) s.emote = null
  }
  let toggling = false
  if (s.toggleT > 0) {
    s.toggleT -= dt
    toggling = true
    if (s.toggleT <= 0) {
      s.toggleT = 0
      if (s.toggleAct === 'off') {
        const p = ringingPhone(g, s)
        if (p) {
          p.off = true
          if (s.ownerId != null) pushEvent(g, 'phoneOff', { seat: s.seat, private: true })
        }
      } else {
        s.phoneMode = s.phoneMode === 'ring' ? 'vibe' : 'ring'
        if (s.ownerId != null) pushEvent(g, 'phoneMode', { seat: s.seat, mode: s.phoneMode, private: true })
      }
    }
  }
  const want = toggling ? 'phone' : s.hold || s.emote || 'write'
  if (want !== s.pose) setPose(s, want)

  const room = EXAM.questions - s.answered - s.memory
  const cap = Math.min(EXAM.memory - s.memory, room)
  s.paper = false
  switch (s.pose) {
    case 'write':
      if (s.memory > 0) {
        s.writeAcc += dt / EXAM.writeTime
        if (s.writeAcc >= 1) {
          s.writeAcc = 0
          s.memory--
          s.answered++
          if (s.ownerId != null) pushEvent(g, 'wrote', { seat: s.seat, private: true })
        }
      }
      break
    case 'lookL':
    case 'lookR': {
      const n = neighborOf(g, s, s.pose)
      if (cap > 0 && canCopyFrom(s, n)) gain(g, s, dt, CHEAT.peekTime)
      break
    }
    case 'lap':
      if (s.sheetLeft > 0) {
        s.paper = true
        if (cap > 0 && gain(g, s, dt, CHEAT.sheetTime)) s.sheetLeft--
      }
      break
    case 'palm':
      if (s.palmLeft > 0 && cap > 0 && gain(g, s, dt, CHEAT.palmTime)) s.palmLeft--
      break
    case 'phone':
      if (!toggling && cap > 0) gain(g, s, dt, CHEAT.phoneTime)
      break
  }
}

function gain(g, s, dt, time) {
  s.cheatAcc += dt / time
  if (s.cheatAcc >= 1) {
    s.cheatAcc = 0
    s.memory++
    if (s.ownerId != null) pushEvent(g, 'copied', { seat: s.seat, private: true })
    return true
  }
  return false
}

function resolveAccuse(g, seat) {
  const T = g.teacher
  const s = g.seats[seat]
  T.accuse = null
  if (s.human) {
    s.alive = false
    s.dead = 'caught'
    s.outcome = 'caught'
    s.hold = null
    s.emote = null
    s.toggleT = 0
    setPose(s, 'dead')
    T.catches++
    pushEvent(g, 'caught', { seat, name: s.name, left: humansAlive(g) })
  } else {
    // 무고한 AI를 잡았다 → 선생님 사망
    s.dead = 'innocent'
    T.alive = false
    pushEvent(g, 'wrong', { seat })
    finish(g, 'teacherDied')
  }
}

function finish(g, reason) {
  if (g.phase === 'ended') return
  g.phase = 'ended'
  g.teacher.accuse = null
  g.alert = null
  const humans = []
  for (const s of g.seats) {
    if (!s.human) continue
    if (s.alive) {
      if (reason === 'teacherDied') s.outcome = s.answered >= g.passScore ? 'passed' : 'survived'
      else if (s.answered >= g.passScore) s.outcome = 'passed'
      else {
        s.outcome = 'failed'
        s.alive = false
        s.dead = 'failed'
        setPose(s, 'dead')
      }
    }
    humans.push({ seat: s.seat, name: s.name, id: s.ownerId, kind: s.kind, outcome: s.outcome, answered: s.answered })
  }
  const survivors = humans.filter((h) => h.outcome === 'passed' || h.outcome === 'survived').length
  g.result = {
    reason,
    winner: survivors > 0 || !g.teacher.alive ? 'students' : 'teacher',
    teacher: { name: g.teacher.name, id: g.teacher.id, alive: g.teacher.alive, catches: g.teacher.catches, kind: g.teacher.kind },
    humans,
    passScore: g.passScore,
    wrongSeat: g.seats.find((s) => s.dead === 'innocent')?.seat ?? null,
  }
  for (const h of humans) {
    if (h.outcome === 'failed') pushEvent(g, 'failed', { seat: h.seat, name: h.name })
  }
  pushEvent(g, 'end', { reason, winner: g.result.winner })
}

// ---------- 시점별 정보 (선생님에게는 시야 밖 정보를 숨긴다) ----------

/**
 * viewer: { role: 'teacher' } | { role: 'student', seat } | { role: 'spectator' }
 */
export function viewFor(g, viewer) {
  const T = g.teacher
  const isTeacher = viewer.role === 'teacher'
  const ended = g.phase === 'ended'
  const reveal = ended || viewer.role === 'spectator'
  const students = g.seats.map((s) => {
    const seen = T.alive && inCone(T, s.x, s.z)
    const vis = !isTeacher || !s.alive || seen || ended || !T.alive || g.phase === 'countdown'
    const o = {
      seat: s.seat,
      alive: s.alive,
      dead: s.dead,
      pose: vis ? s.pose : 'write',
      poseT: vis ? r2(s.poseT) : 0,
      vis,
    }
    if (reveal || s.dead === 'caught' || s.dead === 'failed') {
      o.human = s.human
      if (s.human) o.name = s.name
    }
    if (reveal) o.answered = s.answered
    return o
  })
  const v = {
    t: r2(g.t),
    phase: g.phase,
    countdown: r2(g.countdown),
    timeLeft: r2(g.timeLeft),
    duration: g.duration,
    passScore: g.passScore,
    teacher: {
      x: r3(T.x),
      z: r3(T.z),
      angle: r3(T.angle),
      alive: T.alive,
      walking: T.walking,
      accuse: T.accuse ? { seat: T.accuse.seat, p: clamp(T.accuse.t / TEACHER.accuseHold, 0, 1) } : null,
      kind: T.kind,
      name: T.name,
      skill: {
        uses: T.skill.uses,
        cd: r2(T.skill.cd),
        ready: alertReady(g),
        lockT: r2(Math.max(0, ALERT.firstAt - (g.duration - g.timeLeft))),
      },
    },
    alert: alertView(g, viewer),
    students,
    humansLeft: humansAlive(g),
    humansTotal: g.seats.filter((s) => s.human).length,
    result: g.result,
  }
  if (viewer.role === 'student' && viewer.seat != null) {
    const s = g.seats[viewer.seat]
    const nl = neighborOf(g, s, 'lookL')
    const nr = neighborOf(g, s, 'lookR')
    v.me = {
      seat: s.seat,
      alive: s.alive,
      outcome: s.outcome,
      answered: s.answered,
      memory: s.memory,
      memoryMax: EXAM.memory,
      cheatAcc: r2(s.cheatAcc),
      writeAcc: r2(s.writeAcc),
      sheetLeft: s.sheetLeft,
      palmLeft: s.palmLeft,
      phoneMode: s.phoneMode,
      toggleT: r2(s.toggleT),
      toggleAct: s.toggleAct,
      phoneRinging: !!ringingPhone(g, s),
      pose: s.pose,
      hold: s.hold,
      canL: canCopyFrom(s, nl),
      canR: canCopyFrom(s, nr),
      hasL: !!nl,
      hasR: !!nr,
      seen: T.alive && inCone(T, s.x, s.z),
      near: T.alive && dist(T.x, T.z, s.x, s.z) < TEACHER.catchRange,
      label: seatLabel(s.seat),
    }
  }
  return v
}

// 재난 문자: 듣는 사람 위치에서 각 폰이 얼마나 크게 들리는지만 (위치·자리 번호는 보내지 않음)
function alertView(g, viewer) {
  const A = g.alert
  if (!A) return null
  let x = g.teacher.x
  let z = g.teacher.z
  if (viewer.role === 'student' && viewer.seat != null) {
    x = g.seats[viewer.seat].x
    z = g.seats[viewer.seat].z
  }
  return { id: A.id, t: r2(A.t), dur: A.dur, msg: A.msg, phones: A.phones.map((p) => ({ mode: p.mode, vol: r2(phoneVolume(g, p, x, z)) })) }
}

// 네트워크로 보낼 숫자는 짧게
const r2 = (v) => Math.round(v * 100) / 100
const r3 = (v) => Math.round(v * 1000) / 1000

export function publicEvents(g, sinceId, viewer) {
  const out = []
  for (const e of g.events) {
    if (e.id <= sinceId) continue
    if (e.private && !(viewer.role === 'student' && viewer.seat === e.seat)) continue
    out.push(e)
  }
  return out
}

export { SUS_POSES }
