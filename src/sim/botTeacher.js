// 봇 선생님 (혼자 하기 - 학생 모드). 정답(누가 인간인지)을 몰래 보지 않는다.
// 시야 안에서 보이는 동작만으로 의심 점수를 쌓고, 확신이 서면 다가가서 적발한다.
import { SEATS, TEACHER, SUS_POSES } from './constants.js'

const IDLE_POSES = new Set(['stretch', 'scratch', 'yawn', 'chin', 'lookUp'])
import { inCone, dist, angleTo, turnToward, moveCircle, findPath, rand, chance, lerp, clamp, wrapAngle } from './geom.js'

const DIFF = {
  easy: { k: 0.8, thr: 2.2, flick: 0.04, speed: 0.75, turn: 0.55 },
  normal: { k: 1.0, thr: 1.7, flick: 0.12, speed: 0.9, turn: 0.75 },
  hard: { k: 1.0, thr: 1.6, flick: 0.28, speed: 1.0, turn: 1.0 },
}

export function botTeacherInit(diff = 'normal') {
  return {
    D: DIFF[diff] || DIFF.normal,
    sus: new Array(SEATS).fill(0),
    obs: Array.from({ length: SEATS }, () => ({ vis: false, pose: 'write', poseT: 0, entryPose: null, entryT: 0, watch: 0, susTime: 0 })),
    path: [],
    mode: 'patrol',
    inspectT: 0,
    inspectBusy: 0,
    waitT: 1.2,
    gaze: 0,
    gazeT: 0,
    target: null,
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
    const o = b.obs[i]
    if (!s.alive) {
      b.sus[i] = 0
      continue
    }
    const vis = inCone(T, s.x, s.z)
    const d = dist(T.x, T.z, s.x, s.z)
    const kNear = d < 3.5 ? 1.25 : d < 6 ? 1 : 0.7
    if (vis) {
      b.lastSeen[i] = g.t
      if (!o.vis) {
        o.entryPose = s.pose
        o.entryT = g.t
        o.pose = s.pose
        o.poseT = 0
      } else if (s.pose !== o.pose) {
        // 시선이 닿자마자 급히 필기로 돌아감 → 수상
        if (SUS_POSES.has(o.pose) && s.pose === 'write' && o.pose === o.entryPose && g.t - o.entryT < 1.1) b.sus[i] += 0.4 * D.k
        // 지켜보는 앞에서 태연히 딴짓 → AI 같다
        if (IDLE_POSES.has(s.pose) && g.t - o.entryT > 0.6) b.sus[i] -= 0.1
        o.pose = s.pose
        o.poseT = 0
      }
      o.poseT += dt
      o.watch += dt
      // 쳐다보는데도 하던 딴짓을 태연히 계속 → AI 같다
      if (SUS_POSES.has(s.pose) && s.pose === o.entryPose && o.poseT > 1.1 && o.poseT - dt <= 1.1 && g.t - o.entryT >= 1.1) b.sus[i] -= 0.12
      if (SUS_POSES.has(s.pose)) {
        o.susTime += dt
        // AI는 이렇게 오래 옆을 보지 않는다
        if ((s.pose === 'lookL' || s.pose === 'lookR') && o.poseT > 2.4) b.sus[i] += dt * 0.5 * D.k * kNear
      }
      if (s.paper && d <= TEACHER.paperRange) b.sus[i] += 10
      if (o.watch > 10) {
        const frac = o.susTime / o.watch
        if (frac > 0.26) b.sus[i] += dt * (frac - 0.26) * 0.6 * D.k
        if (o.watch > 15 && frac < 0.04) b.sus[i] += dt * 0.08 * D.k // 너무 성실함
      }
    }
    o.vis = vis
    b.sus[i] = Math.max(0, b.sus[i] - dt * 0.003)
  }

  // 2) 판단
  const late = g.timeLeft < 60 ? lerp(0.8, 1, g.timeLeft / 60) : 1
  const thr = D.thr * late
  let best = -1
  let bestSus = 0
  for (let i = 0; i < SEATS; i++) {
    if (g.seats[i].alive && b.sus[i] > bestSus) {
      bestSus = b.sus[i]
      best = i
    }
  }
  if (b.mode === 'patrol' && best >= 0 && bestSus >= thr) {
    b.mode = 'approach'
    b.target = best
    b.path = []
  }
  if (b.mode === 'approach' || b.mode === 'inspect') {
    const s = g.seats[b.target]
    if (!s || !s.alive || b.sus[b.target] < thr * 0.6) {
      b.mode = 'patrol'
      b.target = null
      T.accuse = null
      b.path = []
    }
  }

  // 3) 이동 + 시선
  let gazeTarget = T.angle
  let turnMul = D.turn
  if (b.mode === 'approach' || b.mode === 'inspect') {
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
    const close = inCone(T, s.x, s.z) && d <= TEACHER.catchRange
    if (b.mode === 'approach' && close) {
      // 바로 잡지 않고 가까이서 잠깐 지켜본다
      b.mode = 'inspect'
      b.inspectT = rand(2.2, 4.2) / D.k
      b.inspectBusy = 0
    }
    if (b.mode === 'inspect' && close) {
      if (s.pose !== 'write') b.inspectBusy += dt
      b.inspectT -= dt
      if (b.inspectT <= 0 && !T.accuse) {
        // 코앞에서도 계속 딴짓하면 AI일 가능성↑, 꼼짝 않고 필기만 하면 인간일 가능성↑
        if (b.inspectBusy > 0.8) b.sus[b.target] -= 0.25 * b.inspectBusy
        else b.sus[b.target] += 0.2
        if (b.sus[b.target] >= thr) T.accuse = { seat: b.target, t: 0 }
        else {
          b.mode = 'patrol'
          b.target = null
          b.path = []
        }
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
    if (chance(dt * D.flick)) {
      b.gaze = pickGazeSeat(g, b, 99)
      b.gazeT = rand(0.6, 1.2)
      turnMul = 1
    }
  }
  T.angle = turnToward(T.angle, gazeTarget, TEACHER.turnRate * turnMul * dt)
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
    const w = b.sus[s.seat] * 2 + stale + Math.random() * 0.9
    if (w > bestW) {
      bestW = w
      best = s
    }
  }
  if (!best) return [0, -4.5]
  // 좌석 바로 옆 통로 쪽 지점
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
    const w = stale + b.sus[s.seat] * 1.5 - turn * 0.15 + Math.random() * 1.2 - (d > 8 ? 1 : 0)
    if (w > bestW) {
      bestW = w
      best = s.seat
    }
  }
  return best
}
