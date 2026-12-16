// UT-DATE: 날짜 계산과 시간대 경계 (NFR-05, DEC-11)
import { afterAll, describe, expect, it } from 'vitest'
import {
  addDays,
  addInterval,
  addMonths,
  dDayLabel,
  diffDays,
  formatDate,
  isValidLocalDate,
  localDateOfTimestamp,
  relativeDayLabel,
  todayLocal,
  weekdayOf,
} from '../../src/domain/dates'

const ORIGINAL_TZ = process.env.TZ
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ
  else process.env.TZ = ORIGINAL_TZ
})

describe('UT-DATE-01 날짜 형식 검사', () => {
  it.each([
    ['2026-12-16', true],
    ['2024-02-29', true], // 윤년
    ['2026-02-29', false], // 평년
    ['2100-02-29', false], // 100의 배수 평년
    ['2000-02-29', true], // 400의 배수 윤년
    ['2026-04-31', false],
    ['2026-13-01', false],
    ['2026-00-10', false],
    ['2026-1-5', false],
    ['20261216', false],
    ['1899-12-31', false],
    ['', false],
  ])('%s → %s', (value, expected) => {
    expect(isValidLocalDate(value)).toBe(expected)
  })
  it('문자열이 아니면 false', () => {
    expect(isValidLocalDate(null)).toBe(false)
    expect(isValidLocalDate(20261216)).toBe(false)
  })
})

describe('UT-DATE-02 날짜 더하기·차이', () => {
  it('월·연 경계를 넘는다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29')
    expect(addDays('2026-12-08', 7)).toBe('2026-12-15')
  })
  it('차이는 to - from', () => {
    expect(diffDays('2026-12-16', '2026-12-16')).toBe(0)
    expect(diffDays('2026-12-16', '2026-12-19')).toBe(3)
    expect(diffDays('2026-12-16', '2026-12-13')).toBe(-3)
    expect(diffDays('2025-12-16', '2026-12-16')).toBe(365)
    expect(diffDays('2024-01-01', '2025-01-01')).toBe(366)
  })
  it('월 더하기는 말일로 맞춘다', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29')
    expect(addMonths('2026-03-31', 1)).toBe('2026-04-30')
    expect(addMonths('2026-11-15', 2)).toBe('2027-01-15')
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15')
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28')
  })
  it('반복 간격', () => {
    expect(addInterval('2026-12-16', 3, 'DAY')).toBe('2026-12-19')
    expect(addInterval('2026-12-16', 2, 'WEEK')).toBe('2026-12-30')
    expect(addInterval('2026-12-16', 3, 'MONTH')).toBe('2027-03-16')
    expect(addInterval('2026-12-16', 1, 'YEAR')).toBe('2027-12-16')
  })
  it('잘못된 날짜로 계산하면 예외', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError)
  })
})

describe('UT-DATE-03 표시 형식', () => {
  it('요일과 함께 표시', () => {
    expect(weekdayOf('2026-12-16')).toBe('수')
    expect(formatDate('2026-12-08')).toBe('2026.12.08 (화)')
    expect(formatDate('2026-12-08', false)).toBe('2026.12.08')
    expect(formatDate(null)).toBe('—')
  })
  it('D-day 표시', () => {
    expect(dDayLabel(0)).toBe('D-Day')
    expect(dDayLabel(3)).toBe('D-3')
    expect(dDayLabel(-2)).toBe('2일 지남')
  })
  it('상대 날짜', () => {
    expect(relativeDayLabel('2026-12-16', '2026-12-16')).toBe('오늘')
    expect(relativeDayLabel('2026-12-16', '2026-12-15')).toBe('어제')
    expect(relativeDayLabel('2026-12-16', '2026-12-17')).toBe('내일')
    expect(relativeDayLabel('2026-12-16', '2026-12-10')).toBe('6일 전')
    expect(relativeDayLabel('2026-12-16', '2026-12-26')).toBe('10일 후')
  })
})

// 같은 순간(UTC 2026-12-15 15:30)이 시간대마다 다른 '오늘'이 되어야 한다.
describe('UT-DATE-04 시간대별 오늘 날짜', () => {
  const instant = new Date(Date.UTC(2026, 11, 15, 15, 30, 0))
  it.each([
    ['Asia/Seoul', '2026-12-16', 0], // UTC+9 → 00:30
    ['America/Los_Angeles', '2026-12-15', 7], // UTC-8 → 07:30
    ['Pacific/Kiritimati', '2026-12-16', 5], // UTC+14 → 05:30
    ['Pacific/Pago_Pago', '2026-12-15', 4], // UTC-11 → 04:30
    ['UTC', '2026-12-15', 15],
  ])('%s', (tz, expected, hour) => {
    process.env.TZ = tz
    // 시간대 변경이 실제로 적용되었는지 먼저 확인한다 (적용 안 되면 테스트가 의미 없음).
    expect(instant.getHours()).toBe(hour)
    expect(todayLocal(instant)).toBe(expected)
    expect(localDateOfTimestamp(instant.toISOString())).toBe(expected)
  })

  it('서울 자정 직전·직후', () => {
    process.env.TZ = 'Asia/Seoul'
    expect(todayLocal(new Date('2026-12-16T14:59:59.999Z'))).toBe('2026-12-16')
    expect(todayLocal(new Date('2026-12-16T15:00:00.000Z'))).toBe('2026-12-17')
  })

  it('서머타임 전환일에도 날짜 계산은 하루 단위로 정확하다', () => {
    process.env.TZ = 'America/Los_Angeles'
    // 2026-03-08 02:00 서머타임 시작 (하루가 23시간)
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08')
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09')
    expect(diffDays('2026-03-07', '2026-03-09')).toBe(2)
    expect(diffDays('2026-10-31', '2026-11-02')).toBe(2) // 서머타임 종료 (25시간)
    expect(todayLocal(new Date('2026-03-08T09:30:00Z'))).toBe('2026-03-08') // 01:30 PST
    expect(todayLocal(new Date('2026-03-08T10:30:00Z'))).toBe('2026-03-08') // 03:30 PDT
    expect(todayLocal(new Date('2026-03-09T06:59:00Z'))).toBe('2026-03-08') // 23:59 PDT
  })

  it("'YYYY-MM-DD'를 Date로 바꾸지 않으므로 음수 시간대에서도 하루 밀리지 않는다", () => {
    process.env.TZ = 'Pacific/Pago_Pago'
    expect(formatDate('2026-12-16')).toBe('2026.12.16 (수)')
    expect(weekdayOf('2026-12-16')).toBe('수')
    // 비교: 잘못된 방식은 하루 전 날짜가 나온다
    expect(new Date('2026-12-16').getDate()).toBe(15)
  })
})
