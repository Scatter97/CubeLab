import { FTO_STICKER_SLOTS, type FtoFace, type FtoStickerSlot } from './ftoNet'

type Point = readonly [number, number]

/**
 * Each half of the octahedron flattens to a square whose diagonals separate
 * four faces. The left square is the front (U, L, R, F around the corner that
 * points at the solver); the right square is the back seen from behind.
 *
 * `corners` maps the three barycentric axes to square corners, relative to the
 * square's centre; the third axis is always that centre.
 */
const FACE_LAYOUT: Record<
  FtoFace,
  { back: boolean; corners: readonly [Point, Point]; outward: Point }
> = {
  U: { back: false, corners: [[1, -1], [-1, -1]], outward: [0, -1] },
  R: { back: false, corners: [[1, -1], [1, 1]], outward: [1, 0] },
  L: { back: false, corners: [[-1, 1], [-1, -1]], outward: [-1, 0] },
  F: { back: false, corners: [[-1, 1], [1, 1]], outward: [0, 1] },
  B: { back: true, corners: [[-1, -1], [1, -1]], outward: [0, -1] },
  BR: { back: true, corners: [[-1, -1], [-1, 1]], outward: [-1, 0] },
  BL: { back: true, corners: [[1, 1], [1, -1]], outward: [1, 0] },
  D: { back: true, corners: [[1, 1], [-1, 1]], outward: [0, 1] },
}

/** Half the square's side; every sticker is a right triangle of area 1. */
const HALF = 3
/** How far each face moves away from its square's centre. */
const FACE_SHIFT = 0.2
/** Gap between the front and back squares. */
const HALF_GAP = 0.7
/** Fraction each sticker shrinks toward its centroid. */
const STICKER_INSET = 0.05
const MARGIN = 0.05

const SQUARE = 2 * (HALF + FACE_SHIFT)
const WIDTH = 2 * SQUARE + HALF_GAP + 2 * MARGIN
const HEIGHT = SQUARE + 2 * MARGIN

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}

function layoutSticker({ face, position }: FtoStickerSlot): { center: Point; points: string } {
  const { back, corners, outward } = FACE_LAYOUT[face]
  const centerX = MARGIN + SQUARE / 2 + (back ? SQUARE + HALF_GAP : 0)
  const centerY = MARGIN + SQUARE / 2
  const base = position.map((value) => Math.floor(value / 3))
  // Corner and edge stickers point one way on the triangular grid, centers the
  // other; the barycentric floor sums to 2 and 1 respectively.
  const pointsUp = base[0]! + base[1]! + base[2]! === 2
  const project = (weights: readonly number[]): Point => [
    centerX + outward[0] * FACE_SHIFT + weights[0]! * corners[0][0] + weights[1]! * corners[1][0],
    centerY + outward[1] * FACE_SHIFT + weights[0]! * corners[0][1] + weights[1]! * corners[1][1],
  ]
  const center = project(position.map((value) => value / 3))
  const points = [0, 1, 2]
    .map((axis) => {
      const vertex = project(
        base.map((value, index) => value + ((index === axis) === pointsUp ? 1 : 0)),
      )
      return vertex
        .map((value, index) => round(value + (center[index]! - value) * STICKER_INSET))
        .join(',')
    })
    .join(' ')
  return { center, points }
}

/** Drawing data for each of `FTO_STICKER_SLOTS`, in the same order. */
export const FTO_STICKER_LAYOUT = FTO_STICKER_SLOTS.map(layoutSticker)

export const FTO_NET_WIDTH = round(WIDTH)
export const FTO_NET_HEIGHT = round(HEIGHT)
