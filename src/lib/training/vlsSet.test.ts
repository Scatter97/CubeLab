import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { trainingChanges } from '../repository/tabChanges'
import { createTrainingBackupSection, parseTrainingBackupSection } from './backupSection'
import { TrainingController } from './controller'
import { NOW, setupFor } from './persistenceFixtures.test-support'
import { appendTrainingAttempt, createTrainingAttempt, createTrainingVisit } from './records'
import { trainingSetPreferences, withSetPreferences } from './setPreferences'
import { createEmptyTrainingData, deserializeTrainingData, loadTraining, serializeTrainingData, TRAINING_STORAGE_KEY } from './storage'

const FIXTURE = readFileSync('tests/fixtures/storage/training-v1-vls.json', 'utf8')
const OLD = readFileSync('tests/fixtures/storage/training-v1.json', 'utf8')

function memory(raw?: string) {
  const values = new Map(raw === undefined ? [] : [[TRAINING_STORAGE_KEY, raw]])
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: vi.fn((key: string, value: string) => { values.set(key, value) }) }
}

describe('stored VLS data', () => {
  it('reads the frozen history unchanged, and carries it through a backup', () => {
    const data = deserializeTrainingData(FIXTURE)
    expect(JSON.parse(serializeTrainingData(data))).toEqual(JSON.parse(FIXTURE))
    expect(data.attempts.map(attempt => attempt.caseId)).toEqual(['vls:wv-01', 'vls:uf-01'])
    expect(data.attempts.every(attempt => attempt.categoryId === 'vls:execution')).toBe(true)
    expect(trainingSetPreferences(data.preferences, 'vls').difficultCaseIds).toEqual(['vls:wv-01'])
    const parsed = parseTrainingBackupSection(JSON.parse(JSON.stringify(createTrainingBackupSection(data))))
    expect(parsed.ok && parsed.section.data).toEqual(data)
  })

  it('writes nothing for VLS until it is used', () => {
    const storage = memory(OLD)
    expect(loadTraining(storage).ok).toBe(true)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(Object.keys(createEmptyTrainingData().preferences.sets)).toEqual(['oll', 'pll'])
  })

  const broken: [string, (data: ReturnType<typeof JSON.parse>) => void][] = [
    ['VLS recognition', data => { data.attempts[0].mode = 'recognition'; data.attempts[0].categoryId = 'vls:recognition' }],
    ['a solved pair in a VLS setup', data => { data.attempts[0].setup.generated.verification.targetF2lSolved = true }],
    ['an unknown VLS case', data => { data.preferences.sets.vls.enabledCaseIds.push('vls:wv-00') }],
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

  it('merges a VLS choice with an attempt from another tab', () => {
    const base = deserializeTrainingData(FIXTURE)
    const visit = createTrainingVisit('vls:execution', NOW, 'visit')
    const open = { ...createEmptyTrainingData(), visits: [visit], activeVisitId: visit.id }
    const mine = { ...open, preferences: withSetPreferences(open.preferences, 'vls', { difficultCaseIds: ['vls:wv-01'] }) }
    const theirs = appendTrainingAttempt(open, createTrainingAttempt({
      id: 'theirs', setup: setupFor('vls', 'execution'), visitId: 'visit', rawMs: 2000, createdAt: NOW + 100, calibration: null,
    }))
    const merged = trainingChanges(open, mine, theirs)
    expect(merged.preferences.sets.vls!.difficultCaseIds).toEqual(['vls:wv-01'])
    expect(merged.attempts).toHaveLength(1)
    expect(base.attempts).toHaveLength(2)
  })

  it('runs a real VLS session from start to report', async () => {
    const storage = memory()
    let now = Date.now() + 60_000
    const controller = new TrainingController({ storage, now: () => now })
    await controller.beginSession({ name: 'VLS', categoryId: 'vls:execution', caseIds: ['vls:wv-01', 'vls:all-01'] })
    const seen: string[] = []
    for (let index = 0; index < 3; index += 1) {
      await vi.waitFor(() => expect(controller.getSnapshot().setup).not.toBeNull(), { timeout: 20_000 })
      const { generated } = controller.getSnapshot().setup!
      expect(['vls:wv-01', 'vls:all-01']).toContain(generated.caseId)
      seen.push(generated.caseId)
      expect(controller.beginAttempt()).toBe(true)
      now += 2000
      controller.completeAttempt(2000)
    }
    expect(seen[0]).not.toBe(seen[1])
    expect(seen[1]).not.toBe(seen[2])
    const loaded = loadTraining(storage)
    if (!loaded.ok) throw Error(loaded.error)
    expect(controller.endSession({ destination: 'timer' })).toBe(true)
    expect(controller.closeSessionReport(loaded.data.activeVisitId!)).toBe(true)
    const again = loadTraining(storage)
    if (!again.ok) throw Error(again.error)
    expect(again.data.attempts.every(attempt => attempt.categoryId === 'vls:execution')).toBe(true)
  }, 60_000)
})
