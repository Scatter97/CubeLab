import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { trainingChanges } from '../repository/tabChanges'
import { buildTrainingAnalytics } from './analytics'
import { parseTrainingBackupSection, createTrainingBackupSection } from './backupSection'
import { completeCalibration, addCalibrationSample, beginCalibration, recognitionCount } from './calibration'
import { TrainingController } from './controller'
import { NOW, calibration, setup, setupFor } from './persistenceFixtures.test-support'
import { appendTrainingAttempt, createTrainingAttempt, createTrainingVisit } from './records'
import { trainingSetPreferences, withSetPreferences } from './setPreferences'
import { createEmptyTrainingData, deserializeTrainingData, loadTraining, serializeTrainingData, TRAINING_STORAGE_KEY } from './storage'
import type { TrainingCategoryId, TrainingData, TrainingMode, TrainingSetId } from './types'

const FIXTURE = readFileSync('tests/fixtures/storage/training-v1-more-sets.json', 'utf8')
const OLD = readFileSync('tests/fixtures/storage/training-v1.json', 'utf8')

function memory(raw?: string) {
  const values = new Map(raw === undefined ? [] : [[TRAINING_STORAGE_KEY, raw]])
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: vi.fn((key: string, value: string) => { values.set(key, value) }) }
}

function withAttempt(data: TrainingData, setId: TrainingSetId, mode: TrainingMode, id: string): TrainingData {
  return appendTrainingAttempt(data, createTrainingAttempt({ id, setup: setupFor(setId, mode), visitId: 'visit', rawMs: 2000, createdAt: NOW + 100,
    calibration: mode === 'recognition' ? calibration(setId as 'coll') : null }))
}
function open(categoryId: TrainingCategoryId): TrainingData {
  const visit = createTrainingVisit(categoryId, NOW, 'visit')
  return { ...createEmptyTrainingData(), visits: [visit], activeVisitId: visit.id }
}

