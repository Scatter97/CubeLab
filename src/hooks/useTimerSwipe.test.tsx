import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimerStage } from '../components/TimerStage'
import type { SwipeAction } from '../timer/swipe'
import { useTimer } from './useTimer'

describe('swipes on the phone timer', () => {
  const run = vi.fn()
  const onSolve = vi.fn()
  const cancelled = vi.fn()
  const openAverage = vi.fn()
  const label = vi.fn<(action: SwipeAction) => string | null>()

  function Phone({ inspection = false, hold = 300, disabled = false, swipes = true, average = false }) {
    const timer = useTimer({ inspectionEnabled: inspection, holdDurationMs: hold, onSolve })
    return <TimerStage state={timer.state} eventLabel="3×3" inspectionElapsedMs={timer.inspectionElapsedMs}
      holdProgress={timer.holdProgress} disabled={disabled} inspectionEnabled={inspection}
      averages={average ? [{ label: 'ao5', value: '12.00', onOpen: openAverage }] : []}
      inspectionCountDirection="down" onPress={timer.press} onRelease={timer.release}
      onCancel={() => { cancelled(); timer.cancel() }}
      swipes={swipes ? { label, run, takeBackPress: timer.cancel } : undefined} />
  }

  const surface = () => screen.getByTestId('timer-surface')
  const phase = () => surface().getAttribute('data-phase')
  const pill = () => screen.queryByTestId('timer-swipe')
  const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
  const touch = (type: 'Down' | 'Move' | 'Up' | 'Cancel', x = 0, y = 0, more = {}) =>
    fireEvent[`pointer${type}`](surface(), {
      pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 200 + x, clientY: 300 + y, ...more,
    })

  beforeEach(() => {
    vi.useFakeTimers()
    // Away from zero, where the timer has just been created.
    vi.advanceTimersByTime(1_000)
    label.mockImplementation((action) => action)
  })
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })

  it.each([['delete', -90, 10], ['plus2', 10, -90], ['scramble', 0, 90]] as const)(
    'runs %s once and never tells the timer', (action, x, y) => {
      render(<Phone inspection />)
      touch('Down')
      wait(40)
      touch('Move', x / 2.2, y / 2.2)
      expect(pill()).toHaveTextContent(action)
      expect(pill()).not.toHaveClass('is-ready')
      wait(40)
      touch('Move', x, y)
      expect(pill()).toHaveClass('is-ready')
      expect(phase()).toBe('idle')
      expect(run).not.toHaveBeenCalled()
      touch('Up', x, y)
      expect(run).toHaveBeenCalledExactlyOnceWith(action)
      expect(pill()).toBeNull()
      wait(1_000)
      expect(phase()).toBe('idle')
    })

  it('counts a flick whose movement only arrives as the finger lifts', () => {
    render(<Phone />)
    touch('Down')
    wait(20)
    touch('Up', -120, 0)
    expect(run).toHaveBeenCalledExactlyOnceWith('delete')
  })

  it.each([['sliding back', -20, 0], ['a swipe to the right', 90, 0], ['a diagonal', -80, 75]] as const)(
    'does nothing after %s', (_name, x, y) => {
      render(<Phone inspection />)
      touch('Down')
      touch('Move', x < 0 ? -90 : x, y)
      wait(400)
      touch('Move', x, y)
      touch('Up', x, y)
      expect(run).not.toHaveBeenCalled()
      expect(phase()).toBe('idle')
    })

  it('shows and does nothing when the action is not available', () => {
    label.mockReturnValue(null)
    render(<Phone inspection />)
    touch('Down')
    touch('Move', -90, 0)
    expect(pill()).toBeNull()
    touch('Up', -90, 0)
    expect(run).not.toHaveBeenCalled()
    expect(phase()).toBe('idle')
  })

  it('starts a solve exactly as before, however far the hand slides once armed', () => {
    render(<Phone />)
    touch('Down')
    expect(phase()).toBe('idle')
    wait(150)
    expect(phase()).toBe('holding')
    // Held for 300 ms since the finger landed, not since the press was passed on.
    wait(170)
    expect(phase()).toBe('ready')
    touch('Move', -200, 0)
    expect(pill()).toBeNull()
    expect(phase()).toBe('ready')
    touch('Up', -200, 0)
    expect(phase()).toBe('running')
    wait(5_000)
    touch('Down')
    expect(onSolve).toHaveBeenCalledExactlyOnceWith({ rawMs: 5_000, penalty: 'none' })
    // The hand that stopped the timer, and one that lands just after, change nothing.
    touch('Move', -200, 0)
    touch('Up', -200, 0)
    wait(100)
    touch('Down')
    touch('Move', -200, 0)
    touch('Up', -200, 0)
    expect(run).not.toHaveBeenCalled()
    wait(500)
    touch('Down')
    touch('Up', -200, 0)
    expect(run).toHaveBeenCalledExactlyOnceWith('delete')
  })

  it('moves focus to the timer for a press, after its release, and never for a swipe', async () => {
    render(<><Phone inspection /><input aria-label="Other" /></>)
    const other = screen.getByLabelText('Other')
    other.focus()
    touch('Down')
    touch('Up', -90, 0)
    expect(run).toHaveBeenCalledOnce()
    await Promise.resolve()
    expect(other).toHaveFocus()
    touch('Down')
    touch('Up')
    expect(phase()).toBe('inspection')
    expect(other).toHaveFocus()
    await Promise.resolve()
    expect(surface()).toHaveFocus()
  })

  it('starts inspection from the moment the finger landed', () => {
    render(<Phone inspection />)
    touch('Down')
    wait(80)
    touch('Up')
    expect(phase()).toBe('inspection')
    // 15 s are counted from the touch, so 14 s are left one second after it.
    wait(925)
    expect(screen.getByTestId('timer-display')).toHaveTextContent('14')
  })

  it.each([[false, 'holding'], [true, 'inspection']] as const)(
    'takes back a press that turns into a slow swipe (inspection %s)', (inspection, pressed) => {
      render(<Phone inspection={inspection} />)
      touch('Down')
      wait(180)
      expect(phase()).toBe(pressed)
      touch('Move', 0, -40)
      expect(phase()).toBe('idle')
      wait(400)
      touch('Move', 0, -90)
      touch('Up', 0, -90)
      expect(run).toHaveBeenCalledExactlyOnceWith('plus2')
      // A cancelled inspection would skip the scramble.
      expect(cancelled).not.toHaveBeenCalled()
    })

  it('keeps an unsteady hold and an instant start working', () => {
    const { rerender } = render(<Phone />)
    touch('Down')
    touch('Move', 15, 10)
    wait(290)
    expect(phase()).toBe('idle')
    wait(20)
    wait(20)
    expect(phase()).toBe('ready')
    touch('Up', 15, 10)
    expect(phase()).toBe('running')
    wait(2_000)
    touch('Down')
    touch('Up')
    wait(1_000)
    rerender(<Phone hold={0} />)
    touch('Down')
    wait(30)
    touch('Up')
    expect(phase()).toBe('running')
  })

  it('treats two fingers as hands on the timer', () => {
    render(<Phone />)
    touch('Down')
    touch('Down', 0, 0, { pointerId: 2, isPrimary: false })
    expect(phase()).toBe('holding')
    touch('Move', -90, 0)
    expect(phase()).toBe('holding')
    wait(320)
    touch('Up', -90, 0)
    expect(phase()).toBe('running')
    expect(run).not.toHaveBeenCalled()
  })

  it('drops a touch the phone takes over', () => {
    render(<Phone inspection />)
    touch('Down')
    wait(50)
    touch('Cancel')
    wait(1_000)
    expect(phase()).toBe('idle')
    touch('Down')
    touch('Move', -90, 0)
    touch('Cancel')
    expect(pill()).toBeNull()
    expect(run).not.toHaveBeenCalled()
    expect(cancelled).not.toHaveBeenCalled()
  })

  it('still changes the last solve while the next scramble loads, but starts nothing', () => {
    render(<Phone inspection disabled />)
    expect(surface()).toHaveAttribute('aria-disabled', 'true')
    touch('Down')
    wait(400)
    touch('Up')
    expect(phase()).toBe('idle')
    touch('Down')
    touch('Up', 0, -90)
    expect(run).toHaveBeenCalledExactlyOnceWith('plus2')
  })

  it('follows a swipe that begins on an average, and still opens the average on a tap', () => {
    render(<Phone inspection average />)
    const row = surface().querySelector('[data-average="ao5"]')!
    // The finger lands at 200, 300, inside this row.
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(160, 290, 80, 20))
    const click = () => fireEvent.click(surface(), { clientX: 200, clientY: 300 })
    touch('Down')
    touch('Move', -90, 0)
    expect(pill()).toHaveTextContent('delete')
    touch('Up', -90, 0)
    expect(run).toHaveBeenCalledExactlyOnceWith('delete')
    expect(openAverage).not.toHaveBeenCalled()

    // A tap and a long press open it. Neither starts inspection.
    for (const rest of [40, 700]) {
      openAverage.mockClear()
      touch('Down')
      wait(rest)
      touch('Up')
      click()
      expect(openAverage).toHaveBeenCalledOnce()
      expect(phase()).toBe('idle')
    }
    expect(run).toHaveBeenCalledOnce()
  })

  it('starts with a second finger while the first rests on an average', () => {
    render(<Phone average />)
    const row = surface().querySelector('[data-average="ao5"]')!
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(160, 290, 80, 20))
    touch('Down')
    touch('Down', 0, 120, { pointerId: 2, isPrimary: false })
    expect(phase()).toBe('holding')
    wait(320)
    touch('Move', -90, 0)
    touch('Up', -90, 0)
    expect(phase()).toBe('ready')
    touch('Up', 0, 120, { pointerId: 2, isPrimary: false })
    expect(phase()).toBe('running')
    expect(run).not.toHaveBeenCalled()
    expect(openAverage).not.toHaveBeenCalled()
  })

  it('leaves the mouse, and a timer without swipes, alone', () => {
    const { rerender } = render(<Phone swipes={false} />)
    touch('Down')
    expect(phase()).toBe('holding')
    touch('Move', -90, 0)
    touch('Up', -90, 0)
    rerender(<Phone swipes={false} disabled />)
    expect(surface()).toBeDisabled()
    rerender(<Phone />)
    touch('Down', 0, 0, { pointerType: 'mouse' })
    touch('Move', -90, 0, { pointerType: 'mouse' })
    touch('Up', -90, 0, { pointerType: 'mouse' })
    expect(run).not.toHaveBeenCalled()
  })
})
