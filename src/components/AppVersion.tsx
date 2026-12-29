import { useOpenAbout } from '../hooks/useOpenAbout'
import { CUBELAB_VERSION } from '../lib/version'

/** The version label. It opens About, except in a loading placeholder. */
export function AppVersion({ placeholder = false }: { placeholder?: boolean }) {
  const openAbout = useOpenAbout()
  const label = {
    className: 'app-version',
    'data-testid': 'app-version',
    children: CUBELAB_VERSION,
  }
  return openAbout && !placeholder ? (
    <button
      {...label}
      type="button"
      title="About CubeLab"
      aria-label={`CubeLab version ${CUBELAB_VERSION}. About CubeLab`}
      aria-haspopup="dialog"
      onClick={openAbout}
    />
  ) : (
    <span
      {...label}
      title={`CubeLab ${CUBELAB_VERSION}`}
      aria-label={`CubeLab version ${CUBELAB_VERSION}`}
    />
  )
}
