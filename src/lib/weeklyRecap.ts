import type { AverageTrimming, PuzzleEvent, Session, Solve, StatPrecision } from '../types'
import { addLocalDays, officialSessions } from './analytics'
import { formatTimeWithPrecision } from './format'
import {
  calculateAverageFromTimes,
  calculateBestAverage,
  calculateBestMeanOf3,
  calculateBestSingle,
  effectiveTimeMs,
} from './stats'

/** Completed solves an event needs in both weeks before their averages are compared. */
export const RECAP_COMPARE_MIN = 12
/** Windows checked before the work may be paused. */
const BLOCK = 2_000
/** Puzzles that differ from solve to solve, or whose result is not the time. */
const TIMES_NOT_COMPARABLE: ReadonlySet<string> = new Set(['333fm', '333mbf', 'cubennn', 'misc'])

export interface RecapBest {
  readonly event: PuzzleEvent
  /** `single`, `mo3` or an average such as `ao5`. */
  readonly label: string
  readonly ms: number
  readonly previousMs: number
}

export interface RecapEvent {
  readonly event: PuzzleEvent
  readonly solves: number
  /** Average of the week's completed solves, trimmed as every average is. */
  readonly averageMs: number | null
  /** The week before, when both weeks have enough solves to compare. */
  readonly previousMs: number | null
}

export interface WeeklyRecap {
  /** Monday at local midnight. */
  readonly start: number
  readonly solves: number
  readonly previousSolves: number
  /** Solves on each day, Monday first. */
  readonly days: readonly number[]
  /** Most solved first. */
  readonly events: readonly RecapEvent[]
  readonly bests: readonly RecapBest[]
  /** The event whose average fell by the largest share, if any got faster. */
  readonly improvement: RecapEvent | null
}

/** Local midnight on the Monday of this week. Analytics counts weeks the same way. */
export function weekStart(timestamp: number): number {
  return addLocalDays(timestamp, -((new Date(timestamp).getDay() + 6) % 7))
}

export function solvesBetween(sessions: readonly Session[], start: number, end: number): number {
  let count = 0
  for (const session of sessions) {
    if (session.unofficial) continue
    for (const { createdAt } of session.solves) if (createdAt >= start && createdAt < end) count += 1
  }
  return count
}

/** The nearest weeks before and after this one that have solves. */
export function weeksAround(sessions: readonly Session[], start: number): { previous: number | null; next: number | null } {
  const end = addLocalDays(start, 7)
  let previous = -Infinity
  let next = Infinity
  for (const { solves } of officialSessions(sessions)) {
    for (const { createdAt } of solves) {
      if (createdAt < start && createdAt > previous) previous = createdAt
      else if (createdAt >= end && createdAt < next) next = createdAt
    }
  }
  return {
    previous: Number.isFinite(previous) ? weekStart(previous) : null,
    next: Number.isFinite(next) ? weekStart(next) : null,
  }
}

/** `mo3` is a mean, so its size alone would not tell it from an ao3. */
interface BestKind {
  readonly label: string
  readonly size: number
  readonly best: (solves: readonly Solve[]) => number | null
}

/**
 * Best result of every window whose newest solve was made in [from, to). A
 * window belongs to one session, as it does for every personal best. Stops at
 * the first result of `enough` or faster.
 */
function* bestBetween(
  histories: readonly (readonly Solve[])[], kind: BestKind, from: number, to: number, enough = -Infinity,
): Generator<void, number | null> {
  const inside = (solve: Solve | undefined) => solve !== undefined && solve.createdAt >= from && solve.createdAt < to
  let best: number | null = null
  for (const solves of histories) {
    for (let start = 0; start < solves.length;) {
      if (!inside(solves[start])) {
        start += 1
        continue
      }
      let end = start + 1
      while (end - start < Math.max(BLOCK, kind.size) && inside(solves[end])) end += 1
      const value = kind.best(solves.slice(start, end + kind.size - 1))
      if (value !== null && (best === null || value < best)) best = value
      if (best !== null && best <= enough) return best
      start = end
      yield
    }
  }
  return best
}

function trimmedAverage(solves: readonly Solve[], trimming: AverageTrimming): number | null {
  const times = solves.map(effectiveTimeMs).filter((time) => time !== null)
  if (times.length < 3) return null
  const result = calculateAverageFromTimes(times, times.length, trimming)
  return result?.status === 'value' ? result.ms : null
}

/**
 * Solves, personal bests and the biggest improvement of the week that starts at
 * `start`. Leaves out unofficial sessions, as Analytics does. Yields between
 * short pieces of work, so a long history never holds up the page.
 */
