import { describe, expect, it } from 'vitest'
import {
  advanceTypeahead,
  EMPTY_TYPEAHEAD_STATE,
  isTypeaheadKey,
  normalizeTypeaheadText,
  TYPEAHEAD_TIMEOUT_MS,
} from './typeahead'

const LABELS = [
  'Alpha',
  'Beta',
  '3×3 Main',
  '3×3 OH',
  '4×4',
  'Pyraminx',
  'Practice',
  'PLL',
]

describe('typeahead', () => {
  it('normalizes case and multiplication symbols to ASCII x', () => {
    expect(normalizeTypeaheadText('3×3 OH')).toBe('3x3 oh')
    expect(normalizeTypeaheadText('4✕4')).toBe('4x4')
    expect(normalizeTypeaheadText('5✖5')).toBe('5x5')
    expect(normalizeTypeaheadText('PyRaMiNx')).toBe('pyraminx')
  })

  it('recognizes printable keys, mid-query Space and Backspace, and ignores modifiers', () => {
    const key = (k: string, mods: Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey'>> = {}) => ({
      key: k,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      ...mods,
    })

    expect(isTypeaheadKey(key('a'), EMPTY_TYPEAHEAD_STATE, 100)).toBe(true)
    expect(isTypeaheadKey(key(' '), EMPTY_TYPEAHEAD_STATE, 100)).toBe(false)
    expect(isTypeaheadKey(key('Backspace'), EMPTY_TYPEAHEAD_STATE, 100)).toBe(false)
    expect(isTypeaheadKey(key('a', { ctrlKey: true }), EMPTY_TYPEAHEAD_STATE, 100)).toBe(false)
    expect(isTypeaheadKey(key('a', { metaKey: true }), EMPTY_TYPEAHEAD_STATE, 100)).toBe(false)
    expect(isTypeaheadKey(key('a', { altKey: true }), EMPTY_TYPEAHEAD_STATE, 100)).toBe(false)
    expect(isTypeaheadKey(key('Enter'), EMPTY_TYPEAHEAD_STATE, 100)).toBe(false)

    const active = { query: '3x3', at: 100 }
    expect(isTypeaheadKey(key(' '), active, 100 + TYPEAHEAD_TIMEOUT_MS)).toBe(true)
    expect(isTypeaheadKey(key('Backspace'), active, 200)).toBe(true)
    expect(isTypeaheadKey(key(' '), active, 100 + TYPEAHEAD_TIMEOUT_MS + 1)).toBe(false)
    expect(isTypeaheadKey(key('Backspace'), active, 100 + TYPEAHEAD_TIMEOUT_MS + 1)).toBe(false)
  })

  it('matches single and multi-character prefixes including x for × and mid-query Space', () => {
    let result = advanceTypeahead(LABELS, (x) => x, 0, '3', EMPTY_TYPEAHEAD_STATE, 1000)
    expect(result.matchIndex).toBe(2)

    result = advanceTypeahead(LABELS, (x) => x, result.matchIndex, 'x', result.nextState, 1100)
    expect(result.matchIndex).toBe(2)

    result = advanceTypeahead(LABELS, (x) => x, result.matchIndex, '3', result.nextState, 1200)
    expect(result.matchIndex).toBe(2)

    result = advanceTypeahead(LABELS, (x) => x, result.matchIndex, ' ', result.nextState, 1300)
    expect(result.matchIndex).toBe(2)

    result = advanceTypeahead(LABELS, (x) => x, result.matchIndex, 'o', result.nextState, 1400)
    expect(result.matchIndex).toBe(3)
    expect(LABELS[result.matchIndex]).toBe('3×3 OH')
  })

  it('resets the buffer after timeout', () => {
    const first = advanceTypeahead(LABELS, (x) => x, 0, 'p', EMPTY_TYPEAHEAD_STATE, 1000)
    expect(first.matchIndex).toBe(5)

    const afterPause = advanceTypeahead(
      LABELS,
      (x) => x,
      first.matchIndex,
      'b',
      first.nextState,
      1000 + TYPEAHEAD_TIMEOUT_MS + 1,
    )
    expect(afterPause.matchIndex).toBe(1)
    expect(afterPause.nextState.query).toBe('b')
  })

  it('cycles through matching items when repeating a single letter without a doubled match', () => {
    const first = advanceTypeahead(LABELS, (x) => x, 0, 'p', EMPTY_TYPEAHEAD_STATE, 1000)
    expect(first.matchIndex).toBe(5) // Pyraminx

    const second = advanceTypeahead(LABELS, (x) => x, first.matchIndex, 'p', first.nextState, 1100)
    expect(second.matchIndex).toBe(6) // Practice
    expect(second.nextState.query).toBe('p')

    const third = advanceTypeahead(LABELS, (x) => x, second.matchIndex, 'p', second.nextState, 1200)
    expect(third.matchIndex).toBe(7) // PLL

    const fourth = advanceTypeahead(LABELS, (x) => x, third.matchIndex, 'p', third.nextState, 1300)
    expect(fourth.matchIndex).toBe(5) // wraps back to Pyraminx
  })

  it('prefers doubled-letter prefix match before cycling', () => {
    const items = ['Apple', 'Aardvark', 'Apricot']
    const first = advanceTypeahead(items, (x) => x, 0, 'a', EMPTY_TYPEAHEAD_STATE, 1000)
    expect(first.matchIndex).toBe(0)
    const second = advanceTypeahead(items, (x) => x, first.matchIndex, 'a', first.nextState, 1100)
    expect(second.matchIndex).toBe(1)
    expect(second.nextState.query).toBe('aa')
  })

  it('supports Backspace to shorten the active query', () => {
    let state = advanceTypeahead(LABELS, (x) => x, 0, 'p', EMPTY_TYPEAHEAD_STATE, 1000).nextState
    state = advanceTypeahead(LABELS, (x) => x, 5, 'r', state, 1100).nextState
    const narrowed = advanceTypeahead(LABELS, (x) => x, 5, 'a', state, 1200)
    expect(narrowed.matchIndex).toBe(6) // Practice

    const back = advanceTypeahead(LABELS, (x) => x, narrowed.matchIndex, 'Backspace', narrowed.nextState, 1300)
    expect(back.nextState.query).toBe('pr')
    expect(back.matchIndex).toBe(6)

    const backMore = advanceTypeahead(LABELS, (x) => x, back.matchIndex, 'Backspace', back.nextState, 1400)
    expect(backMore.nextState.query).toBe('p')
    expect(backMore.matchIndex).toBe(5)

    const cleared = advanceTypeahead(LABELS, (x) => x, backMore.matchIndex, 'Backspace', backMore.nextState, 1500)
    expect(cleared.nextState).toEqual(EMPTY_TYPEAHEAD_STATE)
    expect(cleared.matchIndex).toBe(-1)
  })
})
