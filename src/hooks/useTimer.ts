import { ACTIVITY_LOCK, setTimingActive } from '../lib/repository/tabLocks'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  restartBlocked,
  transitionTimer,
  type TimerCompletion,
  type TimerEvent,
  type TimerInput,
  type TimerState,
} from '../timer/machine'
import type { ExternalTimerEvent } from '../timer/external'

export interface UseTimerOptions {
  inspectionEnabled: boolean
  holdDurationMs: number
  /** Presses needed to finish a solve. Above one, each earlier press marks a phase. */
  phaseCount?: number
  onSolve: (completion: TimerCompletion) => void
  /** Optional destination gate/capture, invoked exactly at the running transition. */
  onStart?: () => boolean
  /**
   * An outside timer started but CubeLab could not take the solve: `onStart`
   * refused it or another tab holds the activity lock. Its stop is ignored.
   */
  onExternalRefused?: () => void
  /** Injectable for deterministic tests; defaults to performance.now. */
  now?: () => number
}

export interface TimerController {
  state: TimerState
  holdProgress: number
  inspectionElapsedMs: number | null
  press: (input: TimerInput, at?: number) => void
  release: (input: TimerInput) => void
  /** Starts a solve immediately, skipping the hold. Used by the virtual cube. */
  startNow: (at?: number) => void
  /** True only when an explicit cancellation ended inspection. */
  cancel: () => boolean
  /**
   * Feeds in an outside timer's event. The caller must drop a `start` while the
   * timer may not start (no scramble, or a dialog is open).
   */
  external: (event: ExternalTimerEvent) => void
}

/**
 * React adapter around the pure timer machine. The authoritative state also
 * lives in a ref so two DOM events in the same frame cannot both record a
 * solve (for example, an OS key repeat followed by a synthetic event).
 */
