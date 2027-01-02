import { useState } from 'react'
import { Alert, Button, Input } from '@/components/ui/elements'
import { Checkbox } from '@/components/ui/controls'
import { MAX_CUBE_SIZE } from '../../lib/cubeNet'
import type { MatchBluetoothSeatState } from '../../lib/bluetooth/matchBluetooth'
import type { AudioInputDeviceOption, StackmatSeatState } from '../../lib/stackmat/audioCapture'
import { DEFAULT_MULTIPLAYER_EVENT, getMultiplayerEventOptions } from '../../lib/multiplayer/events'
import { formatKeyCodeLabel } from '../../lib/multiplayer/keyboard'
import { MAX_TARGET_WINS, MIN_TARGET_WINS } from '../../lib/multiplayer/machine'
import { arePlayerNamesDistinct, normalizePlayerName } from '../../lib/multiplayer/storage'
import {
  MATCH_INPUT_KINDS,
  otherSeat,
  SEATS,
  type MatchInputKind,
  type MatchRecord,
  type Seat,
} from '../../lib/multiplayer/types'
import type { PuzzleEvent, Settings } from '../../types'
import type { StartMatchConfig } from '../../hooks/useLocalMatch'
import { KeyboardMap } from './KeyboardMap'

const INPUT_LABELS: Record<MatchInputKind, string> = {
  gan: 'GAN Bluetooth',
  stackmat: 'Wired StackMat',
  keyboard: 'Keyboard',
  manual: 'Manual',
}

interface MatchSetupProps {
  settings: Settings
  btState: Record<Seat, MatchBluetoothSeatState>
  stackmatState: Record<Seat, StackmatSeatState>
  audioDevices: readonly AudioInputDeviceOption[]
  audioPermissionError: string | null
  heldCodes: readonly string[]
  rehearsalNote: string | null
  recoverableDraft: { match: MatchRecord; scramble: string } | null
  onResumeDraft: () => void
  onDiscardDraft: () => void
  onConnectBluetooth: (seat: Seat) => void
  onReconnectBluetooth: (seat: Seat) => void
  onDisconnectBluetooth: (seat: Seat) => void
  onVerifyBluetooth: (seat: Seat, verified: boolean) => void
  onRequestAudioPermission: () => void
  onConnectStackmat: (seat: Seat, deviceId: string) => void
  onDisconnectStackmat: (seat: Seat) => void
  onSetIsolationCheck: (active: boolean) => void
  onSwapHardwareSeats: () => void
  onOpenKeyboardSettings: () => void
  onStartMatch: (config: StartMatchConfig) => void
  initialSeatInputs?: Partial<Record<Seat, MatchInputKind>>
}

const EVENT_OPTIONS = getMultiplayerEventOptions()

