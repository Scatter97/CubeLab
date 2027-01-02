import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionsData } from '../../types'
import { recordDeletion } from '../localDeletions'
import { applyPendingCompletionToRepository, bufferAcceptedSolve, loadPendingCompletion } from '../pendingCompletion'
import { addSolve, removeSolve, setSolveComment, renameTag, setSolvePenalty, setSolveTag, splitSession } from '../sessions'
import { getApplicationRepository, installApplicationRepository } from './authority'
import { solveBlockKey } from './blocks'
import { createMemoryIdb } from './memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from './repository'
import { readStoreValue, writeRepositoryRecords } from './idb'
import { STORED_DATA_CHANGED } from './tabLocks'
import revision from '../../../tests/fixtures/storage/tab-revision-v1.json'

afterEach(() => {
  installApplicationRepository(null)
  localStorage.clear()
})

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

it('stores tags beside a comment and penalty from other tabs', async () => {
  const { open } = await setup()
  const a = await open()
  await a.saveSessions(append(a.getSessionsData(), 'one'))
  const b = await open()
  const c = await open()
  await a.saveSessions(setSolveTag(a.getSessionsData(), 'one', 'lockup', true))
  await b.saveSessions(setSolvePenalty(b.getSessionsData(), 'one', '+2'))
  await c.saveSessions(setSolveComment(c.getSessionsData(), 'one', 'note'))
  const fresh = await open()
  expect(fresh.getSessionsData().sessions[0]!.solves[0]).toMatchObject({ tags: ['lockup'], comment: 'note', penalty: '+2' })
  await fresh.saveSessions(setSolveTag(fresh.getSessionsData(), 'one', 'lockup', false))
  const solve = (await open()).getSessionsData().sessions[0]!.solves[0]!
  expect(solve).not.toHaveProperty('tags')
  expect(solve).toMatchObject({ comment: 'note', penalty: '+2' })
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

it('refuses a session save over a collection or solve block changed without a revision', async () => {
  const { open, database } = await setup()
  const repo = await open()
  expect(await repo.saveSessions(append(repo.getSessionsData(), 'one'))).toBe(true)
  const sessionId = repo.getSessionsData().sessions[0]!.id
  const collection = await readStoreValue(database, 'collection', 'current') as { sessions: { name: string }[] }
  const key = solveBlockKey(sessionId, 0)
  const block = await readStoreValue(database, 'solveBlocks', key) as { solves: { comment: string }[] }
  const targets = [
    { store: 'collection' as const, key: 'current', stored: collection,
      external: { ...collection, sessions: [{ ...collection.sessions[0]!, name: 'External' }] } },
    { store: 'solveBlocks' as const, key, stored: block,
      external: { ...block, solves: [{ ...block.solves[0]!, comment: 'external' }] } },
  ]
  const refused = vi.fn()
  window.addEventListener(STORED_DATA_CHANGED, refused)
  for (const [index, { store, key, stored, external }] of targets.entries()) {
    await writeRepositoryRecords(database, [{ store, type: 'put', key, value: external }])
    const before = repo.contentRevision()
    const data = repo.getSessionsData()
    expect(await repo.saveSessions(append(data, 'two'))).toBe(false)
    expect(await repo.stageSessions(append(data, 'two'))).toBe(false)
    expect(repo.sessionsChangedOutside()).toBe(true)
    expect(refused).toHaveBeenCalledTimes((index + 1) * 2)
    expect(await readStoreValue(database, store, key)).toEqual(external)
    expect(await readStoreValue(database, 'meta', 'tabRevision')).toEqual({ version: 1, revision: before })
    expect(repo.getSessionsData()).toBe(data)
    await writeRepositoryRecords(database, [{ store, type: 'put', key, value: stored }])
  }
  window.removeEventListener(STORED_DATA_CHANGED, refused)
  // Once the known records are back, the same edit saves normally.
  expect(await repo.saveSessions(append(repo.getSessionsData(), 'two'))).toBe(true)
  expect(repo.sessionsChangedOutside()).toBe(false)
  expect((await open()).getSessionsData().sessions[0]!.solves.map(s => s.id)).toEqual(['two', 'one'])
})

it('refuses a new solve block over one that already exists', async () => {
  const { open, database } = await setup()
  const repo = await open()
  const external = { sessionId: repo.getSessionsData().sessions[0]!.id, blockIndex: 0, solves: [{ id: 'external' }] }
  const key = solveBlockKey(external.sessionId, 0)
  await writeRepositoryRecords(database, [{ store: 'solveBlocks', type: 'put', key, value: external }])
  expect(await repo.saveSessions(append(repo.getSessionsData(), 'one'))).toBe(false)
  expect(await readStoreValue(database, 'solveBlocks', key)).toEqual(external)
})

it('refuses a settings save over settings changed without a revision', async () => {
  const { open, database } = await setup()
  const repo = await open()
  const settings = repo.settingsSnapshot()
  if (!settings.ok) throw Error('expected settings')
  const stored = await readStoreValue(database, 'settings', 'current') as object
  const external = { ...stored, theme: 'dark', external: 'retained' }
  await writeRepositoryRecords(database, [{ store: 'settings', type: 'put', key: 'current', value: external }])
  const next = { ...settings.settings, inspectionEnabled: !settings.settings.inspectionEnabled }
  expect(await repo.saveSettings(next)).toBe(false)
  expect(await readStoreValue(database, 'settings', 'current')).toEqual(external)
  // Sessions are separate records, so solves still save.
  expect(await repo.saveSessions(append(repo.getSessionsData(), 'one'))).toBe(true)
  // A reload adopts the external record, which can then be edited.
  const fresh = await open()
  expect(fresh.settingsSnapshot()).toMatchObject({ settings: { theme: 'dark' } })
  expect(await fresh.saveSettings(next, settings.settings)).toBe(true)
})

it('saves over an older settings record whose new fields came from defaults', async () => {
  const { open, database } = await setup()
  const { showConfirmTimeComment: _, ...older } =
    await readStoreValue(database, 'settings', 'current') as { showConfirmTimeComment: boolean }
  await writeRepositoryRecords(database, [{ store: 'settings', type: 'put', key: 'current', value: older }])
  const repo = await open()
  const settings = repo.settingsSnapshot()
  if (!settings.ok) throw Error('expected settings')
  expect(await repo.saveSettings({ ...settings.settings, theme: 'dark' })).toBe(true)
  expect(await repo.saveSettings({ ...settings.settings, theme: 'light' })).toBe(true)
})

it('checks a restored generation against its own records', async () => {
  const { open, database } = await setup()
  const repo = await open()
  const settings = repo.settingsSnapshot()
  const training = repo.readTrainingLoad()
  if (!settings.ok || !training.ok) throw Error('expected data')
  const restored = await repo.replacePortableData({ settings: settings.settings, training: training.data,
    sessions: append(repo.getSessionsData(), 'restored') }, repo.contentRevision())
  expect(restored.ok).toBe(true)
  expect(await repo.saveSessions(append(repo.getSessionsData(), 'two'))).toBe(true)
  expect(await repo.saveSettings({ ...settings.settings, theme: 'dark' })).toBe(true)
  const fresh = await open()
  expect(await fresh.saveSessions(append(fresh.getSessionsData(), 'three'))).toBe(true)
  const pointer = await readStoreValue(database, 'meta', 'generation') as { active: string }
  const key = `g:${pointer.active}`
  const external = { ...await readStoreValue(database, 'collection', key) as object, external: 'retained' }
  await writeRepositoryRecords(database, [{ store: 'collection', type: 'put', key, value: external }])
  expect(await fresh.saveSessions(append(fresh.getSessionsData(), 'never'))).toBe(false)
  expect(await readStoreValue(database, 'collection', key)).toEqual(external)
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

describe('startup replay of a solve another tab is still saving', () => {
  const solveIds = (data: SessionsData) => data.sessions.map(session => session.solves.map(solve => solve.id))

  async function twoTabs() {
    const { open } = await setup()
    const a = await open()
    const before = a.getSessionsData()
    const after = append(before, 'new')
    expect(bufferAcceptedSolve(after, 'new')).toBe(true)
    const b = await open()
    return { open, a, b, before, after }
  }

  it('saves it once when the second tab goes first', async () => {
    const { open, a, b, before, after } = await twoTabs()
    const { setBackupScheduleMode } = await import('../backupSchedule')
    await b.changeSchedule(store => setBackupScheduleMode('25', store))
    expect(await applyPendingCompletionToRepository()).toEqual({ ok: true })
    expect(await a.saveSessions(after, before, new Set(['new']))).toBe(true)
    expect(solveIds((await open()).getSessionsData())).toEqual([['new']])
    expect((await b.readSchedule()).pending).toBe(1)
  })

  it('keeps the edited copy when the first tab saved and edited it', async () => {
    const { open, a, before, after } = await twoTabs()
    await a.saveSessions(after, before, new Set(['new']))
    await a.saveSessions(setSolvePenalty(a.getSessionsData(), 'new', '+2', Date.now() + 1))
    expect(await applyPendingCompletionToRepository()).toEqual({ ok: true })
    const saved = (await open()).getSessionsData()
    expect(solveIds(saved)).toEqual([['new']])
    expect(saved.sessions[0]!.solves[0]!.penalty).toBe('+2')
    expect(loadPendingCompletion().status).toBe('none')
  })

  it('does not copy it back after the first tab moved it to another session', async () => {
    const { open, a, before, after } = await twoTabs()
    await a.saveSessions(after, before, new Set(['new']))
    const split = splitSession(a.getSessionsData(), a.getSessionsData().activeSessionId, 'Moved', ['new'])!
    expect(await a.saveSessions(split.data)).toBe(true)
    expect(await applyPendingCompletionToRepository()).toEqual({ ok: true })
    const saved = (await open()).getSessionsData()
    expect(solveIds(saved).flat()).toEqual(['new'])
    expect(saved.sessions.find(session => session.solves.length)!.name).toBe('Moved')
    expect(loadPendingCompletion().status).toBe('none')
  })

  it('does not bring it back when it is deleted while the replay waits', async () => {
    const { open, a, b, before, after } = await twoTabs()
    const save = b.saveSessionsIfRevision.bind(b)
    vi.spyOn(b, 'saveSessionsIfRevision').mockImplementationOnce(async (...args) => {
      await a.saveSessions(after, before, new Set(['new']))
      recordDeletion('solve', 'new', a.getSessionsData().activeSessionId)
      await a.saveSessions(removeSolve(a.getSessionsData(), 'new')!.data)
      return save(...args)
    })
    expect(await applyPendingCompletionToRepository()).toEqual({ ok: true })
    expect(solveIds((await open()).getSessionsData()).flat()).toEqual([])
    expect(loadPendingCompletion().status).toBe('none')
  })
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

it('keeps tags other tabs add while one tab renames, and never brings the old name back', async () => {
  const { open } = await setup()
  const a = await open()
  await a.saveSessions(append(append(a.getSessionsData(), 'one'), 'two'))
  await a.saveSessions(setSolveTag(setSolveTag(a.getSessionsData(), 'one', 'old', true), 'two', 'old', true))
  const b = await open()
  const c = await open()
  await b.saveSessions(setSolveTag(b.getSessionsData(), 'one', 'before', true))
  const base = a.getSessionsData()
  expect(await a.saveSessions(renameTag(base, 'old', 'new')!.data, base)).toBe(true)
  await c.saveSessions(setSolveTag(c.getSessionsData(), 'two', 'after', true))
  const solves = (await open()).getSessionsData().sessions[0]!.solves
  expect(solves.find(s => s.id === 'one')!.tags).toEqual(['before', 'new'])
  expect(solves.find(s => s.id === 'two')!.tags).toEqual(['new', 'after'])
})

it('merges distinct matches across tabs and refuses stale match revisions', async () => {
  const { readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const fixture = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/storage/matches-v1.json'), 'utf8'))
  const baseMatch = fixture.matches[0]
  const { open, database } = await setup()
  const a = await open()
  const b = await open()
  const empty = a.getMatchesData()
  expect(await a.saveMatches({ version: 1, matches: [{ ...baseMatch, id: 'match-a' }], draft: null }, empty)).toBe(true)
  expect(await b.saveMatches({ version: 1, matches: [{ ...baseMatch, id: 'match-b' }], draft: null }, empty)).toBe(true)
  const fresh = await open()
  expect(fresh.getMatchesData().matches.map(m => m.id).sort()).toEqual(['match-a', 'match-b'])
  const staleRev = fresh.contentRevision() - 1
  expect(await fresh.saveMatchesIfRevision(empty, staleRev)).toBe(false)
  const stored = await readStoreValue(database, 'matches', 'current') as { matches: unknown[] }
  await writeRepositoryRecords(database, [{ store: 'matches', type: 'put', key: 'current', value: { ...stored, external: true } }])
  expect(await fresh.saveMatches({ version: 1, matches: [{ ...baseMatch, id: 'match-c' }], draft: null })).toBe(false)
})
