import { describe, expect, it } from 'vitest'
import {
  HOLD_TO_ARM_MS,
  INSPECTION_DNF_MS,
  INSPECTION_LIMIT_MS,
  PHASE_GUARD_MS,
  RESTART_GUARD_MS,
  initialTimerState,
  penaltyForInspection,
  transitionTimer,
  type TimerEvent,
  type TimerState,
} from './machine'

function send(state: TimerState, event: TimerEvent): TimerState {
  return transitionTimer(state, event).state
}

function armAndStart(
  state: TimerState,
  pressAt: number,
  releaseAt: number,
): TimerState {
  let next = send(state, {
    type: 'press',
    at: pressAt,
    input: 'keyboard',
    inspectionEnabled: false,
  })
  next = send(next, { type: 'tick', at: pressAt + HOLD_TO_ARM_MS })
  next = send(next, { type: 'release', at: releaseAt, input: 'keyboard' })
  return next
}

describe('inspection penalties', () => {
  it('keeps the first 15 seconds penalty-free', () => {
    expect(penaltyForInspection(0)).toBe('none')
    expect(penaltyForInspection(INSPECTION_LIMIT_MS)).toBe('none')
  })

  it('adds +2 after 15 seconds through 17 seconds', () => {
    expect(penaltyForInspection(INSPECTION_LIMIT_MS + 1)).toBe('+2')
    expect(penaltyForInspection(INSPECTION_DNF_MS)).toBe('+2')
  })

  it('turns DNF after 17 seconds', () => {
    expect(penaltyForInspection(INSPECTION_DNF_MS + 1)).toBe('dnf')
  })
})

