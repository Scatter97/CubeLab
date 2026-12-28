import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTimer } from './useTimer'

describe('useTimer inspection and arming', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  function setup() {
    let clock = 0
    let tick: FrameRequestCallback | undefined
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
      tick = callback
      return 1
    })
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {})
    const onSolve = vi.fn()
    const hook = renderHook(() =>
      useTimer({
        inspectionEnabled: true,
        holdDurationMs: 300,
        onSolve,
        now: () => clock,
      }),
    )
    return {
      ...hook,
      onSolve,
      setClock: (next: number) => { clock = next },
      frame: (next: number) => { clock = next; act(() => tick?.(next)) },
    }
  }

  it('reports an explicitly cancelled inspection only once, even while armed', () => {
    const timer = setup()
    act(() => {
      timer.result.current.press('keyboard')
      timer.result.current.press('keyboard')
    })
    timer.frame(400)
    expect(timer.result.current.state.status).toBe('ready')
    act(() => {
      expect(timer.result.current.cancel()).toBe(true)
      expect(timer.result.current.cancel()).toBe(false)
    })
    expect(timer.onSolve).not.toHaveBeenCalled()
  })

  it('keeps inspection elapsed time advancing while armed and records at release', () => {
    const timer = setup()
    act(() => timer.result.current.press('keyboard'))
    expect(timer.result.current.state.status).toBe('inspection')

    timer.setClock(1_000)
    act(() => timer.result.current.press('keyboard'))
    expect(timer.result.current.state.status).toBe('holding')
    expect(timer.result.current.inspectionElapsedMs).toBe(1_000)

    timer.frame(1_300)
    expect(timer.result.current.state.status).toBe('ready')
    expect(timer.result.current.inspectionElapsedMs).toBe(1_300)

    timer.frame(9_000)
    expect(timer.result.current.inspectionElapsedMs).toBe(9_000)
    expect(timer.result.current.state.status).toBe('ready')
    expect(timer.onSolve).not.toHaveBeenCalled()

    timer.setClock(16_000)
    act(() => timer.result.current.release('keyboard'))
    expect(timer.result.current.state).toMatchObject({
      status: 'running',
      startedAt: 16_000,
      inspectionStartedAt: 0,
    })
    expect(timer.onSolve).not.toHaveBeenCalled()

    timer.setClock(26_000)
    act(() => timer.result.current.press('keyboard', 26_000))
    expect(timer.onSolve).toHaveBeenCalledExactlyOnceWith({
      rawMs: 10_000,
      penalty: '+2',
    })
  })

  it('starts an eligible hold on release when no readiness animation frame arrives', () => {
    let clock = 0
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1)
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {})
    const onSolve = vi.fn()
    const { result } = renderHook(() =>
      useTimer({
        inspectionEnabled: false,
        holdDurationMs: 300,
        onSolve,
        now: () => clock,
      }),
    )

    act(() => result.current.press('pointer'))
    expect(result.current.state.status).toBe('holding')
    clock = 300
    act(() => result.current.release('pointer'))
    expect(result.current.state).toMatchObject({
      status: 'running',
      startedAt: 300,
      input: 'pointer',
    })

    clock = 1_300
    act(() => result.current.press('pointer', 1_300))
    expect(onSolve).toHaveBeenCalledExactlyOnceWith({
      rawMs: 1_000,
      penalty: 'none',
    })
  })

  it('returns to the running inspection when released before arming', () => {
    const timer = setup()
    act(() => timer.result.current.press('keyboard'))
    timer.setClock(2_000)
    act(() => timer.result.current.press('keyboard'))
    timer.setClock(2_100)
    act(() => timer.result.current.release('keyboard'))

    expect(timer.result.current.state).toEqual({
      status: 'inspection',
      inspectionStartedAt: 0,
    })
    expect(timer.result.current.inspectionElapsedMs).toBe(2_100)
    expect(timer.onSolve).not.toHaveBeenCalled()
  })
})

describe('useTimer input-boundary timestamps', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it.each([['keyboard', 0, 'none'], ['pointer', 16000, '+2'], ['keyboard', 17500, 'dnf']] as const)(
    'records %s once with %s ms inspection without using display frames', (input, inspectionMs, penalty) => {
      let clock = 0
      let tick: FrameRequestCallback | undefined
      vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => { tick = callback; return 1 })
      vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {})
      const onSolve = vi.fn()
      const { result } = renderHook(() => useTimer({ inspectionEnabled: inspectionMs > 0,
        holdDurationMs: 300, onSolve, now: () => clock }))
      act(() => result.current.press(input))
      if (inspectionMs) {
        clock = inspectionMs - 300
        act(() => result.current.press(input))
      }
      clock += 300
      act(() => tick?.(clock))
      act(() => result.current.release(input))
      const startedAt = clock
      // The caller captured input before expensive audio/focus work.
      const capturedStop = startedAt + 1234.75
      clock = capturedStop + 100
      act(() => {
        result.current.press(input, capturedStop)
        result.current.release(input)
      })
      act(() => {
        result.current.press('pointer', capturedStop + 249)
        clock = capturedStop + 600
        result.current.release('pointer')
      })
      expect(onSolve).toHaveBeenCalledExactlyOnceWith({ rawMs: 1234.75, penalty })
      expect(result.current.state.status).toBe('idle')
    },
  )
})

describe('useTimer destination capture', () => {
  afterEach(() => cleanup())
  it('gates and captures a Training destination once on release, with no inspection', () => {
    let clock = 0
    const onStart = vi.fn(() => true), onSolve = vi.fn()
    const { result } = renderHook(() => useTimer({ inspectionEnabled: false, holdDurationMs: 100, now: () => clock, onStart, onSolve }))
    act(() => result.current.press('keyboard'))
    clock = 100
    act(() => result.current.release('keyboard'))
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(result.current.state).toMatchObject({ status: 'running', inspectionStartedAt: null })
    clock = 2000
    act(() => { result.current.press('keyboard'); result.current.press('pointer') })
    expect(onSolve).toHaveBeenCalledExactlyOnceWith({ rawMs: 1900, penalty: 'none' })
  })
  it('returns to idle if the destination fails its start-time safety gate', () => {
    let clock = 0
    const { result } = renderHook(() => useTimer({ inspectionEnabled: false, holdDurationMs: 100, now: () => clock, onStart: () => false, onSolve: vi.fn() }))
    act(() => result.current.press('keyboard'))
    clock = 100
    act(() => result.current.release('keyboard'))
    expect(result.current.state.status).toBe('idle')
  })
})

describe('useTimer phases', () => {
  afterEach(cleanup)

  it('keeps the number of phases the solve started with', () => {
    let clock = 0
    const onSolve = vi.fn()
    const { result, rerender } = renderHook(({ phaseCount }: { phaseCount?: number }) => useTimer({
      inspectionEnabled: false, holdDurationMs: 0, onSolve, phaseCount, now: () => clock,
    }), { initialProps: { phaseCount: 2 as number | undefined } })
    const pressAt = (at: number) => act(() => { clock = at; result.current.press('keyboard') })
    pressAt(0)
    act(() => result.current.release('keyboard'))
    rerender({ phaseCount: undefined })
    pressAt(1_000)
    expect(onSolve).not.toHaveBeenCalled()
    pressAt(3_000)
    expect(onSolve).toHaveBeenCalledExactlyOnceWith({ rawMs: 3_000, penalty: 'none', phaseSplitsMs: [1_000] })
  })
})
