// 성장 결과(칭호) 계산
import { TITLES } from '../data/titles.js'
import { RECIPES } from '../data/recipes.js'
import { EXAMS } from '../data/exams.js'
import { getStage } from '../data/stages.js'
import { gradeRank } from '../data/exams.js'

export function metrics(s) {
  const st = s.stats
  const recipesAvail = RECIPES.filter((r) => r.stage <= s.stage).length || 1
  const finals = EXAMS.filter((e) => e.stage === s.stage)
  const targetAvg = finals.length
    ? Math.max(...finals.map((e) => e.rounds.reduce((a, r) => a + r.target, 0) / e.rounds.length))
    : 10
  const best = s.devices.reduce((m, d) => (d.score > (m?.score ?? -1) ? d : m), null)
  const totalSpent = st.spentParts + st.spentResearch + st.spentOther
  const attempts = st.built + st.failed
  return {
    discoveryRate: Math.min(1, s.discovered.recipes.length / recipesAvail),
    bestDeviceRatio: best ? Math.min(1.5, best.score / (targetAvg * 5)) : 0,
    bestGrade: st.bestExamGrade,
    researchShare: totalSpent ? st.spentResearch / totalSpent : 0,
    researchDone: s.research.done.length,
    savingRate: st.earned ? Math.min(1, s.money / st.earned) : 0,
    jobShare: Math.min(1, st.jobHours / Math.max(1, s.day * 8)),
    failRate: attempts ? st.failed / attempts : 0,
    broke: s.money < 800 && st.earned > 3000,
    legendCleared: s.cleared || gradeRank(s.exams.legend_final?.best) >= gradeRank('B'),
    best,
  }
}

export function computeResult(s) {
  const m = metrics(s)
  const ranked = TITLES.map((t) => ({ t, v: t.score(m) })).sort((a, b) => b.v - a.v)
  const title = ranked[0].t
  return {
    title: { id: title.id, name: title.name, color: title.color, quote: title.quote, desc: title.desc },
    name: s.player.name,
    stage: s.stage,
    stageName: getStage(s.stage).name,
    day: s.day,
    level: s.level,
    money: s.money,
    earned: s.stats.earned,
    built: s.stats.built,
    failed: s.stats.failed,
    recipes: s.discovered.recipes.length,
    synergies: s.discovered.synergies.length,
    research: s.research.done.length,
    bestDevice: m.best ? { name: m.best.name, stats: m.best.stats, score: m.best.score, layout: m.best.layout } : null,
    finalGrade: s.exams[getStage(s.stage).advance?.exam || 'legend_final']?.best || '-',
  }
}
