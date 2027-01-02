import { describe, expect, it } from 'vitest'
import {
  canDrawSolveScramble,
  resolveScrambleDiagram,
  solveScrambleButtonLabel,
} from './scrambleDiagram'

describe('canDrawSolveScramble', () => {
  it('allows standard and practice events with non-empty scrambles', () => {
    expect(canDrawSolveScramble('333', "R U R'")).toBe(true)
    expect(canDrawSolveScramble('fto', "U BL'")).toBe(true)
    expect(canDrawSolveScramble('pyram', 'U R L')).toBe(true)
  })

  it('rejects unscrambled events and empty/whitespace scrambles', () => {
    expect(canDrawSolveScramble('misc', 'R U')).toBe(false)
    expect(canDrawSolveScramble('custom:foo', 'R U')).toBe(false)
    expect(canDrawSolveScramble('333', '')).toBe(false)
    expect(canDrawSolveScramble('333', '   \n\t  ')).toBe(false)
  })
})

describe('solveScrambleButtonLabel', () => {
  it('returns mode-aware show/hide labels', () => {
    expect(solveScrambleButtonLabel('net', false)).toBe('Show 2D net')
    expect(solveScrambleButtonLabel('net', true)).toBe('Hide 2D net')
    expect(solveScrambleButtonLabel('3d', false)).toBe('Show 3D')
    expect(solveScrambleButtonLabel('3d', true)).toBe('Hide 3D')
  })
})

describe('resolveScrambleDiagram', () => {
  it('resolves WCA cube events', () => {
    const resolved = resolveScrambleDiagram('333', "R U R' U'")
    expect(resolved.customEvent).toBe(false)
    expect(resolved.cubes).toBeNull()
    expect(resolved.size).toBe(3)
    expect(resolved.puzzle).toBe('3x3x3')
    expect(resolved.isFto).toBe(false)
    expect(resolved.hasNet).toBe(true)
    expect(resolved.label).toBe('3×3')
    expect(resolved.drawnScramble).toBe("R U R' U'")
  })

  it('resolves FTO and non-cube puzzles accurately', () => {
    const fto = resolveScrambleDiagram('fto', "U BL' BR R")
    expect(fto.isFto).toBe(true)
    expect(fto.hasNet).toBe(true)
    expect(fto.size).toBeNull()
    expect(fto.puzzle).toBe('fto')

    const pyram = resolveScrambleDiagram('pyram', 'U R L B')
    expect(pyram.isFto).toBe(false)
    expect(pyram.hasNet).toBe(false)
    expect(pyram.puzzle).toBe('pyraminx')
    expect(pyram.label).toBe('Pyraminx')
  })

  it('splits MBLD scrambles and clamps cubeIndex', () => {
    const multi = '1) x\n2) y\n3) R'
    expect(resolveScrambleDiagram('333mbf', multi, -1)).toMatchObject({
      cubeIndex: 0,
      drawnScramble: 'x',
    })
    expect(resolveScrambleDiagram('333mbf', multi, 1)).toMatchObject({
      cubeIndex: 1,
      drawnScramble: 'y',
    })
    expect(resolveScrambleDiagram('333mbf', multi, 99)).toMatchObject({
      cubeIndex: 2,
      drawnScramble: 'R',
    })
  })

  it('splits relay legs and extracts the leg moves and label', () => {
    const relay = '1) 2×2 · R U\n2) 3×3 · F B\n3) 4×4 · Rw U'
    const leg = resolveScrambleDiagram('r234', relay, 1)
    expect(leg.cubes).toHaveLength(3)
    expect(leg.leg).toBe('333')
    expect(leg.label).toBe('3×3')
    expect(leg.size).toBe(3)
    expect(leg.puzzle).toBe('3x3x3')
    expect(leg.drawnScramble).toBe('F B')
  })

  it('parses variable N×N cubes', () => {
    const resolved = resolveScrambleDiagram('cubennn', '12×12 R U')
    expect(resolved.size).toBe(12)
    expect(resolved.drawnScramble).toBe('R U')
    expect(resolved.hasNet).toBe(true)
  })

  it('handles misc and null scrambles', () => {
    const misc = resolveScrambleDiagram('misc', 'R U')
    expect(misc.customEvent).toBe(true)
    expect(misc.hasNet).toBe(false)
    expect(misc.puzzle).toBe('')

    const empty = resolveScrambleDiagram('333', null)
    expect(empty.cubes).toBeNull()
    expect(empty.drawnScramble).toBeNull()
  })
})
