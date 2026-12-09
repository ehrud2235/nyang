// 봇 선생님 vs 봇 치터를 여러 판 돌려 밸런스를 본다.
// node scripts/balance.mjs [판수] [선생난이도] [치터난이도] [치터수]
import { createGame, stepGame } from '../src/sim/game.js'
import { ALERT } from '../src/sim/constants.js'

// NOALERT=1 이면 재난 문자 없이 비교
if (process.env.NOALERT) ALERT.uses = 0

const N = +(process.argv[2] || 200)
const tDiff = process.argv[3] || 'normal'
const cDiff = process.argv[4] || 'normal'
const nHum = +(process.argv[5] || 2)

const stats = { teacher: 0, students: 0, wrong: 0, caught: 0, passed: 0, failed: 0, survived: 0, answered: 0, catchTimes: [], alerts: 0 }
for (let k = 0; k < N; k++) {
  const humans = Array.from({ length: nHum }, (_, i) => ({ id: i, name: 'bot' + i, kind: 'bot', difficulty: cDiff }))
  const g = createGame({ humans, teacher: { kind: 'bot' }, difficulty: tDiff })
  const dt = 1 / 20
  while (g.phase !== 'ended') stepGame(g, dt)
  const r = g.result
  stats[r.winner]++
  stats.alerts += 2 - g.teacher.skill.uses
  if (r.reason === 'teacherDied') stats.wrong++
  for (const h of r.humans) {
    stats[h.outcome]++
    stats.answered += h.answered
  }
  for (const e of g.events) if (e.type === 'caught') stats.catchTimes.push(Math.round(e.t))
}
const H = N * nHum
console.log(`games=${N} teacher=${tDiff} cheaters=${cDiff} x${nHum}`)
console.log(`winner: teacher ${((stats.teacher / N) * 100).toFixed(0)}%  students ${((stats.students / N) * 100).toFixed(0)}%`)
console.log(`teacher wrong accusation: ${((stats.wrong / N) * 100).toFixed(0)}% of games`)
console.log(
  `humans: caught ${((stats.caught / H) * 100).toFixed(0)}%  passed ${((stats.passed / H) * 100).toFixed(0)}%  failed ${((stats.failed / H) * 100).toFixed(0)}%  survived ${((stats.survived / H) * 100).toFixed(0)}%  avgAnswered ${(stats.answered / H).toFixed(1)}`,
)
console.log(`alerts used per game: ${(stats.alerts / N).toFixed(2)}`)
const ct = stats.catchTimes.sort((a, b) => a - b)
if (ct.length) console.log(`catch time (s): median ${ct[ct.length >> 1]}  min ${ct[0]}  max ${ct[ct.length - 1]}`)
