/**
 * Conversion between catalog case definitions and mathematically constructed
 * cube states. These helpers let setup generation resolve a verified case
 * definition without storing a serialized cubie state or third-party algorithm.
 */

import {
  AUF_ALGS,
  CORNER_PIECES,
  Cube3StateError,
  EDGE_PIECES,
  applyAlgorithm,
  isF2lSolved,
  isOllState,
  isPllState,
  isStandardFrame,
  type CornerPiece,
  type Cube3Model,
  type Cube3State,
  type EdgePiece,
} from './cube3'
import {
  OLL_SKIP_CASE_ID,
  type OllCaseId,
} from './catalog/ollCases'
import { PLL_CASE_BY_SIGNATURE, PLL_SKIP_CASE_ID } from './catalog/pllCases'
import type { CaseKind, TrainingCaseDefinition } from './catalog/types'
import {
  canonicalOllSignature,
  OLL_SKIP_ORIENTATION_SIGNATURE,
} from './caseSignature'
import { f2lSignature, parseF2lSignature } from './catalog/f2lCases'
import { lllSignature, parseLllSignature, type FullLastLayerSignature } from './catalog/lllCases'
import { collSignature, parseLastLayerSignature, zbllSignature, type LastLayerSignature } from './catalog/zbllCases'
import { VLS_INSERTION, parseVlsRepresentative } from './catalog/vlsCases'
import { pllDoubleCosetSignature } from './pllIdentity'

export interface CaseIdentity {
  readonly kind: CaseKind
  readonly canonicalSignature: string
  readonly isSkip: boolean
  /** PLL case ID, OLL skip ID, or null for an unnamed OLL orientation. */
  readonly namedCaseId: OllCaseId | string | null
}

function parseOllSignature(signature: string): {
  readonly cornerOrientations: readonly number[]
  readonly edgeOrientations: readonly number[]
} {
  const match = /^([0-2]{4})\|([0-1]{4})$/.exec(signature)
  if (!match) {
    throw new Cube3StateError(
      `Invalid OLL orientation signature "${signature}"; expected cccc|eeee.`,
    )
  }
  return {
    cornerOrientations: [...match[1]!].map(Number),
    edgeOrientations: [...match[2]!].map(Number),
  }
}

function parsePllSignature(signature: string): {
  readonly cornerPieces: readonly number[]
  readonly edgePieces: readonly number[]
} {
  const match = /^([^|]+)\|([^|]+)$/.exec(signature)
  if (!match) {
    throw new Cube3StateError(
      `Invalid PLL permutation signature "${signature}".`,
    )
  }
  const cornerNames = match[1]!.split(',').map((name) => name.trim())
  const edgeNames = match[2]!.split(',').map((name) => name.trim())
  if (cornerNames.length !== 4 || edgeNames.length !== 4) {
    throw new Cube3StateError(
      `Invalid PLL permutation signature "${signature}"; expected four corners and four edges.`,
    )
  }

  const cornerPieces = cornerNames.map((name) => {
    const index = CORNER_PIECES.indexOf(name as CornerPiece)
    if (index < 0 || index >= 4) {
      throw new Cube3StateError(
        `PLL signature contains invalid U-layer corner "${name}".`,
      )
    }
    return index
  })
  const edgePieces = edgeNames.map((name) => {
    const index = EDGE_PIECES.indexOf(name as EdgePiece)
    if (index < 0 || index >= 4) {
      throw new Cube3StateError(
        `PLL signature contains invalid U-layer edge "${name}".`,
      )
    }
    return index
  })

  if (new Set(cornerPieces).size !== 4 || new Set(edgePieces).size !== 4) {
    throw new Cube3StateError(
      `PLL signature "${signature}" repeats a last-layer piece.`,
    )
  }
  return { cornerPieces, edgePieces }
}

