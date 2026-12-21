import { useEffect, useSyncExternalStore } from 'react'
import { sharedAudioContext } from '../lib/alerts'
import {
  getMetronomePrefs,
  scheduleSolveBeeps,
  subscribeMetronomePrefs,
} from '../lib/metronome'

/**
 * Sounds the Metronome tool's timed beeps while a solve runs. `startedAt` is
 * the running solve's `performance.now()` start, or null when no solve runs.
 * The beeps are queued on the audio clock once the running state has
 * committed, and the ones still pending are cancelled when the solve ends.
 * This only observes the timer; it never feeds back into it.
 */
export function useSolveBeeps(startedAt: number | null): void {
  const prefs = useSyncExternalStore(subscribeMetronomePrefs, getMetronomePrefs)
  const { beepEnabled, beepTimes, volume } = prefs

  useEffect(() => {
    if (startedAt === null || !beepEnabled || beepTimes.length === 0) return
    const context = sharedAudioContext()
    if (!context) return

    let disposed = false
    let cancel: (() => void) | null = null
    const schedule = () => {
      if (disposed) return
      cancel = scheduleSolveBeeps(
        context,
        beepTimes,
        performance.now() - startedAt,
        volume,
      )
    }
    if (context.state === 'running') schedule()
    else void context.resume().then(schedule, () => undefined)

    return () => {
      disposed = true
      cancel?.()
    }
  }, [startedAt, beepEnabled, beepTimes, volume])
}
