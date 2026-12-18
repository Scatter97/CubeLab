import type { Solve } from '../types'
import { effectiveTimeMs } from './stats'

export interface DistributionRow {
  startMs: number
  endMs: number
  count: number
  total: number
  streak: number
}

const intervals = [100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000]

// Aim for about eight rows. An isolated slow solve still gets its own row,
// without compressing the rest of the session into a single interval.
function intervalMs(min: number, secondMax: number, max: number, count: number) {
  const high = count >= 5 && max - secondMax > secondMax - min ? secondMax : max
  const target = Math.max((high - min) / 8, min >= 600_000 ? 1000 : 100)
  return intervals.find(step => step >= target) ?? Math.ceil(target / 60_000) * 60_000
}

/** Input is newest first. Indices include DNFs, which end every current streak. */
export function timeDistribution(solves: readonly Solve[]) {
  let min = Infinity
  let max = -Infinity
  let secondMax = -Infinity
  let validCount = 0
  let firstMiss = solves.length
  const times = solves.map((solve, index) => {
    const time = effectiveTimeMs(solve)
    if (time === null || !Number.isFinite(time)) {
      firstMiss = Math.min(firstMiss, index)
      return null
    }
    validCount++
    min = Math.min(min, time)
    secondMax = Math.max(secondMax, Math.min(time, max))
    max = Math.max(max, time)
    return time
  })

  const rows: DistributionRow[] = []
  if (!validCount) return { rows, validCount, peak: 0 }

  const step = intervalMs(min, secondMax, max, validCount)
  const buckets = new Map<number, { count: number; newest: number }>()
  let peak = 0
  times.forEach((time, index) => {
    if (time === null) return
    const start = Math.floor(time / step) * step
    const bucket = buckets.get(start) ?? { count: 0, newest: index }
    bucket.count++
    buckets.set(start, bucket)
    peak = Math.max(peak, bucket.count)
  })

  // At each upper bound, the first miss is the newest DNF or slower bucket.
  // Only after emitting this row does its newest solve become a miss.
  let total = validCount
  for (const startMs of [...buckets.keys()].sort((a, b) => b - a)) {
    const { count, newest } = buckets.get(startMs)!
    rows.push({ startMs, endMs: startMs + step, count, total, streak: firstMiss })
    firstMiss = Math.min(firstMiss, newest)
    total -= count
  }
  return { rows: rows.reverse(), validCount, peak }
}
