/** Face-turning octahedron faces, in WCA notation (Regulation 12f). */
export const FTO_FACES = ['U', 'F', 'R', 'L', 'B', 'BR', 'BL', 'D'] as const

export type FtoFace = (typeof FTO_FACES)[number]

type Vec3 = readonly [number, number, number]

/**
 * The octahedron's vertices sit on the axes: +x is the top-right equatorial
 * vertex, +y the top-left one and +z the vertex pointing at the viewer (white
 * on top, green in front). Each face is therefore one octant.
 */
const FACE_SIGNS: Record<FtoFace, Vec3> = {
  U: [1, 1, 1],
  R: [1, -1, 1],
  L: [-1, 1, 1],
  F: [-1, -1, 1],
  B: [1, 1, -1],
  BR: [1, -1, -1],
  BL: [-1, 1, -1],
  D: [-1, -1, -1],
}

/**
 * Sticker centroids within a face, scaled so the coordinates are integers that
 * sum to 9. No coordinate is zero, so the signs alone identify the face.
 */
const FACE_POSITIONS: readonly Vec3[] = [
  [7, 1, 1], [1, 7, 1], [1, 1, 7], // corners
  [4, 4, 1], [4, 1, 4], [1, 4, 4], // edges
  [5, 2, 2], [2, 5, 2], [2, 2, 5], // centers
]

export interface FtoStickerSlot {
  face: FtoFace
  /** Unsigned centroid from `FACE_POSITIONS`. */
  position: Vec3
}

/** The 72 fixed sticker places, grouped by face. */
export const FTO_STICKER_SLOTS: readonly FtoStickerSlot[] = FTO_FACES.flatMap(
  (face) => FACE_POSITIONS.map((position) => ({ face, position })),
)

/** The colour shown at each of `FTO_STICKER_SLOTS`, named by its home face. */
export type FtoNet = readonly FtoFace[]

function multiply(a: Vec3, b: Vec3): Vec3 {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2]]
}

const SLOT_VECTORS = FTO_STICKER_SLOTS.map(({ face, position }) =>
  multiply(FACE_SIGNS[face], position),
)
const SLOT_INDEX = new Map(
  SLOT_VECTORS.map((vector, index) => [vector.join(), index]),
)

/**
 * For each slot, the slot whose sticker arrives there after a clockwise turn.
 * A turn moves the face's own layer: every centroid beyond a third of the way
 * from the centre to the face.
 */
function clockwiseSources(face: FtoFace): readonly number[] {
  const signs = FACE_SIGNS[face]
  const rightHanded = signs[0] * signs[1] * signs[2] === 1
  const sources = SLOT_VECTORS.map((_, index) => index)
  SLOT_VECTORS.forEach((vector, from) => {
    const [x, y, z] = multiply(signs, vector)
    if (x + y + z <= 3) return
    const turned = multiply(signs, rightHanded ? [y, z, x] : [z, x, y])
    sources[SLOT_INDEX.get(turned.join())!] = from
  })
  return sources
}

const TURNS = Object.fromEntries(
  FTO_FACES.map((face) => [face, clockwiseSources(face)]),
) as Record<FtoFace, readonly number[]>

const FTO_MOVE_PATTERN = /^(B[RL]|[URFLBD])(2?)('?)$/

/**
 * Simulates an FTO scramble. Returns `null` for empty or unsupported text so
 * the panel can say so instead of drawing a wrong state.
 */
export function ftoNetForScramble(scramble: string): FtoNet | null {
  const tokens = scramble.trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return null

  let net: FtoNet = FTO_STICKER_SLOTS.map((slot) => slot.face)
  for (const token of tokens) {
    const match = FTO_MOVE_PATTERN.exec(token)
    if (!match) return null
    const sources = TURNS[match[1] as FtoFace]
    // A face has three positions: two clockwise turns equal one prime turn.
    const turns = Boolean(match[2]) !== Boolean(match[3]) ? 2 : 1
    for (let turn = 0; turn < turns; turn += 1) {
      const previous = net
      net = sources.map((from) => previous[from]!)
    }
  }
  return net
}
