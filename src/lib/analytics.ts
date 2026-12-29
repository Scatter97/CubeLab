import type { AverageTrimming, PuzzleEvent, Session, Solve } from '../types'
import { sessionPhases } from './phases'
import { hasTag } from './solveTags'
import {
  calculateAverage,
  calculateRollingAverages,
  effectiveTimeMs,
  type StatResult,
} from './stats'

const DAY_MS = 86_400_000

export type AnalyticsPenaltyFilter = 'all' | 'none' | '+2' | 'dnf'
export type AnalyticsSessionKindFilter = 'all' | 'practice' | 'competition'
export type AnalyticsDatePreset =
  | 'all'
  | 'today'
  | '7d'
  | '30d'
  | '90d'
  | 'year'
  | 'custom'

export interface AnalyticsFilters {
  event: PuzzleEvent | 'all'
  /** `null` means every session. An empty list intentionally matches nothing. */
  sessionIds: readonly string[] | null
  datePreset: AnalyticsDatePreset
  customStart: string
  customEnd: string
  /** Latest N solves after the other filters. `null` keeps every solve. */
  solveLimit: number | null
  penalty: AnalyticsPenaltyFilter
  sessionKind: AnalyticsSessionKindFilter
  /** An empty list means every solve, tagged or not. */
  tags: readonly string[]
  /** Keep the solves that have any of `tags`, or those that have none of them. */
  tagMode: 'with' | 'without'
}

export function createAnalyticsFilters(
  event: PuzzleEvent | 'all',
): AnalyticsFilters {
  return {
    event,
    sessionIds: null,
    datePreset: 'all',
    customStart: '',
    customEnd: '',
    solveLimit: null,
    penalty: 'all',
    sessionKind: 'all',
    tags: [],
    tagMode: 'with',
  }
}

export interface AnalyticsSolve extends Solve {
  readonly sessionId: string
  readonly sessionName: string
  /** Step names, for a solve in a phased session. */
  readonly phases?: readonly string[]
}

function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function startOfLocalDayBefore(timestamp: number, days: number): number {
  const date = new Date(timestamp)
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - days,
  ).getTime()
}

function endOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  return (
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() -
    1
  )
}

function parseDateInput(value: string, end: boolean): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null
  }
  return end ? endOfLocalDay(date.getTime()) : date.getTime()
}

export function analyticsDateBounds(
  filters: AnalyticsFilters,
  now = Date.now(),
): { start: number | null; end: number | null } {
  const today = startOfLocalDay(now)
  switch (filters.datePreset) {
    case 'today':
      return { start: today, end: endOfLocalDay(now) }
    case '7d':
      return { start: startOfLocalDayBefore(now, 6), end: endOfLocalDay(now) }
    case '30d':
      return { start: startOfLocalDayBefore(now, 29), end: endOfLocalDay(now) }
    case '90d':
      return { start: startOfLocalDayBefore(now, 89), end: endOfLocalDay(now) }
    case 'year':
      return { start: startOfLocalDayBefore(now, 364), end: endOfLocalDay(now) }
    case 'custom':
      return {
        start: parseDateInput(filters.customStart, false),
        end: parseDateInput(filters.customEnd, true),
      }
    case 'all':
    default:
      return { start: null, end: null }
  }
}

/** Sessions Analytics may use. Unofficial sessions are left out of every report. */
export function officialSessions(sessions: readonly Session[]): Session[] {
  return sessions.filter((session) => !session.unofficial)
}

/**
 * Applies global filters without mutating stored records. The last-N limit is
 * taken after event/session/date/penalty filtering so the dashboard always
 * reflects the most recent matching solves.
 */
export function filterAnalyticsSolves(
  sessions: readonly Session[],
  filters: AnalyticsFilters,
  now = Date.now(),
): AnalyticsSolve[] {
  const sessionIds =
    filters.sessionIds === null ? null : new Set(filters.sessionIds)
  const bounds = analyticsDateBounds(filters, now)
  const tagged = (solve: Solve) => filters.tags.some((tag) => hasTag(solve, tag))
  const matches: (AnalyticsSolve & { order: number })[] = []
  let order = 0

  for (const session of sessions) {
    const phases = sessionPhases(session)
    // Stored solves are newest-first. Walk backward so the fallback order for
    // equal timestamps inside one session is the original chronological order.
    for (let solveIndex = session.solves.length - 1; solveIndex >= 0; solveIndex -= 1) {
      const solve = session.solves[solveIndex]!
      const recordOrder = order++
      if (filters.event !== 'all' && solve.event !== filters.event) continue
      if (sessionIds !== null && !sessionIds.has(session.id)) continue
      const competition = session.kind === 'competition'
      if (filters.sessionKind === 'competition' && !competition) continue
      if (filters.sessionKind === 'practice' && competition) continue
      if (bounds.start !== null && solve.createdAt < bounds.start) continue
      if (bounds.end !== null && solve.createdAt > bounds.end) continue
      if (filters.penalty !== 'all' && solve.penalty !== filters.penalty) continue
      if (filters.tags.length > 0 && tagged(solve) !== (filters.tagMode === 'with')) continue
      matches.push({
        ...solve,
        sessionId: session.id,
        sessionName: session.name,
        ...(phases ? { phases } : {}),
        order: recordOrder,
      })
    }
  }

  matches.sort(
    (left, right) =>
      left.createdAt - right.createdAt || left.order - right.order,
  )

  const limited =
    filters.solveLimit !== null && filters.solveLimit > 0
      ? matches.slice(-filters.solveLimit)
      : matches

  return limited.map(({ order: _order, ...solve }) => solve)
}

