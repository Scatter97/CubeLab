import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fixture from '../../tests/fixtures/storage/pending-edits-v1.json'
import { useSessions } from '../hooks/useSessions'
import { useSettings } from '../hooks/useSettings'
import type { Settings } from '../types'
import { reassignSessionsEvent } from './customEvents'
import { recordDeletion } from './localDeletions'
import { applyPendingEdits, createPendingEditLog, PENDING_EDITS_PREFIX as PREFIX } from './pendingEdits'
import { applyPendingCompletionToRepository, bufferAcceptedSolve } from './pendingCompletion'
import { createRecoveryPackage } from './recoveryPackage'
import { getApplicationRepository, installApplicationRepository } from './repository/authority'
import { writeRepositoryRecords } from './repository/idb'
import { createMemoryIdb } from './repository/memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from './repository/repository'
import { addSolve, createSession, moveSessionTo, renameSession, setActiveSession, setSessionPreferences } from './sessions'
import { SESSIONS_VERSION, SETTINGS_STORAGE_VERSION } from './storage'
import { TrainingController } from './training/controller'

/** The frozen records as if made by this build, so a later data schema does not void them. */
const current = fixture.map(entry => ({ ...entry,
  dataVersion: { settings: SETTINGS_STORAGE_VERSION, sessions: SESSIONS_VERSION, training: 1 }[entry.kind]! }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  installApplicationRepository(null)
  localStorage.clear()
})

async function setup() {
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
  return { open, database: first.database }
}

/** What the next page load shows. */
async function restart(open: () => ReturnType<Awaited<ReturnType<typeof setup>>['open']>) {
  await open()
  cleanup()
  vi.restoreAllMocks()
  await applyPendingEdits()
  const repository = await open()
  const settings = repository.settingsSnapshot()
  const training = repository.readTrainingLoad()
  if (!settings.ok || !training.ok) throw Error('expected data')
  return { repository, settings: settings.settings, data: repository.getSessionsData(), training: training.data }
}

const never = () => new Promise<never>(() => {})
const copies = () => Object.keys(localStorage).filter(key => key.startsWith(PREFIX))
const settingsOf = (repository: { settingsSnapshot(): { ok: boolean } }) =>
  (repository.settingsSnapshot() as unknown as { settings: Settings }).settings

