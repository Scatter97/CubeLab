import { useCallback, useEffect, useState } from 'react'

import {
  CURRENT_TOOL_STORAGE_KEY,
  PRESENTATION_RESTORED_EVENT,
} from '../lib/presentationBackup'
import { isSiteResetInProgress } from '../lib/siteReset'
import { DEFAULT_TOOL, isCurrentTool, type CurrentTool } from '../lib/tools'

export { CURRENT_TOOL_STORAGE_KEY }

export function loadCurrentTool(storageKey = CURRENT_TOOL_STORAGE_KEY): CurrentTool {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw !== null && isCurrentTool(raw)) return raw
  } catch {
    // ignore
  }
  return DEFAULT_TOOL
}

/** The selected tool is a device-local presentation preference. */
export function useCurrentTool(): [CurrentTool, (tool: CurrentTool) => void] {
  const [tool, setTool] = useState<CurrentTool>(() => loadCurrentTool())
  useEffect(() => {
    const refresh = () => setTool(loadCurrentTool())
    window.addEventListener(PRESENTATION_RESTORED_EVENT, refresh)
    return () => window.removeEventListener(PRESENTATION_RESTORED_EVENT, refresh)
  }, [])
  const update = useCallback((next: CurrentTool) => {
    setTool(next)
    try {
      if (!isSiteResetInProgress()) localStorage.setItem(CURRENT_TOOL_STORAGE_KEY, next)
    } catch {
      // ignore
    }
  }, [])
  return [tool, update]
}
