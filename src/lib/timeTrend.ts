import { calculateAverage, calculateMeanOf3, calculateRollingAverages, effectiveTimeMs } from './stats'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import { formatTime } from './format'
import type { AverageTrimming, Solve, TimeTrendCutoff } from '../types'

export type SeriesId = 'single' | 'ao5' | 'ao12' | 'ao25' | 'ao50' | 'ao100' | 'ao200' | 'ao500' | 'ao1000' | 'custom'

export interface TrendPoint {
  index: number
  solve: Solve
  singleMs: number | null
  personalBest: boolean
  averages: Partial<Record<`ao${number}`, number | null>>
}

/**
 * Latest chronological lifetime PB. The newest solve need not be a PB, so the
 * current-PB ring can sit before the final plotted point.
 */
export function latestPersonalBest(points: readonly TrendPoint[]): TrendPoint | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (points[index]?.personalBest) return points[index]!
  }
  return null
}

/** Preserve solve order and use the same penalty/precision rules as session stats. */
export function buildTrendData(solvesNewestFirst: readonly Solve[], seriesSizes: number[], trimming: AverageTrimming = DEFAULT_AVERAGE_TRIMMING): TrendPoint[] {
  const chrono = [...solvesNewestFirst].reverse()
  const sizes = [...new Set(seriesSizes.filter((n) => Number.isInteger(n) && n >= 3 && n <= 10000))]
  let best = Infinity
  const points: TrendPoint[] = chrono.map((solve, index) => {
    const singleMs = effectiveTimeMs(solve)
    const personalBest = singleMs !== null && singleMs < best
    if (singleMs !== null) best = Math.min(best, singleMs)
    return { index: index + 1, solve, singleMs, personalBest, averages: {} }
  })
  for (const size of sizes) {
    for (let index = 0; index < Math.min(size - 1, points.length); index++) points[index]!.averages[`ao${size}`] = null
    calculateRollingAverages(chrono, size, trimming).forEach((result, start) => {
      points[start + size - 1]!.averages[`ao${size}`] = result.status === 'value' ? result.ms : null
    })
  }
  return points
}

/** Robust upper-fence presets for the Time Trend Auto Y scale. */
export const TREND_CUTOFF_PRESETS: Readonly<Record<TimeTrendCutoff, { iqr: number; q3: number }>> = {
  gentle: { iqr: 4, q3: 1.75 },
  balanced: { iqr: 3, q3: 1.5 },
  strong: { iqr: 2, q3: 1.25 },
}

/**
 * Upper limit for the Time Trend Auto Y scale.
 *
 * Extreme slow singles are detected with a far-out Tukey fence selected by the
 * cutoff preset, floored at a multiple of Q3 so a low-variance session does not
 * collapse the scale. Enabled rolling averages are always included, so a
 * sustained slow trend is never mistaken for a single spike. Returns null when
 * there is nothing worth compressing (including sessions with fewer than 10
 * valid singles).
 */
export function trendOutlierLimit(
  singleValues: readonly (number | null)[],
  averageValues: readonly (number | null)[] = [],
  cutoff: TimeTrendCutoff = 'balanced',
): number | null {
  const singles = singleValues.filter(
    (value): value is number => value !== null && Number.isFinite(value) && value >= 0,
  ).sort((a, b) => a - b)
  if (singles.length < 10) return null
  const quantile = (fraction: number) => {
    const position = (singles.length - 1) * fraction
    const lower = Math.floor(position)
    const upper = Math.ceil(position)
    const low = singles[lower]!
    const high = singles[upper]!
    return low + (high - low) * (position - lower)
  }
  const q1 = quantile(0.25)
  const q3 = quantile(0.75)
  if (!(q3 > 0)) return null
  const iqr = q3 - q1
  const preset = TREND_CUTOFF_PRESETS[cutoff] ?? TREND_CUTOFF_PRESETS.balanced
  let limit = Math.max(q3 + preset.iqr * iqr, q3 * preset.q3)
  for (const value of averageValues) {
    if (value !== null && Number.isFinite(value) && value >= 0) {
      limit = Math.max(limit, value)
    }
  }
  return limit < singles[singles.length - 1]! ? limit : null
}

const TIME_STEPS_MS = [
  1_000, 2_000, 5_000, 10_000, 15_000, 30_000,
  60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000,
]

