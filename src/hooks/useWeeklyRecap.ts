import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { addLocalDays } from '../lib/analytics'
import { hasSolvesBetween, recapSteps, runInTurns, weekStart, type WeeklyRecap } from '../lib/weeklyRecap'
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

/** The recap of one week, or null until it is ready. */
export function useWeeklyRecap(
  sessions: readonly Session[], week: number, { averageSizes, mo3, trimming }: RecapStatistics,
): WeeklyRecap | null {
  const request = useMemo(
    () => ({ sessions, week, averageSizes, mo3, trimming }),
    [averageSizes, mo3, sessions, trimming, week],
  )
  const [done, setDone] = useState<{ request: typeof request; recap: WeeklyRecap } | null>(null)
  const ready = done?.request === request
  // Before paint: a short history shows no empty frame.
  useLayoutEffect(() => {
    if (ready) return
    return runInTurns(
      recapSteps(request.sessions, request.week, request.averageSizes, request.trimming, request.mo3),
      (recap) => setDone({ request, recap }),
    )
  }, [ready, request])
  // A later edit keeps the numbers on screen until the new ones are ready.
  return done?.recap.start === week ? done.recap : null
}

const lastWeek = () => addLocalDays(weekStart(Date.now()), -7)

export function useWeeklyRecapNoticeState() {
  return parseWeeklyRecapNotice(useSyncExternalStore(subscribeWeeklyRecapNotice, readWeeklyRecapNotice))
}

/**
 * Whether last week has solves and its recap has not been opened. The week is
 * read when CubeLab opens and when someone comes back to it, not at midnight, so
 * the button never changes in the middle of a session.
 */
export function useNewWeeklyRecap(sessions: readonly Session[]) {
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
  const due = show && (seen === null || seen < weekKey(week))
  const ready = useMemo(() => due && hasSolvesBetween(sessions, week, addLocalDays(week, 7)), [due, sessions, week])
  const markSeen = useCallback(() => changeWeeklyRecapNotice({ seen: weekKey(week) }), [week])
  return { ready, markSeen }
}
