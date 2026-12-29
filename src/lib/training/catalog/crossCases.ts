/**
 * A cross is practiced from a whole scramble, so its case is not a cube state. It
 * is the colors the person solves the cross on: one, or several to choose from.
 */
import { cubeFaceName } from '../../cubeColors'
import type { CubeFace } from '../../cubeNet'
import type { TrainingCaseDefinition } from './types'

/** The order of the colors in a stored case ID. Never change it. */
const FACES: readonly CubeFace[] = ['U', 'L', 'F', 'R', 'B', 'D']

/** What an official 3×3 scramble holds, and so all a stored cross setup may hold. */
export const CROSS_SCRAMBLE = /^[UDLRFB][2']?(?: [UDLRFB][2']?)*$/

/** `cross:ud` for white and yellow, in whichever order they are given. */
export const crossCaseId = (faces: readonly CubeFace[]) =>
  `cross:${FACES.filter((face) => faces.includes(face)).join('').toLowerCase()}` as const

/** The colors of the given cross cases together. */
export const crossFaces = (caseIds: readonly string[]): CubeFace[] =>
  FACES.filter((face) => caseIds.some((id) => id.slice(id.indexOf(':')).includes(face.toLowerCase())))

function crossName(faces: readonly CubeFace[]): string {
  if (faces.length === FACES.length) return 'Any color cross'
  const names = faces.map((face, i) => i ? cubeFaceName(face).toLowerCase() : cubeFaceName(face))
  const last = names.pop()
  return `${names.length ? `${names.join(', ')} or ${last}` : last} cross`
}

/** Every choice of colors, the single colors first. */
export function deriveCrossCases(): readonly TrainingCaseDefinition[] {
  return Array.from({ length: 2 ** FACES.length - 1 }, (_, i) => FACES.filter((_face, bit) => (i + 1) & (1 << bit)))
    .sort((a, b) => a.length - b.length)
    .map((faces) => ({
      id: crossCaseId(faces), setId: 'cross', kind: 'cross-colors',
      // The names follow the person's own cube colors.
      get name() { return crossName(faces) },
      groupId: 'cross', canonicalSignature: faces.join(''), isSkip: false, selectable: true, alternativeAlgorithmIds: [],
    }))
}
