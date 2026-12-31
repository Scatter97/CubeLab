import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Penalty } from '../../types'
import { pickWeakCases } from '../dailyMix'
import { trainingChanges } from '../repository/tabChanges'
import { algorithmSnapshotFor } from './algorithmSelection'
import { createTrainingBackupSection, parseTrainingBackupSection } from './backupSection'
import { builtInAlgorithmOf } from './catalog/trainingAlgorithms'
import { TrainingController } from './controller'
import { trainingResultLabel } from './format'
import { calibration, NOW, setup } from './persistenceFixtures.test-support'
import { correctTrainingResult, createTrainingAttempt } from './records'
import { calculateTrainingReport } from './reports'
import { trainingAttemptMs, trainingOutcome, trainingPenalty } from './results'
import { trainingRollingAverage, trainingStatistics, trainingTimingWindows } from './stats'
import { createEmptyTrainingData, deserializeTrainingData, loadTraining, saveTraining, serializeTrainingData, TRAINING_STORAGE_KEY } from './storage'
import type { TrainingAttempt, TrainingData } from './types'

const PATH = 'tests/fixtures/storage/training-v1-plus-two.json'

function memory(raw?: string) {
  const values = new Map(raw === undefined ? [] : [[TRAINING_STORAGE_KEY, raw]])
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: vi.fn((key: string, value: string) => { values.set(key, value) }) }
}