export interface AnalyticsTrend {
  readonly solves: readonly AnalyticsSolve[]
  /** Effective single time, or null for a DNF. */
  readonly singles: readonly (number | null)[]
  readonly personalBests: readonly boolean[]
  /** Shared valid/sorted times used by every analysis section. */
  readonly times: AnalyticsTimes
  /** Rolling averages aligned to the chronological solve index. */
  readonly averages: ReadonlyMap<number, readonly (number | null)[]>
  /** Best rolling average seen up to and including each index. */
  readonly bestAverages: ReadonlyMap<number, readonly (number | null)[]>
  /** Latest complete-window result for each requested size. */
  readonly currents: ReadonlyMap<number, StatResult>
}

export interface AnalyticsTimes {
  /** Valid effective times in chronological order. */
  readonly valid: readonly number[]
  /** The same valid times sorted ascending, shared by percentile reports. */
  readonly sorted: readonly number[]
  readonly meanMs: number | null
  readonly medianMs: number | null
  readonly standardDeviationMs: number | null
  readonly totalTimeMs: number
}

/**
 * Prepare the valid-time views once for an immutable filtered dataset. Callers
 * that already own this summary must reuse it instead of filtering or sorting
 * `singles` again.
 */
export function prepareAnalyticsTimes(
  singles: readonly (number | null)[],
): AnalyticsTimes {
  const valid: number[] = []
  let totalTimeMs = 0
  for (const value of singles) {
    if (value === null) continue
    valid.push(value)
    totalTimeMs += value
  }
  const sorted = [...valid].sort((left, right) => left - right)
  return {
    valid,
    sorted,
    meanMs: valid.length > 0 ? totalTimeMs / valid.length : null,
    medianMs: medianSorted(sorted),
    standardDeviationMs:
      valid.length > 1 ? standardDeviation(valid) : null,
    totalTimeMs,
  }
}

export interface AnalyticsAverages {
  readonly averages: ReadonlyMap<number, readonly (number | null)[]>
  readonly bestAverages: ReadonlyMap<number, readonly (number | null)[]>
  /** Latest complete-window result for each requested size. */
  readonly currents: ReadonlyMap<number, StatResult>
}

/** Build only the rolling series requested by the visible calculation. */
export function buildAnalyticsAverages(
  solves: readonly AnalyticsSolve[],
  sizes: readonly number[],
  trimming: AverageTrimming,
): AnalyticsAverages {
  const count = solves.length
  const newestFirst = [...solves].reverse()
  const averages = new Map<number, readonly (number | null)[]>()
  const bestAverages = new Map<number, readonly (number | null)[]>()
  const currents = new Map<number, StatResult>()

  for (const size of new Set(sizes)) {
    if (!Number.isInteger(size) || size < 2 || size > 100_000) continue
    const values: (number | null)[] = new Array(count).fill(null)
    const runningBest: (number | null)[] = new Array(count).fill(null)
    const rolling = calculateRollingAverages(newestFirst, size, trimming)
    let best = Infinity

    rolling.forEach((result, start) => {
      const index = count - 1 - start
      values[index] = result.status === 'value' ? result.ms : null
    })

    // Scan forward so each entry is the best complete window seen up to that
    // point. A DNF window keeps the earlier best instead of erasing it.
    for (let index = 0; index < count; index += 1) {
      const value = values[index] ?? null
      if (value !== null) best = Math.min(best, value)
      runningBest[index] = best === Infinity ? null : best
    }

    averages.set(size, values)
    bestAverages.set(size, runningBest)
    currents.set(size, rolling[0] ?? null)
  }

  return { averages, bestAverages, currents }
}

/** Build rolling series once; all dashboard sections share the result. */
export function buildAnalyticsTrend(
  solves: readonly AnalyticsSolve[],
  sizes: readonly number[],
  trimming: AverageTrimming,
): AnalyticsTrend {
  const count = solves.length
  const singles: (number | null)[] = new Array(count)
  const personalBests: boolean[] = new Array(count)
  let bestSingle = Infinity

  for (let index = 0; index < count; index += 1) {
    const time = effectiveTimeMs(solves[index]!)
    singles[index] = time
    const isBest = time !== null && time < bestSingle
    personalBests[index] = isBest
    if (isBest) bestSingle = time!
  }

  const times = prepareAnalyticsTimes(singles)
  return {
    solves,
    singles,
    personalBests,
    times,
    ...buildAnalyticsAverages(solves, sizes, trimming),
  }
}


