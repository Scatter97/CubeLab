import {
  useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent,
} from 'react'
import { isTextEntryTarget } from '../lib/keyboardTargets'

const HOLD_MS = 500
const HOLD_MOVE_PX = 10
const NONE: ReadonlySet<string> = new Set()

interface Options {
  solves: readonly { id: string }[]
  /** Solve ids in the order they are on screen. A range never takes hidden solves. */
  shownIds: () => readonly string[]
  enabled: boolean
  /** Escape and Delete are left alone while another window has them. */
  keysEnabled: boolean
  onSelect: () => void
  onDelete: () => void
}

/**
 * Picks solves in the history without a separate mode. Shift-click, Shift+Enter
 * or a touch hold takes a range; Ctrl/Cmd-click, or a tap once something is
 * selected, takes one solve. The handlers sit on the panel, so every view and
 * every cell of a row behaves the same. Other clicks pass through untouched.
 */
export function useSolveSelection({ solves, shownIds, enabled, keysEnabled, onSelect, onDelete }: Options) {
  const [picked, setPicked] = useState(NONE)
  // Solves can also leave through their own menu, Undo or another tab.
  const ids = useMemo(
    () => (picked.size ? solves.filter(solve => picked.has(solve.id)).map(solve => solve.id) : []),
    [picked, solves],
  )
  const selected = useMemo<ReadonlySet<string>>(() => (ids.length ? new Set(ids) : NONE), [ids])
  // Where a range starts, and what was selected besides it.
  const anchor = useRef<{ id: string; base: ReadonlySet<string> } | null>(null)
  const press = useRef<{ id: string; x: number; y: number; timeout: number } | null>(null)
  const touched = useRef(false)
  const held = useRef(false)

  if (!enabled && picked.size) setPicked(NONE)

  const clear = useCallback(() => {
    anchor.current = null
    setPicked(NONE)
  }, [])

  const selectAll = (all: readonly string[]) => {
    anchor.current = null
    setPicked(new Set(all))
  }

  const toggle = (id: string) => {
    onSelect()
    const next = new Set(selected)
    if (next.delete(id)) {
      anchor.current = null
    } else {
      anchor.current = { id, base: selected }
      next.add(id)
    }
    setPicked(next)
  }

  const extend = (id: string) => {
    const start = selected.size ? anchor.current : null
    const shown = shownIds()
    const from = start ? shown.indexOf(start.id) : -1
    const to = shown.indexOf(id)
    if (!start || from < 0 || to < 0 || (from === to && selected.size === start.base.size + 1)) {
      toggle(id)
      return
    }
    onSelect()
    setPicked(new Set([...start.base, ...shown.slice(Math.min(from, to), Math.max(from, to) + 1)]))
  }

  const rowId = (target: EventTarget): string | null => {
    const id = enabled && target instanceof Element
      ? target.closest<HTMLElement>('[data-history-id]')?.dataset.historyId : undefined
    return id !== undefined && solves.some(solve => solve.id === id) ? id : null
  }

  const endPress = () => {
    if (press.current) window.clearTimeout(press.current.timeout)
    press.current = null
  }
  const latestExtend = useRef(extend)
  useLayoutEffect(() => {
    latestExtend.current = extend
  })
  const hold = () => {
    const id = press.current?.id
    endPress()
    if (id === undefined) return
    held.current = true
    latestExtend.current(id)
  }
  useEffect(() => () => window.clearTimeout(press.current?.timeout), [])

  const swallow = (event: ReactMouseEvent | ReactKeyboardEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }

  const rowEvents = {
    onPointerDownCapture: (event: ReactPointerEvent) => {
      endPress()
      held.current = false
      touched.current = event.pointerType === 'touch' || event.pointerType === 'pen'
      if (!touched.current || !event.isPrimary) return
      const id = rowId(event.target)
      if (id === null) return
      press.current = {
        id, x: event.clientX, y: event.clientY,
        timeout: window.setTimeout(hold, HOLD_MS),
      }
    },
    onPointerMoveCapture: (event: ReactPointerEvent) => {
      const start = press.current
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > HOLD_MOVE_PX) endPress()
    },
    onPointerUpCapture: endPress,
    onPointerCancelCapture: endPress,
    onContextMenuCapture: (event: ReactMouseEvent) => {
      // Android sends this for its own long press, sometimes before ours ends.
      if (!press.current && !held.current) return
      event.preventDefault()
      hold()
    },
    onMouseDownCapture: (event: ReactMouseEvent) => {
      // Keeps Shift-click from marking text or moving the focus.
      if ((event.shiftKey || event.ctrlKey || event.metaKey) && rowId(event.target) !== null) event.preventDefault()
    },
    onClickCapture: (event: ReactMouseEvent) => {
      if (held.current) {
        held.current = false
        swallow(event)
        return
      }
      const tap = touched.current && selected.size > 0 && event.detail > 0
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey && !tap) return
      const id = rowId(event.target)
      if (id === null) return
      swallow(event)
      if (event.shiftKey) extend(id)
      else toggle(id)
    },
    onKeyDownCapture: (event: ReactKeyboardEvent) => {
      if (event.key !== 'Enter' || !(event.shiftKey || event.ctrlKey || event.metaKey)) return
      const id = rowId(event.target)
      if (id === null) return
      swallow(event)
      if (event.repeat) return
      if (event.shiftKey) extend(id)
      else toggle(id)
    },
  }

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
    if (document.querySelector('[role="menu"], [role="listbox"], [role="dialog"], dialog[open]')) return
    if (event.key === 'Escape') {
      event.preventDefault()
      clear()
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && !isTextEntryTarget(event.target)) {
      event.preventDefault()
      if (!event.repeat) onDelete()
    }
  })
  const listening = keysEnabled && ids.length > 0
  useEffect(() => {
    if (!listening) return
    const listener = (event: KeyboardEvent) => handleKey(event)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [listening])

  return { ids, selected, clear, selectAll, rowEvents }
}
