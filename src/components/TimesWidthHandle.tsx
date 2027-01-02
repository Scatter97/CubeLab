import { useLayoutEffect, useRef, useState } from 'react'
import { readPanelSize, savePanelSize } from '../lib/panelSizes'

/** The width every csTimer session once shared; now only a scope's starting width there. */
const KEY = 'cubelab:cstimer-times-width:v1'
const DEFAULT = 296
const MIN = 256
const MAX = 560

/** The grid layouts' column is narrower in a small window. Keep in step with `--tray` in index.css. */
function gridDefault() {
  return window.matchMedia?.('(max-width: 1120px)').matches ? 270 : DEFAULT
}

/** `null` follows the grid layouts' default width. */
function readWidth(scope: string, grid: boolean) {
  try {
    const stored = Number(readPanelSize(scope, 'times') ?? (grid ? null : localStorage.getItem(KEY)))
    if (Number.isInteger(stored) && stored >= MIN && stored <= MAX) return stored
  } catch { /* Local preferences may be unavailable. */ }
  return grid ? null : DEFAULT
}

// The handle is the only writer of the width and its current value. A drag
// applies each width inside the pointer event, without a React render, so the
// panel follows the pointer in the same frame. Release saves it once.
// `initial` is the grid layouts' default: a wider column takes room from the timer.
function applyWidth(handle: HTMLElement | null, value: number, initial: number | null) {
  if (!handle) return
  const parent = handle.parentElement!
  parent.style.setProperty('--tray', value + 'px')
  parent.toggleAttribute('data-times-widened', initial !== null && value > initial)
  handle.setAttribute('aria-valuenow', String(value))
  handle.setAttribute('aria-valuetext', value + ' pixels')
}

// The Times column's query containers and their container-scaled text, by the
// pin each size is held in. Keep in step with the
// `.side-column[data-text-pinned]` rules in styles/cstimer-layout.css.
const PINNED_TEXT = [
  ['.stats-table-scroll', [['--pin-stats-font', '.stats-table']]],
  ['.history-panel[data-compact=true]', [
    ['--pin-solve-font', '.solve-table-head, .solve-table-search, .solve-table-row'],
    ['--pin-solve-summary-font', '.solve-table-summary'],
  ]],
] as const

interface Pin {
  column: HTMLElement
  containers: HTMLElement[]
  /** The column's width when the drag started, and the statistics tables' widths in it. */
  width: number
  tables: { box: HTMLElement; width: number }[]
}

// A drag holds the text at its drag-start size, so the resized panels need no
// container queries until release (see styles/cstimer-layout.css). Each container keeps its
// own sizes: StatisticsPanel's hidden measuring copy is narrower than the
// visible table. Read before pinning: these are the browser's values at rest.
function pinText(handle: HTMLElement, width: number): Pin | null {
  const column = handle.parentElement?.querySelector<HTMLElement>(':scope > .side-column')
  if (!column) return null
  const containers: HTMLElement[] = []
  const tables = Array.from(column.querySelectorAll<HTMLElement>('.stats-table-scroll'),
    box => ({ box, width: box.clientWidth }))
  for (const [selector, texts] of PINNED_TEXT) {
    for (const container of column.querySelectorAll<HTMLElement>(selector)) {
      for (const [name, sampleSelector] of texts) {
        const sample = container.querySelector(sampleSelector)
        if (sample) container.style.setProperty(name, getComputedStyle(sample).fontSize)
      }
      containers.push(container)
    }
  }
  const pin = { column, containers, width, tables }
  fitTables(pin, width)
  column.setAttribute('data-text-pinned', '')
  return pin
}

// Statistics keep every value on one line, so a column narrower than at the
// start of the drag tells the tables how much room is left (see styles/stats.css).
// A wider one keeps the starting room, and nothing restyles.
function fitTables(pin: Pin | null, width: number) {
  for (const table of pin?.tables ?? []) {
    table.box.style.setProperty('--stats-room', `${table.width + Math.min(0, width - pin!.width)}px`)
  }
}

function releaseText(pin: Pin | null) {
  if (!pin) return
  pin.column.removeAttribute('data-text-pinned')
  for (const container of pin.containers) {
    for (const [, texts] of PINNED_TEXT) for (const [name] of texts) container.style.removeProperty(name)
    container.style.removeProperty('--stats-room')
  }
}

