import type { AverageTrimming, Solve } from '../types'
import type { StatInsightKind } from './statInsights'
import {
  calculateMeanFromTimes,
  calculateRollingAverages,
  effectiveTimeMs,
  isValue,
  type StatResult,
} from './stats'

/** The solves behind one statistic. `id` is the newest solve in the window. */
export interface StatWindow {
  id: string
  size: number
  /** Every solve counts, unlike a trimmed average. */
  mean: boolean
}

/**
 * Finds the solves behind a Current or Best value. `solves` is newest-first.
 * When several windows tie for the best, the earliest one set the record.
 */
export function findStatWindow(
  solves: readonly Solve[],
  which: 'current' | 'best',
  kind: StatInsightKind,
  size: number | null,
  trimming: AverageTrimming,
): StatWindow | null {
  const count = kind === 'single' ? 1 : kind === 'mo3' ? 3 : size
  if (count === null || solves.length < count) return null
  let start = 0
  if (which === 'best') {
    const times = solves.map(effectiveTimeMs)
    const results: StatResult[] = kind === 'average'
      ? calculateRollingAverages(solves, count, trimming)
      : kind === 'mo3'
        ? times.slice(2).map((_, index) => calculateMeanFromTimes(times.slice(index, index + 3)))
        : times.map(ms => ms === null ? { status: 'dnf' } : { status: 'value', ms })
    let best = Infinity
    start = -1
    results.forEach((result, index) => {
      if (isValue(result) && result.ms <= best) {
        best = result.ms
        start = index
      }
    })
  }
  const newest = solves[start]
  return newest ? { id: newest.id, size: count, mean: kind === 'mo3' } : null
}
