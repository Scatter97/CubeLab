import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { isSiteResetInProgress } from '../lib/siteReset'
import type { StatMetricVisibility } from '../types'

export type StatColumn = keyof StatMetricVisibility
const defaultOrder: StatColumn[] = ['current', 'best', 'target', 'bpa', 'wpa']
const storageKey = 'cubelab:statsColumnOrder:v1'

function loadOrder(): StatColumn[] {
  try {
    const order: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (Array.isArray(order) && order.length === defaultOrder.length &&
        defaultOrder.every(key => order.includes(key))) return order
  } catch {
    // Storage may be blocked or contain a damaged layout.
  }
  return defaultOrder
}

interface Drag {
  pointerId: number
  keys: string
  from: number
  to: number
  startX: number
  edges: number[]
  left: number
  width: number
}

function destination(drag: Drag, x: number) {
  if (Math.abs(x - drag.startX) < 4) return drag.from
  const index = drag.edges.findIndex(right => x < right)
  return index < 0 ? drag.edges.length - 1 : index
}

// The editor uses equal-width metric slots. Percentages also account for UI zoom.
function positionColumn(table: HTMLTableElement, drag: Drag, x: number) {
  const left = Math.max(drag.edges[0]! - drag.width, Math.min(
    drag.left + x - drag.startX, drag.edges.at(-1)! - drag.width,
  ))
  const slot = drag.edges[drag.to]! - drag.width
  table.style.setProperty('--column-offset', `${100 * (left - slot) / drag.width}%`)
}

function move(columns: StatColumn[], from: number, to: number) {
  const next = [...columns]
  next.splice(from, 1)
  next.splice(to, 0, columns[from]!)
  return next
}

export function useStatColumns(visibility: StatMetricVisibility, finish?: () => void) {
  const enabled = Boolean(finish)
  const doneRef = useRef<HTMLButtonElement>(null)
  const [order, setOrder] = useState(loadOrder)
  const visible = order.filter(key => visibility[key])
  const tableRef = useRef<HTMLTableElement>(null)
  const previous = useRef(new Map<Element, number>())
  const pointerX = useRef(0)
  const [gesture, setDrag] = useState<Drag | null>(null)
  const available = enabled && visible.length > 1
  const keys = visible.join(',')
  const drag = available && gesture?.keys === keys ? gesture : null
  const dragging = drag !== null

  // A timer lock or a change in visible columns invalidates the measured slots.
  if (gesture && !drag) setDrag(null)

  // Measure only at slot changes. Between them the lifted column follows the pointer
  // through a CSS variable without re-rendering the table.
  function rememberPositions() {
    const table = tableRef.current
    if (!table || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const cell of table.querySelectorAll('thead th')) {
      previous.current.set(cell, cell.getBoundingClientRect().left)
    }
  }

  useLayoutEffect(() => {
    const table = tableRef.current
    const before = previous.current
    if (!table) {
      before.clear()
      return
    }
    for (const animation of table.getAnimations({ subtree: true })) animation.cancel()
    const headers = Array.from(table.rows[0]!.cells)
    const positions = headers.map(cell => cell.getBoundingClientRect())
    headers.forEach((header, index) => {
      if (index === 0 || (drag && index === drag.to + 1)) return
      const left = before.get(header)
      if (left === undefined) return
      const bounds = positions[index]!
      const delta = left - bounds.left
      if (Math.abs(delta) < 0.5) return
      const offset = 100 * delta / bounds.width
      for (const row of table.rows) {
        row.cells[index]?.animate(
          [{ transform: `translateX(${offset}%)` }, { transform: 'translateX(0)' }],
          { duration: 175, easing: 'cubic-bezier(.2,.75,.25,1)' },
        )
      }
    })
    before.clear()
    if (drag) positionColumn(table, drag, pointerX.current)
  }, [drag])

  useLayoutEffect(() => {
    const done = doneRef.current
    const panel = done?.closest<HTMLElement>('.stats-panel')
    if (!enabled || !done || !panel) return
    const returnFocus = document.activeElement
    // Only the existing Statistics panel stays active. Preserve any prior inert state.
    const blocked: HTMLElement[] = []
    for (let node = panel; node.parentElement && !node.classList.contains('app-shell'); node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert && !(sibling instanceof HTMLDialogElement)) {
          sibling.inert = true
          blocked.push(sibling)
        }
      }
    }
    done.focus({ preventScroll: true })
    const revealPanel = () => {
      panel.scrollIntoView({ block: 'nearest' })
      // The panel can be taller than a short viewport. Keep both controls reachable.
      tableRef.current?.tHead?.scrollIntoView({ block: 'nearest' })
      done.scrollIntoView({ block: 'nearest' })
    }
    revealPanel()
    window.addEventListener('resize', revealPanel)
    return () => {
      window.removeEventListener('resize', revealPanel)
      for (const element of blocked) element.inert = false
      if (returnFocus instanceof HTMLElement) returnFocus.focus({ preventScroll: true })
    }
  }, [enabled])

  useEffect(() => {
    if (!finish) return
    const cancel = () => setDrag(null)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (dragging) cancel()
        else finish()
      } else if (event.key === 'Tab' || event.code === 'Space') {
        event.preventDefault()
        doneRef.current?.focus({ preventScroll: true })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', cancel)
    window.addEventListener('resize', cancel)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('resize', cancel)
    }
  }, [dragging, finish])

  function start(event: PointerEvent<HTMLTableCellElement>, from: number) {
    if (!event.isPrimary || event.button !== 0 || drag) return
    const row = event.currentTarget.closest('tr')!
    // Capture on the stationary row and keep the original hit areas as cells move.
    row.setPointerCapture(event.pointerId)
    for (const animation of tableRef.current?.getAnimations({ subtree: true }) ?? []) animation.cancel()
    const bounds = Array.from(row.cells).slice(1).map(cell => cell.getBoundingClientRect())
    const { left, width } = bounds[from]!
    pointerX.current = event.clientX
    setDrag({ keys, pointerId: event.pointerId, from, to: from, startX: event.clientX,
      edges: bounds.map(cell => cell.right), left, width })
  }

  function preview(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return
    const to = destination(drag, event.clientX)
    pointerX.current = event.clientX
    if (drag.to !== to) {
      rememberPositions()
      setDrag({ ...drag, to })
    } else if (tableRef.current) {
      positionColumn(tableRef.current, drag, event.clientX)
    }
  }

  function drop(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return
    rememberPositions()
    setDrag(null)
    const to = destination(drag, event.clientX)
    if (drag.from === to) return
    const moved = move(visible, drag.from, to)
    // Leave hidden metrics in their saved slots.
    let index = 0
    const next = order.map(key => visibility[key] ? moved[index++]! : key)
    setOrder(next)
    try {
      if (!isSiteResetInProgress()) localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Keep the new order in memory when the browser cannot save it.
    }
  }

  function cancel(event: PointerEvent) {
    if (drag?.pointerId === event.pointerId) setDrag(null)
  }

  return {
    tableRef,
    doneRef,
    columns: drag ? move(visible, drag.from, drag.to) : visible,
    dragging: drag && visible[drag.from],
    start,
    rowHandlers: {
      onPointerMove: preview, onPointerUp: drop,
      onPointerCancel: cancel, onLostPointerCapture: cancel,
    },
  }
}
