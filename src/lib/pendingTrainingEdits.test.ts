import { afterEach, describe, expect, it, vi } from 'vitest'
import fixture from '../../tests/fixtures/storage/pending-edits-v1-training-records.json'
import { applyPendingEdits, createPendingEditLog, PENDING_EDITS_PREFIX as PREFIX } from './pendingEdits'
import { getApplicationRepository, installApplicationRepository } from './repository/authority'
import { createMemoryIdb } from './repository/memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from './repository/repository'
import { recognitionCount } from './training/calibration'
import { TrainingController } from './training/controller'
import { applyPendingTrainingAttempts, PENDING_TRAINING_ATTEMPT_PREFIX } from './training/pendingAttempts'
import { calibration, NOW, setup } from './training/persistenceFixtures.test-support'
import { appendTrainingAttempt, correctTrainingResult, createTrainingAttempt, createTrainingVisit } from './training/records'
import { createEmptyTrainingData, serializeTrainingData } from './training/storage'
import type { TrainingData, TrainingMode } from './training/types'
import { browserTrainingDeletionLedger } from './trainingDeletion'

afterEach(() => {
  vi.restoreAllMocks()
  installApplicationRepository(null)
  localStorage.clear()
})

function history(mode: TrainingMode = 'execution', count = 3): TrainingData {
  const visit = createTrainingVisit(`oll:${mode}`, NOW, 'visit')
  const empty: TrainingData = { ...createEmptyTrainingData(), activeVisitId: visit.id, visits: [visit],
    calibrations: mode === 'recognition' ? [calibration()] : [] }
  return Array.from({ length: count }, (_, index) => createTrainingAttempt({ id: `a${index}`, setup: setup('oll', mode), visitId: 'visit',
    rawMs: 2300 + index, createdAt: NOW + 200 + index, algorithmTracking: false,
    calibration: mode === 'recognition' ? calibration() : null })).reduce(appendTrainingAttempt, empty)
}

async function start(data = history()) {
  const db = createMemoryIdb()
  const first = await openLocalRepository(db)
  if (first.status !== 'needs-migration') throw Error('expected new database')
  expect((await migrateLocalStorageInto(first.database, localStorage)).ok).toBe(true)
  const open = async () => {
    // Let a held save start first, or it would run for real on the next repository.
    await new Promise(resolve => setTimeout(resolve))
    installApplicationRepository(null)
    expect((await openLocalRepository(db)).status).toBe('active')
    return getApplicationRepository()!
  }
  const repository = await open()
  expect(await repository.persistTraining(data, serializeTrainingData(data))).toBe(true)
  const stored = async () => {
    const loaded = (await open()).readTrainingLoad()
    if (!loaded.ok) throw Error(loaded.error)
    return loaded.data
  }
  const restart = async () => {
    await open()
    vi.restoreAllMocks()
    await applyPendingEdits()
    await applyPendingTrainingAttempts()
    return stored()
  }
  const controller = new TrainingController({ now: () => NOW + 5000, generate: async () => setup('oll', 'execution') })
  const hold = () => vi.spyOn(repository, 'persistTraining').mockImplementation(() => new Promise<never>(() => {}))
  return { repository, open, stored, restart, controller, hold, shown: () => controller.getSnapshot().data! }
}

const copies = () => Object.keys(localStorage).filter(key => key.startsWith(PREFIX) || key.startsWith(PENDING_TRAINING_ATTEMPT_PREFIX))

