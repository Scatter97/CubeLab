import { afterEach, expect, it, vi } from 'vitest'
import ufoFixture from '../../tests/fixtures/storage/sessions-v8-ufo.json'
import fixture from '../../tests/fixtures/storage/cstimer-misc-v7.json'
import ftoFixture from '../../tests/fixtures/storage/cstimer-fto-misc-v7.json'
import { parseSessionsData, SESSIONS_STORAGE_KEY } from './storage'
import { reassignSessionsEvent } from './customEvents'
import { closeApplicationRepository, getApplicationRepository } from './repository/authority'
import { createMemoryIdb } from './repository/memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from './repository/repository'
import { migrateCsTimerSessions, reclassifyCsTimerSessions } from './csTimerMigration'

afterEach(() => {
  localStorage.clear()
  closeApplicationRepository()
  vi.restoreAllMocks()
})

it('moves whole sessions to their mapped events once, preserving every other field', () => {
  const data = parseSessionsData(fixture)!
  const other = structuredClone(data.sessions[0]!)
  other.id = 'second'
  for (const solve of other.solves) {
    solve.id += '-other'
    solve.importSource!.scrType = ' PyRsO '
  }
  data.sessions.push(other)
  const original = structuredClone(data)
  const next = reclassifyCsTimerSessions(data, 1800000000000)
  expect(data).toEqual(original)
  const first = reassignSessionsEvent(data, [data.activeSessionId], '222', 1800000000000, 'cstimer-migration')!
  expect(next).toEqual(reassignSessionsEvent(first, ['second'], 'pyram', 1800000000000, 'cstimer-migration'))
  expect(reclassifyCsTimerSessions(next)).toBe(next)
  const manual = reassignSessionsEvent(next, [other.id], 'misc')!
  expect(reclassifyCsTimerSessions(manual)).toBe(manual)
})

it('moves sessions that older versions imported as MISC', () => {
  for (const [scrType, event] of [
    ['ftoso', 'fto'], ['fto', 'fto'], ['333fm', '333fm'],
    ['444bld', '444bf'], ['555bld', '555bf'], ['r3ni', '333mbf'],
  ] as const) {
    const data = parseSessionsData(fixture)!
    for (const solve of data.sessions[0]!.solves) solve.importSource!.scrType = scrType
    expect(reclassifyCsTimerSessions(data, 1800000000000)).toEqual(
      reassignSessionsEvent(data, [data.activeSessionId], event, 1800000000000, 'cstimer-migration'),
    )
  }
  const subset = parseSessionsData(fixture)!
  for (const solve of subset.sessions[0]!.solves) solve.importSource!.scrType = 'ftol3t'
  expect(reclassifyCsTimerSessions(subset)).toBe(subset)
})

it('recognizes both FTO types together, including imports without a source flag', () => {
  const data = parseSessionsData(ftoFixture)!
  const solves = data.sessions[0]!.solves
  const check = () => {
    const expected = reassignSessionsEvent(data, [data.activeSessionId], 'fto', 1800000000000, 'cstimer-migration')
    const next = reclassifyCsTimerSessions(data, 1800000000000)
    expect(next).toEqual(expected)
    expect(reclassifyCsTimerSessions(next)).toBe(next)
  }
  check()
  solves.reverse()
  check()
  delete solves[0]!.importSource!.scrTypeSource
  check()
  for (const solve of solves) solve.importSource!.scrTypeSource = 'explicit'
  check()
})

it('leaves a whole FTO session alone when any solve is ambiguous or reassigned', () => {
  const data = parseSessionsData(ftoFixture)!
  const session = data.sessions[0]!
  const [a, b] = [session.solves[0]!, session.solves[1]!]
  const source = b.importSource!
  const fieldUpdates = { event: { updatedAt: 123, editorId: 'user' } }
  for (const other of [
    { ...b, fieldUpdates },
    { ...b, importSource: undefined },
    ...['ftol3t', 'dmdso', '333', ''].map(scrType => ({ ...b, importSource: { ...source, scrType } })),
    ...(['default', 'unavailable'] as const).map(scrTypeSource => ({
      ...b, importSource: { ...source, scrTypeSource },
    })),
  ]) {
    const input = { ...data, sessions: [{ ...session, solves: [a, other] }] }
    expect(reclassifyCsTimerSessions(input)).toBe(input)
  }
})