describe('stored F2L, COLL and ZBLL data', () => {
  it('reads the frozen history unchanged, and carries it through a backup', () => {
    const data = deserializeTrainingData(FIXTURE)
    expect(JSON.parse(serializeTrainingData(data))).toEqual(JSON.parse(FIXTURE))
    expect(new Set(data.attempts.map(attempt => attempt.setId))).toEqual(new Set(['f2l', 'coll', 'zbll']))
    expect(data.recognitionCounts).toEqual({ oll: 0, pll: 0, coll: 1 })
    const parsed = parseTrainingBackupSection(JSON.parse(JSON.stringify(createTrainingBackupSection(data))))
    expect(parsed.ok && parsed.section.data).toEqual(data)
  })

  it('writes nothing for sets that were never used', async () => {
    const empty = createEmptyTrainingData()
    expect(Object.keys(empty.preferences.sets)).toEqual(['oll', 'pll'])
    const storage = memory(OLD)
    expect(loadTraining(storage).ok).toBe(true)
    expect(storage.setItem).not.toHaveBeenCalled()

    const controller = new TrainingController({ storage, now: () => NOW, generate: async () => setup() })
    controller.toggleDifficult('oll:27')
    const { domain, sets } = controller.getSnapshot().data!.preferences
    const renewal = { renewalDays: 7, renewalAttempts: 100 }
    controller.updateGlobalSettings(domain!, { oll: { renewalDays: 3, renewalAttempts: 50 }, pll: sets.pll.recognition, coll: renewal, zbll: renewal })
    controller.savePreset('OLL drill')
    const saved = JSON.parse(storage.values.get(TRAINING_STORAGE_KEY)!)
    expect(Object.keys(saved.preferences.sets)).toEqual(['oll', 'pll'])
    expect(Object.keys(saved.recognitionCounts)).toEqual(['oll', 'pll'])
    expect(saved.preferences.sets.oll).toMatchObject({ difficultCaseIds: ['oll:27'], recognition: { renewalDays: 3 } })
  })

  it('stores a set once it is changed', () => {
    const storage = memory()
    const controller = new TrainingController({ storage, now: () => NOW, generate: async () => setup() })
    controller.toggleDifficult('zbll:h4-02')
    const { domain, sets } = controller.getSnapshot().data!.preferences
    controller.updateGlobalSettings(domain!, { oll: sets.oll.recognition, pll: sets.pll.recognition, coll: { renewalDays: 2, renewalAttempts: 20 } })
    const loaded = loadTraining(storage)
    if (!loaded.ok) throw Error(loaded.error)
    expect(Object.keys(loaded.data.preferences.sets).sort()).toEqual(['coll', 'oll', 'pll', 'zbll'])
    expect(loaded.data.preferences.sets.zbll).toMatchObject({ difficultCaseIds: ['zbll:h4-02'] })
    expect(loaded.data.preferences.sets.zbll!.enabledCaseIds).toHaveLength(472)
    expect(loaded.data.preferences.sets.coll!.recognition).toEqual({ renewalDays: 2, renewalAttempts: 20 })
  })

  const broken: [string, (data: ReturnType<typeof JSON.parse>) => void][] = [
    ['an unknown set', data => { data.preferences.sets.ell = data.preferences.sets.f2l; data.preferences.selectedSetId = 'ell' }],
    ['an unknown case', data => { data.preferences.sets.zbll.enabledCaseIds.push('zbll:t9-01') }],
    ['a case of another set', data => { data.preferences.sets.coll.enabledCaseIds.push('f2l:1') }],
    ['a missing OLL entry', data => { delete data.preferences.sets.oll }],
    ['a stored reporting choice for a new set', data => { data.preferences.categories['f2l:execution'] = { recognitionMetric: 'raw' } }],
    ['F2L recognition', data => { data.attempts[0].mode = 'recognition'; data.attempts[0].categoryId = 'f2l:recognition' }],
    ['a solved pair in an F2L setup', data => { data.attempts[0].setup.generated.verification.targetF2lSolved = true }],
    ['the wrong case signature', data => { data.attempts[3].setup.generated.verification.canonicalSignature = '1' }],
    ['the OLL insertion ID on a COLL calibration', data => { data.calibrations[0].precursorId = 'oll:fr-insertion:v1' }],
    ['a recognition count below the history', data => { data.recognitionCounts.coll = 0 }],
    ['a newer schema', data => { data.version = 2 }],
  ]
  it.each(broken)('refuses %s and keeps the bytes', (_name, damage) => {
    const data = JSON.parse(FIXTURE)
    damage(data)
    const raw = JSON.stringify(data)
    const storage = memory(raw)
    expect(loadTraining(storage)).toMatchObject({ ok: false })
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(storage.values.get(TRAINING_STORAGE_KEY)).toBe(raw)
  })
})

