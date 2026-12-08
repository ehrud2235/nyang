export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const rand = (a, b) => a + Math.random() * (b - a)
export const randInt = (a, b) => Math.floor(rand(a, b + 1))
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
export const pickWeighted = (arr, w = (x) => x.weight ?? 1) => {
  const total = arr.reduce((s, x) => s + w(x), 0)
  let r = Math.random() * total
  for (const x of arr) {
    r -= w(x)
    if (r <= 0) return x
  }
  return arr[arr.length - 1]
}
export const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`
export const fmtHour = (h) => `${String(Math.floor(h)).padStart(2, '0')}:00`
export const keyOf = (x, y) => `${x},${y}`
export const parseKey = (k) => k.split(',').map(Number)
