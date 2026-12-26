// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Alg } from 'cubing/alg'
import { puzzles } from 'cubing/puzzles'
import { cubeNetForScramble, parseScrambleMoves } from './cubeNet'

function expectSolved(net: NonNullable<ReturnType<typeof cubeNetForScramble>>) {
  for (const [face, rows] of Object.entries(net.faces)) {
    for (const row of rows) {
      expect(row.every((sticker) => sticker === face)).toBe(true)
    }
  }
}

describe('cubeNet', () => {
  it('parses WCA wide moves', () => {
    const moves = parseScrambleMoves("3Rw2 Uw' F", 7)
    expect(moves).toHaveLength(3)
    expect(moves?.[0]).toMatchObject({ face: 'R', depth: 3, quarterTurns: 2 })
    expect(moves?.[1]).toMatchObject({ face: 'U', depth: 2, quarterTurns: -1 })
    expect(moves?.[2]).toMatchObject({ face: 'F', depth: 1, quarterTurns: 1 })
  })

  it('rejects malformed or unsupported notation', () => {
    expect(parseScrambleMoves('', 3)).toBeNull()
    expect(parseScrambleMoves('R U not-a-move', 3)).toBeNull()
    expect(parseScrambleMoves('4Rw', 3)).toBeNull()
    expect(cubeNetForScramble('R U', 26)).toBeNull()
    expect(cubeNetForScramble('', 3)).toBeNull()
  })

  it('applies U clockwise as F -> L, L -> B, B -> R, R -> F', () => {
    const net = cubeNetForScramble('U', 3)
    expect(net).not.toBeNull()
    // F top row comes from R top row.
    expect(net!.faces.F[0]).toEqual(['R', 'R', 'R'])
    expect(net!.faces.L[0]).toEqual(['F', 'F', 'F'])
    expect(net!.faces.B[0]).toEqual(['L', 'L', 'L'])
    expect(net!.faces.R[0]).toEqual(['B', 'B', 'B'])
    // Middle and bottom rows are untouched.
    expect(net!.faces.F[1]).toEqual(['F', 'F', 'F'])
    expect(net!.faces.F[2]).toEqual(['F', 'F', 'F'])
    // U's own face is rotated.
    expect(net!.faces.U[0]).toEqual(['U', 'U', 'U'])
  })

  it('applies R clockwise so the U right column moves to B', () => {
    const net = cubeNetForScramble('R', 3)
    expect(net).not.toBeNull()
    expect(net!.faces.B[0]![0]).toBe('U')
    expect(net!.faces.F[0]![2]).toBe('D')
    expect(net!.faces.U[0]![2]).toBe('F')
    expect(net!.faces.D[0]![2]).toBe('B')
  })

  it('applies whole-cube rotations like cubing.js', async () => {
    const centers = (scramble: string) => {
      const { faces } = cubeNetForScramble(scramble, 3)!
      return Object.values(faces).map((rows) => rows[1]![1])
    }
    // x follows R, y follows U and z follows F.
    expect(cubeNetForScramble('x', 4)!.faces.U.flat()).toEqual(Array(16).fill('F'))
    expect(cubeNetForScramble('y', 4)!.faces.F.flat()).toEqual(Array(16).fill('R'))
    expect(cubeNetForScramble('z', 4)!.faces.R.flat()).toEqual(Array(16).fill('U'))
    // A rotation equals turning every layer with face moves, for any scramble.
    expect(cubeNetForScramble("R U F' x y' z2", 4)).toEqual(
      cubeNetForScramble("R U F' Rw Lw' Uw' Dw Fw2 Bw2", 4),
    )
    // Compare centre positions with cubing.js, which owns the notation.
    const kpuzzle = await puzzles['3x3x3']!.kpuzzle()
    const order = ['U', 'L', 'F', 'R', 'B', 'D']
    const netOrder = Object.keys(cubeNetForScramble('U', 3)!.faces)
    for (const scramble of ['x', "x'", 'x2', 'y', "y'", 'y2', 'z', "z'", 'z2', "x y'", "z' y2"]) {
      const { pieces } = kpuzzle.defaultPattern().applyAlg(new Alg(scramble)).patternData.CENTERS!
      const expected = netOrder.map((face) => order[pieces[order.indexOf(face)]!])
      expect(centers(scramble), scramble).toEqual(expected)
    }
    expect(parseScrambleMoves('2x', 4)).toBeNull()
    expect(parseScrambleMoves('xw', 4)).toBeNull()
  })

  it('returns the solved cube for an inverse pair', () => {
    const net = cubeNetForScramble("R R'", 3)
    expect(net).not.toBeNull()
    expectSolved(net!)
  })

  it('supports every NxN size used by CubeLab', () => {
    for (const size of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 25]) {
      const net = cubeNetForScramble(size % 2 === 0 ? 'Rw' : 'R', size)
      expect(net, `size ${size}`).not.toBeNull()
      expect(net!.faces.U).toHaveLength(size)
      expect(net!.faces.U[0]).toHaveLength(size)
    }
  })
})