describe('timer state machine', () => {
  it('arms after the hold threshold and starts on release', () => {
    const holding = send(initialTimerState, {
      type: 'press',
      at: 1_000,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    expect(holding).toMatchObject({
      status: 'holding',
      holdStartedAt: 1_000,
      input: 'keyboard',
    })

    const stillHolding = send(holding, {
      type: 'tick',
      at: 1_000 + HOLD_TO_ARM_MS - 1,
    })
    expect(stillHolding.status).toBe('holding')

    const ready = send(holding, {
      type: 'tick',
      at: 1_000 + HOLD_TO_ARM_MS,
    })
    expect(ready.status).toBe('ready')

    const running = send(ready, {
      type: 'release',
      at: 1_800,
      input: 'keyboard',
    })
    expect(running).toMatchObject({ status: 'running', startedAt: 1_800 })
  })

  it('cancels a hold that is released before arming', () => {
    const holding = send(initialTimerState, {
      type: 'press',
      at: 1_000,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    const released = send(holding, {
      type: 'release',
      at: 1_100,
      input: 'keyboard',
    })
    expect(released).toEqual(initialTimerState)
  })

  it.each([
    ['one millisecond below', HOLD_TO_ARM_MS - 1, false],
    ['exactly at', HOLD_TO_ARM_MS, true],
    ['one millisecond above', HOLD_TO_ARM_MS + 1, true],
  ] as const)(
    'starts directly from holding when released %s the threshold without a readiness tick',
    (_label, elapsed, starts) => {
      const holding = send(initialTimerState, {
        type: 'press',
        at: 1_000,
        input: 'keyboard',
        inspectionEnabled: false,
      })
      const released = send(holding, {
        type: 'release',
        at: 1_000 + elapsed,
        input: 'keyboard',
      })

      if (starts) {
        expect(released).toEqual({
          status: 'running',
          startedAt: 1_000 + elapsed,
          inspectionStartedAt: null,
          input: 'keyboard',
        })
      } else {
        expect(released).toEqual(initialTimerState)
      }
    },
  )

  it('honors a configured zero-duration hold', () => {
    const holding = send(initialTimerState, {
      type: 'press',
      at: 5_000,
      input: 'pointer',
      inspectionEnabled: false,
      holdDurationMs: 0,
    })
    const released = send(holding, {
      type: 'release',
      at: 5_000,
      input: 'pointer',
    })
    expect(released).toMatchObject({
      status: 'running',
      startedAt: 5_000,
      input: 'pointer',
    })
  })

  it('starts an eligible hold after inspection without a readiness tick and uses the release time for penalties', () => {
    const inspection = send(initialTimerState, {
      type: 'press',
      at: 1_000,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    const holding = send(inspection, {
      type: 'press',
      at: 2_000,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    const released = send(holding, {
      type: 'release',
      at: 16_500,
      input: 'keyboard',
    })
    expect(released).toMatchObject({
      status: 'running',
      startedAt: 16_500,
      inspectionStartedAt: 1_000,
    })

    const stopped = transitionTimer(released, {
      type: 'press',
      at: 26_500,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    expect(stopped.completed).toEqual({
      rawMs: 10_000,
      penalty: '+2',
      inspectionPenalty: '+2',
    })
  })

  it('completes exactly once on a stop press', () => {
    const running = armAndStart(initialTimerState, 1_000, 1_500)
    const completed = transitionTimer(running, {
      type: 'press',
      at: 13_750,
      input: 'keyboard',
      inspectionEnabled: false,
    })

    expect(completed.state.status).toBe('idle')
    expect(completed.completed).toEqual({ rawMs: 12_250, penalty: 'none' })

    const repeated = transitionTimer(completed.state, {
      type: 'press',
      at: 13_800,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    expect(repeated.state).toBe(completed.state)
    expect(repeated.completed).toBeUndefined()
  })

  it.each([false, true])('ignores fresh presses for 250 ms after a stop (inspection %s)', inspectionEnabled => {
    const running = armAndStart(initialTimerState, 0, 500)
    const stop = { type: 'press', input: 'pointer', inspectionEnabled, at: 1500.5 } as const
    const { state, completed } = transitionTimer(running, stop)
    expect(completed).toEqual({ rawMs: 1000.5, penalty: 'none' })
    for (const input of ['keyboard', 'pointer'] as const) {
      const press = { ...stop, input, holdDurationMs: 0 }
      expect(send(state, press)).toBe(state)
      expect(send(state, { ...press, at: 1750.49 })).toBe(state)
      expect(send(state, { type: 'cancel' })).toBe(state)
      expect(send(state, { type: 'release', input, at: 1800 })).toBe(state)
      expect(send(state, { ...press, at: 1750.5 }).status).toBe(inspectionEnabled ? 'inspection' : 'holding')
    }
  })

  it('ignores repeated tick and duplicate press events', () => {
    const ready = armAndStart(initialTimerState, 0, 1_000)
    const firstTick = transitionTimer(ready, { type: 'tick', at: 2_000 })
    expect(firstTick.state).toBe(ready)

    const holding = send(initialTimerState, {
      type: 'press',
      at: 3_000,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    const duplicate = transitionTimer(holding, {
      type: 'press',
      at: 3_100,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    expect(duplicate.state).toBe(holding)
    expect(duplicate.completed).toBeUndefined()
  })

  it('ignores releases from a different input source', () => {
    const holding = send(initialTimerState, {
      type: 'press',
      at: 1_000,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    const pointerRelease = send(holding, {
      type: 'release',
      at: 1_500,
      input: 'pointer',
    })
    expect(pointerRelease).toBe(holding)
  })

  it('does not stop on release while running', () => {
    const running = armAndStart(initialTimerState, 0, 1_000)
    const released = send(running, {
      type: 'release',
      at: 2_000,
      input: 'keyboard',
    })
    expect(released).toBe(running)
  })

  it('starts inspection from idle and requires a second hold to solve', () => {
    const inspection = send(initialTimerState, {
      type: 'press',
      at: 1_000,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    expect(inspection).toEqual({
      status: 'inspection',
      inspectionStartedAt: 1_000,
    })

    const releaseAfterStartingInspection = send(inspection, {
      type: 'release',
      at: 1_050,
      input: 'keyboard',
    })
    expect(releaseAfterStartingInspection).toBe(inspection)

    const holding = send(inspection, {
      type: 'press',
      at: 3_000,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    expect(holding).toMatchObject({
      status: 'holding',
      inspectionStartedAt: 1_000,
    })

    const ready = send(holding, {
      type: 'tick',
      at: 3_000 + HOLD_TO_ARM_MS,
    })
    const running = send(ready, {
      type: 'release',
      at: 4_000,
      input: 'keyboard',
    })
    expect(running).toMatchObject({
      status: 'running',
      startedAt: 4_000,
      inspectionStartedAt: 1_000,
    })
  })

  it('applies +2 and DNF based on when the solve actually starts', () => {
    const inspection = send(initialTimerState, {
      type: 'press',
      at: 0,
      input: 'keyboard',
      inspectionEnabled: true,
    })

    const plusTwoStart = armAndStart(inspection, 1_000, 16_000)
    const plusTwo = transitionTimer(plusTwoStart, {
      type: 'press',
      at: 26_000,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    expect(plusTwo.completed).toEqual({
      rawMs: 10_000,
      penalty: '+2',
      inspectionPenalty: '+2',
    })

    const dnfStart = armAndStart(inspection, 1_000, 17_001)
    const dnf = transitionTimer(dnfStart, {
      type: 'press',
      at: 27_001,
      input: 'keyboard',
      inspectionEnabled: false,
    })
    expect(dnf.completed).toEqual({
      rawMs: 10_000,
      penalty: 'dnf',
      inspectionPenalty: 'dnf',
    })
  })

  it('returns to inspection when an inspection hold is aborted', () => {
    const inspection = send(initialTimerState, {
      type: 'press',
      at: 100,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    const holding = send(inspection, {
      type: 'press',
      at: 2_000,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    const aborted = send(holding, {
      type: 'release',
      at: 2_100,
      input: 'keyboard',
    })
    expect(aborted).toEqual(inspection)
  })

  it('cancels inspection and cannot cancel a running solve', () => {
    const inspection = send(initialTimerState, {
      type: 'press',
      at: 100,
      input: 'keyboard',
      inspectionEnabled: true,
    })
    expect(send(inspection, { type: 'cancel' })).toEqual(initialTimerState)

    const running = armAndStart(initialTimerState, 0, 1_000)
    expect(send(running, { type: 'cancel' })).toBe(running)
  })
})

describe('phased solves', () => {
  const press = (at: number): TimerEvent => ({ type: 'press', at, input: 'keyboard', inspectionEnabled: false })
  const start = (phaseCount?: number) => {
    const holding = send(initialTimerState, press(0))
    return send(holding, { type: 'release', at: 1_000, input: 'keyboard', phaseCount })
  }

  it('marks a phase on each press and stops on the last', () => {
    let state = start(4)
    for (const at of [2_000, 5_000, 6_500]) {
      const next = transitionTimer(state, press(at))
      expect(next.completed).toBeUndefined()
      expect(next.state).toMatchObject({ status: 'running', startedAt: 1_000 })
      state = send(next.state, { type: 'release', at: at + 60, input: 'keyboard' })
    }
    expect(state).toMatchObject({ phases: { count: 4, splitsMs: [1_000, 4_000, 5_500] } })
    expect(transitionTimer(state, press(8_000))).toEqual({
      state: { status: 'idle', restartAt: 8_000 + RESTART_GUARD_MS },
      completed: { rawMs: 7_000, penalty: 'none', phaseSplitsMs: [1_000, 4_000, 5_500] },
    })
  })

  it('ignores a bounce after a phase, also when the next press would stop', () => {
    const marked = send(start(2), press(2_000))
    expect(transitionTimer(marked, press(2_000 + PHASE_GUARD_MS - 1))).toEqual({ state: marked })
    expect(transitionTimer(marked, press(2_000 + PHASE_GUARD_MS)).completed)
      .toEqual({ rawMs: 1_000 + PHASE_GUARD_MS, penalty: 'none', phaseSplitsMs: [1_000] })
  })

  it('leaves an ordinary solve as it was', () => {
    for (const state of [start(), start(1)]) {
      expect(state).not.toHaveProperty('phases')
      expect(transitionTimer(state, press(3_000)).completed).toEqual({ rawMs: 2_000, penalty: 'none' })
    }
  })
})

describe('outside timer', () => {
  const start = (state: TimerState, at: number) => transitionTimer(state, { type: 'external-start', at })
  const stop = (state: TimerState, rawMs: number, at = 99_000) => transitionTimer(state, { type: 'external-stop', at, rawMs })

  it('starts from idle without a hold and records the device time', () => {
    const { state } = start(initialTimerState, 500)
    expect(state).toEqual({ status: 'running', startedAt: 500, inspectionStartedAt: null, input: 'external' })
    const result = stop(state, 9_876)
    expect(result.completed).toEqual({ rawMs: 9_876, penalty: 'none' })
    expect(result.state).toMatchObject({ status: 'idle' })
    expect(stop(result.state, 9_876).completed).toBeUndefined()
  })

  it.each([[15_000, 'none'], [15_001, '+2'], [17_000, '+2'], [17_001, 'dnf']] as const)(
    'ends a %i ms inspection with penalty %s, also from a half-finished hold',
    (elapsed, penalty) => {
      const inspection: TimerState = { status: 'inspection', inspectionStartedAt: 1_000 }
      const holding = send(inspection, { type: 'press', at: 2_000, input: 'keyboard', inspectionEnabled: true })
      for (const from of [inspection, holding]) {
        expect(stop(start(from, 1_000 + elapsed).state, 5_000).completed).toEqual({
          rawMs: 5_000,
          penalty,
          ...(penalty !== 'none' ? { inspectionPenalty: penalty } : {}),
        })
      }
    },
  )

  it('cannot be stopped, released or cancelled from the keyboard or screen', () => {
    const { state } = start(initialTimerState, 500)
    for (const input of ['keyboard', 'pointer'] as const) {
      expect(send(state, { type: 'press', at: 900, input, inspectionEnabled: false })).toBe(state)
      expect(send(state, { type: 'release', at: 900, input })).toBe(state)
    }
    expect(send(state, { type: 'cancel' })).toBe(state)
    expect(start(state, 700).state).toBe(state)
  })

  it('discards the solve on abort', () => {
    const result = transitionTimer(start(initialTimerState, 500).state, { type: 'external-abort' })
    expect(result).toEqual({ state: initialTimerState })
  })

  it('never ends a solve timed by CubeLab, or records an impossible time', () => {
    const own = armAndStart(initialTimerState, 0, HOLD_TO_ARM_MS)
    expect(stop(own, 5_000)).toEqual({ state: own })
    expect(send(own, { type: 'external-abort' })).toBe(own)
    const { state } = start(initialTimerState, 500)
    for (const rawMs of [0, -1, NaN, Infinity]) expect(stop(state, rawMs)).toEqual({ state })
  })
})