export function MatchSetup({
  settings,
  btState,
  stackmatState,
  audioDevices,
  audioPermissionError,
  heldCodes,
  rehearsalNote,
  recoverableDraft,
  onResumeDraft,
  onDiscardDraft,
  onConnectBluetooth,
  onReconnectBluetooth,
  onDisconnectBluetooth,
  onVerifyBluetooth,
  onRequestAudioPermission,
  onConnectStackmat,
  onDisconnectStackmat,
  onSetIsolationCheck,
  onSwapHardwareSeats,
  onOpenKeyboardSettings,
  onStartMatch,
  initialSeatInputs,
}: MatchSetupProps) {
  const [names, setNames] = useState<Record<Seat, string>>({
    left: 'Player 1',
    right: 'Player 2',
  })
  const [inputs, setInputs] = useState<Record<Seat, MatchInputKind>>({
    left: initialSeatInputs?.left ?? 'keyboard',
    right: initialSeatInputs?.right ?? 'keyboard',
  })
  const [event, setEvent] = useState<PuzzleEvent>(DEFAULT_MULTIPLAYER_EVENT)
  const [cubeSize, setCubeSize] = useState<number>(3)
  const [targetWins, setTargetWins] = useState<number>(3)
  const [customWins, setCustomWins] = useState<string>('3')
  // Inspection defaults to the global master setting and can be overridden per match.
  const [inspectionEnabled, setInspectionEnabled] = useState<boolean>(settings.inspectionEnabled)
  const [selectedAudioIds, setSelectedAudioIds] = useState<Record<Seat, string>>({
    left: '',
    right: '',
  })
  const [seatTested, setSeatTested] = useState<Record<Seat, boolean>>({
    left: false,
    right: false,
  })
  const [isolationRunning, setIsolationRunning] = useState(false)
  const [isolationPassed, setIsolationPassed] = useState(false)

  const namesValid = arePlayerNamesDistinct(names.left, names.right)
  const parsedWins = Number(customWins)
  const winsValid = Number.isInteger(parsedWins) && parsedWins >= MIN_TARGET_WINS && parsedWins <= MAX_TARGET_WINS

  const anyKeyboard = inputs.left === 'keyboard' || inputs.right === 'keyboard'
  const anyStackmat = inputs.left === 'stackmat' || inputs.right === 'stackmat'
  const bothStackmat = inputs.left === 'stackmat' && inputs.right === 'stackmat'

  const seatReady = (seat: Seat): { ready: boolean; reason: string } => {
    const kind = inputs[seat]
    if (kind === 'manual') return { ready: true, reason: 'Manual entry ready' }
    if (kind === 'keyboard') {
      const code = seat === 'left' ? settings.multiplayerStartKeys.left : settings.multiplayerStartKeys.right
      return { ready: true, reason: `Key: ${formatKeyCodeLabel(code)}` }
    }
    if (kind === 'gan') {
      const s = btState[seat]
      if (s.status !== 'connected') return { ready: false, reason: 'Connect GAN timer' }
      if (!s.verified) return { ready: false, reason: 'Touch timer pads to verify' }
      return { ready: true, reason: `Verified (${s.name})` }
    }
    const sm = stackmatState[seat]
    if (sm.status === 'mirror') return { ready: false, reason: 'Mirrored signal detected' }
    if (sm.status !== 'connected') return { ready: false, reason: 'Connect audio input' }
    if (!sm.verified && !seatTested[seat]) return { ready: false, reason: 'Waiting for StackMat signal' }
    return { ready: true, reason: `Verified (${sm.label || 'Audio input'})` }
  }

  const leftStatus = seatReady('left')
  const rightStatus = seatReady('right')
  const isolationNeeded = bothStackmat && !isolationPassed && !(stackmatState.left.status === 'mirror' || stackmatState.right.status === 'mirror')
  const canStart =
    namesValid &&
    winsValid &&
    leftStatus.ready &&
    rightStatus.ready &&
    (!bothStackmat || (stackmatState.left.status !== 'mirror' && stackmatState.right.status !== 'mirror')) &&
    (!bothStackmat || isolationPassed)

  const handleSwapSeats = () => {
    setNames({ left: names.right, right: names.left })
    setInputs({ left: inputs.right, right: inputs.left })
    setSelectedAudioIds({ left: selectedAudioIds.right, right: selectedAudioIds.left })
    setSeatTested({ left: seatTested.right, right: seatTested.left })
    onSwapHardwareSeats()
  }

  const handleInputKindChange = (seat: Seat, next: MatchInputKind) => {
    const prev = inputs[seat]
    if (prev === next) return
    if (prev === 'gan') onDisconnectBluetooth(seat)
    if (prev === 'stackmat') onDisconnectStackmat(seat)
    setInputs((current) => ({ ...current, [seat]: next }))
    setSeatTested((current) => ({ ...current, [seat]: false }))
    setIsolationPassed(false)
  }

  const toggleIsolationTest = () => {
    const next = !isolationRunning
    setIsolationRunning(next)
    onSetIsolationCheck(next)
    if (!next && stackmatState.left.status === 'connected' && stackmatState.right.status === 'connected') {
      setIsolationPassed(true)
    }
  }

  const handleStart = () => {
    if (!canStart) return
    onSetIsolationCheck(false)
    onStartMatch({
      event,
      ...(event === 'cubennn' ? { eventOptions: { cubeSize } } : {}),
      players: {
        left: { name: normalizePlayerName(names.left), inputKind: inputs.left },
        right: { name: normalizePlayerName(names.right), inputKind: inputs.right },
      },
      targetWins: parsedWins,
      inspection: {
        enabled: inspectionEnabled,
        countDirection: settings.inspectionCountDirection,
        warning8s: settings.inspectionWarning8s,
        warning12s: settings.inspectionWarning12s,
      },
    })
  }

  return (
    <div className="mp-setup" data-testid="mp-setup">
      {recoverableDraft ? (
        <Alert className="mp-draft-banner" role="status" data-testid="mp-draft-banner">
          <div>
            <strong>Unfinished round found:</strong>{' '}
            {recoverableDraft.match.players.left.name} vs {recoverableDraft.match.players.right.name} (round draft saved).
            Running clocks are never resumed automatically.
          </div>
          <div className="mp-draft-actions">
            <Button type="button" className="button button-primary button-small" data-testid="mp-resume-draft" onClick={onResumeDraft}>
              Review draft
            </Button>
            <Button type="button" className="button button-secondary button-small" data-testid="mp-discard-draft" onClick={onDiscardDraft}>
              Dismiss
            </Button>
          </div>
        </Alert>
      ) : null}

      <section className="mp-setup-card" aria-labelledby="mp-match-options-heading">
        <div className="mp-setup-card-header">
          <h2 id="mp-match-options-heading">Match options</h2>
          <Button
            type="button"
            className="button button-secondary button-small"
            data-testid="mp-swap-seats"
            onClick={handleSwapSeats}
          >
            Swap seats
          </Button>
        </div>

        <div className="mp-options-grid">
          <label className="mp-field">
            <span className="mp-field-label">Event</span>
            <select
              className="mp-select"
              data-testid="mp-event-select"
              value={event}
              onChange={(e) => setEvent(e.target.value as PuzzleEvent)}
            >
              {EVENT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>

          {event === 'cubennn' ? (
            <label className="mp-field">
              <span className="mp-field-label">Cube size</span>
              <Input
                type="number"
                min={2}
                max={MAX_CUBE_SIZE}
                value={cubeSize}
                onChange={(e) => setCubeSize(Math.max(2, Math.min(MAX_CUBE_SIZE, Number(e.target.value) || 3)))}
              />
            </label>
          ) : null}

          <div className="mp-field">
            <span className="mp-field-label">First to</span>
            <div className="mp-target-wins">
              {[1, 3, 5].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  className={`button button-small ${targetWins === preset && parsedWins === preset ? 'button-primary' : 'button-secondary'}`}
                  data-testid={`mp-wins-${preset}`}
                  onClick={() => {
                    setTargetWins(preset)
                    setCustomWins(String(preset))
                  }}
                >
                  {preset}
                </Button>
              ))}
              <Input
                className="mp-wins-input"
                type="number"
                aria-label="Custom win target"
                data-testid="mp-wins-custom"
                min={MIN_TARGET_WINS}
                max={MAX_TARGET_WINS}
                value={customWins}
                onChange={(e) => {
                  setCustomWins(e.target.value)
                  const num = Number(e.target.value)
                  if (Number.isInteger(num) && num >= 1 && num <= 99) setTargetWins(num)
                }}
              />
            </div>
            {!winsValid ? (
              <span className="mp-inline-error">Choose a whole number from 1 to 99.</span>
            ) : null}
          </div>

          <label className="mp-inspection-toggle">
            <Checkbox
              id="mp-inspection-toggle"
              data-testid="mp-inspection-toggle"
              checked={inspectionEnabled}
              onCheckedChange={setInspectionEnabled}
            />
            <span>
              <strong>Shared inspection</strong>
              <small>Defaults to global Inspection setting ({settings.inspectionEnabled ? 'On' : 'Off'})</small>
            </span>
          </label>
        </div>
      </section>

      <div className="mp-seats-grid">
        {SEATS.map((seat) => {
          const kind = inputs[seat]
          const seatTitle = seat === 'left' ? 'Player 1 (Left)' : 'Player 2 (Right)'
          const status = seat === 'left' ? leftStatus : rightStatus
          const bt = btState[seat]
          const sm = stackmatState[seat]
          const boundCode = seat === 'left' ? settings.multiplayerStartKeys.left : settings.multiplayerStartKeys.right

          return (
            <section
              key={seat}
              className={`mp-seat-card is-${seat}`}
              aria-label={seatTitle}
              data-testid={`mp-seat-setup-${seat}`}
            >
              <div className="mp-seat-card-header">
                <h3>{seatTitle}</h3>
                <span className={`mp-status-badge ${status.ready ? 'is-ok' : 'is-pending'}`} data-testid={`mp-seat-status-${seat}`}>
                  {status.ready ? '✓ ' : '○ '}
                  {status.reason}
                </span>
              </div>

              <label className="mp-field">
                <span className="mp-field-label">Display name</span>
                <Input
                  data-testid={`mp-name-${seat}`}
                  value={names[seat]}
                  maxLength={40}
                  onChange={(e) => setNames((current) => ({ ...current, [seat]: e.target.value }))}
                />
              </label>

              <label className="mp-field">
                <span className="mp-field-label">Input source</span>
                <select
                  className="mp-select"
                  data-testid={`mp-source-${seat}`}
                  value={kind}
                  onChange={(e) => handleInputKindChange(seat, e.target.value as MatchInputKind)}
                >
                  {MATCH_INPUT_KINDS.map((option) => (
                    <option key={option} value={option}>{INPUT_LABELS[option]}</option>
                  ))}
                </select>
              </label>

              {kind === 'keyboard' ? (
                <div className="mp-source-panel">
                  <p>
                    Start key: <strong>{formatKeyCodeLabel(boundCode)}</strong> ({boundCode}) ·{' '}
                    Stop with any key: <strong>{settings.stopWithAnyKey ? 'On' : 'Off'}</strong>
                  </p>
                  <Button
                    type="button"
                    className="button button-secondary button-small"
                    data-testid={`mp-test-${seat}`}
                    onClick={() => setSeatTested((prev) => ({ ...prev, [seat]: true }))}
                  >
                    Test key below
                  </Button>
                </div>
              ) : null}

              {kind === 'manual' ? (
                <div className="mp-source-panel">
                  <p>Use an external stopwatch or timer and type the recorded result after each solve.</p>
                </div>
              ) : null}

              {kind === 'gan' ? (
                <div className="mp-source-panel">
                  <p>
                    {bt.status === 'connected'
                      ? `Connected to ${bt.name}. ${bt.verified ? 'Pad touch verified.' : 'Touch both pads on this timer to verify its seat.'}`
                      : bt.status === 'connecting'
                        ? 'Connecting to GAN timer…'
                        : bt.status === 'lost'
                          ? `Signal lost for ${bt.name}. Reconnecting…`
                          : 'Pick a separate GAN Halo or GAN Smart Timer for this seat.'}
                  </p>
                  {bt.problem ? <Alert className="mp-inline-error" role="alert">{bt.problem}</Alert> : null}
                  <div className="mp-source-actions">
                    {bt.status !== 'connected' ? (
                      <Button
                        type="button"
                        className="button button-primary button-small"
                        data-testid={`mp-bt-connect-${seat}`}
                        onClick={() => onConnectBluetooth(seat)}
                      >
                        Connect GAN timer
                      </Button>
                    ) : (
                      <>
                        <Button
                          type="button"
                          className="button button-secondary button-small"
                          data-testid={`mp-test-${seat}`}
                          onClick={() => onVerifyBluetooth(seat, true)}
                        >
                          {bt.verified ? 'Verified ✓' : 'Confirm pad test'}
                        </Button>
                        <Button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => onDisconnectBluetooth(seat)}
                        >
                          Disconnect
                        </Button>
                      </>
                    )}
                    {bt.status === 'gone' ? (
                      <Button type="button" className="button button-secondary button-small" onClick={() => onReconnectBluetooth(seat)}>
                        Reconnect
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      className="button button-secondary button-small"
                      data-testid={`mp-manual-fallback-${seat}`}
                      onClick={() => handleInputKindChange(seat, 'manual')}
                    >
                      Use manual instead
                    </Button>
                  </div>
                </div>
              ) : null}

              {kind === 'stackmat' ? (
                <div className="mp-source-panel">
                  <p>
                    G4/G5 data cable via a dedicated USB audio adapter (no passive splitters).
                    Audio is decoded locally and never recorded or played through speakers.
                  </p>
                  {audioDevices.length === 0 ? (
                    <Button
                      type="button"
                      className="button button-primary button-small"
                      data-testid={`mp-audio-permission-${seat}`}
                      onClick={onRequestAudioPermission}
                    >
                      Allow audio input access
                    </Button>
                  ) : (
                    <div className="mp-audio-select-row">
                      <select
                        className="mp-select"
                        aria-label={`${seatTitle} audio input`}
                        data-testid={`mp-audio-device-${seat}`}
                        value={selectedAudioIds[seat]}
                        onChange={(e) => setSelectedAudioIds((prev) => ({ ...prev, [seat]: e.target.value }))}
                      >
                        <option value="">Choose audio input…</option>
                        {audioDevices.map((dev) => (
                          <option
                            key={dev.deviceId}
                            value={dev.deviceId}
                            disabled={selectedAudioIds[otherSeat(seat)] === dev.deviceId && Boolean(dev.deviceId)}
                          >
                            {dev.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        className="button button-primary button-small"
                        disabled={!selectedAudioIds[seat]}
                        data-testid={`mp-stackmat-connect-${seat}`}
                        onClick={() => onConnectStackmat(seat, selectedAudioIds[seat])}
                      >
                        Connect
                      </Button>
                    </div>
                  )}
                  <div className="mp-signal-meta">
                    <span>Level: {(sm.quality.rms * 100).toFixed(1)}%</span>
                    <span>Frames: {sm.quality.validFrames}</span>
                    <span>Polarity: {sm.quality.polarity}</span>
                    <span>Model: {sm.quality.generation.toUpperCase()}</span>
                  </div>
                  {sm.problem ? <Alert className="mp-inline-error" role="alert">{sm.problem}</Alert> : null}
                  {audioPermissionError ? <Alert className="mp-inline-error" role="alert">{audioPermissionError}</Alert> : null}
                  <div className="mp-source-actions">
                    <Button
                      type="button"
                      className="button button-secondary button-small"
                      data-testid={`mp-test-${seat}`}
                      disabled={sm.status !== 'connected'}
                      onClick={() => setSeatTested((prev) => ({ ...prev, [seat]: true }))}
                    >
                      {sm.verified || seatTested[seat] ? 'Signal checked ✓' : 'Test signal'}
                    </Button>
                    <Button
                      type="button"
                      className="button button-secondary button-small"
                      data-testid={`mp-manual-fallback-${seat}`}
                      onClick={() => handleInputKindChange(seat, 'manual')}
                    >
                      Use manual instead
                    </Button>
                  </div>
                </div>
              ) : null}
            </section>
          )
        })}
      </div>

      {!namesValid ? (
        <Alert className="mp-inline-error" role="alert">
          Enter two distinct non-empty player names before starting.
        </Alert>
      ) : null}

      {anyStackmat && bothStackmat ? (
        <section className="mp-setup-card" aria-label="Dual StackMat isolation check">
          <h3>Dual StackMat isolation check</h3>
          <p className="settings-note">
            Test Player 1 alone, then Player 2 alone, then run this isolation check with both timers connected.
            If a passive splitter mirrors both inputs, the check blocks start until separate adapters are used.
          </p>
          <div className="mp-source-actions">
            <Button
              type="button"
              className="button button-secondary button-small"
              data-testid="mp-isolation-test"
              disabled={stackmatState.left.status !== 'connected' || stackmatState.right.status !== 'connected'}
              onClick={toggleIsolationTest}
            >
              {isolationRunning ? 'Finish isolation check' : isolationPassed ? 'Isolation passed ✓ (re-run)' : 'Start isolation check'}
            </Button>
            {isolationNeeded ? (
              <span className="mp-inline-note">Required before starting a dual-StackMat match.</span>
            ) : null}
          </div>
        </section>
      ) : null}

      {anyKeyboard ? (
        <section className="mp-setup-card" aria-labelledby="mp-keyboard-rehearsal-heading">
          <div className="mp-setup-card-header">
            <h3 id="mp-keyboard-rehearsal-heading">Keyboard controls &amp; rehearsal</h3>
            <Button
              type="button"
              className="button button-secondary button-small"
              data-testid="mp-open-key-settings"
              onClick={onOpenKeyboardSettings}
            >
              Change keys in Settings
            </Button>
          </div>
          <p className="settings-note">
            Test overlapping holds, staggered releases, and stopping while the other key stays down. Rehearsal never saves times.
            {rehearsalNote ? ` ${rehearsalNote}` : ''}
          </p>
          <KeyboardMap
            startKeys={settings.multiplayerStartKeys}
            stopWithAnyKey={settings.stopWithAnyKey}
            heldCodes={heldCodes}
            leftName={normalizePlayerName(names.left) || 'Player 1'}
            rightName={normalizePlayerName(names.right) || 'Player 2'}
          />
        </section>
      ) : null}

      <div className="mp-setup-footer">
        <Button
          type="button"
          className="button button-primary mp-start-button"
          data-testid="mp-start-match"
          disabled={!canStart}
          onClick={handleStart}
        >
          Start match
        </Button>
      </div>
    </div>
  )
}
