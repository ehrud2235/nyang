// 날짜만 쓰는 값(LocalDate = 'YYYY-MM-DD')을 다루는 순수 함수.
// - 계산은 Date.UTC 기반 "epoch day"로 하므로 시간대·서머타임 영향을 받지 않는다.
// - '오늘'은 사용자 지역 시간대의 연·월·일로 만든다.
// - new Date('YYYY-MM-DD')(UTC로 해석되어 하루 밀릴 수 있음)는 사용하지 않는다. (DEC-11)
import type { LocalDate, RepeatUnit, Timestamp } from './types'

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 86_400_000
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function isValidLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') return false
  const m = DATE_RE.exec(value)
  if (!m) return false
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (y < 1900 || y > 2999 || mo < 1 || mo > 12 || d < 1) return false
  return d <= daysInMonth(y, mo)
}

function parts(date: LocalDate): [number, number, number] {
  const m = DATE_RE.exec(date)
  if (!m || !isValidLocalDate(date)) throw new RangeError(`잘못된 날짜: ${date}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

export function makeLocalDate(year: number, month: number, day: number): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`
}

export function toEpochDay(date: LocalDate): number {
  const [y, m, d] = parts(date)
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS)
}

export function fromEpochDay(day: number): LocalDate {
  const dt = new Date(day * DAY_MS)
  return makeLocalDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromEpochDay(toEpochDay(date) + days)
}

/** to - from (일). 같은 날이면 0, to가 미래면 양수 */
export function diffDays(from: LocalDate, to: LocalDate): number {
  return toEpochDay(to) - toEpochDay(from)
}

/** 월 더하기. 해당 월에 같은 날이 없으면 그 달의 마지막 날 (1/31 + 1개월 = 2/28 또는 2/29) */
export function addMonths(date: LocalDate, months: number): LocalDate {
  const [y, m, d] = parts(date)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = total - ny * 12 + 1
  return makeLocalDate(ny, nm, Math.min(d, daysInMonth(ny, nm)))
}

export function addInterval(date: LocalDate, every: number, unit: RepeatUnit): LocalDate {
  switch (unit) {
    case 'DAY':
      return addDays(date, every)
    case 'WEEK':
      return addDays(date, every * 7)
    case 'MONTH':
      return addMonths(date, every)
    case 'YEAR':
      return addMonths(date, every * 12)
  }
}

/** Date 객체의 '지역' 날짜 */
export function localDateOf(date: Date): LocalDate {
  return makeLocalDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

export function todayLocal(now: Date = new Date()): LocalDate {
  return localDateOf(now)
}

export function nowTimestamp(now: Date = new Date()): Timestamp {
  return now.toISOString()
}

/** 한 번의 저장에서 사건을 여러 개 만들 때 입력 순서를 보존하기 위해 ms 단위로 늦춘 시각 */
export function offsetTimestamp(ts: Timestamp, ms: number): Timestamp {
  return ms === 0 ? ts : new Date(Date.parse(ts) + ms).toISOString()
}

/** 기록 시각(UTC)을 사용자 지역 날짜로 */
export function localDateOfTimestamp(ts: Timestamp): LocalDate {
  return localDateOf(new Date(ts))
}

export function weekdayOf(date: LocalDate): string {
  return WEEKDAYS[new Date(toEpochDay(date) * DAY_MS).getUTCDay()]!
}

/** 2026.12.08 (화) */
export function formatDate(date: LocalDate | null | undefined, withWeekday = true): string {
  if (!date || !isValidLocalDate(date)) return '—'
  const [y, m, d] = parts(date)
  const base = `${y}.${pad(m)}.${pad(d)}`
  return withWeekday ? `${base} (${weekdayOf(date)})` : base
}

/** 기록 시각을 지역 시간으로: 2026.12.08 14:05 */
export function formatTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return '—'
  const dt = new Date(ts)
  if (Number.isNaN(dt.getTime())) return '—'
  return `${dt.getFullYear()}.${pad(dt.getMonth() + 1)}.${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

/** 마감까지 남은 일수 표시: D-Day, D-3, 2일 지남 */
export function dDayLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'D-Day'
  if (daysLeft > 0) return `D-${daysLeft}`
  return `${-daysLeft}일 지남`
}

/** 과거·미래 상대 표현: 오늘, 어제, 3일 전, 내일, 5일 후 */
export function relativeDayLabel(today: LocalDate, date: LocalDate): string {
  const d = diffDays(today, date)
  if (d === 0) return '오늘'
  if (d === -1) return '어제'
  if (d === 1) return '내일'
  return d < 0 ? `${-d}일 전` : `${d}일 후`
}
