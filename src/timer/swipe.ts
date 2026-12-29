import { RESTART_GUARD_MS, type TimerState } from './machine'

/** What a swipe on the phone timer does: left, up and down. */
export type SwipeAction = 'delete' | 'plus2' | 'scramble'

export interface TouchPoint {
  readonly x: number
  readonly y: number
  readonly at: number
}

/** A touch that travels this far (about 5 mm) is a swipe. A resting finger drifts less. */
export const SWIPE_START_PX = 32
/** Letting go this far out runs the action. Sliding back inside it does nothing. */
export const SWIPE_COMMIT_PX = 64
/** A finger still this close to where it landed has not begun to move. */
export const STEADY_PX = 10
/** A finger that rests this long is a press. Until then the timer shows nothing. */
export const PRESS_STEADY_MS = 150
/** A touch that is no swipe by now stays a press, however slowly it is moving. */
export const SWIPE_WINDOW_MS = 300
/** Hands sliding off the screen after a stop must not change the new solve. */
export const SWIPE_GUARD_MS = 500
/** How much longer than wide (or wider than long) a swipe must be. */
const STRAIGHTNESS = 1.4

/** Whether a touch that lands now may become a swipe. Never during a solve or inspection. */
export function swipeAllowed(state: TimerState, at: number): boolean {
  if (state.status !== 'idle') return false
  if (state.restartAt === undefined) return true
  const stoppedAt = state.restartAt - RESTART_GUARD_MS
  return at - stoppedAt >= SWIPE_GUARD_MS
}

export function isSwipe(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= SWIPE_START_PX
}

/** Whether a touch that is not a swipe yet has rested long enough to be a press. */
export function isPress(start: TouchPoint, now: TouchPoint): boolean {
  const rested = now.at - start.at
  if (rested >= SWIPE_WINDOW_MS) return true
  return rested >= PRESS_STEADY_MS && Math.hypot(now.x - start.x, now.y - start.y) < STEADY_PX
}

/**
 * Whether a touch the timer already took as a press can still become a swipe.
 * Never once the hold is long enough: letting go of an armed timer always starts it.
 */
export function pressCanSwipe(state: TimerState, startedAt: number, at: number): boolean {
  if (state.status === 'holding') return at - state.holdStartedAt < state.holdDurationMs
  // Idle here means the press is still waiting for the lock between tabs.
  return (state.status === 'inspection' || state.status === 'idle') && at - startedAt < SWIPE_WINDOW_MS
}

/** The action in this direction, or null to the right and on a diagonal. */
export function swipeAction(dx: number, dy: number): SwipeAction | null {
  const across = Math.abs(dx)
  const along = Math.abs(dy)
  if (across >= along * STRAIGHTNESS) return dx < 0 ? 'delete' : null
  if (along >= across * STRAIGHTNESS) return dy < 0 ? 'plus2' : 'scramble'
  return null
}

/** Whether letting go here runs the action. */
export function swipeCommits(dx: number, dy: number): boolean {
  return Math.max(Math.abs(dx), Math.abs(dy)) >= SWIPE_COMMIT_PX
}
