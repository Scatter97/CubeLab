import { describe, expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { mergeBackupData } from './backupMerge'
import { SeededRandom } from './seededRandom'
import { countDuplicateSolves, solveKeys } from './solveKeys'
import { DEFAULT_SETTINGS } from './storage'

const solve = (id: string, rawMs: number, more: Partial<Solve> = {}): Solve => ({
  id, event: '333', rawMs, penalty: 'none', scramble: "R U R' U'", comment: '', createdAt: 1_790_000_000_000, ...more,
})
const session = (id: string, solves: Solve[]): Session => ({
  id, name: id, event: '333', createdAt: 1, updatedAt: 1, solves,
})
const count = (local: Session[], backup: Session[]) => countDuplicateSolves(solveKeys(local), solveKeys(backup))

describe('duplicate solves', () => {
  it('matches by ID after an edit, and by content under another ID', () => {
    const local = [session('a', [solve('1', 10_000, { penalty: '+2', comment: 'edited here' }), solve('2', 11_000)])]
    expect(count(local, [session('b', [solve('1', 10_000), solve('other', 11_000), solve('3', 12_000)])])).toBe(2)
    expect(count(local, [session('b', [solve('3', 10_000, { scramble: 'F2' }), solve('4', 11_000, { event: '222' })])])).toBe(0)
  })

  it('counts a repeated solve only as often as it is here', () => {
    const local = [session('a', [solve('1', 10_000), solve('2', 10_000)])]
    expect(count(local, [session('b', [solve('7', 10_000), solve('8', 10_000), solve('9', 10_000)])])).toBe(2)
    expect(count(local, [session('b', [solve('1', 10_000), solve('8', 10_000), solve('9', 10_000)])])).toBe(2)
  })

  it('agrees with what a merge calls a duplicate', () => {
    const random = new SeededRandom('duplicate solves')
    const pick = (size: number) => random.nextUint32() % size
    for (let round = 0; round < 40; round += 1) {
      const side = () => [0, 1].map((index) => {
        const ids = new Set(Array.from({ length: 12 }, () => pick(40) * 2 + index))
        return session(`s${index}`, [...ids].map((id) => solve(String(id), 9_000 + pick(6))))
      })
      const [local, backup] = [side(), side()]
      const data = (sessions: Session[]) => ({
        sessions: { version: 1 as const, sessions, activeSessionId: 's0' } as never, settings: DEFAULT_SETTINGS,
      })
      const { report } = mergeBackupData({ primary: data(local), incoming: data(backup), includeDeleted: true })
      expect(count(local, backup)).toBe(report.solvesDuplicateExact + report.solvesDuplicateCombined)
    }
  })
})
