import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimerStage } from './TimerStage'
import { useTimer } from '../hooks/useTimer'
import type { TimerState } from '../timer/machine'

describe('timer display and input isolation', () => {
  let time = 0
  let sequence = 0
  let frames: Map<number, FrameRequestCallback>
  const frame = (at: number) => {
    time = at
    const callbacks = [...frames.values()]
    frames.clear()
    act(() => callbacks.forEach((callback) => callback(at)))
  }
  const props = {
    eventLabel: '3×3', inspectionElapsedMs: null, holdProgress: 0,
    latestSolve: null, disabled: false, inspectionEnabled: false,
    inspectionCountDirection: 'down' as const,
    onPress: vi.fn(), onRelease: vi.fn(), onCancel: vi.fn(),
  }

  beforeEach(() => {
    time = 0
    sequence = 0
    frames = new Map()
    vi.spyOn(performance, 'now').mockImplementation(() => time)
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.set(++sequence, callback)
      return sequence
    })
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => { frames.delete(id) })
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it.each(['keyboard', 'mouse', 'both'] as const)('filters mouse input but keeps touch in %s mode', (timerInputMode) => {
    const onPress = vi.fn()
    const onRelease = vi.fn()
    render(<TimerStage {...props} state={{ status: 'idle' }} timerInputMode={timerInputMode}
      onPress={onPress} onRelease={onRelease} />)
    const surface = screen.getByTestId('timer-surface')
    for (const pointerType of ['mouse', 'touch']) {
      fireEvent.pointerDown(surface, { pointerType, pointerId: 1, button: 0 })
      fireEvent.pointerUp(surface, { pointerType, pointerId: 1, button: 0 })
      const allowed = pointerType === 'touch' || timerInputMode !== 'keyboard'
      expect(onPress).toHaveBeenCalledTimes(allowed ? 1 : 0)
      expect(onRelease).toHaveBeenCalledTimes(allowed ? 1 : 0)
      onPress.mockClear()
      onRelease.mockClear()
    }
  })

  it('separates font and hold visibility from layout and inspection', () => {
    const { rerender } = render(<TimerStage {...props} state={{ status: 'idle' }} showHoldProgressBar={false} />)
    expect(screen.getByTestId('timer-display')).toHaveAttribute('data-font', 'cubelab')
    expect(document.querySelector('.arm-track')).toBeNull()
    rerender(<TimerStage {...props} state={{ status: 'inspection', inspectionStartedAt: 0 }}
      inspectionEnabled inspectionElapsedMs={2000} timerFont="segmented" showHoldProgressBar={false} />)
    expect(document.querySelector('.segment-clock')).toBeInTheDocument()
    expect(document.querySelector('.inspection-meter')).toBeInTheDocument()
  })

  it.each(['up', 'down'] as const)('uses elapsed cue thresholds independently while counting %s', direction => {
    const inspection = { status: 'inspection', inspectionStartedAt: 0 } as const
    const base = { ...props, inspectionEnabled: true, inspectionCountDirection: direction, state: inspection }
    const { rerender } = render(<TimerStage {...base} inspectionElapsedMs={8000} />)
    const cue = () => document.querySelector('.inspection-cue')
    expect(cue()).toBeNull()
    rerender(<TimerStage {...base} inspectionElapsedMs={7999} csTimerInspectionCues />)
    expect(cue()).toBeNull()
    rerender(<TimerStage {...base} inspectionElapsedMs={8000} csTimerInspectionCues />)
    expect(cue()).toHaveTextContent('8s!')
    expect(screen.getByTestId('timer-display')).toHaveTextContent(direction === 'up' ? '8' : '7')
    rerender(<TimerStage {...base} inspectionElapsedMs={12000} csTimerInspectionCues csTimerInspectionColors />)
    expect(cue()).toHaveTextContent('Go!')
    expect(screen.getByTestId('timer-display')).toHaveTextContent(direction === 'up' ? '12' : '3')
    rerender(<TimerStage {...base} inspectionElapsedMs={12000} csTimerInspectionColors />)
    expect(cue()).toBeNull()
    rerender(<TimerStage {...props} state={{ status: 'idle' }} csTimerInspectionCues />)
    expect(cue()).toBeNull()
  })

  it('animates the readout without re-rendering the timer owner and records the input timestamp once', () => {
    const onSolve = vi.fn()
    let ownerRenders = 0
    function Owner() {
      ownerRenders++
      const timer = useTimer({ inspectionEnabled: false, holdDurationMs: 300, onSolve })
      return <TimerStage {...props} state={timer.state} holdProgress={timer.holdProgress}
        onPress={timer.press} onRelease={timer.release} />
    }
    render(<Owner />)
    const surface = screen.getByTestId('timer-surface')
    fireEvent.pointerDown(surface, { pointerId: 1 })
    frame(300)
    time = 350
    fireEvent.pointerUp(surface, { pointerId: 1 })
    expect(surface).toHaveAttribute('data-phase', 'running')
    const rendersAtStart = ownerRenders
    frame(456)
    frame(1350)
    expect(screen.getByTestId('timer-display')).toHaveTextContent('1.00')
    expect(ownerRenders).toBe(rendersAtStart)
    time = 1584.75
    // Focus represents slow browser work after input. It must not inflate raw time.
    vi.spyOn(surface, 'focus').mockImplementation(() => { time += 40 })
    fireEvent.pointerDown(surface, { pointerId: 2 })
    fireEvent.pointerUp(surface, { pointerId: 2 })
    expect(onSolve).toHaveBeenCalledExactlyOnceWith({ rawMs: 1234.75, penalty: 'none' })
    expect(surface).toHaveAttribute('data-phase', 'idle')
    expect(frames.size).toBe(0)
  })

  it('keeps the inspection readout visible through holding and armed states', () => {
    const holding: TimerState = {
      status: 'holding',
      holdStartedAt: 9_100,
      inspectionStartedAt: 0,
      input: 'keyboard',
      holdDurationMs: 300,
    }
    const ready: TimerState = {
      status: 'ready',
      inspectionStartedAt: 0,
      input: 'keyboard',
    }
    const { rerender } = render(
      <TimerStage
        {...props}
        state={holding}
        inspectionEnabled
        inspectionElapsedMs={9_000}
      />,
    )
    expect(screen.getByTestId('timer-display')).toHaveTextContent('6')
    expect(screen.getByTestId('timer-surface')).toHaveAttribute(
      'data-phase',
      'holding',
    )

    rerender(
      <TimerStage
        {...props}
        state={ready}
        inspectionEnabled
        inspectionElapsedMs={12_000}
      />,
    )
    expect(screen.getByTestId('timer-display')).toHaveTextContent('3')
    expect(screen.getByTestId('timer-surface')).toHaveAttribute(
      'data-phase',
      'ready',
    )
    expect(screen.getByTestId('timer-surface')).toHaveAccessibleName(
      /Inspection, 3\. Timer armed/,
    )

    rerender(
      <TimerStage
        {...props}
        state={{
          status: 'running',
          startedAt: 12_700,
          inspectionStartedAt: 0,
          input: 'keyboard',
        }}
        inspectionEnabled
        inspectionElapsedMs={12_700}
      />,
    )
    expect(screen.getByTestId('timer-display')).toHaveTextContent('0.00')
  })

  it('does not render instructional captions beneath the timer', () => {
    const { rerender } = render(<TimerStage {...props} state={{ status: 'idle' }} />)
    const readout = () => document.querySelector('.readout-zone')
    expect(readout()).not.toHaveTextContent('Ready')
    expect(readout()).not.toHaveTextContent('Inspection enabled')

    rerender(
      <TimerStage
        {...props}
        state={{
          status: 'holding',
          holdStartedAt: 1_000,
          inspectionStartedAt: null,
          input: 'keyboard',
          holdDurationMs: 300,
        }}
      />,
    )
    expect(readout()).not.toHaveTextContent('Keep holding')

    rerender(
      <TimerStage
        {...props}
        state={{ status: 'ready', inspectionStartedAt: null, input: 'keyboard' }}
      />,
    )
    expect(readout()).not.toHaveTextContent('Release to start')
  })

  it('does not render phase or workspace status labels', () => {
    const states: TimerState[] = [
      { status: 'idle' },
      {
        status: 'inspection',
        inspectionStartedAt: 0,
      },
      {
        status: 'holding',
        holdStartedAt: 1_000,
        inspectionStartedAt: null,
        input: 'keyboard',
        holdDurationMs: 300,
      },
      { status: 'ready', inspectionStartedAt: null, input: 'keyboard' },
      {
        status: 'running',
        startedAt: 2_000,
        inspectionStartedAt: null,
        input: 'keyboard',
      },
    ]
    const { rerender } = render(
      <TimerStage {...props} state={states[0]!} />,
    )
    expect(screen.queryByText('3×3')).toBeNull()
    expect(screen.queryByText('Inspection on')).toBeNull()
    expect(screen.queryByText('Timing')).toBeNull()
    expect(screen.queryByText('15s + 2s · WCA')).toBeNull()
    for (const state of states) {
      rerender(<TimerStage {...props} state={state} />)
      expect(document.querySelector('.stage-top')).toBeNull()
      expect(document.querySelector('.stage-mode')).toBeNull()
      expect(document.querySelector('.phase-pill')).toBeNull()
      expect(document.querySelector('.phase-dot')).toBeNull()
      expect(document.querySelector('#timer-phase')).toBeNull()
      for (const label of ['Ready', 'Inspecting', 'Arming', 'Armed', 'Solving']) {
        expect(screen.queryByText(label)).toBeNull()
      }
    }
  })

  it('can hide both bars while retaining the inspection countdown', () => {
    const idle = { status: 'idle' } as const
    const inspection = { status: 'inspection', inspectionStartedAt: 0 } as const
    const { rerender } = render(<TimerStage {...props} state={idle} />)
    expect(document.querySelector('.arm-track')).toBeInTheDocument()
    rerender(<TimerStage {...props} state={idle} showHoldProgressBar={false} showInspectionProgressBar={false} />)
    expect(document.querySelector('.arm-track')).toBeNull()
    rerender(<TimerStage {...props} state={inspection} inspectionElapsedMs={2000} />)
    expect(document.querySelector('.inspection-track')).toBeInTheDocument()
    rerender(<TimerStage {...props} state={inspection} inspectionElapsedMs={2000} showHoldProgressBar={false} showInspectionProgressBar={false} />)
    expect(document.querySelector('.inspection-track')).toBeNull()
    expect(screen.getByTestId('timer-display')).toHaveTextContent('13')
  })

  it.each([[false, '1:02.34'], [true, '1:02.349']] as const)('formats stopped results with useMilliseconds=%s', (useMilliseconds, value) => {
    render(<TimerStage {...props} state={{ status: 'idle' }} useMilliseconds={useMilliseconds}
      timerUpdateMode="seconds" latestResult={{ rawMs: 62349.9, penalty: 'none' }} />)
    expect(screen.getByTestId('timer-display').textContent).toBe(value)
  })

  it('shows whole minutes and seconds without a decimal span while running', () => {
    render(<TimerStage {...props} timerUpdateMode="seconds" showTimerDecimalSmall
      state={{ status: 'running', startedAt: 0, inspectionStartedAt: null, input: 'keyboard' }} />)
    frame(65_999)
    expect(screen.getByTestId('timer-display').textContent).toBe('1:05')
    expect(document.querySelector('.timer-decimal')).toBeNull()
  })

  it.each([
    ['live', '1.23', '0.00'], ['tenths', '1.2', '0.0'], ['seconds', '1', '0'],
  ] as const)('retains %s display precision and resets a new run', (timerUpdateMode, expected, initial) => {
    const running = (startedAt: number): TimerState => ({ status: 'running', startedAt,
      inspectionStartedAt: null, input: 'keyboard' })
    const { rerender } = render(<TimerStage {...props} state={running(100)} timerUpdateMode={timerUpdateMode} />)
    frame(1334)
    expect(screen.getByTestId('timer-display')).toHaveProperty('textContent', expected)
    rerender(<TimerStage {...props} state={{ status: 'idle' }} timerUpdateMode={timerUpdateMode} />)
    expect(frames.size).toBe(0)
    rerender(<TimerStage {...props} state={running(2000)} timerUpdateMode={timerUpdateMode} />)
    expect(screen.getByTestId('timer-display').textContent).toBe(initial)
    frame(3234)
    expect(screen.getByTestId('timer-display')).toHaveProperty('textContent', expected)
  })

  it('shows only Solve while running when timer updates are off', () => {
    const running: TimerState = { status: 'running', startedAt: 100, inspectionStartedAt: null, input: 'keyboard' }
    const { rerender } = render(<TimerStage {...props} state={running} timerUpdateMode="none" timerFont="segmented"
      hideEvenTimerSeconds showTimerDecimalSmall />)
    expect(frames.size).toBe(0)
    expect(screen.getByTestId('timer-display').textContent).toBe('Solve')
    expect(screen.getByTestId('timer-surface').getAttribute('aria-label')).toBe('Timer running. Press Space or tap to stop.')
    // An inspection penalty waits for the result too.
    rerender(<TimerStage {...props} state={{ ...running, startedAt: 16_100, inspectionStartedAt: 100 }} timerUpdateMode="none" />)
    expect(screen.getByTestId('timer-display').textContent).toBe('Solve')
    rerender(<TimerStage {...props} state={{ status: 'idle' }} timerUpdateMode="none"
      latestResult={{ rawMs: 12_340, penalty: 'none' }} />)
    expect(screen.getByTestId('timer-display').textContent).toBe('12.34')
  })

  it('opens the card from Share without starting the timer, also while the next scramble loads', () => {
    const onPress = vi.fn()
    const onShare = vi.fn()
    const best = { bests: [{ kind: 'single', by: '0.75' }], onShare }
    const latestSolve = { id: 'a', rawMs: 11_250, event: '333' as const, createdAt: 1, penalty: 'none' as const, comment: '', scramble: 'R' }
    const stage = (more: object) => <TimerStage {...props} state={{ status: 'idle' }} latestSolve={latestSolve}
      timerInputMode="both" personalBest={best} onPress={onPress} {...more} />
    const { rerender } = render(stage({}))
    expect(screen.getByTestId('timer-display')).toHaveProperty('textContent', '11.25')
    const surface = screen.getByTestId('timer-surface')
    vi.spyOn(screen.getByTestId('share-best'), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 10, 60, 24))
    const press = (clientX: number, pointerType: string) => {
      const at = { clientX, clientY: 20, pointerType, pointerId: 1, button: 0 }
      fireEvent.pointerDown(surface, at)
      fireEvent.pointerUp(surface, at)
      fireEvent.click(surface, at)
    }
    for (const type of ['mouse', 'touch']) press(120, type)
    rerender(stage({ disabled: true }))
    press(120, 'mouse')
    expect(onShare).toHaveBeenCalledTimes(3)
    expect(onPress).not.toHaveBeenCalled()
    // Beside it the timer takes the press, but not without a scramble.
    press(80, 'touch')
    expect(onPress).not.toHaveBeenCalled()
    rerender(stage({}))
    press(80, 'touch')
    expect(onPress).toHaveBeenCalledTimes(1)
    // During a solve every press stops it.
    rerender(stage({ state: { status: 'running', startedAt: 0, inspectionStartedAt: null } }))
    press(120, 'touch')
    expect(onPress).toHaveBeenCalledTimes(2)
    expect(onShare).toHaveBeenCalledTimes(3)
    fireEvent.click(screen.getByRole('button', { name: 'Share PB card' }))
    expect(onShare).toHaveBeenCalledTimes(4)
    rerender(stage({ personalBest: undefined }))
    expect(screen.queryByRole('button', { name: 'Share PB card' })).toBeNull()
  })

  it('draws the averages below the time without changing its text or label', () => {
    const { rerender } = render(<TimerStage {...props} state={{ status: 'idle' }}
      averages={[{ label: 'ao5', value: '12.34' }, { label: 'ao12', value: '—' }]} />)
    expect(document.querySelector('.stage-averages')).toHaveProperty('textContent', 'ao512.34ao12—')
    expect(document.querySelector('.stage-averages')!.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByTestId('timer-display').textContent).toBe('0.00')
    expect(screen.getByTestId('timer-surface').getAttribute('aria-label')).not.toContain('12.34')
    rerender(<TimerStage {...props} state={{ status: 'idle' }} averages={[]} />)
    expect(document.querySelector('.stage-averages')).toBeNull()
  })
})
