import { beforeEach, describe, expect, it } from 'vitest'
import type { PuzzleEvent, Session } from '../types'
import frozen from '../../tests/fixtures/storage/backup-after-pb-v1.json'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import {
  coverSealedPersonalBests,
  isPersonalBest,
  loadPersonalBestBackup,
  PERSONAL_BEST_BACKUP_KEY,
  personalBestBackupDue,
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
const best = (sessions: Session[]) => isPersonalBest(sessions, 'now0', DEFAULT_AVERAGE_TRIMMING)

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
    expect(best([session('now', [13000, 14000, 14000, 13000, 5000, 20000])])).toBe(true)
    expect(best([session('now', [13000, 13000, 13000, 13000, 5000])])).toBe(false)
    expect(best([session('now', [13000, 13000, 13000, 13000, 5000]), session('old', [5000, 14000, 14000, 14000, 14000])])).toBe(true)
    expect(best([session('now', [13000, 13000, 13000, 13000, 5000]), session('old', [5000, 12000, 12000, 12000, 12000])])).toBe(false)
  })

  it('finds an ao12 best while the single and ao5 are not', () => {
    const fast = session('old', [5000, 10000, 10000, 10000, 10000])
    const now = session('now', [15000, 15000, ...Array<number>(10).fill(16000), 17000])
    expect(best([now, fast])).toBe(true)
    expect(best([session('now', Array<number>(14).fill(15000)), fast])).toBe(false)
  })
})

describe('personal best backup record', () => {
  beforeEach(() => localStorage.clear())
  const store = (value: unknown) => localStorage.setItem(PERSONAL_BEST_BACKUP_KEY, JSON.stringify(value))

  it('defaults to on, reads the frozen record and reads unknown or damaged ones as off', () => {
    expect(loadPersonalBestBackup().enabled).toBe(true)
    expect(personalBestBackupDue()).toBe(false)
    setPersonalBestBackup(false)
    expect(loadPersonalBestBackup().enabled).toBe(false)
    store(frozen)
    expect(loadPersonalBestBackup()).toEqual(frozen)
    expect(personalBestBackupDue()).toBe(true)
    for (const bad of [{ ...frozen, version: 2 }, { ...frozen, latest: -1 }, { ...frozen, covered: 8 }, 'x']) {
      store(bad)
      expect(loadPersonalBestBackup().enabled).toBe(false)
    }
  })

  it('keeps a best saved after the snapshot due, and clears on restore or re-enable', () => {
    store(frozen)
    sealPersonalBests()
    store({ ...loadPersonalBestBackup(), solves: 8, latest: 8 })
    coverSealedPersonalBests()
    expect(loadPersonalBestBackup().covered).toBe(7)
    expect(personalBestBackupDue()).toBe(true)
    resetPersonalBests()
    expect(loadPersonalBestBackup().enabled).toBe(true)
    expect(personalBestBackupDue()).toBe(false)
    store(frozen)
    setPersonalBestBackup(true)
    expect(personalBestBackupDue()).toBe(false)
  })
})