/** Two sessions as the app records them: the real controller, with known setups. */
async function practice(end = true) {
  const storage = memory(JSON.stringify({ ...createEmptyTrainingData(), calibrations: [calibration()] }))
  let now = NOW
  let id = 0
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`)
  const controller = new TrainingController({ storage, now: () => now,
    generate: async (_data, category) => {
      const base = setup('oll', category.endsWith('recognition') ? 'recognition' : 'execution')
      const algorithm = algorithmSnapshotFor(builtInAlgorithmOf(base.generated.caseId as 'oll:27')!)
      return { ...base, generatorAlgorithm: algorithm,
        generated: { ...base.generated, targetAlgorithmId: algorithm.id, targetAlgorithmNotation: algorithm.notation! } }
    } })
  const drills: ['oll:execution' | 'oll:recognition', [number, Penalty][]][] = [
    ['oll:execution', [[1000, 'none'], [2000.5, '+2'], [3000, 'dnf']]],
    ['oll:recognition', [[2500, '+2'], [800, '+2']]],
  ]
  for (const [categoryId, solves] of drills) {
    await controller.beginSession({ name: '', categoryId, caseIds: ['oll:26', 'oll:27'] })
    for (const [rawMs, penalty] of solves) {
      await vi.waitFor(() => expect(controller.getSnapshot().setup).not.toBeNull())
      expect(controller.beginAttempt()).toBe(true)
      now += 5000
      controller.completeAttempt(rawMs)
      now += 1000
      if (penalty !== 'none') expect(controller.correctResult(controller.getSnapshot().data!.attempts.at(-1)!.id, penalty)).toBe(true)
    }
    if (end || categoryId === 'oll:execution') {
      now += 1000
      const visitId = controller.getSnapshot().data!.activeVisitId!
      controller.endSession()
      controller.closeSessionReport(visitId)
    }
  }
  return { controller, storage }
}

afterEach(() => { vi.restoreAllMocks() })

function attempt(id: string, rawMs: number, penalty: Penalty = 'none', recognition = false): TrainingAttempt {
  const created = createTrainingAttempt({ id, rawMs, setup: setup('oll', recognition ? 'recognition' : 'execution'),
    calibration: recognition ? calibration() : null, visitId: 'v', createdAt: NOW })
  return penalty === 'none' ? created : correctTrainingResult(created, penalty, NOW + 1)
}
const execution = { categoryId: 'oll:execution' as const }
const recognition = { categoryId: 'oll:recognition' as const }

describe('the time a +2 counts for', () => {
  it('adds two seconds and keeps the measured time', () => {
    const plusTwo = attempt('a', 1230, '+2')
    expect(plusTwo).toMatchObject({ rawMs: 1230, result: { status: 'valid', penalty: '+2' }, resultCorrectedAt: NOW + 1 })
    expect([trainingOutcome(plusTwo), trainingPenalty(plusTwo), trainingAttemptMs(plusTwo)]).toEqual(['success', '+2', 3230])
    expect(trainingResultLabel(plusTwo)).toBe('3.23 (+2)')
    expect(trainingResultLabel(attempt('b', 1230))).toBe('1.23')
    expect(trainingResultLabel(attempt('c', 1230, 'dnf'))).toBe('DNF')
  })

  it('counts in means, bests, averages and the daily mix', () => {
    const times = [attempt('1', 1000, '+2'), attempt('2', 2000), attempt('3', 4000)]
    expect(trainingStatistics(times, execution)).toMatchObject({ totalAttempts: 3, successfulAttempts: 3, dnfAttempts: 0, raw: { meanMs: 3000, bestMs: 2000 } })
    expect(trainingTimingWindows(times, 1, 0, 'raw').best).toMatchObject({ end: 2, result: { ms: 2000 } })
    expect(trainingRollingAverage(times, execution, 3, 0)).toMatchObject({ status: 'value', ms: 3000 })
    // Only the +2 makes this case the slower one.
    const slow = ['a', 'b', 'c', 'd', 'e'].map(id => attempt(id, 1000, '+2'))
    const quick = ['f', 'g', 'h', 'i', 'j'].map(id => ({ ...attempt(id, 2000), caseId: 'oll:26' as const }))
    expect(pickWeakCases(['oll:26', 'oll:27'], [], [...slow, ...quick])[0]).toBe('oll:27')
  })

  it('counts in the estimated series without changing the stored estimate', () => {
    const plusTwo = attempt('a', 2500, '+2', true)
    expect(plusTwo.estimatedRecognitionExecutionMs).toBe(1600)
    expect(trainingStatistics([plusTwo], recognition).estimated).toMatchObject({ count: 1, meanMs: 3600 })
    expect(trainingResultLabel(plusTwo, 'estimated')).toBe('3.60 (+2)')
    // Removing it brings back exactly what was there.
    const removed = correctTrainingResult(plusTwo, 'none', NOW + 2)
    expect(removed).toEqual({ ...attempt('a', 2500, 'none', true), resultCorrectedAt: NOW + 2 })
  })

  it('keeps the rule that a DNF drops the estimate for good', () => {
    const dnf = correctTrainingResult(attempt('a', 2500, '+2', true), 'dnf', NOW + 2)
    expect(dnf).toMatchObject({ estimatedRecognitionExecutionMs: null, estimateUnavailableReason: 'dnf' })
    expect(correctTrainingResult(dnf, '+2', NOW + 3)).toMatchObject({ estimatedRecognitionExecutionMs: null, estimateUnavailableReason: 'not-recorded' })
  })

  it('leaves a +2 from before the current rules uncounted and unchangeable', () => {
    const { rulesVersion: _rules, ...old } = attempt('a', 1000)
    const legacy: TrainingAttempt = { ...old, result: { status: 'valid', penalty: '+2' } }
    expect([trainingOutcome(legacy), trainingPenalty(legacy)]).toEqual(['unsupported', null])
    expect(() => correctTrainingResult(legacy, 'none', NOW + 1)).toThrow()
    expect(() => correctTrainingResult(old, '+2', NOW + 1)).toThrow()
  })
})

describe('saving a +2', () => {
  it('records exactly the frozen history, and reports it', async () => {
    const { controller, storage } = await practice()
    const raw = storage.values.get(TRAINING_STORAGE_KEY)!
    if (!existsSync(PATH)) writeFileSync(PATH, `${JSON.stringify(JSON.parse(raw), null, 2)}\n`)
    expect(JSON.parse(raw)).toEqual(JSON.parse(readFileSync(PATH, 'utf8')))
    const data = controller.getSnapshot().data!
    const report = calculateTrainingReport(data, data.visits[0]!.id).categories![0]!
    expect(report.statistics).toMatchObject({ successfulAttempts: 2, dnfAttempts: 1, raw: { meanMs: 2500.25 } })
    expect(report.points.map(point => [point.measuredMs, point.plusTwo])).toEqual([[1000, false], [4000.5, true], [null, false]])
    const estimated = calculateTrainingReport(data, data.visits[1]!.id, NOW + 1e6).categories![0]!
    // The second one is faster than the calibration, which a +2 does not hide.
    expect(estimated.points.map(point => point.combinedMs)).toEqual([3600, null])
  })

  it('can be taken back or changed until the session ends', async () => {
    const { controller, storage } = await practice(false)
    const [first, , , last] = controller.getSnapshot().data!.attempts
    const stored = () => deserializeTrainingData(storage.values.get(TRAINING_STORAGE_KEY)!).attempts
    expect(controller.correctResult(last!.id, 'none')).toBe(true)
    expect(stored()[3]).toMatchObject({ result: { penalty: 'none' }, estimatedRecognitionExecutionMs: 1600 })
    expect(controller.correctResult(last!.id, 'dnf')).toBe(true)
    expect(controller.correctResult(last!.id, '+2')).toBe(true)
    expect(stored()[3]).toMatchObject({ rawMs: 2500, result: { penalty: '+2' }, estimatedRecognitionExecutionMs: null })
    expect(controller.correctResult(first!.id, '+2')).toBeUndefined()
    expect(stored()[0]!.result).toEqual({ status: 'valid', penalty: 'none' })
  })

  it('round-trips the store and a native backup', () => {
    const data = deserializeTrainingData(readFileSync(PATH, 'utf8'))
    expect(deserializeTrainingData(serializeTrainingData(data))).toEqual(data)
    const section = parseTrainingBackupSection(JSON.parse(JSON.stringify(createTrainingBackupSection(data))))
    expect(section).toMatchObject({ ok: true })
  })

  it('keeps a +2 and a solve added in another tab', () => {
    const base = deserializeTrainingData(readFileSync(PATH, 'utf8'))
    const index = base.attempts.length - 1
    const change = (at: number, penalty: Penalty): TrainingData => ({ ...base, attempts: base.attempts.map((item, i) => i === at ? correctTrainingResult(item, penalty, NOW + 1e6) : item) })
    const merged = trainingChanges(base, change(index, 'none'), change(index - 1, 'none'))
    expect(merged.attempts.slice(-2).map(trainingPenalty)).toEqual(['none', 'none'])
    expect(merged.recognitionCounts).toEqual(base.recognitionCounts)
  })

  const silent: [string, (item: Record<string, unknown>) => void][] = [
    ['a change without a correction time', item => { item.result = { status: 'valid', penalty: 'none' }; delete item.resultCorrectedAt }],
    ['another measured time', item => { item.rawMs = 2600; item.estimatedRecognitionExecutionMs = 1700; item.resultCorrectedAt = NOW + 1e6 }],
    ['an estimate that includes the +2', item => { item.estimatedRecognitionExecutionMs = 3600; item.resultCorrectedAt = NOW + 1e6 }],
    ['an estimate dropped under a +2', item => { item.estimatedRecognitionExecutionMs = null; item.resultCorrectedAt = NOW + 1e6 }],
  ]
  it.each(silent)('refuses to save %s', async (_name, damage) => {
    const { storage } = await practice(false)
    const raw = storage.values.get(TRAINING_STORAGE_KEY)!
    storage.setItem.mockClear()
    const next = JSON.parse(raw)
    damage(next.attempts[3])
    expect(saveTraining(next, raw, storage)).toMatchObject({ ok: false })
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it.each([
    ['an unknown penalty', { status: 'valid', penalty: '+4' }],
    ['an invalid result under the current rules', { status: 'invalid', reason: 'x' }],
  ])('refuses to load %s and keeps the bytes', (_name, result) => {
    const data = JSON.parse(readFileSync(PATH, 'utf8'))
    data.attempts[1].result = result
    const raw = JSON.stringify(data)
    const storage = memory(raw)
    expect(loadTraining(storage)).toMatchObject({ ok: false })
    expect(storage.values.get(TRAINING_STORAGE_KEY)).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
