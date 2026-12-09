import { HALL, SEATS, SEAT_BOX, PODIUM, TEACHER, seatPos } from './constants.js'

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a)
export const chance = (p) => Math.random() < p
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

export function angleTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ)
}

export function turnToward(cur, target, maxStep) {
  const d = wrapAngle(target - cur)
  if (Math.abs(d) <= maxStep) return wrapAngle(target)
  return wrapAngle(cur + Math.sign(d) * maxStep)
}

export function dist(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz)
}

// 선생님 시야 원뿔 안에 있는가
export function inCone(t, x, z, range = TEACHER.coneRange, half = TEACHER.coneHalf) {
  const dx = x - t.x
  const dz = z - t.z
  const d = Math.hypot(dx, dz)
  if (d > range) return false
  if (d < 0.7) return true
  const a = Math.atan2(dx, dz)
  return Math.abs(wrapAngle(a - t.angle)) <= half
}

export function weighted(entries) {
  let total = 0
  for (const [, w] of entries) total += w
  let r = Math.random() * total
  for (const [k, w] of entries) {
    r -= w
    if (r <= 0) return k
  }
  return entries[entries.length - 1][0]
}

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

// ---------- 충돌 ----------

export const OBSTACLES = (() => {
  const boxes = []
  for (let i = 0; i < SEATS; i++) {
    const p = seatPos(i)
    boxes.push({ x0: p.x - SEAT_BOX.hx, x1: p.x + SEAT_BOX.hx, z0: p.z + SEAT_BOX.z0, z1: p.z + SEAT_BOX.z1 })
  }
  boxes.push({ x0: PODIUM.x - PODIUM.hx, x1: PODIUM.x + PODIUM.hx, z0: PODIUM.z - PODIUM.hz, z1: PODIUM.z + PODIUM.hz })
  return boxes
})()

function pushOut(p, r) {
  for (const b of OBSTACLES) {
    const cx = clamp(p.x, b.x0, b.x1)
    const cz = clamp(p.z, b.z0, b.z1)
    const dx = p.x - cx
    const dz = p.z - cz
    const d2 = dx * dx + dz * dz
    if (d2 >= r * r) continue
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2)
      p.x = cx + (dx / d) * r
      p.z = cz + (dz / d) * r
    } else {
      // 상자 안에 들어간 경우: 가장 가까운 면으로
      const opts = [
        [b.x0 - r - p.x, 0],
        [b.x1 + r - p.x, 0],
        [0, b.z0 - r - p.z],
        [0, b.z1 + r - p.z],
      ]
      opts.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]))
      p.x += opts[0][0]
      p.z += opts[0][1]
    }
  }
  p.x = clamp(p.x, HALL.minX + r, HALL.maxX - r)
  p.z = clamp(p.z, HALL.minZ + r, HALL.maxZ - r)
  return p
}

export function moveCircle(x, z, dx, dz, r = TEACHER.radius) {
  // 축 분리 + 밀어내기. 작은 단계로 나눠 터널링 방지
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15))
  const p = { x, z }
  for (let i = 0; i < steps; i++) {
    p.x += dx / steps
    pushOut(p, r)
    p.z += dz / steps
    pushOut(p, r)
  }
  return p
}

export function blockedAt(x, z, r = TEACHER.radius) {
  if (x < HALL.minX + r || x > HALL.maxX - r || z < HALL.minZ + r || z > HALL.maxZ - r) return true
  for (const b of OBSTACLES) {
    const cx = clamp(x, b.x0, b.x1)
    const cz = clamp(z, b.z0, b.z1)
    if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true
  }
  return false
}

// ---------- 길찾기 (봇 선생님용 격자 BFS) ----------

const CELL = 0.3
const GW = Math.ceil((HALL.maxX - HALL.minX) / CELL)
const GH = Math.ceil((HALL.maxZ - HALL.minZ) / CELL)
let GRID = null

function grid() {
  if (GRID) return GRID
  GRID = new Uint8Array(GW * GH)
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const x = HALL.minX + (i + 0.5) * CELL
      const z = HALL.minZ + (j + 0.5) * CELL
      GRID[j * GW + i] = blockedAt(x, z, TEACHER.radius + 0.06) ? 1 : 0
    }
  return GRID
}

const toCell = (x, z) => [clamp(Math.floor((x - HALL.minX) / CELL), 0, GW - 1), clamp(Math.floor((z - HALL.minZ) / CELL), 0, GH - 1)]
const fromCell = (i, j) => ({ x: HALL.minX + (i + 0.5) * CELL, z: HALL.minZ + (j + 0.5) * CELL })

function nearestFree(i, j) {
  const g = grid()
  if (!g[j * GW + i]) return [i, j]
  for (let r = 1; r < 12; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        const a = i + di
        const b = j + dj
        if (a < 0 || b < 0 || a >= GW || b >= GH) continue
        if (!g[b * GW + a]) return [a, b]
      }
  return [i, j]
}

export function findPath(fx, fz, tx, tz) {
  const g = grid()
  const [si, sj] = nearestFree(...toCell(fx, fz))
  const [ei, ej] = nearestFree(...toCell(tx, tz))
  const prev = new Int32Array(GW * GH).fill(-1)
  const start = sj * GW + si
  const end = ej * GW + ei
  prev[start] = start
  const q = [start]
  let head = 0
  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ]
  while (head < q.length) {
    const c = q[head++]
    if (c === end) break
    const ci = c % GW
    const cj = (c - ci) / GW
    for (const [di, dj] of dirs) {
      const ni = ci + di
      const nj = cj + dj
      if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue
      const n = nj * GW + ni
      if (g[n] || prev[n] !== -1) continue
      if (di && dj && (g[cj * GW + ni] || g[nj * GW + ci])) continue
      prev[n] = c
      q.push(n)
    }
  }
  if (prev[end] === -1) return []
  const cells = []
  for (let c = end; c !== start; c = prev[c]) cells.push(c)
  cells.reverse()
  // 직선으로 갈 수 있는 점은 건너뛴다
  const pts = cells.map((c) => fromCell(c % GW, Math.floor(c / GW)))
  const out = []
  let cur = { x: fx, z: fz }
  let k = 0
  while (k < pts.length) {
    let far = k
    for (let m = pts.length - 1; m > k; m--) {
      if (clearLine(cur, pts[m])) {
        far = m
        break
      }
    }
    out.push(pts[far])
    cur = pts[far]
    k = far + 1
  }
  return out
}

function clearLine(a, b) {
  const d = dist(a.x, a.z, b.x, b.z)
  const n = Math.ceil(d / 0.15)
  for (let i = 1; i <= n; i++) {
    const t = i / n
    if (blockedAt(lerp(a.x, b.x, t), lerp(a.z, b.z, t), TEACHER.radius + 0.04)) return false
  }
  return true
}
