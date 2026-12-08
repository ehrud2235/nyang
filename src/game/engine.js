// 게임 규칙 엔진. 모든 행동은 (state, ...args) => newState 형태의 함수다.
// UI는 이 함수들만 호출하고, 숫자 계산은 전부 여기서 한다.
import { PARTS, PART_MAP } from '../data/parts.js'
import { RESEARCH, RESEARCH_MAP } from '../data/research.js'
import { JOB_MAP } from '../data/jobs.js'
import { EXAM_MAP, GRADE_MULT, gradeRank } from '../data/exams.js'
import { EVENTS } from '../data/events.js'
import { QUESTS } from '../data/quests.js'
import { TOOLS, BLUEPRINTS } from '../data/shopItems.js'
import { STAGES, getStage, DAY_START, DAY_END, xpToNext } from '../data/stages.js'
import { RECIPE_MAP } from '../data/recipes.js'
import { STAT_KEYS } from '../data/categories.js'
import { evaluate, deviceGrade } from './device.js'
import { simulateExam } from './exam.js'
import { computeResult } from './result.js'
import { pick, pickWeighted, randInt, won, keyOf } from './util.js'

export const SAVE_VERSION = 1

export function newGame(name = '민준') {
  const s = {
    version: SAVE_VERSION,
    player: { name: name.trim() || '민준' },
    stage: 1,
    level: 1,
    xp: 0,
    money: 3000,
    rp: 0,
    day: 1,
    hour: DAY_START,
    dayMod: 0,
    inventory: { gum: 1, aa: 1, eraser: 1 },
    bench: {},
    devices: [],
    equipped: null,
    research: { done: [], active: null },
    tools: [],
    blueprints: [],
    discovered: { recipes: [], synergies: [], parts: ['gum', 'aa', 'eraser'], combos: [] },
    exams: {},
    quests: { done: [] },
    flags: { sale: false, doublePay: false, rare: [] },
    stats: {
      jobs: 0, jobHours: 0, earned: 0, spentParts: 0, spentResearch: 0, spentOther: 0,
      bought: 0, built: 0, failed: 0, exams: 0, bestScore: 0, bestExamGrade: -1,
    },
    stageHistory: [],
    log: [],
    logSeq: 0,
    modal: { type: 'story' },
    cleared: false,
    deviceSeq: 0,
  }
  log(s, `DAY 1. ${s.player.name}의 공학 인생이 시작되었다.`, 'info')
  return s
}

// ───────────────── 공통 헬퍼 ─────────────────
const clone = (s) => structuredClone(s)

export function log(s, text, type = 'info', toast = false) {
  s.logSeq = (s.logSeq || 0) + 1
  s.log.unshift({ id: s.logSeq, day: s.day, hour: s.hour, text, type, toast })
  if (s.log.length > 50) s.log.length = 50
}

export function effects(s) {
  const e = { discount: 0, failReduce: 0, sense: false, jobBonus: 0, capacity: 0, researchSpeed: 0, extraHours: 0, rpPerCraft: 0, bench: { w: 0, h: 0 } }
  for (const id of s.research.done) {
    const r = RESEARCH_MAP[id]
    if (!r) continue
    const f = r.effects
    if (f.discount) e.discount += f.discount
    if (f.failReduce) e.failReduce += f.failReduce
    if (f.sense) e.sense = true
    if (f.jobBonus) e.jobBonus += f.jobBonus
    if (f.capacity) e.capacity += f.capacity
    if (f.bench && r.stage === s.stage) {
      e.bench.w += f.bench.w || 0
      e.bench.h += f.bench.h || 0
    }
  }
  for (const id of s.tools) {
    const t = TOOLS.find((x) => x.id === id)
    if (!t) continue
    for (const [k, v] of Object.entries(t.effects)) e[k] = (e[k] || 0) + v
  }
  return e
}

export const benchSize = (s) => {
  const st = getStage(s.stage)
  const e = effects(s)
  return { w: st.bench.w + e.bench.w, h: st.bench.h + e.bench.h }
}

export const dayEnd = (s) => DAY_END + effects(s).extraHours + (s.dayMod || 0)
export const hoursLeft = (s) => Math.max(0, dayEnd(s) - s.hour)

