import { useCallback, useState } from 'react'

import { isSiteResetInProgress } from '../lib/siteReset'

export const DRAW_SCRAMBLE_ROTATE_KEY = 'cubelab:drawScrambleRotate:v1'

export function loadDrawScrambleRotate(): boolean {
  try {
    return localStorage.getItem(DRAW_SCRAMBLE_ROTATE_KEY) === '1'
  } catch {
    return false
  }
}

export function useDrawScrambleRotate(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabled] = useState(() => loadDrawScrambleRotate())
  const update = useCallback((next: boolean) => {
    setEnabled(next)
    try {
      if (!isSiteResetInProgress()) {
        if (next) localStorage.setItem(DRAW_SCRAMBLE_ROTATE_KEY, '1')
        else localStorage.removeItem(DRAW_SCRAMBLE_ROTATE_KEY)
      }
    } catch {
      // ignore
    }
  }, [])
  return [enabled, update]
}
