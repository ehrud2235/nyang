// 봇 감독관 (혼자 하기 - 학생 모드). 정답(누가 인간인지)을 몰래 보지 않는다.
// AI는 치팅하지 않으므로, 시야 안에서 치팅하는 모습을 '알아채면' 그 학생은 인간이다.
// 기습 재난 문자로 폰이 울린 근처를 기억해 두고 그쪽을 집중 감시한다.
import { SEATS, TEACHER, SUS_POSES, ALERT } from './constants.js'
import { inCone, dist, angleTo, turnToward, moveCircle, findPath, rand, chance, clamp, wrapAngle } from './geom.js'

const DIFF = {
  // notice: 치팅하는 모습을 이만큼 봐야 알아챈다(초), far: 멀면 더 오래 걸림
  easy: { notice: 0.6, far: 1.8, flick: 0.04, speed: 0.75, turn: 0.55, alertRate: 0.012, gamble: 0 },
  normal: { notice: 0.32, far: 1.5, flick: 0.12, speed: 0.9, turn: 0.75, alertRate: 0.02, gamble: 0.5 },
  hard: { notice: 0.17, far: 1.25, flick: 0.28, speed: 1.0, turn: 1.0, alertRate: 0.03, gamble: 1 },
}

export function botTeacherInit(diff = 'normal') {
  return {
    D: DIFF[diff] || DIFF.normal,
    sure: new Array(SEATS).fill(false), // 치팅하는 걸 봤다 = 인간 확정
    seen: new Array(SEATS).fill(0), // 치팅 장면을 본 누적 시간
    att: new Array(SEATS).fill(0), // 의심(폰 울린 근처, 너무 성실함)
    obs: Array.from({ length: SEATS }, () => ({ watch: 0, idle: 0 })),
    path: [],
    mode: 'patrol',
    target: null,
    stayT: 0,
    alertId: 0,
    waitT: 1.2,
    gaze: null,
    gazeT: 0,
    lastSeen: new Array(SEATS).fill(-30),
  }
}