/** Builds a valid representative state for a case definition's signature. */
export function buildCaseRepresentativeState(
  model: Cube3Model,
  definition: TrainingCaseDefinition,
): Cube3State {
  let state: Cube3State

  if (definition.kind === 'oll-orientation') {
    const { cornerOrientations, edgeOrientations } = parseOllSignature(
      definition.representativeSignature ?? definition.canonicalSignature,
    )
    state = model.createState({
      cornerPieces: [0, 1, 2, 3, 4, 5, 6, 7],
      cornerOrientations: [...cornerOrientations, 0, 0, 0, 0],
      edgePieces: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      edgeOrientations: [...edgeOrientations, 0, 0, 0, 0, 0, 0, 0, 0],
    })
  } else if (definition.kind === 'pll-permutation') {
    const { cornerPieces, edgePieces } = parsePllSignature(
      definition.representativeSignature ?? definition.canonicalSignature,
    )
    state = model.createState({
      cornerPieces: [...cornerPieces, 4, 5, 6, 7],
      cornerOrientations: new Array<number>(8).fill(0),
      edgePieces: [...edgePieces, 4, 5, 6, 7, 8, 9, 10, 11],
      edgeOrientations: new Array<number>(12).fill(0),
    })
  } else if (definition.kind === 'f2l-pair') {
    state = f2lRepresentative(model, definition.representativeSignature!)
  } else if (definition.kind === 'vls-last-slot') {
    state = model.createState(parseVlsRepresentative(definition.representativeSignature!))
  } else if (definition.kind === 'coll-corners' || definition.kind === 'zbll-last-layer') {
    const { corners, twists, edges } = parseLastLayerSignature(definition.representativeSignature!)
    state = model.createState({
      cornerPieces: [...corners, 4, 5, 6, 7],
      cornerOrientations: [...twists, 0, 0, 0, 0],
      edgePieces: [...edges, 4, 5, 6, 7, 8, 9, 10, 11],
      edgeOrientations: new Array<number>(12).fill(0),
    })
  } else if (definition.kind === '1lll-last-layer') {
    const { corners, twists, edges, flips } = parseLllSignature(definition.representativeSignature!)
    state = model.createState({
      cornerPieces: [...corners, 4, 5, 6, 7],
      cornerOrientations: [...twists, 0, 0, 0, 0],
      edgePieces: [...edges, 4, 5, 6, 7, 8, 9, 10, 11],
      edgeOrientations: [...flips, 0, 0, 0, 0, 0, 0, 0, 0],
    })
  } else {
    throw new Cube3StateError(
      `Unsupported case kind "${definition.kind}".`,
    )
  }

  assertCaseState(state, definition)
  return state
}

const FR_CORNER = CORNER_PIECES.indexOf('DFR')
const FR_EDGE = EDGE_PIECES.indexOf('FR')

/** The pair where the case shows it. The last-layer pieces fill the other places in some legal order. */
function f2lRepresentative(model: Cube3Model, signature: string): Cube3State {
  const { corner, twist, edge, flip } = parseF2lSignature(signature)
  const cornerPieces = CORNER_PIECES.map((_, index) => index)
  const cornerOrientations = cornerPieces.map(() => 0)
  const edgePieces = EDGE_PIECES.map((_, index) => index)
  const edgeOrientations = edgePieces.map(() => 0)
  const cornerAt = corner === 'slot' ? FR_CORNER : corner
  const edgeAt = edge === 'slot' ? FR_EDGE : edge
  cornerPieces[FR_CORNER] = cornerAt
  cornerPieces[cornerAt] = FR_CORNER
  cornerOrientations[cornerAt] = twist
  edgePieces[FR_EDGE] = edgeAt
  edgePieces[edgeAt] = FR_EDGE
  edgeOrientations[edgeAt] = flip
  // One last-layer corner and edge take up the twist and flip, and a swap the parity.
  cornerOrientations[cornerAt === 2 ? 1 : 2] = (3 - twist) % 3
  edgeOrientations[edgeAt === 2 ? 1 : 2] = flip
  if ((corner === 'slot') !== (edge === 'slot')) {
    [cornerPieces[1], cornerPieces[2]] = [cornerPieces[2]!, cornerPieces[1]!]
  }
  return model.createState({ cornerPieces, cornerOrientations, edgePieces, edgeOrientations })
}

function f2lStateSignature(state: Cube3State): string {
  const corners = state.patternData.CORNERS!
  const edges = state.patternData.EDGES!
  const home = (orbit: typeof corners, index: number) => orbit.pieces[index] === index && orbit.orientation[index] === 0
  if (!isStandardFrame(state) || ![5, 6, 7].every((index) => home(corners, index)) ||
    ![4, 5, 6, 7, 9, 10, 11].every((index) => home(edges, index))) {
    throw new Cube3StateError('F2L case identity requires a solved cross and the other three slots solved.')
  }
  const corner = corners.pieces.indexOf(FR_CORNER)
  const edge = edges.pieces.indexOf(FR_EDGE)
  return f2lSignature({
    corner: corner === FR_CORNER ? 'slot' : corner, twist: corners.orientation[corner]!,
    edge: edge === FR_EDGE ? 'slot' : edge, flip: edges.orientation[edge]!,
  })
}

/** Places the last pair for `R U' R'` and reads the last-layer orientation. */
function vlsStateSignature(state: Cube3State): string {
  const corners = state.patternData.CORNERS!
  const edges = state.patternData.EDGES!
  const home = (orbit: typeof corners, index: number) => orbit.pieces[index] === index && orbit.orientation[index] === 0
  if (!isStandardFrame(state) || ![5, 6, 7].every((index) => home(corners, index)) ||
    ![4, 5, 6, 7, 9, 10, 11].every((index) => home(edges, index))) {
    throw new Cube3StateError('VLS case identity requires a solved cross and the other three slots solved.')
  }
  for (const auf of AUF_ALGS) {
    const turned = auf ? applyAlgorithm(state, auf) : state
    if (!isF2lSolved(applyAlgorithm(turned, VLS_INSERTION))) continue
    const alignedCorners = turned.patternData.CORNERS!
    const alignedEdges = turned.patternData.EDGES!
    return `${[...alignedCorners.orientation.slice(0, 4)].join('')}${alignedCorners.orientation[4]}|${[...alignedEdges.orientation.slice(0, 4)].join('')}${alignedEdges.orientation[8]}`
  }
  throw new Cube3StateError('VLS case identity requires the last pair to insert with R U\' R\' after a U turn.')
}

