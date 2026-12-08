// 시험 시뮬레이션: 가상 장치의 성능만으로 판정하는 게임 전용 규칙.
import { clamp, pick } from './util.js'
import { STAT_NAME } from '../data/categories.js'

const LINES = {
  success: [
    '장치가 조용히 진동했다. 정답의 기운이 느껴진다.',
    '장치가 "띵" 소리를 냈다. 학생은 고개를 끄덕였다.',
    '장치가 완벽하게 작동했다. 왜 작동했는지는 아무도 모른다.',
    '장치에서 미세한 자신감이 방출되었다.',
    '학생과 장치가 동시에 무표정해졌다. 이것이 몰입이다.',
  ],
  partial: [
    '장치가 "음..." 하는 소리를 냈다. 절반쯤 맞았다.',
    '장치가 잠시 고민하다가 대충 결론을 냈다.',
    '부품 하나가 딴생각을 했다. 나머지는 열심히 했다.',
    '장치가 문제를 반쯤 이해했다. 나머지 반은 내일 이해할 예정이다.',
  ],
  fail: [
    '장치가 갑자기 구구단 2단을 외우기 시작했다. 관련이 없었다.',
    '장치가 침묵했다. 학생도 침묵했다. 교실 전체가 침묵했다.',
    '장치에서 우유 냄새가 났다. 집중이 깨졌다.',
    '장치가 엉뚱한 방향을 가리켰다. 그쪽엔 창문만 있었다.',
    '장치가 "삐—" 대신 "뿌—" 소리를 냈다.',
  ],
  overheat: [
    '장치가 과열되어 책상이 따뜻해졌다. 감독관이 난방을 의심한다.',
    '장치에서 김이 모락모락 난다. 학생은 입김인 척했다.',
    '"푸슉." 장치가 한숨을 쉬었다. 열 때문이다.',
  ],
}

export function gradeOf(score) {
  if (score >= 90) return 'S'
  if (score >= 75) return 'A'
  if (score >= 60) return 'B'
  if (score >= 40) return 'C'
  return 'F'
}

// 성공 확률: 목표치 대비 성능 비율로 결정
export const successChance = (value, target) => clamp(0.1 + 0.55 * (value / Math.max(1, target)), 0.05, 0.96)

export function simulateExam(exam, device) {
  const per = 100 / exam.rounds.length
  const overheated = device.heat > device.stats.sta
  const rounds = exam.rounds.map((r) => {
    const value = device.stats[r.stat] || 0
    const p = successChance(value, r.target)
    const roll = Math.random()
    let outcome = roll < p ? 'success' : roll < p + (1 - p) * 0.55 ? 'partial' : 'fail'
    let event = null
    if (overheated && Math.random() < 0.28) {
      event = pick(LINES.overheat)
      outcome = outcome === 'success' ? 'partial' : 'fail'
    }
    const points = outcome === 'success' ? per : outcome === 'partial' ? per / 2 : 0
    return {
      ...r,
      statName: STAT_NAME[r.stat],
      value,
      p,
      outcome,
      points,
      event,
      line: pick(LINES[outcome]),
    }
  })
  const score = Math.round(rounds.reduce((s, r) => s + r.points, 0))
  return { rounds, score, grade: gradeOf(score), overheated }
}
