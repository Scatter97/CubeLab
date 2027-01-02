import { useState, type FormEvent } from 'react'
import { Button, Input } from '@/components/ui/elements'
import { formatTime } from '../../lib/format'
import { parseTypedTime, TYPED_TIME_ERRORS } from '../../lib/timeEntry'
import { formatKeyCodeLabel } from '../../lib/multiplayer/keyboard'
import { formatSeatScoredTime } from '../../lib/multiplayer/scoring'
import type { LiveLaneState } from '../../lib/multiplayer/machine'
import type { MatchInputKind, MultiplayerStartKeys, Seat } from '../../lib/multiplayer/types'
import type { Penalty } from '../../types'

const INPUT_LABELS: Record<MatchInputKind, string> = {
  gan: 'GAN Bluetooth',
  stackmat: 'Wired StackMat',
  keyboard: 'Keyboard',
  manual: 'Manual entry',
}

interface PlayerLaneProps {
  seat: Seat
  name: string
  inputKind: MatchInputKind
  lane: LiveLaneState
  elapsedMs: number
  inspectionEnabled: boolean
  inspectionElapsedMs: number
  inspectionDirection: 'down' | 'up'
  startKeys: MultiplayerStartKeys
  stopWithAnyKey: boolean
  useMilliseconds: boolean
  roundActive: boolean
  otherAutoRunning: boolean
  onReadyAck: (ready: boolean) => void
  onManualSubmit: (rawMs: number | null, penalty: Penalty, inspectionRuling: Penalty | null) => void
  onMarkNeedsReviewDnf: () => void
  onReconnect?: () => void
}

function laneStatusText(lane: LiveLaneState, inputKind: MatchInputKind): string {
  if (lane.issue && lane.phase === 'needs-review') return 'Needs review'
  if (inputKind === 'manual') {
    return lane.result ? 'Result entered' : 'Awaiting external time'
  }
  switch (lane.phase) {
    case 'idle': return lane.connected ? 'Idle' : 'Disconnected'
    case 'hands': return 'Hands on pads'
    case 'holding': return 'Holding…'
    case 'ready': return 'Ready — release to start'
    case 'inspecting': return 'Inspecting'
    case 'running': return 'Timing'
    case 'finished': return 'Finished'
    case 'manual': return 'Awaiting external time'
    case 'needs-review': return 'Needs review'
  }
}

