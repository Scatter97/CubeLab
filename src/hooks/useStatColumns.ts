import { useEffect, useState, type PointerEvent } from 'react'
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
}

function destination(drag: Drag, x: number) {
  if (Math.abs(x - drag.startX) < 4) return drag.from
  const index = drag.edges.findIndex(right => x < right)
  return index < 0 ? drag.edges.length - 1 : index
}

function move(columns: StatColumn[], from: number, to: number) {
  const next = [...columns]
  next.splice(from, 1)
  next.splice(to, 0, columns[from]!)
  return next
}

export function useStatColumns(visibility: StatMetricVisibility, enabled: boolean) {
  const [order, setOrder] = useState(loadOrder)
  const visible = order.filter(key => visibility[key])
  const [editing, setEditing] = useState(false)
  const [gesture, setDrag] = useState<Drag | null>(null)
  const available = enabled && visible.length > 1
  const keys = visible.join(',')
  const drag = available && gesture?.keys === keys ? gesture : null
  const dragging = drag !== null

  // A timer lock or a change in visible columns invalidates the measured slots.
  if (!available && editing) setEditing(false)
  if (gesture && !drag) setDrag(null)

  useEffect(() => {
    if (!dragging) return
    const cancel = () => setDrag(null)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', cancel)
    }
  }, [dragging])

  function start(event: PointerEvent<HTMLTableCellElement>, from: number) {
    if (!event.isPrimary || event.button !== 0 || drag) return
    const row = event.currentTarget.closest('tr')!
    // Capture on the stationary row and keep the original hit areas as cells move.
    row.setPointerCapture(event.pointerId)
    const edges = Array.from(row.cells).slice(1).map(cell => cell.getBoundingClientRect().right)
    setDrag({ keys, pointerId: event.pointerId, from, to: from, startX: event.clientX, edges })
  }

  function preview(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return
    const to = destination(drag, event.clientX)
    if (drag.to !== to) setDrag({ ...drag, to })
  }

  function drop(event: PointerEvent) {
    if (drag?.pointerId !== event.pointerId) return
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
    columns: drag ? move(visible, drag.from, drag.to) : visible,
    dragging: drag && visible[drag.from],
    editing: available && editing,
    toggle() {
      setDrag(null)
      setEditing(!editing)
    },
    start,
    rowHandlers: {
      onPointerMove: preview, onPointerUp: drop,
      onPointerCancel: cancel, onLostPointerCapture: cancel,
    },
  }
}