export const evalCtx = (s) => {
  const e = effects(s)
  return {
    stage: s.stage,
    features: getStage(s.stage).features,
    known: new Set(s.discovered.synergies),
    sense: e.sense,
    recipesFound: new Set(s.discovered.recipes),
    combos: new Set(s.discovered.combos),
    failReduce: e.failReduce,
    capacityBonus: e.capacity,
  }
}

export const evaluateBench = (s) => evaluate(s.bench, evalCtx(s))

export function isPartUnlocked(s, part) {
  if (part.stage > s.stage) return false
  if (part.unlock === 'start') return true
  if (part.unlock === 'rare') return s.flags.rare.includes(part.id)
  return s.research.done.some((rid) => RESEARCH_MAP[rid]?.effects.unlockParts?.includes(part.id))
}

export const shopParts = (s) => PARTS.filter((p) => isPartUnlocked(s, p))

export function priceMult(s) {
  let m = 1 - effects(s).discount
  if (s.flags.sale) m *= 0.7
  return m
}
export const partPrice = (s, part) => Math.max(50, Math.round((part.price * priceMult(s)) / 10) * 10)

function gainXp(s, n) {
  if (!n) return
  s.xp += n
  let need = xpToNext(s.level)
  while (s.xp >= need) {
    s.xp -= need
    s.level += 1
    need = xpToNext(s.level)
    log(s, `레벨 업! Lv.${s.level}. 표정은 변하지 않았다.`, 'level', true)
  }
}

function gainMoney(s, n, earned = true) {
  s.money += n
  if (earned && n > 0) s.stats.earned += n
}

function spend(s, n, kind) {
  s.money -= n
  if (kind === 'parts') s.stats.spentParts += n
  else if (kind === 'research') s.stats.spentResearch += n
  else s.stats.spentOther += n
}

function addPart(s, id, n = 1) {
  s.inventory[id] = (s.inventory[id] || 0) + n
  if (!s.discovered.parts.includes(id)) s.discovered.parts.push(id)
}

function removePart(s, id, n = 1) {
  s.inventory[id] = Math.max(0, (s.inventory[id] || 0) - n)
  if (!s.inventory[id]) delete s.inventory[id]
}

// 시간 경과: 연구 진행
// 다른 행동 중에는 절반 속도(틈틈이), 몰두하면 2배, 잠자는 동안은 주어진 시간만큼.
export const RESEARCH_RATE = { passive: 0.5, focus: 2, night: 4 }
function passTime(s, hours, { sleeping = false, focus = false } = {}) {
  if (!sleeping) s.hour += hours
  const r = s.research.active
  if (r) {
    const speed = 1 + effects(s).researchSpeed
    const rate = sleeping ? 1 : focus ? RESEARCH_RATE.focus : RESEARCH_RATE.passive
    r.progress = Math.min(r.hours, r.progress + hours * rate * speed)
    if (r.progress >= r.hours - 1e-6) completeResearch(s, r.id)
  }
}

function completeResearch(s, id) {
  const r = RESEARCH_MAP[id]
  s.research.active = null
  if (!s.research.done.includes(id)) s.research.done.push(id)
  const unlocked = (r.effects.unlockParts || []).map((p) => PART_MAP[p]?.short).filter(Boolean)
  log(s, `연구 완료: ${r.name}${unlocked.length ? ` — 상점에 ${unlocked.join(', ')} 입고` : ''}`, 'research', true)
  gainXp(s, 15 + r.stage * 5)
}

function rewardText(r) {
  const out = []
  if (r.money) out.push(`+${won(r.money)}`)
  if (r.rp) out.push(`RP +${r.rp}`)
  if (r.xp) out.push(`XP +${r.xp}`)
  return out.join(' · ')
}

function applyReward(s, r = {}) {
  if (r.money) gainMoney(s, r.money)
  if (r.rp) s.rp += r.rp
  if (r.xp) gainXp(s, r.xp)
}

// 행동 후 공통 처리: 목표 달성 체크
function post(s) {
  let changed = true
  let guard = 0
  while (changed && guard++ < 20) {
    changed = false
    for (const q of QUESTS) {
      if (s.quests.done.includes(q.id)) continue
      if (q.stage > s.stage) continue
      if (q.check(s)) {
        s.quests.done.push(q.id)
        applyReward(s, q.reward)
        const rt = rewardText(q.reward || {})
        log(s, `목표 달성: ${q.title}${rt ? ` (${rt})` : ''}`, 'quest', true)
        changed = true
      }
    }
  }
  return s
}

