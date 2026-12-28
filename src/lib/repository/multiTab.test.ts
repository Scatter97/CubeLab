import { afterEach, expect, it, vi } from 'vitest'
import { addSolve, removeSolve, setSolveComment, setSolvePenalty } from '../sessions'
import { getApplicationRepository, installApplicationRepository } from './authority'
import { createMemoryIdb } from './memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from './repository'
import { readStoreValue, writeRepositoryRecords } from './idb'
import revision from '../../../tests/fixtures/storage/tab-revision-v1.json'

afterEach(() => installApplicationRepository(null))

async function setup() {
  const db = createMemoryIdb()
  const first = await openLocalRepository(db)
  if (first.status !== 'needs-migration') throw Error('expected new database')
  expect((await migrateLocalStorageInto(first.database, localStorage)).ok).toBe(true)
  const open = async () => {
    installApplicationRepository(null)
    expect((await openLocalRepository(db)).status).toBe('active')
    return getApplicationRepository()!
  }
  return { open, database: first.database, db }
}

const append = (data: Parameters<typeof addSolve>[0], id: string) =>
  addSolve(data, { id, event: '333', rawMs: 12345, createdAt: Date.now(),
    penalty: 'none', scramble: 'R U', comment: '' })

it('rebases stale saves, persists the revision and never loses an append', async () => {
  const { open, database } = await setup()
  const a = await open()
  const b = await open()
  expect(await a.saveSessions(append(a.getSessionsData(), 'A'))).toBe(true)
  expect(await readStoreValue(database, 'meta', 'tabRevision')).toEqual(revision)
  expect(await b.saveSessions(append(b.getSessionsData(), 'B'))).toBe(true)
  const fresh = await open()
  expect(fresh.contentRevision()).toBe(2)
  expect(fresh.getSessionsData().sessions[0]!.solves.map(s => s.id).sort()).toEqual(['A','B'])
})

it('applies only edited fields, honors commit order and leaves deleted solves deleted', async () => {
  const { open } = await setup()
  const a = await open()
  await a.saveSessions(append(a.getSessionsData(), 'one'))
  const b = await open()
  const c = await open()
  await a.saveSessions(setSolveComment(a.getSessionsData(), 'one', 'first', 200))
  await b.saveSessions(setSolvePenalty(b.getSessionsData(), 'one', '+2'))
  await c.saveSessions(setSolveComment(c.getSessionsData(), 'one', 'last', 100))
  const fresh = await open()
  expect(fresh.getSessionsData().sessions[0]!.solves[0]).toMatchObject({ comment: 'last', penalty: '+2' })
  await fresh.saveSessions(removeSolve(fresh.getSessionsData(), 'one')!.data)
  await b.saveSessions(setSolvePenalty(b.getSessionsData(), 'one', 'dnf'))
  expect((await open()).getSessionsData().sessions[0]!.solves).toHaveLength(0)
})

it('rejects unknown metadata without rewriting it', async () => {
  const { db, database, open } = await setup()
  const a = await open()
  const value = { version: 2, revision: 100 }
  await writeRepositoryRecords(database, [{ store: 'meta', type: 'put', key: 'tabRevision', value }])
  expect(await a.saveSessions(append(a.getSessionsData(), 'never'))).toBe(false)
  expect((await openLocalRepository(db)).status).toBe('blocked')
  expect(await readStoreValue(database, 'meta', 'tabRevision')).toEqual(value)
})

it.each([[2,1000], [5,45]])('keeps concurrent appends across %i writers and block boundaries', async (count, solves) => {
  const { open } = await setup()
  const tabs = []
  for (let i = 0; i < count!; ++i) tabs.push(await open())
  for (let n = 0; n < solves!; ++n) {
    const saved = await Promise.all(tabs.map((tab, i) => tab.saveSessions(append(tab.getSessionsData(), n + '-' + i))))
    expect(saved.every(Boolean)).toBe(true)
  }
  const records = (await open()).getSessionsData().sessions[0]!.solves
  expect(records).toHaveLength(count! * solves!)
  expect(new Set(records.map(s => s.id)).size).toBe(count! * solves!)
}, 180000)

it('combines changes to separate settings', async () => {
  const { open } = await setup()
  const a = await open()
  const b = await open()
  const base = a.settingsSnapshot()
  if (!base.ok) throw Error()
  await a.saveSettings({ ...base.settings, theme: 'dark' })
  await b.saveSettings({ ...base.settings, inspectionEnabled: !base.settings.inspectionEnabled })
  expect((await open()).settingsSnapshot()).toMatchObject({ settings: { theme: 'dark',
    inspectionEnabled: !base.settings.inspectionEnabled } })
})