/**
 * Smallest readable grid interval at or above `rough`. Values are milliseconds,
 * so intervals follow clock units (1/2/5/10/15/30 seconds, then the same in
 * minutes) instead of decimal 2.5 multiples such as 25 seconds. Below one
 * second and above the table the interval is a plain 1/2/5 decade, which also
 * suits the count and percentage charts that share these axes.
 */
export function trendStep(rough: number): number {
  if (!Number.isFinite(rough) || rough <= 0) return 1
  if (rough > 500 && rough <= TIME_STEPS_MS[TIME_STEPS_MS.length - 1]!) {
    return TIME_STEPS_MS.find((step) => step >= rough)!
  }
  // Sub-second values use plain decades; beyond 30 minutes, decades of hours.
  const unit = rough > 500 ? 3_600_000 : 1
  const scaled = rough / unit
  const magnitude = 10 ** Math.floor(Math.log10(scaled))
  const step = [1, 2, 5, 10].map((n) => n * magnitude).find((n) => n >= scaled) ?? magnitude * 10
  return Number((step * unit).toPrecision(12))
}

/**
 * Full-range nonnegative scale. An optional upper limit clips extreme values
 * while keeping the lower bound intact; without it the scale contains every
 * finite value, as Analytics expects.
 */
export function trendAxis(
  values: readonly (number | null)[],
  tickCount = 5,
  upperLimit: number | null = null,
) {
  let low = Infinity, high = -Infinity
  for (const value of values) {
    if (value === null || !Number.isFinite(value) || value < 0) continue
    low = Math.min(low, value); high = Math.max(high, value)
  }
  if (low === Infinity) { low = 0; high = 10000 }
  if (upperLimit !== null && Number.isFinite(upperLimit) && upperLimit > low && upperLimit < high) {
    high = upperLimit
  }
  const padding = Math.max((high - low) * 0.08, high * 0.01, 10)
  low = Math.max(0, low - padding)
  high += padding
  const step = trendStep((high - low) / Math.max(2, tickCount))
  // Start just below the lowest result instead of forcing a zero baseline. A
  // large outlier or a long full-range history must not turn a 10-second
  // session into a 0–90 second chart. Labels stay on the rounded step grid.
  const floorUnit = step / 10
  const min = Math.max(0, Number((Math.floor(low / floorUnit) * floorUnit).toPrecision(12)))
  // The top stays just above the data. Rounding it up to the next grid line
  // could leave a quarter of the plot empty above the slowest result.
  const max = Number(high.toPrecision(12))
  const ticks: number[] = []
  const firstTick = Math.ceil(min / step)
  for (let i = firstTick; i * step <= max; i++) ticks.push(Number((i * step).toPrecision(12)))
  if (ticks.length < 2) {
    // A very narrow range can fall between two grid lines; widen to the next.
    const pair = [firstTick, firstTick + 1].map((i) => Number((i * step).toPrecision(12)))
    return { min, max: Math.max(max, pair[1]!), ticks: pair }
  }
  return { min, max, ticks }
}

/** An axis label, without decimals that are zero. */
export function trendAxisTime(ms: number): string {
  return ms >= 60_000
    ? formatTime(Math.round(ms / 10) * 10).replace(/\.00$/, '')
    : `${Number((ms / 1000).toFixed(2))}`
}

type ChartPoint = { x: number; y: number }

/**
 * Reduce dense lines to roughly one bucket per `buckets` slots, keeping DNF
 * gaps and both endpoints.
 *
 * `extrema` keeps each bucket's lowest and highest point in order, so a single
 * spike survives. `mean` draws one point per bucket at its average instead: a
 * rolling average sampled by extrema fills in as a solid ribbon once several
 * solves share a pixel, and the mean keeps it a readable line. Either mode is
 * presentation only and draws every point when there is one per bucket.
 */
