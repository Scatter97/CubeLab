import { describe, expect, it } from 'vitest'
import type { Solve } from '../types'
import { mergeSolveFields } from './solveMerge'
import {
  countTags,
  MAX_SOLVE_TAGS,
  MAX_TAG_LENGTH,
  normalizeTag,
  parseTags,
  STARTER_TAGS,
  suggestTags,
  withTag,
} from './solveTags'

const solve = (tags?: string[], extra: Partial<Solve> = {}): Solve => ({
  id: 'a', event: '333', rawMs: 10_000, penalty: 'none', scramble: 'R', comment: '', createdAt: 1, ...(tags ? { tags } : {}), ...extra,
})

describe('tag text', () => {
  it('is one short line without commas and does not change when read again', () => {
    expect(normalizeTag('  new \n cube ')).toBe('new cube')
    expect(normalizeTag('a, b')).toBe('a b')
    expect(normalizeTag(' ,\t ')).toBe('')
    for (const value of ['x'.repeat(100), `${'x'.repeat(MAX_TAG_LENGTH - 1)} y`, '🧊'.repeat(100), 'Cafe\u0301']) {
      const tag = normalizeTag(value)
      expect(Array.from(tag).length).toBeLessThanOrEqual(MAX_TAG_LENGTH)
      // Never cuts an emoji in half.
      expect(encodeURIComponent(tag)).toBeTruthy()
      expect(normalizeTag(tag)).toBe(tag)
    }
  })

  it('reads only usable tags, once each, up to the limit', () => {
    expect(parseTags(['Lockup', 'lockup', '', 7, null, 'pop'])).toEqual(['Lockup', 'pop'])
    expect(parseTags(Array.from({ length: 50 }, (_, i) => `t${i}`))).toHaveLength(MAX_SOLVE_TAGS)
    for (const value of [undefined, null, 'lockup', {}, 3]) expect(parseTags(value)).toEqual([])
  })
})

describe('adding and removing', () => {
  it('adds a tag once and leaves no field behind when the last one goes', () => {
    const tagged = withTag(solve(), ' lockup ', true)!
    expect(tagged.tags).toEqual(['lockup'])
    expect(withTag(tagged, 'LOCKUP', true)).toBeNull()
    expect(withTag(tagged, 'pop', false)).toBeNull()
    expect(withTag(tagged, ' , ', true)).toBeNull()
    expect(withTag(tagged, 'Lockup', false)).toEqual(solve())
  })

  it('stops at the limit', () => {
    const full = solve(Array.from({ length: MAX_SOLVE_TAGS }, (_, i) => `t${i}`))
    expect(withTag(full, 'one more', true)).toBeNull()
    expect(withTag(full, 't0', false)!.tags).toHaveLength(MAX_SOLVE_TAGS - 1)
  })
})

describe('suggestions', () => {
  it('counts tags across solves, most used first', () => {
    expect(countTags([solve(['pop', 'Lockup']), solve(['lockup']), solve()])).toEqual([
      { tag: 'Lockup', count: 2 }, { tag: 'pop', count: 1 },
    ])
  })

  it('offers the starter tags only until the user has enough of their own', () => {
    const own = (count: number) => Array.from({ length: count }, (_, i) => ({ tag: `own ${i}`, count: 1 }))
    expect(suggestTags(solve(), [], '')).toEqual(STARTER_TAGS)
    expect(suggestTags(solve(['own 0']), own(2), '')).toEqual(['own 1', ...STARTER_TAGS])
    expect(suggestTags(solve(), own(STARTER_TAGS.length), '')).not.toContain(STARTER_TAGS[0])
    expect(suggestTags(solve(), [{ tag: 'Pop', count: 1 }], 'PO')).toEqual(['Pop'])
  })
})

describe('two copies of a solve', () => {
  const at = (updatedAt: number, editorId = 'x') => ({ fieldUpdates: { tags: { updatedAt, editorId } } })

  it('keeps the newer tags, including having removed them all', () => {
    const older = solve(['lockup'], at(5))
    const newer = solve(['pop'], at(6))
    expect(mergeSolveFields(older, newer).tags).toEqual(['pop'])
    expect(mergeSolveFields(newer, older).tags).toEqual(['pop'])
    const removed = solve(undefined, at(7))
    expect(mergeSolveFields(newer, removed)).not.toHaveProperty('tags')
    expect(mergeSolveFields(removed, newer)).not.toHaveProperty('tags')
  })

  it('keeps tags when the other copy has a newer comment or never had tags', () => {
    const tagged = solve(['lockup'], at(5))
    const commented = solve(undefined, { comment: 'new', fieldUpdates: { comment: { updatedAt: 9, editorId: 'y' } } })
    for (const merged of [mergeSolveFields(tagged, commented), mergeSolveFields(commented, tagged)]) {
      expect(merged).toMatchObject({ comment: 'new', tags: ['lockup'] })
    }
  })

  it('does not depend on the order when both edits have the same time', () => {
    const one = solve(['a'], at(5))
    const two = solve(['b'], at(5))
    expect(mergeSolveFields(one, two).tags).toEqual(mergeSolveFields(two, one).tags)
  })
})