export function currentQuest(s) {
  return QUESTS.find((q) => q.stage <= s.stage && !s.quests.done.includes(q.id)) || null
}

// ───────────────── 아르바이트 ─────────────────
export function canDoJob(s, job) {
  if (job.stage > s.stage) return { ok: false, why: `STAGE ${job.stage} 개방` }
  if (s.level < job.minLevel) return { ok: false, why: `Lv.${job.minLevel} 필요` }
  if (hoursLeft(s) < job.hours) return { ok: false, why: '시간 부족' }
  return { ok: true }
}

export function doJob(state, jobId) {
  const job = JOB_MAP[jobId]
  if (!canDoJob(state, job).ok) return state
  const s = clone(state)
  const roll = Math.random()
  let mult = 1
  let mood = 'normal'
  if (roll < 0.12) {
    mult = 1.4
    mood = 'great'
  } else if (roll < 0.2) {
    mult = 0.7
    mood = 'mishap'
  }
  if (s.flags.doublePay) mult *= 2
  mult *= 1 + effects(s).jobBonus
  const pay = Math.round((randInt(job.pay[0], job.pay[1]) * mult) / 10) * 10
  gainMoney(s, pay)
  s.stats.jobs += 1
  s.stats.jobHours += job.hours
  passTime(s, job.hours)
  gainXp(s, job.xp)

  let found = null
  if (Math.random() < 0.12) {
    const pool = PARTS.filter((p) => p.stage <= s.stage && p.unlock !== 'rare' && isPartUnlocked(s, p))
    if (pool.length) {
      found = pick(pool).id
      addPart(s, found)
    }
  }
  const line =
    mood === 'great'
      ? '일이 이상하게 잘 풀렸다. 사장님이 보너스를 주었다.'
      : mood === 'mishap'
        ? '실수를 했다. 표정은 그대로였지만 월급은 그대로가 아니었다.'
        : pick(job.lines)
  log(s, `${job.name}: +${won(pay)}`, 'good')
  if (found) log(s, `일하다가 ${PART_MAP[found].short}을(를) 주웠다.`, 'good', true)
  s.modal = { type: 'job', jobId, pay, mood, line, found, xp: job.xp, doubled: s.flags.doublePay }
  return post(s)
}

// ───────────────── 상점 ─────────────────
export function buyPart(state, partId, qty = 1) {
  const part = PART_MAP[partId]
  if (!part || !isPartUnlocked(state, part)) return state
  const cost = partPrice(state, part) * qty
  if (state.money < cost) return state
  const s = clone(state)
  spend(s, cost, 'parts')
  addPart(s, partId, qty)
  s.stats.bought += qty
  if (part.unlock === 'rare') s.flags.rare = s.flags.rare.filter((x) => x !== partId)
  log(s, `${part.short} ×${qty} 구매 (−${won(cost)})`, 'info')
  return post(s)
}

export function buyTool(state, toolId) {
  const t = TOOLS.find((x) => x.id === toolId)
  if (!t || state.tools.includes(toolId) || t.stage > state.stage) return state
  const cost = Math.round((t.price * priceMult(state)) / 10) * 10
  if (state.money < cost) return state
  const s = clone(state)
  spend(s, cost, 'other')
  s.tools.push(toolId)
  log(s, `연구 도구 구매: ${t.name}`, 'good', true)
  return post(s)
}

export function buyBlueprint(state, bpId) {
  const b = BLUEPRINTS.find((x) => x.id === bpId)
  if (!b || state.blueprints.includes(bpId) || b.stage > state.stage) return state
  const cost = Math.round((b.price * priceMult(state)) / 10) * 10
  if (state.money < cost) return state
  const s = clone(state)
  spend(s, cost, 'other')
  s.blueprints.push(bpId)
  log(s, `설계도 구매: ${RECIPE_MAP[b.recipe].name} — 도감에서 확인`, 'good', true)
  return post(s)
}

// ───────────────── 공방: 작업대 조작 ─────────────────
const inBench = (s, key) => {
  const { w, h } = benchSize(s)
  const [x, y] = key.split(',').map(Number)
  return x >= 0 && y >= 0 && x < w && y < h
}