describe('recovery copies through the application hooks', () => {
  it('recovers settings changed twice before any save finished', async () => {
    const { open } = await setup()
    const repository = await open()
    vi.spyOn(repository, 'saveSettings').mockImplementation(never)
    const { result } = renderHook(() => useSettings(repository.settingsSnapshot() as never))
    const before = result.current.settings
    act(() => result.current.updateSettings({ theme: 'light' }))
    act(() => result.current.updateSettings({ theme: 'dark', uiZoomPercent: 110 }))
    const shown = result.current.settings
    expect(settingsOf(await open())).toEqual(before)

    const next = await restart(open)
    expect(next.settings).toEqual(shown)
    expect(copies()).toEqual([])
  })

  it('recovers created, renamed, adjusted, reordered and selected sessions', async () => {
    const { open } = await setup()
    const repository = await open()
    vi.spyOn(repository, 'saveSessions').mockImplementation(never)
    const { result } = renderHook(() => useSessions(repository.sessionsSnapshot()))
    const original = result.current.activeSessionId
    let created: string | null = null
    act(() => { created = result.current.createSession('New one', undefined, '222') })
    act(() => { result.current.renameSession(created!, 'Newer name') })
    act(() => { result.current.renameSession(original, 'Main') })
    act(() => { result.current.setPreferences(original, { holdDurationMs: 400 }) })
    act(() => { result.current.setUnofficial(original, true) })
    act(() => { result.current.setInspection(original, true) })
    act(() => { result.current.moveSessionTo(created!, 0) })
    act(() => { result.current.selectSession(original) })
    const shown = result.current.sessions
    expect((await open()).getSessionsData().sessions).toHaveLength(1)

    const next = await restart(open)
    expect(next.data.sessions).toEqual(shown)
    expect(next.data.sessions.map(session => session.name)).toEqual(['Newer name', 'Main'])
    expect(next.data.activeSessionId).toBe(original)
    expect(copies()).toEqual([])
  })

  it('recovers a changed session event together with its solves', async () => {
    const { open } = await setup()
    const base = (await open()).getSessionsData()
    const id = base.activeSessionId
    const solve = (key: string) => ({ id: key, event: '333' as const, rawMs: 9000, createdAt: 1, penalty: 'none' as const, scramble: 'R', comment: '' })
    expect(await (await open()).saveSessions(addSolve(addSolve(base, solve('one')), solve('two')))).toBe(true)
    const repository = await open()
    vi.spyOn(repository, 'saveSessions').mockImplementation(never)
    const { result } = renderHook(() => useSessions(repository.sessionsSnapshot()))
    act(() => { result.current.renameSession(id, 'Main') })
    act(() => { expect(result.current.setSessionEvent(id, '444')).toBe(true) })
    act(() => { expect(result.current.setSessionEvent(id, '222')).toBe(true) })
    const shown = result.current.sessions
    expect(shown[0]).toMatchObject({ event: '222', solves: [{ event: '222' }, { event: '222' }] })
    expect((await open()).getSessionsData().sessions[0]!.event ?? '333').toBe('333')

    const next = await restart(open)
    expect(next.data.sessions[0]).toMatchObject({ name: 'Main', event: '222', updatedAt: shown[0]!.updatedAt, fieldUpdates: shown[0]!.fieldUpdates })
    expect(next.data.sessions[0]!.solves.map(({ id, event, rawMs }) => ({ id, event, rawMs })))
      .toEqual(shown[0]!.solves.map(({ id, event, rawMs }) => ({ id, event, rawMs })))
    expect(copies()).toEqual([])
  })

  it('drops the copies once the edits are saved', async () => {
    const { open } = await setup()
    const repository = await open()
    const settings = renderHook(() => useSettings(repository.settingsSnapshot() as never))
    const sessions = renderHook(() => useSessions(repository.sessionsSnapshot()))
    act(() => settings.result.current.updateSettings({ theme: 'dark' }))
    act(() => { sessions.result.current.renameSession(sessions.result.current.activeSessionId, 'Main') })
    expect(copies()).toHaveLength(2)
    await vi.waitFor(() => expect(copies()).toEqual([]))
    const next = await open()
    expect(settingsOf(next).theme).toBe('dark')
    expect(next.getSessionsData().sessions[0]!.name).toBe('Main')
  })

  it('recovers Training case choices and settings', async () => {
    const { open } = await setup()
    const repository = await open()
    vi.spyOn(repository, 'persistTraining').mockImplementation(never)
    const controller = new TrainingController()
    controller.toggleDifficult('oll:27')
    controller.toggleDifficult('pll:ua')
    const domain = { version: 1, requireRecalibrationWhenDue: true, baseline: { kind: 'days', count: 30 }, trimPercent: 5, inactivityMinutes: 20 } as const
    controller.updateGlobalSettings(domain, { oll: { renewalDays: 3, renewalAttempts: 50 }, pll: { renewalDays: 7, renewalAttempts: 100 } })
    const shown = controller.getSnapshot().data!.preferences

    const next = await restart(open)
    expect(next.training.preferences).toEqual(shown)
    expect(copies()).toEqual([])
  })
})

