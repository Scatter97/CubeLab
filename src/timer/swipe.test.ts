import { describe, expect, it } from 'vitest'
import { transitionTimer, type TimerState } from './machine'
import {
  isPress, isSwipe, pressCanSwipe, PRESS_STEADY_MS, SWIPE_COMMIT_PX, SWIPE_GUARD_MS, SWIPE_START_PX,
  SWIPE_WINDOW_MS, swipeAction, swipeAllowed, swipeCommits,
} from './swipe'

const start = { x: 100, y: 100, at: 1_000 }
const holding = (holdDurationMs: number): TimerState =>
  ({ status: 'holding', holdStartedAt: 1_000, inspectionStartedAt: null, input: 'pointer', holdDurationMs })

describe('phone swipes', () => {
  it('maps left, up and down, and nothing to the right or on a diagonal', () => {
    expect(swipeAction(-80, 0)).toBe('delete')
    expect(swipeAction(-80, 50)).toBe('delete')
    expect(swipeAction(10, -80)).toBe('plus2')
    expect(swipeAction(-10, 80)).toBe('scramble')
    expect(swipeAction(80, 0)).toBeNull()
    for (const [dx, dy] of [[-80, 70], [-80, -70], [70, -80], [70, 80]] as const) {
      expect(swipeAction(dx, dy)).toBeNull()
    }
  })

  it('needs a real movement to begin and a longer one to act', () => {
    expect(isSwipe(SWIPE_START_PX - 1, 0)).toBe(false)
    expect(isSwipe(0, -SWIPE_START_PX)).toBe(true)
    expect(swipeCommits(-(SWIPE_COMMIT_PX - 1), 20)).toBe(false)
    expect(swipeCommits(-SWIPE_COMMIT_PX, 20)).toBe(true)
  })

  it('takes a resting finger as a press sooner than a moving one', () => {
    expect(isPress(start, { x: 103, y: 100, at: 1_000 + PRESS_STEADY_MS - 1 })).toBe(false)
    expect(isPress(start, { x: 103, y: 100, at: 1_000 + PRESS_STEADY_MS })).toBe(true)
    expect(isPress(start, { x: 120, y: 100, at: 1_000 + PRESS_STEADY_MS })).toBe(false)
    expect(isPress(start, { x: 120, y: 100, at: 1_000 + SWIPE_WINDOW_MS })).toBe(true)
  })

  it('only begins on an idle timer, and not just after a stop', () => {
    expect(swipeAllowed({ status: 'idle' }, 0)).toBe(true)
    expect(swipeAllowed(holding(300), 1_100)).toBe(false)
    expect(swipeAllowed({ status: 'inspection', inspectionStartedAt: 0 }, 1_000)).toBe(false)
    const running: TimerState = { status: 'running', startedAt: 0, inspectionStartedAt: null, input: 'pointer' }
    expect(swipeAllowed(running, 5_000)).toBe(false)
    const { state } = transitionTimer(running, { type: 'press', at: 5_000, input: 'pointer', inspectionEnabled: false })
    expect(swipeAllowed(state, 5_000 + SWIPE_GUARD_MS - 1)).toBe(false)
    expect(swipeAllowed(state, 5_000 + SWIPE_GUARD_MS)).toBe(true)
  })

  it('never takes back an armed or running timer', () => {
    expect(pressCanSwipe(holding(300), 1_000, 1_299)).toBe(true)
    // The hold is long enough here even if no frame has shown it yet.
    expect(pressCanSwipe(holding(300), 1_000, 1_300)).toBe(false)
    expect(pressCanSwipe({ status: 'ready', inspectionStartedAt: null, input: 'pointer' }, 1_000, 1_010)).toBe(false)
    expect(pressCanSwipe({ status: 'running', startedAt: 1_000, inspectionStartedAt: null, input: 'pointer' }, 1_000, 1_010)).toBe(false)
    const inspection: TimerState = { status: 'inspection', inspectionStartedAt: 1_000 }
    expect(pressCanSwipe(inspection, 1_000, 1_000 + SWIPE_WINDOW_MS - 1)).toBe(true)
    expect(pressCanSwipe(inspection, 1_000, 1_000 + SWIPE_WINDOW_MS)).toBe(false)
  })
})
