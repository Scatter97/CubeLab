import { afterEach, describe, expect, it, vi } from 'vitest'
import fixture from '../../../tests/fixtures/storage/training-pending-attempt-v1.json'
import { createRecoveryPackage } from '../recoveryPackage'
import { getApplicationRepository, installApplicationRepository } from '../repository/authority'
import { createMemoryIdb } from '../repository/memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from '../repository/repository'
import { browserTrainingDeletionLedger, TRAINING_DELETIONS_KEY } from '../trainingDeletion'
import { recognitionCount } from './calibration'
import { TrainingController } from './controller'
import { applyPendingTrainingAttempts, bufferTrainingAttempt, PENDING_TRAINING_ATTEMPT_PREFIX as PREFIX } from './pendingAttempts'
import { calibration, NOW, setup } from './persistenceFixtures.test-support'
import { appendTrainingAttempt, createTrainingAttempt, createTrainingVisit, finishTrainingVisit } from './records'
import { createEmptyTrainingData, serializeTrainingData } from './storage'
import type { TrainingAttempt, TrainingData, TrainingMode } from './types'

afterEach(() => {
  vi.restoreAllMocks()
  installApplicationRepository(null)
  localStorage.clear()
})

function history(mode: TrainingMode = 'execution'): TrainingData {
  const visit = createTrainingVisit(`oll:${mode}`, NOW, 'visit')
  return { ...createEmptyTrainingData(), activeVisitId: visit.id, visits: [visit],
    calibrations: mode === 'recognition' ? [calibration()] : [] }
}

const attempt = (id: string, at = 200, mode: TrainingMode = 'execution') => createTrainingAttempt({
  id, setup: setup('oll', mode), visitId: 'visit', rawMs: 2300, createdAt: NOW + at, algorithmTracking: false,
  calibration: mode === 'recognition' ? calibration() : null,
})

async function start(data = history()) {
  const db = createMemoryIdb()
  const first = await openLocalRepository(db)
  if (first.status !== 'needs-migration') throw Error('expected new database')
  expect((await migrateLocalStorageInto(first.database, localStorage)).ok).toBe(true)
  const open = async () => {
    installApplicationRepository(null)
    expect((await openLocalRepository(db)).status).toBe('active')
    return getApplicationRepository()!
  }
  expect(await (await open()).persistTraining(data, serializeTrainingData(data))).toBe(true)
  const stored = async () => {
    const loaded = (await open()).readTrainingLoad()
    if (!loaded.ok) throw Error(loaded.error)
    return loaded.data
  }
  return { open, stored }
}

const copies = () => Object.keys(localStorage).filter(key => key.startsWith(PREFIX))
const add = (data: TrainingData, ...attempts: TrainingAttempt[]) => attempts.reduce(appendTrainingAttempt, data)

