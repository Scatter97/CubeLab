import { afterEach, describe, expect, it } from 'vitest'
import {
  CUBELAB_EVENTS,
  WCA_EVENTS,
  formatEventOptionLabel,
  getEventDefinition,
  getEventLabel,
  getEventOptions,
  hasScrambleNet,
  isBlindfoldedEvent,
  normalizeStoredEvent,
  isPuzzleEventValue,
  resetCustomEventDefinitionsForTests,
} from './events'

afterEach(() => {
  resetCustomEventDefinitionsForTests()
})

describe('event registry', () => {
  it('keeps the seven original cube events and adds the non-cube puzzles', () => {
    expect(WCA_EVENTS.map((event) => event.id)).toEqual([
      '333',
      '222',
      '444',
      '333oh',
      '555',
      '666',
      '777',
      'pyram',
      'skewb',
      'sq1',
      'clock',
      'minx',
      'fto',
      '333bf',
      '333fm',
      '444bf',
      '555bf',
      '333mbf',
    ])
    expect(WCA_EVENTS.map((event) => event.label)).toEqual([
      '3×3',
      '2×2',
      '4×4',
      '3×3 OH',
      '5×5',
      '6×6',
      '7×7',
      'Pyraminx',
      'Skewb',
      'Square-1',
      'Clock',
      'Megaminx',
      'FTO',
      '3×3 BLD',
      '3×3 FM',
      '4×4 BLD',
      '5×5 BLD',
      '3×3 MBLD',
    ])
  })

  it('uses the official cubing.js scramble IDs', () => {
    const expected: Record<string, string> = {
      '333': '333',
      '222': '222',
      '444': '444',
      '333oh': '333oh',
      '555': '555',
      '666': '666',
      '777': '777',
      pyram: 'pyram',
      skewb: 'skewb',
      sq1: 'sq1',
      clock: 'clock',
      minx: 'minx',
      fto: 'fto',
      '333bf': '333bf',
      '333fm': '333fm',
      '444bf': '444bf',
      '555bf': '555bf',
      '333mbf': '333mbf',
    }

    for (const event of WCA_EVENTS) {
      expect(event.scrambleEventId, event.id).toBe(expected[event.id])
      expect(event.puzzleId.length, event.id).toBeGreaterThan(0)
    }
    expect(new Set(CUBELAB_EVENTS.map((event) => event.id)).size).toBe(
      CUBELAB_EVENTS.length,
    )
  })

  it('only exposes a 2D cube net for N×N cube events', () => {
    const cubeEvents = WCA_EVENTS.filter((event) => event.cubeSize !== null)
    expect(cubeEvents.map((event) => event.id)).toEqual([
      '333',
      '222',
      '444',
      '333oh',
      '555',
      '666',
      '777',
      '333bf',
      '333fm',
      '444bf',
      '555bf',
      '333mbf',
    ])
    for (const event of cubeEvents) {
      expect(event.scrambleFormat).toBe(event.id === '333mbf' ? 'multi-cube' : 'cube')
      expect(event.cubeSize).toBeGreaterThanOrEqual(2)
    }
    for (const event of WCA_EVENTS.filter((event) => event.cubeSize === null)) {
      expect(event.scrambleFormat, event.id).not.toBe('cube')
    }
  })

  it('reports a 2D net for every cube and the FTO only', () => {
    expect(WCA_EVENTS.filter((event) => !hasScrambleNet(event)).map((event) => event.id))
      .toEqual(['pyram', 'skewb', 'sq1', 'clock', 'minx'])
    expect(hasScrambleNet(getEventDefinition('misc'))).toBe(false)
    expect(hasScrambleNet(getEventDefinition('mrbl'))).toBe(true)
    expect(hasScrambleNet(getEventDefinition('virtual'))).toBe(true)
    expect(hasScrambleNet(getEventDefinition('gearso'))).toBe(false)
    expect(hasScrambleNet(undefined)).toBe(false)
  })

  it('validates only registered event values', () => {
    for (const event of CUBELAB_EVENTS) {
      expect(isPuzzleEventValue(event.id)).toBe(true)
      expect(getEventDefinition(event.id)).toBe(event)
    }
    expect(isPuzzleEventValue('333ft')).toBe(false)
    expect(isPuzzleEventValue(333)).toBe(false)
    expect(getEventDefinition('unknown')).toBeUndefined()
  })

  it('exposes MISC and folds retired custom events into it', () => {
    expect(getEventLabel('misc')).toBe('MISC')
    expect(normalizeStoredEvent('custom:fto')).toBe('misc')
    expect(normalizeStoredEvent('ufo')).toBe('misc')
    expect(normalizeStoredEvent('333ft')).toBe('misc')
    expect(normalizeStoredEvent('333')).toBe('333')
    expect(normalizeStoredEvent('')).toBeNull()
    expect(normalizeStoredEvent(undefined)).toBeNull()
    const last = getEventOptions().at(-1)
    expect(last?.id).toBe('misc')
    expect(last ? formatEventOptionLabel(last) : null).toBe('MISC')
    expect(getEventOptions().some((option) => option.id.startsWith('custom:'))).toBe(false)
  })
})

it('adds the selected practice events to the timer, preserving the WCA order and MISC last', () => {
  const additions = [
    '888', '999', '101010', '111111', 'cubennn',
    '133', '223', '233', '334', '335', '336', '337', 'sfl', 'mrbl', 'virtual',
    'klmso', 'giga', 'mpyrso', 'prcp', 'dmdso', 'mfto',
    'sq2', 'ssq1t', 'bsq', 'bic', 'sia113', 'sia123', 'sia222',
    '8prp', '15prp', 'cm3', 'cm2', 'ctico', 'gearso',
    'r3', 'r234', 'r2345', 'r23456', 'r234567', 'rmngf',
    '111', '-1', '112', 'lol', 'eide',
  ]
  expect(getEventOptions().slice(18).map(option => option.id)).toEqual([...additions, 'misc'])
  for (const id of additions) expect(normalizeStoredEvent(id)).toBe(id)
})

it('treats exactly the four WCA blindfolded events as blindfolded', () => {
  expect(getEventOptions().map(({ id }) => id).filter(isBlindfoldedEvent)).toEqual(['333bf', '444bf', '555bf', '333mbf'])
  expect(isBlindfoldedEvent(undefined)).toBe(false)
})
