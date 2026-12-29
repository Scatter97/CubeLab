/** Per-set preferences and counters. A set that was never used has no stored entry. */
import { crossCaseId } from './catalog/crossCases'
import { trainingCasesOf } from './catalog/trainingCases'
import type { TrainingCaseDefinition } from './catalog/types'
import { TRAINING_SETS, type PerTrainingSet, type TrainingCaseId, type TrainingPreferences, type TrainingSetId, type TrainingSetPreferences } from './types'

/** ZBLL starts with one family, as all 472 cases at once is not a way to learn it. The cross starts on white. */
const FIRST_CASES: Readonly<Partial<Record<TrainingSetId, (item: TrainingCaseDefinition) => boolean>>> = {
  zbll: (item) => item.groupId === 'T', cross: (item) => item.id === crossCaseId(['U']),
}

function defaults(setId: TrainingSetId): TrainingSetPreferences {
  const cases = trainingCasesOf(setId).filter(FIRST_CASES[setId] ?? (() => true))
  return {
    enabledCaseIds: cases.map((item) => item.id as TrainingCaseId), difficultCaseIds: [],
    includeSetupMoves: false, selectedPresetId: null,
    recognition: { renewalDays: 7, renewalAttempts: 100 },
  }
}

const known = new Map<TrainingSetId, TrainingSetPreferences>()

export function defaultTrainingSetPreferences(setId: TrainingSetId): TrainingSetPreferences {
  const value = known.get(setId) ?? defaults(setId)
  known.set(setId, value)
  return value
}

export function trainingSetPreferences(preferences: Pick<TrainingPreferences, 'sets'>, setId: TrainingSetId): TrainingSetPreferences {
  return preferences.sets[setId] ?? defaultTrainingSetPreferences(setId)
}

/** Changes one set and leaves the others as they are stored. */
export function withSetPreferences<P extends TrainingPreferences>(preferences: P, setId: TrainingSetId, change: Partial<TrainingSetPreferences>): P {
  return { ...preferences, sets: { ...preferences.sets, [setId]: { ...trainingSetPreferences(preferences, setId), ...change } } }
}

/** Applies `change` to OLL, PLL and every other set that already has an entry. */
export function mapStoredSets<T>(values: PerTrainingSet<T>, change: (value: T, setId: TrainingSetId) => T): PerTrainingSet<T> {
  return Object.fromEntries(Object.entries(values).map(([setId, value]) =>
    [setId, (TRAINING_SETS as readonly string[]).includes(setId) ? change(value as T, setId as TrainingSetId) : value])) as unknown as PerTrainingSet<T>
}