describe('recovery copies of Training attempts', () => {
  it('recovers an attempt whose save never finished, and uses the copy once', async () => {
    const { open, stored } = await start()
    const repository = await open()
    const controller = new TrainingController({ now: () => NOW + 500, generate: async () => setup('oll', 'execution') })
    await controller.selectCategory('oll:execution')
    vi.spyOn(repository, 'persistTraining').mockReturnValue(new Promise(() => {}))
    expect(controller.beginAttempt()).toBe(true)
    void controller.completeAttempt(1800)
    const shown = controller.getSnapshot().data!.attempts
    expect(shown).toHaveLength(1)
    expect((await stored()).attempts).toEqual([])

    await applyPendingTrainingAttempts()
    expect(copies()).toEqual([])
    const recovered = await stored()
    expect(recovered.attempts).toEqual(shown)
    expect(recovered.visits[0]).toMatchObject({ attemptIds: [shown[0]!.id], endedAt: null })
    await applyPendingTrainingAttempts()
    expect(await stored()).toEqual(recovered)
  })

  it('drops the copy once the attempt is saved', async () => {
    const { open, stored } = await start()
    await open()
    const controller = new TrainingController({ now: () => NOW + 500, generate: async () => setup('oll', 'execution') })
    await controller.selectCategory('oll:execution')
    expect(controller.beginAttempt()).toBe(true)
    const saved = controller.completeAttempt(1800)
    expect(copies()).toHaveLength(1)
    expect(await saved).toBe('saved')
    expect(copies()).toEqual([])
    expect((await stored()).attempts).toHaveLength(1)
  })

  it('keeps the copy of an attempt whose save failed', async () => {
    const { open, stored } = await start()
    const repository = await open()
    const controller = new TrainingController({ now: () => NOW + 500, generate: async () => setup('oll', 'execution') })
    await controller.selectCategory('oll:execution')
    vi.spyOn(repository, 'persistTraining').mockResolvedValue(false)
    expect(controller.beginAttempt()).toBe(true)
    expect(await controller.completeAttempt(1800)).toBe('unsaved')
    expect(copies()).toHaveLength(1)
    await open()
    await applyPendingTrainingAttempts()
    expect((await stored()).attempts).toHaveLength(1)
  })

  it('replays several attempts in order and reads the frozen version 1 record', async () => {
    const { stored } = await start()
    bufferTrainingAttempt(attempt('later', 900))
    localStorage.setItem(PREFIX + fixture.attempt.id, JSON.stringify(fixture))
    await applyPendingTrainingAttempts()
    const data = await stored()
    expect(data.attempts.map(item => item.id)).toEqual(['pending-attempt', 'later'])
    expect(data.attempts[0]).toEqual(fixture.attempt)
    expect(data.visits[0]!.lifecycle!.lastActivityAt).toBe(NOW + 900)
  })

  it('does not bring back a deleted attempt, but does after its deletion was revoked', async () => {
    const { stored } = await start()
    browserTrainingDeletionLedger.recordAttemptDeletion(attempt('gone'))
    bufferTrainingAttempt(attempt('gone'))
    await applyPendingTrainingAttempts()
    expect((await stored()).attempts).toEqual([])
    expect(copies()).toEqual([])

    browserTrainingDeletionLedger.recordAttemptDeletion(attempt('kept'))
    browserTrainingDeletionLedger.revokeAttemptDeletion('kept')
    bufferTrainingAttempt(attempt('kept'))
    await applyPendingTrainingAttempts()
    expect((await stored()).attempts.map(item => item.id)).toEqual(['kept'])
  })

  it('changes nothing for a copy that no longer fits, is damaged or comes from a newer version', async () => {
    const ended = finishTrainingVisit(history(), 'visit', NOW + 100)
    const { stored } = await start(ended)
    bufferTrainingAttempt(attempt('orphan'))
    localStorage.setItem(PREFIX + 'damaged', '{"version":1,"attempt":{')
    localStorage.setItem(PREFIX + 'future', JSON.stringify({ ...fixture, version: 2 }))
    const before = { ...localStorage }
    await applyPendingTrainingAttempts()
    expect(await stored()).toEqual(ended)
    expect({ ...localStorage }).toEqual(before)
  })

  it('keeps the copy when the deletion record is damaged or the write fails', async () => {
    const { open, stored } = await start()
    bufferTrainingAttempt(attempt('waiting'))
    localStorage.setItem(TRAINING_DELETIONS_KEY, '{broken')
    await applyPendingTrainingAttempts()
    expect((await stored()).attempts).toEqual([])
    localStorage.removeItem(TRAINING_DELETIONS_KEY)

    vi.spyOn(await open(), 'saveTrainingIfRevision').mockResolvedValue(false)
    await applyPendingTrainingAttempts()
    expect(copies()).toEqual([PREFIX + 'waiting'])
    await open()
    await applyPendingTrainingAttempts()
    expect((await stored()).attempts.map(item => item.id)).toEqual(['waiting'])
  })

  it('still records the attempt when the copy cannot be written', async () => {
    const { open, stored } = await start()
    await open()
    const controller = new TrainingController({ now: () => NOW + 500, generate: async () => setup('oll', 'execution') })
    await controller.selectCategory('oll:execution')
    const original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith(PREFIX)) throw new DOMException('full', 'QuotaExceededError')
      original.call(this, key, value)
    })
    expect(controller.beginAttempt()).toBe(true)
    expect(await controller.completeAttempt(1800)).toBe('saved')
    expect((await stored()).attempts).toHaveLength(1)
  })

  it('counts an attempt once when this tab replays it before the other tab saves it', async () => {
    const data = history('recognition')
    const { open, stored } = await start(data)
    const first = await open()
    const own = attempt('shared', 200, 'recognition')
    const next = add(data, own)
    bufferTrainingAttempt(own)
    await open()
    await applyPendingTrainingAttempts()
    expect(await first.persistTraining(next, serializeTrainingData(next), data)).toBe(true)
    const saved = await stored()
    expect(saved.attempts).toEqual([own])
    expect(recognitionCount(saved, 'oll')).toBe(1)
  })

  it('reads everything again when the other tab saves while the replay waits', async () => {
    const data = history('recognition')
    const { open, stored } = await start(data)
    const first = await open()
    const second = await open()
    const own = attempt('shared', 200, 'recognition')
    const next = add(data, own, attempt('newer', 300, 'recognition'))
    bufferTrainingAttempt(own)
    const save = second.saveTrainingIfRevision.bind(second)
    vi.spyOn(second, 'saveTrainingIfRevision').mockImplementationOnce(async (...args) => {
      expect(await first.persistTraining(next, serializeTrainingData(next), data)).toBe(true)
      return save(...args)
    })
    await applyPendingTrainingAttempts()
    const saved = await stored()
    expect(saved.attempts.map(item => item.id)).toEqual(['shared', 'newer'])
    expect(recognitionCount(saved, 'oll')).toBe(2)
    expect(copies()).toEqual([])
  })

  it('is part of the emergency recovery package', async () => {
    bufferTrainingAttempt(attempt('exported'))
    const result = createRecoveryPackage(localStorage)
    expect(result.records.find(record => record.key === PREFIX + 'exported')).toMatchObject({ present: true, sourceVersion: 1 })
  })
})