function medianSorted(sorted: readonly number[]): number | null {
  if (sorted.length === 0) return null
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export function percentileSorted(
  sorted: readonly number[],
  fraction: number,
): number | null {
  if (sorted.length === 0) return null
  if (sorted.length === 1) return sorted[0]!
  const position = Math.max(0, Math.min(1, fraction)) * (sorted.length - 1)
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const weight = position - lower
  return sorted[lower]! * (1 - weight) + sorted[upper]! * weight
}

export function standardDeviation(values: readonly number[]): number {
  if (values.length < 2) return 0
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (values.length - 1)
  return Math.sqrt(variance)
}

export interface AverageOverview {
  readonly size: number
  readonly current: StatResult
  readonly best: number | null
}

export interface AnalyticsOverview {
  readonly count: number
  readonly validCount: number
  readonly dnfCount: number
  readonly dnfPercent: number
  readonly best: number | null
  readonly worst: number | null
  readonly meanMs: number | null
  readonly medianMs: number | null
  readonly standardDeviationMs: number | null
  readonly totalTimeMs: number
  readonly activeDays: number
  readonly solvesPerDay: number | null
  readonly improvementPercent: number | null
  readonly averages: readonly AverageOverview[]
}

export function computeAverageOverviews(
  trend: Pick<AnalyticsTrend, 'solves' | 'bestAverages' | 'currents'>,
  sizes: readonly number[],
  trimming: AverageTrimming,
  averages: Pick<AnalyticsAverages, 'bestAverages'> &
    Partial<Pick<AnalyticsAverages, 'currents'>> = trend,
): AverageOverview[] {
  const result: AverageOverview[] = []
  for (const size of new Set(sizes)) {
    if (!Number.isInteger(size) || size < 2) continue
    const best = averages.bestAverages.get(size)
    const current = averages.currents?.has(size)
      ? averages.currents.get(size)!
      : calculateAverage([...trend.solves].reverse(), size, trimming)
    result.push({
      size,
      current,
      best: best?.[best.length - 1] ?? null,
    })
  }
  return result
}

export function computeAnalyticsOverview(
  trend: AnalyticsTrend,
  sizes: readonly number[],
  trimming: AverageTrimming,
  averages: Pick<AnalyticsAverages, 'bestAverages'> &
    Partial<Pick<AnalyticsAverages, 'currents'>> = trend,
): AnalyticsOverview {
  const { times } = trend
  const count = trend.solves.length

  const dayNumbers = new Set<number>()
  let firstDay = Infinity
  let lastDay = -Infinity
  for (const solve of trend.solves) {
    const day = dayNumber(solve.createdAt)
    dayNumbers.add(day)
    if (day < firstDay) firstDay = day
    if (day > lastDay) lastDay = day
  }
  let solvesPerDay: number | null = null
  if (count > 0 && dayNumbers.size > 0) {
    const span = lastDay - firstDay + 1
    solvesPerDay = count / Math.max(1, span)
  }

  const valid = times.valid
  let improvementPercent: number | null = null
  if (valid.length >= 10) {
    const section = Math.max(1, Math.floor(valid.length * 0.1))
    const first = valid.slice(0, section)
    const last = valid.slice(-section)
    const firstMean = first.reduce((sum, value) => sum + value, 0) / first.length
    const lastMean = last.reduce((sum, value) => sum + value, 0) / last.length
    if (firstMean > 0) improvementPercent = ((firstMean - lastMean) / firstMean) * 100
  }

  return {
    count,
    validCount: valid.length,
    dnfCount: count - valid.length,
    dnfPercent: count > 0 ? ((count - valid.length) / count) * 100 : 0,
    best: times.sorted[0] ?? null,
    worst: times.sorted[times.sorted.length - 1] ?? null,
    meanMs: times.meanMs,
    medianMs: times.medianMs,
    standardDeviationMs: times.standardDeviationMs,
    totalTimeMs: times.totalTimeMs,
    activeDays: dayNumbers.size,
    solvesPerDay,
    improvementPercent,
    averages: computeAverageOverviews(trend, sizes, trimming, averages),
  }
}


export interface PBEvent {
  readonly index: number
  readonly solve: AnalyticsSolve
  readonly ms: number
  readonly previousMs: number | null
  readonly improvementMs: number | null
  readonly gapMs: number | null
}

export interface PBHistory {
  readonly single: readonly PBEvent[]
  readonly singleStep: readonly (number | null)[]
  readonly averages: ReadonlyMap<number, readonly PBEvent[]>
  readonly averageSteps: ReadonlyMap<number, readonly (number | null)[]>
}

export function buildPBHistory(
  trend: AnalyticsTrend,
  averages: ReadonlyMap<number, readonly (number | null)[]> = trend.averages,
): PBHistory {
  const single: PBEvent[] = []
  const singleStep: (number | null)[] = new Array(trend.solves.length).fill(null)
  let previous: PBEvent | null = null
  let running: number | null = null

  trend.solves.forEach((solve, index) => {
    const ms = trend.singles[index] ?? null
    if (ms !== null && (running === null || ms < running)) {
      const event: PBEvent = {
        index,
        solve,
        ms,
        previousMs: previous?.ms ?? null,
        improvementMs: previous ? previous.ms - ms : null,
        gapMs: previous ? solve.createdAt - previous.solve.createdAt : null,
      }
      single.push(event)
      previous = event
      running = ms
    }
    singleStep[index] = running
  })

  const averagesResult = new Map<number, readonly PBEvent[]>()
  const averageSteps = new Map<number, readonly (number | null)[]>()
  for (const [size, values] of averages) {
    const events: PBEvent[] = []
    const step: (number | null)[] = new Array(values.length).fill(null)
    let best: number | null = null
    let lastEvent: PBEvent | null = null

    values.forEach((value, index) => {
      if (value !== null && (best === null || value < best)) {
        const result: PBEvent = {
          index,
          solve: trend.solves[index]!,
          ms: value,
          previousMs: lastEvent?.ms ?? null,
          improvementMs: lastEvent ? lastEvent.ms - value : null,
          gapMs: lastEvent
            ? trend.solves[index]!.createdAt - lastEvent.solve.createdAt
            : null,
        }
        events.push(result)
        lastEvent = result
        best = value
      }
      step[index] = best
    })

    averagesResult.set(size, events)
    averageSteps.set(size, step)
  }

  return {
    single,
    singleStep,
    averages: averagesResult,
    averageSteps,
  }
}

export interface HistogramBin {
  readonly startMs: number
  readonly endMs: number
  readonly count: number
  readonly percent: number
  /**
   * True when this edge bin absorbs values beyond the robust display range.
   * Their counts and drill-down ranges are retained; only the visual scale is
   * protected from a handful of unusually long solves.
   */
  readonly groupedExtreme?: boolean
}

export interface Histogram {
  readonly bins: readonly HistogramBin[]
  readonly intervalMs: number
  readonly validCount: number
  readonly meanMs: number | null
  readonly medianMs: number | null
  readonly standardDeviationMs: number | null
  readonly p25Ms: number | null
  readonly p75Ms: number | null
  readonly outlierLowMs: number | null
  readonly outlierHighMs: number | null
  readonly outlierCount: number
  /** False when an explicit interval was requested. */
  readonly autoInterval: boolean
  /** True when edge bins absorbed values outside the robust display range. */
  readonly groupedExtremes: boolean
}

function niceInterval(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1_000
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude
  const step =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10
  return Math.max(10, step * magnitude)
}

export function buildHistogram(
  times: readonly (number | null)[],
  requestedIntervalMs?: number | null,
  prepared?: AnalyticsTimes,
): Histogram {
  const valid = prepared?.valid ?? times.filter((value): value is number => value !== null)
  const sorted = prepared?.sorted ?? [...valid].sort((left, right) => left - right)
  const explicitInterval =
    requestedIntervalMs !== null &&
    requestedIntervalMs !== undefined &&
    Number.isFinite(requestedIntervalMs) &&
    requestedIntervalMs >= 10
  if (valid.length === 0) {
    return {
      bins: [],
      intervalMs: explicitInterval
        ? Math.round(requestedIntervalMs!)
        : 1_000,
      validCount: 0,
      meanMs: null,
      medianMs: null,
      standardDeviationMs: null,
      p25Ms: null,
      p75Ms: null,
      outlierLowMs: null,
      outlierHighMs: null,
      outlierCount: 0,
      autoInterval: !explicitInterval,
      groupedExtremes: false,
    }
  }

  const min = sorted[0]!
  const max = sorted[sorted.length - 1]!
  const targetBins = Math.max(8, Math.min(40, Math.ceil(Math.sqrt(valid.length))))
  // Derive the automatic interval from the central 98% of the filtered data.
  // A handful of unusually long solves must not widen every normal bin; those
  // values remain counted and drillable through edge intervals below.
  const centralLow = valid.length >= 20 ? percentileSorted(sorted, 0.01)! : min
  const centralHigh = valid.length >= 20 ? percentileSorted(sorted, 0.99)! : max
  const intervalMs = explicitInterval
    ? Math.round(requestedIntervalMs!)
    : niceInterval(
        (centralHigh - centralLow || Math.max(1_000, (max - min) / targetBins)) /
          targetBins,
      )

  const centralStart = Math.floor(centralLow / intervalMs) * intervalMs
  const displayEnd = Math.max(
    centralStart + intervalMs,
    Math.ceil(centralHigh / intervalMs) * intervalMs,
  )
  const hasLowExtreme = min < centralStart
  const hasHighExtreme = max >= displayEnd
  const bins: HistogramBin[] = []
  if (hasLowExtreme) {
    bins.push({
      startMs: min,
      endMs: centralStart,
      count: 0,
      percent: 0,
      groupedExtreme: true,
    })
  }
  for (let edge = centralStart; edge < displayEnd; edge += intervalMs) {
    bins.push({
      startMs: edge,
      endMs: Math.min(displayEnd, edge + intervalMs),
      count: 0,
      percent: 0,
    })
  }
  if (hasHighExtreme) {
    // Counts and drill-down must include the exact maximum, so the grouped edge
    // interval is inclusive by ending one millisecond after it.
    bins.push({
      startMs: displayEnd,
      endMs: max + 1,
      count: 0,
      percent: 0,
      groupedExtreme: true,
    })
  }
  if (bins.length === 0) {
    bins.push({
      startMs: min,
      endMs: Math.max(max, min + intervalMs),
      count: 0,
      percent: 0,
      groupedExtreme: true,
    })
  }
  const lowOffset = hasLowExtreme ? 1 : 0
  for (const value of valid) {
    let index: number
    if (hasLowExtreme && value < centralStart) {
      index = 0
    } else if (hasHighExtreme && value >= displayEnd) {
      index = bins.length - 1
    } else {
      index =
        lowOffset +
        Math.min(
          Math.max(0, Math.floor((value - centralStart) / intervalMs)),
          Math.max(0, bins.length - lowOffset - (hasHighExtreme ? 1 : 0) - 1),
        )
    }
    const bin = bins[index]!
    bins[index] = { ...bin, count: bin.count + 1, percent: bin.percent + 1 }
  }
  for (let index = 0; index < bins.length; index += 1) {
    const bin = bins[index]!
    bins[index] = { ...bin, percent: (bin.count / valid.length) * 100 }
  }

  const p25 = percentileSorted(sorted, 0.25)!
  const p75 = percentileSorted(sorted, 0.75)!
  const iqr = p75 - p25
  const outlierLow = p25 - iqr * 1.5
  const outlierHigh = p75 + iqr * 1.5

  return {
    bins,
    intervalMs,
    validCount: valid.length,
    meanMs: prepared?.meanMs ?? valid.reduce((sum, value) => sum + value, 0) / valid.length,
    medianMs: prepared?.medianMs ?? medianSorted(sorted),
    standardDeviationMs:
      prepared?.standardDeviationMs ?? standardDeviation(valid),
    p25Ms: p25,
    p75Ms: p75,
    outlierLowMs: outlierLow,
    outlierHighMs: outlierHigh,
    outlierCount: valid.reduce(
      (count, value) =>
        value < outlierLow || value > outlierHigh ? count + 1 : count,
      0,
    ),
    autoInterval: !explicitInterval,
    groupedExtremes: hasLowExtreme || hasHighExtreme,
  }
}

export interface RollingConsistency {
  readonly size: number
  readonly values: readonly (number | null)[]
  readonly latestMs: number | null
  readonly bestMs: number | null
}

export interface ConsistencyReport {
  readonly validCount: number
  readonly meanMs: number | null
  readonly medianMs: number | null
  readonly standardDeviationMs: number | null
  readonly coefficientOfVariation: number | null
  readonly fastestMs: number | null
  readonly slowestMs: number | null
  readonly spreadMs: number | null
  readonly rolling: readonly RollingConsistency[]
}

export function computeConsistency(
  trend: AnalyticsTrend,
  windowSizes: readonly number[] = [12, 50],
): ConsistencyReport {
  const { times } = trend
  const valid = times.valid
  const rolling: RollingConsistency[] = []

  for (const size of new Set(windowSizes)) {
    if (!Number.isInteger(size) || size < 2) continue
    const values: (number | null)[] = new Array(trend.singles.length).fill(null)
    let sum = 0
    let sumSquares = 0
    let validInWindow = 0
    const window: (number | null)[] = []

    for (let index = 0; index < trend.singles.length; index += 1) {
      const incoming = trend.singles[index] ?? null
      window.push(incoming)
      if (incoming !== null) {
        sum += incoming
        sumSquares += incoming * incoming
        validInWindow += 1
      }
      if (window.length > size) {
        const outgoing = window.shift() ?? null
        if (outgoing !== null) {
          sum -= outgoing
          sumSquares -= outgoing * outgoing
          validInWindow -= 1
        }
      }
      if (window.length === size && validInWindow > 1) {
        const average = sum / validInWindow
        const variance =
          (sumSquares - validInWindow * average * average) /
          (validInWindow - 1)
        values[index] = Math.sqrt(Math.max(0, variance))
      }
    }

    let bestMs: number | null = null
    for (const value of values) {
      if (value !== null && (bestMs === null || value < bestMs)) bestMs = value
    }
    rolling.push({
      size,
      values,
      latestMs: values[values.length - 1] ?? null,
      bestMs,
    })
  }

  return {
    validCount: valid.length,
    meanMs: times.meanMs,
    medianMs: times.medianMs,
    standardDeviationMs: times.standardDeviationMs,
    coefficientOfVariation:
      times.meanMs !== null && times.meanMs > 0 && times.standardDeviationMs !== null
        ? times.standardDeviationMs / times.meanMs
        : null,
    fastestMs: times.sorted[0] ?? null,
    slowestMs: times.sorted[times.sorted.length - 1] ?? null,
    spreadMs:
      times.sorted.length > 0
        ? times.sorted[times.sorted.length - 1]! - times.sorted[0]!
        : null,
    rolling,
  }
}

export interface SubXSession {
  readonly sessionId: string
  readonly sessionName: string
  readonly count: number
  readonly successes: number
  readonly percent: number
}

export interface SubXReport {
  readonly targetMs: number
  readonly count: number
  readonly validCount: number
  readonly successes: number
  readonly percent: number
  readonly validPercent: number
  readonly currentStreak: number
  readonly longestStreak: number
  readonly progress: readonly number[]
  readonly bySession: readonly SubXSession[]
  readonly estimatedProbability: number | null
}

export function computeSubX(
  trend: AnalyticsTrend,
  targetMs: number,
  windowSize = 50,
): SubXReport {
  const successes = trend.singles.map(
    (value) => value !== null && value < targetMs,
  )
  const validCount = trend.times.valid.length
  const totalSuccesses = successes.filter(Boolean).length
  let currentStreak = 0
  for (let index = successes.length - 1; index >= 0; index -= 1) {
    if (!successes[index]) break
    currentStreak += 1
  }
  let longestStreak = 0
  let run = 0
  for (const success of successes) {
    run = success ? run + 1 : 0
    longestStreak = Math.max(longestStreak, run)
  }

  const progress: number[] = []
  let windowSuccesses = 0
  for (let index = 0; index < successes.length; index += 1) {
    if (successes[index]) windowSuccesses += 1
    const outgoingIndex = index - windowSize
    if (outgoingIndex >= 0 && successes[outgoingIndex]) windowSuccesses -= 1
    const windowLength = Math.min(windowSize, index + 1)
    progress.push((windowSuccesses / windowLength) * 100)
  }

  const sessions = new Map<string, SubXSession>()
  trend.solves.forEach((solve, index) => {
    const entry = sessions.get(solve.sessionId) ?? {
      sessionId: solve.sessionId,
      sessionName: solve.sessionName,
      count: 0,
      successes: 0,
      percent: 0,
    }
    sessions.set(solve.sessionId, {
      ...entry,
      count: entry.count + 1,
      successes: entry.successes + (successes[index] ? 1 : 0),
      percent: 0,
    })
  })
  const bySession = [...sessions.values()].map((entry) => ({
    ...entry,
    percent: entry.count > 0 ? (entry.successes / entry.count) * 100 : 0,
  }))
  bySession.sort((left, right) => right.count - left.count)

  return {
    targetMs,
    count: trend.solves.length,
    validCount,
    successes: totalSuccesses,
    percent: trend.solves.length > 0 ? (totalSuccesses / trend.solves.length) * 100 : 0,
    validPercent: validCount > 0 ? (totalSuccesses / validCount) * 100 : 0,
    currentStreak,
    longestStreak,
    progress,
    bySession,
    estimatedProbability: estimateTargetProbability(trend, targetMs),
  }
}

function erf(value: number): number {
  const sign = value < 0 ? -1 : 1
  const x = Math.abs(value)
  const a1 = 0.254829592
  const a2 = -0.284496736
  const a3 = 1.421413741
  const a4 = -1.453152027
  const a5 = 1.061405429
  const p = 0.3275911
  const t = 1 / (1 + p * x)
  const poly =
    (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t
  return sign * (1 - poly * Math.exp(-x * x))
}

export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2))
}