it('preserves distinct Training attempts and visit references', async () => {
  const { open } = await setup()
  const { createTrainingAttempt, createTrainingVisit, appendTrainingAttempt } = await import('../training/records')
  const { NOW, setup: makeSetup } = await import('../training/persistenceFixtures.test-support')
  const { createEmptyTrainingData, serializeTrainingData } = await import('../training/storage')
  const visit = createTrainingVisit('oll:execution', NOW, 'visit')
  const data = { ...createEmptyTrainingData(), activeVisitId: visit.id, visits: [visit] }
  const first = await open()
  await first.persistTraining(data, serializeTrainingData(data))
  const a = await open()
  const b = await open()
  for (const repo of [a,b]) {
    const attempt = createTrainingAttempt({ setup: makeSetup('oll','execution'), visitId: visit.id,
      rawMs: 2300, createdAt: NOW + 200 })
    const next = appendTrainingAttempt(data, attempt)
    expect(await repo.persistTraining(next, serializeTrainingData(next))).toBe(true)
  }
  const loaded = (await open()).readTrainingLoad()
  if (!loaded.ok) throw Error()
  expect(loaded.data.attempts).toHaveLength(2)
  expect(loaded.data.visits[0]!.attemptIds).toEqual(loaded.data.attempts.map(a => a.id))
})

it('keeps Training bytes changed without a revision and refuses the stale save', async () => {
  const { open, database } = await setup()
  const { createTrainingVisit } = await import('../training/records')
  const { NOW } = await import('../training/persistenceFixtures.test-support')
  const { createEmptyTrainingData, serializeTrainingData } = await import('../training/storage')
  const { TrainingController } = await import('../training/controller')
  const visit = createTrainingVisit('oll:execution', NOW, 'visit')
  const data = { ...createEmptyTrainingData(), activeVisitId: visit.id, visits: [visit] }
  const repo = await open()
  expect(await repo.persistTraining(data, serializeTrainingData(data))).toBe(true)
  const controller = new TrainingController()
  const stored = await readStoreValue(database, 'trainingMeta', 'current') as { canonicalRaw: string }
  const external = { ...stored, canonicalRaw: JSON.stringify({ ...data,
    preferences: { ...data.preferences, reportSettings: { external: 'retained' } } }) }
  await writeRepositoryRecords(database, [{ store: 'trainingMeta', type: 'put', key: 'current', value: external }])
  const before = repo.contentRevision()

  controller.recover('closed')
  await vi.waitFor(() => expect(controller.getSnapshot().pendingSave).toBe(true))
  expect(controller.getSnapshot().error).toContain('changed since it was read')
  expect(controller.getSnapshot().data!.activeVisitId).toBeNull()
  controller.retrySave()
  await vi.waitFor(() => expect(controller.getSnapshot().error).toContain('changed since it was read'))

  expect(await readStoreValue(database, 'trainingMeta', 'current')).toEqual(external)
  expect(repo.contentRevision()).toBe(before)
  // Once the known bytes are back, the retained draft saves normally.
  await writeRepositoryRecords(database, [{ store: 'trainingMeta', type: 'put', key: 'current', value: stored }])
  controller.retrySave()
  await vi.waitFor(() => expect(controller.getSnapshot().pendingSave).toBe(false))
  const saved = (await open()).readTrainingLoad()
  expect(saved.ok && saved.data.activeVisitId).toBeNull()
})

it('counts only timer commits across tabs and keeps solves during an upload', async () => {
  const { open, database } = await setup()
  const a = await open()
  const b = await open()
  const { setBackupScheduleMode, completeOpenBackupSeal } = await import('../backupSchedule')
  await a.changeSchedule(store => setBackupScheduleMode('25', store))
  expect(await readStoreValue(database, 'meta', 'backupSchedule')).toEqual(
    (await import('../../../tests/fixtures/storage/tab-schedule-v1.json')).default)
  for (let n = 0; n < 25; ++n) {
    const tab = n % 2 ? a : b
    const base = tab.getSessionsData()
    await tab.saveSessions(append(base, String(n)), base, new Set([String(n)]))
  }
  expect((await a.readSchedule()).pending).toBe(25)
  await a.captureCommitted(true)
  const base = b.getSessionsData()
  await b.saveSessions(append(base, 'later'), base, new Set(['later']))
  await a.changeSchedule(completeOpenBackupSeal)
  expect((await b.readSchedule()).pending).toBe(1)
})

it('blocks a stale tab even if it missed the native replacement notification', async () => {
  const { open } = await setup()
  const a = await open()
  const b = await open()
  expect(await a.stageSessions(append(a.getSessionsData(), 'replacement'))).toBe(true)
  await a.saveSessions(append(a.getSessionsData(), 'after'))
  expect(await b.saveSessions(append(b.getSessionsData(), 'stale'))).toBe(false)
  expect((await open()).getSessionsData().sessions[0]!.solves.map(s => s.id)).toEqual(['after','replacement'])
})
