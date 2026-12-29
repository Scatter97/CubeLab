/**
 * All-time personal bests for the shareable PB card. A result is a personal
 * best when it beat every earlier result of its kind for that event, in every
 * session. Ties do not count, and averages never span two sessions.
 */
import type { AverageTrimming, PersonalBestChoice, Session, Solve } from '../types'
import { isDateTimestamp } from './dates'
import { formatTime } from './format'
import { variableCube } from './practiceScramble'
import { calculateMeanFromTimes, calculateRollingAverages, effectiveTimeMs, type StatResult } from './stats'
import type { StatWindow } from './statWindows'

export interface PersonalBest extends StatWindow {
  ms: number
  /** The best it replaced, or null for the first result of its kind. */
  previousMs: number | null
}

export interface BestHistoryPoint {
  /** Null for a DNF. */
  ms: number | null
  /** When its newest solve was recorded. */
  createdAt: number
}

/** The kinds a single solve is checked for, as in "Back up after a PB". */
export function solveWindows(id: string): StatWindow[] {
  return [1, 5, 12].map(size => ({ id, size, mean: false }))
}

export function windowLabel({ size, mean }: Pick<StatWindow, 'size' | 'mean'>): string {
  return size === 1 ? 'single' : `${mean ? 'mo' : 'ao'}${size}`
}

/** The bests of the kinds someone chose for this. */
export function chosenBests(bests: readonly PersonalBest[], choice: PersonalBestChoice): PersonalBest[] {
  const sizes = [choice.single && 1, choice.ao5 && 5, choice.ao12 && 12]
  return choice.enabled ? bests.filter(({ size, mean }) => !mean && sizes.includes(size)) : []
}

/** "PB single by 0.43, ao5 by 0.11". A line may break only after a comma. */
export function bestsLabel(bests: readonly PersonalBest[]): string {
  return bests.map((best, index) => {
    const faster = best.previousMs === null ? '' : ` by ${formatTime(best.previousMs - best.ms)}`
    return `${index ? '' : 'PB '}${windowLabel(best)}${faster}`.replaceAll(' ', '\u00a0')
  }).join(', ')
}

/** Solves that compete for the same best. Each N×N size is its own puzzle. */
function sameKind(solves: readonly Solve[], like: Solve): Solve[] {
  const cubeSize = (solve: Solve) => variableCube(solve.scramble)?.size
  const size = like.event === 'cubennn' ? cubeSize(like) : null
  return solves.filter(solve => solve.event === like.event && (size === null || cubeSize(solve) === size))
}

/** Every complete window, newest first, like the solves. */
function results(solves: readonly Solve[], { size, mean }: StatWindow, trimming: AverageTrimming): StatResult[] {
  if (size > 1 && !mean) return calculateRollingAverages(solves, size, trimming)
  const times = solves.map(effectiveTimeMs)
  if (mean) return times.slice(2).map((_, index) => calculateMeanFromTimes(times.slice(index, index + 3)))
  return times.map(ms => ms === null ? { status: 'dnf' } : { status: 'value', ms })
}

const milliseconds = (result: StatResult | undefined) => result?.status === 'value' ? result.ms : null

/**
 * This result and the earlier ones in its own session, newest first, or null when it is not a value.
 * `limit` stops after that many earlier solves.
 */
function ownResults(session: Session, window: StatWindow, trimming: AverageTrimming, limit = Infinity) {
  const start = session.solves.findIndex(solve => solve.id === window.id)
  const newest = session.solves[start]
  if (!newest) return null
  const solves = sameKind(session.solves.slice(start, start + window.size + limit), newest)
  // A session can mix events after an import. Such a window is not one average.
  const oldest = session.solves[start + window.size - 1]
  if (!oldest || solves[window.size - 1] !== oldest) return null
  const own = results(solves, window, trimming)
  const ms = milliseconds(own[0])
  return ms === null ? null : { newest, solves, results: own, ms }
}

/**
 * Another session's results, without any set after this one. Undated ones count as earlier.
 * Importing a file twice makes copies, and a copy of the solve itself is not an earlier tie.
 */
function earlierResults(other: Session, newest: Solve, window: StatWindow, trimming: AverageTrimming) {
  const solves = sameKind(other.solves, newest)
  const dated = isDateTimestamp(newest.createdAt)
  const later = ({ createdAt, rawMs, scramble }: Solve) => dated && isDateTimestamp(createdAt)
    && (createdAt > newest.createdAt
      || (createdAt === newest.createdAt && rawMs === newest.rawMs && scramble === newest.scramble))
  return {
    solves,
    results: results(solves, window, trimming).map((result, index) => later(solves[index]!) ? null : result),
  }
}

/** Which of these results, all from one session, were personal bests when they were set. */
export function personalBests(
  sessions: readonly Session[],
  sessionId: string,
  windows: readonly StatWindow[],
  trimming: AverageTrimming,
): PersonalBest[] {
  const session = sessions.find(item => item.id === sessionId)
  if (!session) return []
  return windows.flatMap(window => {
    // Most results lose to a recent one, so an ordinary solve never reads a long history.
    const recent = ownResults(session, window, trimming, 50)
    if (!recent) return []
    const { newest, ms } = recent
    let previousMs: number | null = null
    const beatsAll = (earlier: readonly StatResult[]) => earlier.every(result => {
      const other = milliseconds(result)
      if (other !== null && (previousMs === null || other < previousMs)) previousMs = other
      return other === null || other > ms
    })
    const best = beatsAll(recent.results.slice(1))
      && beatsAll(ownResults(session, window, trimming)?.results.slice(1) ?? [])
      && sessions.every(other => other.id === sessionId || beatsAll(earlierResults(other, newest, window, trimming).results))
    if (!best) return []
    return [{ ...window, ms, previousMs }]
  })
}

/** Every result of this kind up to and including this one, oldest first. */
export function bestHistory(
  sessions: readonly Session[],
  sessionId: string,
  window: StatWindow,
  trimming: AverageTrimming,
): BestHistoryPoint[] {
  const session = sessions.find(item => item.id === sessionId)
  const found = session && ownResults(session, window, trimming)
  if (!session || !found) return []
  const points: (BestHistoryPoint & { order: number })[] = []
  const add = (solves: readonly Solve[], earlier: readonly StatResult[]) => {
    // Sessions keep their own order, which can differ from the recorded dates.
    let order = -Infinity
    for (let index = earlier.length - 1; index >= 0; index -= 1) {
      const result = earlier[index]
      if (!result) continue
      const { createdAt } = solves[index]!
      if (isDateTimestamp(createdAt)) order = Math.max(order, createdAt)
      points.push({ ms: milliseconds(result), createdAt, order })
    }
  }
  for (const other of sessions) {
    if (other.id === sessionId) continue
    const earlier = earlierResults(other, found.newest, window, trimming)
    add(earlier.solves, earlier.results)
  }
  add(found.solves.slice(1), found.results.slice(1))
  points.sort((a, b) => a.order === b.order ? 0 : a.order - b.order)
  return [...points.map(({ ms, createdAt }) => ({ ms, createdAt })), { ms: found.ms, createdAt: found.newest.createdAt }]
}