/**
 * Normal-approximation estimate, clearly displayed as an estimate rather than
 * a prediction. Empirical results remain the authoritative measure.
 */
export function estimateTargetProbability(
  trend: AnalyticsTrend,
  targetMs: number,
  times: AnalyticsTimes = trend.times,
): number | null {
  const valid = times.valid
  if (valid.length < 2) return null
  const mean = times.meanMs!
  const sd = times.standardDeviationMs ?? 0
  if (sd <= 0) return mean < targetMs ? 100 : 0
  return Math.max(0, Math.min(100, normalCdf((targetMs - mean) / sd) * 100))
}

export interface ActivityDay {
  readonly key: string
  readonly dayNumber: number
  readonly dateMs: number
  readonly count: number
  readonly timeMs: number
}

export interface ActivityBucket {
  readonly key: string
  readonly startMs: number
  readonly count: number
}

export interface PracticeDayPerformance {
  readonly key: string
  readonly dateMs: number
  readonly count: number
  readonly meanMs: number
}

export interface ActivityReport {
  /** Sparse active dates across the complete filtered range. */
  readonly allDays: readonly ActivityDay[]
  readonly heatmapStartMs: number | null
  readonly heatmapEndMs: number | null
  readonly totalTimeMs: number
  readonly activeDays: number
  readonly averagePerActiveDay: number
  readonly frequency: number
  readonly currentStreak: number
  readonly longestStreak: number
  readonly mostActive: readonly ActivityDay[]
  readonly weekly: readonly ActivityBucket[]
  readonly monthly: readonly ActivityBucket[]
  readonly bestPerformanceDay: PracticeDayPerformance | null
  readonly worstPerformanceDay: PracticeDayPerformance | null
}

