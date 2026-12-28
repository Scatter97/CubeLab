import { useCallback, useEffect, useRef, useState } from 'react'
import {
  inspectionWarningEvents,
  playAlertSound,
  vibrateAlert,
  type AlertTone,
} from '../lib/alerts'
import { activeInspectionStartedAt, type TimerState } from '../timer/machine'
import type { AlertChannel, Settings } from '../types'

interface TimerAlert {
  tone: AlertTone
  id: number
  message?: string
  visualTone?: AlertTone
}

/** Plays, vibrates and shows the short alerts above the timer. */
export function useTimerAlerts() {
  const [timerAlert, setTimerAlert] = useState<TimerAlert | null>(null)
  const alertIdRef = useRef(0)
  const alertTimeoutRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (alertTimeoutRef.current !== null) {
        window.clearTimeout(alertTimeoutRef.current)
      }
    },
    [],
  )

  const triggerAlert = useCallback(
    (
      tone: AlertTone,
      channel: AlertChannel,
      volume: number,
      message?: string,
      forceVisual = false,
      visualTone?: AlertTone,
    ) => {
      if (channel !== 'off') {
        if (channel.includes('sound')) playAlertSound(tone, volume)
        if (channel.includes('haptic')) vibrateAlert(tone)
      }
      if (!forceVisual && !channel.includes('visual')) return

      alertIdRef.current += 1
      setTimerAlert({ tone, id: alertIdRef.current, message, visualTone })
      if (alertTimeoutRef.current !== null) {
        window.clearTimeout(alertTimeoutRef.current)
      }
      const duration = message ? 1_600 : tone === 'warning' ? 900 : 650
      alertTimeoutRef.current = window.setTimeout(
        () => setTimerAlert(null),
        duration,
      )
    },
    [],
  )

  return { timerAlert, triggerAlert }
}

interface InspectionWarningOptions {
  state: TimerState
  inspectionElapsedMs: number | null
  direction: Settings['inspectionCountDirection']
  warnAt8s: boolean
  warnAt12s: boolean
  channel: AlertChannel
  volume: number
  announce: (message: string) => void
  triggerAlert: ReturnType<typeof useTimerAlerts>['triggerAlert']
}

/** Gives each enabled warning once per inspection. */
export function useInspectionWarnings({
  state,
  inspectionElapsedMs,
  direction,
  warnAt8s,
  warnAt12s,
  channel,
  volume,
  announce,
  triggerAlert,
}: InspectionWarningOptions): void {
  const inspectionWarningRef = useRef<{
    startedAt: number | null
    warned: Record<'8s' | '12s', boolean>
  }>({
    startedAt: null,
    warned: { '8s': false, '12s': false },
  })

  useEffect(() => {
    const startedAt = activeInspectionStartedAt(state)
    if (startedAt === null) {
      inspectionWarningRef.current = {
        startedAt: null,
        warned: { '8s': false, '12s': false },
      }
      return
    }

    if (inspectionWarningRef.current.startedAt !== startedAt) {
      inspectionWarningRef.current = {
        startedAt,
        warned: { '8s': false, '12s': false },
      }
    }

    const elapsedMs = inspectionElapsedMs ?? 0
    const events = inspectionWarningEvents(
      direction,
      warnAt8s,
      warnAt12s,
    )

    for (const event of events) {
      if (
        inspectionWarningRef.current.warned[event.key] ||
        elapsedMs < event.elapsedMs
      ) {
        continue
      }

      inspectionWarningRef.current.warned[event.key] = true
      announce(event.label)
      triggerAlert(
        'warning',
        channel,
        volume,
        undefined,
        true,
        event.key === '12s' ? 'danger' : 'warning',
      )
    }
  }, [announce, channel, direction, inspectionElapsedMs, state, triggerAlert, volume, warnAt12s, warnAt8s])
}
