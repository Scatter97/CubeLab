import type { CubeFace } from '../cubeNet'
import { CUBE_FACES } from '../cubeNet'
import type { BlindSetup } from '../../types'
import { SPOTS, forEachPiece, heldColors } from './cube'

export const STANDARD_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWX'

/** Two edges on top that can be left swapped on an odd scramble, as `withSwappedEdges` reads them. */
export const EDGE_SWAPS = ['UF-UR', 'UF-UL', 'UF-UB', 'UB-UR', 'UB-UL', 'UL-UR'] as const

export const MAX_WORD_LENGTH = 40
/** Two full lists, for a person who changed their letters. Keeps the settings record small. */
export const MAX_WORDS = 1200

export interface BlindMethod {
  id: 'pochmann' | 'm2' | 'threeStyle'
  label: string
  description: string
  buffers: BlindSetup['buffers']
}

/** The buffers each method is usually taught with. */
export const BLIND_METHODS: readonly BlindMethod[] = [
  {
    id: 'pochmann',
    label: 'Old Pochmann',
    description: 'Edges from UR, corners from UBL',
    buffers: { corners: 0, edges: 1, wings: 10, xCenters: 0, tCenters: 0 },
  },
  {
    id: 'm2',
    label: 'M2 and Old Pochmann',
    description: 'Edges from DF, corners from UBL',
    buffers: { corners: 0, edges: 20, wings: 10, xCenters: 0, tCenters: 0 },
  },
  {
    id: 'threeStyle',
    label: '3-style',
    description: 'Edges from UF, corners from UFR',
    buffers: { corners: 2, edges: 2, wings: 2, xCenters: 2, tCenters: 2 },
  },
]

/** Standard lettering with white on top and green in front. */
export function blindSetupFor(method: BlindMethod): BlindSetup {
  return {
    top: 'U',
    front: 'F',
    letters: forEachPiece(() => STANDARD_LETTERS),
    buffers: { ...method.buffers },
    edgeSwap: null,
    words: {},
  }
}

/** One letter or digit as it is stored, or `null` for anything else. */
export function readLetter(text: string): string | null {
  const letter = text.trim().toLocaleUpperCase('en')
  return /^[\p{L}\p{N}]$/u.test(letter) ? letter : null
}

function parseLetters(value: unknown): string {
  if (typeof value !== 'string') return STANDARD_LETTERS
  const letters = [...value].map(readLetter)
  return letters.length === SPOTS && !letters.includes(null) && new Set(letters).size === SPOTS
    ? letters.join('')
    : STANDARD_LETTERS
}

function parseWords(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).flatMap(([pair, word]) => {
    const letters = [...pair]
    if (letters.length !== 2 || letters.some((letter) => readLetter(letter) !== letter)) return []
    const text = typeof word === 'string' ? word.trim().slice(0, MAX_WORD_LENGTH).trim() : ''
    return text ? [[pair, text]] : []
  }).slice(0, MAX_WORDS))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isFace = (value: unknown): value is CubeFace => CUBE_FACES.some((face) => face === value)

/** Reads a saved setup. `null` means the person has not chosen one yet. */
export function parseBlindSetup(value: unknown): BlindSetup | null {
  if (!isRecord(value)) return null
  const letters = isRecord(value.letters) ? value.letters : {}
  const buffers = isRecord(value.buffers) ? value.buffers : {}
  const { top, front } = value
  const hold = isFace(top) && isFace(front) && heldColors(top, front) ? { top, front } : { top: 'U', front: 'F' } as const
  return {
    ...hold,
    letters: forEachPiece((piece) => parseLetters(letters[piece])),
    buffers: forEachPiece((piece) => {
      const buffer = buffers[piece]
      return typeof buffer === 'number' && Number.isInteger(buffer) && buffer >= 0 && buffer < SPOTS
        ? buffer
        : BLIND_METHODS[0]!.buffers[piece]
    }),
    edgeSwap: EDGE_SWAPS.find((swap) => swap === value.edgeSwap) ?? null,
    words: parseWords(value.words),
  }
}
