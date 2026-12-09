// 기습 재난 문자: 숨긴 폰이 울리는 소리. 위치는 아무에게도 알려주지 않고,
// 각자 서 있는 곳에서 '얼마나 크게 들리는지'만 계산한다 (가까울수록 크다).
import { ALERT } from './constants.js'
import { dist, clamp } from './geom.js'

/** 폰 하나가 (x, z)에서 들리는 크기 0~1 */
export function phoneVolume(g, p, x, z) {
  const s = g.seats[p.seat]
  if (p.off || !s || !s.alive) return 0
  const d = dist(x, z, s.x, s.z)
  if (p.mode === 'ring') return 0.04 + 0.96 * Math.pow(clamp(1 - d / ALERT.ringRange, 0, 1), 2)
  return Math.pow(clamp(1 - d / ALERT.vibeRange, 0, 1), 2)
}

/** (x, z)에서 들리는 모든 폰 소리를 합친 크기 (봇 감독관의 '귀') */
export function heardAt(g, x, z) {
  if (!g.alert) return 0
  let v = 0
  for (const p of g.alert.phones) v += phoneVolume(g, p, x, z)
  return Math.min(1.5, v)
}

/** 이 자리에 이 모드의 폰이 있다면 (x, z)에서 들릴 크기 (봇이 추측할 때) */
export function predictVolume(seat, mode, x, z) {
  const d = dist(x, z, seat.x, seat.z)
  if (mode === 'ring') return 0.04 + 0.96 * Math.pow(clamp(1 - d / ALERT.ringRange, 0, 1), 2)
  return Math.pow(clamp(1 - d / ALERT.vibeRange, 0, 1), 2)
}
