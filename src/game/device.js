// 장치 평가 엔진: 작업대 위 배치(bench) → 성능, 시너지, 레시피, 실패 확률
import { PART_MAP } from '../data/parts.js'
import { SYNERGIES } from '../data/synergies.js'
import { RECIPES } from '../data/recipes.js'
import { STAT_KEYS, TAG_ADJ, TYPE_BY_CAT, CATEGORIES } from '../data/categories.js'
import { clamp, parseKey, keyOf } from './util.js'

const zero = () => Object.fromEntries(STAT_KEYS.map((k) => [k, 0]))
const addStats = (a, b, mult = 1) => {
  for (const k of STAT_KEYS) a[k] += (b[k] || 0) * mult
  return a
}

const matchSide = (spec, part) => (spec.cat ? part.cat === spec.cat : part.tags.includes(spec.tag))
const matchPair = (s, p1, p2) => (matchSide(s.a, p1) && matchSide(s.b, p2)) || (matchSide(s.a, p2) && matchSide(s.b, p1))

export const comboSignature = (bench) =>
  Object.values(bench)
    .slice()
    .sort()
    .join('+')

export function benchCells(bench) {
  return Object.entries(bench)
    .map(([key, id]) => {
      const [x, y] = parseKey(key)
      return { key, x, y, id, part: PART_MAP[id] }
    })
    .filter((c) => c.part)
}

/**
 * ctx: { stage, features[], known:Set(synergyId), sense, recipesFound:Set, combos:Set, failReduce, capacityBonus }
 */
