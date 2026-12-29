import { describe, expect, it } from 'vitest'
import { STANDARD_LETTERS } from './setup'
import { pairCost, pairsOf, readTypedMemo, starterWordFor, wordFor } from './words'

const PAIRS = [...STANDARD_LETTERS].flatMap((first) =>
  [...STANDARD_LETTERS].filter((second) => second !== first).map((second) => first + second))

describe('starter words', () => {
  it('has one word for every pair, with both letters in order', () => {
    expect(PAIRS).toHaveLength(552)
    const wrong = PAIRS.filter((pair) => {
      const word = starterWordFor(pair).toUpperCase()
      const first = pair[0] === 'X' ? word.indexOf('X') : 0
      return word[first] !== pair[0] || !word.includes(pair[1]!, first + 1)
    })
    expect(wrong.map((pair) => `${pair} ${starterWordFor(pair)}`)).toEqual([])
  })

  it('never uses a word twice', () => {
    const words = PAIRS.map((pair) => starterWordFor(pair).toLowerCase())
    expect(words.filter((word, index) => words.indexOf(word) !== index)).toEqual([])
  })

  it('puts the own word first', () => {
    expect(wordFor('CT', {})).toBe('Cat')
    expect(wordFor('CT', { CT: 'Cart' })).toBe('Cart')
    expect(wordFor('ÅB', {})).toBe('')
    expect(pairCost('QX', { QX: 'Quicksand' })).toBeLessThan(pairCost('CT', {}))
    expect(pairCost('CT', {})).toBeLessThan(pairCost('QX', {}))
  })
})

describe('typed memos', () => {
  const read = (text: string, own = {}) => readTypedMemo(text, STANDARD_LETTERS, own)

  it('reads letters in any grouping', () => {
    for (const text of ['CTAB X', 'ct ab x', 'C-T, A/B (x)', 'c t a b x']) {
      expect(read(text)).toEqual([{ letters: 'CTABX' }])
    }
    expect(read('  ')).toEqual([{ letters: '' }])
    expect(pairsOf('CTABX')).toEqual(['CT', 'AB', 'X'])
  })

  it('names a character that is not in the lettering', () => {
    expect(read('CT AZ')).toEqual([{ unknown: 'Z' }])
    expect(readTypedMemo('ab', 'ABCDEFGHIJKLMNOPQRSTUVW1', {})).toEqual([{ letters: 'AB' }])
  })

  it('reads words, and both ways when a word is also letters', () => {
    expect(read('Cat xylophone q')).toEqual([{ letters: 'CTXLQ' }])
    expect(read('eiffel tower, AB').at(-1)).toEqual({ letters: 'ETAB' })
    expect(read('cat')).toEqual([{ letters: 'CAT' }, { letters: 'CT' }])
    expect(read('blue whale', { BW: 'Blue whale' })).toEqual([{ letters: 'BLUEWHALE' }, { letters: 'BW' }])
  })

  it('tries every pair a word stands for', () => {
    const own = { OJ: 'Juice' }
    expect(wordFor('JC', own)).toBe('Juice')
    expect(read('Juice, Abbey', own)).toEqual([{ letters: 'OJAB' }, { letters: 'JCAB' }])
    // Of too many ways, those that fit best are kept.
    const memo = 'JCOJ'.repeat(10)
    const fit = (letters: string) => [...letters].findIndex((letter, index) => letter !== memo[index])
    const many = readTypedMemo(Array(20).fill('juice').join(' '), STANDARD_LETTERS, own, (letters) => (fit(letters) < 0 ? 100 : fit(letters)))
    expect(many.length).toBeLessThan(20)
    expect(many).toContainEqual({ letters: memo })
    // A replaced starting word still counts, until another pair takes it.
    expect(read('Cat, Abbey', { CT: 'Cart' })).toEqual([{ letters: 'CTAB' }])
    expect(read('Cat, Abbey', { CT: 'Cart', QX: 'Cat' })).toEqual([{ letters: 'QXAB' }])
  })
})