/** The last layer of a COLL or ZBLL state. */
export function lastLayerOf(state: Cube3State): LastLayerSignature {
  const corners = state.patternData.CORNERS!
  const edges = state.patternData.EDGES!
  if (!isOllState(state) || edges.orientation.slice(0, 4).some((value) => value !== 0)) {
    throw new Cube3StateError('COLL and ZBLL case identity requires a solved F2L and oriented last-layer edges.')
  }
  return { corners: corners.pieces.slice(0, 4), twists: corners.orientation.slice(0, 4), edges: edges.pieces.slice(0, 4) }
}

/** The last layer of a 1LLL state, including unoriented edges. */
export function fullLastLayerOf(state: Cube3State): FullLastLayerSignature {
  const corners = state.patternData.CORNERS!
  const edges = state.patternData.EDGES!
  if (!isOllState(state)) {
    throw new Cube3StateError('1LLL case identity requires a solved F2L and the last layer in U.')
  }
  return {
    corners: corners.pieces.slice(0, 4), twists: corners.orientation.slice(0, 4),
    edges: edges.pieces.slice(0, 4), flips: edges.orientation.slice(0, 4),
  }
}

/** Identifies a valid case state using the set's standard identity. */
export function identifyCaseState(
  state: Cube3State,
  kind: CaseKind,
): CaseIdentity {
  if (kind === 'oll-orientation') {
    if (!isOllState(state)) {
      throw new Cube3StateError(
        'OLL case identity requires a solved F2L and the last layer in U.',
      )
    }
    const canonicalSignature = canonicalOllSignature(state)
    const isSkip =
      canonicalSignature === OLL_SKIP_ORIENTATION_SIGNATURE
    return {
      kind,
      canonicalSignature,
      isSkip,
      namedCaseId: isSkip ? OLL_SKIP_CASE_ID : null,
    }
  }

  if (kind === 'pll-permutation') {
    if (!isPllState(state)) {
      throw new Cube3StateError(
        'PLL case identity requires a solved F2L, the last layer in U, and all U stickers oriented.',
      )
    }
    const canonicalSignature = pllDoubleCosetSignature(state)
    const definition = PLL_CASE_BY_SIGNATURE.get(canonicalSignature)
    if (!definition) {
      throw new Cube3StateError(
        `PLL signature ${canonicalSignature} does not map to a standard named case.`,
      )
    }
    return {
      kind,
      canonicalSignature,
      isSkip: definition.id === PLL_SKIP_CASE_ID,
      namedCaseId: definition.id,
    }
  }

  if (kind === 'f2l-pair') {
    const canonicalSignature = f2lStateSignature(state)
    return { kind, canonicalSignature, isSkip: canonicalSignature === 's0|s0', namedCaseId: null }
  }

  if (kind === 'vls-last-slot') {
    return { kind, canonicalSignature: vlsStateSignature(state), isSkip: false, namedCaseId: null }
  }

  if (kind === 'coll-corners' || kind === 'zbll-last-layer') {
    const layer = lastLayerOf(state)
    return {
      kind, canonicalSignature: kind === 'coll-corners' ? collSignature(layer) : zbllSignature(layer),
      isSkip: layer.twists.every((twist) => twist === 0), namedCaseId: null,
    }
  }

  if (kind === '1lll-last-layer') {
    const layer = fullLastLayerOf(state)
    const canonicalSignature = lllSignature(layer)
    const turn = layer.corners[0]!
    const solved = layer.twists.every((twist) => twist === 0) && layer.flips.every((flip) => flip === 0) &&
      layer.corners.every((piece, index) => piece === (turn + index) % 4) &&
      layer.edges.every((piece, index) => piece === (turn + index) % 4)
    return { kind, canonicalSignature, isSkip: solved, namedCaseId: null }
  }

  throw new Cube3StateError(`Unsupported case kind "${kind}".`)
}

/** Rejects a state unless it belongs to the supplied case definition. */
export function assertCaseState(
  state: Cube3State,
  definition: TrainingCaseDefinition,
): CaseIdentity {
  const identity = identifyCaseState(state, definition.kind)

  if (identity.canonicalSignature !== definition.canonicalSignature) {
    throw new Cube3StateError(
      `State signature ${identity.canonicalSignature} does not match ${definition.id} (${definition.canonicalSignature}).`,
    )
  }
  if (
    definition.kind === 'pll-permutation' &&
    identity.namedCaseId !== definition.id
  ) {
    throw new Cube3StateError(
      `State is ${identity.namedCaseId ?? 'unknown'}, not ${definition.id}.`,
    )
  }
  if (definition.isSkip !== identity.isSkip) {
    throw new Cube3StateError(
      `State skip status ${identity.isSkip} does not match ${definition.id}.`,
    )
  }

  return identity
}
