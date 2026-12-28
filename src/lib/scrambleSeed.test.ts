// @vitest-environment jsdom
import cubingPackage from '../../node_modules/cubing/package.json'
import { afterEach, describe, expect, it } from 'vitest'
import golden from '../../tests/fixtures/seed-scrambles.json'
import { PRACTICE_EVENTS } from './events'
import { generateScramble } from './scramble'
import {
  formatSeedCode,
  loadStoredSeed,
  parseSeedCode,
  saveStoredSeed,
  SEED_CUBING_VERSION,
  SEED_STORAGE_KEY,
  SEED_VERSION,
  seededScrambleKey,
} from './scrambleSeed'
import { SeededRandom } from './seededRandom'

const expected: Record<string, string[]> = golden.scrambles

afterEach(() => localStorage.clear())

describe('seed codes', () => {
  it('reads a bare seed and a full code the same way', () => {
    expect(parseSeedCode('Friday')).toEqual({ ok: true, seed: 'friday' })
    expect(parseSeedCode(` ${formatSeedCode('friday')} `)).toEqual({ ok: true, seed: 'friday' })
    expect(parseSeedCode('2026-12-28')).toEqual({ ok: true, seed: '2026-12-28' })
    expect(parseSeedCode('club night')).toEqual({ ok: true, seed: 'club-night' })
  })

  it('refuses a code made by another version and says which side is behind', () => {
    const newer = parseSeedCode(`friday.${SEED_VERSION + 1}`)
    expect(newer).toMatchObject({ ok: false, message: expect.stringContaining('newer CubeLab') })
    const older = parseSeedCode(`friday.${SEED_VERSION - 1}`)
    expect(older).toMatchObject({ ok: false, message: expect.stringContaining('older CubeLab') })
  })

  it.each(['', '.1', 'a/b', 'é', '-', 'a.b', 'x'.repeat(25)])('refuses %j', (text) => {
    expect(parseSeedCode(text).ok).toBe(false)
  })
})

describe('stored seed', () => {
  it('round-trips and ignores damaged data', () => {
    const value = { version: SEED_VERSION, seed: 'friday', positions: { 333: 4 } }
    saveStoredSeed(value)
    expect(loadStoredSeed()).toEqual(value)
    for (const bad of ['{', '[]', '{"version":1,"seed":"a/b"}', '{"seed":"friday"}']) {
      localStorage.setItem(SEED_STORAGE_KEY, bad)
      expect(loadStoredSeed()).toBeNull()
    }
    saveStoredSeed(null)
    expect(localStorage.getItem(SEED_STORAGE_KEY)).toBeNull()
  })
})

describe('repeatable scrambles', () => {
  it('gives every scramble its own key', () => {
    const at = (seed: string, number: number, event = '333', size?: number, leg?: number) =>
      seededScrambleKey({ seed, number }, event, size, leg)
    const keys = [
      at('a', 1), at('a', 2), at('b', 1), at('a', 1, '333oh'),
      at('a', 1, 'cubennn', 8), at('a', 1, 'cubennn', 9), at('a', 1, '333mbf', undefined, 1),
    ]
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('fills any typed array from the same stream', () => {
    const bytes = new SeededRandom('key').fill(new Uint8Array(8))
    const words = new SeededRandom('key').fill(new Uint32Array(2))
    expect(new Uint8Array(words.buffer)).toEqual(bytes)
    expect(new SeededRandom('other').fill(new Uint8Array(8))).not.toEqual(bytes)
  })

  // A failure here or in e2e/scramble-seed.spec.ts means people on the old and
  // new versions would get different scrambles from one code. Raise
  // SEED_VERSION, then save the new scrambles.
  it('was checked against the installed cubing.js', () => {
    expect(cubingPackage.version).toBe(SEED_CUBING_VERSION)
  })

  it('matches the saved scrambles of this seed version', async () => {
    expect(golden.version).toBe(SEED_VERSION)
    const local = PRACTICE_EVENTS.filter((event) => !event.scrambleEventId && !event.relay)
    const made: Record<string, string[]> = {}
    for (const { id } of local) {
      made[id] = []
      for (const number of [1, 2]) {
        made[id].push(await generateScramble(id, { seeded: { seed: golden.seed, number } }))
      }
    }
    if (process.env.SAVE_SEED_SCRAMBLES) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(
        'tests/fixtures/seed-scrambles.json',
        `${JSON.stringify({ ...golden, version: SEED_VERSION, scrambles: { ...expected, ...made } }, null, 2)}\n`,
      )
      return
    }
    for (const id of Object.keys(made)) expect(made[id], id).toEqual(expected[id])
    // An ordinary scramble afterwards is random again.
    const ordinary = await Promise.all([generateScramble('888'), generateScramble('888')])
    expect(ordinary[0]).not.toBe(ordinary[1])
  })
})
