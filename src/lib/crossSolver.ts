import { cubeNetForScramble, type CubeFace, type CubeFacelets } from './cubeNet'

/** `xcross` is the cross plus one solved corner-and-edge pair. */
export type CrossKind = 'cross' | 'xcross'

export type CrossSlot = 'front right' | 'front left' | 'back left' | 'back right'

export interface CrossRequest {
  /** A single 3×3 scramble as shown to the person. */
  scramble: string
  kind: CrossKind
  /** The face whose colour the cross is built in. */
  face: CubeFace
}

export interface CrossSolution {
  /** Whole-cube turn made first, which puts the cross colour on the bottom. Empty when it is there already. */
  rotation: string
  /** Face turns in the turned cube's own notation. Empty when nothing is left to solve. */
  moves: string[]
  /** Where the solved pair sits after `rotation`; `null` for a plain cross. */
  slot: CrossSlot | null
  /** The pair's two side colours, front or back colour first; `null` for a plain cross. */
  pair: readonly [CubeFace, CubeFace] | null
}

/** The turns that put each colour on the bottom, whichever way the scramble left the centres. */
const ROTATIONS = ['', 'x', "x'", 'z', "z'", 'z2']

/** `turn` brings the slot to the front right, the only one the search knows. Ties keep this order. */
const SLOTS: readonly { slot: CrossSlot; sides: readonly [CubeFace, CubeFace]; turn: string }[] = [
  { slot: 'front right', sides: ['F', 'R'], turn: '' },
  { slot: 'front left', sides: ['F', 'L'], turn: "y'" },
  { slot: 'back left', sides: ['B', 'L'], turn: 'y2' },
  { slot: 'back right', sides: ['B', 'R'], turn: 'y' },
]

/** Each face's neighbours in the net: above, right, below, left. */
const NEIGHBOURS: Record<CubeFace, string> = {
  U: 'BRFL', D: 'FRBL', R: 'UBDF', L: 'UFDB', F: 'URDL', B: 'ULDR',
}
/** Opposite faces are next to each other, which `shortestMoves` relies on. */
const FACES: readonly CubeFace[] = ['U', 'D', 'R', 'L', 'F', 'B']
const MOVES = FACES.flatMap((face) => [face, `${face}2`, `${face}'`])

// A place names the faces a piece's stickers are on, so DF and FD are the same
// position with the edge flipped. Edges and corners both have 24 of them.
const EDGES = FACES.flatMap((face) => [...NEIGHBOURS[face]].map((side) => face + side))
const CORNERS = EDGES.map((edge, i) => edge + EDGES[i % 4 === 3 ? i - 3 : i + 1]![1]!)
const PLACES = 24
const PAIR_STATES = PLACES * PLACES

const centre = (faces: CubeFacelets, face: CubeFace): CubeFace => faces[face][1]![1]!

/** The colours at one place, in the order of its faces. */
function colorsAt(faces: CubeFacelets, place: string): string {
  const sides = [...place] as CubeFace[]
  return sides.map((face) => {
    let row = 1
    let col = 1
    for (const other of sides) {
      const direction = NEIGHBOURS[face].indexOf(other)
      if (direction === 0) row = 0
      if (direction === 1) col = 2
      if (direction === 2) row = 2
      if (direction === 3) col = 0
    }
    return faces[face][row]![col]!
  }).join('')
}

/** Finds the place of every piece. The centres say which piece belongs where. */
function locate(faces: CubeFacelets, places: readonly string[]): number[] {
  const colors = places.map((place) => colorsAt(faces, place))
  return places.map((piece) =>
    colors.indexOf([...piece].map((face) => centre(faces, face as CubeFace)).join('')))
}

/** Two places as one number, below `PAIR_STATES`. */
const join = (first: number, second: number) => first * PLACES + second

/** The four cross edges as two numbers, and the front right corner and edge as one. */
function readState(faces: CubeFacelets) {
  const edges = locate(faces, EDGES)
  const corners = locate(faces, CORNERS)
  const edge = (name: string) => edges[EDGES.indexOf(name)]!
  return {
    crossA: join(edge('DF'), edge('DR')),
    crossB: join(edge('DB'), edge('DL')),
    pair: join(corners[CORNERS.indexOf('DFR')]!, edge('FR')),
  }
}

/** For the combinations no cube can have, such as two pieces in one place. */
export const UNREACHED = 255

/** The fewest moves from `solved` to every state that can be reached from it. */
function distancesFrom(solved: number, size: number, turn: (state: number, move: number) => number) {
  const distances = new Uint8Array(size).fill(UNREACHED)
  distances[solved] = 0
  const reached = [solved]
  for (const state of reached) {
    for (let move = 0; move < MOVES.length; move += 1) {
      const next = turn(state, move)
      if (distances[next] !== UNREACHED) continue
      distances[next] = distances[state]! + 1
      reached.push(next)
    }
  }
  return distances
}