describe('startup replay', () => {
  it('never overwrites a newer change to the same field', async () => {
    const { open } = await setup()
    const repository = await open()
    const settings = settingsOf(repository)
    const log = createPendingEditLog('settings')
    log.record(settings, { ...settings, theme: 'light', uiZoomPercent: 110 })
    expect(await repository.saveSettings({ ...settings, theme: 'dark' })).toBe(true)
    const next = await restart(open)
    expect(next.settings).toEqual({ ...settings, theme: 'dark', uiZoomPercent: 110 })
    expect(copies()).toEqual([])
  })

  it('applies the last edit when only an earlier one was saved', async () => {
    const { open } = await setup()
    const repository = await open()
    const settings = settingsOf(repository)
    const log = createPendingEditLog('settings')
    log.record(settings, { ...settings, theme: 'light' })
    const mark = log.mark()
    log.record({ ...settings, theme: 'light' }, { ...settings, theme: 'dark' })
    expect(await repository.saveSettings({ ...settings, theme: 'light' })).toBe(true)
    log.release(mark)
    expect(copies()).toHaveLength(1)
    expect((await restart(open)).settings.theme).toBe('dark')
  })

  it('keeps other tabs’ sessions, solves and deletions', async () => {
    const { open } = await setup()
    const repository = await open()
    const data = repository.getSessionsData()
    const id = data.activeSessionId
    const created = createSession(data, 'Deleted elsewhere', { id: 'gone' })!.data
    const log = createPendingEditLog('sessions')
    log.record(data, created)
    log.record(created, renameSession(created, id, 'Mine')!)
    recordDeletion('session', 'gone')

    const other = await open()
    const solved = addSolve(createSession(other.getSessionsData(), 'Theirs', { id: 'theirs' })!.data,
      { id: 'solve', event: '333', rawMs: 9000, createdAt: 1, penalty: 'none', scramble: 'R', comment: '' })
    expect(await other.saveSessions(solved)).toBe(true)
    const next = await restart(open)
    expect(next.data.sessions.map(session => [session.name, session.solves.length])).toEqual(expect.arrayContaining([['Mine', 0], ['Theirs', 1]]))
    expect(next.data.activeSessionId).toBe('theirs')
  })

  it('leaves the event alone when another tab added a solve', async () => {
    const { open } = await setup()
    const base = (await open()).getSessionsData()
    const id = base.activeSessionId
    const log = createPendingEditLog('sessions')
    const renamed = renameSession(base, id, 'Mine', 5)!
    log.record(base, renamed)
    log.record(renamed, reassignSessionsEvent(renamed, [id], '222', 6)!)
    expect(await (await open()).saveSessions(addSolve(base, { id: 'theirs', event: '333', rawMs: 9000, createdAt: 1, penalty: 'none', scramble: 'R', comment: '' }))).toBe(true)
    const next = (await restart(open)).data.sessions[0]!
    expect(next).toMatchObject({ name: 'Mine', solves: [{ id: 'theirs', event: '333' }] })
    expect([next.event ?? '333', Object.keys(next.fieldUpdates!)]).toEqual(['333', ['name']])
    expect(copies()).toEqual([])
  })

  it('reads everything again when another tab saves while the replay waits', async () => {
    const { open } = await setup()
    const first = await open()
    const settings = settingsOf(first)
    createPendingEditLog('settings').record(settings, { ...settings, theme: 'light', uiZoomPercent: 110 })
    const second = await open()
    const save = second.saveSettingsIfRevision.bind(second)
    vi.spyOn(second, 'saveSettingsIfRevision').mockImplementationOnce(async (...args) => {
      expect(await first.saveSettings({ ...settings, theme: 'dark' })).toBe(true)
      return save(...args)
    })
    await applyPendingEdits()
    expect(settingsOf(await open())).toEqual({ ...settings, theme: 'dark', uiZoomPercent: 110 })
    expect(copies()).toEqual([])
  })

  it('lets the first tab finish its own save after the replay', async () => {
    const { open } = await setup()
    const first = await open()
    const base = first.getSessionsData()
    const created = createSession(base, 'Mine', { id: 'mine' })!.data
    const moved = moveSessionTo(created, 'mine', 0)
    const log = createPendingEditLog('sessions')
    log.record(base, created)
    log.record(created, moved)
    await open()
    await applyPendingEdits()
    expect(await first.saveSessions(moved, base)).toBe(true)
    const saved = (await open()).getSessionsData()
    expect(saved.sessions.map(session => session.id)).toEqual(['mine', base.activeSessionId])
    expect(saved.sessionOrder).toEqual(moved.sessionOrder)
  })

  it('puts a kept solve in the session created just before it', async () => {
    const { open } = await setup()
    const base = (await open()).getSessionsData()
    const created = createSession(base, 'Fresh', { id: 'fresh', event: '222' })!.data
    createPendingEditLog('sessions').record(base, created)
    const solved = addSolve(created, { id: 'solve', event: '222', rawMs: 4000, createdAt: 2, penalty: 'none', scramble: 'R', comment: '' })
    bufferAcceptedSolve(solved, 'solve')
    await open()
    await applyPendingEdits()
    expect((await applyPendingCompletionToRepository()).ok).toBe(true)
    const saved = (await open()).getSessionsData()
    expect(saved.sessions).toHaveLength(2)
    expect(saved.sessions.find(session => session.id === 'fresh')).toMatchObject({ name: 'Fresh', solves: [{ id: 'solve' }] })
    expect(saved.activeSessionId).toBe('fresh')
  })

  it('ignores edits made before a restore or import replaced the data', async () => {
    const { open, database } = await setup()
    const repository = await open()
    const settings = settingsOf(repository)
    createPendingEditLog('settings').record(settings, { ...settings, theme: 'dark' })
    await writeRepositoryRecords(database, [{ store: 'meta', type: 'put', key: 'tabReplacement', value: repository.contentRevision() + 1 }])
    const raw = localStorage.getItem(copies()[0]!)!
    expect(await repository.saveSettings({ ...settings, uiZoomPercent: 110 })).toBe(true)
    expect((await restart(open)).settings.theme).toBe(settings.theme)
    expect(copies()).toEqual([])

    await writeRepositoryRecords(database, [{ store: 'meta', type: 'delete', key: 'tabReplacement' }])
    localStorage.setItem(PREFIX + 'settings:old', JSON.stringify({ ...JSON.parse(raw), generation: 'before-restore' }))
    expect((await restart(open)).settings.theme).toBe(settings.theme)
    expect(copies()).toEqual([])
  })

  it('reads the frozen version 1 records', async () => {
    const { open } = await setup()
    const repository = await open()
    const settings = settingsOf(repository)
    const data = repository.getSessionsData()
    expect(await repository.saveSettings({ ...settings, theme: 'system' })).toBe(true)
    expect(await repository.saveSessions({ activeSessionId: 'fixture-original',
      sessions: [{ ...data.sessions[0]!, id: 'fixture-original', name: 'Original' }] })).toBe(true)
    for (const entry of current) localStorage.setItem(`${PREFIX}${entry.kind}:frozen`, JSON.stringify(entry))
    const next = await restart(open)
    expect(next.settings).toEqual({ ...settings, theme: 'dark' })
    expect(next.data).toMatchObject({ activeSessionId: 'fixture-created', sessions: [
      { id: 'fixture-original', name: 'Renamed before reload', unofficial: true }, { id: 'fixture-created', event: '222' }] })
    expect(next.training.preferences).toMatchObject({ selectedSetId: 'pll', sets: { pll: { difficultCaseIds: ['pll:ua'] } } })
    expect(copies()).toEqual([])
  })

  it('drops edits made under an older data schema', async () => {
    const { open } = await setup()
    const repository = await open()
    const settings = settingsOf(repository)
    localStorage.setItem(PREFIX + 'settings:older', JSON.stringify({ ...current[0], dataVersion: SETTINGS_STORAGE_VERSION - 1,
      records: { '': { theme: { from: [[settings.theme]], to: ['light'] } } } }))
    expect((await restart(open)).settings).toEqual(settings)
    expect(copies()).toEqual([])
  })

  it('changes nothing for damaged, invalid or newer entries', async () => {
    const { open } = await setup()
    const repository = await open()
    const before = { settings: settingsOf(repository), data: repository.getSessionsData() }
    const edit = (records: object) => JSON.stringify({ ...current[0], records })
    localStorage.setItem(PREFIX + 'settings:damaged', '{"version":1,')
    localStorage.setItem(PREFIX + 'settings:future', JSON.stringify({ ...current[0], version: 2 }))
    localStorage.setItem(PREFIX + 'settings:schema', JSON.stringify({ ...current[0], dataVersion: 999 }))
    localStorage.setItem(PREFIX + 'settings:shape', edit({ '': { theme: { from: 'system', to: 'dark' } } }))
    const kept = { ...localStorage }
    localStorage.setItem(PREFIX + 'settings:value', edit({ '': { theme: { from: [[before.settings.theme]], to: ['purple'] } } }))
    const next = await restart(open)
    expect(next.settings).toEqual(before.settings)
    expect(next.data).toEqual(before.data)
    expect({ ...localStorage }).toEqual(kept)
  })

  it('keeps the copy when the write fails, and the save when the copy fails', async () => {
    const { open } = await setup()
    const repository = await open()
    const settings = settingsOf(repository)
    createPendingEditLog('settings').record(settings, { ...settings, theme: 'dark' })
    vi.spyOn(repository, 'saveSettingsIfRevision').mockResolvedValue(false)
    await applyPendingEdits()
    expect(copies()).toHaveLength(1)
    expect((await restart(open)).settings.theme).toBe('dark')

    const again = await open()
    const original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith(PREFIX)) throw new DOMException('full', 'QuotaExceededError')
      original.call(this, key, value)
    })
    const { result } = renderHook(() => useSettings(again.settingsSnapshot() as never))
    act(() => result.current.updateSettings({ theme: 'light' }))
    await vi.waitFor(async () => expect(settingsOf(again).theme).toBe('light'))
  })

  it('stores no solves and is part of the emergency recovery package', async () => {
    const { open } = await setup()
    const repository = await open()
    const data = addSolve(repository.getSessionsData(), { id: 'solve', event: '333', rawMs: 9000, createdAt: 1, penalty: 'none', scramble: 'R', comment: '' })
    const id = data.activeSessionId
    const log = createPendingEditLog('sessions')
    log.record(data, setSessionPreferences(data, id, { holdDurationMs: 400 }))
    log.record(data, setActiveSession(createSession(data, 'Other', { id: 'other' })!.data, id))
    expect(localStorage.getItem(copies()[0]!)).not.toContain('rawMs')
    expect(createRecoveryPackage(localStorage).records.find(record => record.key === copies()[0])).toMatchObject({ present: true, sourceVersion: 1 })
  })
})
