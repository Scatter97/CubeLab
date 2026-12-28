import { Checkbox, Toggle } from '@/components/ui/controls'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ANALYTICS_SECTION_LABELS } from '../lib/analyticsSettings'
import type { AnalyticsSectionId, AnalyticsSectionSetting } from '../types'

interface Drag {
  pointer: number
  from: number
  to: number
  origin: number
  offset: number
  line?: number
  height: number
}

interface Props {
  sections: AnalyticsSectionSetting[]
  selected?: AnalyticsSectionId
  onSelect: (id: AnalyticsSectionId) => void
  onToggle: (id: AnalyticsSectionId) => void
  onOrder: (sections: AnalyticsSectionSetting[]) => void
}

export function AnalyticsSectionEditor({ sections, selected, onSelect, onToggle, onOrder }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const restoreFocus = useRef<HTMLButtonElement | null>(null)

  useLayoutEffect(() => {
    restoreFocus.current?.focus()
    restoreFocus.current = null
  }, [sections])

  function move(from: number, to: number) {
    const item = sections[from]
    if (!item || from === to || !sections[to]) return
    const next = [...sections]
    next.splice(from, 1)
    next.splice(to, 0, item)
    onOrder(next)
    setAnnouncement(`${ANALYTICS_SECTION_LABELS[item.id]}, position ${to + 1} of ${next.length}`)
  }

  // Measure untransformed row positions, including wrapped labels and UI zoom.
  function position(event: PointerEvent<HTMLButtonElement>) {
    const node = list.current!
    const bounds = node.getBoundingClientRect()
    return (event.clientY - bounds.top) * node.offsetHeight / bounds.height
  }

  function updateDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!drag || event.pointerId !== drag.pointer) return
    const node = list.current!
    const row = node.children[drag.from] as HTMLElement
    const offset = Math.max(-row.offsetTop, Math.min(
      position(event) - drag.origin, node.offsetHeight - row.offsetTop - drag.height,
    ))
    const center = row.offsetTop + offset + drag.height / 2
    // A drop anywhere inside the original target row takes that row's slot.
    let to = 0
    while (to + 1 < sections.length &&
      center >= (node.children[to + 1] as HTMLElement).offsetTop) {
      to++
    }
    const target = node.children[to] as HTMLElement
    const line = target.offsetTop + (to > drag.from ? target.offsetHeight : 0)
    setDrag({ ...drag, offset, to, line })
  }

  return (
    <>
      <span className="sr-only" id="analytics-reorder-help">
        Drag or use the up and down arrow keys to reorder.
      </span>
      <span className="sr-only" role="status">{announcement}</span>
      <div className="analytics-editor" ref={list}>
        {sections.map(({ id, visible }, index) => {
          const label = ANALYTICS_SECTION_LABELS[id]
          const lifted = drag?.from === index
          let shift = 0
          if (drag) {
            if (lifted) shift = drag.offset
            else if (index > drag.from && index <= drag.to) shift = -drag.height
            else if (index < drag.from && index >= drag.to) shift = drag.height
          }
          return (
            <div
              key={id}
              className={`analytics-editor-row${lifted ? ' is-lifted' : ''}`}
              style={{ transform: `translateY(${shift}px)` }}
            >
              <button
                type="button"
                className="analytics-grip"
                aria-label={`Reorder ${label}`}
                aria-describedby="analytics-reorder-help"
                title="Drag or use ↑ and ↓ to reorder"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setDrag(null)
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                  event.preventDefault()
                  const target = index + (event.key === 'ArrowUp' ? -1 : 1)
                  if (drag || !sections[target]) return
                  restoreFocus.current = event.currentTarget
                  move(index, target)
                }}
                onPointerDown={(event) => {
                  if (!event.isPrimary || event.button !== 0 || drag) return
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setDrag({
                    pointer: event.pointerId, from: index, to: index,
                    origin: position(event), offset: 0,
                    height: event.currentTarget.parentElement!.offsetHeight,
                  })
                }}
                onPointerMove={updateDrag}
                onPointerUp={(event) => {
                  if (drag?.pointer !== event.pointerId) return
                  setDrag(null)
                  move(drag.from, drag.to)
                }}
                onPointerCancel={() => setDrag(null)}
                onLostPointerCapture={(event) => {
                  if (drag?.pointer === event.pointerId) setDrag(null)
                }}
              >
                <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
                  {[3, 8, 13].map(y => (
                    <g key={y}><circle cx="2.5" cy={y} r="1.4" /><circle cx="7.5" cy={y} r="1.4" /></g>
                  ))}
                </svg>
              </button>
              <label className="analytics-checkbox">
                <Checkbox aria-label={label} checked={visible} onCheckedChange={() => onToggle(id)} />
              </label>
              <Toggle
                type="button"
                id={`analytics-analysis-tab-${id}`}
                className={`analytics-analysis-tab${selected === id ? ' is-selected' : ''}`}
                aria-pressed={selected === id}
                disabled={!visible}
                onClick={() => onSelect(id)}
              >
                {label}
              </Toggle>
            </div>
          )
        })}
        {drag && drag.to !== drag.from && (
          <span className="analytics-drop-line" style={{ top: drag.line }} />
        )}
      </div>
    </>
  )
}