export function benchPlace(state, partId, key) {
  if (!state.inventory[partId] || !inBench(state, key)) return state
  const s = clone(state)
  const prev = s.bench[key]
  if (prev) addPart(s, prev)
  s.bench[key] = partId
  removePart(s, partId)
  return s
}

export function benchMove(state, fromKey, toKey) {
  if (fromKey === toKey || !state.bench[fromKey] || !inBench(state, toKey)) return state
  const s = clone(state)
  const a = s.bench[fromKey]
  const b = s.bench[toKey]
  s.bench[toKey] = a
  if (b) s.bench[fromKey] = b
  else delete s.bench[fromKey]
  return s
}

export function benchRemove(state, key) {
  if (!state.bench[key]) return state
  const s = clone(state)
  addPart(s, s.bench[key])
  delete s.bench[key]
  return s
}

export function benchClear(state) {
  const s = clone(state)
  for (const id of Object.values(s.bench)) addPart(s, id)
  s.bench = {}
  return s
}

// 저장된 장치의 배치를 작업대에 다시 올리기(보유 부품이 있는 만큼)
export function benchLoadLayout(state, layout) {
  let s = benchClear(state)
  s = clone(s)
  for (const [key, id] of Object.entries(layout)) {
    if (s.inventory[id] && inBench(s, key)) {
      s.bench[key] = id
      removePart(s, id)
    }
  }
  return s
}

// ───────────────── 공방: 조립 ─────────────────
const QUIRKS_BAD = [
  { name: '가끔 혼자 박수를 침', effect: { sta: -2 } },
  { name: '작동음이 "삐" 대신 "뿌"', effect: { cmp: -2 } },
  { name: '주인을 "어머님"이라고 부름', effect: { sta: -1, cmp: -1 } },
  { name: '북쪽을 절대 가리키지 않음', effect: { pow: -2 } },
  { name: '5분마다 한숨을 쉼', effect: { dur: -2 } },
]
const QUIRKS_GOOD = [
  { name: '냉장고 소리 흉내 기능', effect: { cre: 3 } },
  { name: '미세하게 고소한 냄새', effect: { cre: 2, sta: 1 } },
  { name: '날씨를 정확히 반대로 예측', effect: { cre: 3, cmp: 1 } },
  { name: '아무도 없는데 출석을 부름', effect: { cre: 4 } },
  { name: '사용자의 자세가 좋아짐', effect: { dur: 2, sta: 1 } },
]

export function canCraft(s) {
  const n = Object.keys(s.bench).length
  if (n < 2) return { ok: false, why: '부품 2개 이상 필요' }
  if (hoursLeft(s) < 1) return { ok: false, why: '시간 부족 (잠을 자자)' }
  if (s.devices.length >= getStage(s.stage).maxDevices) return { ok: false, why: '보관함 가득 참 (분해 필요)' }
  return { ok: true }
}

