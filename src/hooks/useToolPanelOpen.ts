import { useCallback, useEffect, useState } from 'react'

import {
  PRESENTATION_RESTORED_EVENT,
  TOOL_PANEL_OPEN_STORAGE_KEY,
} from '../lib/presentationBackup'
import { isSiteResetInProgress } from '../lib/siteReset'

const STORAGE_KEY = TOOL_PANEL_OPEN_STORAGE_KEY

export function loadToolPanelOpen(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === 'true') return true
    if (raw === 'false') return false
  } catch {
    // ignore
  }
  return false
}

export function useToolPanelOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState<boolean>(() => loadToolPanelOpen())
  useEffect(() => {
    const refresh = () => setOpen(loadToolPanelOpen())
    window.addEventListener(PRESENTATION_RESTORED_EVENT, refresh)
    return () => window.removeEventListener(PRESENTATION_RESTORED_EVENT, refresh)
  }, [])
  const update = useCallback((next: boolean) => {
    setOpen(next)
    try {
      if (!isSiteResetInProgress()) localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false')
    } catch {
      // ignore
    }
  }, [])
  return [open, update]
}