export function* recapSteps(
  sessions: readonly Session[], start: number, averageSizes: readonly number[], trimming: AverageTrimming, mo3 = true,
): Generator<void, WeeklyRecap> {
  const end = addLocalDays(start, 7)
  const before = addLocalDays(start, -7)
  const dayEnds = [1, 2, 3, 4, 5, 6, 7].map((day) => addLocalDays(start, day))
  const days = [0, 0, 0, 0, 0, 0, 0]
  const week = new Map<PuzzleEvent, Solve[]>()
  const weekBefore = new Map<PuzzleEvent, Solve[]>()
  const official = officialSessions(sessions)
  let previousSolves = 0
  for (const session of official) {
    for (const solve of session.solves) {
      if (solve.createdAt < before || solve.createdAt >= end) continue
      const inWeek = solve.createdAt >= start
      if (inWeek) days[dayEnds.findIndex((dayEnd) => solve.createdAt < dayEnd)]! += 1
      else previousSolves += 1
      const group = inWeek ? week : weekBefore
      const solves = group.get(solve.event)
      if (solves) solves.push(solve)
      else group.set(solve.event, [solve])
    }
  }
  yield

  const kinds: BestKind[] = [
    { label: 'single', size: 1, best: calculateBestSingle },
    ...(mo3 ? [{ label: 'mo3', size: 3, best: calculateBestMeanOf3 }] : []),
    ...[...new Set(averageSizes)].sort((a, b) => a - b).map((size) => ({
      label: `ao${size}`, size, best: (solves: readonly Solve[]) => calculateBestAverage(solves, size, trimming),
    })),
  ]
  const events: RecapEvent[] = []
  const bests: RecapBest[] = []
  for (const [event, solves] of [...week].sort((a, b) => b[1].length - a[1].length)) {
    const earlier = weekBefore.get(event) ?? []
    const completed = (list: readonly Solve[]) => list.filter((solve) => solve.penalty !== 'dnf').length
    const comparable = !TIMES_NOT_COMPARABLE.has(event) &&
      Math.min(completed(solves), completed(earlier)) >= RECAP_COMPARE_MIN
    events.push({
      event,
      solves: solves.length,
      averageMs: trimmedAverage(solves, trimming),
      previousMs: comparable ? trimmedAverage(earlier, trimming) : null,
    })
    yield

    const histories = official
      .map((session) => session.solves.some((solve) => solve.event !== event)
        ? session.solves.filter((solve) => solve.event === event) : session.solves)
      .filter((history) => history.length > 0)
    for (const kind of kinds) {
      const ms = yield* bestBetween(histories, kind, start, end)
      if (ms === null) continue
      // A result as fast in an earlier week means there is no record to look for.
      const previousMs = yield* bestBetween(histories, kind, -Infinity, start, ms)
      // The first result of a kind only sets a mark to beat.
      if (previousMs !== null && ms < previousMs) bests.push({ event, label: kind.label, ms, previousMs })
    }
  }

  const gain = ({ averageMs, previousMs }: RecapEvent) =>
    averageMs === null || previousMs === null ? 0 : (previousMs - averageMs) / previousMs
  const improvement = events.reduce<RecapEvent | null>(
    (top, event) => gain(event) > (top ? gain(top) : 0) ? event : top, null)

  return {
    start,
    solves: days.reduce((total, count) => total + count, 0),
    previousSolves,
    days,
    events,
    bests,
    improvement,
  }
}

/** How much faster the week's average was, such as `0.43 s`. */
export function formatGain({ averageMs, previousMs }: RecapEvent, precision: StatPrecision): string {
  const ms = (previousMs ?? 0) - (averageMs ?? 0)
  // Tenths are for reading a time. A smaller gain would show as 0.0.
  return `${formatTimeWithPrecision(ms, ms < 1_000 ? 'centiseconds' : precision)}${ms < 60_000 ? ' s' : ''}`
}

/** Runs the work in short turns. `onDone` comes at once when the first turn is enough. */
export function runInTurns<T>(steps: Generator<void, T>, onDone: (result: T) => void, turnMs = 8): () => void {
  let task: number | undefined
  const turn = () => {
    const until = performance.now() + turnMs
    let step = steps.next()
    while (!step.done && performance.now() < until) step = steps.next()
    if (step.done) onDone(step.value)
    else task = window.setTimeout(turn)
  }
  turn()
  return () => window.clearTimeout(task)
}
