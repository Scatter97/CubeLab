import type { Penalty } from '../../types'
import type { TrainingAttempt } from './types'

const PLUS_TWO_MS = 2_000

type Recorded = Pick<TrainingAttempt, 'result' | 'rulesVersion'>

/**
 * A +2 is a success that takes two seconds longer. Invalid results and a +2 from
 * before the current rules stay in storage, explicitly excluded from performance.
 */
export function trainingOutcome({ result, rulesVersion }: Recorded): 'success' | 'dnf' | 'unsupported' {
  if (result.status !== 'valid') return 'unsupported'
  if (result.penalty === 'none') return 'success'
  if (result.penalty === 'dnf') return 'dnf'
  return rulesVersion === 1 ? 'success' : 'unsupported'
}

/** Null for a result that cannot be changed. */
export function trainingPenalty(attempt: Recorded): Penalty | null {
  return attempt.result.status !== 'valid' || trainingOutcome(attempt) === 'unsupported' ? null : attempt.result.penalty
}

/** True when a +2 or DNF came from inspecting too long and cannot be changed. */
export function isTrainingInspectionPenaltyLocked(
  attempt: Pick<TrainingAttempt, 'inspectionPenalty'> | null | undefined,
): boolean {
  return attempt?.inspectionPenalty === '+2' || attempt?.inspectionPenalty === 'dnf'
}

/** The two seconds a +2 adds. Stored times and estimates never include them. */
export function trainingPenaltyMs(attempt: Recorded): number {
  return trainingPenalty(attempt) === '+2' ? PLUS_TWO_MS : 0
}

/** The measured time with its +2. Ask only for a success. */
export function trainingAttemptMs(attempt: TrainingAttempt): number {
  return attempt.rawMs + trainingPenaltyMs(attempt)
}
