import { CUBE_FACES, type CubeFace } from './cubeNet'
import { FTO_FACES, type FtoFace } from './ftoNet'
import type { CubeColors } from '../types'

/**
 * Standard six-face colour scheme.
 *
 * The Draw Scramble 2D net reads the matching `--cube-face-*` tokens from
 * `src/styles/theme.css` (theme tests keep the two definitions identical), while the
 * 3D twisty-player can only accept concrete values. Keeping one canonical
 * table here means a sticker never changes colour between the two views.
 */
export const CUBE_FACE_COLORS: Readonly<Record<CubeFace, string>> = {
  U: '#FFFFFF',
  D: '#FFFF00',
  F: '#00FF00',
  B: '#0000FF',
  R: '#FF0000',
  L: '#FF8000',
}

/**
 * FTO scheme: U/F/R/B/D match the cube, BL is orange, and L and BR add purple
 * and gray. The 2D net reads the cube tokens and `--fto-face-*`.
 */
export const FTO_FACE_COLORS: Readonly<Record<FtoFace, string>> = {
  U: CUBE_FACE_COLORS.U,
  F: CUBE_FACE_COLORS.F,
  R: CUBE_FACE_COLORS.R,
  L: '#8800DD',
  B: CUBE_FACE_COLORS.B,
  BR: '#AAAAAA',
  BL: '#FF8000',
  D: CUBE_FACE_COLORS.D,
}

/** The standard color, and the name Settings gives the side for a color of the person's own. */
const FACE_NAMES: Record<CubeFace, readonly [color: string, side: string]> = {
  U: ['White', 'Up'], L: ['Orange', 'Left'], F: ['Green', 'Front'],
  R: ['Red', 'Right'], B: ['Blue', 'Back'], D: ['Yellow', 'Down'],
}

/** What to call a face in the colors being drawn. */
export const cubeFaceName = (face: CubeFace, colors: Readonly<Record<CubeFace, string>> = active): string =>
  FACE_NAMES[face][colors[face] === CUBE_FACE_COLORS[face] ? 0 : 1]

let active: Readonly<Record<CubeFace, string>> = CUBE_FACE_COLORS
const listeners = new Set<() => void>()

/** The colours being drawn. A new object each time one of them changes. */
export function activeCubeColors(): Readonly<Record<CubeFace, string>> {
  return active
}

/** The style value that paints with a face's color, the person's own if they chose one. */
export const cubeFaceFill = (face: CubeFace): string => `var(--cube-face-${face.toLowerCase()})`

export function subscribeCubeColors(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * Draws with the person's own colours; `null` keeps a face standard. The nets
 * read them from the document root, the 3D puzzles from `activeCubeColors`.
 */
export function applyOwnCubeColors(own: CubeColors, root: HTMLElement = document.documentElement): void {
  for (const face of CUBE_FACES) {
    const property = `--cube-face-${face.toLowerCase()}`
    if (own[face]) root.style.setProperty(property, own[face])
    else root.style.removeProperty(property)
  }
  if (CUBE_FACES.every((face) => (own[face] ?? CUBE_FACE_COLORS[face]) === active[face])) return
  active = Object.fromEntries(CUBE_FACES.map((face) => [face, own[face] ?? CUBE_FACE_COLORS[face]])) as Record<CubeFace, string>
  for (const listener of listeners) listener()
}

/**
 * cubing.js' puzzle-geometry owns a mutable `colors` map keyed by face name.
 * `get3d()` copies those values into the puzzle's vertex colours, so the map
 * must be updated before the twisty player builds a PG3D scene. The property is
 * private in cubing.js' typings, hence this structural type.
 */
export interface PuzzleGeometryColors {
  colors?: Record<string, string>
}

/**
 * Apply the active scheme to a puzzle-geometry instance in place. Loaders
 * cache one geometry per puzzle, so every later PG3D build reuses the corrected
 * palette.
 */
export function applyCubeFaceColors(geometry: PuzzleGeometryColors): void {
  if (!geometry.colors) return
  for (const face of CUBE_FACES) {
    geometry.colors[face] = active[face]
  }
}

/** The same for the FTO, whose back face cubing.js names `BB`. L, BR and BL are its own colours. */
export function applyFtoFaceColors(geometry: PuzzleGeometryColors): void {
  if (!geometry.colors) return
  for (const face of FTO_FACES) {
    geometry.colors[face === 'B' ? 'BB' : face] = face === 'L' || face === 'BR' || face === 'BL' ? FTO_FACE_COLORS[face] : active[face]
  }
}
