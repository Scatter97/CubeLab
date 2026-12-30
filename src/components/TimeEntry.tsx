import { Input } from '@/components/ui/elements'
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type Ref } from 'react'
import type { Penalty, Settings } from '../types'
import { parseTypedTime, TIME_ENTRY_HELP, TYPED_TIME_ERRORS } from '../lib/timeEntry'
import { BestLabel, type TimerBest } from './BestLabel'
import { StageAverages, type TimerAverage } from './TimerAverages'

type TypedSolve = { rawMs: number; penalty: Penalty }

interface TimeEntryProps {
  timerFont?: Settings['timerFont']
  /**
   * No scramble is ready yet. The box stays usable: times confirmed meanwhile
   * queue in order and are recorded one per scramble, each exactly once.
   */
  disabled?: boolean
  disabledHint?: string
  /** The timer's hold progress bar setting; its space keeps both aligned. */
  showHoldProgressBar?: boolean
  /** Startup shell: draw the box without accepting input. */
  locked?: boolean
  /** Take focus when the box appears. Leave off while a dialog is open. */
  autoFocus?: boolean
  /** Changes with the session or event, which discards unconfirmed text. */
  resetKey?: string
  inputRef?: Ref<HTMLInputElement>
  /** Current averages drawn below the box, as below the timer's digits. */
  averages?: TimerAverage[]
  /** A new personal best, on a label above the box. */
  personalBest?: TimerBest
  /** Must be able to record whenever `disabled` is false in the same render. */
  onSubmit?: (result: TypedSolve) => void
  /** Enter on an empty box, which csTimer uses for the next scramble. */
  onEmptySubmit?: () => void
}

/**
 * The Timer view's typed entry: a text box in the timer's place that records
 * one solve per Enter. Parsing lives in `lib/timeEntry`.
 */
export function TimeEntry({
  timerFont = 'cubelab',
  disabled = false,
  disabledHint = 'Generating scramble…',
  showHoldProgressBar = true,
  locked = false,
  autoFocus = false,
  resetKey = '',
  inputRef,
  averages = [],
  personalBest,
  onSubmit,
  onEmptySubmit,
}: TimeEntryProps) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Confirmed times waiting for a scramble, oldest first.
  const [queue, setQueue] = useState<readonly TypedSolve[]>([])
  const [seenResetKey, setSeenResetKey] = useState(resetKey)
  const hintId = useId()
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const focusOnMount = useRef(autoFocus && !locked)

  if (seenResetKey !== resetKey) {
    // A time typed for one session must never land in another.
    setSeenResetKey(resetKey)
    setText('')
    setError(null)
    setQueue([])
  }

  useEffect(() => {
    if (focusOnMount.current) surfaceRef.current?.querySelector('input')?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const next = queue[0]
    if (!next || disabled) return
    // Recording is the external effect. It advances the scramble, so the next
    // queued time waits for the render that has its own scramble.
    onSubmit?.(next)
    // oxlint-disable-next-line react/set-state-in-effect
    setQueue((current) => current.slice(1))
  }, [disabled, onSubmit, queue])

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      if (!text && !error && !queue.length) return
      event.preventDefault()
      // The first Escape clears the box; a second one drops the waiting times.
      if (!text && !error) setQueue([])
      setText('')
      setError(null)
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (event.repeat) return
    const result = parseTypedTime(text)
    if (!result.ok) {
      if (result.reason === 'empty') {
        setText('')
        setError(null)
        onEmptySubmit?.()
      } else setError(TYPED_TIME_ERRORS[result.reason])
      return
    }
    setError(null)
    const solve = { rawMs: result.rawMs, penalty: result.penalty }
    setText('')
    // Behind a waiting time, or without a scramble, keep the typed order.
    if (disabled || queue.length) setQueue((current) => [...current, solve])
    else onSubmit?.(solve)
  }

  const hint = error
    ?? (queue.length
      ? `${queue.length} ${queue.length === 1 ? 'time' : 'times'} waiting for the scramble…`
      : locked || disabled ? disabledHint : TIME_ENTRY_HELP)

  return (
    <div
      ref={surfaceRef}
      className="timer-surface is-entry"
      data-testid="time-entry-surface"
      data-phase="idle"
    >
      <span className="readout-zone">
        <span
          className="timer-display time-entry"
          data-font={timerFont}
          style={{ '--digits': 5 } as CSSProperties}
        >
          <Input
            ref={inputRef}
            className="time-entry-input"
            data-testid="time-entry"
            type="text"
            inputMode="text"
            enterKeyHint="done"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={40}
            aria-label="Solve time"
            aria-describedby={hintId}
            aria-invalid={error ? true : undefined}
            disabled={locked}
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setError(null)
            }}
            onKeyDown={handleKeyDown}
          />
          <BestLabel best={personalBest} />
          <span
            id={hintId}
            className={`time-entry-hint${error ? ' is-error' : ''}`}
            data-testid="time-entry-hint"
            data-waiting={queue.length || undefined}
            role="status"
          >
            {hint}
          </span>
        </span>
        <StageAverages averages={averages} rows="mouse" />
      </span>
      {/* The timer's rows below its digits, empty: they hold the box where the
          digits would be in every layout. */}
      {showHoldProgressBar && <span className="meter-zone" aria-hidden="true" />}
      <span className="stage-bottom" aria-hidden="true" />
    </div>
  )
}
