import { beforeEach, describe, expect, it } from 'vitest'
import type { PuzzleEvent, Session } from '../types'
import frozenV1 from '../../tests/fixtures/storage/backup-after-pb-v1.json'
import frozen from '../../tests/fixtures/storage/backup-after-pb-v2.json'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import {
  coverSealedPersonalBests,
  loadPersonalBestBackup,
  PERSONAL_BEST_BACKUP_KEY,
  personalBestBackupDue,
  personalBestKinds,
  resetPersonalBests,
  sealPersonalBests,
  setPersonalBestBackup,
} from './personalBestBackup'

/** Times are newest first; the newest solve is `<id>0`. */
function session(id: string, times: number[], event: PuzzleEvent = '333'): Session {
  return {
    id, name: id, createdAt: 1, updatedAt: 2, event,
    solves: times.map((rawMs, index) => ({
      id: id + index, event, rawMs, penalty: 'none', scramble: 'R', createdAt: 100 - index, comment: '',
    })),
  }
}
const kinds = (sessions: Session[]) => personalBestKinds(sessions, 'now0', DEFAULT_AVERAGE_TRIMMING)
const best = (sessions: Session[]) => kinds(sessions).length > 0

describe('personal best detection', () => {
  it('compares singles by event across sessions and needs an earlier mark', () => {
    expect(best([session('now', [10000])])).toBe(false)
    expect(best([session('now', [10000, 11000])])).toBe(true)
    expect(best([session('now', [10000, 10000])])).toBe(false)
    expect(best([session('now', [10000]), session('old', [12000])])).toBe(true)
    expect(best([session('now', [10000, 11000]), session('old', [9000])])).toBe(false)
    expect(best([session('now', [10000, 11000]), session('two', [2000], '222')])).toBe(true)
  })

  it('uses penalties and ignores DNF', () => {
    const now = session('now', [10000, 11000])
    now.solves[0]!.penalty = '+2'
    expect(best([now])).toBe(false)
    now.solves[0]!.penalty = 'dnf'
    expect(best([now])).toBe(false)
  })

  it('finds an ao5 best without a best single, within one session only', () => {
    // 13.33 beats 13.67; the best single stays 5.
    expect(kinds([session('now', [13000, 14000, 14000, 13000, 5000, 20000])])).toEqual(['ao5'])
    expect(best([session('now', [13000, 13000, 13000, 13000, 5000])])).toBe(false)
    expect(best([session('now', [13000, 13000, 13000, 13000, 5000]), session('old', [5000, 14000, 14000, 14000, 14000])])).toBe(true)
    expect(best([session('now', [13000, 13000, 13000, 13000, 5000]), session('old', [5000, 12000, 12000, 12000, 12000])])).toBe(false)
  })

  it('finds an ao12 best while the single and ao5 are not', () => {
    const fast = session('old', [5000, 10000, 10000, 10000, 10000])
    const now = session('now', [15000, 15000, ...Array<number>(10).fill(16000), 17000])
    expect(kinds([now, fast])).toEqual(['ao12'])
    expect(personalBestKinds([now, fast], 'now0', DEFAULT_AVERAGE_TRIMMING, ['single', 'ao5'])).toEqual([])
    expect(best([session('now', Array<number>(14).fill(15000)), fast])).toBe(false)
  })
})

describe('personal best backup record', () => {
  beforeEach(() => localStorage.clear())
  const store = (value: unknown) => localStorage.setItem(PERSONAL_BEST_BACKUP_KEY, JSON.stringify(value))

  const all = (value: boolean) => ({ single: value, ao5: value, ao12: value })

  it('defaults to all on, reads the frozen record and reads unknown or damaged ones as off', () => {
    expect(loadPersonalBestBackup().enabled).toEqual(all(true))
    expect(personalBestBackupDue()).toBe(false)
    setPersonalBestBackup('ao5', false)
    expect(loadPersonalBestBackup().enabled).toEqual({ ...all(true), ao5: false })
    store(frozen)
    expect(loadPersonalBestBackup()).toEqual(frozen)
    expect(personalBestBackupDue()).toBe(true)
    for (const bad of [
      { ...frozen, version: 3 },
      { ...frozen, enabled: true },
      { ...frozen, enabled: { single: true, ao5: true } },
      { ...frozen, latest: { ...frozen.latest, ao12: -1 } },
      { ...frozen, latest: 7 },
      { ...frozen, covered: 8 },
      { ...frozenV1, latest: -1 },
      { ...frozenV1, enabled: 'yes' },
      'x',
      null,
    ]) {
      store(bad)
      expect(loadPersonalBestBackup().enabled).toEqual(all(false))
      expect(personalBestBackupDue()).toBe(false)
    }
  })

  it('applies the single v1 switch to all three kinds', () => {
    store(frozenV1)
    expect(loadPersonalBestBackup()).toEqual({
      ...frozenV1, version: 2, enabled: all(true), latest: { single: 7, ao5: 7, ao12: 7 },
    })
    expect(personalBestBackupDue()).toBe(true)
    store({ ...frozenV1, enabled: false })
    expect(loadPersonalBestBackup().enabled).toEqual(all(false))
    setPersonalBestBackup('single', true)
    expect(loadPersonalBestBackup().enabled).toEqual({ ...all(false), single: true })
    expect(personalBestBackupDue()).toBe(false)
  })

  it('forgets a waiting best only for the kind that is switched', () => {
    store({ ...frozen, enabled: all(true), latest: { single: 7, ao5: 6, ao12: 0 } })
    setPersonalBestBackup('single', false)
    expect(personalBestBackupDue()).toBe(true)
    setPersonalBestBackup('ao5', false)
    expect(personalBestBackupDue()).toBe(false)
    setPersonalBestBackup('single', true)
    expect(personalBestBackupDue()).toBe(false)
  })

  it('keeps a best saved after the snapshot due, and clears on restore', () => {
    store(frozen)
    sealPersonalBests()
    store({ ...loadPersonalBestBackup(), solves: 8, latest: { ...frozen.latest, single: 8 } })
    coverSealedPersonalBests()
    expect(loadPersonalBestBackup().covered).toBe(7)
    expect(personalBestBackupDue()).toBe(true)
    resetPersonalBests()
    expect(loadPersonalBestBackup().enabled).toEqual(frozen.enabled)
    expect(personalBestBackupDue()).toBe(false)
  })
})
