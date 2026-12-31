import { useSyncExternalStore } from 'react'
import { activeCubeColors, CUBE_FACE_COLORS, cubeFaceFill, cubeFaceName, subscribeCubeColors } from '../../lib/cubeColors'
import type { CubeFace } from '../../lib/cubeNet'
import { crossBottom } from '../../lib/training/catalog/crossCases'
import type { TrainingSetupSnapshot } from '../../lib/training/types'

/** How to hold the cube for a cross scramble. The shortest cross starts from this hold. */
export function ScrambleHold({ setup }: { setup: TrainingSetupSnapshot }) {
  const bottom = crossBottom(setup)
  const colors = useSyncExternalStore(subscribeCubeColors, activeCubeColors)
  // A color of the person's own has no name, so its swatch says it.
  const side = (face: CubeFace) => <span>
    <i style={{ background: cubeFaceFill(face) }} aria-hidden="true" />
    {colors[face] === CUBE_FACE_COLORS[face] ? ` ${cubeFaceName(face, colors).toLowerCase()}`
      : <span className="sr-only"> your {cubeFaceName(face, colors)} color</span>}
  </span>
  return (
    <p className="training-scramble-hold" data-testid="scramble-hold">
      Hold {bottom ? <>{side(bottom)} on the bottom</> : <>{side('U')} on top, {side('F')} in front</>}
    </p>
  )
}
