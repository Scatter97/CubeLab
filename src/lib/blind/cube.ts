/**
 * The stickers a blindfolded solver letters, and where each one belongs.
 *
 * Every piece type has 24 spots, numbered in Speffz order: the faces U, L, F, R,
 * B, D, and on each face clockwise from its upper left. A number therefore means
 * the same place whichever letters the person uses.
 */
import {
  CUBE_FACES, FACE_NEIGHBOURS, cubeNetForScramble, type CubeFace, type CubeFacelets,
} from '../cubeNet'

export type BlindPiece = 'corners' | 'edges' | 'wings' | 'xCenters' | 'tCenters'

export const BLIND_PIECES: readonly BlindPiece[] = ['corners', 'edges', 'wings', 'xCenters', 'tCenters']
export const SPOTS = 24

export const forEachPiece = <T>(valueOf: (piece: BlindPiece) => T): Record<BlindPiece, T> =>
  Object.fromEntries(BLIND_PIECES.map((piece) => [piece, valueOf(piece)])) as Record<BlindPiece, T>

/** The sizes that are solved blindfolded, with the pieces each one has. */
export const PIECES_BY_SIZE: Readonly<Record<number, readonly BlindPiece[]>> = {
  3: ['corners', 'edges'],
  4: ['corners', 'wings', 'xCenters'],
  5: BLIND_PIECES,
}

const ALL_SPOTS = Array.from({ length: SPOTS }, (_, spot) => spot)

export const isCenter = (piece: BlindPiece): boolean => piece === 'xCenters' || piece === 'tCenters'

const faceOf = (spot: number): CubeFace => CUBE_FACES[spot >> 2]!
/** The face beside a spot, counted clockwise from the one above; `step` moves on from there. */
const side = (spot: number, step: number): string => FACE_NEIGHBOURS[faceOf(spot)][(spot + step) & 3]!

/** The faces of a corner, clockwise around it from the spot's own, and those of an edge. */
const CORNER_FACES = ALL_SPOTS.map((spot) => faceOf(spot) + side(spot, 3) + side(spot, 0))
const EDGE_FACES = ALL_SPOTS.map((spot) => faceOf(spot) + side(spot, 0))

const CORNER_STICKERS = CORNER_FACES.map(([a, b, c]) =>
  [a! + b! + c!, b! + c! + a!, c! + a! + b!].map((faces) => CORNER_FACES.indexOf(faces)))
const EDGE_STICKERS = EDGE_FACES.map(([a, b]) => [a! + b!, b! + a!].map((faces) => EDGE_FACES.indexOf(faces)))
const SINGLE_STICKERS = ALL_SPOTS.map((spot) => [spot])

/** The spots of the piece at `spot`, itself first. Wings and centers have one letter each. */
export function stickersOf(piece: BlindPiece, spot: number): readonly number[] {
  if (piece === 'corners') return CORNER_STICKERS[spot]!
  if (piece === 'edges') return EDGE_STICKERS[spot]!
  return SINGLE_STICKERS[spot]!
}

/** Front, back, top and bottom are said before right and left: UFR, not URF. */
const sayInOrder = (faces: string): string => [...faces].sort((a, b) => 'UDFBRL'.indexOf(a) - 'UDFBRL'.indexOf(b)).join('')

const SPOT_NAMES: Record<BlindPiece, readonly string[]> = {
  corners: ALL_SPOTS.map((spot) => faceOf(spot) + sayInOrder(side(spot, 3) + side(spot, 0))),
  edges: EDGE_FACES,
  wings: ALL_SPOTS.map((spot) => EDGE_FACES[spot]! + side(spot, 3).toLowerCase()),
  xCenters: ALL_SPOTS.map((spot) => faceOf(spot) + sayInOrder(side(spot, 3) + side(spot, 0)).toLowerCase()),
  tCenters: ALL_SPOTS.map((spot) => faceOf(spot) + side(spot, 0).toLowerCase()),
}

/** The usual name of a spot, such as UFR, UF, UFr, Ufr or Uf. */
export const spotName = (piece: BlindPiece, spot: number): string => SPOT_NAMES[piece][spot]!

type Cell = readonly [row: number, col: number]

function turnedCell([row, col]: Cell, quarterTurns: number, size: number): Cell {
  let cell: Cell = [row, col]
  for (let turn = 0; turn < quarterTurns; turn += 1) cell = [cell[1], size - 1 - cell[0]]
  return cell
}

/** The sticker of a spot on its face. */
export function spotCell(piece: BlindPiece, spot: number, size: number): Cell {
  const middle = (size - 1) / 2
  const first: Record<BlindPiece, Cell> = {
    corners: [0, 0], edges: [0, middle], wings: [0, 1], xCenters: [1, 1], tCenters: [1, middle],
  }
  return turnedCell(first[piece], spot & 3, size)
}

type Colors = Readonly<Record<CubeFace, CubeFace>>

/** What is on each spot: the spot that sticker belongs to, or for a center the first spot of its face. */
export type SpotState = readonly number[]

