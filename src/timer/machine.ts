import type { InspectionPenalty, Penalty } from '../types'

/** WCA inspection limits. */
export const INSPECTION_LIMIT_MS = 15_000
export const INSPECTION_DNF_MS = 17_000
/** How long a key or pointer must remain down before a solve can start. */
export const HOLD_TO_ARM_MS = 300
/** Absorb double taps without delaying a stop or extending the window. */
export const RESTART_GUARD_MS = 250

/** Ignores a key bounce or a second finger that lands just after a phase press. */
export const PHASE_GUARD_MS = 50

export type TimerInput = 'keyboard' | 'pointer'
/** `external` is a timer outside CubeLab, which decides its own start, stop and time. */
export type RunningInput = TimerInput | 'external'
export type TimerPhase = 'idle' | 'inspection' | 'holding' | 'ready' | 'running'

export interface IdleState {
  readonly status: 'idle'
  readonly restartAt?: number
}

export interface InspectionState {
  readonly status: 'inspection'
  readonly inspectionStartedAt: number
}

export interface HoldingState {
  readonly status: 'holding'
  readonly holdStartedAt: number
  readonly inspectionStartedAt: number | null
  readonly input: TimerInput
  readonly holdDurationMs: number
}

export interface ReadyState {
  readonly status: 'ready'
  readonly inspectionStartedAt: number | null
  readonly input: TimerInput
}

export interface RunningState {
  readonly status: 'running'
  readonly startedAt: number
  readonly inspectionStartedAt: number | null
  readonly input: RunningInput
  /** Only for a phased solve. Every press but the last adds a split. */
  readonly phases?: {
    readonly count: number
    readonly splitsMs: readonly number[]
  }
}

export type TimerState =
  | IdleState
  | InspectionState
  | HoldingState
  | ReadyState
  | RunningState

export type TimerEvent =
  | {
      type: 'press'
      at: number
      input: TimerInput
      inspectionEnabled: boolean
      holdDurationMs?: number
    }
  | { type: 'release'; at: number; input: TimerInput; phaseCount?: number }
  | { type: 'tick'; at: number }
  | { type: 'cancel' }
  | { type: 'external-start'; at: number }
  | { type: 'external-stop'; at: number; rawMs: number }
  | { type: 'external-abort' }

export interface TimerCompletion {
  rawMs: number
  penalty: Penalty
  inspectionPenalty?: InspectionPenalty
  phaseSplitsMs?: number[]
}

export interface TimerTransition {
  state: TimerState
  completed?: TimerCompletion
}

export const initialTimerState: TimerState = { status: 'idle' }

export function restartBlocked(state: TimerState, at: number): boolean {
  return state.status === 'idle' && state.restartAt !== undefined && at < state.restartAt
}

/** When the current inspection began, or null when none is showing. */
export function activeInspectionStartedAt(state: TimerState): number | null {
  if (state.status === 'inspection') return state.inspectionStartedAt
  if (state.status === 'holding' || state.status === 'ready') {
    return state.inspectionStartedAt
  }
  return null
}

/**
 * WCA inspection penalties are based on the time at which the solve starts.
 * The first 15 seconds are free, the next two seconds incur +2, and anything
 * beyond 17 seconds is a DNF.
 */
export function penaltyForInspection(elapsedMs: number): Penalty {
  if (elapsedMs > INSPECTION_DNF_MS) return 'dnf'
  if (elapsedMs > INSPECTION_LIMIT_MS) return '+2'
  return 'none'
}

function inspectionPenaltyAt(
  startedAt: number,
  inspectionStartedAt: number | null,
): Penalty {
  if (inspectionStartedAt === null) return 'none'
  return penaltyForInspection(startedAt - inspectionStartedAt)
}

/** Fixed when the solve starts, so a later session change cannot alter it. */
function startingPhases(count = 1): Pick<RunningState, 'phases'> {
  return count > 1 ? { phases: { count, splitsMs: [] } } : {}
}

/**
 * Pure timer state machine. It never reads a clock itself, and every invalid
 * event returns the exact same state object. This makes duplicate key presses
 * and repeated browser events harmless.
 */
