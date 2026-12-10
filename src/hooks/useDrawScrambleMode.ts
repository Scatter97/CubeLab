import { useCallback, useEffect, useState } from 'react'

import {
  DRAW_SCRAMBLE_MODE_CHOSEN_KEY,
  DRAW_SCRAMBLE_MODE_KEY,
  PRESENTATION_RESTORED_EVENT,
} from '../lib/presentationBackup'
import { isSiteResetInProgress } from '../lib/siteReset'

const STORAGE_KEY = DRAW_SCRAMBLE_MODE_KEY
const CHOSEN_KEY = DRAW_SCRAMBLE_MODE_CHOSEN_KEY

export type DrawScrambleMode = 'net' | '3d'

export function hasChosenDrawScrambleMode(): boolean {
  try {
    return localStorage.getItem(CHOSEN_KEY) === '1'
  } catch {
    return true
  }
}

export function markDrawScrambleModeChosen(): void {
  try {
    if (!isSiteResetInProgress()) localStorage.setItem(CHOSEN_KEY, '1')
  } catch {
    // ignore
  }
}

export function loadDrawScrambleMode(): DrawScrambleMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === '3d' || raw === 'net') return raw
  } catch {
    // ignore
  }
  return 'net'
}

export function useDrawScrambleMode(): [DrawScrambleMode, (mode: DrawScrambleMode) => void] {
  const [mode, setMode] = useState<DrawScrambleMode>(() => loadDrawScrambleMode())
  useEffect(() => {
    const refresh = () => setMode(loadDrawScrambleMode())
    window.addEventListener(PRESENTATION_RESTORED_EVENT, refresh)
    return () => window.removeEventListener(PRESENTATION_RESTORED_EVENT, refresh)
  }, [])
  const update = useCallback((next: DrawScrambleMode) => {
    setMode(next)
    markDrawScrambleModeChosen()
    try {
      if (!isSiteResetInProgress()) localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // ignore
    }
  }, [])
  return [mode, update]
}