describe('recovery copies of Training records', () => {
  it('recovers corrected results, including one changed twice', async () => {
    const { controller, hold, shown, stored, restart } = await start()
    hold()
    void controller.correctResult('a0', 'dnf')
    void controller.correctResult('a1', 'dnf')
    void controller.correctResult('a1', 'success')
    expect((await stored()).attempts.map(attempt => attempt.resultCorrectedAt)).toEqual([undefined, undefined, undefined])
    const next = await restart()
    expect(next).toEqual(shown())
    expect(next.attempts.map(attempt => attempt.result)).toEqual([
      { status: 'valid', penalty: 'dnf' }, { status: 'valid', penalty: 'none' }, { status: 'valid', penalty: 'none' }])
    expect(copies()).toEqual([])
    expect(await restart()).toEqual(next)
  })

  it('never applies a correction over a newer one', async () => {
    const { controller, hold, restart, open, stored } = await start()
    hold()
    void controller.correctResult('a0', 'dnf')
    const before = await stored()
    // Marked DNF and successful again elsewhere: the result looks unchanged.
    const newer = correctTrainingResult(correctTrainingResult(before.attempts[0]!, 'dnf', NOW + 6000), 'success', NOW + 7000)
    const data = { ...before, attempts: [newer, ...before.attempts.slice(1)] }
    expect(await (await open()).persistTraining(data, serializeTrainingData(data))).toBe(true)
    expect((await restart()).attempts[0]).toEqual(newer)
    expect(copies()).toEqual([])
  })

  it('recovers a correction of an attempt that is not saved yet either', async () => {
    const { controller, hold, shown, restart } = await start()
    await controller.selectCategory('oll:execution')
    hold()
    expect(controller.beginAttempt()).toBe(true)
    void controller.completeAttempt(1800)
    void controller.correctResult(shown().attempts.at(-1)!.id, 'dnf')
    const next = await restart()
    expect(next.attempts).toEqual(shown().attempts)
    expect(next.attempts.at(-1)).toMatchObject({ rawMs: 1800, result: { penalty: 'dnf' } })
    expect(copies()).toEqual([])
  })

  it.each(['execution', 'recognition'] as const)('recovers an Undo of a deleted %s attempt in its old place, counted once', async (mode) => {
    const data = history(mode)
    const { controller, hold, stored, restart, repository } = await start(data)
    let undo: (() => unknown) | undefined
    await controller.deleteAttempt('a1', token => { undo = () => controller.undoDeleteAttempt(token) })
    expect((await stored()).attempts.map(attempt => attempt.id)).toEqual(['a0', 'a2'])
    installApplicationRepository(repository)
    hold()
    void undo!()
    const next = await restart()
    expect(next.attempts).toEqual(data.attempts)
    expect(next.visits[0]!.attemptIds).toEqual(['a0', 'a1', 'a2'])
    expect(recognitionCount(next, 'oll')).toBe(recognitionCount(data, 'oll'))
    expect(copies()).toEqual([])
  })

  it('recovers an Undo when the browser rejects its save because the page is left', async () => {
    const { controller, restart, repository, shown } = await start()
    await controller.savePreset('Mine')
    const preset = shown().presets[0]!
    let undo: (() => unknown) | undefined
    expect(await controller.deletePreset(preset.id)).toEqual(preset)
    await controller.deleteAttempt('a1', token => { undo = () => controller.undoDeleteAttempt(token) })
    vi.spyOn(repository, 'persistTraining').mockResolvedValue(false)
    const undone = [undo!(), controller.restorePreset(preset)]
    window.dispatchEvent(new Event('pagehide'))
    // Leaving also saves the practice time, before the saves above are rejected.
    void controller.correctResult('a0', 'dnf')
    await Promise.all(undone)
    window.dispatchEvent(new Event('pageshow'))
    const next = await restart()
    expect(next.attempts.map(attempt => attempt.id)).toEqual(['a0', 'a1', 'a2'])
    expect(next.attempts[0]!.result).toMatchObject({ penalty: 'dnf' })
    expect(next.presets).toEqual([preset])
    expect(copies()).toEqual([])
  })

  it('keeps the deletion when the save of an Undo fails', async () => {
    const { controller, restart, repository } = await start()
    let undo: (() => unknown) | undefined
    await controller.deleteAttempt('a1', token => { undo = () => controller.undoDeleteAttempt(token) })
    vi.spyOn(repository, 'persistTraining').mockResolvedValue(false)
    expect(await undo!()).toBe(false)
    expect((await restart()).attempts.map(attempt => attempt.id)).toEqual(['a0', 'a2'])
    expect(copies()).toEqual([])
  })

  it('saves another change made before an Undo is saved', async () => {
    const { controller, stored, shown } = await start()
    let undo: (() => unknown) | undefined
    await controller.deleteAttempt('a1', token => { undo = () => controller.undoDeleteAttempt(token) })
    const undone = undo!()
    const corrected = controller.correctResult('a0', 'dnf')
    expect(await Promise.all([undone, corrected])).toEqual([true, true])
    expect(controller.getSnapshot()).toMatchObject({ pendingSave: false, error: null })
    expect((await stored()).attempts).toEqual(shown().attempts)
    expect(shown().attempts.map(attempt => attempt.id)).toEqual(['a0', 'a1', 'a2'])
  })

  it('does not bring back an attempt that was deleted again', async () => {
    const { controller, hold, restart, repository, shown } = await start()
    let undo: (() => unknown) | undefined
    await controller.deleteAttempt('a1', token => { undo = () => controller.undoDeleteAttempt(token) })
    installApplicationRepository(repository)
    hold()
    void undo!()
    expect(browserTrainingDeletionLedger.recordAttemptDeletion(shown().attempts[1]!)).toBe(true)
    expect((await restart()).attempts.map(attempt => attempt.id)).toEqual(['a0', 'a2'])
    expect(copies()).toEqual([])
  })

  it('lets the first tab finish its Undo after another tab replayed it', async () => {
    const { controller, open, repository, stored } = await start(history('recognition'))
    let undo: (() => unknown) | undefined
    await controller.deleteAttempt('a1', token => { undo = () => controller.undoDeleteAttempt(token) })
    installApplicationRepository(repository)
    const save = repository.persistTraining.bind(repository)
    let finish!: () => void
    vi.spyOn(repository, 'persistTraining').mockImplementation(async (...args) => {
      await new Promise<void>(resolve => { finish = resolve })
      return save(...args)
    })
    const saved = undo!()
    await vi.waitFor(() => expect(finish).toBeDefined())
    await open()
    await applyPendingEdits()
    expect((await stored()).attempts).toHaveLength(3)
    installApplicationRepository(repository)
    finish()
    expect(await saved).toBe(true)
    const next = await stored()
    expect(next.attempts.map(attempt => attempt.id)).toEqual(['a0', 'a1', 'a2'])
    expect(recognitionCount(next, 'oll')).toBe(3)
  })

  it('recovers a finished calibration', async () => {
    const { controller, hold, shown, restart } = await start(history('execution', 0))
    await controller.selectCategory('oll:recognition')
    expect(controller.getSnapshot().calibration).not.toBeNull()
    hold()
    for (let sample = 0; sample < 7; sample++) {
      expect(controller.beginAttempt()).toBe(true)
      controller.completeAttempt(500 + sample)
      controller.acceptSample()
    }
    const calibrations = shown().calibrations
    expect(calibrations).toHaveLength(1)
    expect((await restart()).calibrations).toEqual(calibrations)
    expect(copies()).toEqual([])
  })

  it('recovers saved, edited and restored presets', async () => {
    const { controller, hold, shown, restart, repository, stored } = await start()
    controller.savePreset('First')
    await vi.waitFor(async () => { expect((await stored()).presets).toHaveLength(1) })
    installApplicationRepository(repository)
    const first = shown().presets[0]!
    controller.savePreset('Removed')
    const removed = shown().presets[1]!
    expect(await controller.deletePreset(removed.id)).toEqual(removed)
    hold()
    void controller.restorePreset(removed)
    controller.savePreset('Renamed', first.id, { setId: 'oll', caseIds: ['oll:27'], includeSetupMoves: true })
    controller.savePreset('New')
    const next = await restart()
    const byId = (data: TrainingData) => [...data.presets].sort((a, b) => a.id.localeCompare(b.id))
    expect(byId(next)).toEqual(byId(shown()))
    expect(next.presets.map(preset => preset.name).sort()).toEqual(['New', 'Removed', 'Renamed'])
    expect(next.preferences).toEqual(shown().preferences)
    expect(copies()).toEqual([])
  })

  it('applies the other edits when one no longer fits', async () => {
    const { stored, restart, shown } = await start()
    const data = shown()
    createPendingEditLog('training').record(data, { ...data, preferences: { ...data.preferences, selectedSetId: 'pll',
      sets: { ...data.preferences.sets, oll: { ...data.preferences.sets.oll, selectedPresetId: 'gone' } } },
      calibrations: [{ ...calibration(), medianMs: 1 }], attempts: [correctTrainingResult(data.attempts[0]!, 'dnf', NOW + 6000), ...data.attempts.slice(1)] })
    const next = await restart()
    expect(next).toEqual({ ...data, preferences: { ...data.preferences, selectedSetId: 'pll' }, attempts: next.attempts })
    expect(next.attempts[0]!.result).toEqual({ status: 'valid', penalty: 'dnf' })
    expect(copies()).toEqual([])
    expect(await stored()).toEqual(next)
  })

  it('reads the frozen version 1 records', async () => {
    const { restart } = await start()
    localStorage.setItem(`${PREFIX}training:frozen`, JSON.stringify(fixture))
    const next = await restart()
    expect(next.attempts.map(attempt => attempt.id)).toEqual(['fixture-restored', 'a0', 'a1', 'a2'])
    expect(next.attempts[1]).toMatchObject({ result: { penalty: 'dnf' }, resultCorrectedAt: NOW + 5000 })
    expect(next.presets).toEqual([expect.objectContaining({ id: 'fixture-preset', name: 'Renamed before reload' })])
    expect(next.calibrations).toEqual([expect.objectContaining({ id: 'fixture-calibration' })])
    expect(copies()).toEqual([])
  })

  it('keeps the copy when the write fails or the deletion record is damaged', async () => {
    const { controller, hold, open, shown, restart } = await start()
    hold()
    void controller.correctResult('a0', 'dnf')
    vi.spyOn(await open(), 'saveTrainingIfRevision').mockResolvedValue(false)
    await applyPendingEdits()
    expect(copies()).toHaveLength(1)
    expect((await restart()).attempts).toEqual(shown().attempts)
  })
})
