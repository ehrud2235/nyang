// 봇 치터 (혼자 하기 - 선생 모드, 온라인 이탈자 대체). 인간 플레이어처럼 행동한다:
// 선생님 시선이 없을 때 치팅하고, 시선이 오면 반응 시간 뒤에 필기로 돌아간다.
import { COLS, EXAM, TEACHER, EMOTES, PHONE, ALERT } from './constants.js'
import { inCone, dist, rand, chance, wrapAngle, angleTo } from './geom.js'
import { poseDuration } from './ai.js'

const DIFF = {
  // vibe: 몰래 폰을 진동으로 바꿔 둘 확률
  // keepRing: 폰이 울려도 겁나서 못 끄고 그냥 둘 확률
  easy: { react: [0.55, 0.95], overHold: [0.5, 1.6], mimic: 0.01, caution: 0.6, greed: 0.5, vibe: 0.2, keepRing: 0.5 },
  normal: { react: [0.3, 0.6], overHold: [0.1, 0.8], mimic: 0.05, caution: 0.85, greed: 0.35, vibe: 0.5, keepRing: 0.15 },
  hard: { react: [0.18, 0.35], overHold: [0, 0.35], mimic: 0.1, caution: 1.0, greed: 0.2, vibe: 0.8, keepRing: 0.1 },
}

export function botCheaterInit(diff = 'normal') {
  const D = DIFF[diff] || DIFF.normal
  return { D, reactT: null, stopAt: null, cool: rand(1, 4), idleT: rand(4, 10), wantVibe: chance(D.vibe) }
}

function neighbor(g, s, pose) {
  const dc = pose === 'lookL' ? -1 : 1
  const c = s.col + dc
  if (c < 0 || c >= COLS) return null
  return g.seats[s.row * COLS + c]
}

function copyable(s, n) {
  return n && n.alive && n.answered > s.answered + s.memory
}

export function botCheaterStep(g, s, dt) {
  const b = s.bot
  const D = b.D
  const T = g.teacher
  const d = dist(T.x, T.z, s.x, s.z)
  const seen = T.alive && inCone(T, s.x, s.z)
  // 곧 볼 것 같은가 (시선이 가까워지는 중)
  const angDiff = Math.abs(wrapAngle(angleTo(T.x, T.z, s.x, s.z) - T.angle))
  const soon = T.alive && d < TEACHER.coneRange + 0.5 && angDiff < TEACHER.coneHalf + 0.3 * D.caution
  const tooClose = T.alive && d < 3.0 * D.caution + 0.5
  const need = g.passScore - s.answered - s.memory
  const desperate = g.timeLeft < 45 && need > 0 && chance(D.greed * dt * 4)
  const danger = (seen || soon || tooClose) && !desperate

  b.cool -= dt
  if (s.toggleT > 0) return // 폰 만지는 중
  // 재난 문자로 내 폰이 울린다: 감독관이 안 볼 때 몰래 끈다
  const ringing = g.alert && g.alert.phones.some((p) => p.seat === s.seat && !p.off)
  if (ringing) {
    if (b.silenceFor !== g.alert.id) {
      b.silenceFor = g.alert.id
      b.silenceAt = chance(D.keepRing) ? Infinity : g.alert.t + rand(...D.react) + rand(0.8, 2.5) // 폰을 꺼낼지 망설이는 시간
    }
    if (!seen && !soon && !tooClose && g.alert.t >= b.silenceAt) {
      s.hold = null
      s.emote = null
      s.toggleT = ALERT.silenceTime
      s.toggleAct = 'off'
      return
    }
  }
  if (s.hold) {
    const productive =
      s.hold === 'lap' ? s.sheetLeft > 0 : s.hold === 'palm' ? s.palmLeft > 0 : s.hold === 'phone' ? true : copyable(s, neighbor(g, s, s.hold))
    const full = s.memory >= EXAM.memory || s.answered + s.memory >= EXAM.questions
    if (danger) {
      if (b.reactT == null) b.reactT = rand(...D.react)
      b.reactT -= dt
      if (b.reactT <= 0) stop(s, b, D, seen)
    } else b.reactT = null
    if (s.hold && (full || !productive)) {
      // 다 베꼈으면 조금 더 보다가(자연스럽게) 그만둔다
      if (b.stopAt == null) b.stopAt = s.poseT + rand(...D.overHold)
      if (s.poseT >= b.stopAt) stop(s, b, D, false)
    }
    return
  }

  if (s.emote) return
  if (s.memory > 0 && (s.memory >= EXAM.memory || danger)) return // 필기해서 옮겨 적는 중

  // 흉내: AI처럼 가끔 딴짓
  b.idleT -= dt
  if (b.idleT <= 0 || (seen && chance(dt * D.mimic))) {
    b.idleT = rand(5, 14) / Math.max(0.2, D.mimic * 10)
    if (chance(0.4 + D.mimic * 4)) {
      s.emote = EMOTES[Math.floor(Math.random() * EMOTES.length)]
      s.emoteT = poseDuration(s.emote)
      return
    }
  }

  if (danger || b.cool > 0) return
  // 안전할 때 몰래 진동으로 (재난 문자 대비)
  if (b.wantVibe && s.phoneMode === 'ring' && d > 6.5 && !soon) {
    s.toggleT = PHONE.toggleTime
    s.toggleAct = 'mode'
    b.wantVibe = false
    b.cool = rand(0.5, 1.5)
    return
  }
  if (need <= 0 && s.answered + s.memory >= g.passScore + 2) return // 충분히 베꼈다
  // 치팅 방법 고르기
  const nl = neighbor(g, s, 'lookL')
  const nr = neighbor(g, s, 'lookR')
  let pick = null
  if (s.sheetLeft > 0 && d > 6 && chance(0.6)) pick = 'lap'
  else if (copyable(s, nl) && copyable(s, nr)) pick = nl.answered >= nr.answered ? 'lookL' : 'lookR'
  else if (copyable(s, nl)) pick = 'lookL'
  else if (copyable(s, nr)) pick = 'lookR'
  else if (s.sheetLeft > 0 && d > 4.5) pick = 'lap'
  else if (d > 5 && chance(0.7)) pick = 'phone'
  else if (s.palmLeft > 0) pick = 'palm'
  else pick = 'phone'
  if (pick) {
    s.hold = pick
    s.emote = null
    b.stopAt = null
    b.reactT = null
  } else b.cool = rand(1, 3)
}

function stop(s, b, D, seen) {
  s.hold = null
  b.reactT = null
  b.stopAt = null
  b.cool = rand(0.6, 2.5)
  // 들켰을 때 그냥 필기로 홱 돌아가지 않고 딴짓으로 위장하기도
  if (seen && chance(D.mimic * 3)) {
    s.emote = chance(0.5) ? 'scratch' : 'lookUp'
    s.emoteT = poseDuration(s.emote)
  }
}