export function craft(state) {
  if (!canCraft(state).ok) return state
  const s = clone(state)
  const ev = evaluate(s.bench, evalCtx(s))
  const e = effects(s)
  passTime(s, 1)

  // 발견 처리 (실패해도 배운다)
  const newSyn = ev.synergies.filter((x) => !s.discovered.synergies.includes(x.id)).map((x) => x.id)
  s.discovered.synergies.push(...newSyn)
  const newCombo = !s.discovered.combos.includes(ev.signature)
  if (newCombo) s.discovered.combos.push(ev.signature)

  const failed = Math.random() < ev.fail
  let outcome = 'success'
  if (failed) outcome = pickWeighted([
    { id: 'overheat', weight: 35 },
    { id: 'glitch', weight: 25 },
    { id: 'surprise', weight: 20 },
    { id: 'explode', weight: 20 },
  ]).id

  const producesDevice = outcome === 'success' || outcome === 'glitch' || outcome === 'surprise'
  let newRecipe = null
  if (producesDevice && ev.recipe && !s.discovered.recipes.includes(ev.recipe.id)) {
    newRecipe = ev.recipe.id
    s.discovered.recipes.push(newRecipe)
  }

  let device = null
  let lost = []
  let trait = null
  if (producesDevice) {
    const stats = { ...ev.stats }
    const traits = []
    if (outcome === 'glitch') trait = pick(QUIRKS_BAD)
    if (outcome === 'surprise') trait = pick(QUIRKS_GOOD)
    if (trait) {
      traits.push(trait)
      for (const k of STAT_KEYS) stats[k] = Math.max(0, stats[k] + (trait.effect[k] || 0))
    }
    s.deviceSeq = (s.deviceSeq || 0) + 1
    const score = STAT_KEYS.reduce((a, k) => a + stats[k], 0)
    device = {
      id: `d${Date.now().toString(36)}${s.deviceSeq}`,
      name: ev.recipe ? ev.recipe.name : `${ev.autoName} MK-${s.deviceSeq}`,
      stage: s.stage,
      layout: { ...s.bench },
      stats,
      heat: ev.heat,
      type: ev.type?.name || '',
      recipe: ev.recipe?.id || null,
      synergies: ev.synergies.map((x) => x.id),
      traits,
      score,
      grade: deviceGrade(score, s.stage),
      partCount: ev.count,
      powerOk: ev.powerOk,
      hasSoftware: ev.hasSoftware,
      createdDay: s.day,
      novel: ev.novel,
    }
    s.devices.unshift(device)
    s.equipped = device.id
    s.bench = {}
    s.stats.built += 1
    s.stats.bestScore = Math.max(s.stats.bestScore, score)
  } else {
    // 실패: 부품 일부 소실, 나머지는 회수
    s.stats.failed += 1
    const keys = Object.keys(s.bench)
    const loseN = outcome === 'explode' ? Math.min(keys.length - 1, randInt(1, 2)) : 1
    const shuffled = keys.sort(() => Math.random() - 0.5)
    for (let i = 0; i < shuffled.length; i++) {
      const id = s.bench[shuffled[i]]
      if (i < loseN) lost.push(id)
      else addPart(s, id)
    }
    s.bench = {}
  }

  // 보상
  const rp = 1 + newSyn.length * 2 + (newRecipe ? 5 : 0) + (newCombo ? 1 : 0) + (e.rpPerCraft || 0)
  const xp = 5 + newSyn.length * 4 + (newRecipe ? 15 : 0) + (newCombo ? 2 : 0)
  s.rp += rp
  gainXp(s, xp)

  if (device) log(s, `조립 완료: ${device.name} (${device.grade})`, 'good')
  else log(s, outcome === 'overheat' ? '조립 실패: 과열! 부품 1개가 연기가 되었다.' : '조립 실패: 대분해! 부품이 사방으로 흩어졌다.', 'bad')
  for (const id of newSyn) log(s, `시너지 발견: ${ev.synergies.find((x) => x.id === id).syn.name}`, 'quest', true)
  if (newRecipe) log(s, `새 발명품 등록: ${RECIPE_MAP[newRecipe].name}`, 'quest', true)

  s.modal = {
    type: 'craft',
    outcome,
    deviceId: device?.id || null,
    device,
    lost,
    trait,
    newSyn,
    newRecipe,
    newCombo,
    rp,
    xp,
  }
  return post(s)
}

export function renameDevice(state, id, name) {
  const s = clone(state)
  const d = s.devices.find((x) => x.id === id)
  if (d && name.trim()) d.name = name.trim().slice(0, 24)
  if (s.modal?.device?.id === id) s.modal.device.name = d.name
  return s
}

export function equipDevice(state, id) {
  const s = clone(state)
  if (s.devices.some((d) => d.id === id)) s.equipped = id
  return s
}

export function disassemble(state, id) {
  const s = clone(state)
  const d = s.devices.find((x) => x.id === id)
  if (!d) return state
  for (const pid of Object.values(d.layout)) addPart(s, pid)
  s.devices = s.devices.filter((x) => x.id !== id)
  if (s.equipped === id) s.equipped = s.devices[0]?.id || null
  log(s, `${d.name}을(를) 분해했다. 부품을 회수했다.`, 'info')
  return s
}

// ───────────────── 연구 ─────────────────
export function researchStatus(s, r) {
  if (s.research.done.includes(r.id)) return 'done'
  if (s.research.active?.id === r.id) return 'active'
  if (r.stage > s.stage) return 'stage'
  if (!r.requires.every((q) => s.research.done.includes(q))) return 'locked'
  return 'available'
}

