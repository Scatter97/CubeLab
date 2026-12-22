import type { Session } from '../types'

export type Period = 'day' | 'week' | 'month' | 'year'
const DAY = 86_400_000
const HEAT_START = Date.UTC(2000, 0)

// Use UTC only as a calendar coordinate. Subtracting hours from the original
// timestamp would move the cutoff on days with a daylight saving transition.
export function periodIndex(timestamp: number, period: Period, hour: number, weekStart: number): number {
  const date = new Date(timestamp)
  const day = date.getDate() - Number(date.getHours() < hour)
  date.setUTCFullYear(date.getFullYear(), date.getMonth(), day)
  if (period === 'year') return date.getUTCFullYear()
  if (period === 'month') return date.getUTCFullYear() * 12 + date.getUTCMonth()
  const serial = Math.floor(date.getTime() / DAY)
  // Jan 1, 1970 was a Thursday.
  return period === 'week' ? Math.floor((serial + 4 - weekStart) / 7) : serial
}

export function periodDate(index: number, period: Period, weekStart: number): Date {
  if (period === 'day') return new Date(index * DAY)
  if (period === 'week') return new Date((index * 7 + weekStart - 4) * DAY)
  const date = new Date(0)
  if (period === 'month') date.setUTCFullYear(0, index, 1)
  else date.setUTCFullYear(index, 0, 1)
  return date
}

interface Count { valid: number; total: number }

export function countPeriods(sessions: readonly Session[], period: Period, hour: number, weekStart: number) {
  return sessions.map(({ id, name, solves }) => {
    const counts = new Map<number, Count>()
    for (const solve of solves) {
      const index = periodIndex(solve.createdAt, period, hour, weekStart)
      if (!Number.isFinite(index)) continue
      let count = counts.get(index)
      if (!count) {
        count = { valid: 0, total: 0 }
        counts.set(index, count)
      }
      count.total++
      if (solve.penalty !== 'dnf') count.valid++
    }
    return { id, name, counts }
  }).filter(row => row.counts.size)
}

interface HeatMonth {
  year: number
  month: number
  start: number
  days: number[]
  total: number
}

/** Only allocate active months, even if imported dates are decades apart. */
export function heatMonths(sessions: readonly Session[]): HeatMonth[] {
  const months = new Map<number, HeatMonth>()
  for (const session of sessions) {
    for (const solve of session.solves) {
      // Match csTimer's heat map cutoff for missing/placeholder dates.
      if (solve.createdAt < HEAT_START) continue
      const date = new Date(solve.createdAt)
      const year = date.getFullYear()
      if (!Number.isFinite(year)) continue
      const month = date.getMonth()
      const key = year * 12 + month
      let entry = months.get(key)
      if (!entry) {
        const start = new Date(Date.UTC(year, month, 1)).getUTCDay()
        // Gregorian leap years repeat every 400 years. Stay inside the Date range.
        const length = new Date(Date.UTC(2000 + year % 400, month + 1, 0)).getUTCDate()
        entry = { year, month, start, days: Array<number>(length).fill(0), total: 0 }
        months.set(key, entry)
      }
      const index = date.getDate() - 1
      entry.days[index] = entry.days[index]! + 1
      entry.total++
    }
  }
  return [...months.values()].sort((a, b) => a.year - b.year || a.month - b.month)
}

export function heatLevel(count: number): number {
  if (!count) return 0
  if (count < 10) return 1
  if (count < 30) return 2
  return count < 100 ? 3 : 4
}