export function PlayerLane({
  seat,
  name,
  inputKind,
  lane,
  elapsedMs,
  inspectionEnabled,
  inspectionElapsedMs,
  inspectionDirection,
  startKeys,
  stopWithAnyKey,
  useMilliseconds,
  roundActive,
  otherAutoRunning,
  onReadyAck,
  onManualSubmit,
  onMarkNeedsReviewDnf,
  onReconnect,
}: PlayerLaneProps) {
  const [typed, setTyped] = useState('')
  const [typedError, setTypedError] = useState<string | null>(null)
  const [manualInspection, setManualInspection] = useState<Penalty>('none')

  const parsedPreview = typed.trim() ? parseTypedTime(typed) : null
  const isManual = inputKind === 'manual'
  const showReadout = () => {
    if (lane.result) return formatSeatScoredTime(lane.result)
    if (lane.phase === 'running') return formatTime(elapsedMs, false)
    if (lane.phase === 'inspecting' && inspectionEnabled) {
      if (inspectionElapsedMs >= 17_000) return 'DNF'
      if (inspectionElapsedMs >= 15_000) return '+2'
      const shown = inspectionDirection === 'down'
        ? Math.max(0, Math.ceil((15_000 - inspectionElapsedMs) / 1000))
        : Math.floor(inspectionElapsedMs / 1000)
      return String(shown)
    }
    if (isManual) return '—'
    return formatTime(0, useMilliseconds)
  }

  const handleManualSubmit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = parseTypedTime(typed)
    if (!parsed.ok) {
      setTypedError(TYPED_TIME_ERRORS[parsed.reason])
      return
    }
    setTypedError(null)
    onManualSubmit(
      parsed.rawMs,
      parsed.penalty,
      inspectionEnabled ? manualInspection : null,
    )
    setTyped('')
  }

  const boundKeyLabel = formatKeyCodeLabel(seat === 'left' ? startKeys.left : startKeys.right)
  const statusLabel = laneStatusText(lane, inputKind)
  const isConnected = isManual || lane.connected

  return (
    <section
      className={`mp-lane is-${seat} phase-${lane.phase}${!isConnected ? ' is-disconnected' : ''}`}
      data-testid={`mp-lane-${seat}`}
      data-phase={lane.phase}
      aria-label={`${seat === 'left' ? 'Player 1' : 'Player 2'}: ${name}`}
    >
      <header className="mp-lane-header">
        <div className="mp-lane-identity">
          <span className="mp-seat-tag">{seat === 'left' ? 'P1' : 'P2'}</span>
          <h3 className="mp-lane-name">{name}</h3>
        </div>
        <div className="mp-lane-badges">
          <span className="mp-source-badge">{INPUT_LABELS[inputKind]}</span>
          <span className={`mp-status-badge phase-${lane.phase}`} data-testid={`mp-lane-status-${seat}`}>
            {statusLabel}
          </span>
        </div>
      </header>

      {inputKind === 'keyboard' ? (
        <p className="mp-lane-hint">
          Hold/release <strong>{boundKeyLabel}</strong> to start ·{' '}
          {stopWithAnyKey
            ? `${boundKeyLabel} or ${seat === 'left' ? 'left-side' : 'right-side'} key stops`
            : `${boundKeyLabel} stops`}
        </p>
      ) : null}

      {(inputKind === 'gan' || inputKind === 'stackmat') && lane.hands !== 'off' ? (
        <p className={`mp-hands-cue is-${lane.hands}`}>
          {lane.hands === 'ready' ? 'Hands ready — lift to start' : 'Hands on pads'}
        </p>
      ) : null}

      <div
        className={`mp-clock${lane.phase === 'holding' ? ' is-holding' : ''}${lane.phase === 'ready' ? ' is-ready' : ''}${lane.phase === 'running' ? ' is-running' : ''}${lane.phase === 'inspecting' ? ' is-inspecting' : ''}`}
        data-testid={`mp-clock-${seat}`}
        aria-live="off"
      >
        {showReadout()}
      </div>

      {lane.inspectionPenalty && lane.inspectionPenalty !== 'none' ? (
        <p className="mp-inspection-pill">
          Inspection ruling: <strong>{lane.inspectionPenalty === 'dnf' ? 'DNF' : '+2'}</strong>
        </p>
      ) : null}

      {lane.issue ? (
        <div className="mp-lane-issue" role="alert">
          <span>{lane.issue}</span>
          {!isManual && !lane.connected && onReconnect ? (
            <Button type="button" className="button button-secondary button-small" onClick={onReconnect}>
              Reconnect
            </Button>
          ) : null}
          {lane.phase === 'needs-review' ? (
            <Button type="button" className="button button-secondary button-small" onClick={onMarkNeedsReviewDnf}>
              Mark DNF
            </Button>
          ) : null}
        </div>
      ) : null}

      {!roundActive ? (
        <div className="mp-lane-ready-row">
          <Button
            type="button"
            className={`button ${lane.readyAck ? 'button-primary' : 'button-secondary'}`}
            data-testid={`mp-ready-${seat}`}
            aria-pressed={lane.readyAck}
            disabled={!isManual && (!lane.connected || !lane.neutral)}
            onClick={() => onReadyAck(!lane.readyAck)}
          >
            {lane.readyAck ? 'Ready ✓' : 'Confirm ready'}
          </Button>
          {!isManual && !lane.neutral ? (
            <span className="mp-lane-warning">Release controls first</span>
          ) : null}
        </div>
      ) : null}

      {isManual && roundActive ? (
        <form className="mp-manual-form" onSubmit={handleManualSubmit} data-testid={`mp-manual-form-${seat}`}>
          <label className="mp-manual-label" htmlFor={`mp-manual-input-${seat}`}>
            Enter {name}&apos;s time
          </label>
          <div className="mp-manual-row">
            <Input
              id={`mp-manual-input-${seat}`}
              data-testid={`mp-manual-input-${seat}`}
              value={typed}
              disabled={otherAutoRunning}
              placeholder="12.34, 1234, 12.34+, DNF(12.34)"
              onChange={(event) => {
                setTyped(event.target.value)
                setTypedError(null)
              }}
            />
            <Button
              type="submit"
              className="button button-primary button-small"
              data-testid={`mp-manual-submit-${seat}`}
              disabled={otherAutoRunning}
            >
              Save time
            </Button>
            <Button
              type="button"
              className="button button-secondary button-small"
              data-testid={`mp-manual-dnf-${seat}`}
              disabled={otherAutoRunning}
              onClick={() => {
                setTypedError(null)
                setTyped('')
                onManualSubmit(null, 'dnf', inspectionEnabled ? manualInspection : null)
              }}
            >
              DNF (no time)
            </Button>
          </div>
          {inspectionEnabled ? (
            <div className="mp-manual-inspection" role="group" aria-label={`Inspection ruling for ${name}`}>
              <span>Inspection:</span>
              {(['none', '+2', 'dnf'] as const).map((ruling) => (
                <Button
                  key={ruling}
                  type="button"
                  className={`button button-small ${manualInspection === ruling ? 'button-primary' : 'button-secondary'}`}
                  aria-pressed={manualInspection === ruling}
                  onClick={() => setManualInspection(ruling)}
                >
                  {ruling === 'none' ? 'OK' : ruling === '+2' ? '+2' : 'DNF'}
                </Button>
              ))}
            </div>
          ) : null}
          {parsedPreview?.ok ? (
            <p className="mp-manual-preview" data-testid={`mp-manual-preview-${seat}`}>
              Preview: {formatSeatScoredTime({
                source: 'manual',
                rawMs: parsedPreview.rawMs,
                penalty: parsedPreview.penalty,
                inspectionRuling: inspectionEnabled ? manualInspection : null,
                originalReading: null,
                manualOverride: false,
              })}
              {parsedPreview.penalty === '+2' ? ' (includes +2 penalty)' : ''}
            </p>
          ) : null}
          {typedError ? (
            <p className="mp-manual-error" role="alert">{typedError}</p>
          ) : null}
          {otherAutoRunning ? (
            <p className="mp-lane-warning">Wait for the other player&apos;s timer to stop before typing.</p>
          ) : null}
        </form>
      ) : null}
    </section>
  )
}
