import { useEffect, useRef } from 'react'
import { INSPECTION_CALLS, speakInspectionCall, type InspectionCall } from '../lib/inspectionVoice'

/**
 * Speaks each call once per inspection, at 8 and 12 seconds used. The calls
 * follow the official ones, so they count up even when the display counts down.
 */
export function useInspectionVoice(
  enabled: boolean,
  startedAt: number | null,
  elapsedMs: number | null,
  volume: number,
): void {
  const calls = useRef<{ startedAt: number | null; said: InspectionCall[]; stop: () => void }>({
    startedAt: null, said: [], stop: () => {},
  })
  useEffect(() => {
    const current = calls.current
    if (current.startedAt !== startedAt) {
      // The solve has started or inspection was cancelled.
      current.stop()
      calls.current = { startedAt, said: [], stop: () => {} }
    }
    if (!enabled || startedAt === null || elapsedMs === null) return
    // A page that was asleep past both moments says only the later one.
    const due = INSPECTION_CALLS.filter((call) =>
      elapsedMs >= call * 1_000 && !calls.current.said.includes(call))
    const latest = due.at(-1)
    if (latest === undefined) return
    calls.current.said.push(...due)
    calls.current.stop = speakInspectionCall(latest, volume)
  }, [elapsedMs, enabled, startedAt, volume])
  useEffect(() => () => calls.current.stop(), [])
}
