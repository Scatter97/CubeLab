import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { addLocalDays } from '../lib/analytics'
import { recapSteps, runInTurns, solvesBetween, weekStart, type WeeklyRecap } from '../lib/weeklyRecap'
import {
  changeWeeklyRecapNotice,
  parseWeeklyRecapNotice,
  readWeeklyRecapNotice,
  subscribeWeeklyRecapNotice,
  weekKey,
} from '../lib/weeklyRecapNotice'
import type { AverageTrimming, Session } from '../types'

/** Which results count as a personal best: the ones shown in Statistics. */
export interface RecapStatistics {
  averageSizes: readonly number[]
  mo3: boolean
  trimming: AverageTrimming
}

/** The recap of one week, or null until it is ready. Never works while `paused`. */
export function useWeeklyRecap(
  sessions: readonly Session[], week: number | null, { averageSizes, mo3, trimming }: RecapStatistics, paused = false,
): WeeklyRecap | null {
  const request = useMemo(
    () => week === null ? null : { sessions, week, averageSizes, mo3, trimming },
    [averageSizes, mo3, sessions, trimming, week],
  )
  const [done, setDone] = useState<{ request: typeof request; recap: WeeklyRecap } | null>(null)
  const ready = done?.request === request
  // Before paint: a short history shows no empty frame.
  useLayoutEffect(() => {
    if (!request || paused || ready) return
    return runInTurns(
      recapSteps(request.sessions, request.week, request.averageSizes, request.trimming, request.mo3),
      (recap) => setDone({ request, recap }),
    )
  }, [paused, ready, request])
  // A later edit keeps the numbers on screen until the new ones are ready.
  return week !== null && done?.recap.start === week ? done.recap : null
}

const lastWeek = () => addLocalDays(weekStart(Date.now()), -7)

export function useWeeklyRecapNoticeState() {
  return parseWeeklyRecapNotice(useSyncExternalStore(subscribeWeeklyRecapNotice, readWeeklyRecapNotice))
}

/**
 * Last week's recap until it is opened or dismissed. The week is read when
 * CubeLab opens and when someone comes back to it, not at midnight, so a new
 * week never moves the page in the middle of a session.
 */
export function useWeeklyRecapNotice(sessions: readonly Session[], statistics: RecapStatistics, paused: boolean) {
  const [week, setWeek] = useState(lastWeek)
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') setWeek(lastWeek()) }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const { show, seen } = useWeeklyRecapNoticeState()
  // Stays set through later pauses, so the row does not blink around a solve.
  const [started, setStarted] = useState(false)
  if (!paused && !started) setStarted(true)
  const due = started && show && (seen === null || seen < weekKey(week))
  // New solves belong to this week. The work is done again only when last week's
  // count changes, as after an import, a restore or a deletion.
  const count = useMemo(() => due ? solvesBetween(sessions, week, addLocalDays(week, 7)) : 0, [due, sessions, week])
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const counted = useMemo(() => sessions, [count, week])
  const recap = useWeeklyRecap(counted, count > 0 ? week : null, statistics, paused)
  const dismiss = useCallback(() => changeWeeklyRecapNotice({ seen: weekKey(week) }), [week])
  return { recap: due ? recap : null, dismiss }
}
