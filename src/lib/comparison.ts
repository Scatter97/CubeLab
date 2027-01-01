import type { AverageTrimming, PuzzleEvent, Session } from '../types'
import {
  buildAnalyticsTrend,
  computeAnalyticsOverview,
  filterAnalyticsSolves,
  type AnalyticsFilters,
  type AnalyticsOverview,
  type AnalyticsSolve,
  type AnalyticsTimes,
  type AnalyticsTrend,
} from './analytics'
import { getEventLabel } from './events'
import { formatTime } from './format'
import { trendStep } from './timeTrend'

/** What the two sides of a comparison are. */
export type ComparisonMode = 'sessions' | 'events' | 'months' | 'days'
/** Left and right choice IDs. */
export type ComparisonPair = readonly [string, string]

export interface ComparisonState {
  /** `all` is the table of every matching session. */
  readonly mode: ComparisonMode | 'all'
  /** Picked sides for each mode. A mode without them uses the best available. */
  readonly picks: Readonly<Partial<Record<ComparisonMode, ComparisonPair>>>
}

export const DEFAULT_COMPARISON: ComparisonState = { mode: 'sessions', picks: {} }

const AVERAGE_SIZES = [5, 12, 50, 100] as const

export interface ComparisonChoice {
  /** Session ID, event ID, `YYYY-MM` or `YYYY-MM-DD`. */
  readonly id: string
  readonly label: string
  /** Matching solves, oldest first. */
  readonly solves: readonly AnalyticsSolve[]
}

function monthId(timestamp: number): string {
  const date = new Date(timestamp)
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

/** The local calendar day, as `YYYY-MM-DD`. */
export function dayId(timestamp: number): string {
  return `${monthId(timestamp)}-${String(new Date(timestamp).getDate()).padStart(2, '0')}`
}

const DAY_LABEL = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
})

function monthLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })
}

/**
 * Everything that can be put on either side. The filter that the sides replace
 * is ignored: each side is its own session, event, month or day. The others apply.
 * The latest-solves limit is left to `buildComparisonSide`, which counts it per side.
 */
export function comparisonChoices(
  sessions: readonly Session[],
  filters: AnalyticsFilters,
  mode: ComparisonMode,
  now = Date.now(),
): ComparisonChoice[] {
  const wholeDates = mode === 'months' || mode === 'days'
  const scope: AnalyticsFilters = {
    ...filters,
    event: mode === 'events' ? 'all' : filters.event,
    sessionIds: wholeDates ? filters.sessionIds : null,
    datePreset: wholeDates ? 'all' : filters.datePreset,
    solveLimit: null,
  }
  const groups = new Map<string, AnalyticsSolve[]>()
  for (const solve of filterAnalyticsSolves(sessions, scope, now)) {
    const id =
      mode === 'sessions' ? solve.sessionId
        : mode === 'events' ? solve.event
          : mode === 'months' ? monthId(solve.createdAt)
            : dayId(solve.createdAt)
    const group = groups.get(id)
    if (group) group.push(solve)
    else groups.set(id, [solve])
  }

  if (mode === 'sessions') {
    // A session of this event stays listed when the other filters leave it
    // empty, so a picked session is never swapped for another one.
    return sessions
      .filter((session) =>
        groups.has(session.id) ||
        filters.event === 'all' ||
        session.event === filters.event ||
        session.solves.some((solve) => solve.event === filters.event))
      .map((session) => ({
        id: session.id,
        label: session.name,
        solves: groups.get(session.id) ?? [],
      }))
  }

  if (mode === 'days') {
    // Like sessions, a day of this event stays listed when the other filters
    // leave it empty.
    const days = new Map<string, number>()
    for (const session of sessions) {
      for (const solve of session.solves) {
        if (filters.event === 'all' || solve.event === filters.event) {
          days.set(dayId(solve.createdAt), solve.createdAt)
        }
      }
    }
    return [...days]
      .sort(([, a], [, b]) => b - a)
      .map(([id, timestamp]) => ({
        id,
        label: DAY_LABEL.format(timestamp),
        solves: groups.get(id) ?? [],
      }))
  }

  const choices = [...groups].map(([id, solves]): ComparisonChoice => ({
    id,
    label: mode === 'events' ? getEventLabel(id) : monthLabel(solves[0]!.createdAt),
    solves,
  }))
  return mode === 'events'
    ? choices.sort((a, b) => b.solves.length - a.solves.length)
    : choices.sort((a, b) => latest(b) - latest(a))
}

