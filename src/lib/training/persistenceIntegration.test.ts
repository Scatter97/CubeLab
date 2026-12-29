// @vitest-environment node
import { beforeAll, expect, it } from 'vitest'
import { loadCube3Model, type Cube3Model } from './cube3'
import { builtInAlgorithmOf } from './catalog/trainingAlgorithms'
import { trainingCase } from './catalog/trainingCases'
import type { TrainingAlgorithmRecord } from './catalog/types'
import { generateTrainingSetup } from './setupGeneration'
import { appendTrainingAttempt, createTrainingAttempt, createTrainingVisit } from './records'
import { createEmptyTrainingData, deserializeTrainingData, loadTraining, saveTraining, serializeTrainingData } from './storage'
import { hasRecognition, TRAINING_CATEGORIES, trainingSetOf } from './types'
import { FIXTURE_CASE, NOW, calibration } from './persistenceFixtures.test-support'
import { builtInAlgorithmForCase } from './catalog/defaultAlgorithms'
import { algorithmSnapshotFor, availableAlgorithm } from './algorithmSelection'
import { verifyCustomAlgorithm, algorithmSnapshot } from './runtime'
import { stripRetiredAlgorithmTracking } from './retiredAlgorithmTracking'

let model: Cube3Model
beforeAll(async () => { model = await loadCube3Model() })

it.each(TRAINING_CATEGORIES.filter(category => category !== 'cross:execution'))('persists actual verified generator output for %s', (categoryId) => {
  const setId = trainingSetOf(categoryId)
  const mode = categoryId.endsWith(':recognition') ? 'recognition' : 'execution'
  const caseId = FIXTURE_CASE[setId]
  // Existing mathematical test examples, not a default algorithm dataset.
  const notation = setId === 'oll' ? "R U R' U R U2 R'" : setId === 'pll' ? "M2 U M U2 M' U M2" : builtInAlgorithmOf(caseId)!.notation
  const algorithm: TrainingAlgorithmRecord = {
    id: `${caseId}:fixture`, version: 1, caseId, setId, source: 'user',
    notation, normalizedNotation: notation, immutable: true,
    provenance: { sourceKind: 'user', normalizedNotation: notation, redistribution: 'not-applicable' },
    verification: { status: 'verified', method: 'cube-state', verifiedAt: 'fixture', frameNormalized: true, solvesCase: true, checkedAufs: [''] },
  }
  const definition = { ...trainingCase(caseId)!, generatorAlgorithmId: algorithm.id }
  const generated = generateTrainingSetup({ model, caseDefinition: definition, algorithms: [algorithm], mode, auf: 'U2' })
  const visit = createTrainingVisit(categoryId, NOW)
  const attempt = createTrainingAttempt({
    setup: { version: 1, generatedAt: NOW, generatorVersion: 'phase-2b', generatorAlgorithm: { id: algorithm.id, revision: algorithm.version, notation }, generated },
    preferredAlgorithm: { id: 'user:preferred', revision: 2, notation },
    calibration: mode === 'recognition' && hasRecognition(setId) ? calibration(setId) : null,
    visitId: visit.id, rawMs: 2345.6789, createdAt: NOW + 100,
  })
  const data = appendTrainingAttempt({ ...createEmptyTrainingData(), visits: [visit], activeVisitId: visit.id }, attempt)
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, raw: string) => { values.set(key, raw) } }
  const saved = saveTraining(data, null, storage)
  expect(saved.ok).toBe(true)
  const loaded = loadTraining(storage)
  expect(loaded.ok && loaded.data).toEqual(stripRetiredAlgorithmTracking(data))
  if (!loaded.ok) throw Error(loaded.error)
  expect(loaded.data.attempts[0]!.rawMs).toBe(2345.6789)
})

it('strips retired custom algorithms and preferences while keeping built-in defaults', async () => {
  const custom = await verifyCustomAlgorithm('oll:27', "R U R' U R U2 R'")
  const data = {
    ...createEmptyTrainingData(),
    customAlgorithms: [custom],
    preferences: {
      ...createEmptyTrainingData().preferences,
      preferredAlgorithms: [
        { caseId: 'oll:27' as const, algorithm: algorithmSnapshot(custom) },
      ],
    },
  }
  const loaded = deserializeTrainingData(serializeTrainingData(data))
  expect(loaded.customAlgorithms).toEqual([])
  expect(loaded.preferences.preferredAlgorithms).toEqual([])
  expect(loaded.preferences.algorithmTracking).toBe(false)
  expect(availableAlgorithm(loaded, 'oll:27')?.id).toBe('oll:27:alg:default-v1')
  expect(availableAlgorithm(loaded, 'oll:28')?.id).toBe(
    'oll:28:alg:default-v1',
  )
})

it('sanitizes a stored preferred revision and historical attribution snapshot', async () => {
  const caseId = 'oll:27' as const
  const algorithm = builtInAlgorithmForCase(caseId)!
  const definition = { ...trainingCase(caseId)!, defaultAlgorithmId: algorithm.id, generatorAlgorithmId: algorithm.id }
  const generated = generateTrainingSetup({ model, caseDefinition: definition, algorithms: [algorithm], mode: 'execution', auf: '' })
  const visit = createTrainingVisit('oll:execution', NOW)
  const attempt = createTrainingAttempt({
    setup: { version: 1, generatedAt: NOW, generatorVersion: 'verified-built-in-algorithm:v1', generatorAlgorithm: algorithmSnapshotFor(algorithm), generated },
    preferredAlgorithm: algorithmSnapshotFor(algorithm), visitId: visit.id, rawMs: 1234, createdAt: NOW + 100,
  })
  const data = appendTrainingAttempt({ ...createEmptyTrainingData(), visits: [visit], activeVisitId: visit.id }, attempt)
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, raw: string) => { values.set(key, raw) } }
  expect(saveTraining(data, null, storage).ok).toBe(true)
  const loaded = loadTraining(storage)
  if (!loaded.ok) throw Error(loaded.error)
  expect(loaded.data).toEqual(stripRetiredAlgorithmTracking(data))
  expect(loaded.data.attempts[0]!.preferredAlgorithmAtStart).toBeNull()
  expect(loaded.data.attempts[0]!.attribution).toEqual({
    kind: 'unknown',
    markedAt: null,
  })
  expect(loaded.data.customAlgorithms).toEqual([])
})