export function startResearch(state, id) {
  const r = RESEARCH_MAP[id]
  if (!r || researchStatus(state, r) !== 'available' || state.research.active) return state
  if (state.money < r.cost.money || state.rp < r.cost.rp) return state
  const s = clone(state)
  spend(s, r.cost.money, 'research')
  s.rp -= r.cost.rp
  s.research.active = { id, progress: 0, hours: r.hours }
  log(s, `연구 시작: ${r.name} (${r.hours}시간)`, 'research')
  return post(s)
}

export function canFocus(s) {
  if (!s.research.active) return { ok: false, why: '진행 중인 연구 없음' }
  if (hoursLeft(s) < 2) return { ok: false, why: '시간 부족' }
  return { ok: true }
}

// 연구실에 틀어박혀 2시간 몰두: 연구 진행 2배 + 약간의 RP
export function focusResearch(state) {
  if (!canFocus(state).ok) return state
  const s = clone(state)
  const name = RESEARCH_MAP[s.research.active.id].name
  passTime(s, 2, { focus: true })
  s.rp += s.stage
  gainXp(s, 4 * s.stage)
  log(s, `${name}에 2시간 몰두했다. (RP +${s.stage})`, 'research')
  return post(s)
}

// ───────────────── 시험 ─────────────────
export function examStatus(s, exam) {
  if (exam.stage > s.stage) return { ok: false, why: `STAGE ${exam.stage}` }
  const req = exam.requires
  if (req?.exam && gradeRank(s.exams[req.exam]?.best) < gradeRank(req.grade))
    return { ok: false, why: `${EXAM_MAP[req.exam].name} ${req.grade} 이상 필요`, locked: true }
  if (req?.level && s.level < req.level) return { ok: false, why: `Lv.${req.level} 필요`, locked: true }
  if (s.exams[exam.id]?.lastDay === s.day) return { ok: false, why: '오늘 이미 응시함' }
  if (hoursLeft(s) < exam.hours) return { ok: false, why: '시간 부족' }
  if (!s.devices.length) return { ok: false, why: '장치가 필요함' }
  return { ok: true }
}

export function takeExam(state, examId, deviceId) {
  const exam = EXAM_MAP[examId]
  const device = state.devices.find((d) => d.id === (deviceId || state.equipped)) || state.devices[0]
  if (!exam || !device || !examStatus(state, exam).ok) return state
  const s = clone(state)
  const sim = simulateExam(exam, device)
  const rec = s.exams[examId] || { best: null, bestScore: 0, attempts: 0, lastDay: 0 }
  const firstPass = gradeRank(sim.grade) >= gradeRank('B') && gradeRank(rec.best) < gradeRank('B')
  // 최고 등급을 갱신하지 못한 재응시는 보상이 줄어든다
  const improved = gradeRank(sim.grade) > gradeRank(rec.best)
  const rep = improved ? 1 : 0.35
  const mult = GRADE_MULT[sim.grade]
  const reward = {
    money: Math.round((exam.reward.money * mult * rep * (firstPass ? 1.5 : 1)) / 100) * 100,
    xp: Math.round(exam.reward.xp * mult * (improved ? 1 : 0.5)),
    rp: Math.round(exam.reward.rp * mult * (improved ? 1 : 0.5)),
  }
  rec.attempts += 1
  rec.lastDay = s.day
  if (gradeRank(sim.grade) > gradeRank(rec.best)) rec.best = sim.grade
  rec.bestScore = Math.max(rec.bestScore, sim.score)
  s.exams[examId] = rec
  s.stats.exams += 1
  s.stats.bestExamGrade = Math.max(s.stats.bestExamGrade, gradeRank(sim.grade))
  passTime(s, exam.hours)
  applyReward(s, reward)
  log(s, `${exam.name}: ${sim.score}점 (${sim.grade}) ${rewardText(reward)}`, sim.grade === 'F' ? 'bad' : 'good')
  s.modal = { type: 'exam', examId, deviceId: device.id, deviceName: device.name, sim, reward, firstPass, repeat: !improved }
  return post(s)
}