function latest(choice: ComparisonChoice): number {
  return choice.solves[choice.solves.length - 1]?.createdAt ?? -Infinity
}

/**
 * The pair to show: the picked one while both sides are still listed, else the
 * best available. `preferred` IDs (the page's own filters) come first, then the
 * most practiced events or the most recent sessions, months and days. All but
 * events read left to right, older to newer. Null when there is no second side.
 */
export function resolveComparisonPair(
  choices: readonly ComparisonChoice[],
  mode: ComparisonMode,
  picked: ComparisonPair | undefined,
  preferred: readonly string[] = [],
): ComparisonPair | null {
  const listed = (id: string | undefined) => choices.some((choice) => choice.id === id)
  if (picked && listed(picked[0]) && listed(picked[1])) return picked

  const ranked = choices
    .filter((choice) => choice.solves.length > 0)
    .sort((a, b) =>
      Number(preferred.includes(b.id)) - Number(preferred.includes(a.id)) ||
      (mode === 'events' ? b.solves.length - a.solves.length : latest(b) - latest(a)))
  // One picked side may still be listed; keep it where it was.
  const kept = picked?.findIndex(listed) ?? -1
  if (picked && kept >= 0) {
    const other = ranked.find((choice) => choice.id !== picked[kept])
    if (!other) return null
    return kept === 0 ? [picked[0], other.id] : [other.id, picked[1]]
  }
  const [first, second] = ranked
  if (!first || !second) return null
  return mode === 'events' || latest(first) <= latest(second)
    ? [first.id, second.id]
    : [second.id, first.id]
}

export interface ComparisonSide {
  readonly id: string
  readonly label: string
  /** The one event every solve shares, or null for mixed events. */
  readonly event: PuzzleEvent | null
  /** Matching solves before the latest-solves limit. */
  readonly total: number
  readonly trend: AnalyticsTrend
  readonly overview: AnalyticsOverview
  readonly plusTwoPercent: number | null
  readonly targetMs: number
  readonly subXPercent: number | null
}

export function buildComparisonSide(
  choice: ComparisonChoice,
  solveLimit: number | null,
  trimming: AverageTrimming,
  /** Sub-X target for the side's event, or for null when events are mixed. */
  targetFor: (event: PuzzleEvent | null) => number,
): ComparisonSide {
  const solves = solveLimit === null ? choice.solves : choice.solves.slice(-solveLimit)
  const trend = buildAnalyticsTrend(solves, AVERAGE_SIZES, trimming)
  const event = solves[0]?.event ?? null
  const shared = solves.every((solve) => solve.event === event) ? event : null
  const targetMs = targetFor(shared)
  const percent = (count: number) => (solves.length > 0 ? (count / solves.length) * 100 : null)
  return {
    id: choice.id,
    label: choice.label,
    event: shared,
    total: choice.solves.length,
    trend,
    overview: computeAnalyticsOverview(trend, AVERAGE_SIZES, trimming),
    plusTwoPercent: percent(solves.filter((solve) => solve.penalty === '+2').length),
    targetMs,
    // DNFs count as misses, as in Sub-X analysis.
    subXPercent: percent(trend.times.valid.filter((time) => time < targetMs).length),
  }
}

/** Times are only faster or slower than each other within one event. */
export function sharesEvent(left: ComparisonSide, right: ComparisonSide): boolean {
  return left.event !== null && left.event === right.event
}

export interface ComparisonRow {
  readonly label: string
  readonly left: string
  readonly right: string
  readonly difference: string
  readonly better: 'left' | 'right' | null
}

const NONE = '—'

interface Measure {
  /** Round to what is displayed, so a difference always matches the two values. */
  round: (value: number) => number
  format: (value: number) => string
}

const TIME: Measure = { round: (ms) => Math.floor(ms / 10) * 10, format: (ms) => formatTime(ms) }
const SPREAD: Measure = {
  round: (ms) => Math.round(ms / 10) * 10,
  format: (ms) => `${(ms / 1_000).toFixed(2)} s`,
}
const PERCENT: Measure = {
  round: (value) => Math.round(value * 10) / 10,
  format: (value) => `${value.toFixed(1)}%`,
}
const COUNT: Measure = { round: (value) => value, format: (value) => value.toLocaleString() }
const DURATION: Measure = {
  round: (ms) => ms,
  format: (ms) =>
    ms < 60_000 ? `${(ms / 1_000).toFixed(1)} s`
      : ms < 3_600_000 ? `${(ms / 60_000).toFixed(1)} min`
        : `${(ms / 3_600_000).toFixed(1)} h`,
}

