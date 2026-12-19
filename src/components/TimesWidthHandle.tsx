import { useLayoutEffect, useRef, useState } from 'react'

const KEY = 'cubelab:cstimer-times-width:v1'
const DEFAULT = 296
const MIN = 256
const MAX = 560

function readWidth() {
  try {
    const stored = Number(localStorage.getItem(KEY))
    if (Number.isInteger(stored) && stored >= MIN && stored <= MAX) return stored
  } catch { /* Local preferences may be unavailable. */ }
  return DEFAULT
}

export function TimesWidthHandle({ locked }: {locked: boolean}) {
  const grip = useRef<HTMLDivElement>(null)
  const drag = useRef<{id: number; x: number; width: number; scale: number} | null>(null)
  const [saved, setSaved] = useState(readWidth)
  const [draft, setDraft] = useState<number | null>(null)
  const [max, setMax] = useState(MAX)
  const clamp = (value: number) => Math.round(Math.max(MIN, Math.min(max, value)))
  const width = clamp(draft ?? saved)

  useLayoutEffect(() => {
    const parent = grip.current!.parentElement!
    const update = () => setMax(Math.max(DEFAULT, Math.min(MAX, Math.floor(parent.clientWidth * .42))))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const parent = grip.current!.parentElement!
    parent.style.setProperty('--tray', width + 'px')
    return () => { parent.style.removeProperty('--tray') }
  }, [width])

  function cancel() {
    drag.current = null
    setDraft(null)
  }
  useLayoutEffect(() => {
    const id = drag.current?.id
    if (locked && id != null && grip.current?.hasPointerCapture(id)) grip.current.releasePointerCapture(id)
  }, [locked])

  function save(value: number) {
    const next = clamp(value)
    setSaved(next)
    try { localStorage.setItem(KEY, String(next)) } catch { /* Retain the in-memory width. */ }
  }

  return <div ref={grip} role="separator" aria-orientation="vertical"
    aria-label="Resize Sessions, Statistics and Solves" aria-valuemin={MIN}
    aria-valuemax={max} aria-valuenow={width} aria-valuetext={width + ' pixels'}
    title="Drag to resize · Double-click to reset" tabIndex={locked ? -1 : 0}
    aria-disabled={locked} data-sidebar-divider data-timer-space-ignore
    className={'times-width-handle' + (draft === null ? '' : ' resizing')}
    onPointerDown={event => {
      if (locked || event.button !== 0 || drag.current) return
      event.preventDefault()
      const pane = event.currentTarget.parentElement!
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { id: event.pointerId, x: event.clientX, width, scale: pane.getBoundingClientRect().width / pane.offsetWidth || 1 }
      setDraft(width)
    }}
    onPointerMove={event => {
      const start = drag.current
      if (start?.id === event.pointerId) setDraft(clamp(start.width + (event.clientX - start.x) / start.scale))
    }}
    onPointerUp={event => {
      const start = drag.current
      if (start?.id !== event.pointerId) return
      if (start.x !== event.clientX) save(start.width + (event.clientX - start.x) / start.scale)
      cancel()
    }}
    onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) cancel() }}
    onPointerCancel={event => { if (drag.current?.id === event.pointerId) cancel() }}
    onDoubleClick={() => { if (!locked) save(DEFAULT) }}
    onKeyDown={event => {
      if (locked || drag.current) return
      const step = event.shiftKey ? 40 : 8
      switch (event.key) {
        case 'ArrowLeft': save(width - step); break
        case 'ArrowRight': save(width + step); break
        case 'Home': save(MIN); break
        case 'End': save(max); break
        case 'Enter': save(DEFAULT); break
        default: return
      }
      event.preventDefault()
    }}
  />
}