describe('recognition and history of the added sets', () => {
  it('calibrates COLL on its own and refuses F2L', () => {
    const samples = [600, 610, 620, 630, 640, 650, 660].reduce((draft, ms) => addCalibrationSample(draft, ms, true), beginCalibration('coll'))
    const data = completeCalibration(createEmptyTrainingData(), samples, { id: 'c', at: NOW, source: 'initial' })
    expect(data.calibrations[0]).toMatchObject({ setId: 'coll', precursorId: 'coll:fr-insertion:v1', medianMs: 630 })
    expect(() => deserializeTrainingData(serializeTrainingData(data))).not.toThrow()
    expect(() => beginCalibration('f2l' as 'coll')).toThrow()
  })

  it('counts recognition attempts for the set they belong to', () => {
    const data = withAttempt(open('zbll:recognition'), 'zbll', 'recognition', 'a')
    expect(data.recognitionCounts).toEqual({ oll: 0, pll: 0, zbll: 1 })
    expect(recognitionCount(data, 'coll')).toBe(0)
    expect(recognitionCount(withAttempt(open('f2l:execution'), 'f2l', 'execution', 'a'), 'f2l')).toBe(0)
  })

  it('merges counts and preferences changed in two tabs', () => {
    const base = open('coll:recognition')
    const mine = { ...withAttempt(base, 'coll', 'recognition', 'mine'), preferences: withSetPreferences(base.preferences, 'zbll', { difficultCaseIds: ['zbll:t1-01'] }) }
    const theirs = { ...withAttempt(base, 'coll', 'recognition', 'theirs'), preferences: withSetPreferences(base.preferences, 'f2l', { difficultCaseIds: ['f2l:1'] }) }
    const merged = trainingChanges(base, mine, theirs)
    expect(merged.recognitionCounts).toEqual({ oll: 0, pll: 0, coll: 2 })
    expect(merged.attempts).toHaveLength(2)
    expect(merged.preferences.sets.zbll!.difficultCaseIds).toEqual(['zbll:t1-01'])
    expect(merged.preferences.sets.f2l!.difficultCaseIds).toEqual(['f2l:1'])
    expect(() => deserializeTrainingData(serializeTrainingData(merged))).not.toThrow()
  })

  it('keeps saved calibrations first when another tab has saved', () => {
    const base = { ...createEmptyTrainingData(), calibrations: [calibration('oll')] }
    const mine = { ...base, calibrations: [...base.calibrations, calibration('coll')] }
    const theirs = { ...base, calibrations: [...base.calibrations, calibration('zbll')] }
    expect(trainingChanges(base, mine, { ...base }).calibrations.map(item => item.setId)).toEqual(['oll', 'coll'])
    expect(trainingChanges(base, mine, theirs).calibrations.map(item => item.setId)).toEqual(['oll', 'zbll', 'coll'])
  })

  it('reports statistics for every case of the set', () => {
    const data = deserializeTrainingData(FIXTURE)
    expect(buildTrainingAnalytics(data.attempts, 'zbll:execution').cases).toHaveLength(472)
    expect(buildTrainingAnalytics(data.attempts, 'f2l:execution').cases).toHaveLength(41)
  })
})

describe('Training sessions of the added sets', () => {
  it('runs a real F2L and ZBLL session from start to report', async () => {
    const storage = memory()
    let now = Date.now() + 60_000
    const controller = new TrainingController({ storage, now: () => now })
    const drills = [['f2l:execution', ['f2l:4', 'f2l:37']], ['zbll:execution', ['zbll:t1-07', 'zbll:h4-02']]] as const
    for (const [categoryId, caseIds] of drills) {
      await controller.beginSession({ name: categoryId, categoryId, caseIds })
      const seen: string[] = []
      for (let index = 0; index < 3; index += 1) {
        await vi.waitFor(() => expect(controller.getSnapshot().setup).not.toBeNull(), { timeout: 20_000 })
        const { generated } = controller.getSnapshot().setup!
        expect(caseIds).toContain(generated.caseId)
        seen.push(generated.caseId)
        expect(controller.beginAttempt()).toBe(true)
        now += 2000
        controller.completeAttempt(2000)
      }
      // The same case never comes up twice in a row.
      expect(seen[0]).not.toBe(seen[1])
      expect(seen[1]).not.toBe(seen[2])
      const id = loadTraining(storage)
      if (!id.ok) throw Error(id.error)
      expect(controller.endSession({ destination: 'timer' })).toBe(true)
      expect(controller.closeSessionReport(id.data.activeVisitId!)).toBe(true)
      now += 1000
    }
    const loaded = loadTraining(storage)
    if (!loaded.ok) throw Error(loaded.error)
    expect(loaded.data.attempts.map(attempt => attempt.categoryId)).toEqual([...Array(3).fill('f2l:execution'), ...Array(3).fill('zbll:execution')])
    expect(trainingSetPreferences(loaded.data.preferences, 'zbll').enabledCaseIds).toEqual(['zbll:t1-07', 'zbll:h4-02'])
  }, 60_000)
})
