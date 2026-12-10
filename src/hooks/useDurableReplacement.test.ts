import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { MutableRefObject } from 'react'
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
  const timerStatusRef = { current: 'idle' } as MutableRefObject<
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
