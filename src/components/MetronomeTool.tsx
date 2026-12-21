import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { MouseEvent, PointerEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  MAX_BEEP_SECONDS,
  MAX_BEEP_TIMES,
  METRONOME_MAX_INTERVAL_MS,
  METRONOME_MIN_INTERVAL_MS,
  METRONOME_SLIDER_MAX,
  clampIntervalMs,
  describeInterval,
  formatBeepTime,
  getMetronomePrefs,
  intervalFromSlider,
  mergeBeepTimes,
  metronome,
  parseBeepTimes,
  setMetronomePrefs,
  sliderFromInterval,
  subscribeMetronomePrefs,
  tapTempoIntervalMs,
} from '../lib/metronome'

const VOLUME_PREVIEW_GAP_MS = 180
const STEP_MS = 10
const STEP_HOLD_DELAY_MS = 350
const STEP_REPEAT_MS = 60
/** Widest the cue list grows when it is too tall for the space above it. */
const CUE_POPOVER_MAX_WIDTH = 420
const CUE_POPOVER_MARGIN = 6

const CUE_HELP =
  'Beeps at these seconds into each solve, even with this panel closed.'

interface CuePopoverState {
  /** The tool panel, so the list can extend past the clipped tool body. */
  host: Element | null
}

/**
 * Click track plus time cues (timed beeps during a solve). The click track
 * stops when this tool closes; the cues are scheduled by `useSolveBeeps` and
 * keep working with the panel closed.
 *
 * The tool never scrolls: `.metronome-tool` is a size container and the
 * stylesheet drops rows in a fixed order as the panel gets shorter. The cue
 * times stay reachable at every size through the list popover.
 */
