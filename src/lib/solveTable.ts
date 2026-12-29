import type { AverageTrimming, Solve, StatPrecision } from '../types'
import { formatEffectiveSolveTime, formatStatValue } from './format'
import { tagKey } from './solveTags'
import { calculateRollingAverages, effectiveTimeMs, roundAggregateMs, type StatValue } from './stats'

/**
 * Session mean and each solve's signed distance from it. Bars reach full length
 * at the 90th percentile distance, so one very slow solve cannot flatten the rest.
 */
export function solvePace(solves: readonly Solve[]) {
  const times = solves.map(effectiveTimeMs)
  const completed = times.filter(time => time !== null)
  const meanMs = completed.length
    ? roundAggregateMs(completed.reduce((sum, time) => sum + time, 0) / completed.length) : null
  const deltas = times.map(time => time === null || meanMs === null ? null : time - meanMs)
  const distances = completed.map(time => Math.abs(time - meanMs!)).sort((a, b) => a - b)
  const maxDeltaMs = distances.at(-1) ?? 0
  const slowestMs = completed.reduce((most, time) => Math.max(most, time), 0)
  const scaleMs = distances[Math.ceil(distances.length * 0.9) - 1] || 1
  return { meanMs, deltas, maxDeltaMs, slowestMs, share: (deltaMs: number) => Math.min(1, Math.abs(deltaMs) / scaleMs) }
}

export type SolveColumn = 1 | 5 | 12
export interface SolveSort {
  column: SolveColumn
  descending: boolean
}

// Arrays always use the original newest-first indices, including in a filtered,
// sorted or partially collapsed table. Missing windows differ from DNFs.
export function solveTableData(solves: readonly Solve[], sizes: readonly (5 | 12)[], trimming?: AverageTrimming) {
  const values = new Map<SolveColumn, StatValue[]>()
  values.set(1, solves.map(solve => {
    const ms = effectiveTimeMs(solve)
    return ms === null ? { status: 'dnf' } : { status: 'value', ms }
  }))
  for (const size of sizes) values.set(size, calculateRollingAverages(solves, size, trimming))

  const records = new Map<SolveColumn, Set<number>>()
  for (const [column, series] of values) {
    let best = Infinity
    const indices = new Set<number>()
    for (let i = series.length - 1; i >= 0; i--) {
      const result = series[i]!
      if (result.status === 'value' && result.ms < best) {
        indices.add(i)
        best = result.ms
      }
    }
    records.set(column, indices)
  }

  function display(index: number, column: SolveColumn, precision?: StatPrecision) {
    if (column === 1) {
      const solve = solves[index]!
      return formatEffectiveSolveTime(solve) + (solve.penalty === '+2' ? '+' : '')
    }
    const result = values.get(column)?.[index]
    return result ? formatStatValue(result, precision) : '-'
  }

  function matches(number: number, query: string, precision?: StatPrecision) {
    if (query.startsWith('#')) return query === '#' + number
    const index = solves.length - number
    const { comment, tags } = solves[index]!
    if (String(number) === query || comment.toLowerCase().includes(query)) return true
    if (tags?.some(tag => tagKey(tag).includes(query))) return true
    for (const column of values.keys()) {
      if (display(index, column, precision).toLowerCase().includes(query)) return true
    }
    return false
  }

  function compare(a: number, b: number, sort: SolveSort) {
    const series = values.get(sort.column)!
    const x = series[solves.length - a]
    const y = series[solves.length - b]
    // In either direction, keep timed results first, then DNFs, then blanks.
    if (!x || !y) return Number(!x) - Number(!y)
    if (x.status === 'dnf' || y.status === 'dnf') return Number(x.status === 'dnf') - Number(y.status === 'dnf')
    return sort.descending ? y.ms - x.ms : x.ms - y.ms
  }

  return { records, display, matches, compare }
}
