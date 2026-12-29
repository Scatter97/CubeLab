import { beforeEach, describe, expect, it } from 'vitest'
import { STANDARD_LETTERS, BLIND_METHODS, blindSetupFor } from './setup'
import {
  allPairs, drillPairs, KEPT_MEMO_RESULTS, lettersOf, loadPractice, markRecall, randomCubeMemo, randomPairs, recordMemo,
  recordPair, weakness,
} from './practice'
import { pairsOf } from './words'

const LETTERS = [...STANDARD_LETTERS]
const KEY = 'cubelab:blindTrainer:v1'
const setup = blindSetupFor(BLIND_METHODS[0]!)

beforeEach(() => localStorage.clear())

describe('practice results', () => {
  it('keeps the mean of the known times and counts misses', () => {
    recordPair('CT', 1000)
    recordPair('CT', null)
    expect(recordPair('CT', 3000).pairs.CT).toEqual({ seen: 3, missed: 1, meanMs: 2000 })
    expect(recordPair('AB', null).pairs.AB).toEqual({ seen: 1, missed: 1, meanMs: null })
    expect(recordPair('AB', 900_000).pairs.AB).toEqual({ seen: 2, missed: 1, meanMs: 60_000 })
    expect(loadPractice().pairs.CT!.seen).toBe(3)
  })

  it('keeps the newest memos up to a limit', () => {
    for (let at = 1; at <= KEPT_MEMO_RESULTS + 5; at += 1) {
      recordMemo({ at, kind: 'pairs', pairs: 5, right: 5, memoMs: 10, recallMs: 10 })
    }
    const { memos } = loadPractice()
    expect(memos).toHaveLength(KEPT_MEMO_RESULTS)
    expect(memos[0]!.at).toBe(KEPT_MEMO_RESULTS + 5)
  })

  it('drops damaged results and keeps the rest', () => {
    const memo = { at: 1, kind: 'cube', pairs: 5, right: 4, memoMs: 10, recallMs: 10 }
    localStorage.setItem(KEY, JSON.stringify({
      pairs: { CT: { seen: 2, missed: 1, meanMs: 5 }, AB: { seen: 1, missed: 2, meanMs: 5 }, ABC: { seen: 1, missed: 0, meanMs: 5 }, AD: null },
      memos: [memo, { ...memo, right: 6 }, { ...memo, kind: 'x' }, null],
    }))
    expect(loadPractice()).toEqual({ pairs: { CT: { seen: 2, missed: 1, meanMs: 5 } }, memos: [memo] })
    localStorage.setItem(KEY, '{')
    expect(loadPractice()).toEqual({ pairs: {}, memos: [] })
  })
})

describe('choosing pairs', () => {
  it('puts missed pairs before new ones and new ones before known ones', () => {
    expect(weakness({ seen: 2, missed: 1, meanMs: 1000 })).toBeGreaterThan(weakness(undefined))
    expect(weakness(undefined)).toBeGreaterThan(weakness({ seen: 5, missed: 0, meanMs: 30_000 }))
    const pairs = Object.fromEntries(allPairs(LETTERS).map((pair) => [pair, { seen: 1, missed: 0, meanMs: 100 }]))
    pairs.QX = { seen: 1, missed: 1, meanMs: 100 }
    delete pairs.CT
    pairs.AB = { seen: 1, missed: 0, meanMs: 9000 }
    expect(new Set(drillPairs({ pairs, memos: [] }, LETTERS, 3, { weakest: true }))).toEqual(new Set(['QX', 'CT', 'AB']))
  })

  it('limits a round to one starting letter', () => {
    const round = drillPairs({ pairs: {}, memos: [] }, LETTERS, 40, { weakest: false, first: 'C' })
    expect(round).toHaveLength(23)
    expect(new Set(round).size).toBe(23)
    expect(round.every((pair) => pair[0] === 'C' && pair[1] !== 'C')).toBe(true)
  })

  it('never repeats a letter next to itself', () => {
    for (let round = 0; round < 30; round += 1) {
      const memo = randomPairs(LETTERS, 20)
      expect(memo).toHaveLength(40)
      expect([...memo].some((letter, index) => letter === memo[index + 1])).toBe(false)
    }
  })

  it('makes a whole 3×3 to remember', () => {
    const pieces = randomCubeMemo(setup)
    expect(pieces.map(({ piece }) => piece)).toEqual(['corners', 'edges'])
    expect(pieces.reduce((sum, { letters }) => sum + letters.length, 0)).toBeGreaterThan(8)
  })

  it('uses every letter of a mixed lettering once', () => {
    const own = { ...setup, letters: { ...setup.letters, edges: 'ABCDEFGHIJKLMNOPQRSTUVWZ' } }
    expect(lettersOf(own).join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXZ')
  })
})

describe('marking a recalled memo', () => {
  const count = (memo: string, recalled: string) => markRecall(memo, recalled).filter(Boolean).length

  it('counts each pair in its place', () => {
    expect(markRecall('ABCDE', 'ABCDE')).toEqual([true, true, true])
    expect(markRecall('ABCDEF', 'ABXDEF')).toEqual([true, false, true])
    expect(markRecall('ABCDEF', '')).toEqual([false, false, false])
  })

  it('forgives a skipped, an extra and a swapped pair for the pairs after it', () => {
    expect(markRecall('ABCDEFGH', 'ABEFGH')).toEqual([true, false, true, true])
    expect(markRecall('ABCDEF', 'ABGHCDEF')).toEqual([true, true, true])
    expect(count('ABCDEFGH', 'CDABEFGH')).toBe(3)
  })

  it('keeps a wrong letter or word to its own pair', () => {
    const memo = 'ABCDEFGHIJ'
    const oneMissed = [true, false, true, true, true]
    for (const typed of [
      'AB C EF GH IJ', 'AB CZ EF GH IJ', 'ABCZEFGHIJ', 'ab c? ef gh ij',
      'Abbey, Crown, Elf, Ghost, Injection', 'Abbey, Candy, Elf, Ghost, Injection', 'ABCX EFGH IJ',
      // Forgotten and extra letters shift the ones after them.
      'ABDEFGHIJ', 'A B C E F G H I J', 'ABDE FGHI J', 'ABCXDEFGHIJ',
    ]) expect(markRecall(memo, typed), typed).toEqual(oneMissed)
    expect(markRecall(memo, 'Abbey, Candle, EF, Ghost, IJ')).toEqual(Array(5).fill(true))
  })

  it('takes a word for any pair it stands for', () => {
    expect(markRecall('JCAB', 'Juice, Abbey', { OJ: 'Juice' })).toEqual([true, true])
    expect(markRecall('OJAB', 'Juice, Abbey', { OJ: 'Juice' })).toEqual([true, true])
  })

  it('marks as many pairs as can be found in order, each letter used once', () => {
    const letters = [...'ABCDE']
    for (let round = 0; round < 100; round += 1) {
      const wanted = randomPairs(letters, 5)
      const given = randomPairs(letters, 5)
      const pairs = pairsOf(wanted)
      const most = (pair: number, at: number): number => pair === pairs.length || at >= given.length ? 0 : Math.max(
        most(pair + 1, at), most(pair, at + 1),
        given.slice(at, at + 2) === pairs[pair] ? 1 + most(pair + 1, at + 2) : 0,
      )
      expect(count(wanted, given), `${wanted} ${given}`).toBe(most(0, 0))
    }
  })
})
