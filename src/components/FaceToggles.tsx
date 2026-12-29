import { useSyncExternalStore } from 'react'
import { Toggle } from '@/components/ui/controls'
import { activeCubeColors, cubeFaceFill, cubeFaceName, subscribeCubeColors } from '../lib/cubeColors'
import { CUBE_FACES, type CubeFace } from '../lib/cubeNet'
import './face-toggles.css'

/** The cross color as six buttons, one in each color of the cube. */
export function FaceToggles({ pressed, disabled, onPress }: {
  pressed: readonly CubeFace[]
  disabled?: boolean
  onPress: (face: CubeFace) => void
}) {
  const colors = useSyncExternalStore(subscribeCubeColors, activeCubeColors)
  return (
    <div className="face-toggles" role="group" aria-label="Cross color">
      {CUBE_FACES.map((face) => (
        <Toggle key={face} type="button" disabled={disabled} aria-pressed={pressed.includes(face)}
          aria-label={cubeFaceName(face, colors)} title={cubeFaceName(face, colors)} style={{ background: cubeFaceFill(face) }}
          onClick={() => onPress(face)} />
      ))}
    </div>
  )
}
