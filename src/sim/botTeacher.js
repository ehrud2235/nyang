// 봇 감독관 (혼자 하기 - 학생 모드). 정답(누가 인간인지)을 몰래 보지 않는다.
// AI는 치팅하지 않으므로, 시야 안에서 치팅하는 몸짓을 '알아채면' 그 학생은 인간이다.
// 기습 재난 문자 때는 사람처럼 귀로만 찾는다: 서 있는 곳에서 들리는 크기만 듣고 걸어가며 좁힌다.
import { SEATS, TEACHER, SUS_POSES, ALERT } from './constants.js'
import { inCone, dist, angleTo, turnToward, moveCircle, findPath, rand, chance, clamp, wrapAngle } from './geom.js'
import { heardAt, predictVolume } from './alert.js'

// 자세별로 알아채기 어려운 정도 (손바닥은 턱 괴기처럼 보여서 오래 봐야 안다)
const SUBTLE = { palm: 1.8, lookL: 1, lookR: 1, lap: 1, phone: 1 }

const DIFF = {
  // notice: 치팅하는 모습을 이만큼 봐야 알아챈다(초), far: 멀면 더 오래 걸림
  // ear: 소리 크기를 잘못 들을 정도
  easy: { notice: 0.6, far: 1.8, flick: 0.04, speed: 0.75, turn: 0.55, alertRate: 0.012, gamble: 0, ear: 0.12 },
  normal: { notice: 0.3, far: 1.5, flick: 0.14, speed: 0.9, turn: 0.75, alertRate: 0.02, gamble: 0.5, ear: 0.14 },
  hard: { notice: 0.17, far: 1.25, flick: 0.28, speed: 1.0, turn: 1.0, alertRate: 0.03, gamble: 1, ear: 0.04 },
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
    samples: [], // 재난 문자 중 들은 소리 { x, z, L }
    sampleT: 0,
    hyp: null, // 소리로 추측한 자리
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
        b.seen[i] += dt / ((d > 5.5 ? D.far : 1) * (SUBTLE[s.pose] || 1))
        if (b.seen[i] >= D.notice) b.sure[i] = true
      } else b.seen[i] = Math.max(0, b.seen[i] - dt * 0.6)
      // 딴짓을 한 번도 안 하는 학생 = 들킬까 봐 얼어 있는 인간일 수도
      const o = b.obs[i]
      o.watch += dt
      if (s.pose !== 'write') o.idle += dt
      if (o.watch > 15 && o.idle / o.watch < 0.03) b.att[i] += dt * 0.04
    } else b.seen[i] = Math.max(0, b.seen[i] - dt * 0.6)
    b.att[i] = Math.max(0, b.att[i] - dt * 0.006)
  }

  // 재난 문자: 귀로 듣기. 위치는 모르고, 지금 선 곳에서 들리는 크기만 안다.
  if (g.alert) {
    if (g.alert.id !== b.alertId) {
      b.alertId = g.alert.id
      b.samples = []
      b.hyp = null
      if (b.mode !== 'hunt') {
        b.mode = 'listen'
        b.path = []
      }
    }
    b.sampleT -= dt
    if (b.sampleT <= 0) {
      b.sampleT = 0.25
      const L = Math.max(0, heardAt(g, T.x, T.z) + (Math.random() * 2 - 1) * D.ear)
      b.samples.push({ x: T.x, z: T.z, L })
      b.hyp = guessSeats(g, b)[0]?.seat ?? null
    }
  } else if (b.samples.length) {
    // 다 울린 뒤: 들은 소리에 가장 잘 맞는 자리들을 의심
    const ranked = guessSeats(g, b)
    if (ranked.length) {
      const best = ranked[0].err
      ranked.slice(0, 4).forEach((r, k) => {
        if (r.err <= best * 1.6 + 0.004) b.att[r.seat] += k === 0 ? 0.9 : 0.35
      })
    }
    b.samples = []
    b.hyp = null
    if (b.mode === 'listen') b.mode = 'patrol'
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
  if (b.mode === 'listen' && !g.alert) b.mode = 'patrol'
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
  } else if (b.mode === 'listen') {
    // 소리가 커질 것 같은 쪽으로 걸어가며, 그쪽을 쳐다본다
    const loud = b.samples.length ? Math.max(...b.samples.map((x) => x.L)) : 0
    const s = b.hyp != null && loud > 0.08 ? g.seats[b.hyp] : null
    if (s) {
      if (dist(T.x, T.z, s.x, s.z) > 2.2) {
        if (!b.path.length || b.pathFor !== s.seat) {
          b.path = findPath(T.x, T.z, ...asideOf(s))
          b.pathFor = s.seat
        }
        walk(g, dt, D)
      } else {
        b.path = []
        T.walking = 0
      }
      gazeTarget = angleTo(T.x, T.z, s.x, s.z)
    } else {
      // 아무 소리도 안 들리면 아무 데나 돌아다니며 들어 본다
      if (!b.path.length) b.path = findPath(T.x, T.z, ...pickPatrolGoal(g, b))
      walk(g, dt, D)
      const p = b.path[0]
      if (p) gazeTarget = angleTo(T.x, T.z, p.x, p.z)
    }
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

// 들은 소리(위치마다 크기)에 가장 잘 맞는 자리 순서 — 폰 하나가 그 자리에 있다고 가정
function guessSeats(g, b) {
  const S = b.samples
  if (S.length < 2 || Math.max(...S.map((x) => x.L)) < 0.08) return []
  const out = []
  for (const seat of g.seats) {
    if (!seat.alive) continue
    let best = Infinity
    for (const mode of ['ring', 'vibe']) {
      let e = 0
      for (const x of S) {
        const d = x.L - predictVolume(seat, mode, x.x, x.z)
        e += d * d
      }
      best = Math.min(best, e / S.length)
    }
    out.push({ seat: seat.seat, err: best })
  }
  return out.sort((a, b) => a.err - b.err)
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