function dayNumber(timestamp: number): number {
  const date = new Date(timestamp)
  return (
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS
  )
}

function dateKey(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** True when the supplied timestamps cover more than one calendar year. */
export function analyticsSpansMultipleYears(
  timestamps: readonly number[],
): boolean {
  if (timestamps.length === 0) return false
  let first = timestamps[0]!
  let last = timestamps[0]!
  for (const timestamp of timestamps) {
    if (timestamp < first) first = timestamp
    if (timestamp > last) last = timestamp
  }
  return new Date(first).getFullYear() !== new Date(last).getFullYear()
}

/**
 * Date labels stay compact for single-year histories and include the year when
 * the filtered data spans multiple years, so "Sep 15" is never ambiguous.
 */
export function formatAnalyticsAxisDate(
  timestamp: number,
  includeYear: boolean,
): string {
  return new Date(timestamp).toLocaleDateString(
    undefined,
    includeYear
      ? { year: 'numeric', month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric' },
  )
}

export function buildActivity(
  trend: AnalyticsTrend,
  now = Date.now(),
): ActivityReport {
  const days = new Map<string, ActivityDay>()
  const computeByDay = new Map<string, { count: number; sum: number; valid: number }>()

  trend.solves.forEach((solve, index) => {
    const key = dateKey(solve.createdAt)
    const day = days.get(key) ?? {
      key,
      dayNumber: dayNumber(solve.createdAt),
      dateMs: startOfLocalDay(solve.createdAt),
      count: 0,
      timeMs: 0,
    }
    const time = trend.singles[index] ?? null
    days.set(key, {
      ...day,
      count: day.count + 1,
      timeMs: day.timeMs + (time ?? 0),
    })
    const aggregate = computeByDay.get(key) ?? { count: 0, sum: 0, valid: 0 }
    if (time !== null) {
      aggregate.sum += time
      aggregate.valid += 1
    }
    aggregate.count += 1
    computeByDay.set(key, aggregate)
  })

  const allDays = [...days.values()].sort(
    (left, right) => left.dayNumber - right.dayNumber,
  )
  const totalTimeMs = allDays.reduce((sum, day) => sum + day.timeMs, 0)
  const activeDays = allDays.length
  const averagePerActiveDay = activeDays > 0 ? trend.solves.length / activeDays : 0
  const spanDays =
    allDays.length > 0
      ? allDays[allDays.length - 1]!.dayNumber - allDays[0]!.dayNumber + 1
      : 0
  const frequency = spanDays > 0 ? (activeDays / spanDays) * 100 : 0

  const activeNumbers = new Set(allDays.map((day) => day.dayNumber))
  let longestStreak = 0
  let run = 0
  let previous: number | null = null
  for (const day of allDays) {
    run = previous !== null && day.dayNumber === previous + 1 ? run + 1 : 1
    longestStreak = Math.max(longestStreak, run)
    previous = day.dayNumber
  }

  let currentStreak = 0
  const today = dayNumber(now)
  const latest = allDays[allDays.length - 1]?.dayNumber ?? null
  if (latest !== null && latest >= today - 1) {
    let cursor = latest
    while (activeNumbers.has(cursor)) {
      currentStreak += 1
      cursor -= 1
    }
  }

  const weeklyMap = new Map<string, ActivityBucket>()
  const monthlyMap = new Map<string, ActivityBucket>()
  for (const day of allDays) {
    const date = new Date(day.dateMs)
    const monday = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() - ((date.getDay() + 6) % 7),
    )
    const weekKey = dateKey(monday.getTime())
    const week = weeklyMap.get(weekKey) ?? {
      key: weekKey,
      startMs: monday.getTime(),
      count: 0,
    }
    weeklyMap.set(weekKey, { ...week, count: week.count + day.count })

    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const month = monthlyMap.get(monthKey) ?? {
      key: monthKey,
      startMs: new Date(date.getFullYear(), date.getMonth(), 1).getTime(),
      count: 0,
    }
    monthlyMap.set(monthKey, { ...month, count: month.count + day.count })
  }

  const performances = [...computeByDay.entries()]
    .filter(([, value]) => value.valid >= 3)
    .map(([key, value]) => ({
      key,
      dateMs: startOfLocalDay(days.get(key)!.dateMs),
      count: value.count,
      meanMs: value.sum / value.valid,
    }))
  performances.sort((left, right) => left.meanMs - right.meanMs)

  return {
    allDays,
    heatmapStartMs: allDays[0]?.dateMs ?? null,
    heatmapEndMs: allDays[allDays.length - 1]?.dateMs ?? null,
    totalTimeMs,
    activeDays,
    averagePerActiveDay,
    frequency,
    currentStreak,
    longestStreak,
    mostActive: [...allDays].sort((left, right) => right.count - left.count).slice(0, 5),
    weekly: [...weeklyMap.values()].sort((left, right) => left.startMs - right.startMs),
    monthly: [...monthlyMap.values()].sort((left, right) => left.startMs - right.startMs),
    bestPerformanceDay: performances[0] ?? null,
    worstPerformanceDay: performances[performances.length - 1] ?? null,
  }
}

/** Days materialized by the activity calendar at once (about one year). */
export const ACTIVITY_CALENDAR_WINDOW_DAYS = 371

/** Add calendar days in local time, preserving local date semantics across DST. */
export function addLocalDays(timestamp: number, days: number): number {
  const date = new Date(timestamp)
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
  ).getTime()
}

