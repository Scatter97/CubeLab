import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CURRENT_TOOL_STORAGE_KEY,
  PRESENTATION_RESTORED_EVENT,
  TOOL_PANEL_LAYOUT_STORAGE_KEY,
  TOOL_PANEL_OPEN_STORAGE_KEY,
} from '../lib/presentationBackup'
import { isPhoneDevice } from '../lib/phoneDevice'
import { isSiteResetInProgress } from '../lib/siteReset'
import {
  isCurrentTool, NEW_PANEL_TOOLS, toolLabel, toolOptionsFor, toolPanelKey, TOOL_OPTIONS, type CurrentTool,
} from '../lib/tools'
import {
  arrangeToolPanels, sameLayout,
  type OpenToolPanel as Panel, type ToolPanelArea, type ToolPanelArrangement, type ToolPanelLayouts,
} from '../lib/toolPanelArrangement'
import type { ToolPanelLayout } from '../lib/toolPanelLayout'
import { loadToolPanelLayout } from './useToolPanelLayout'

/** Alg Helper keeps a place of its own, so it opens above the time in any panel. */
const ALG_HELPER_LAYOUT_KEY = `${TOOL_PANEL_LAYOUT_STORAGE_KEY}:algHelper`

const algHelperSlot = (panels: readonly Panel[]) => panels.find(panel => panel.tool === 'algHelper')?.slot

function withAlgHelper(layouts: ToolPanelLayouts, slot: number | undefined, place: ToolPanelLayout | null): ToolPanelLayouts {
  return slot === undefined ? layouts : { ...layouts, [slot]: place }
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

function loadLayouts(): ToolPanelLayouts {
  return Object.fromEntries([...TOOL_OPTIONS.keys()].map(slot =>
    [slot, loadToolPanelLayout(toolPanelKey(TOOL_PANEL_LAYOUT_STORAGE_KEY, slot))]))
}

/**
 * A blindfolded tool keeps its place while another kind of session is open. It
 * is not drawn there, and comes back with the next blindfolded session.
 */
export function useToolPanels(
  blindSession: boolean,
  onNotify: (message: string) => void = () => {},
  /** The Let tool panels overlap setting. */
  overlap = false,
) {
  const options = toolOptionsFor(blindSession)
  const [panels, setPanels] = useState(loadPanels)
  const [slotLayouts, setSlotLayouts] = useState(loadLayouts)
  const [algHelperLayout, setAlgHelperLayout] = useState(() => loadToolPanelLayout(ALG_HELPER_LAYOUT_KEY))
  const algSlot = algHelperSlot(panels)
  const layouts = useMemo(() => withAlgHelper(slotLayouts, algSlot, algHelperLayout), [slotLayouts, algSlot, algHelperLayout])
  // Panels that had no room when the person last moved one. They choose last,
  // so that they never push a visible panel away.
  const [last, setLast] = useState<readonly number[]>([])
  /** The measured stage while the Timer is on screen. */
  const areaRef = useRef<ToolPanelArea | null>(null)
  const [front, setFront] = useState<number | null>(null)

  useEffect(() => {
    const refresh = () => {
      // A restore on a phone leaves its panels alone, and so their order too.
      if (isPhoneDevice()) return
      setPanels(loadPanels())
      setSlotLayouts(loadLayouts())
      setLast([])
      setFront(null)
    }
    window.addEventListener(PRESENTATION_RESTORED_EVENT, refresh)
    return () => window.removeEventListener(PRESENTATION_RESTORED_EVENT, refresh)
  }, [])

  const visible = (list: readonly Panel[]) =>
    list.filter(panel => options.some(option => option.id === panel.tool))

  /** Whether `next` has room for the panel in `slot` without hiding another. */
  function fits(next: readonly Panel[], slot: number) {
    const area = areaRef.current
    if (!area) return true
    const before = arrangeToolPanels(visible(panels), layouts, area, last, overlap)
    const after = arrangeToolPanels(visible(next), withAlgHelper(slotLayouts, algHelperSlot(next), algHelperLayout), area, last.filter(other => other !== slot), overlap)
    return after.has(slot) && [...before.keys()].every(shownSlot => after.has(shownSlot))
  }

  function show(slot: number, tool: CurrentTool) {
    const next = [...panels, { slot, tool }]
    if (!fits(next, slot)) {
      onNotify('No room for another tool panel. Close one or make the window larger.')
      return
    }
    setPanels(next)
    setLast(last.filter(other => other !== slot))
    setFront(slot)
    write(CURRENT_TOOL_STORAGE_KEY, slot, tool)
    write(TOOL_PANEL_OPEN_STORAGE_KEY, slot, 'true')
  }

  function add() {
    const slot = TOOL_OPTIONS.findIndex((_, i) => !panels.some(panel => panel.slot === i))
    if (slot < 0) return
    const tool = availableTool(panels, slot, options)
    if (tool) show(slot, tool)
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
    if (slot !== undefined) show(slot, tool)
  }

  function close(slot: number) {
    setPanels(panels.filter(panel => panel.slot !== slot))
    if (slot === front) setFront(null)
    write(TOOL_PANEL_OPEN_STORAGE_KEY, slot, 'false')
  }

  function select(slot: number, tool: CurrentTool) {
    if (panels.some(panel => panel.tool === tool)) return
    const next = panels.map(panel => panel.slot === slot ? { slot, tool } : panel)
    if (!fits(next, slot)) {
      onNotify(`No room for ${toolLabel(tool)}. Close another tool panel or make the window larger.`)
      return
    }
    setPanels(next)
    setLast(last.filter(other => other !== slot))
    write(CURRENT_TOOL_STORAGE_KEY, slot, tool)
  }

  /**
   * Saves where a panel was dropped or resized to. The others stay where they
   * are on screen: if the change would move one, their places are saved too.
   */
  function place(slot: number, layout: ToolPanelLayout, onScreen: ToolPanelArrangement) {
    const area = areaRef.current
    const changed = new Map([[slot, layout]])
    // Overlapping panels never move each other, so there is nothing else to save.
    if (area && !overlap) {
      const waiting = panels.map(panel => panel.slot).filter(other => !onScreen.has(other))
      const after = arrangeToolPanels(visible(panels), { ...layouts, [slot]: layout }, area, waiting)
      const others = [...onScreen].filter(([other]) => other !== slot)
      if (!sameLayout(after.get(slot), layout) || others.some(([other, rect]) => !sameLayout(after.get(other), rect))) {
        for (const [other, rect] of others) changed.set(other, rect)
      }
      setLast(waiting)
    }
    const algHelper = algSlot === undefined ? undefined : changed.get(algSlot)
    if (algSlot !== undefined && algHelper) {
      changed.delete(algSlot)
      setAlgHelperLayout(algHelper)
      write(ALG_HELPER_LAYOUT_KEY, 0, JSON.stringify(algHelper))
    }
    setSlotLayouts({ ...slotLayouts, ...Object.fromEntries(changed) })
    for (const [other, rect] of changed) write(TOOL_PANEL_LAYOUT_STORAGE_KEY, other, JSON.stringify(rect))
  }

  const shown = visible(panels)
  return {
    panels: shown, add, open, close, select,
    openTools: shown.map(panel => panel.tool),
    last,
    overlap,
    layouts,
    areaRef,
    place,
    allOpen: shown.length === options.length,
    front,
    bringToFront: setFront,
  }
}
