// AI 학생: 진짜로 시험을 푸는 학생들. 가끔 딴짓을 한다.
// 인간 플레이어와 똑같은 동작만 쓴다 — 동작의 '종류'로는 구분할 수 없다.
import { EXAM, COLS } from './constants.js'
import { rand, chance, weighted, inCone, dist } from './geom.js'

// 동작별 지속시간 분포. 인간이 이모트(1~5)를 쓸 때도 같은 분포를 쓴다.
export function poseDuration(pose, scale = 1) {
  switch (pose) {
    case 'write':
      return rand(1.6, 6.5) * scale
    case 'lookL':
    case 'lookR':
      return (0.45 + Math.pow(Math.random(), 1.5) * 2.1) * scale
    case 'lap':
      return rand(0.7, 2.6) * scale
    case 'palm':
      return rand(1.0, 3.4) * scale
    case 'stretch':
      return rand(1.6, 2.6)
    case 'scratch':
      return rand(1.0, 2.2)
    case 'yawn':
      return rand(1.5, 2.3)
    case 'chin':
      return rand(2.0, 6.0) * scale
    case 'lookUp':
      return rand(0.8, 2.2)
    default:
      return 2
  }
}

export function aiInit() {
  const fidget = rand(0.6, 1.7) // 딴짓 빈도
  const curious = rand(0.4, 1.9) // 옆을 자주 보는 성향
  return {
    fidget,
    curious,
    scale: rand(0.85, 1.2),
    skill: rand(0.78, 1.0),
    wasSeen: false,
    nervous: rand(0.1, 0.5),
  }
}

export function aiPickNext(s, edgeL, edgeR) {
  const a = s.ai
  if (s.pose !== 'write' && chance(0.74)) return 'write'
  const f = a.fidget
  const c = a.curious
  const opts = [
    ['write', 4],
    ['lookL', edgeL ? 1.2 * c : 7 * c],
    ['lookR', edgeR ? 1.2 * c : 7 * c],
    ['lap', 4.5 * f],
    ['palm', 5 * f],
    ['chin', 6 * f],
    ['scratch', 4 * f],
    ['stretch', 2.6 * f],
    ['yawn', 2.4 * f],
    ['lookUp', 5.5],
  ]
  if (s.pose === 'write') opts[0][1] = 1.5
  return weighted(opts)
}

// AI가 필기 중일 때 실제로 답을 채운다 (옆에서 베낄 수 있는 답의 원천)
export function aiAnswerRate(s) {
  return (EXAM.questions * s.ai.skill) / (EXAM.duration * 0.85 * 0.6)
}

export function aiStep(g, s, dt, setPose) {
  const a = s.ai
  if (s.pose === 'write' && s.answered < EXAM.questions) {
    s.answerAcc += dt * aiAnswerRate(s)
    while (s.answerAcc >= 1 && s.answered < EXAM.questions) {
      s.answerAcc -= 1
      s.answered++
    }
  }
  const T = g.teacher
  if (T.alive) {
    const seen = inCone(T, s.x, s.z)
    const near = dist(T.x, T.z, s.x, s.z) < 3.0
    // 선생님 시선이 닿는 순간 움찔하는 AI도 있다 (인간의 '급히 고개 돌리기'와 헷갈리게)
    if (seen && !a.wasSeen && s.pose !== 'write' && s.pose !== 'stretch' && s.pose !== 'yawn') {
      if (chance(near ? 0.4 : 0.14)) setPose(s, 'write', poseDuration('write', a.scale))
    }
    a.wasSeen = seen
    if (seen && near && s.pose !== 'write' && chance(dt * a.nervous)) {
      setPose(s, 'write', poseDuration('write', a.scale))
    }
  }
  if (s.poseT >= s.poseDur) {
    const next = aiPickNext(s, s.col === 0, s.col === COLS - 1)
    setPose(s, next, poseDuration(next, a.scale))
  }
}
