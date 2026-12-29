// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { KPattern, KPuzzle } from 'cubing/kpuzzle'
import { puzzles } from 'cubing/puzzles'
import { crossTables, solveCross, UNREACHED, type CrossSolution, type CrossSlot } from './crossSolver'
import { CUBE_FACES, type CubeFace } from './cubeNet'
import { SeededRandom } from './seededRandom'

// cubing.js is the judge here. It shares no code with the solver.
let kpuzzle: KPuzzle
beforeAll(async () => { kpuzzle = await puzzles['3x3x3']!.kpuzzle() })

/** The pieces in the order cubing.js numbers them. */
const CENTERS: readonly CubeFace[] = ['U', 'L', 'F', 'R', 'B', 'D']
const EDGES = ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL']
const CORNERS = ['UFR', 'URB', 'UBL', 'ULF', 'DRF', 'DFL', 'DLB', 'DBR']
const pieceWith = (names: string[], colors: string) =>
  names.findIndex((name) => [...colors].every((color) => name.includes(color)))
/** The bottom cross with the front right pair. */
const X_CROSS = { corner: CORNERS.indexOf('DRF'), edges: ['DF', 'DR', 'DB', 'DL', 'FR'].map((name) => EDGES.indexOf(name)) }
const SLOT_SIDES: Record<CrossSlot, readonly [CubeFace, CubeFace]> = {
  'front right': ['F', 'R'], 'front left': ['F', 'L'], 'back left': ['B', 'L'], 'back right': ['B', 'R'],
}

/** The color on each side, and whether a piece sits where the centers around it want it. */
function inspect(pattern: KPattern) {
  const { CENTERS: centers } = pattern.patternData
  // Turn the cube so that its centers are home, then compare with a solved one.
  const home = ['', 'x', "x'", 'x2', 'z', "z'"].flatMap((tilt) => ['', 'y', 'y2', "y'"].map((spin) => `${tilt} ${spin}`))
    .find((turns) => pattern.applyAlg(turns).patternData.CENTERS!.pieces.every((piece, i) => piece === i))!
  const upright = pattern.applyAlg(home).patternData
  const solvedAt = (orbit: 'EDGES' | 'CORNERS', piece: number) =>
    upright[orbit]!.pieces[piece] === piece && upright[orbit]!.orientation[piece] === 0
  return {
    colorOn: (side: CubeFace) => CENTERS[centers!.pieces[CENTERS.indexOf(side)]!]!,
    solvedAt,
  }
}

function expectSolves(scramble: string, face: CubeFace, solution: CrossSolution) {
  const pattern = kpuzzle.defaultPattern().applyAlg(`${scramble} ${solution.rotation} ${solution.moves.join(' ')}`)
  const { colorOn, solvedAt } = inspect(pattern)
  const label = `${scramble} | ${face} | ${solution.rotation} ${solution.moves.join(' ')}`
  expect(colorOn('D'), label).toBe(face)
  for (const side of ['F', 'R', 'B', 'L'] as const) {
    expect(solvedAt('EDGES', pieceWith(EDGES, face + colorOn(side))), label).toBe(true)
  }
  if (!solution.slot) return
  const pair = SLOT_SIDES[solution.slot].map(colorOn)
  expect(solution.pair, label).toEqual(pair)
  expect(solvedAt('EDGES', pieceWith(EDGES, pair.join(''))), label).toBe(true)
  expect(solvedAt('CORNERS', pieceWith(CORNERS, face + pair.join(''))), label).toBe(true)
}

const random = new SeededRandom('cross-solver').random
const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
const SIDES = ['U', 'D', 'R', 'L', 'F', 'B']
function randomScramble() {
  const moves: string[] = []
  while (moves.length < 25) {
    const side = pick(SIDES)
    if (side !== moves.at(-1)?.[0]) moves.push(side + pick(['', '2', "'"]))
  }
  return moves.join(' ')
}
const solve = (scramble: string, kind: 'cross' | 'xcross', face: CubeFace) => solveCross({ scramble, kind, face })!
const line = ({ rotation, moves }: CrossSolution) => `${rotation} ${moves.join(' ')}`.trim()

