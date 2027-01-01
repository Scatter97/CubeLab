import { useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { InspectionCountDirection, InspectionWarningVisualScope, Penalty, Settings, Solve, TimerUpdateMode } from '../types'
import { useRunningElapsed } from '../hooks/useRunningElapsed'
import { useTimerSwipe, type TimerSwipes } from '../hooks/useTimerSwipe'
import type { AlertTone } from '../lib/alerts'
import { formatSolveTime, formatTimeWithPrecision } from '../lib/format'
import {
  INSPECTION_DNF_MS,
  INSPECTION_LIMIT_MS,
  penaltyForInspection,
  type TimerInput,
  type TimerState,
} from '../timer/machine'
import { SegmentClock, SolveDelta } from './SegmentClock'
import { RefreshIcon, ResetIcon, TrashIcon } from './Icons'
import { BestLabel, ShareBestButton, type TimerBest } from './BestLabel'
import { stageTargetAt, StageAverages, type TimerAverage } from './TimerAverages'
import './timer-swipe.css'

const SWIPE_ICONS = { delete: TrashIcon, plus2: null, scramble: RefreshIcon }

function splitDecimalTime(value: string): ReactNode {
  const index = value.lastIndexOf('.')
  if (index <= 0 || value.length - index < 2) return value
  return (
    <>
      {value.slice(0, index)}
      <span className="timer-decimal">{value.slice(index)}</span>
    </>
  )
}

/** Masks the whole-second part when it is even; minutes and decimals remain. */
function maskEvenSeconds(value: string): string {
  const match = /^(.*?)(\d{1,2})(\.\d+)$/.exec(value)
  if (!match) return value
  const seconds = Number(match[2])
  if (!Number.isFinite(seconds) || seconds % 2 !== 0) return value
  return `${match[1]}${'-'.repeat(match[2]!.length)}${match[3]}`
}

interface TimerStageProps {
  timerFont?: Settings['timerFont']
  previous?: Solve
  state: TimerState
  eventLabel: string
  useMilliseconds?: boolean
  timerInputMode?: Settings['timerInputMode']
  csTimerInspectionColors?: boolean
  csTimerInspectionCues?: boolean
  showHoldProgressBar?: boolean
  showInspectionProgressBar?: boolean
  timerUpdateMode?: TimerUpdateMode
  inspectionElapsedMs: number | null
  holdProgress: number
  latestSolve?: Solve | null
  /** Presentation-only Training result; never a Solve/session record. */
  latestResult?: { rawMs: number; penalty: Penalty } | null
  disabled: boolean
  disabledHint?: string
  inspectionEnabled: boolean
  inspectionCountDirection: InspectionCountDirection
  showTimerDecimalSmall?: boolean
  hideEvenTimerSeconds?: boolean
  alert?: { tone: AlertTone; id: number; message?: string; visualTone?: AlertTone } | null
  inspectionWarningVisualScope?: InspectionWarningVisualScope
  /** Presentation-only overlay anchored inside the timer stage. */
  overlay?: ReactNode
  /** Set while a Bluetooth timer does the timing. */
  bluetooth?: { connected: boolean; hands: 'off' | 'on' | 'ready' } | null
  /**
   * Typed solve entry. When given it takes the timer surface's place, so no
   * press, hold or pointer gesture can reach the timer.
   */
  entry?: ReactNode
  /** The phases of a phased session, drawn below the digits. */
  phaseStrip?: ReactNode
  /** What the next press does during a solve. */
  runningAction?: string
  /** Current averages drawn below the digits. Typed entry draws its own. */
  averages?: TimerAverage[]
  /** A new personal best, on a label above the digits. */
  personalBest?: TimerBest
  /** What plays behind the time after a new best. */
  celebration?: ReactNode
  /** Swipes that act on the last solve and the scramble. Only phones give these. */
  swipes?: TimerSwipes
  /** `at` is when a touch landed, if the press was kept back to rule out a swipe. */
  onPress: (input: TimerInput, at?: number) => void
  onRelease: (input: TimerInput) => void
  onCancel: () => void
}

type InspectionTone = 'safe' | 'warning' | 'danger'

interface InspectionDisplay {
  value: string
  tone: InspectionTone
}

function getInspectionDisplay(
  elapsedMs: number | null,
  direction: InspectionCountDirection,
): InspectionDisplay {
  const elapsed = elapsedMs ?? 0

  if (elapsed > INSPECTION_DNF_MS) {
    return { value: 'DNF', tone: 'danger' }
  }

  if (elapsed > INSPECTION_LIMIT_MS) {
    return { value: '+2', tone: 'warning' }
  }

  if (direction === 'up') {
    const elapsedSeconds = Math.floor(elapsed / 1_000)
    return {
      value: String(elapsedSeconds),
      tone: elapsed >= 12_000 ? 'warning' : 'safe',
    }
  }

  const remaining = Math.ceil((INSPECTION_LIMIT_MS - elapsed) / 1_000)
  return {
    value: String(Math.max(0, remaining)),
    tone: remaining <= 3 ? 'warning' : 'safe',
  }
}

export function TimerStage({
  timerFont = 'cubelab',
  previous,
  state,
  eventLabel,
  useMilliseconds = false,
  timerInputMode = 'keyboard',
  csTimerInspectionColors = false,
  csTimerInspectionCues = false,
  showHoldProgressBar = true,
  showInspectionProgressBar = true,
  timerUpdateMode = 'live',
  inspectionElapsedMs,
  holdProgress,
  latestSolve = null,
  latestResult = null,
  disabled,
  disabledHint = 'Generating scramble…',
  inspectionEnabled,
  inspectionCountDirection,
  showTimerDecimalSmall = false,
  hideEvenTimerSeconds = false,
  alert = null,
  inspectionWarningVisualScope = 'timer',
  overlay = null,
  bluetooth = null,
  entry = null,
  phaseStrip = null,
  runningAction = 'stop',
  averages = [],
  personalBest,
  celebration,
  swipes,
  onPress,
  onRelease,
  onCancel,
}: TimerStageProps) {
  const result = latestResult ?? latestSolve
  const activePointer = useRef<number | null>(null)
  const pressedTarget = useRef<string | null>(null)
  const surface = useRef<HTMLButtonElement>(null)
  const swipe = useTimerSwipe({
    swipes,
    state,
    disabled,
    onRelease,
    onPress: (input, at) => {
      onPress(input, at)
      // After the release, if the finger has already lifted. A swipe leaves focus alone.
      queueMicrotask(() => surface.current?.focus({ preventScroll: true }))
    },
  })
  const SwipeIcon = swipe.shown && SWIPE_ICONS[swipe.shown.action]
  const hidesRunningTime = timerUpdateMode === 'none'
  const elapsedMs = useRunningElapsed(
    state.status === 'running' && !hidesRunningTime ? state.startedAt : null, timerUpdateMode)
  // Inspection keeps its own display through holding and armed states. The
  // solve clock only replaces it once the timer is actually running.
  const inspectionStartedAt =
    state.status === 'inspection'
      ? state.inspectionStartedAt
      : state.status === 'holding' || state.status === 'ready'
        ? state.inspectionStartedAt
        : null
  const inspection =
    inspectionStartedAt !== null
      ? getInspectionDisplay(inspectionElapsedMs, inspectionCountDirection)
      : null
  const inspectionCue = inspection && csTimerInspectionCues && inspectionElapsedMs !== null
    ? inspectionElapsedMs >= 12_000 ? 'Go!' : inspectionElapsedMs >= 8_000 ? '8s!' : null
    : null
  const isRunning = state.status === 'running'
  const showReset =
    state.status === 'inspection' ||
    state.status === 'holding' ||
    state.status === 'ready'

  let mainValue = '0.00'
  let suffix: string | null = null
  let toneClass = ''

  if (isRunning && hidesRunningTime) {
    mainValue = 'Solve'
  } else if (isRunning) {
    mainValue = formatTimeWithPrecision(
      elapsedMs ?? 0,
      timerUpdateMode === 'tenths' ? 'tenths' : 'centiseconds',
    )
    if (hideEvenTimerSeconds) mainValue = maskEvenSeconds(mainValue)
    if (timerUpdateMode === 'seconds') mainValue = mainValue.replace(/\.\d+$/, '')
    if (state.inspectionStartedAt !== null) {
      const penalty = penaltyForInspection(state.startedAt - state.inspectionStartedAt)
      if (penalty === '+2') {
        suffix = '+2'
        toneClass = 'is-penalty'
      } else if (penalty === 'dnf') {
        suffix = 'DNF'
        toneClass = 'is-dnf'
      }
    }
  } else if (inspection) {
    mainValue = inspection.value
    toneClass = inspection.tone === 'danger' ? 'is-dnf' : inspection.tone === 'warning' ? 'is-penalty' : ''
  } else if (state.status === 'idle' && result) {
    const last = formatSolveTime(result.rawMs, result.penalty, useMilliseconds)
    mainValue = last.display
    suffix = last.suffix
    toneClass = result.penalty === 'dnf' ? 'is-dnf' : result.penalty === '+2' ? 'is-penalty' : ''
  }

  const hint = ''

  const meterPercent = Math.min(
    100,
    ((inspectionElapsedMs ?? 0) / INSPECTION_DNF_MS) * 100,
  )
  const inspectionTone =
    (inspectionElapsedMs ?? 0) > INSPECTION_DNF_MS
      ? 'is-danger'
      : (inspectionElapsedMs ?? 0) > INSPECTION_LIMIT_MS
        ? 'is-warning'
        : ''

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    pressedTarget.current = null
    if (disabled && !swipes && !personalBest) return
    if (activePointer.current !== null) {
      // A finger resting on an average is not on the timer, so this one is the first.
      if (!swipe.secondTouch()) return
      activePointer.current = null
    }
    // Pressing an average opens its solves, and Share the PB card. During a solve every press stops it.
    if (state.status === 'idle' && event.button === 0) {
      const target = stageTargetAt(event.currentTarget, event.clientX, event.clientY)
      // The card does not need the next scramble.
      if (target && (!disabled || target === 'share')) {
        pressedTarget.current = target
        // A swipe may begin there too.
        if (swipe.begin(event, false)) activePointer.current = event.pointerId
        return
      }
    }
    // A click may always ask for the Bluetooth timer.
    const asks = bluetooth !== null && !bluetooth.connected
    if (event.pointerType === 'mouse' && ((timerInputMode === 'keyboard' && !asks) || event.button !== 0)) return

    const mayBeSwipe = swipe.begin(event)
    // Capture the timing event before focus can force browser layout work.
    if (!mayBeSwipe) {
      if (disabled) return
      onPress('pointer')
    }
    event.preventDefault()
    activePointer.current = event.pointerId
    if (!mayBeSwipe) event.currentTarget.focus({ preventScroll: true })
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is an enhancement; pointer handlers still work.
    }
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointer.current !== event.pointerId) return
    activePointer.current = null
    if (!pressedTarget.current) event.preventDefault()
    if (!swipe.end(event)) onRelease('pointer')
  }

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const pressed = pressedTarget.current
    pressedTarget.current = null
    if (!pressed || stageTargetAt(event.currentTarget, event.clientX, event.clientY) !== pressed) return
    if (pressed === 'share') personalBest?.onShare()
    else averages.find(({ label }) => label === pressed)?.onOpen?.()
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointer.current === event.pointerId) swipe.move(event)
    // These are drawn inside one button, so it shows which one is hovered.
    if (event.pointerType !== 'mouse' || state.status !== 'idle') return
    const hovered = stageTargetAt(event.currentTarget, event.clientX, event.clientY)
    if (hovered) event.currentTarget.dataset.hoveredAverage = hovered
    else delete event.currentTarget.dataset.hoveredAverage
  }

  const handlePointerCancel = (event: ReactPointerEvent<HTMLButtonElement>) => {
    pressedTarget.current = null
    if (activePointer.current !== event.pointerId) return
    activePointer.current = null
    if (!swipe.cancel()) onCancel()
  }

  const accessibleLabel = (() => {
    if (disabled) return `Timer unavailable: ${disabledHint}`
    if (bluetooth) {
      if (isRunning) return 'Timer running. Stop it on your Bluetooth timer.'
      const last = result && !inspection ? ` Last solve ${mainValue}${suffix ? ` ${suffix}` : ''}.` : ''
      return bluetooth.connected ? `Timer ready.${last} Start it on your Bluetooth timer.` : `Bluetooth timer not connected.${last} Press Space or tap to connect.`
    }
    const press = timerInputMode === 'mouse' ? 'Click or tap' : timerInputMode === 'both' ? 'Press Space, click or tap' : 'Press Space or tap'
    const hold = timerInputMode === 'mouse' ? 'Press and hold the timer' : 'Hold Space or press and hold the timer'
    if (isRunning) return `Timer running${hidesRunningTime ? '' : ` at ${mainValue}`}. ${press} to ${runningAction}.`
    if (inspection) {
      if (state.status === 'ready') {
        return `Inspection, ${inspection.value}. Timer armed. Release to start.`
      }
      if (state.status === 'holding') {
        return `Inspection, ${inspection.value}. Keep holding to arm the timer.`
      }
      return `Inspection, ${inspection.value}. ${hold} to arm.`
    }
    if (state.status === 'ready') return `Timer armed at ${mainValue}. Release to start.`
    if (state.status === 'holding') return `Timer arming. Keep holding.`
    if (result) {
      const nextAction = inspectionEnabled
        ? `${press} to start inspection.`
        : `${hold} to start.`
      return `Timer ready. ${latestResult ? 'Last result' : 'Last solve'} ${mainValue}${
        result.penalty === '+2' ? ' plus two' : ''
      }${result.penalty === 'dnf' ? ' DNF' : ''}. ${nextAction}`
    }
    return inspectionEnabled
      ? `Timer ready. ${press} to start 15-second inspection.`
      : `Timer ready. ${eventLabel}. ${hold} to arm, then release.`
  })()

  const readout = showTimerDecimalSmall
    ? splitDecimalTime(mainValue)
    : mainValue

  // Hands on the timer's pads look like holding Space.
  const hands = bluetooth && !isRunning ? bluetooth.hands : 'off'
  const phase = hands === 'ready' ? 'ready' : hands === 'on' ? 'holding' : state.status

  const stageClass = [
    'timer-stage',
    `phase-${phase}`,
    toneClass,
    inspection ? 'is-inspecting' : '',
    inspection && csTimerInspectionColors ? 'is-inspection-colored' : '',
    disabled ? 'is-disabled' : '',
    showReset ? 'has-reset' : '',
    entry ? 'is-entry' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <section className={stageClass} aria-label="Timer">
      {celebration}
      {alert ? (
        <span
          key={alert.id}
          className={`timer-alert is-${alert.visualTone ?? alert.tone}${
            inspectionWarningVisualScope === 'screen' ? ' is-screen' : ''
          }`}
          aria-hidden="true"
        >
          {alert.message ? (
            <span className="timer-alert-message">{alert.message}</span>
          ) : null}
        </span>
      ) : null}
      {entry ?? <button
        ref={surface}
        type="button"
        className="timer-surface"
        data-testid="timer-surface"
        data-phase={state.status}
        data-hands={bluetooth?.hands}
        data-input-mode={timerInputMode}
        // A disabled button gets no touches, and the last solve can still be
        // changed while the next scramble loads.
        disabled={disabled && !swipes && !personalBest}
        aria-disabled={disabled || undefined}
        aria-label={accessibleLabel}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerMove={averages.length || swipes || personalBest ? handlePointerMove : undefined}
        onPointerLeave={event => { delete event.currentTarget.dataset.hoveredAverage }}
        // A click on an average leaves focus where it was.
        onMouseDown={event => { if (pressedTarget.current) event.preventDefault() }}
        onClick={handleClick}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="readout-zone" aria-hidden="true">
          <span
            className="timer-display"
            data-font={timerFont}
            style={{ '--digits': Math.max(5, mainValue.length) } as React.CSSProperties}
            data-testid="timer-display"
            aria-hidden="true"
          >
            <BestLabel best={personalBest} drawing />
            {timerFont === 'segmented' && /^\d+(?::\d\d)?(?:\.\d+)?$/.test(mainValue) ? (
              <>
                <span className="sr-only">{readout}</span>
                <SegmentClock value={mainValue} centerInk={!!inspection} smallDecimals={!!showTimerDecimalSmall} />
              </>
            ) : readout}
            {previous && latestSolve && state.status === 'idle' && !suffix && (
              <SolveDelta latest={latestSolve} previous={previous} milliseconds={useMilliseconds} />
            )}
            {suffix ? <span className="timer-suffix">{suffix}</span> : null}
          </span>
          <StageAverages averages={averages} rows="drawing" />
        </span>

        {phaseStrip}

        {inspectionCue && <span className="inspection-cue" aria-hidden="true">{inspectionCue}</span>}

        {(inspection ? showInspectionProgressBar : showHoldProgressBar) && (
          <span className="meter-zone" aria-hidden="true">
            {inspection ? (
              <span className={`inspection-meter ${inspectionTone}`}>
                <span className="inspection-track">
                  <span style={{ width: `${meterPercent}%` }} />
                  <span className="inspection-marker" />
                </span>
                <span className="inspection-labels">
                  <span>15s</span>
                  <span>17s · DNF</span>
                </span>
              </span>
            ) : (
              <span className={`arm-track ${state.status === 'ready' ? 'is-armed' : ''}`}>
                <span style={{ width: `${holdProgress * 100}%` }} />
              </span>
            )}
          </span>
        )}

        <span className="stage-bottom" aria-hidden="true">
          <span className="timer-hint">{hint}</span>
        </span>
      </button>}
      {entry ? null : <ShareBestButton best={personalBest} />}

      {showReset && !entry ? (
        <button
          type="button"
          className="stage-reset"
          onClick={onCancel}
          aria-label="Reset inspection and timer"
        >
          <ResetIcon size={14} />
          Reset
        </button>
      ) : null}

      {swipe.shown ? (
        <span
          className={`timer-swipe is-${swipe.shown.action}${swipe.shown.commits ? ' is-ready' : ''}`}
          data-testid="timer-swipe"
          aria-hidden="true"
        >
          {SwipeIcon && <SwipeIcon size={18} />}
          {swipe.shown.label}
        </span>
      ) : null}

      {overlay}
    </section>
  )
}
