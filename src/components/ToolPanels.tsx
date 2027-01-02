import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { useToolPanels } from '../hooks/useToolPanels'
import { arrangeToolPanels, toolPanelLayer, type OpenToolPanel, type ToolPanelArea } from '../lib/toolPanelArrangement'
import { TOOL_PANEL_GAP } from '../lib/toolPanelLayout'
import { toolLabel } from '../lib/tools'
import type { ToolPanelPlace } from './ToolPanel'

/** Long enough for a window resize to finish. */
const NOTICE_DELAY_MS = 600

function measure(start: HTMLElement): ToolPanelArea | null {
  const stage = start.parentElement
  if (!stage || stage.clientWidth <= 0 || stage.clientHeight <= 0) return null
  const { left, top, bottom } = stage.getBoundingClientRect()
  const time = stage.querySelector('.timer-display')?.getBoundingClientRect()
  // In the csTimer layout the scramble lies over the top of the stage.
  const scramble = stage.closest('.workspace')?.querySelector('.scramble-panel')?.getBoundingClientRect()
  const covered = scramble && scramble.bottom > top && scramble.bottom < bottom ? scramble.bottom - top : 0
  return {
    above: {
      center: Math.round(time?.width ? time.left + time.width / 2 - left : stage.clientWidth / 2),
      top: Math.round(Math.max(start.offsetTop, covered + TOOL_PANEL_GAP)),
      // The line of the digits has some empty room above them.
      bottom: Math.round(time?.height ? time.top + time.height * 0.1 - top : stage.clientHeight),
    },
    stage: { width: stage.clientWidth, height: stage.clientHeight },
    start: { x: start.offsetLeft, y: start.offsetTop, width: start.offsetWidth, height: start.offsetHeight },
    phone: stage.closest('.is-phone') !== null,
  }
}

interface Props {
  tools: ReturnType<typeof useToolPanels>
  onNotify: (message: string) => void
  render: (panel: OpenToolPanel, place: ToolPanelPlace | undefined) => ReactNode
}

/** The open tool panels, kept clear of each other on the timer stage unless they may overlap. */
export function ToolPanels({ tools, onNotify, render }: Props) {
  const { panels, last, overlap, layouts, areaRef, place } = tools
  const startRef = useRef<HTMLSpanElement | null>(null)
  const [area, setArea] = useState<ToolPanelArea | null>(null)

  useLayoutEffect(() => {
    const start = startRef.current
    const stage = start?.parentElement
    if (!start || !stage) return
    const update = () => {
      const next = measure(start)
      areaRef.current = next
      setArea(current => JSON.stringify(current) === JSON.stringify(next) ? current : next)
    }
    update()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(stage)
    observer?.observe(start)
    const scramble = stage.closest('.workspace')?.querySelector('.scramble-panel')
    if (scramble) observer?.observe(scramble)
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
      areaRef.current = null
    }
  }, [areaRef])

  // `panels` is a new array on every render, so its content is the key.
  const key = panels.map(panel => `${panel.slot}:${panel.tool}`).join()
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const arrangement = useMemo(() => area && arrangeToolPanels(panels, layouts, area, last, overlap), [area, key, layouts, last, overlap])

  const waiting = arrangement ? panels.filter(panel => !arrangement.has(panel.slot)) : []
  const notice = waiting.length === 0 ? null
    : waiting.length === 1 ? `${toolLabel(waiting[0]!.tool)} is hidden until there is room for it.`
      : `${waiting.length} tool panels are hidden until there is room for them.`
  const notifyRef = useRef(onNotify)
  useEffect(() => { notifyRef.current = onNotify }, [onNotify])
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => notifyRef.current(notice), NOTICE_DELAY_MS)
    return () => window.clearTimeout(timeout)
  }, [notice])

  return (
    <>
      <span ref={startRef} className="tool-panel-area" aria-hidden="true" />
      {panels.map(panel => render(panel, arrangement ? {
        layout: arrangement.get(panel.slot) ?? null,
        layer: overlap ? toolPanelLayer(panel.slot) : undefined,
        // Nothing stops a panel that may cover the others.
        others: overlap ? [] : [...arrangement].filter(([slot]) => slot !== panel.slot).map(([, rect]) => rect),
        onMove: layout => place(panel.slot, layout, arrangement),
      } : undefined))}
    </>
  )
}
