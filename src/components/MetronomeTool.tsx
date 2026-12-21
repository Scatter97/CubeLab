import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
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

/**
 * Click track plus timed solve beeps. The click track stops when this tool
 * closes; the solve beeps are scheduled by `useSolveBeeps` and keep working
 * with the panel closed.
 */
export function MetronomeTool() {
  const prefs = useSyncExternalStore(subscribeMetronomePrefs, getMetronomePrefs)
  const engine = useSyncExternalStore(metronome.subscribe, metronome.getSnapshot)
  const [intervalDraft, setIntervalDraft] = useState<string | null>(null)
  const [beepDraft, setBeepDraft] = useState('')
  const [beepNote, setBeepNote] = useState<string | null>(null)
  const [audioUnavailable, setAudioUnavailable] = useState(false)
  const tapsRef = useRef<number[]>([])
  const lastPreviewRef = useRef(0)

  useEffect(() => () => metronome.stop(), [])

  const applyInterval = (value: number) => {
    const next = clampIntervalMs(value)
    setMetronomePrefs({ intervalMs: next })
    metronome.setIntervalMs(next)
  }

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

  const addBeepTimes = () => {
    const parsed = parseBeepTimes(beepDraft)
    if (parsed.times.length === 0) {
      setBeepNote(
        beepDraft.trim() === ''
          ? null
          : `Enter seconds from 0.001 to ${MAX_BEEP_SECONDS}.`,
      )
      return
    }
    const merged = mergeBeepTimes(prefs.beepTimes, parsed.times)
    setMetronomePrefs({ beepTimes: merged.times })
    setBeepDraft('')
    setBeepNote(
      merged.rejected > 0
        ? `Up to ${MAX_BEEP_TIMES} beep times are kept.`
        : parsed.rejected > 0
          ? 'Some entries were not valid times and were skipped.'
          : null,
    )
  }

  const removeBeepTime = (seconds: number) => {
    setMetronomePrefs({
      beepTimes: prefs.beepTimes.filter((time) => time !== seconds),
    })
    setBeepNote(null)
  }

  const intervalText = intervalDraft ?? String(prefs.intervalMs)
  const [seconds, rate] = describeInterval(prefs.intervalMs).split(' · ')

  return (
    <div
      className="tool-scroll tool-form metronome-tool"
      data-testid="metronome-tool"
      data-timer-space-ignore
    >
      <div className="metronome-interval">
        <label className="tool-field">
          <span>Interval (ms)</span>
          <input
            type="number"
            inputMode="numeric"
            min={METRONOME_MIN_INTERVAL_MS}
            max={METRONOME_MAX_INTERVAL_MS}
            step={10}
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
        </label>
        <p className="tool-note" data-testid="metronome-readout">
          <span>Every {seconds}</span> <span>{rate}</span>
        </p>
      </div>
      <input
        type="range"
        className="metronome-range"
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

      <label className="metronome-row">
        <span>Volume</span>
        <input
          type="range"
          className="metronome-range"
          min={0}
          max={100}
          step={5}
          value={prefs.volume}
          aria-valuetext={`${prefs.volume}%`}
          onChange={(event) => changeVolume(Number(event.target.value))}
        />
        <output>{prefs.volume}%</output>
      </label>

      <div className="tool-actions">
        <button
          type="button"
          className="button button-primary button-small"
          aria-pressed={engine.running}
          onClick={toggle}
        >
          {engine.running ? 'Stop' : 'Start'}
        </button>
        <button
          type="button"
          className="button button-secondary button-small"
          title="Tap twice or more to set the interval"
          onClick={tap}
        >
          Tap tempo
        </button>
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
      {audioUnavailable ? (
        <p className="tool-status is-error" role="alert">
          This browser did not provide audio output.
        </p>
      ) : null}

      <fieldset className="metronome-beeps">
        <legend className="tool-label">Solve beeps</legend>
        <label className="metronome-check">
          <input
            type="checkbox"
            checked={prefs.beepEnabled}
            onChange={(event) =>
              setMetronomePrefs({ beepEnabled: event.target.checked })
            }
          />
          <span>Beep during solves</span>
        </label>
        {prefs.beepTimes.length > 0 ? (
          <ul className="metronome-chips" aria-label="Beep times">
            {prefs.beepTimes.map((seconds) => (
              <li key={seconds}>
                <span>{formatBeepTime(seconds)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${formatBeepTime(seconds)}`}
                  onClick={() => removeBeepTime(seconds)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="tool-note">No beep times yet.</p>
        )}
        <div className="metronome-add">
          <input
            type="text"
            inputMode="decimal"
            aria-label="Beep time in seconds"
            placeholder="Seconds"
            value={beepDraft}
            onChange={(event) => setBeepDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addBeepTimes()
              }
            }}
          />
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={addBeepTimes}
          >
            Add
          </button>
        </div>
        <p
          className={`tool-note${beepNote ? ' is-warning' : ''}`}
          role={beepNote ? 'status' : undefined}
          data-testid="metronome-beep-note"
        >
          {beepNote ??
            'Beeps this many seconds into each solve, even with this panel closed. Add several at once with commas.'}
        </p>
      </fieldset>
    </div>
  )
}
