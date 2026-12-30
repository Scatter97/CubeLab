import { describe, expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { mergeSolveFields } from './solveMerge'
import {
  countTags,
  MAX_SOLVE_TAGS,
  MAX_TAG_LENGTH,
  normalizeTag,
  parseTags,
  recentTags,
  SKIP_TAGS,
  planTagRename,
  reapplyTags,
  renameInTags,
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
    expect(parseTags(['Lockup', 'lockup', '', 7, null, 'pop', 'pop'])).toEqual(['Lockup', 'lockup', 'pop'])
    expect(parseTags(Array.from({ length: 50 }, (_, i) => `t${i}`))).toHaveLength(MAX_SOLVE_TAGS)
    for (const value of [undefined, null, 'lockup', {}, 3]) expect(parseTags(value)).toEqual([])
  })
})

describe('adding and removing', () => {
  it('adds a tag once and leaves no field behind when the last one goes', () => {
    const tagged = withTag(solve(), ' lockup ', true)!
    expect(tagged.tags).toEqual(['lockup'])
    expect(withTag(tagged, 'lockup', true)).toBeNull()
    expect(withTag(tagged, 'Lockup', true)!.tags).toEqual(['lockup', 'Lockup'])
    expect(withTag(tagged, 'Lockup', false)).toBeNull()
    expect(withTag(tagged, 'pop', false)).toBeNull()
    expect(withTag(tagged, ' , ', true)).toBeNull()
    expect(withTag(tagged, 'lockup', false)).toEqual(solve())
  })

  it('stops at the limit', () => {
    const full = solve(Array.from({ length: MAX_SOLVE_TAGS }, (_, i) => `t${i}`))
    expect(withTag(full, 'one more', true)).toBeNull()
    expect(withTag(full, 't0', false)!.tags).toHaveLength(MAX_SOLVE_TAGS - 1)
  })
})

describe('suggestions', () => {
  it('counts tags across solves, most used first', () => {
    expect(countTags([solve(['pop', 'Lockup', 'lockup']), solve(['lockup']), solve()])).toEqual([
      { tag: 'lockup', count: 2 }, { tag: 'Lockup', count: 1 }, { tag: 'pop', count: 1 },
    ])
  })

  it('offers the starter tags only until the user has enough of their own', () => {
    const own = (count: number) => Array.from({ length: count }, (_, i) => `own ${i}`)
    expect(suggestTags(solve(), [], '')).toEqual([...SKIP_TAGS, ...STARTER_TAGS])
    expect(suggestTags(solve(['own 0']), own(2), '')).toEqual(['own 1', ...SKIP_TAGS, ...STARTER_TAGS])
    expect(suggestTags(solve(), own(STARTER_TAGS.length), '')).not.toContain(STARTER_TAGS[0])
    expect(suggestTags(solve(), ['Pop'], 'PO')).toEqual(['Pop', 'pop'])
  })

  it('always offers both skips on cubes that have them, and tells spellings apart', () => {
    const own = ['a', 'b', 'c', 'd', 'e', 'f', 'PLL Skip']
    expect(suggestTags(solve(), own, '', 6)).toEqual(['a', 'b', 'c', 'd', 'PLL Skip', 'OLL Skip'])
    expect(suggestTags(solve(), ['PLL Skip', ...own.slice(0, 6)], '', 6)).toEqual(['PLL Skip', 'a', 'b', 'c', 'd', 'OLL Skip'])
    expect(suggestTags(solve(['PLL Skip']), own, '', 6)).toEqual(['a', 'b', 'c', 'd', 'e', 'OLL Skip'])
    expect(suggestTags(solve(), ['pll skip'], 'skip', 6)).toEqual(['pll skip', ...SKIP_TAGS])
    expect(suggestTags(solve([], { event: '777' }), [], 'skip', 6)).toEqual(SKIP_TAGS)
    for (const event of ['222', 'pyram', '333bf', 'misc']) {
      expect(suggestTags(solve([], { event }), own, '', 6)).toEqual(own.slice(0, 6))
    }
  })

  it('lists tags last used first', () => {
    const tagged = (tags: string[], createdAt: number, updatedAt?: number) => solve(tags, {
      createdAt, ...(updatedAt ? { fieldUpdates: { tags: { updatedAt, editorId: 'x' } } } : {}),
    })
    const session = (...solves: Solve[]): Session => ({ id: 's', name: 'S', event: '333', createdAt: 1, updatedAt: 1, solves })
    expect(recentTags([
      session(tagged(['imported'], 50), solve()),
      session(tagged(['old', 'Pop'], 10, 20), tagged(['first', 'second'], 5, 90), tagged(['Pop', 'pop'], 1, 60)),
    ])).toEqual(['second', 'first', 'pop', 'Pop', 'imported', 'old'])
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

describe('renaming', () => {
  it('renames in place and joins a tag that is already there', () => {
    expect(renameInTags(['a', 'old', 'b'], 'old', 'new')).toEqual(['a', 'new', 'b'])
    expect(renameInTags(['old', 'b', 'new'], 'old', 'new')).toEqual(['new', 'b'])
    expect(renameInTags(['new', 'old'], 'old', 'new')).toEqual(['new'])
  })

  it('repeats a change without losing tags added meanwhile', () => {
    expect(reapplyTags(['a'], ['b'], ['a'])).toEqual(['b'])
    expect(reapplyTags(['a'], ['b'], ['a', 'x'])).toEqual(['x', 'b'])
    expect(reapplyTags(['b'], ['a', 'b'], ['b', 'x'])).toEqual(['b', 'x', 'a'])
  })

  it('plans only real changes and says when two tags would become one', () => {
    const sessions = [{ id: 's', name: 'S', event: '333', createdAt: 1, updatedAt: 1, solves: [solve(['old', 'pop']), solve(['pop'])] }]
    expect(planTagRename(sessions, 'old', ' , ')).toBeNull()
    expect(planTagRename(sessions, 'old', 'old ')).toBeNull()
    expect(planTagRename(sessions, 'gone', 'new')).toBeNull()
    expect(planTagRename(sessions, 'old', ' new, name ')).toEqual({ from: 'old', to: 'new name', count: 1, joins: null })
    // Capital letters matter: another spelling is another tag, and may be in use already.
    expect(planTagRename(sessions, 'old', 'Pop')).toEqual({ from: 'old', to: 'Pop', count: 1, joins: null })
    const spellings = [{ ...sessions[0]!, solves: [solve(['pll skip']), solve(['PLL Skip', 'pll skip'])] }]
    expect(planTagRename(spellings, 'pll skip', 'PLL Skip')).toEqual({ from: 'pll skip', to: 'PLL Skip', count: 2, joins: { tag: 'PLL Skip', count: 1 } })
    expect(renameInTags(['PLL Skip', 'pll skip'], 'pll skip', 'PLL Skip')).toEqual(['PLL Skip'])
    expect(planTagRename(sessions, 'old', 'pop')).toEqual({ from: 'old', to: 'pop', count: 1, joins: { tag: 'pop', count: 2 } })
  })
})