export function MetronomeTool() {
  const prefs = useSyncExternalStore(subscribeMetronomePrefs, getMetronomePrefs)
  const engine = useSyncExternalStore(metronome.subscribe, metronome.getSnapshot)
  const [intervalDraft, setIntervalDraft] = useState<string | null>(null)
  const [cueDraft, setCueDraft] = useState('')
  const [cueNote, setCueNote] = useState<string | null>(null)
  const [audioUnavailable, setAudioUnavailable] = useState(false)
  const [fittingChips, setFittingChips] = useState(Number.POSITIVE_INFINITY)
  const [cuePopover, setCuePopover] = useState<CuePopoverState | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const chipListRef = useRef<HTMLUListElement>(null)
  const switchRef = useRef<HTMLButtonElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const inlineAddRef = useRef<HTMLInputElement>(null)
  const popoverAddRef = useRef<HTMLInputElement>(null)
  const focusAddOnOpenRef = useRef(false)
  const tapsRef = useRef<number[]>([])
  const lastPreviewRef = useRef(0)
  const repeatRef = useRef<{ delay?: number; repeat?: number }>({})

  const stopRepeat = () => {
    window.clearTimeout(repeatRef.current.delay)
    window.clearInterval(repeatRef.current.repeat)
    repeatRef.current = {}
  }

  useEffect(
    () => () => {
      metronome.stop()
      window.clearTimeout(repeatRef.current.delay)
      window.clearInterval(repeatRef.current.repeat)
    },
    [],
  )

  // Count the chips that fit on the one-line list; the rest sit behind "+N".
  const cueCount = prefs.beepTimes.length
  useLayoutEffect(() => {
    const list = chipListRef.current
    if (!list) return
    const measure = () => {
      const available = list.clientWidth
      const items = Array.from(list.children) as HTMLElement[]
      if (available === 0) {
        setFittingChips(Number.POSITIVE_INFINITY)
        return
      }
      let shown = items.length
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index]!
        if (item.offsetLeft + item.offsetWidth > available + 0.5) {
          shown = index
          break
        }
      }
      setFittingChips(shown)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [prefs.beepTimes])

  const popoverOpen = cuePopover !== null
  useEffect(() => {
    if (!popoverOpen) return
    if (focusAddOnOpenRef.current) popoverAddRef.current?.focus()
    else popoverRef.current?.focus()
    focusAddOnOpenRef.current = false
    const onPointerDown = (event: Event) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (popoverRef.current?.contains(target)) return
      if (openerRef.current?.contains(target)) return
      setCuePopover(null)
    }
    // On the document so Escape still closes after a removed chip took focus
    // with it.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setCuePopover(null)
    }
    const opener = openerRef.current
    const fallback = switchRef.current
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      // The list is gone by now; hand focus back unless a control has it.
      const active = document.activeElement
      if (active && active !== document.body) return
      const target =
        opener?.isConnected && opener.getClientRects().length > 0
          ? opener
          : fallback
      target?.focus()
    }
  }, [popoverOpen])

  // Keep the cue list inside the timer stage (which clips) and the viewport:
  // widen it when it is too tall, then nudge it back in from the edges.
  useLayoutEffect(() => {
    const element = popoverRef.current
    if (!popoverOpen || !element) return
    element.style.transform = ''
    element.style.width = ''
    const stage = element.closest('.timer-stage')?.getBoundingClientRect()
    const top = Math.max(0, stage?.top ?? 0) + CUE_POPOVER_MARGIN
    const left = Math.max(0, stage?.left ?? 0) + CUE_POPOVER_MARGIN
    const right =
      Math.min(window.innerWidth, stage?.right ?? window.innerWidth) -
      CUE_POPOVER_MARGIN
    let rect = element.getBoundingClientRect()
    if (rect.top < top && right - left > rect.width) {
      element.style.width = `${Math.min(CUE_POPOVER_MAX_WIDTH, right - left)}px`
      rect = element.getBoundingClientRect()
    }
    const shiftX =
      rect.left < left ? left - rect.left : Math.min(0, right - rect.right)
    const shiftY = Math.max(0, top - rect.top)
    if (shiftX !== 0 || shiftY !== 0) {
      element.style.transform = `translate(${shiftX}px, ${shiftY}px)`
    }
  }, [popoverOpen, cueCount, cueNote])

  const applyInterval = (value: number) => {
    const next = clampIntervalMs(value)
    setMetronomePrefs({ intervalMs: next })
    metronome.setIntervalMs(next)
  }

  const nudgeInterval = (delta: number) => {
    setIntervalDraft(null)
    applyInterval(getMetronomePrefs().intervalMs + delta)
  }

  /** One step per press; holding repeats. Keyboard activation has no pointer. */
  const stepHandlers = (delta: number) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return
      stopRepeat()
      nudgeInterval(delta)
      repeatRef.current.delay = window.setTimeout(() => {
        repeatRef.current.repeat = window.setInterval(
          () => nudgeInterval(delta),
          STEP_REPEAT_MS,
        )
      }, STEP_HOLD_DELAY_MS)
    },
    onPointerUp: stopRepeat,
    onPointerLeave: stopRepeat,
    onPointerCancel: stopRepeat,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (event.detail === 0) nudgeInterval(delta)
    },
  })

  const toggle = () => {
    if (engine.running) {
      metronome.stop()
      return
    }
    setAudioUnavailable(!metronome.start(prefs.intervalMs, prefs.volume))
  }

  const tap = () => {
    const taps = [...tapsRef.current.slice(-4), performance.now()]
    tapsRef.current = taps
    if (!engine.running) metronome.preview(prefs.volume)
    const tapped = tapTempoIntervalMs(taps)
    if (tapped !== null) {
      setIntervalDraft(null)
      applyInterval(tapped)
    }
  }

  const changeVolume = (volume: number) => {
    setMetronomePrefs({ volume })
    metronome.setVolume(volume)
    const now = performance.now()
    if (!engine.running && now - lastPreviewRef.current > VOLUME_PREVIEW_GAP_MS) {
      lastPreviewRef.current = now
      metronome.preview(volume)
    }
  }

  const addCueTimes = () => {
    const parsed = parseBeepTimes(cueDraft)
    if (parsed.times.length === 0) {
      setCueNote(
        cueDraft.trim() === ''
          ? null
          : `Enter seconds from 0.001 to ${MAX_BEEP_SECONDS}.`,
      )
      return
    }
    const merged = mergeBeepTimes(prefs.beepTimes, parsed.times)
    setMetronomePrefs({ beepTimes: merged.times })
    setCueDraft('')
    setCueNote(
      merged.rejected > 0
        ? `Up to ${MAX_BEEP_TIMES} cue times are kept.`
        : parsed.rejected > 0
          ? 'Some entries were not valid times and were skipped.'
          : null,
    )
  }

  const removeCueTime = (seconds: number, inPopover: boolean) => {
    setMetronomePrefs({
      beepTimes: prefs.beepTimes.filter((time) => time !== seconds),
    })
    setCueNote(null)
    // The pressed chip unmounts; keep focus somewhere useful.
    const target = inPopover ? popoverRef.current : switchRef.current
    target?.focus()
  }

  const openCuePopover = (
    event: MouseEvent<HTMLElement>,
    focusAdd = false,
  ) => {
    if (cuePopover) {
      setCuePopover(null)
      return
    }
    openerRef.current = event.currentTarget
    focusAddOnOpenRef.current = focusAdd
    setCuePopover({ host: rootRef.current?.closest('.tool-panel') ?? null })
  }

  const intervalText = intervalDraft ?? String(prefs.intervalMs)
  const [seconds, rate] = describeInterval(prefs.intervalMs).split(' · ')
  const hiddenChips = Math.max(0, cueCount - fittingChips)
  const cueCountLabel = `${cueCount} ${cueCount === 1 ? 'time' : 'times'}`

  const chip = (time: number, inPopover: boolean, clipped = false) => (
    <li key={time} className={clipped ? 'is-clipped' : undefined}>
      <span>{formatBeepTime(time)}</span>
      <button
        type="button"
        aria-label={`Remove ${formatBeepTime(time)}`}
        onClick={() => removeCueTime(time, inPopover)}
      >
        ×
      </button>
    </li>
  )

  /**
   * The add control. Narrow panels hide the inline field (see the stylesheet),
   * so its "+" then opens the list, which always has a field.
   */
  const addField = (inPopover: boolean) => (
    <div className="metronome-add">
      <input
        ref={inPopover ? popoverAddRef : inlineAddRef}
        type="text"
        inputMode="decimal"
        aria-label="Cue time in seconds"
        placeholder="12.5"
        title="Seconds into the solve. Add several at once with commas."
        value={cueDraft}
        onChange={(event) => {
          setCueDraft(event.target.value)
          setCueNote(null)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            addCueTimes()
          }
        }}
      />
      <button
        type="button"
        aria-label="Add"
        title="Add cue time"
        onClick={(event) => {
          const fieldHidden =
            !inPopover && (inlineAddRef.current?.offsetWidth ?? 0) === 0
          if (fieldHidden && cueDraft.trim() === '') openCuePopover(event, true)
          else addCueTimes()
        }}
      >
        +
      </button>
    </div>
  )

  const popover: ReactNode = cuePopover ? (
    <div
      ref={popoverRef}
      className={`metronome-cue-popover${cuePopover.host ? '' : ' is-inline'}`}
      role="dialog"
      aria-label="Time cues"
      tabIndex={-1}
      data-testid="metronome-cue-popover"
      data-timer-space-ignore
    >
      <div className="metronome-cue-popover-head">
        <span className="tool-label">Time cues</span>
        <button
          type="button"
          className="button button-secondary button-small"
          onClick={() => setCuePopover(null)}
        >
          Done
        </button>
      </div>
      {cueCount > 0 ? (
        <ul className="metronome-chips is-wrapping" aria-label="All cue times">
          {prefs.beepTimes.map((time) => chip(time, true))}
        </ul>
      ) : (
        <p className="tool-note">No cue times yet.</p>
      )}
      {addField(true)}
      <p className={`tool-note${cueNote ? ' is-warning' : ''}`}>
        {cueNote ?? CUE_HELP}
      </p>
    </div>
  ) : null

  return (
    <div
      ref={rootRef}
      className="metronome-tool"
      data-testid="metronome-tool"
      data-timer-space-ignore
    >
      <div className="metronome-body">
        <div className="metronome-tempo">
          <button
            type="button"
            className="metronome-step"
            aria-label={`Shorten interval by ${STEP_MS} ms`}
            title="Shorter interval (hold to repeat)"
            {...stepHandlers(-STEP_MS)}
          >
            −
          </button>
          <label className="metronome-value">
            <input
              type="number"
              inputMode="numeric"
              aria-label="Interval (ms)"
              min={METRONOME_MIN_INTERVAL_MS}
              max={METRONOME_MAX_INTERVAL_MS}
              step={10}
              style={{ width: `${Math.max(3, intervalText.length) + 0.4}ch` }}
              value={intervalText}
              onChange={(event) => {
                const text = event.target.value
                setIntervalDraft(text)
                const value = Number(text)
                if (
                  text.trim() !== '' &&
                  value >= METRONOME_MIN_INTERVAL_MS &&
                  value <= METRONOME_MAX_INTERVAL_MS
                ) {
                  applyInterval(value)
                }
              }}
              onBlur={() => {
                if (intervalDraft === null) return
                const value = Number(intervalDraft)
                if (intervalDraft.trim() !== '' && Number.isFinite(value)) {
                  applyInterval(value)
                }
                setIntervalDraft(null)
              }}
            />
            <span className="metronome-unit" aria-hidden="true">
              ms
            </span>
          </label>
          <button
            type="button"
            className="metronome-step"
            aria-label={`Lengthen interval by ${STEP_MS} ms`}
            title="Longer interval (hold to repeat)"
            {...stepHandlers(STEP_MS)}
          >
            +
          </button>
        </div>

        <div className="metronome-status">
          {audioUnavailable ? (
            <p
              className="tool-note metronome-readout is-error"
              role="alert"
              title="This browser did not provide audio output."
            >
              No audio output available.
            </p>
          ) : (
            <p className="tool-note metronome-readout" data-testid="metronome-readout">
              <span>Every {seconds}</span> <span>{rate}</span>
            </p>
          )}
          <span className="metronome-beats">
            <span
              key={engine.beats}
              className={`metronome-pulse${engine.running && engine.beats > 0 ? ' is-beat' : ''}`}
              aria-hidden="true"
            />
            <span className="tool-note" data-testid="metronome-beats">
              {engine.beats} {engine.beats === 1 ? 'beat' : 'beats'}
            </span>
          </span>
        </div>

        <input
          type="range"
          className="metronome-range metronome-interval-range"
          aria-label="Interval"
          aria-valuetext={describeInterval(prefs.intervalMs)}
          min={0}
          max={METRONOME_SLIDER_MAX}
          step={1}
          value={sliderFromInterval(prefs.intervalMs)}
          onChange={(event) => {
            setIntervalDraft(null)
            applyInterval(intervalFromSlider(Number(event.target.value)))
          }}
        />

        <div className="metronome-actions">
          <button
            type="button"
            className="button button-primary metronome-toggle"
            aria-pressed={engine.running}
            onClick={toggle}
          >
            {engine.running ? 'Stop' : 'Start'}
          </button>
          <button
            type="button"
            className="button button-secondary metronome-tap"
            aria-label="Tap tempo"
            title="Tap twice or more to set the interval"
            onClick={tap}
          >
            Tap<span className="metronome-tap-long"> tempo</span>
          </button>
        </div>

        <div className="metronome-volume">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" />
            <path
              d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </svg>
          <input
            type="range"
            className="metronome-range"
            aria-label="Volume"
            min={0}
            max={100}
            step={5}
            value={prefs.volume}
            aria-valuetext={`${prefs.volume}%`}
            onChange={(event) => changeVolume(Number(event.target.value))}
          />
          <output>{prefs.volume}%</output>
        </div>

        <div className="metronome-cue-head">
          <button
            ref={switchRef}
            type="button"
            role="switch"
            className="metronome-switch"
            aria-checked={prefs.beepEnabled}
            title={CUE_HELP}
            onClick={() => setMetronomePrefs({ beepEnabled: !prefs.beepEnabled })}
          >
            <span className="switch-track" aria-hidden="true">
              <span className="switch-thumb" />
            </span>
            <span>Time cues</span>
          </button>
          <button
            type="button"
            className="metronome-cue-count"
            aria-haspopup="dialog"
            aria-expanded={popoverOpen}
            aria-label={`Edit cue times, ${cueCountLabel}`}
            data-testid="metronome-cue-count"
            onClick={openCuePopover}
          >
            {cueCount}
            <span className="metronome-cue-count-unit">
              {cueCount === 1 ? ' time' : ' times'}
            </span>
          </button>
          <span
            className={`tool-note metronome-cue-note${cueNote ? ' is-warning' : ''}`}
            role={cueNote ? 'status' : undefined}
            title={cueNote ?? undefined}
            data-testid="metronome-cue-note"
          >
            {cueNote}
          </span>
        </div>

        <div className="metronome-cue-row">
          {cueCount > 0 ? (
            <ul ref={chipListRef} className="metronome-chips" aria-label="Cue times">
              {prefs.beepTimes.map((time, index) =>
                chip(time, false, index >= fittingChips),
              )}
            </ul>
          ) : (
            <p className="tool-note metronome-chips-empty">No cue times yet.</p>
          )}
          {hiddenChips > 0 ? (
            <button
              type="button"
              className="metronome-more"
              aria-haspopup="dialog"
              aria-expanded={popoverOpen}
              aria-label={`Show all ${cueCount} cue times`}
              data-testid="metronome-cue-more"
              onClick={openCuePopover}
            >
              +{hiddenChips}
            </button>
          ) : null}
          {addField(false)}
        </div>
      </div>
      {popover
        ? cuePopover?.host
          ? createPortal(popover, cuePopover.host)
          : popover
        : null}
    </div>
  )
}
