import { useLayoutEffect, useRef, useState } from 'react'
import {
  CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY,
  SCRAMBLE_HEIGHT_MAX,
  SCRAMBLE_HEIGHT_MIN,
  clampScrambleHeight,
  largestFittingScale,
  loadScrambleHeight,
  maxScrambleHeightForWorkspace,
  saveScrambleHeight,
  scrambleTextScale,
  type ScrambleHeightPreference,
} from '../lib/cstimerLayout'

interface ScrambleHeightHandleProps {
  locked: boolean
  storageKey?: string
  /** Session and layout that own the height. Read on mount: key the handle by it. */
  scope?: string
  minHeight?: number
  label?: string
}

interface DragState {
  id: number
  y: number
  height: number
  baseHeight: number
  scale: number
}

export function ScrambleHeightHandle({
  locked,
  storageKey = CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY,
  scope,
  minHeight = SCRAMBLE_HEIGHT_MIN,
  label = 'Resize Scramble panel',
}: ScrambleHeightHandleProps) {
  const grip = useRef<HTMLDivElement>(null)
  const drag = useRef<DragState | null>(null)
  const [saved, setSaved] = useState<ScrambleHeightPreference | null>(() =>
    loadScrambleHeight(storageKey, minHeight, scope),
  )
  const [draft, setDraft] = useState<ScrambleHeightPreference | null>(null)
  const [max, setMax] = useState(SCRAMBLE_HEIGHT_MAX)
  const [naturalHeight, setNaturalHeight] = useState(0)

  const activePref = draft ?? saved
  const active = activePref !== null
  const height = activePref
    ? clampScrambleHeight(activePref.height, minHeight, max)
    : clampScrambleHeight(naturalHeight, minHeight, max)
  const scale = activePref ? scrambleTextScale(height, activePref.baseHeight) : 1

  useLayoutEffect(() => {
    const panel = grip.current?.parentElement
    if (!panel) return
    const workspace = panel.closest<HTMLElement>('.workspace') ?? panel.parentElement ?? panel
    const updateMax = () => setMax(maxScrambleHeightForWorkspace(workspace.clientHeight, minHeight))
    const updateNatural = () => {
      if (panel.getAttribute('data-scramble-resized') === 'true') return
      const measured = Math.round(panel.offsetHeight)
      if (measured > 0) setNaturalHeight((prev) => (prev === measured ? prev : measured))
    }
    updateMax()
    updateNatural()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateMax)
      return () => window.removeEventListener('resize', updateMax)
    }
    const observer = new ResizeObserver(() => {
      updateMax()
      updateNatural()
    })
    observer.observe(workspace)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [minHeight])

  useLayoutEffect(() => {
    const panel = grip.current?.parentElement
    if (!panel) return
    if (active) {
      panel.style.setProperty('--scramble-height', `${height}px`)
      panel.style.setProperty('--scramble-scale', String(scale))
      panel.setAttribute('data-scramble-resized', 'true')
    } else {
      panel.style.removeProperty('--scramble-height')
      panel.style.removeProperty('--scramble-scale')
      panel.removeAttribute('data-scramble-resized')
    }
    return () => {
      panel.style.removeProperty('--scramble-height')
      panel.style.removeProperty('--scramble-scale')
      panel.removeAttribute('data-scramble-resized')
    }
  }, [active, height, scale])

  // Shrinks the text until every move fits, instead of scrolling it. Runs after
  // the effect above, which sets the unfitted scale: 1 at automatic height.
  useLayoutEffect(() => {
    const panel = grip.current?.parentElement
    if (!panel) return
    const fit = () => {
      const setScale = (value: number) => {
        if (value === 1) panel.style.removeProperty('--scramble-scale')
        else panel.style.setProperty('--scramble-scale', String(value))
      }
      const body = panel.querySelector('.scramble-body')
      const text = body?.querySelector('.scramble-text')
      if (!body || !text) return setScale(scale)
      setScale(largestFittingScale(scale, (value) => {
        setScale(value)
        // A set height caps the body; automatic height caps the text itself.
        return body.scrollHeight <= body.clientHeight && text.scrollHeight <= text.clientHeight
      }))
    }
    // A new scramble, a different text width or a late font changes the wrapping,
    // and the window height changes the automatic cap.
    const resizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    let watched: Element | null = null
    const refresh = () => {
      // Entering a scramble replaces the body element.
      const body = panel.querySelector('.scramble-body')
      if (body !== watched) {
        if (watched) resizes?.unobserve(watched)
        if (body) resizes?.observe(body)
        watched = body
      }
      fit()
    }
    refresh()
    const mutations = new MutationObserver(refresh)
    mutations.observe(panel, { childList: true, characterData: true, subtree: true })
    window.addEventListener('resize', fit)
    document.fonts?.addEventListener?.('loadingdone', fit)
    return () => {
      mutations.disconnect()
      resizes?.disconnect()
      window.removeEventListener('resize', fit)
      document.fonts?.removeEventListener?.('loadingdone', fit)
    }
  }, [active, height, scale])

  function cancel() {
    drag.current = null
    setDraft(null)
  }

  useLayoutEffect(() => {
    if (!locked) return
    const id = drag.current?.id
    if (id != null && grip.current?.hasPointerCapture?.(id)) {
      try {
        grip.current.releasePointerCapture(id)
      } catch {
        // Capture may already have been released.
      }
    }
    if (drag.current) {
      drag.current = null
      setDraft(null)
    }
  }, [locked])

  function measureStartingGeometry(): { startHeight: number; baseHeight: number } {
    if (saved) {
      return {
        startHeight: clampScrambleHeight(saved.height, minHeight, max),
        baseHeight: saved.baseHeight,
      }
    }
    const panel = grip.current?.parentElement
    const measured = Math.round(panel?.offsetHeight || naturalHeight || minHeight)
    const baseHeight = clampScrambleHeight(measured, minHeight, SCRAMBLE_HEIGHT_MAX)
    return {
      startHeight: clampScrambleHeight(measured, minHeight, max),
      baseHeight,
    }
  }

  function save(next: ScrambleHeightPreference) {
    const clamped: ScrambleHeightPreference = {
      height: clampScrambleHeight(next.height, minHeight, max),
      baseHeight: clampScrambleHeight(next.baseHeight, minHeight, SCRAMBLE_HEIGHT_MAX),
    }
    setSaved(clamped)
    saveScrambleHeight(storageKey, clamped, scope)
  }

  function reset() {
    setSaved(null)
    saveScrambleHeight(storageKey, null, scope)
  }

  return (
    <div
      ref={grip}
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      aria-valuemin={minHeight}
      aria-valuemax={max}
      aria-valuenow={height}
      aria-valuetext={
        active
          ? `${height} pixels`
          : naturalHeight > 0
            ? `Auto (${naturalHeight} pixels)`
            : 'Auto'
      }
      title="Drag to resize · Double-click to reset"
      tabIndex={locked ? -1 : 0}
      aria-disabled={locked}
      data-sidebar-divider
      data-timer-space-ignore
      data-testid="scramble-height-handle"
      className={'scramble-height-handle' + (draft === null ? '' : ' resizing')}
      onPointerDown={(event) => {
        if (locked || event.button !== 0 || drag.current) return
        event.preventDefault()
        const panel = event.currentTarget.parentElement
        if (!panel) return
        const { startHeight, baseHeight } = measureStartingGeometry()
        const rectHeight = panel.getBoundingClientRect().height
        const scaleFactor =
          panel.offsetHeight > 0 && rectHeight > 0 ? rectHeight / panel.offsetHeight : 1
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Synthetic or already-ended pointers may have no capture target.
        }
        drag.current = {
          id: event.pointerId,
          y: event.clientY,
          height: startHeight,
          baseHeight,
          scale: scaleFactor,
        }
        setDraft({ height: startHeight, baseHeight })
      }}
      onPointerMove={(event) => {
        const start = drag.current
        if (start?.id !== event.pointerId) return
        setDraft({
          height: clampScrambleHeight(
            start.height + (event.clientY - start.y) / start.scale,
            minHeight,
            max,
          ),
          baseHeight: start.baseHeight,
        })
      }}
      onPointerUp={(event) => {
        const start = drag.current
        if (start?.id !== event.pointerId) return
        if (start.y !== event.clientY) {
          save({
            height: start.height + (event.clientY - start.y) / start.scale,
            baseHeight: start.baseHeight,
          })
        }
        cancel()
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.id === event.pointerId) cancel()
      }}
      onPointerCancel={(event) => {
        if (drag.current?.id === event.pointerId) cancel()
      }}
      onDoubleClick={() => {
        if (!locked) reset()
      }}
      onKeyDown={(event) => {
        if (locked || drag.current) return
        const step = event.shiftKey ? 40 : 8
        switch (event.key) {
          case 'ArrowUp': {
            const { startHeight, baseHeight } = measureStartingGeometry()
            save({ height: startHeight - step, baseHeight })
            break
          }
          case 'ArrowDown': {
            const { startHeight, baseHeight } = measureStartingGeometry()
            save({ height: startHeight + step, baseHeight })
            break
          }
          case 'Home': {
            const { baseHeight } = measureStartingGeometry()
            save({ height: minHeight, baseHeight })
            break
          }
          case 'End': {
            const { baseHeight } = measureStartingGeometry()
            save({ height: max, baseHeight })
            break
          }
          case 'Enter':
            reset()
            break
          default:
            return
        }
        event.preventDefault()
      }}
    />
  )
}