// ───────────────── 하루 마감 ─────────────────
export function sleep(state) {
  const s = clone(state)
  // 밤사이 연구 진행
  passTime(s, RESEARCH_RATE.night, { sleeping: true })
  s.day += 1
  s.hour = DAY_START
  s.dayMod = 0
  s.flags = { sale: false, doublePay: false, rare: [] }
  log(s, `DAY ${s.day}. 아침이 밝았다.`, 'info')

  let modal = null
  if (Math.random() < 0.55) {
    const pool = EVENTS.filter((e) => e.minStage <= s.stage)
    const ev = pickWeighted(pool)
    const extra = {}
    const f = ev.effect
    if (f.money) gainMoney(s, f.money * s.stage)
    if (f.rp) s.rp += f.rp * s.stage
    if (f.xp) gainXp(s, f.xp * s.stage)
    if (f.hours) s.dayMod += f.hours
    if (f.flag === 'sale') s.flags.sale = true
    if (f.flag === 'doublePay') s.flags.doublePay = true
    if (f.flag === 'rare') {
      const rares = PARTS.filter((p) => p.unlock === 'rare' && p.stage <= s.stage)
      const r = pick(rares.filter((p) => p.stage === s.stage).length ? rares.filter((p) => p.stage === s.stage) : rares)
      if (r) {
        s.flags.rare = [r.id]
        extra.part = r.id
      }
    }
    if (f.giveParts) {
      const pool2 = PARTS.filter((p) => p.stage <= s.stage && p.unlock !== 'rare')
      extra.parts = []
      for (let i = 0; i < f.giveParts; i++) {
        const p = pick(pool2)
        addPart(s, p.id)
        extra.parts.push(p.id)
      }
    }
    if (f.losePart) {
      const owned = Object.keys(s.inventory)
      if (owned.length) {
        const id = pick(owned)
        removePart(s, id)
        extra.lost = id
      } else extra.lost = null
    }
    log(s, `이벤트: ${ev.title}`, 'event')
    modal = { type: 'event', eventId: ev.id, extra, mult: s.stage }
  }
  s.modal = modal
  return post(s)
}

// ───────────────── 성장 단계 ─────────────────
export function advanceStatus(s) {
  const st = getStage(s.stage)
  const a = st.advance
  if (!a) return null
  const researchCount = s.research.done.filter((id) => RESEARCH_MAP[id]?.stage === s.stage).length
  const examBest = s.exams[a.exam]?.best
  const items = [
    { label: `레벨 ${a.level} 이상`, ok: s.level >= a.level, cur: `Lv.${s.level}` },
    { label: `진학 준비금 ${won(a.money)}`, ok: s.money >= a.money, cur: won(s.money) },
    { label: `이 단계 연구 ${a.research}개 완료`, ok: researchCount >= a.research, cur: `${researchCount}개` },
    { label: `${EXAM_MAP[a.exam].name} ${a.grade} 이상`, ok: gradeRank(examBest) >= gradeRank(a.grade), cur: examBest || '미응시' },
  ]
  return { items, ok: items.every((i) => i.ok), next: getStage(s.stage + 1), fee: a.money }
}

export function advanceStage(state) {
  const st = advanceStatus(state)
  if (!st?.ok) return state
  const s = clone(state)
  const result = computeResult(s)
  s.stageHistory.push({ stage: s.stage, day: s.day, title: result.title.id })
  spend(s, st.fee, 'other')
  s.stage += 1
  s.flags.rare = []
  log(s, `${getStage(s.stage).name} 단계 진입! 새로운 부품·연구·시험이 개방되었다.`, 'level', true)
  s.modal = { type: 'result', result, graduated: s.stage - 1 }
  return post(s)
}

export function finishLegend(state) {
  const s = clone(state)
  s.cleared = true
  const result = computeResult(s)
  s.modal = { type: 'result', result, graduated: 5 }
  return s
}

export const closeModal = (state) => {
  if (!state.modal) return state
  const s = clone(state)
  const wasExam = s.modal.type === 'exam'
  const legendPass = wasExam && s.modal.examId === 'legend_final' && gradeRank(s.modal.sim.grade) >= gradeRank('B') && !s.cleared
  s.modal = null
  if (legendPass) return finishLegend(s)
  return s
}

export const openModal = (state, modal) => ({ ...state, modal })

export const showResult = (state) => ({ ...state, modal: { type: 'result', result: computeResult(state), preview: true } })

export { STAGES }
