import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { TimerInput, TimerState } from '../timer/machine'
import {
  isPress,
  isSwipe,
  PRESS_STEADY_MS,
  pressCanSwipe,
  SWIPE_WINDOW_MS,
  swipeAction,
  swipeAllowed,
  swipeCommits,
  type SwipeAction,
  type TouchPoint,
} from '../timer/swipe'

export interface TimerSwipes {
  /** What a swipe would do now, or null while it can do nothing. */
  label: (action: SwipeAction) => string | null
  run: (action: SwipeAction) => void
  /** Takes back a press that became a swipe. Unlike a cancel, it keeps the scramble. */
  takeBackPress: () => void
}

export interface ShownSwipe {
  action: SwipeAction
  label: string
  /** Letting go now runs the action. */
  commits: boolean
}

interface Options {
  swipes?: TimerSwipes
  state: TimerState
  /** The timer may not start, but the last solve can still be changed. */
  disabled: boolean
  onPress: (input: TimerInput, at?: number) => void
  onRelease: (input: TimerInput) => void
}

interface Touch {
  start: TouchPoint
  last: TouchPoint
  canPress: boolean
  /**
   * `undecided`: the timer has not been told about this touch.
   * `press`: the timer has it, but it may still become a swipe.
   * `held`: a press for good. `swipe`: never a press. `ignored`: does nothing.
   */
  phase: 'undecided' | 'press' | 'held' | 'swipe' | 'ignored'
}

/**
 * Tells swipes from presses on the phone timer. A touch that lands on an idle
 * timer is kept back for a moment, so a swipe never reaches the timer at all. A
 * press is then passed on with the time the finger landed, so no hold or
 * inspection is shortened. Stops are never kept back.
 */
export function useTimerSwipe(options: Options) {
  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  })
  const touch = useRef<Touch | null>(null)
  const timeout = useRef<number | undefined>(undefined)
  const [shown, setShown] = useState<ShownSwipe | null>(null)
  useEffect(() => () => window.clearTimeout(timeout.current), [])

  const press = (current: Touch) => {
    window.clearTimeout(timeout.current)
    const { swipes, state, onPress } = latest.current
    // A window opened, or something else started the timer, in the meantime.
    if (!swipes || !current.canPress || state.status !== 'idle') {
      current.phase = 'ignored'
      return
    }
    current.phase = 'press'
    onPress('pointer', current.start.at)
  }

  const pressWhenSteady = (delay: number) => {
    timeout.current = window.setTimeout(() => {
      const current = touch.current
      if (current?.phase !== 'undecided') return
      const at = performance.now()
      if (isPress(current.start, { ...current.last, at })) press(current)
      else pressWhenSteady(Math.max(1, SWIPE_WINDOW_MS - (at - current.start.at)))
    }, delay)
  }

  const follow = (current: Touch, event: PointerEvent) => {
    const at = performance.now()
    current.last = { x: event.clientX, y: event.clientY, at }
    const dx = event.clientX - current.start.x
    const dy = event.clientY - current.start.y
    if (current.phase !== 'swipe') {
      if (!isSwipe(dx, dy)) return
      // The page was busy past the moment this became a press.
      if (current.phase === 'undecided' && current.canPress && at - current.start.at >= SWIPE_WINDOW_MS) {
        press(current)
      }
      if (current.phase === 'press') {
        if (!pressCanSwipe(latest.current.state, current.start.at, at)) return
        latest.current.swipes?.takeBackPress()
      } else if (current.phase !== 'undecided') return
      window.clearTimeout(timeout.current)
      current.phase = 'swipe'
    }
    const action = swipeAction(dx, dy)
    const label = action && latest.current.swipes?.label(action)
    const commits = swipeCommits(dx, dy)
    setShown(previous => {
      if (!action || !label) return null
      return previous?.action === action && previous.label === label && previous.commits === commits
        ? previous : { action, label, commits }
    })
  }

  const finish = () => {
    window.clearTimeout(timeout.current)
    touch.current = null
    setShown(null)
  }

  return {
    shown,

    /**
     * False when this touch is not followed, so it goes straight to the timer.
     * With `mayPress` off it can only become a swipe.
     */
    begin(event: PointerEvent, mayPress = true): boolean {
      const at = performance.now()
      const { swipes, state, disabled } = latest.current
      if (!swipes || event.pointerType !== 'touch' || !event.isPrimary || !swipeAllowed(state, at)) return false
      const start = { x: event.clientX, y: event.clientY, at }
      const canPress = mayPress && !disabled
      touch.current = { start, last: start, canPress, phase: 'undecided' }
      if (canPress) pressWhenSteady(PRESS_STEADY_MS)
      return true
    },

    /**
     * Two fingers are two hands on the timer, so this is not a swipe. True when
     * the first finger was never on the timer, so the second one may press it.
     */
    secondTouch(): boolean {
      const current = touch.current
      if (!current) return false
      if (current.phase === 'undecided' && !current.canPress) {
        finish()
        return true
      }
      if (current.phase === 'undecided') press(current)
      if (current.phase === 'press') current.phase = 'held'
      else if (current.phase === 'swipe') {
        current.phase = 'ignored'
        setShown(null)
      }
      return false
    },

    move(event: PointerEvent): void {
      if (touch.current) follow(touch.current, event)
    },

    /** False when the touch was not followed, so the timer needs its release. */
    end(event: PointerEvent): boolean {
      const current = touch.current
      if (!current) return false
      follow(current, event)
      if (current.phase === 'undecided') press(current)
      if (current.phase === 'press' || current.phase === 'held') latest.current.onRelease('pointer')
      finish()
      if (current.phase === 'swipe') {
        const dx = current.last.x - current.start.x
        const dy = current.last.y - current.start.y
        const action = swipeAction(dx, dy)
        const { swipes } = latest.current
        if (action && swipeCommits(dx, dy) && swipes?.label(action)) swipes.run(action)
      }
      return true
    },

    /** False when the timer has this press and must cancel it. */
    cancel(): boolean {
      const current = touch.current
      if (!current) return false
      finish()
      return current.phase !== 'press' && current.phase !== 'held'
    },
  }
}