/**
 * `scope` is the session and layout that own the width. Read on mount: key the
 * handle by it. `grid` is for the layouts that place the column beside the
 * timer; csTimer's floats over it.
 */
export function TimesWidthHandle({ locked, scope, grid = false }: {locked: boolean; scope: string; grid?: boolean}) {
  const grip = useRef<HTMLDivElement>(null)
  const drag = useRef<{id: number; x: number; width: number; scale: number; current: number} | null>(null)
  const pinned = useRef<Pin | null>(null)
  const [saved, setSaved] = useState(() => readWidth(scope, grid))
  const [dragging, setDragging] = useState(false)
  const [max, setMax] = useState(MAX)
  const [initial, setInitial] = useState(DEFAULT)
  const clamp = (value: number) => Math.round(Math.max(MIN, Math.min(max, value)))
  const width = clamp(saved ?? initial)

  const apply = (value: number) => {
    applyWidth(grip.current, value, grid ? initial : null)
    fitTables(pinned.current, value)
  }
  const release = () => {
    releaseText(pinned.current)
    pinned.current = null
  }

  useLayoutEffect(() => {
    const parent = grip.current!.parentElement!
    const update = () => {
      setMax(Math.max(DEFAULT, Math.min(MAX, Math.floor(parent.clientWidth * .42))))
      if (grid) setInitial(gridDefault())
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [grid])

  // A changed maximum also re-clamps a drag in progress.
  useLayoutEffect(() => {
    const active = drag.current
    const value = active ? Math.round(Math.max(MIN, Math.min(max, active.current))) : width
    applyWidth(grip.current, value, grid ? initial : null)
    fitTables(pinned.current, value)
  }, [width, max, grid, initial])

  useLayoutEffect(() => {
    const parent = grip.current!.parentElement!
    return () => {
      parent.style.removeProperty('--tray')
      parent.removeAttribute('data-times-widened')
      releaseText(pinned.current)
      pinned.current = null
    }
  }, [])

  function cancel() {
    drag.current = null
    setDragging(false)
    release()
    apply(width)
  }
  useLayoutEffect(() => {
    const id = drag.current?.id
    if (locked && id != null && grip.current?.hasPointerCapture(id)) grip.current.releasePointerCapture(id)
  }, [locked])

  function save(value: number | null) {
    const next = value === null ? null : clamp(value)
    setSaved(next)
    apply(next ?? clamp(initial))
    savePanelSize(scope, 'times', next)
  }
  const reset = () => save(grid ? null : DEFAULT)

  return <div ref={grip} role="separator" aria-orientation="vertical"
    aria-label="Resize Sessions, Statistics and Solves" aria-valuemin={MIN}
    aria-valuemax={max}
    title="Drag to resize · Double-click to reset" tabIndex={locked ? -1 : 0}
    aria-disabled={locked} data-sidebar-divider data-timer-space-ignore
    className={'times-width-handle' + (dragging ? ' resizing' : '')}
    onPointerDown={event => {
      if (locked || event.button !== 0 || drag.current) return
      event.preventDefault()
      const pane = event.currentTarget.parentElement!
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { id: event.pointerId, x: event.clientX, width, current: width, scale: pane.getBoundingClientRect().width / pane.offsetWidth || 1 }
      pinned.current = pinText(event.currentTarget, width)
      setDragging(true)
    }}
    onPointerMove={event => {
      const start = drag.current
      if (start?.id !== event.pointerId) return
      const next = clamp(start.width + (event.clientX - start.x) / start.scale)
      if (next === start.current) return
      start.current = next
      apply(next)
    }}
    onPointerUp={event => {
      const start = drag.current
      if (start?.id !== event.pointerId) return
      drag.current = null
      setDragging(false)
      release()
      if (start.x !== event.clientX) save(start.width + (event.clientX - start.x) / start.scale)
      else apply(width)
    }}
    onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) cancel() }}
    onPointerCancel={event => { if (drag.current?.id === event.pointerId) cancel() }}
    onDoubleClick={() => { if (!locked) reset() }}
    onKeyDown={event => {
      if (locked || drag.current) return
      const step = event.shiftKey ? 40 : 8
      switch (event.key) {
        case 'ArrowLeft': save(width - step); break
        case 'ArrowRight': save(width + step); break
        case 'Home': save(MIN); break
        case 'End': save(max); break
        case 'Enter': reset(); break
        default: return
      }
      event.preventDefault()
    }}
  />
}
