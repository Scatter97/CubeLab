import { beforeEach, describe, expect, it } from 'vitest'
import {
  abortOpenBackupSeal,
  automaticBackupDue,
  beginBackupSeal,
  completeOpenBackupSeal,
  loadBackupSchedule,
  resetBackupProgress,
  setBackupScheduleMode,
  settleTimerSolves,
  watchTimerSolve,
} from './backupSchedule'
import type { StorageLike } from './storage'

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
  removeItem(key: string): void {
    this.values.delete(key)
  }
}

describe('automatic backup schedule', () => {
  let storage: MemoryStorage

  beforeEach(() => {
    storage = new MemoryStorage()
  })

  it('stays off and does not count solves until a schedule is chosen', () => {
    expect(loadBackupSchedule(storage).mode).toBe('off')
    watchTimerSolve('solve-1', storage)
    settleTimerSolves(new Set(['solve-1']), new Set(), storage)
    expect(loadBackupSchedule(storage).pending).toBe(0)
    expect(automaticBackupDue(loadBackupSchedule(storage))).toBe(false)
  })

  it('counts a durable +2 or DNF once and starts over when the interval changes', () => {
    setBackupScheduleMode('25', storage)
    watchTimerSolve('plus-two', storage)
    watchTimerSolve('dnf', storage)
    watchTimerSolve('plus-two', storage)
    const counted = settleTimerSolves(new Set(['plus-two', 'dnf']), new Set(), storage)
    expect(counted.pending).toBe(2)
    setBackupScheduleMode('100', storage)
    expect(loadBackupSchedule(storage)).toMatchObject({ mode: '100', pending: 0, awaiting: [] })
  })

  it('keeps solves saved after the snapshot and resets only the covered count', () => {
    setBackupScheduleMode('25', storage)
    const state = loadBackupSchedule(storage)
    state.pending = 25
    storage.setItem('cubelab:full-backup-schedule:v1', JSON.stringify(state))
    beginBackupSeal(storage)
    watchTimerSolve('later', storage)
    settleTimerSolves(new Set(['later']), new Set(), storage)
    expect(loadBackupSchedule(storage).duringSeal).toBe(1)
    completeOpenBackupSeal(storage)
    expect(loadBackupSchedule(storage)).toMatchObject({ pending: 1, sealing: false, duringSeal: 0 })
    expect(automaticBackupDue(loadBackupSchedule(storage))).toBe(false)
  })

  it('does not reset the counter when the upload fails', () => {
    setBackupScheduleMode('25', storage)
    const state = loadBackupSchedule(storage)
    state.pending = 25
    storage.setItem('cubelab:full-backup-schedule:v1', JSON.stringify(state))
    beginBackupSeal(storage)
    abortOpenBackupSeal(undefined, storage)
    expect(loadBackupSchedule(storage).pending).toBe(25)
    expect(loadBackupSchedule(storage).sealing).toBe(false)
  })

  it('resets progress after a restore without turning the schedule off', () => {
    setBackupScheduleMode('100', storage)
    const state = loadBackupSchedule(storage)
    state.pending = 40
    storage.setItem('cubelab:full-backup-schedule:v1', JSON.stringify(state))
    resetBackupProgress(storage)
    expect(loadBackupSchedule(storage)).toMatchObject({ mode: '100', pending: 0, awaiting: [] })
  })
})