export function useTimer(options: UseTimerOptions): TimerController {
  const [state, setState] = useState<TimerState>({ status: 'idle' })
  const stateRef = useRef<TimerState>(state)
  const [now] = useState<() => number>(
    () => options.now ?? (() => performance.now()),
  )
  const [clock, setClock] = useState(() => now())

  const onSolveRef = useRef(options.onSolve)
  const onStartRef = useRef(options.onStart)
  const onExternalRefusedRef = useRef(options.onExternalRefused)
  useLayoutEffect(() => {
    onSolveRef.current = options.onSolve
    onStartRef.current = options.onStart
    onExternalRefusedRef.current = options.onExternalRefused
  }, [options.onSolve, options.onStart, options.onExternalRefused])

  const unlock = useRef<(() => void) | null>(null)
  const buffered = useRef<TimerEvent[] | null>(null)
  const releaseActivity = useCallback(() => {
    buffered.current = null
    setTimingActive(false)
    unlock.current?.()
    unlock.current = null
  }, [])
  useEffect(() => releaseActivity, [releaseActivity])

  const dispatch = useCallback((event: TimerEvent) => {
    const previous = stateRef.current
    const { state: next, completed } = transitionTimer(previous, event)

    if (next.status === 'running' && previous.status !== 'running' && onStartRef.current?.() === false) {
      stateRef.current = { status: 'idle' }
      setState(stateRef.current)
      releaseActivity()
      if (event.type === 'external-start') onExternalRefusedRef.current?.()
      return
    }

    if (next !== previous) {
      stateRef.current = next
      setState(next)
      if ('at' in event) setClock(event.at)
    }

    if (completed) {
      onSolveRef.current(completed)
    }
    if (next.status === 'idle') releaseActivity()
  }, [releaseActivity])

  const applyEvent = useCallback((event: TimerEvent) => {
    if (buffered.current) {
      if (event.type === 'cancel') releaseActivity()
      else buffered.current.push(event)
      return
    }
    // Avoid taking a cross-tab activity lock for an ignored press. The
    // machine also checks the captured timestamp when replaying a queued tap.
    if (event.type === 'press' && restartBlocked(stateRef.current, event.at)) return
    const begins = event.type === 'press' || event.type === 'external-start'
    if (!begins || stateRef.current.status !== 'idle' || !navigator.locks) {
      dispatch(event)
      return
    }
    // Preserve the captured monotonic timestamps even on a same-frame tap.
    const queue = [event] as TimerEvent[]
    buffered.current = queue
    setTimingActive(true)
    void navigator.locks.request(ACTIVITY_LOCK, { mode: 'shared', ifAvailable: true }, lock => {
      if (buffered.current !== queue) return
      if (!lock) {
        releaseActivity()
        if (queue.some(pending => pending.type === 'external-start')) onExternalRefusedRef.current?.()
        return
      }
      buffered.current = null
      const held = new Promise<void>(resolve => { unlock.current = resolve })
      for (const pending of queue) dispatch(pending)
      return held
    }).catch(() => { if (buffered.current === queue) releaseActivity() })
  }, [dispatch, releaseActivity])

  const press = useCallback(
    (input: TimerInput, at = now()) => {
      applyEvent({
        type: 'press',
        at,
        input,
        inspectionEnabled: options.inspectionEnabled,
        holdDurationMs: options.holdDurationMs,
      })
    },
    [applyEvent, now, options.holdDurationMs, options.inspectionEnabled],
  )

  const release = useCallback(
    (input: TimerInput) => {
      const at = now()
      applyEvent({ type: 'release', at, input, phaseCount: options.phaseCount })
    },
    [applyEvent, now, options.phaseCount],
  )

  const startNow = useCallback(
    (at = now()) => {
      applyEvent({
        type: 'press',
        at,
        input: 'keyboard',
        inspectionEnabled: options.inspectionEnabled,
        holdDurationMs: 0,
      })
      applyEvent({ type: 'release', at, input: 'keyboard', phaseCount: options.phaseCount })
    },
    [applyEvent, now, options.inspectionEnabled, options.phaseCount],
  )

  const cancel = useCallback(() => {
    const previous = stateRef.current
    applyEvent({ type: 'cancel' })
    return previous.status !== 'idle' && previous.inspectionStartedAt !== null &&
      stateRef.current.status === 'idle'
  }, [applyEvent])

  const external = useCallback((event: ExternalTimerEvent) => {
    if (event.type === 'start') applyEvent({ type: 'external-start', at: event.at })
    else if (event.type === 'stop') applyEvent({ type: 'external-stop', at: event.at, rawMs: event.rawMs })
    else if (event.type === 'reset') applyEvent({ type: 'external-abort' })
  }, [applyEvent])

  useEffect(() => {
    const current = stateRef.current
    // If inspection was disabled while an inspection was running, return to a
    // safe idle state instead of silently switching timing modes.
    if (
      !options.inspectionEnabled &&
      (current.status === 'inspection' ||
        ((current.status === 'holding' || current.status === 'ready') &&
          current.inspectionStartedAt !== null))
    ) {
      applyEvent({ type: 'cancel' })
    }
  }, [options.inspectionEnabled, applyEvent])

  useEffect(() => {
    // Running ticks are presentation-only: the readout owns its animation.
    // Keep arming/inspection ticks here for transitions and warning feedback.
    if (state.status === 'idle' || state.status === 'running') return

    let frame = 0
    const animate = () => {
      const at = now()
      setClock(at)
      applyEvent({ type: 'tick', at })
      frame = requestAnimationFrame(animate)
    }

    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [applyEvent, now, state.status])

  // Losing focus cannot leave a key physically "held" forever. A running solve
  // deliberately keeps running: time is monotonic and the user can stop it
  // when returning to the page.
  useEffect(() => {
    const handleBlur = () => {
      const current = stateRef.current
      // An outside timer keeps running whether or not this page has focus.
      if (buffered.current?.some(event => event.type === 'external-start')) return
      if (buffered.current || current.status === 'holding' || current.status === 'ready') {
        applyEvent({ type: 'cancel' })
      }
    }

    window.addEventListener('blur', handleBlur)
    return () => window.removeEventListener('blur', handleBlur)
  }, [applyEvent])

  let holdProgress = 0
  if (state.status === 'holding') {
    holdProgress = Math.min(
      1,
      Math.max(
        0,
        (clock - state.holdStartedAt) /
          Math.max(1, state.holdDurationMs),
      ),
    )
  } else if (state.status === 'ready') {
    holdProgress = 1
  }

  let inspectionStartedAt: number | null = null
  if (state.status === 'inspection') {
    inspectionStartedAt = state.inspectionStartedAt
  } else if (
    (state.status === 'holding' || state.status === 'ready') &&
    state.inspectionStartedAt !== null
  ) {
    inspectionStartedAt = state.inspectionStartedAt
  }

  const inspectionElapsedMs =
    inspectionStartedAt === null
      ? null
      : Math.max(0, clock - inspectionStartedAt)

  return {
    state,
    holdProgress,
    inspectionElapsedMs,
    startNow,
    press,
    release,
    cancel,
    external,
  }
}
