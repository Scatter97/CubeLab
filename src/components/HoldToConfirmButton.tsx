import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'

/** How long a destructive action must be held before it runs. */
export const HOLD_TO_CONFIRM_MS = 1500

type HoldSource =
  | { kind: 'pointer'; pointerId: number }
  | { kind: 'key'; key: string }

type HoldPhase = 'idle' | 'holding' | 'complete'

const HINTS = {
  idle: 'Hold to confirm',
  holding: 'Keep holding',
  early: 'Hold until full',
  complete: 'Confirmed',
} as const

type HintKey = keyof typeof HINTS

interface HoldToConfirmButtonProps {
  children: ReactNode
  onConfirm: () => void
  className?: string
  disabled?: boolean
  holdMs?: number
  'aria-label'?: string
  'data-testid'?: string
}

function isHoldKey(key: string): boolean {
  return key === ' ' || key === 'Enter'
}

/**
 * Keeps the release of a completed hold from reaching whatever receives it
 * next. The confirmed action usually closes the dialog, so focus returns to
 * its opener while the key or pointer is still down. Without this, key repeat
 * could activate that opener and the release could reach the timer surface.
 *
 * Each listener removes itself on the matching release, on the next fresh
 * press of the same key or pointer, or when the window loses focus, so a
 * missed release can never swallow a later deliberate one.
 */
function swallowRelease(source: HoldSource, onDone: () => void) {
  const listeners: Array<[string, EventListener]> = []
  let done = false
  const remove = () => {
    if (done) return
    done = true
    for (const [type, listener] of listeners) {
      window.removeEventListener(type, listener, true)
    }
    listeners.length = 0
    onDone()
  }
  const add = (type: string, listener: EventListener) => {
    listeners.push([type, listener])
    window.addEventListener(type, listener, true)
  }
  const swallow = (event: Event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  add('blur', remove)

  if (source.kind === 'key') {
    add('keydown', (event) => {
      if ((event as globalThis.KeyboardEvent).key !== source.key) return
      if (!(event as globalThis.KeyboardEvent).repeat) {
        remove()
        return
      }
      swallow(event)
    })
    add('keyup', (event) => {
      if ((event as globalThis.KeyboardEvent).key !== source.key) return
      swallow(event)
      remove()
    })
    return
  }

  const release = (event: Event) => {
    if ((event as globalThis.PointerEvent).pointerId !== source.pointerId) return
    event.stopImmediatePropagation()
    remove()
    // A mouse release is followed by its click in the same task.
    const swallowClick = (click: Event) => swallow(click)
    window.addEventListener('click', swallowClick, true)
    window.setTimeout(() => {
      window.removeEventListener('click', swallowClick, true)
    }, 0)
  }
  add('pointerup', release)
  add('pointercancel', release)
  add('pointerdown', (event) => {
    if ((event as globalThis.PointerEvent).pointerId === source.pointerId) remove()
  })
}

/**
 * A destructive action that runs only after the button is held for
 * `holdMs`. Pointer, touch and keyboard (Space or Enter) holds are supported.
 * Releasing, leaving the button, losing focus or becoming disabled before the
 * fill completes cancels without side effects. A plain click never confirms.
 */
export function HoldToConfirmButton({
  children,
  onConfirm,
  className = 'button button-danger',
  disabled = false,
  holdMs = HOLD_TO_CONFIRM_MS,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: HoldToConfirmButtonProps) {
  const instructionsId = useId()
  const [phase, setPhase] = useState<HoldPhase>('idle')
  const [releasedEarly, setReleasedEarly] = useState(false)
  const sourceRef = useRef<HoldSource | null>(null)
  const timeoutRef = useRef<number | null>(null)
  const onConfirmRef = useRef(onConfirm)

  useLayoutEffect(() => {
    onConfirmRef.current = onConfirm
  })

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
  }, [])

  const cancel = useCallback(
    (early: boolean) => {
      const wasHolding = sourceRef.current !== null
      clearTimer()
      sourceRef.current = null
      if (wasHolding && early) setReleasedEarly(true)
      setPhase('idle')
    },
    [clearTimer],
  )

  const start = useCallback(
    (source: HoldSource) => {
      if (disabled || sourceRef.current) return
      sourceRef.current = source
      setReleasedEarly(false)
      setPhase('holding')
      clearTimer()
      timeoutRef.current = window.setTimeout(() => {
        timeoutRef.current = null
        const held = sourceRef.current
        if (!held) return
        setPhase('complete')
        sourceRef.current = null
        swallowRelease(held, () => setPhase('idle'))
        onConfirmRef.current()
      }, holdMs)
    },
    [clearTimer, disabled, holdMs],
  )

  // Becoming disabled mid-hold, for example because the selection that the
  // hold would act on changed, must never let the pending timer fire.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (disabled) cancel(false)
  }, [cancel, disabled])

  useEffect(() => clearTimer, [clearTimer])

  const releasePointer = (event: PointerEvent<HTMLButtonElement>) => {
    const source = sourceRef.current
    if (source?.kind === 'pointer' && source.pointerId === event.pointerId) {
      cancel(true)
    }
  }

  const style = { '--hold-ms': `${holdMs}ms` } as CSSProperties
  const hint: HintKey =
    phase === 'holding'
      ? 'holding'
      : phase === 'complete'
        ? 'complete'
        : releasedEarly
          ? 'early'
          : 'idle'

  return (
    <>
      <button
        type="button"
        className={`${className} hold-confirm-button`}
        style={style}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-describedby={instructionsId}
        data-testid={testId}
        data-hold-phase={phase}
        // The App's Space-to-time controller must leave this button alone.
        data-timer-space-ignore="always"
        onPointerDown={(event) => {
          if (event.button > 0 || event.isPrimary === false) return
          // Touch pointers are implicitly captured by their target. Release
          // the capture so sliding off the button cancels the hold.
          if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId)
          }
          start({ kind: 'pointer', pointerId: event.pointerId })
        }}
        onPointerUp={releasePointer}
        onPointerCancel={releasePointer}
        onPointerLeave={releasePointer}
        onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
          if (!isHoldKey(event.key)) return
          // Native buttons click on Enter keydown and Space keyup. Neither
          // may confirm, so the default activation is always suppressed.
          event.preventDefault()
          if (event.repeat) return
          start({ kind: 'key', key: event.key })
        }}
        onKeyUp={(event: KeyboardEvent<HTMLButtonElement>) => {
          if (!isHoldKey(event.key)) return
          event.preventDefault()
          const source = sourceRef.current
          if (source?.kind === 'key' && source.key === event.key) {
            cancel(true)
          }
        }}
        onBlur={() => {
          if (sourceRef.current) cancel(true)
        }}
        onClick={(event) => event.preventDefault()}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="hold-confirm-fill" aria-hidden="true" />
        <span className="hold-confirm-label">{children}</span>
        {/* Every hint shares one grid cell so the button never resizes. */}
        <span className="hold-confirm-hint" aria-hidden="true">
          {(Object.keys(HINTS) as HintKey[]).map((key) => (
            <span key={key} data-active={key === hint ? '' : undefined}>
              {HINTS[key]}
            </span>
          ))}
        </span>
      </button>
      <span id={instructionsId} className="sr-only">
        Press and hold to confirm. Release before it fills to cancel.
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {releasedEarly ? 'Released too soon. Nothing changed.' : ''}
      </span>
    </>
  )
}
