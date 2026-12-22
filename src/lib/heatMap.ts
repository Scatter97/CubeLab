import type { Session } from '../types'

const HEAT_START = Date.UTC(2000, 0)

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