/**
 * Materializes only the requested bounded calendar window. `allDays` remains
 * sparse, so a huge date span never creates an array proportional to elapsed
 * days. Active dates outside the window stay available for navigation.
 */
export function buildActivityCalendar(
  days: readonly ActivityDay[],
  startMs: number,
  dayCount = ACTIVITY_CALENDAR_WINDOW_DAYS,
): ActivityDay[] {
  if (!Number.isFinite(startMs) || !Number.isInteger(dayCount) || dayCount <= 0) {
    return []
  }
  const active = new Map(days.map((day) => [day.key, day]))
  const startDate = new Date(startMs)
  const result: ActivityDay[] = []
  for (let offset = 0; offset < dayCount; offset += 1) {
    const dateMs = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + offset,
    ).getTime()
    const key = dateKey(dateMs)
    result.push(
      active.get(key) ?? {
        key,
        dayNumber: dayNumber(dateMs),
        dateMs,
        count: 0,
        timeMs: 0,
      },
    )
  }
  return result
}

/** Clamp a requested calendar start to the filtered full-history extent. */
export function clampActivityCalendarStart(
  report: Pick<ActivityReport, 'heatmapStartMs' | 'heatmapEndMs'>,
  requestedStartMs: number,
  dayCount = ACTIVITY_CALENDAR_WINDOW_DAYS,
): number {
  const first = report.heatmapStartMs
  const last = report.heatmapEndMs
  if (first === null || last === null) return startOfLocalDay(requestedStartMs)
  const latestStart = addLocalDays(last, -(dayCount - 1))
  const maxStart = Math.max(startOfLocalDay(first), latestStart)
  return Math.min(Math.max(startOfLocalDay(requestedStartMs), first), maxStart)
}