function buildTables() {
  const turned = MOVES.map((move) => cubeNetForScramble(move, 3)!.faces)
  const edgeTurns = turned.map((faces) => locate(faces, EDGES))
  const cornerTurns = turned.map((faces) => locate(faces, CORNERS))
  /** Where each move takes two pieces, by `joined state * moves + move`. */
  const joinTurns = (first: number[][], second: number[][]) =>
    Uint16Array.from({ length: PAIR_STATES * MOVES.length }, (_, i) => {
      const move = i % MOVES.length
      const state = Math.floor(i / MOVES.length)
      return join(first[move]![Math.floor(state / PLACES)]!, second[move]![state % PLACES]!)
    })
  const crossTurns = joinTurns(edgeTurns, edgeTurns)
  const pairTurns = joinTurns(cornerTurns, edgeTurns)

  const solved = readState(cubeNetForScramble("U U'", 3)!.faces)
  return {
    crossTurns,
    pairTurns,
    crossDistances: distancesFrom(
      solved.crossA * PAIR_STATES + solved.crossB,
      PAIR_STATES * PAIR_STATES,
      (state, move) =>
        crossTurns[Math.floor(state / PAIR_STATES) * MOVES.length + move]! * PAIR_STATES
        + crossTurns[(state % PAIR_STATES) * MOVES.length + move]!,
    ),
    pairDistances: distancesFrom(solved.pair, PAIR_STATES, (state, move) => pairTurns[state * MOVES.length + move]!),
  }
}

let tables: ReturnType<typeof buildTables> | undefined
/** Built once, at the first request. Exported for the tests. */
export const crossTables = () => (tables ??= buildTables())

/** For a plain cross, where every place of the pair is as good as solved. */
const ANY_PAIR = new Uint8Array(PAIR_STATES)

/** Solves the cross on the bottom, and for an x-cross the front right pair with it. */
function shortestMoves(faces: CubeFacelets, kind: CrossKind): string[] {
  const { crossTurns, pairTurns, crossDistances, pairDistances } = crossTables()
  const pairLeft = kind === 'xcross' ? pairDistances : ANY_PAIR
  const path: string[] = []

  // The cross and the pair each give a least number of moves, which cuts off
  // nearly every branch that cannot finish in the moves left.
  const search = (crossA: number, crossB: number, pair: number, left: number, lastFace: number): boolean => {
    if (crossDistances[crossA * PAIR_STATES + crossB]! > left || pairLeft[pair]! > left) return false
    if (left === 0) return true
    for (let face = 0; face < FACES.length; face += 1) {
      // Never turn one face twice in a row, and turn opposite faces in one order only.
      if (face >> 1 === lastFace >> 1 && face <= lastFace) continue
      for (let move = face * 3; move < face * 3 + 3; move += 1) {
        path.push(MOVES[move]!)
        if (search(
          crossTurns[crossA * MOVES.length + move]!,
          crossTurns[crossB * MOVES.length + move]!,
          pairTurns[pair * MOVES.length + move]!,
          left - 1,
          face,
        )) return true
        path.pop()
      }
    }
    return false
  }

  const { crossA, crossB, pair } = readState(faces)
  let length = 0
  while (!search(crossA, crossB, pair, length, -1)) length += 1
  return path
}

/**
 * Shortest solutions: one for a cross, one for each of the four pairs for an
 * x-cross with the shortest first. `null` when the scramble is not a 3×3 scramble.
 */
export function solveCross({ scramble, kind, face }: CrossRequest): CrossSolution[] | null {
  const facesAfter = (turns: string) => cubeNetForScramble(`${scramble} ${turns}`, 3)!.faces
  // Checked without a rotation, because an empty scramble plus one would be readable.
  if (!cubeNetForScramble(scramble, 3)) return null

  const rotation = ROTATIONS.find((turns) => centre(facesAfter(turns), 'D') === face)!
  const held = facesAfter(rotation)
  if (kind === 'cross') return [{ rotation, moves: shortestMoves(held, kind), slot: null, pair: null }]

  return SLOTS.map(({ slot, sides, turn }) => {
    const turned = facesAfter(`${rotation} ${turn}`)
    /** The same move, named as the cube was held before `turn`. */
    const beforeTurn = (move: string) => {
      const color = centre(turned, move[0] as CubeFace)
      return FACES.find((name) => centre(held, name) === color)! + move.slice(1)
    }
    return {
      rotation,
      moves: shortestMoves(turned, kind).map(beforeTurn),
      slot,
      pair: [centre(held, sides[0]), centre(held, sides[1])] as const,
    }
  }).sort((a, b) => a.moves.length - b.moves.length)
}