/** "20", "15.50" or "1:30": a target without needless decimals. */
function formatTarget(ms: number): string {
  return formatTime(ms).replace(/\.00$/, '')
}

function bestAverage(side: ComparisonSide, size: number): number | null {
  return side.overview.averages.find((average) => average.size === size)?.best ?? null
}

function relativeSpread({ overview }: ComparisonSide): number | null {
  return overview.meanMs && overview.standardDeviationMs !== null
    ? (overview.standardDeviationMs / overview.meanMs) * 100
    : null
}

export function comparisonRows(
  left: ComparisonSide,
  right: ComparisonSide,
  mode?: ComparisonMode,
): ComparisonRow[] {
  const sameEvent = sharesEvent(left, right)
  const row = (
    label: string,
    measure: Measure,
    read: (side: ComparisonSide) => number | null,
    better: 'lower' | 'higher' | null = null,
    { ratio = false, note }: { ratio?: boolean; note?: (side: ComparisonSide) => string } = {},
  ): ComparisonRow => {
    const values = [left, right].map((side) => {
      const value = read(side)
      return value === null ? null : measure.round(value)
    })
    const [a = null, b = null] = values
    const show = (value: number | null, side: ComparisonSide) =>
      value === null ? NONE : `${measure.format(value)}${note ? ` ${note(side)}` : ''}`
    const comparable = a !== null && b !== null
    return {
      label,
      left: show(a, left),
      right: show(b, right),
      difference: !comparable ? NONE
        // A gap in seconds says little between a 2x2 and a 5x5.
        : ratio && !sameEvent
          ? Math.min(a, b) > 0 ? `${(Math.max(a, b) / Math.min(a, b)).toFixed(2)}×` : NONE
          : measure.format(Math.abs(a - b)),
      better: !comparable || !sameEvent || better === null || a === b ? null
        : (a < b) === (better === 'lower') ? 'left' : 'right',
    }
  }
  const time = (label: string, read: (side: ComparisonSide) => number | null) =>
    row(label, TIME, read, 'lower', { ratio: true })
  const sameTarget = left.targetMs === right.targetMs

  return [
    row('Solves', COUNT, (side) => side.overview.count),
    time('Mean', (side) => side.overview.meanMs),
    time('Median', (side) => side.overview.medianMs),
    time('Best single', (side) => side.overview.best),
    ...AVERAGE_SIZES
      .filter((size) => size === 5 || [left, right].some((side) => bestAverage(side, size) !== null))
      .map((size) => time(`Best ao${size}`, (side) => bestAverage(side, size))),
    row('Standard deviation', SPREAD, (side) => side.overview.standardDeviationMs, 'lower', { ratio: true }),
    ...(sameEvent ? [] : [row('SD as % of mean', PERCENT, relativeSpread)]),
    row(
      sameTarget ? `Sub-${formatTarget(left.targetMs)} rate` : 'Sub-X rate',
      PERCENT,
      (side) => side.subXPercent,
      'higher',
      sameTarget ? {} : { note: (side) => `(sub-${formatTarget(side.targetMs)})` },
    ),
    row('DNF rate', PERCENT, (side) => (side.overview.count > 0 ? side.overview.dnfPercent : null), 'lower'),
    row('+2 rate', PERCENT, (side) => side.plusTwoPercent, 'lower'),
    row('Practice time', DURATION, (side) => side.overview.totalTimeMs),
    ...(mode === 'days' ? [] : [row('Active days', COUNT, (side) => side.overview.activeDays)]),
  ]
}

export interface Matchup {
  /** Percent of all left-against-right solve pairs that the right side wins. */
  readonly rightPercent: number
  /** True when a split this uneven would not be unusual between equal sides. */
  readonly closeToEven: boolean
}

/**
 * Every left solve against every right solve: the faster one wins, a DNF loses
 * and equal results split the pair. One very slow solve costs one solve's worth
 * of pairs, however slow it is, which a mean cannot say.
 *
 * `closeToEven` is the Mann–Whitney test at the usual 5% level (normal
 * approximation with the tie and continuity corrections, so that a handful of
 * solves is not called a real difference).
 */