export interface AdvancedReport {
  readonly p5Ms: number | null
  readonly p25Ms: number | null
  readonly p50Ms: number | null
  readonly p75Ms: number | null
  readonly p95Ms: number | null
  readonly movingMedian: readonly (number | null)[]
  readonly pbCount: number
  readonly pbRatePer100: number
  readonly pbPerMonth: number | null
  readonly improvementPercent: number | null
  readonly recentMeanMs: number | null
  readonly historicalMeanMs: number | null
  readonly fastest: readonly { index: number; solve: AnalyticsSolve; ms: number }[]
  readonly slowest: readonly { index: number; solve: AnalyticsSolve; ms: number }[]
  readonly estimatedTargetProbability: number | null
}

interface RankedSolve {
  index: number
  solve: AnalyticsSolve
  ms: number
}

function selectExtreme(
  trend: AnalyticsTrend,
  limit: number,
  descending: boolean,
): RankedSolve[] {
  const selected: RankedSolve[] = []
  const compare = descending
    ? (left: RankedSolve, right: RankedSolve) => right.ms - left.ms
    : (left: RankedSolve, right: RankedSolve) => left.ms - right.ms

  trend.solves.forEach((solve, index) => {
    const ms = trend.singles[index]
    if (ms === null || ms === undefined) return
    const entry: RankedSolve = { index, solve, ms }
    if (selected.length >= limit) {
      const last = selected[selected.length - 1]!
      // Equal values retain chronological order and never displace an earlier
      // solve, matching the previous stable sort + slice behaviour.
      if (compare(entry, last) >= 0) return
    }
    let insertion = selected.findIndex((existing) => compare(entry, existing) < 0)
    if (insertion < 0) insertion = selected.length
    selected.splice(insertion, 0, entry)
    if (selected.length > limit) selected.pop()
  })
  return selected
}