export function transitionTimer(
  state: TimerState,
  event: TimerEvent,
): TimerTransition {
  switch (event.type) {
    case 'press': {
      switch (state.status) {
        case 'idle':
          if (restartBlocked(state, event.at)) return { state }
          if (event.inspectionEnabled) {
            return {
              state: {
                status: 'inspection',
                inspectionStartedAt: event.at,
              },
            }
          }
          return {
            state: {
              status: 'holding',
              holdStartedAt: event.at,
              inspectionStartedAt: null,
              input: event.input,
              holdDurationMs: event.holdDurationMs ?? HOLD_TO_ARM_MS,
            },
          }
        case 'inspection':
          return {
            state: {
              status: 'holding',
              holdStartedAt: event.at,
              inspectionStartedAt: state.inspectionStartedAt,
              input: event.input,
              holdDurationMs: event.holdDurationMs ?? HOLD_TO_ARM_MS,
            },
          }
        case 'running': {
          // Only the outside timer can end its own solve.
          if (state.input === 'external') return { state }
          const rawMs = Math.max(0, event.at - state.startedAt)
          const { phases } = state
          if (phases) {
            const last = phases.splitsMs.at(-1)
            if (last !== undefined && rawMs - last < PHASE_GUARD_MS) return { state }
            if (phases.splitsMs.length < phases.count - 1) {
              return {
                state: { ...state, phases: { ...phases, splitsMs: [...phases.splitsMs, rawMs] } },
              }
            }
          }
          const penalty = inspectionPenaltyAt(
            state.startedAt,
            state.inspectionStartedAt,
          )
          return {
            state: { status: 'idle', restartAt: event.at + RESTART_GUARD_MS },
            completed: {
              rawMs,
              penalty,
              ...(penalty !== 'none' ? { inspectionPenalty: penalty } : {}),
              ...(phases ? { phaseSplitsMs: [...phases.splitsMs] } : {}),
            },
          }
        }
        case 'holding':
        case 'ready':
          // A repeated press (including OS key-repeat) must not re-arm or
          // accidentally stop an active timer.
          return { state }
      }
    }

    case 'release': {
      if (state.status === 'holding' && state.input === event.input) {
        // Readiness is a property of elapsed hold time, not of the last
        // presentation tick. If the eligible release arrives before a tick,
        // start directly from the release timestamp so dropped frames or a
        // suspended animation clock cannot cancel a valid hold.
        if (event.at - state.holdStartedAt >= state.holdDurationMs) {
          return {
            state: {
              status: 'running',
              startedAt: event.at,
              inspectionStartedAt: state.inspectionStartedAt,
              input: state.input,
              ...startingPhases(event.phaseCount),
            },
          }
        }
        if (state.inspectionStartedAt === null) {
          return { state: initialTimerState }
        }
        return {
          state: {
            status: 'inspection',
            inspectionStartedAt: state.inspectionStartedAt,
          },
        }
      }

      if (state.status === 'ready' && state.input === event.input) {
        return {
          state: {
            status: 'running',
            startedAt: event.at,
            inspectionStartedAt: state.inspectionStartedAt,
            input: state.input,
            ...startingPhases(event.phaseCount),
          },
        }
      }

      // Releasing while the timer is running must not stop it. Stopping is an
      // explicit press, which also prevents a key-up from recording twice.
      return { state }
    }

    case 'tick': {
      if (
        state.status === 'holding' &&
        event.at - state.holdStartedAt >= state.holdDurationMs
      ) {
        return {
          state: {
            status: 'ready',
            inspectionStartedAt: state.inspectionStartedAt,
            input: state.input,
          },
        }
      }
      return { state }
    }

    case 'cancel': {
      if (state.status === 'running' || state.status === 'idle') return { state }
      return { state: initialTimerState }
    }

    case 'external-start': {
      if (state.status === 'running') return { state }
      return {
        state: {
          status: 'running',
          startedAt: event.at,
          inspectionStartedAt:
            state.status === 'idle' ? null : state.inspectionStartedAt,
          input: 'external',
        },
      }
    }

    case 'external-stop': {
      // A stop whose start was never accepted must not record a solve.
      if (state.status !== 'running' || state.input !== 'external') return { state }
      if (!Number.isFinite(event.rawMs) || event.rawMs <= 0) return { state }
      const penalty = inspectionPenaltyAt(state.startedAt, state.inspectionStartedAt)
      return {
        state: { status: 'idle', restartAt: event.at + RESTART_GUARD_MS },
        completed: {
          rawMs: event.rawMs,
          penalty,
          ...(penalty !== 'none' ? { inspectionPenalty: penalty } : {}),
        },
      }
    }

    case 'external-abort': {
      if (state.status !== 'running' || state.input !== 'external') return { state }
      return { state: initialTimerState }
    }
  }
}

