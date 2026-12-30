import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { RefObject } from 'react'
import type { SessionsData, Settings } from '../types'
import { useDurableReplacement } from './useDurableReplacement'
import {
  DEFAULT_SETTINGS,
  loadSessions,
  loadSettings,
  saveSessions,
  saveSettings,
} from '../lib/storage'
import { LOCAL_DELETIONS_KEY, saveLocalDeletions } from '../lib/localDeletions'
import { addPendingSolveRestore, createPendingSolveRestore } from '../lib/solveRecovery'
import {
  applyPendingCompletionAtStartup,
  loadPendingCompletion,
  recordPendingCompletion,
} from '../lib/pendingCompletion'
import type { TimerState } from '../timer/machine'
import type { TrainingData } from '../lib/training/types'
import {
  stageTrainingSnapshot,
  serializeTrainingData,
  TRAINING_STORAGE_KEY,
} from '../lib/training/storage'
import { loadCurrentBackup, noteBackupSaved } from '../lib/currentBackup'
import { getApplicationRepository, installApplicationRepository } from '../lib/repository/authority'
import { createMemoryIdb } from '../lib/repository/memoryIdb'
import { migrateLocalStorageInto, openLocalRepository, type ApplicationRepository } from '../lib/repository/repository'
import { BACKUP_SCHEDULE_KEY, loadBackupSchedule } from '../lib/backupSchedule'
import { closedTrainingHistory } from '../lib/training/persistenceFixtures.test-support'

function sessions(name: string): SessionsData {
  return {
    activeSessionId: 'session-1',
    sessions: [
      {
        id: 'session-1',
        name,
        event: '333',
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
        solves: [],
      },
    ],
  }
}

function followerSessions(name: string): SessionsData {
  const base = sessions(name)
  return {
    ...base,
    sessions: [
      {
        ...base.sessions[0]!,
        solves: [
          {
            id: 'buffered-A',
            event: '333',
            rawMs: 12_345,
            penalty: 'none',
            scramble: "R U R' U'",
            comment: 'Follower completion',
            createdAt: 1_700_000_000_001,
          },
        ],
      },
    ],
  }
}

function setup(options: {
  onNotify?: (message: string) => void
  onSuccess?: () => void
  stageSessions?: (data: SessionsData) => boolean
  replaceSessions?: (data: SessionsData) => void
  stageTraining?: (data: TrainingData) => ReturnType<typeof stageTrainingSnapshot>
  replaceTraining?: (data: TrainingData, raw: string) => void
  trainingBlockedReason?: () => string | null
} = {}) {
  const onNotify = options.onNotify ?? vi.fn()
  const timerStatusRef = { current: 'idle' } as RefObject<
    TimerState['status']
  >
  const hook = renderHook(() =>
    useDurableReplacement({
      timerStatusRef,
      stageSessions: options.stageSessions ?? ((data) => saveSessions(data)),
      stageSettings: (settings) => saveSettings(settings),
      replaceSessions: options.replaceSessions ?? vi.fn(),
      replaceSettings: vi.fn(),
      stageTraining: options.stageTraining ?? ((data) => stageTrainingSnapshot(data)),
      replaceTraining: options.replaceTraining,
      trainingBlockedReason: options.trainingBlockedReason,
      onNotify,
    }),
  )
  return { ...hook, onNotify, onSuccess: options.onSuccess }
}

