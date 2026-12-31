import { useEffect, useState } from 'react'
import {
  CURRENT_TOOL_STORAGE_KEY,
  PRESENTATION_RESTORED_EVENT,
  TOOL_PANEL_LAYOUT_STORAGE_KEY,
  TOOL_PANEL_OPEN_STORAGE_KEY,
} from '../lib/presentationBackup'
import { isPhoneDevice } from '../lib/phoneDevice'
import { isSiteResetInProgress } from '../lib/siteReset'
import {
  isCurrentTool, NEW_PANEL_TOOLS, toolOptionsFor, toolPanelKey, TOOL_OPTIONS, type CurrentTool,
} from '../lib/tools'

interface Panel {
  slot: number
  tool: CurrentTool
}

function read(key: string, slot: number) {
  try {
    return localStorage.getItem(toolPanelKey(key, slot))
  } catch {
    return null
  }
}

function write(key: string, slot: number, value: string) {
  try {
    if (!isSiteResetInProgress()) localStorage.setItem(toolPanelKey(key, slot), value)
  } catch {
    // Keep the current workspace usable if preferences cannot be saved.
  }
}

// Each function has one live instance, including the shared PG3D player and
// click track. A restored primary panel gets first choice over local extras.
function availableTool(panels: Panel[], slot: number, options: readonly { id: CurrentTool }[] = TOOL_OPTIONS) {
  const saved = read(CURRENT_TOOL_STORAGE_KEY, slot)
  const free = (tool: CurrentTool) =>
    options.some(option => option.id === tool) && !panels.some(panel => panel.tool === tool)
  return isCurrentTool(saved) && free(saved)
    ? saved
    : NEW_PANEL_TOOLS.find(free)
}

function loadPanels() {
  const panels: Panel[] = []
  for (const slot of TOOL_OPTIONS.keys()) {
    if (read(TOOL_PANEL_OPEN_STORAGE_KEY, slot) !== 'true') continue
    const tool = availableTool(panels, slot)
    if (tool) panels.push({ slot, tool })
  }
  return panels
}

/**
 * A blindfolded tool keeps its place while another kind of session is open. It
 * is not drawn there, and comes back with the next blindfolded session.
 */
export function useToolPanels(blindSession: boolean) {
  const options = toolOptionsFor(blindSession)
  const [panels, setPanels] = useState(loadPanels)
  const [front, setFront] = useState<number | null>(null)

  useEffect(() => {
    const refresh = () => {
      // A restore on a phone leaves its panels alone, and so their order too.
      if (isPhoneDevice()) return
      setPanels(loadPanels())
      setFront(null)
    }
    window.addEventListener(PRESENTATION_RESTORED_EVENT, refresh)
    return () => window.removeEventListener(PRESENTATION_RESTORED_EVENT, refresh)
  }, [])

  function add() {
    const slot = TOOL_OPTIONS.findIndex((_, i) => !panels.some(panel => panel.slot === i))
    if (slot < 0) return
    const tool = availableTool(panels, slot, options)
    if (!tool) return
    setPanels([...panels, { slot, tool }])
    // A saved position may be behind another panel. For fresh anchors let
    // the default stacking order expose every header, even in a short stage.
    setFront(read(TOOL_PANEL_LAYOUT_STORAGE_KEY, slot) ? slot : null)
    write(CURRENT_TOOL_STORAGE_KEY, slot, tool)
    write(TOOL_PANEL_OPEN_STORAGE_KEY, slot, 'true')
  }

  /** Opens one tool, in the panel that last held it if that one is free. */
  function open(tool: CurrentTool) {
    const current = panels.find(panel => panel.tool === tool)
    if (current) {
      setFront(current.slot)
      return
    }
    const free = [...TOOL_OPTIONS.keys()].filter(i => !panels.some(panel => panel.slot === i))
    const slot = free.find(i => read(CURRENT_TOOL_STORAGE_KEY, i) === tool) ?? free[0]
    if (slot === undefined) return
    setPanels([...panels, { slot, tool }])
    setFront(slot)
    write(CURRENT_TOOL_STORAGE_KEY, slot, tool)
    write(TOOL_PANEL_OPEN_STORAGE_KEY, slot, 'true')
  }

  function close(slot: number) {
    setPanels(panels.filter(panel => panel.slot !== slot))
    if (slot === front) setFront(null)
    write(TOOL_PANEL_OPEN_STORAGE_KEY, slot, 'false')
  }

  function select(slot: number, tool: CurrentTool) {
    if (panels.some(panel => panel.tool === tool)) return
    setPanels(panels.map(panel => panel.slot === slot ? { slot, tool } : panel))
    write(CURRENT_TOOL_STORAGE_KEY, slot, tool)
  }

  const shown = panels.filter(panel => options.some(option => option.id === panel.tool))
  return {
    panels: shown, add, open, close, select,
    openTools: shown.map(panel => panel.tool),
    rows: 1 + Math.floor(Math.max(0, ...shown.map(panel => panel.slot)) / 2),
    allOpen: shown.length === options.length,
    front,
    bringToFront: setFront,
  }
}
