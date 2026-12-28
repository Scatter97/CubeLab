import { Button } from '@/components/ui/elements'
import { CUBE_FACE_COLORS } from '../lib/cubeColors'
import { DEFAULT_SETTINGS } from '../lib/storage'
import type { CubeColors } from '../types'
import './appearance-extras.css'

const FACES = [['U', 'Up'], ['D', 'Down'], ['F', 'Front'], ['B', 'Back'], ['R', 'Right'], ['L', 'Left']] as const

export function CubeColorSettings({ colors, onChange }: {
  colors: CubeColors
  onChange: (colors: CubeColors) => void
}) {
  return (
    <section className="settings-section" aria-labelledby="settings-cube-colors-title">
      <div className="settings-section-heading">
        <h4 className="settings-subheading" id="settings-cube-colors-title">Cube colors</h4>
        {FACES.some(([face]) => colors[face]) ? (
          <Button type="button" className="text-button" aria-label="Reset cube colors"
            onClick={() => onChange({ ...DEFAULT_SETTINGS.cubeColors })}>Reset</Button>
        ) : null}
      </div>
      <div className="settings-row cube-colors-row">
        <span className="settings-row-description" data-keywords="sticker stickers scheme face puzzle draw scramble">
          Used by Draw Scramble for cubes and the FTO, in 2D and 3D.
        </span>
        <div className="cube-colors" role="group" aria-labelledby="settings-cube-colors-title">
          {FACES.map(([face, name]) => (
            <label key={face}>
              <input type="color" className="appearance-color-swatch" data-testid={`cube-color-${face}`}
                value={(colors[face] ?? CUBE_FACE_COLORS[face]).toLowerCase()}
                onChange={(event) => onChange({ ...colors, [face]: event.target.value })} />
              {name}
            </label>
          ))}
        </div>
      </div>
    </section>
  )
}