export function botTeacherStep(g, dt) {
  const T = g.teacher
  const b = T.bot
  const D = b.D
  if (g.phase !== 'exam') return

  // 1) 관찰
  for (const s of g.seats) {
    const i = s.seat
    if (!s.alive) {
      b.sure[i] = false
      b.att[i] = 0
      continue
    }
    const vis = inCone(T, s.x, s.z)
    const d = dist(T.x, T.z, s.x, s.z)
    if (vis) {
      b.lastSeen[i] = g.t
      if (SUS_POSES.has(s.pose)) {
        b.seen[i] += dt / (d > 5.5 ? D.far : 1)
        if (b.seen[i] >= D.notice) b.sure[i] = true
      } else b.seen[i] = Math.max(0, b.seen[i] - dt * 0.6)
      if (s.paper && d <= TEACHER.paperRange) b.sure[i] = true
      // 딴짓을 한 번도 안 하는 학생 = 들킬까 봐 얼어 있는 인간일 수도
      const o = b.obs[i]
      o.watch += dt
      if (s.pose !== 'write') o.idle += dt
      if (o.watch > 15 && o.idle / o.watch < 0.03) b.att[i] += dt * 0.04
    } else b.seen[i] = Math.max(0, b.seen[i] - dt * 0.6)
    b.att[i] = Math.max(0, b.att[i] - dt * 0.006)
  }

  // 폰이 울린 곳 근처를 기억 (울린 위치는 모두에게 들리는 정보)
  if (g.alert && g.alert.id !== b.alertId) {
    b.alertId = g.alert.id
    for (const p of g.alert.pings) {
      const sig = Math.max(0.6, p.r * 0.65)
      const w = p.mode === 'ring' ? 1.7 : 1.0
      for (const s of g.seats) {
        if (!s.alive) continue
        const d = dist(s.x, s.z - 0.25, p.x, p.z)
        b.att[s.seat] += w * Math.exp(-(d * d) / (2 * sig * sig))
      }
    }
    if (b.mode !== 'hunt') {
      b.mode = 'patrol'
      b.path = []
    }
  }

  // 2) 판단
  let sureT = null
  let sureD = 1e9
  let best = -1
  let bestAtt = 0
  for (const s of g.seats) {
    if (!s.alive) continue
    const d = dist(T.x, T.z, s.x, s.z)
    if (b.sure[s.seat] && d < sureD) {
      sureD = d
      sureT = s.seat
    }
    if (b.att[s.seat] > bestAtt) {
      bestAtt = b.att[s.seat]
      best = s.seat
    }
  }
  if (sureT != null && (b.mode !== 'hunt' || b.target !== sureT)) {
    b.mode = 'hunt'
    b.target = sureT
    b.path = []
  }
  // 시간이 없으면 확신 없이 가장 의심스러운 학생에게 건다 (틀리면 감독관 사망)
  if (sureT == null && b.mode !== 'hunt' && D.gamble && g.timeLeft < 25 && bestAtt > 1.3 && chance(dt * 0.15 * D.gamble)) {
    b.mode = 'hunt'
    b.target = best
    b.path = []
  }
  if (b.mode === 'hunt' && !g.seats[b.target]?.alive) {
    b.mode = 'patrol'
    b.target = null
    T.accuse = null
    b.path = []
  }
  if (b.mode === 'patrol' && best >= 0 && bestAtt >= 0.6) {
    b.mode = 'watch'
    b.target = best
    b.stayT = rand(4, 8)
    b.path = []
  }

  // 재난 문자: 아직 아무도 못 찾았을 때
  const ready = T.skill.uses > 0 && T.skill.cd <= 0 && !g.alert && g.duration - g.timeLeft >= Math.max(ALERT.firstAt, 15)
  if (ready && sureT == null && b.mode !== 'hunt') {
    if (chance(dt * D.alertRate) || (g.timeLeft < 70 && chance(dt * 0.06))) T.wantAlert = true
  }

  // 3) 이동 + 시선
  let gazeTarget = T.angle
  let turnMul = D.turn
  if (b.mode === 'hunt') {
    const s = g.seats[b.target]
    const d = dist(T.x, T.z, s.x, s.z)
    gazeTarget = angleTo(T.x, T.z, s.x, s.z)
    turnMul = 1
    if (d > TEACHER.catchRange * 0.85) {
      if (!b.path.length) b.path = findPath(T.x, T.z, s.x, s.z)
      walk(g, dt, D)
      if (!b.path.length && d > TEACHER.catchRange) b.path = findPath(T.x, T.z, s.x, s.z)
    } else {
      b.path = []
      T.walking = 0
    }
    if (inCone(T, s.x, s.z) && d <= TEACHER.catchRange && !T.accuse) T.accuse = { seat: b.target, t: 0 }
  } else if (b.mode === 'watch') {
    // 의심 가는 자리 근처로 가서 지켜본다
    const s = g.seats[b.target]
    if (!s || !s.alive) b.mode = 'patrol'
    else {
      const d = dist(T.x, T.z, s.x, s.z)
      if (d > 4.2) {
        if (!b.path.length) b.path = findPath(T.x, T.z, ...asideOf(s))
        walk(g, dt, D)
      } else {
        b.path = []
        T.walking = 0
      }
      // 주로 그 학생을, 가끔 옆자리도
      b.gazeT -= dt
      if (b.gazeT <= 0) {
        b.gazeT = rand(0.5, 1.4)
        b.gaze = chance(0.7) ? s.seat : pickGazeSeat(g, b, 5)
      }
      const gs = g.seats[b.gaze ?? s.seat]
      gazeTarget = angleTo(T.x, T.z, gs.x, gs.z)
      if (d <= 4.2) b.stayT -= dt
      if (b.stayT <= 0) {
        b.att[s.seat] *= 0.45
        b.mode = 'patrol'
        b.target = null
        b.waitT = 0.5
      }
    }
  } else {
    if (b.path.length) {
      walk(g, dt, D)
      const p = b.path[0]
      if (p) gazeTarget = angleTo(T.x, T.z, p.x, p.z) + Math.sin(g.t * 1.3) * 0.5
    } else {
      T.walking = 0
      b.waitT -= dt
      if (b.waitT <= 0) {
        b.path = findPath(T.x, T.z, ...pickPatrolGoal(g, b))
        b.waitT = rand(1.5, 4.5)
      }
    }
    // 둘러보기: 오래 안 본 쪽이나 의심스러운 학생 쪽으로
    b.gazeT -= dt
    if (b.gazeT <= 0 || (!b.path.length && b.gaze === null)) {
      b.gazeT = rand(0.7, 1.8)
      b.gaze = pickGazeSeat(g, b, chance(D.flick * 4) ? 99 : 7.5)
    }
    if (b.gaze != null && (!b.path.length || chance(0.5))) {
      const s = g.seats[b.gaze]
      gazeTarget = angleTo(T.x, T.z, s.x, s.z)
    }
  }
  // 기습 시선 돌리기
  if (b.mode !== 'hunt' && chance(dt * D.flick)) {
    b.gaze = pickGazeSeat(g, b, 99)
    b.gazeT = rand(0.6, 1.2)
    turnMul = 1
    const s = g.seats[b.gaze]
    if (s) gazeTarget = angleTo(T.x, T.z, s.x, s.z)
  }
  T.angle = turnToward(T.angle, gazeTarget, TEACHER.turnRate * turnMul * dt)
}

