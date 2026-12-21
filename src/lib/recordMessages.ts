import type { Session, Settings, Solve } from '../types'
import { calculateBestAverage, calculateBestMeanOf3, calculateBestSingle, getSessionStats, type SessionStats, type StatPair } from './stats'

// Inactive histories are immutable. A new solve, edit, deletion or import
// replaces the array, invalidating its cache without retaining old histories.
type History = readonly Solve[]
const cache = new WeakMap<History, { key: string; solves: History; best: Map<string, number | null> }>()

function otherBest(history: History, event: Solve['event'], label: string, settings: Settings) {
  const trimming = { better: settings.averageTrimBetter, worse: settings.averageTrimWorse }
  const key = [event, trimming.better, trimming.worse].join('/')
  let entry = cache.get(history)
  if (!entry || entry.key !== key) {
    entry = { key, solves: history.filter(solve => solve.event === event), best: new Map() }
    cache.set(history, entry)
  }
  if (!entry.best.has(label)) {
    const value = label === 'single' ? calculateBestSingle(entry.solves)
      : label === 'mo3' ? calculateBestMeanOf3(entry.solves)
      : calculateBestAverage(entry.solves, Number(label.slice(2)), trimming)
    entry.best.set(label, value)
  }
  return entry.best.get(label)
}

/** Compare only a freshly recorded result, after the timer has painted.
 * Average windows belong to one session. A first mark sets a baseline. */
export function recordMessages(
  before: SessionStats, after: SessionStats, active: Session, sessions: readonly Session[], settings: Settings,
): string[] {
  const newest = active.solves[0]
  if (!newest || settings.timerLayout !== 'cstimer' || after.count !== before.count + 1) return []
  const personal: string[] = []
  const local: string[] = []
  const event = newest.event
  // Imported mixed histories still contribute to session stats. Only solves
  // of this puzzle count towards the corresponding personal best.
  const mixed = (settings.logoSinglePB || settings.logoAveragePB) && active.solves.some(s => s.event !== event)
  const eventSolves = mixed ? active.solves.filter(s => s.event === event) : null
  const trimming = { better: settings.averageTrimBetter, worse: settings.averageTrimWorse }
  const sizes = [...after.averages.keys()]
  // Startup presentation may defer best-average windows for one frame. A
  // record is only judged against completed bests.
  if (before.averageBestsPending) before = getSessionStats(active.solves.slice(1), sizes, trimming)
  if (after.averageBestsPending) after = getSessionStats(active.solves, sizes, trimming)
  const eventBefore = eventSolves ? getSessionStats(eventSolves.slice(1), sizes, trimming) : before
  const eventAfter = eventSolves ? getSessionStats(eventSolves, sizes, trimming) : after

  function check(label: string, pair: (stats: SessionStats) => StatPair | undefined) {
    const single = label === 'single'
    if (single ? settings.logoSinglePB : settings.logoAveragePB) {
      const latest = pair(eventAfter)?.latest
      let best = pair(eventBefore)?.best
      if (latest?.status === 'value' && (best == null || latest.ms < best)) {
        for (const session of sessions) {
          if (session.id === active.id) continue
          const candidate = otherBest(session.solves, event, label, settings)
          if (candidate != null && (best == null || candidate < best)) best = candidate
          if (best != null && latest.ms >= best) break
        }
        if (best != null && latest.ms < best) {
          personal.push(label)
          return
        }
      }
    }
    if (single ? settings.logoSessionSingle : settings.logoSessionAverage) {
      const previous = pair(before)?.best
      const latest = pair(after)?.latest
      if (previous != null && latest?.status === 'value' && latest.ms < previous) local.push(label)
    }
  }
  check('single', stats => stats.single)
  if (settings.statVisibility.mo3) check('mo3', stats => stats.mo3)
  for (const size of after.averages.keys()) check('ao' + size, stats => stats.averages.get(size))
  const messages: string[] = []
  if (personal.length) messages.push('Personal best ' + personal.join(', ') + '!')
  if (local.length) messages.push('Session best ' + local.join(', ') + '!')
  return messages
}