function readPiece(faces: CubeFacelets, piece: BlindPiece, size: number, homeOf: Colors): SpotState | null {
  const homeAt = (face: string, [row, col]: Cell) => homeOf[faces[face as CubeFace][row]![col]!]
  const homes = ALL_SPOTS.map((spot) => {
    const own = homeAt(faceOf(spot), spotCell(piece, spot, size))
    if (isCenter(piece)) return CUBE_FACES.indexOf(own) * 4
    if (piece === 'wings') {
      // The other sticker of a wing has no letter, and is the last one along that edge.
      const [face, other] = EDGE_FACES[spot]!
      const edge = FACE_NEIGHBOURS[other as CubeFace].indexOf(face!)
      return EDGE_FACES.indexOf(own + homeAt(other!, turnedCell([0, size - 2], edge, size)))
    }
    const stickers = stickersOf(piece, spot)
    const home = stickers.map((sticker) => homeAt(faceOf(sticker), spotCell(piece, sticker, size))).join('')
    return (piece === 'corners' ? CORNER_FACES : EDGE_FACES).indexOf(home)
  })
  return homes.includes(-1) ? null : homes
}

const turnedFace = (face: CubeFace[][], quarterTurns: number): CubeFace[][] =>
  face.map((cells, row) => cells.map((_, col) => {
    // Reading a clockwise turn means looking up where the sticker came from.
    const [fromRow, fromCol] = turnedCell([row, col], (4 - quarterTurns) & 3, face.length)
    return face[fromRow]![fromCol]!
  }))

const TURNS: Record<string, (faces: CubeFacelets) => CubeFacelets> = {
  x: ({ U, D, F, B, R, L }) => ({
    U: F, F: D, D: turnedFace(B, 2), B: turnedFace(U, 2), R: turnedFace(R, 1), L: turnedFace(L, 3),
  }),
  y: ({ U, D, F, B, R, L }) => ({ U: turnedFace(U, 1), D: turnedFace(D, 3), F: R, R: B, B: L, L: F }),
  z: ({ U, D, F, B, R, L }) => ({
    U: turnedFace(L, 1), R: turnedFace(U, 1), D: turnedFace(R, 1), L: turnedFace(D, 1),
    F: turnedFace(F, 1), B: turnedFace(B, 3),
  }),
}

/** Every way to hold a cube, as whole-cube turns: a face to the top, then around. */
export const HOLDS: readonly string[] = ['', 'x', 'x2', "x'", 'z', "z'"].flatMap((top) =>
  ['', 'y', 'y2', "y'"].map((around) => `${top} ${around}`.trim()))

/** Turns the whole cube, written as in `HOLDS`. */
export function turnCube(faces: CubeFacelets, turns: string): CubeFacelets {
  let turned = faces
  for (const turn of turns.split(' ').filter(Boolean)) {
    const times = turn.endsWith('2') ? 2 : turn.endsWith("'") ? 3 : 1
    for (let time = 0; time < times; time += 1) turned = TURNS[turn[0]!]!(turned)
  }
  return turned
}

const SOLVED_CENTERS = Object.fromEntries(CUBE_FACES.map((face) => [face, [[face]]])) as CubeFacelets

/** The colour of each face when `top` and `front` are held up and forward. `null` for a hold no cube has. */
export function heldColors(top: CubeFace, front: CubeFace): Colors | null {
  for (const hold of HOLDS) {
    const held = turnCube(SOLVED_CENTERS, hold)
    if (held.U[0]![0] === top && held.F[0]![0] === front) {
      return Object.fromEntries(CUBE_FACES.map((face) => [face, held[face][0]![0]!])) as Record<CubeFace, CubeFace>
    }
  }
  return null
}

export interface CubeReading {
  /** Whole-cube turns after the scramble that bring the cube to the person's hold. */
  hold: string
  pieces: Partial<Record<BlindPiece, SpotState>>
}

/**
 * Reads a scramble in the person's hold. The middle centers of a 3×3 and a 5×5
 * leave one way to hold it. A 4×4 has none, so all 24 come back.
 * `null` when it is not a scramble of that size, or the size is not solved blindfolded.
 */
export function readCube(scramble: string, size: number, top: CubeFace, front: CubeFace): CubeReading[] | null {
  const types = PIECES_BY_SIZE[size]
  const net = types && cubeNetForScramble(scramble, size)
  const colors = heldColors(top, front)
  if (!net || !colors) return null

  const homeOf = Object.fromEntries(CUBE_FACES.map((face) => [colors[face], face])) as Record<CubeFace, CubeFace>
  const middle = (size - 1) / 2
  const readings: CubeReading[] = []
  for (const hold of HOLDS) {
    const faces = turnCube(net.faces, hold)
    if (size % 2 === 1 && (faces.U[middle]![middle] !== top || faces.F[middle]![middle] !== front)) continue
    const pieces: CubeReading['pieces'] = {}
    for (const piece of types) {
      const state = readPiece(faces, piece, size, homeOf)
      if (!state) return null
      pieces[piece] = state
    }
    readings.push({ hold, pieces })
  }
  return readings
}