function asideOf(s) {
  // 좌석 바로 옆 통로 쪽 지점
  const side = s.x > 0 ? -1 : 1
  return [s.x + side * 1.2, s.z + rand(-0.4, 0.4)]
}

function walk(g, dt, D) {
  const T = g.teacher
  const b = T.bot
  const p = b.path[0]
  if (!p) return
  const dx = p.x - T.x
  const dz = p.z - T.z
  const d = Math.hypot(dx, dz)
  const step = TEACHER.speed * D.speed * dt
  if (d <= step + 0.02) {
    const q = moveCircle(T.x, T.z, dx, dz)
    T.x = q.x
    T.z = q.z
    b.path.shift()
  } else {
    const q = moveCircle(T.x, T.z, (dx / d) * step, (dz / d) * step)
    if (Math.hypot(q.x - T.x, q.z - T.z) < step * 0.2) b.path = [] // 막힘
    T.x = q.x
    T.z = q.z
  }
  T.walking = 1
}

function pickPatrolGoal(g, b) {
  // 의심 + 오래 안 본 정도로 가중치
  let best = null
  let bestW = -1
  for (const s of g.seats) {
    if (!s.alive) continue
    const stale = clamp((g.t - b.lastSeen[s.seat]) / 20, 0, 1.5)
    const w = b.att[s.seat] * 2 + stale + Math.random() * 0.9
    if (w > bestW) {
      bestW = w
      best = s
    }
  }
  if (!best) return [0, -4.5]
  const side = chance(0.5) ? 1 : -1
  return [best.x + side * 1.2, best.z + rand(-0.6, 0.6)]
}

function pickGazeSeat(g, b, maxD) {
  const T = g.teacher
  let best = null
  let bestW = -1
  for (const s of g.seats) {
    if (!s.alive) continue
    const d = dist(T.x, T.z, s.x, s.z)
    if (d > maxD) continue
    const turn = Math.abs(wrapAngle(angleTo(T.x, T.z, s.x, s.z) - T.angle))
    const stale = clamp((g.t - b.lastSeen[s.seat]) / 10, 0, 2)
    const w = stale + b.att[s.seat] * 1.5 - turn * 0.15 + Math.random() * 1.2 - (d > 8 ? 1 : 0)
    if (w > bestW) {
      bestW = w
      best = s.seat
    }
  }
  return best
}