export function computeAdvanced(
  trend: AnalyticsTrend,
  targetMs: number,
  movingWindow = 25,
): AdvancedReport {
  const { times } = trend
  const valid = times.valid
  const movingMedian: (number | null)[] = new Array(trend.singles.length).fill(null)
  const attempts: (number | null)[] = []

  for (let index = 0; index < trend.singles.length; index += 1) {
    attempts.push(trend.singles[index] ?? null)
    if (attempts.length > movingWindow) attempts.shift()
    // DNFs occupy a slot in the rolling attempt window. Older solves must not
    // remain eligible merely because the newest attempt was a DNF. Sort the
    // detached valid window so this is a true median of the attempts.
    movingMedian[index] = medianSorted(
      attempts
        .filter((value): value is number => value !== null)
        .sort((left, right) => left - right),
    )
  }

  const half = Math.floor(valid.length / 2)
  const historicalMean =
    half > 0 ? valid.slice(0, half).reduce((sum, value) => sum + value, 0) / half : null
  const recent = valid.slice(half)
  const recentMean =
    recent.length > 0
      ? recent.reduce((sum, value) => sum + value, 0) / recent.length
      : null
  const improvementPercent =
    historicalMean !== null && historicalMean > 0 && recentMean !== null
      ? ((historicalMean - recentMean) / historicalMean) * 100
      : null

  const fastest = selectExtreme(trend, 5, false)
  const slowest = selectExtreme(trend, 5, true)

  const pbCount = trend.personalBests.filter(Boolean).length
  const months =
    trend.solves.length > 1
      ? Math.max(
          1,
          (new Date(trend.solves[trend.solves.length - 1]!.createdAt).getFullYear() -
            new Date(trend.solves[0]!.createdAt).getFullYear()) *
            12 +
            (new Date(trend.solves[trend.solves.length - 1]!.createdAt).getMonth() -
              new Date(trend.solves[0]!.createdAt).getMonth()) +
            1,
        )
      : 1

  return {
    p5Ms: percentileSorted(times.sorted, 0.05),
    p25Ms: percentileSorted(times.sorted, 0.25),
    p50Ms: percentileSorted(times.sorted, 0.5),
    p75Ms: percentileSorted(times.sorted, 0.75),
    p95Ms: percentileSorted(times.sorted, 0.95),
    movingMedian,
    pbCount,
    pbRatePer100: trend.solves.length > 0 ? (pbCount / trend.solves.length) * 100 : 0,
    pbPerMonth: trend.solves.length > 0 ? pbCount / months : null,
    improvementPercent,
    recentMeanMs: recentMean,
    historicalMeanMs: historicalMean,
    fastest,
    slowest,
    estimatedTargetProbability: estimateTargetProbability(trend, targetMs, times),
  }
}

export interface SessionComparison {
  readonly id: string
  readonly name: string
  readonly event: PuzzleEvent
  readonly count: number
  readonly overview: AnalyticsOverview
  readonly subX: SubXReport
  readonly ao5: readonly (number | null)[]
}

/**
 * Compares the selected sessions when two or more are selected; otherwise all
 * sessions matching the event/date/penalty filters are compared. Session
 * selection is deliberately ignored for the comparison itself so a single
 * global session filter does not reduce the section to one column.
 */
export function compareSessions(
  sessions: readonly Session[],
  filters: AnalyticsFilters,
  trimming: AverageTrimming,
  targetMs: number,
  now = Date.now(),
): SessionComparison[] {
  const comparisonFilters: AnalyticsFilters = {
    ...filters,
    sessionIds:
      filters.sessionIds !== null && filters.sessionIds.length >= 2
        ? filters.sessionIds
        : null,
    solveLimit: null,
  }
  const solves = filterAnalyticsSolves(sessions, comparisonFilters, now)
  const grouped = new Map<string, AnalyticsSolve[]>()
  for (const solve of solves) {
    const group = grouped.get(solve.sessionId) ?? []
    group.push(solve)
    grouped.set(solve.sessionId, group)
  }

  const results: SessionComparison[] = []
  for (const session of sessions) {
    const group = grouped.get(session.id)
    if (!group || group.length === 0) continue
    const trend = buildAnalyticsTrend(group, [5, 12, 50], trimming)
    results.push({
      id: session.id,
      name: session.name,
      event: session.event ?? group[0]!.event,
      count: group.length,
      overview: computeAnalyticsOverview(trend, [5, 12, 50], trimming),
      subX: computeSubX(trend, targetMs),
      ao5: trend.averages.get(5) ?? [],
    })
  }
  results.sort((left, right) => right.count - left.count)
  return results
}

/** Counts every local calendar day touched by the filtered solves. */
export function analyticsActiveDayCount(solves: readonly Solve[]): number {
  const keys = new Set<string>()
  for (const solve of solves) keys.add(dateKey(solve.createdAt))
  return keys.size
}