export function trendPath(
  values: readonly (ChartPoint | null)[],
  buckets: number,
  mode: 'extrema' | 'mean' = 'extrema',
): string {
  const bucketSize = Math.max(1, Math.ceil(values.length / Math.max(1, buckets)))
  const commands: string[] = []
  let segment: ChartPoint[] = []
  const flush = () => {
    if (!segment.length) return
    const sampled: ChartPoint[] = [segment[0]!]
    for (let from = 0; from < segment.length; from += bucketSize) {
      const end = Math.min(segment.length, from + bucketSize)
      if (mode === 'mean' && bucketSize > 1) {
        let x = 0, y = 0
        for (let i = from; i < end; i++) { x += segment[i]!.x; y += segment[i]!.y }
        sampled.push({ x: x / (end - from), y: y / (end - from) })
        continue
      }
      let min = from, max = from
      for (let i = from + 1; i < end; i++) {
        if (segment[i]!.y < segment[min]!.y) min = i
        if (segment[i]!.y > segment[max]!.y) max = i
      }
      sampled.push(segment[Math.min(min, max)]!)
      if (min !== max) sampled.push(segment[Math.max(min, max)]!)
    }
    sampled.push(segment[segment.length - 1]!)
    commands.push(sampled.map((point, i) => `${i === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' '))
    segment = []
  }
  for (const point of values) {
    if (point === null) flush()
    else segment.push(point)
  }
  flush()
  return commands.join(' ')
}

export interface TrendAxisView {
  zoom: number
  position: number
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Zoom a normalized axis around the point under the cursor, within its bounds. */
export function zoomTrendAxis(view: TrendAxisView, factor: number, anchor: number, maxZoom: number): TrendAxisView {
  if (!Number.isFinite(factor) || factor <= 0) return view
  const zoom = clamp(view.zoom * factor, 1, Math.max(1, maxZoom))
  const oldSpan = 1 / view.zoom
  const span = 1 / zoom
  const fraction = clamp(anchor, 0, 1)
  const point = (1 - oldSpan) * view.position + fraction * oldSpan
  const start = clamp(point - fraction * span, 0, 1 - span)
  return { zoom, position: span === 1 ? view.position : start / (1 - span) }
}

/** Pan by a fraction of the currently visible span, clamping at either edge. */
export function panTrendAxis(view: TrendAxisView, fraction: number): TrendAxisView {
  if (view.zoom <= 1 || !Number.isFinite(fraction)) return view
  const span = 1 / view.zoom
  return { ...view, position: clamp(view.position + fraction * span / (1 - span), 0, 1) }
}

/** Keep the exact zoomed range; only the grid interval is rounded. */
export function trendViewAxis(domain: { min: number; max: number }, view: TrendAxisView, tickCount = 5) {
  const span = (domain.max - domain.min) / view.zoom
  const min = Math.max(0, domain.min + (domain.max - domain.min - span) * view.position)
  const max = min + span
  const ticksFor = (count: number) => {
    const step = trendStep(span / count)
    const ticks: number[] = []
    for (let i = Math.ceil(min / step); i * step <= max; i++) ticks.push(Number((i * step).toPrecision(12)))
    return ticks
  }
  // One label gives no scale, so a short chart steps finer until it has two.
  let count = Math.max(2, tickCount)
  let ticks = ticksFor(count)
  while (ticks.length < 2 && count < 6) ticks = ticksFor(++count)
  return { min, max, ticks }
}

/** Statistics ending at this PB, independent of the chart's current zoom. */
export function buildPBStats(points: readonly TrendPoint[], solveId: string, averageSizes: readonly number[], trimming: AverageTrimming = DEFAULT_AVERAGE_TRIMMING) {
  const index = points.findIndex((point) => point.solve.id === solveId)
  const point = points[index]
  if (!point?.personalBest || point.singleMs === null) return null
  const context = points.slice(0, index + 1)
  const solves = context.map((entry) => entry.solve).reverse()
  const previousPB = context.slice(0, -1).reverse().find((entry) => entry.personalBest && entry.singleMs !== null) ?? null
  const improvementMs = previousPB?.singleMs !== null && previousPB?.singleMs !== undefined ? previousPB.singleMs - point.singleMs : null
  const sizes = [...new Set(averageSizes.filter((size) => Number.isInteger(size) && size >= 3 && size <= 10000))].sort((a, b) => a - b)
  return {
    point,
    trimming,
    previousPB,
    improvementMs,
    improvementPercent: improvementMs !== null && previousPB?.singleMs ? improvementMs / previousPB.singleMs * 100 : null,
    results: [
      { label: 'mo3', value: calculateMeanOf3(solves) },
      ...sizes.map((size) => ({ label: `ao${size}`, value: calculateAverage(solves, size, trimming) })),
    ],
  }
}