it('skips ambiguous, manual, empty, unsupported and non-MISC sessions', () => {
  const data = parseSessionsData(fixture)!
  const s = data.sessions[0]!
  const [a, b] = [s.solves[0]!, s.solves[1]!]
  const fieldUpdates = { event: { updatedAt: 123, editorId: 'user' } }
  const source = b.importSource!
  const cases = [
    { ...s, solves: [] },
    { ...s, fieldUpdates },
    { ...s, kind: 'competition' as const },
    { ...s, event: '333' as const },
    { ...s, solves: [a, { ...b, fieldUpdates }] },
    { ...s, solves: [a, { ...b, importSource: undefined }] },
    ...['222wca', '333', 'unknown'].map(scrType => ({
      ...s, solves: [a, { ...b, importSource: { ...source, scrType } }],
    })),
    ...['unknown', '', 'constructor'].map(scrType => ({
      ...s, solves: [{ ...a, importSource: { ...source, scrType } }],
    })),
    ...([undefined, 'default', 'unavailable'] as const).map(scrTypeSource => ({
      ...s, solves: [{ ...a, importSource: { ...source, scrTypeSource } }],
    })),
  ]
  for (const session of cases) {
    const input = { ...data, sessions: [session] }
    expect(reclassifyCsTimerSessions(input)).toBe(input)
  }
})

it.each([['222so', '222'], ['ftoso', 'fto'], ['r3ni', '333mbf'], ['r234w', 'r234'], ['dmdso', 'dmdso']])('keeps failed %s writes out of memory and disk, then retries once across database reopens', async (scrType, event) => {
  const factory = createMemoryIdb()
  const opened = await openLocalRepository(factory)
  if (opened.status !== 'needs-migration') throw new Error('expected fresh database')
  const storage = localStorage
  storage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(fixture).replaceAll('222so', scrType))
  expect((await migrateLocalStorageInto(opened.database, storage)).ok).toBe(true)
  const repo = getApplicationRepository()!
  const before = repo.getSessionsData()
  vi.spyOn(opened.database, 'transaction').mockImplementationOnce(() => { throw new Error('quota') })
  expect(await migrateCsTimerSessions(repo)).toBe(false)
  expect(repo.getSessionsData()).toBe(before)
  closeApplicationRepository()
  expect((await openLocalRepository(factory)).status).toBe('active')
  const retry = getApplicationRepository()!
  expect(retry.getSessionsData()).toEqual(before)
  expect(await migrateCsTimerSessions(retry)).toBe(true)
  expect(retry.getSessionsData().sessions[0]?.event).toBe(event)
  closeApplicationRepository()
  expect((await openLocalRepository(factory)).status).toBe('active')
  const reopened = getApplicationRepository()!
  expect(reopened.getSessionsData()).toEqual(retry.getSessionsData())
  const write = vi.spyOn(reopened, 'saveSessionsIfRevision')
  expect(await migrateCsTimerSessions(reopened)).toBe(true)
  expect(write).not.toHaveBeenCalled()
})

it('keeps retired UFO history through a failed write and a successful retry', async () => {
  const factory = createMemoryIdb()
  const opened = await openLocalRepository(factory)
  if (opened.status !== 'needs-migration') throw new Error('expected fresh database')
  expect((await migrateLocalStorageInto(opened.database, localStorage)).ok).toBe(true)
  const { version: _version, ...legacy } = ufoFixture
  const repo = getApplicationRepository()!
  // Seed the raw IndexedDB shape committed by the previous release.
  expect(await repo.saveSessionsIfRevision(legacy as ReturnType<typeof repo.getSessionsData>, repo.contentRevision())).toBe(true)
  closeApplicationRepository()
  expect((await openLocalRepository(factory)).status).toBe('active')
  const current = getApplicationRepository()!
  vi.spyOn(current, 'saveSessionsIfRevision').mockResolvedValueOnce(false)
  expect(await migrateCsTimerSessions(current)).toBe(false)
  expect(current.getSessionsData()).toEqual(legacy)
  expect(await migrateCsTimerSessions(current)).toBe(true)
  closeApplicationRepository()
  expect((await openLocalRepository(factory)).status).toBe('active')
  const saved = getApplicationRepository()!.getSessionsData()
  expect(saved).toEqual(parseSessionsData(ufoFixture))
  expect(saved.sessions[0]?.event).toBe('misc')
  expect(saved.sessions[0]?.solves.map(s => s.event)).toEqual(['misc', 'misc'])
})
