import { describe, expect, it } from 'vitest'
import { spotName } from './cube'
import { BLIND_METHODS, blindSetupFor, parseBlindSetup, readLetter } from './setup'

describe('blind setup', () => {
  const setup = blindSetupFor(BLIND_METHODS[2]!)

  it('names the buffers its descriptions promise', () => {
    for (const { description, buffers } of BLIND_METHODS) {
      expect(description).toBe(`Edges from ${spotName('edges', buffers.edges)}, corners from ${spotName('corners', buffers.corners)}`)
    }
    expect(BLIND_METHODS.map(({ buffers }) => spotName('wings', buffers.wings))).toEqual(['FDr', 'FDr', 'UFr'])
  })

  it('reads back what it saved', () => {
    const own = {
      ...setup, top: 'D' as const, front: 'R' as const, edgeSwap: 'UF-UR' as const,
      letters: { ...setup.letters, corners: 'ABCDEFGHIJKLMNOPQRSTUVW1' },
      words: { AB: 'Abacus', Å1: 'Ape' },
    }
    expect(parseBlindSetup(JSON.parse(JSON.stringify(own)))).toEqual(own)
  })

  it('stays unset until something is chosen', () => {
    for (const value of [undefined, null, 'yes', [], 3]) expect(parseBlindSetup(value)).toBeNull()
  })

  it('repairs each damaged part on its own', () => {
    const standard = blindSetupFor(BLIND_METHODS[0]!)
    expect(parseBlindSetup({})).toEqual(standard)
    expect(parseBlindSetup({
      top: 'U', front: 'D',
      letters: { corners: 'AABCDEFGHIJKLMNOPQRSTUVW', edges: 'ABC', wings: 7, xCenters: 'ABCDEFGHIJKLMNOPQRSTUVW-' },
      buffers: { corners: 24, edges: 1.5, wings: -1, xCenters: '3', tCenters: 5 },
      edgeSwap: 'UF-DF',
      words: { A: 'Ant', ABC: 'Abc', ab: 'lower', AC: '  ', AD: 4, AE: ` ${'e'.repeat(60)}`, 'A-': 'dash' },
    })).toEqual({ ...standard, buffers: { ...standard.buffers, tCenters: 5 }, words: { AE: 'e'.repeat(40) } })
  })

  it('takes one letter or digit', () => {
    expect(['a', ' b ', '7', 'é'].map(readLetter)).toEqual(['A', 'B', '7', 'É'])
    expect(['', 'ab', '-', 'ß', '😀'].map(readLetter)).toEqual([null, null, null, null, null])
  })
})
