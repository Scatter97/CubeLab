import { algorithmSnapshotFor } from './algorithmSelection'
import { builtInAlgorithmOf } from './catalog/trainingAlgorithms'
import { trainingCase } from './catalog/trainingCases'
import { appendTrainingAttempt, createTrainingAttempt, finishTrainingVisit } from './records'
import { createEmptyTrainingData } from './storage'
import { acknowledgeTrainingReport, beginTrainingSession } from './visits'
import { hasRecognition, TRAINING_PRECURSORS, type TrainingCalibration, type TrainingRecognitionSetId, type TrainingData, type TrainingCaseSetupSnapshot, type TrainingSetId, type TrainingSetupSnapshot, type TrainingMode } from './types'

export const NOW = 1_790_000_000_000

export const FIXTURE_CASE = { cross: 'cross:u', f2l: 'f2l:1', vls: 'vls:wv-01', oll: 'oll:27', pll: 'pll:ua', coll: 'coll:t1', zbll: 'zbll:t1-01', '1lll': '1lll:01-01' } as const satisfies Record<TrainingSetId, string>

export function crossSetup(caseId: `cross:${string}` = FIXTURE_CASE.cross, scramble = "R U' F2 D L B'"): TrainingSetupSnapshot {
  return {
    version: 1, generatedAt: NOW, generatorVersion: 'fixture-v1', generatorAlgorithm: null,
    generated: { mode: 'execution', setId: 'cross', caseId, scramble, precursor: null, targetHidden: false },
  }
}

/** Synthetic structural persistence fixtures, not cube-verification evidence. */
export function setup(setId: Exclude<TrainingSetId, 'cross'> = 'oll', mode: TrainingMode = 'execution'): TrainingCaseSetupSnapshot {
  const caseId = FIXTURE_CASE[setId]
  const precursor = mode === 'recognition' && hasRecognition(setId) ? TRAINING_PRECURSORS[setId].notation : null
  return {
    version: 1, generatedAt: NOW, generatorVersion: 'fixture-v1',
    generatorAlgorithm: { id: `${caseId}:generator`, revision: 1, notation: null },
    generated: {
      setId, caseId, mode, auf: '', scramble: "R U R'", targetAlgorithmId: `${caseId}:generator`,
      targetAlgorithmNotation: "R U R'", precursor, targetHidden: mode === 'recognition',
      verification: {
        identity: caseId, canonicalSignature: trainingCase(caseId)!.canonicalSignature,
        targetF2lSolved: setId !== 'f2l' && setId !== 'vls', targetIsStandardFrame: true, targetMatchesCase: true,
        exactTargetReached: true, algorithmSolvesTargetUpToAuf: true,
        recognition: precursor ? {
          precursor, preStateF2lSolved: setId === 'pll', preStateThreeSlotsSolved: true,
          preStateMatchesRequiredConfiguration: true, precursorReturnsTargetExactly: true,
          preStateIsNotPllOriented: setId === 'pll' ? true : null,
        } : null,
      },
    },
  }
}

export const setupFor = (setId: TrainingSetId, mode: TrainingMode): TrainingSetupSnapshot =>
  setId === 'cross' ? crossSetup() : setup(setId, mode)

export function calibration(setId: TrainingRecognitionSetId = 'oll'): TrainingCalibration {
  return {
    version: 1, protocol: 'fixed-inverse-precursor:v1', id: `calibration-${setId}`, setId,
    precursorId: TRAINING_PRECURSORS[setId].id,
    precursorNotation: TRAINING_PRECURSORS[setId].notation,
    samplesMs: [600, 700, 800, 900, 1000, 1100, 1200], medianMs: 900,
    measuredAt: NOW - 1000, recognitionAttemptsAtMeasurement: 0,
    renewal: { days: 7, recognitionAttempts: 100 }, source: 'initial', invalidSampleCount: 2,
  }
}

/**
 * Valid closed history with one saved session and one execution attempt.
 * Structural fixture only: it does not assert cube-state verification.
 */
export function closedTrainingHistory(setId: TrainingSetId = 'oll'): TrainingData {
  const caseId = FIXTURE_CASE[setId]
  const algorithm = setId === 'cross' ? null : algorithmSnapshotFor(builtInAlgorithmOf(caseId)!)
  const categoryId = `${setId}:execution` as const
  const baseSetup = setId === 'cross' ? null : setup(setId, 'execution')
  const attemptSetup: TrainingSetupSnapshot = algorithm && baseSetup ? {
    ...baseSetup,
    generatorAlgorithm: algorithm,
    generated: {
      ...baseSetup.generated,
      targetAlgorithmId: algorithm.id,
      targetAlgorithmNotation: algorithm.notation!,
    },
  } : crossSetup()
  let data = beginTrainingSession(createEmptyTrainingData(), {
    id: 'fixture-session',
    at: NOW,
    categoryId,
    session: {
      version: 1,
      name: 'Backup fixture',
      cases: [{ caseId, algorithm }],
    },
  })
  data = appendTrainingAttempt(
    data,
    createTrainingAttempt({
      id: 'fixture-attempt',
      setup: attemptSetup,
      visitId: 'fixture-session',
      rawMs: 1_234,
      createdAt: NOW + 3_000,
      algorithmTracking: setId === 'cross' ? false : undefined,
    }),
  )
  data = finishTrainingVisit(data, 'fixture-session', NOW + 4_000, 'manual')
  data = acknowledgeTrainingReport(data, 'fixture-session', 'session')
  return { ...data, calibrations: hasRecognition(setId) ? [calibration(setId)] : [] }
}
