import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { StorageLike } from '../storage'
import {
  clearMatchDeletionTombstones,
  createEmptyMatchesData,
  createMatchesBackupSection,
  loadMatchDeletions,
  MATCH_DELETIONS_KEY,
  parseMatchesBackupSection,
  parseMatchesData,
  recordMatchDeletion,
  revokeMatchDeletion,
  serializeMatchesData,
} from './storage'

const FIXTURES = join(process.cwd(), 'tests/fixtures/storage')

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

describe('multiplayer storage validation and fixtures', () => {
  it('round-trips the frozen matches-v1 fixture cleanly', () => {
    const raw = readFileSync(join(FIXTURES, 'matches-v1.json'), 'utf8')
    const parsed = parseMatchesData(JSON.parse(raw))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.matches).toHaveLength(1)
    expect(parsed.data.matches[0]?.rounds).toHaveLength(3)
    const serialized = serializeMatchesData(parsed.data)
    expect(parseMatchesData(JSON.parse(serialized))).toEqual(parsed)

    const section = createMatchesBackupSection(parsed.data)
    const parsedSection = parseMatchesBackupSection(section)
    expect(parsedSection.ok && parsedSection.section.data).toEqual(parsed.data)
  })

  it('rejects future and malformed frozen fixtures fail-closed', () => {
    const future = JSON.parse(readFileSync(join(FIXTURES, 'matches-future.json'), 'utf8'))
    const malformed = JSON.parse(readFileSync(join(FIXTURES, 'matches-malformed.json'), 'utf8'))
    expect(parseMatchesData(future)).toMatchObject({ ok: false, reason: 'unsupported-version' })
    expect(parseMatchesData(malformed)).toMatchObject({ ok: false, reason: 'invalid-schema' })
  })

  it('rejects duplicate names, forbidden hardware IDs, invalid dates, ineligible events, and inconsistent untimed results', () => {
    const valid = JSON.parse(readFileSync(join(FIXTURES, 'matches-v1.json'), 'utf8'))
    const baseMatch = valid.matches[0]

    const cases = [
      // Duplicate player names (case-insensitive)
      { ...valid, matches: [{ ...baseMatch, players: { left: { name: 'Alex', inputKind: 'keyboard' }, right: { name: 'alex', inputKind: 'gan' } } }] },
      // Hardware IDs / tokens forbidden
      { ...valid, matches: [{ ...baseMatch, bluetoothDeviceId: 'AA:BB:CC' }] },
      { ...valid, matches: [{ ...baseMatch, players: { ...baseMatch.players, left: { ...baseMatch.players.left, deviceId: 'mic-1' } } }] },
      // Ineligible event (333fm / misc)
      { ...valid, matches: [{ ...baseMatch, event: '333fm' }] },
      { ...valid, matches: [{ ...baseMatch, event: 'misc' }] },
      // targetWins out of bounds
      { ...valid, matches: [{ ...baseMatch, targetWins: 0 }] },
      { ...valid, matches: [{ ...baseMatch, targetWins: 100 }] },
      // Untimed non-DNF result
      {
        ...valid,
        matches: [{
          ...baseMatch,
          rounds: [{
            ...baseMatch.rounds[0],
            seats: { ...baseMatch.rounds[0].seats, left: { ...baseMatch.rounds[0].seats.left, rawMs: null, penalty: 'none' } },
          }],
          roundOrder: [baseMatch.rounds[0].id],
        }],
      },
      // Invalid roundOrder mismatch
      { ...valid, matches: [{ ...baseMatch, roundOrder: ['wrong-id', 'round-fixture-2', 'round-fixture-3'] }] },
      // Unrepresentable JS date
      { ...valid, matches: [{ ...baseMatch, createdAt: 9e15 }] },
      // Draft referencing unknown match
      { ...valid, draft: { matchId: 'missing', roundId: 'r9', ordinal: 1, scramble: 'R U', phase: 'review', seats: { left: null, right: null }, updatedAt: 1_700_000_000_000 } },
    ]

    for (const bad of cases) {
      expect(parseMatchesData(bad).ok).toBe(false)
    }
    expect(parseMatchesData(createEmptyMatchesData()).ok).toBe(true)
  })

  it('tracks local match deletion tombstones for Undo and clear', () => {
    const storage = new MemoryStorage()
    expect(recordMatchDeletion('match-1', storage, 1000)).toBe(true)
    const afterDelete = loadMatchDeletions(storage)
    expect(afterDelete?.tombstones).toHaveLength(1)
    expect(afterDelete?.tombstones[0]?.id).toBe('match-1')

    expect(revokeMatchDeletion('match-1', storage, 1500)).toBe(true)
    expect(loadMatchDeletions(storage)?.tombstones[0]?.restoredAt).toBe(1500)

    expect(clearMatchDeletionTombstones(storage)).toBe(true)
    expect(loadMatchDeletions(storage)?.tombstones).toEqual([])

    // Corrupt tombstone record fails closed and is not overwritten.
    storage.setItem(MATCH_DELETIONS_KEY, '{bad')
    expect(loadMatchDeletions(storage)).toBeNull()
    expect(recordMatchDeletion('match-2', storage, 2000)).toBe(false)
  })
})