/** Every place the x-cross pieces can reach within 4 moves, with the fewest moves there. */
function within4(start: KPattern) {
  const key = ({ patternData }: KPattern) => {
    const corner = patternData.CORNERS!.pieces.indexOf(X_CROSS.corner)
    return [corner, patternData.CORNERS!.orientation[corner], ...X_CROSS.edges.flatMap((piece) => {
      const place = patternData.EDGES!.pieces.indexOf(piece)
      return [place, patternData.EDGES!.orientation[place]]
    })].join()
  }
  const distances = new Map([[key(start), 0]])
  let frontier = [start]
  for (let distance = 1; distance <= 4; distance += 1) {
    const next: KPattern[] = []
    for (const pattern of frontier) {
      for (const side of CENTERS) {
        let turned = pattern
        for (let turn = 0; turn < 3; turn += 1) {
          turned = turned.applyMove(side)
          if (distances.has(key(turned))) continue
          distances.set(key(turned), distance)
          next.push(turned)
        }
      }
    }
    frontier = next
  }
  return distances
}

describe('cross solver', () => {
  it('knows the distance of every cross', () => {
    const counts: number[] = []
    for (const distance of crossTables().crossDistances) {
      if (distance !== UNREACHED) counts[distance] = (counts[distance] ?? 0) + 1
    }
    expect(counts).toEqual([1, 15, 158, 1394, 9809, 46381, 97254, 34966, 102])
  })

  it('solves the cross and every pair in each color', () => {
    for (let i = 0; i < 120; i += 1) {
      const scramble = randomScramble()
      const face = CUBE_FACES[i % CUBE_FACES.length]!
      const [cross] = solve(scramble, 'cross', face)
      expectSolves(scramble, face, cross!)
      const pairs = solve(scramble, 'xcross', face)
      expect(new Set(pairs.map(({ slot }) => slot)).size).toBe(4)
      expect(pairs.map(({ moves }) => moves.length)).toEqual(pairs.map(({ moves }) => moves.length).sort((a, b) => a - b))
      expect(pairs[0]!.moves.length).toBeGreaterThanOrEqual(cross!.moves.length)
      for (const pair of pairs) expectSolves(scramble, face, pair)
    }
  })

  it('follows the centers after wide moves and rotations', () => {
    for (const ending of ["Rw' Uw2", 'Fw Uw', "Rw2 Uw'", "x y'"]) {
      const scramble = `${randomScramble()} ${ending}`
      for (const face of CUBE_FACES) {
        expectSolves(scramble, face, solve(scramble, 'cross', face)[0]!)
        for (const pair of solve(scramble, 'xcross', face)) expectSolves(scramble, face, pair)
      }
    }
  })

  it('finds no x-cross longer than a separate search does', () => {
    // Meets in the middle, so it knows every distance up to 8.
    const solved = kpuzzle.defaultPattern()
    const fromSolved = within4(solved)
    for (let length = 1; length <= 8; length += 1) {
      const scramble = randomScramble().split(' ').slice(0, length).join(' ')
      const totals = [...within4(solved.applyAlg(scramble))].map(([state, distance]) => distance + (fromSolved.get(state) ?? Infinity))
      const found = solve(scramble, 'xcross', 'D').find(({ slot }) => slot === 'front right')!
      expect(found.moves.length, scramble).toBe(Math.min(...totals))
    }
  }, 30_000)

  it('says how to hold the cube for each color', () => {
    expect(CUBE_FACES.map((face) => solve('R', 'cross', face).map(line))).toEqual([
      ["z2 L'"], ["z'"], ["x' R'"], ["z D'"], ["x R'"], ["R'"],
    ])
  })

  it('has nothing to do when the cross or a pair is solved', () => {
    expect(solve("R R'", 'cross', 'U')).toEqual([{ rotation: 'z2', moves: [], slot: null, pair: null }])
    expect(solve("U", 'xcross', 'D')).toEqual([
      { rotation: '', moves: [], slot: 'front right', pair: ['F', 'R'] },
      { rotation: '', moves: [], slot: 'front left', pair: ['F', 'L'] },
      { rotation: '', moves: [], slot: 'back left', pair: ['B', 'L'] },
      { rotation: '', moves: [], slot: 'back right', pair: ['B', 'R'] },
    ])
  })

  it('refuses text that is not a 3×3 scramble', () => {
    for (const scramble of ['', '  ', 'hello', 'R U 4Rw', '(0,1)/']) {
      expect(solveCross({ scramble, kind: 'cross', face: 'U' })).toBeNull()
    }
  })
})