export function evaluate(bench, ctx) {
  const feats = new Set(ctx.features || [])
  const cells = benchCells(bench)
  const at = new Map(cells.map((c) => [c.key, c]))
  const neighbors = (c) =>
    [keyOf(c.x + 1, c.y), keyOf(c.x - 1, c.y), keyOf(c.x, c.y + 1), keyOf(c.x, c.y - 1)].map((k) => at.get(k)).filter(Boolean)

  // 소프트웨어는 연산 모듈과 맞닿아야 작동 (STAGE 4+)
  const inactive = new Set()
  if (feats.has('software')) {
    for (const c of cells) if (c.part.cat === 'software' && !neighbors(c).some((n) => n.part.cat === 'compute')) inactive.add(c.key)
  }
  const activeCells = cells.filter((c) => !inactive.has(c.key))

  const base = zero()
  let heat = 0
  for (const c of activeCells) {
    addStats(base, c.part.stats)
    heat += c.part.heat || 0
  }

  // 맞닿음(링크)과 시너지
  const links = []
  const synCount = {}
  const synEffect = zero()
  const unknownEffect = zero()
  let synHeat = 0
  let unknownHeat = 0
  for (const c of cells) {
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ]) {
      const n = at.get(keyOf(c.x + dx, c.y + dy))
      if (!n) continue
      const live = !inactive.has(c.key) && !inactive.has(n.key)
      const syns = live ? SYNERGIES.filter((s) => matchPair(s, c.part, n.part)) : []
      links.push({
        a: { x: c.x, y: c.y },
        b: { x: n.x, y: n.y },
        dir: dx ? 'h' : 'v',
        synergies: syns.map((s) => ({ id: s.id, known: ctx.known?.has(s.id) })),
      })
      for (const s of syns) {
        synCount[s.id] = (synCount[s.id] || 0) + 1
        addStats(synEffect, s.effect)
        synHeat += s.heat || 0
        if (!ctx.known?.has(s.id) && !ctx.sense) {
          addStats(unknownEffect, s.effect)
          unknownHeat += s.heat || 0
        }
      }
    }
  }
  const synergies = Object.entries(synCount).map(([id, times]) => ({
    id,
    times,
    syn: SYNERGIES.find((s) => s.id === id),
    known: !!ctx.known?.has(id),
  }))

  // 레시피 판정
  const counts = {}
  for (const c of cells) counts[c.id] = (counts[c.id] || 0) + 1
  const catsPresent = new Set(cells.map((c) => c.part.cat))
  const adjacentIds = (a, b) =>
    cells.some((c) => c.id === a && neighbors(c).some((n) => n.id === b))
  let recipe = null
  let best = -1
  for (const r of RECIPES) {
    const req = Object.entries(r.parts)
    if (!req.every(([id, n]) => (counts[id] || 0) >= n)) continue
    if (r.link && !adjacentIds(r.link[0], r.link[1])) continue
    if (r.allCats && !r.allCats.every((cat) => catsPresent.has(cat))) continue
    const weight = req.reduce((s, [, n]) => s + n, 0) + (r.allCats ? r.allCats.length : 0) + (r.link ? 0.5 : 0)
    if (weight > best) {
      best = weight
      recipe = r
    }
  }
  const recipeKnown = recipe ? !!ctx.recipesFound?.has(recipe.id) : false

  const stats = addStats(addStats(zero(), base), synEffect)
  heat += synHeat
  if (recipe) {
    addStats(stats, recipe.bonus)
    heat += recipe.heat || 0
  }

  // 다양성 보너스(창의성) & 첫 시도 보너스
  const diversity = Math.max(0, catsPresent.size - 2)
  stats.cre += diversity
  const signature = comboSignature(bench)
  const novel = cells.length >= 2 && !ctx.combos?.has(signature)
  if (novel) stats.cre += 2

  // 부피 (STAGE 2+)
  let volume = 0
  let capacity = 0
  let over = 0
  if (feats.has('size')) {
    volume = cells.reduce((s, c) => s + (c.part.size ?? 1), 0)
    const shells = cells.filter((c) => c.part.cat === 'shell').length
    capacity = 5 + shells * 2 + (ctx.capacityBonus || 0)
    over = Math.max(0, volume - capacity)
    stats.sta -= over * 2
  }

  // 전력 수지 (STAGE 3+)
  let supply = 0
  let demand = 0
  let powerOk = true
  if (feats.has('power')) {
    for (const c of activeCells) {
      if (c.part.power > 0) supply += c.part.power
      else demand += -c.part.power
    }
    powerOk = demand <= supply
    if (!powerOk) stats.pow = Math.floor(stats.pow * 0.5)
  }

  for (const k of STAT_KEYS) stats[k] = Math.max(0, Math.round(stats[k]))
  heat = Math.max(0, Math.round(heat))

  // 미리보기(알려진 정보만)
  const preview = { ...stats }
  let previewHeat = heat
  for (const k of STAT_KEYS) preview[k] = Math.max(0, preview[k] - unknownEffect[k])
  previewHeat = Math.max(0, previewHeat - unknownHeat)
  if (recipe && !recipeKnown) {
    for (const k of STAT_KEYS) preview[k] = Math.max(0, preview[k] - (recipe.bonus[k] || 0))
    previewHeat = Math.max(0, previewHeat - (recipe.heat || 0))
  }
  const hiddenBonus = synergies.some((s) => !s.known && !ctx.sense) || (recipe && !recipeKnown)

  // 실패 확률
  const n = cells.length
  const overheat = Math.max(0, heat - stats.sta)
  let fail = 0.04 + Math.max(0, n - 2) * 0.025 + overheat * 0.035 + over * 0.03 + (powerOk ? 0 : 0.1)
  fail -= ctx.failReduce || 0
  fail = n < 2 ? 0 : clamp(fail, 0.02, 0.8)

  // 유형 & 이름
  const catCount = {}
  for (const c of cells) catCount[c.part.cat] = (catCount[c.part.cat] || 0) + 1
  const topCat = Object.entries(catCount).sort((a, b) => b[1] - a[1])[0]?.[0]
  const type =
    catsPresent.size >= 5
      ? { id: 'mixed', name: '잡동사니 융합형', noun: '융합체' }
      : topCat
        ? { id: topCat, ...TYPE_BY_CAT[topCat] }
        : null
  const tagCount = {}
  for (const c of cells) for (const t of c.part.tags) tagCount[t] = (tagCount[t] || 0) + 1
  const topTag = Object.entries(tagCount).sort((a, b) => b[1] - a[1])[0]?.[0]
  const autoName = type ? `${TAG_ADJ[topTag] || '수상한'} ${type.noun}` : ''

  const score = STAT_KEYS.reduce((s, k) => s + stats[k], 0)

  return {
    cells,
    count: n,
    links,
    synergies,
    recipe,
    recipeKnown,
    stats,
    heat,
    preview,
    previewHeat,
    hiddenBonus,
    diversity,
    novel,
    signature,
    volume,
    capacity,
    over,
    supply,
    demand,
    powerOk,
    inactive: [...inactive],
    hasSoftware: cells.some((c) => c.part.cat === 'software') && inactive.size === 0,
    fail,
    type,
    autoName,
    score,
    catsPresent: [...catsPresent],
  }
}

export function deviceGrade(score, stage = 1) {
  const s = score / (stage * 0.9 + 0.1)
  if (s >= 85) return '국보급'
  if (s >= 62) return '걸작'
  if (s >= 42) return '쓸만한 발명품'
  if (s >= 22) return '시제품'
  return '잡동사니'
}

export const heatState = (heat, sta) => {
  if (heat <= 0) return { label: '냉각', level: 0 }
  if (heat <= sta * 0.5) return { label: '쾌적', level: 1 }
  if (heat <= sta) return { label: '따뜻함', level: 2 }
  return { label: '과열 위험', level: 3 }
}

export const catColor = (cat) => CATEGORIES[cat]?.color || '#999'