describe('useDurableReplacement', () => {
  beforeEach(() => {
    localStorage.clear()
    saveSessions(sessions('Previous'))
    saveSettings(DEFAULT_SETTINGS)
    saveLocalDeletions({ version: 1, deviceId: 'device-test', tombstones: [] })
    expect(stageTrainingSnapshot(closedTrainingHistory()).ok).toBe(true)
  })

  it('stages a Drive restore and commits its drive status before publishing', async () => {
    const onSuccess = vi.fn()
    const { result, onNotify } = setup({ onSuccess })
    const nextSettings: Settings = { ...DEFAULT_SETTINGS, theme: 'dark' }
    const nextData = sessions('Restored')

    let committed = false
    await act(async () => {
      committed = await result.current({
        kind: 'drive-restore',
        sessionsData: nextData,
        settingsData: nextSettings,
        successMessage: 'Restored',
        failurePrefix: 'Restore blocked',
        onSuccess,
      })
    })

    expect(committed).toBe(true)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(onNotify).toHaveBeenCalledWith('Restored')
    expect(loadSessions().sessions[0]?.name).toBe('Restored')
    expect(loadSettings().theme).toBe('dark')
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
  })

  it('merges and acknowledges a follower completion in the committed replacement', async () => {
    const previous = sessions('Previous')
    saveSessions(previous)
    expect(
      recordPendingCompletion(previous, followerSessions('Previous')),
    ).toBe(true)
    const candidate = sessions('Imported')
    const replaceSessions = vi.fn()
    const { result, onNotify } = setup({ replaceSessions })

    let committed = false
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: candidate,
        settingsData: DEFAULT_SETTINGS,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })

    expect(committed).toBe(true)
    expect(onNotify).toHaveBeenCalledWith('Imported')
    const durable = loadSessions()
    expect(durable.sessions[0]?.name).toBe('Imported')
    expect(durable.sessions[0]?.solves).toEqual([
      expect.objectContaining({
        id: 'buffered-A',
        event: '333',
        rawMs: 12_345,
        comment: 'Follower completion',
      }),
    ])
    expect(loadPendingCompletion().status).toBe('none')
    expect(replaceSessions).toHaveBeenCalledWith(
      expect.objectContaining({
        sessions: [
          expect.objectContaining({
            solves: [expect.objectContaining({ id: 'buffered-A' })],
          }),
        ],
      }),
    )
  })

  it('preserves a completion appended after the replacement snapshot for reload replay', async () => {
    const previous = sessions('Previous')
    saveSessions(previous)
    let appended = false
    const { result } = setup({
      stageSessions: (data) => {
        const saved = saveSessions(data)
        if (!appended) {
          appended = true
          recordPendingCompletion(previous, followerSessions('Previous'))
        }
        return saved
      },
    })
    const candidate = sessions('Imported')

    let committed = false
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: candidate,
        settingsData: DEFAULT_SETTINGS,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })

    expect(committed).toBe(true)
    expect(loadSessions().sessions[0]?.solves).toEqual([])
    const pending = loadPendingCompletion()
    expect(pending.status).toBe('ok')
    if (pending.status !== 'ok') return
    expect(
      pending.completion.entries.flatMap((entry) =>
        entry.solves.map((solve) => solve.id),
      ),
    ).toEqual(['buffered-A'])

    expect(applyPendingCompletionAtStartup()).toEqual({ ok: true })
    expect(loadSessions().sessions[0]?.solves).toEqual([
      expect.objectContaining({ id: 'buffered-A', event: '333' }),
    ])
    expect(loadPendingCompletion().status).toBe('none')
  })

  it('keeps the buffer when the replacement collection cannot be saved', async () => {
    const previous = sessions('Previous')
    saveSessions(previous)
    expect(
      recordPendingCompletion(previous, followerSessions('Previous')),
    ).toBe(true)
    const { result, onNotify } = setup({
      stageSessions: () => false,
    })

    let committed = true
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: sessions('Imported'),
        settingsData: DEFAULT_SETTINGS,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })

    expect(committed).toBe(false)
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringContaining('sessions could not be saved'),
    )
    expect(loadSessions().sessions[0]?.name).toBe('Previous')
    expect(loadPendingCompletion().status).toBe('ok')
  })

  it('blocks replacement while Undo recovery is still pending', async () => {
    const pending = createPendingSolveRestore(
      {
        id: 'pending-solve',
        event: '333',
        rawMs: 10_000,
        penalty: 'none',
        scramble: "R U R' U'",
        comment: '',
        createdAt: 1_700_000_000_000,
      },
      0,
      'missing-session',
    )
    expect(addPendingSolveRestore(pending)).toBe(true)
    const { result, onNotify } = setup()

    let committed = true
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: sessions('Blocked'),
        settingsData: DEFAULT_SETTINGS,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })

    expect(committed).toBe(false)
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringContaining('pending Undo recovery'),
    )
    expect(loadSessions().sessions[0]?.name).toBe('Previous')
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
  })

  it('rolls back every captured key when the Training write fails', async () => {
    const previousTrainingRaw = localStorage.getItem(TRAINING_STORAGE_KEY)
    const replaceTraining = vi.fn()
    const { result, onNotify } = setup({
      stageTraining: () => ({
        ok: false,
        reason: 'write',
        error: 'synthetic Training write failure',
      }),
      replaceTraining,
    })
    const candidate = sessions('Imported')
    const nextSettings: Settings = { ...DEFAULT_SETTINGS, theme: 'dark' }

    let committed = true
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: candidate,
        settingsData: nextSettings,
        trainingData: closedTrainingHistory(),
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })

    expect(committed).toBe(false)
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringContaining('Training history could not be saved'),
    )
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringContaining('Nothing was replaced'),
    )
    expect(loadSessions().sessions[0]?.name).toBe('Previous')
    expect(loadSettings().theme).toBe(DEFAULT_SETTINGS.theme)
    expect(localStorage.getItem(TRAINING_STORAGE_KEY)).toBe(previousTrainingRaw)
    expect(replaceTraining).not.toHaveBeenCalled()
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
  })

  it('adopts committed Training bytes only after the durable commit marker', async () => {
    const training = closedTrainingHistory()
    const raw = serializeTrainingData(training)
    const replaceTraining = vi.fn()
    const onSuccess = vi.fn()
    const { result, onNotify } = setup({ replaceTraining, onSuccess })
    const candidate = sessions('Imported')

    let committed = false
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: candidate,
        settingsData: DEFAULT_SETTINGS,
        trainingData: training,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess,
      })
    })

    expect(committed).toBe(true)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(onNotify).toHaveBeenCalledWith('Imported')
    expect(replaceTraining).toHaveBeenCalledWith(training, raw)
    expect(localStorage.getItem(TRAINING_STORAGE_KEY)).toBe(raw)
    expect(loadSessions().sessions[0]?.name).toBe('Imported')
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
  })

  it('blocks a Training restore before any key changes when local Training is busy', async () => {
    const previousTrainingRaw = localStorage.getItem(TRAINING_STORAGE_KEY)
    const { result, onNotify } = setup({
      replaceTraining: vi.fn(),
      trainingBlockedReason: () => 'An active Training session is open.',
    })

    let committed = true
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: sessions('Imported'),
        settingsData: DEFAULT_SETTINGS,
        trainingData: closedTrainingHistory(),
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })

    expect(committed).toBe(false)
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringContaining('An active Training session is open.'),
    )
    expect(loadSessions().sessions[0]?.name).toBe('Previous')
    expect(localStorage.getItem(TRAINING_STORAGE_KEY)).toBe(previousTrainingRaw)
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
  })

  it('leaves local Training untouched when the plan has no Training section', async () => {
    const previousTrainingRaw = localStorage.getItem(TRAINING_STORAGE_KEY)
    const replaceTraining = vi.fn()
    const { result } = setup({ replaceTraining })

    let committed = false
    await act(async () => {
      committed = await result.current({
        kind: 'native-import',
        sessionsData: sessions('Imported'),
        settingsData: DEFAULT_SETTINGS,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })

    expect(committed).toBe(true)
    expect(localStorage.getItem(TRAINING_STORAGE_KEY)).toBe(previousTrainingRaw)
    expect(replaceTraining).not.toHaveBeenCalled()
  })

  it('repairs an unreadable Training key and restores its exact bytes on rollback', async () => {
    localStorage.setItem(TRAINING_STORAGE_KEY, '{unreadable-training')
    const replaceTraining = vi.fn()
    const training = closedTrainingHistory()
    const raw = serializeTrainingData(training)

    const committedRun = setup({ replaceTraining })
    let committed = false
    await act(async () => {
      committed = await committedRun.result.current({
        kind: 'native-import',
        sessionsData: sessions('Imported'),
        settingsData: DEFAULT_SETTINGS,
        trainingData: training,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })
    expect(committed).toBe(true)
    expect(localStorage.getItem(TRAINING_STORAGE_KEY)).toBe(raw)
    expect(replaceTraining).toHaveBeenCalledWith(training, raw)

    // A second attempt with a failing Training writer proves the journal kept
    // the original unreadable bytes rather than a parsed empty fallback.
    saveSessions(sessions('Previous'))
    localStorage.setItem(TRAINING_STORAGE_KEY, '{unreadable-training')
    const failingRun = setup({
      stageTraining: () => ({
        ok: false,
        reason: 'write',
        error: 'synthetic Training write failure',
      }),
      replaceTraining: vi.fn(),
    })
    let rolledBack = true
    await act(async () => {
      rolledBack = await failingRun.result.current({
        kind: 'native-import',
        sessionsData: sessions('Imported'),
        settingsData: DEFAULT_SETTINGS,
        trainingData: training,
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })
    expect(rolledBack).toBe(false)
    expect(failingRun.onNotify).toHaveBeenCalledWith(
      expect.stringContaining('Nothing was replaced'),
    )
    expect(localStorage.getItem(TRAINING_STORAGE_KEY)).toBe('{unreadable-training')
    expect(loadSessions().sessions[0]?.name).toBe('Previous')
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
  })
})

describe('useDurableReplacement provenance guard', () => {
  beforeEach(() => {
    localStorage.clear()
    saveSessions(sessions('Previous'))
    saveSettings(DEFAULT_SETTINGS)
    saveLocalDeletions({ version: 1, deviceId: 'device-test', tombstones: [] })
  })

  it('blocks every candidate write when sync provenance cannot be validated', async () => {
    const corrupt = '{not valid provenance'
    localStorage.setItem(LOCAL_DELETIONS_KEY, corrupt)
    const beforeSessions = localStorage.getItem('cubelab:sessions:v1')
    const { result, onNotify } = setup()
    let replaced = true
    await act(async () => {
      replaced = await result.current({
        kind: 'native-import',
        sessionsData: sessions('Candidate'),
        settingsData: { ...DEFAULT_SETTINGS, theme: 'dark' },
        successMessage: 'Imported',
        failurePrefix: 'Import blocked',
        onSuccess: vi.fn(),
      })
    })
    expect(replaced).toBe(false)
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringContaining('Deletion records'),
    )
    expect(localStorage.getItem('cubelab:sessions:v1')).toBe(beforeSessions)
    expect(localStorage.getItem(LOCAL_DELETIONS_KEY)).toBe(corrupt)
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
  })
})

describe('useDurableReplacement with the local database', () => {
  let idb: IDBFactory
  beforeEach(async () => {
    localStorage.clear()
    saveSessions(sessions('Previous'))
    saveSettings({ ...DEFAULT_SETTINGS, theme: 'light' })
    saveLocalDeletions({ version: 1, deviceId: 'device-test', tombstones: [] })
    expect(stageTrainingSnapshot(closedTrainingHistory()).ok).toBe(true)
    idb = createMemoryIdb()
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    expect(await migrateLocalStorageInto(opened.database, localStorage)).toEqual({ ok: true })
  })
  afterEach(() => installApplicationRepository(null))

  function history(name: string, count: number): SessionsData {
    const base = sessions(name)
    return {
      ...base,
      sessions: [{
        ...base.sessions[0]!,
        solves: Array.from({ length: count }, (_, index) => ({
          id: `solve-${index}`, event: '333' as const, rawMs: 10_000 + index, penalty: 'none' as const,
          scramble: "R U R' U' F2 L2 D B2 U' R2 F' D2 L U2 B R' F2 D' L2 U", comment: '',
          createdAt: 1_700_000_000_000 + index,
        })).reverse(),
      }],
    }
  }
  const plan = (sessionsData: SessionsData) => ({
    sessionsData, successMessage: 'Imported', failurePrefix: 'Import blocked', onSuccess: vi.fn(),
  })
  async function reopen() {
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    return getApplicationRepository()!
  }

  it('replaces a history too large for the localStorage journal', async () => {
    const repository = getApplicationRepository()!
    expect(await repository.saveSessions(history('Large', 24_000))).toBe(true)
    const { result, onNotify } = setup({ replaceTraining: vi.fn() })
    await act(async () => {
      expect(await result.current({ ...plan(history('Restored', 24_000)), kind: 'native-import', settingsData: DEFAULT_SETTINGS })).toBe(true)
    })
    expect(onNotify).toHaveBeenCalledWith('Imported')
    expect(localStorage.getItem('cubelab:replacement:v1')).toBeNull()
    const saved = (await reopen()).getSessionsData()
    expect(saved.sessions[0]?.name).toBe('Restored')
    expect(saved.sessions[0]?.solves).toHaveLength(24_000)
  }, 60_000)

  it('forgets the current Drive backup when a file replaces the data, but not when sessions are added', async () => {
    const current = { backupId: 'saved', createdAt: '2026-12-30T12:00:00.000Z', deviceLabel: 'Laptop', revision: 1 }
    noteBackupSaved(current)
    const { result } = setup({ replaceTraining: vi.fn() })
    await act(async () => {
      expect(await result.current({ ...plan(sessions('Added')), kind: 'additive-import' })).toBe(true)
    })
    expect(loadCurrentBackup()).toEqual(current)
    await act(async () => {
      expect(await result.current({ ...plan(sessions('Imported')), kind: 'native-import', settingsData: DEFAULT_SETTINGS })).toBe(true)
    })
    expect(loadCurrentBackup()).toBeNull()
  })

  it('keeps settings, Training and the backup count when a csTimer import adds sessions', async () => {
    const repository = getApplicationRepository()!
    const training = repository.getCommittedTrainingRaw()
    await repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 7 })))
    const replaceTraining = vi.fn()
    const { result } = setup({ replaceTraining })
    const added = history('Added', 3)
    const previous = repository.getSessionsData()
    await act(async () => {
      expect(await result.current({
        ...plan({ ...previous, sessions: [...previous.sessions, { ...added.sessions[0]!, id: 'added' }] }),
        kind: 'additive-import',
      })).toBe(true)
    })
    const reopened = await reopen()
    expect(reopened.getSessionsData().sessions.map(session => session.name)).toEqual(['Previous', 'Added'])
    expect(reopened.getCommittedTrainingRaw()).toBe(training)
    expect(replaceTraining).not.toHaveBeenCalled()
    const settings = reopened.settingsSnapshot()
    expect(settings.ok && settings.settings.theme).toBe('light')
    expect((await reopened.readSchedule()).pending).toBe(7)
  })

  it('keeps the previous data when the import is interrupted', async () => {
    const { result, onNotify } = setup()
    const repository = getApplicationRepository()!
    const replace = repository.replacePortableData.bind(repository)
    vi.spyOn(repository, 'replacePortableData').mockImplementation((data, revision, options) =>
      replace(data, revision, { ...options, interruptAtChunk: 0 }))
    await act(async () => {
      expect(await result.current({ ...plan(sessions('Imported')), kind: 'native-import', settingsData: DEFAULT_SETTINGS })).toBe(false)
    })
    expect(onNotify).toHaveBeenCalledWith(expect.stringContaining('Local data was not changed'))
    expect((await reopen()).getSessionsData().sessions[0]?.name).toBe('Previous')
  })

  /** A second tab on the same database, then back to the first. */
  async function inAnotherTab(change: (other: ApplicationRepository) => Promise<boolean>) {
    const first = getApplicationRepository()!
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    expect(await change(getApplicationRepository()!)).toBe(true)
    installApplicationRepository(first)
    await first.refresh()
  }
  const renamed = (name: string) => (other: ApplicationRepository) => other.saveSessions({
    ...other.getSessionsData(),
    sessions: other.getSessionsData().sessions.map(session => ({ ...session, name, updatedAt: session.updatedAt + 1 })),
  })

  it.each<[string, (other: ApplicationRepository) => Promise<boolean>]>([
    ['session', renamed('Edited')],
    ['settings', other => other.saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark' })],
    ['Training', other => {
      const data = closedTrainingHistory()
      const next = { ...data, attempts: data.attempts.map(attempt => ({ ...attempt, rawMs: 4_321 })) }
      return other.persistTraining(next, serializeTrainingData(next))
    }],
  ])('asks again when a %s change was saved after the import was reviewed', async (_kind, change) => {
    const repository = getApplicationRepository()!
    let reviewedRevision = repository.contentRevision()
    await inAnotherTab(change)
    const kept = [repository.getCommittedSessionsRaw(), repository.getCommittedSettingsRaw(), repository.getCommittedTrainingRaw()]
    const { result, onNotify } = setup({ replaceTraining: vi.fn() })
    const run = () => result.current({
      ...plan(sessions('Imported')), kind: 'native-import', settingsData: DEFAULT_SETTINGS,
      trainingData: closedTrainingHistory(), reviewedRevision,
      onStale: () => { reviewedRevision = repository.contentRevision() },
    })
    await act(async () => { expect(await run()).toBe(false) })
    expect(onNotify).not.toHaveBeenCalled()
    expect([repository.getCommittedSessionsRaw(), repository.getCommittedSettingsRaw(), repository.getCommittedTrainingRaw()]).toEqual(kept)
    await act(async () => { expect(await run()).toBe(true) })
    expect((await reopen()).getSessionsData().sessions[0]?.name).toBe('Imported')
  })

  it('does not add sessions to a collection that is missing a saved change', async () => {
    const repository = getApplicationRepository()!
    const stale = repository.getSessionsData()
    await inAnotherTab(renamed('Edited'))
    const { result, onNotify } = setup()
    const add = (base: SessionsData) => result.current({
      ...plan({ ...base, sessions: [...base.sessions, { ...history('Added', 1).sessions[0]!, id: 'added' }] }),
      kind: 'additive-import', basedOn: base,
    })
    await act(async () => { expect(await add(stale)).toBe(false) })
    expect(onNotify).toHaveBeenCalledWith(expect.stringContaining('Nothing was replaced'))
    await act(async () => { expect(await add(repository.getSessionsData())).toBe(true) })
    expect((await reopen()).getSessionsData().sessions.map(session => session.name)).toEqual(['Edited', 'Added'])
  })

  it('keeps an edit saved between the last check and the replacement', async () => {
    const repository = getApplicationRepository()!
    const { result } = setup()
    const note = repository.noteRevision.bind(repository)
    vi.spyOn(repository, 'noteRevision').mockImplementationOnce(async () => {
      const revision = await note()
      void renamed('Edited')(repository)
      return revision
    })
    await act(async () => {
      expect(await result.current({ ...plan(sessions('Imported')), kind: 'native-import', settingsData: DEFAULT_SETTINGS })).toBe(false)
    })
    expect((await reopen()).getSessionsData().sessions[0]?.name).toBe('Edited')
  })

  it('includes a buffered completion and clears it', async () => {
    const previous = getApplicationRepository()!.getSessionsData()
    expect(recordPendingCompletion(previous, followerSessions('Previous'))).toBe(true)
    const { result } = setup()
    await act(async () => {
      expect(await result.current({ ...plan(sessions('Imported')), kind: 'native-import', settingsData: DEFAULT_SETTINGS })).toBe(true)
    })
    expect((await reopen()).getSessionsData().sessions[0]?.solves.map(solve => solve.id)).toEqual(['buffered-A'])
    expect(loadPendingCompletion().status).toBe('none')
  })
})