export function solveMatchup(
  left: AnalyticsTimes,
  leftDnfs: number,
  right: AnalyticsTimes,
  rightDnfs: number,
): Matchup | null {
  const a = left.sorted
  const b = right.sorted
  const leftCount = a.length + leftDnfs
  const rightCount = b.length + rightDnfs
  const pairs = leftCount * rightCount
  if (pairs === 0) return null
  const total = leftCount + rightCount
  let wins = 0
  let ties = 0
  const settle = (leftTied: number, rightTied: number, leftSlower: number) => {
    wins += rightTied * (leftSlower + leftTied / 2)
    const tied = leftTied + rightTied
    ties += tied ** 3 - tied
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    const time = Math.min(a[i] ?? Infinity, b[j] ?? Infinity)
    const fromLeft = i
    const fromRight = j
    while (a[i] === time) i += 1
    while (b[j] === time) j += 1
    settle(i - fromLeft, j - fromRight, leftCount - i)
  }
  settle(leftDnfs, rightDnfs, 0)
  const variance = (pairs / 12) * (total + 1 - ties / (total * (total - 1)))
  return {
    rightPercent: (wins / pairs) * 100,
    closeToEven: Math.abs(wins - pairs / 2) - 0.5 <= 1.96 * Math.sqrt(Math.max(0, variance)),
  }
}

/** One or two plain sentences on what the numbers say. */
export function comparisonSummary(left: ComparisonSide, right: ComparisonSide): string {
  const empty = [left, right].find((side) => side.overview.count === 0)
  if (empty) return `${empty.label} has no solves that match the filters above.`
  const untimed = [left, right].find((side) => side.overview.meanMs === null)
  if (untimed) return `${untimed.label} has only DNFs, so there are no times to compare.`

  const a = TIME.round(left.overview.meanMs!)
  const b = TIME.round(right.overview.meanMs!)
  const [fast, slow] = a <= b ? [left, right] : [right, left]
  const low = Math.min(a, b)
  const high = Math.max(a, b)
  if (!sharesEvent(left, right)) {
    return low > 0
      ? `${slow.label} takes ${(high / low).toFixed(2)} times as long as ${fast.label} on average.`
      : `${left.label} averages ${formatTime(a)} and ${right.label} averages ${formatTime(b)}.`
  }

  const { rightPercent, closeToEven } = solveMatchup(
    left.trend.times, left.overview.dnfCount, right.trend.times, right.overview.dnfCount,
  )!
  const chance = closeToEven ? ' With this many solves, that could be chance.' : ''
  if (a === b) return `Both average ${formatTime(a)}.`
  const gap = high - low
  const wins = fast === right ? rightPercent : 100 - rightPercent
  const share = Math.round(wins)
  const matchup =
    share === 50 ? 'but solve against solve they are even'
      // 99.7% is not every time.
      : share > 50 ? `and wins ${share === 100 && wins < 100 ? 'over 99' : share}% of the time, solve against solve`
        : `but wins only ${share}% of the time, solve against solve`
  return `${fast.label} is ${formatTime(gap)}${gap < 60_000 ? ' s' : ''} faster on average (${
    ((gap / high) * 100).toFixed(1)}%), ${matchup}.${chance}`
}

export interface ShareUnder {
  readonly thresholds: readonly number[]
  readonly left: readonly number[]
  readonly right: readonly number[]
}

/**
 * Percent of each side's solves strictly faster than each threshold, over the
 * range the two sides share. Both read as shares, so sides of different sizes
 * compare directly. DNFs are never under a time, and the slowest 2% of times
 * are left off the end so that a few long solves cannot squeeze the rest.
 */
export function shareUnder(left: ComparisonSide, right: ComparisonSide): ShareUnder | null {
  const times = [left.trend.times.sorted, right.trend.times.sorted] as const
  if (times.some((sorted) => sorted.length === 0)) return null
  const low = Math.min(...times.map((sorted) => sorted[0]!))
  const high = Math.max(...times.map((sorted) => sorted[Math.ceil((sorted.length - 1) * 0.98)]!))
  const step = Math.max(10, trendStep((high - low) / 80))
  const first = Math.floor(low / step)
  const count = Math.floor(high / step) + 1 - first + 1
  const thresholds = Array.from({ length: count }, (_, index) => (first + index) * step)
  const share = (sorted: readonly number[], solves: number) => {
    let under = 0
    return thresholds.map((threshold) => {
      while (under < sorted.length && sorted[under]! < threshold) under += 1
      return (under / solves) * 100
    })
  }
  return {
    thresholds,
    left: share(times[0], left.overview.count),
    right: share(times[1], right.overview.count),
  }
}
