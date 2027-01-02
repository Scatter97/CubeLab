import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button } from '@/components/ui/elements'
import { getEventLabel } from '../../lib/events'
import { useLocalMatch } from '../../hooks/useLocalMatch'
import { useMatchInputs } from '../../hooks/useMatchInputs'
import { canStartCountdown } from '../../lib/multiplayer/machine'
import { deriveMatchScore } from '../../lib/multiplayer/scoring'
import { SEATS, type MatchInputKind, type MatchesData, type Seat } from '../../lib/multiplayer/types'
import type { Settings } from '../../types'
import { MatchHistory } from './MatchHistory'
import { MatchSetup } from './MatchSetup'
import { PlayerLane } from './PlayerLane'
import { RoundReview } from './RoundReview'

interface LocalMatchPageProps {
  matchesData: MatchesData
  onMatchesChange: (next: MatchesData) => void
  settings: Settings
  onOpenKeyboardSettings: () => void
  onNotify: (message: string, undo?: () => void) => void
  onExit: () => void
  onMatchLockChange?: (locked: boolean) => void
  handoffDevice?: { seat: Seat; device: BluetoothDevice } | null
  onHandoffConsumed?: () => void
}

export function LocalMatchPage({
  matchesData,
  onMatchesChange,
  settings,
  onOpenKeyboardSettings,
  onNotify,
  onExit,
  onMatchLockChange,
  handoffDevice,
  onHandoffConsumed,
}: LocalMatchPageProps) {
  const [tab, setTab] = useState<'match' | 'history'>('match')
  const [announcement, setAnnouncement] = useState('')
  const [rehearsalNote, setRehearsalNote] = useState<string | null>(null)
  const [confirmExit, setConfirmExit] = useState(false)
  const [initialSeatInputs, setInitialSeatInputs] = useState<Partial<Record<Seat, MatchInputKind>> | undefined>(
    handoffDevice ? { [handoffDevice.seat]: 'gan' } : undefined,
  )
  const handoffDoneRef = useRef(false)

  const announce = useCallback((message: string) => {
    setAnnouncement(message)
  }, [])

  const match = useLocalMatch({
    matchesData,
    onMatchesChange,
    settings,
    announce,
    onMatchLockChange,
  })

  const live = match.live
  const raceSurfaceActive = live !== null && (
    live.phase === 'scrambling' ||
    live.phase === 'countdown' ||
    live.phase === 'inspection' ||
    live.phase === 'active'
  )

  const inputs = useMatchInputs({
    active: tab === 'match',
    liveRef: match.liveRef,
    raceSurfaceActive,
    seatInputs: live
      ? { left: live.match.players.left.inputKind, right: live.match.players.right.inputKind }
      : { left: 'keyboard', right: 'keyboard' },
    startKeys: live?.settings.startKeys ?? settings.multiplayerStartKeys,
    stopWithAnyKey: live?.settings.stopWithAnyKey ?? settings.stopWithAnyKey,
    dispatch: match.dispatch,
    onEscapeInterrupt: () => {
      match.dispatch({ type: 'interrupt', reason: 'Interrupted with Escape.', at: performance.now() })
    },
    onKeyboardRehearsal: ({ code, seat, kind, held }) => {
      if (kind === 'down') {
        const owner = seat === 'left' ? 'P1' : seat === 'right' ? 'P2' : 'other'
        setRehearsalNote(`Last key: ${code} (${owner}) · Held: ${held.length}`)
      }
    },
  })

  // Consume optional solo GAN Bluetooth handoff once.
  useEffect(() => {
    if (!handoffDevice || handoffDoneRef.current) return
    handoffDoneRef.current = true
    setInitialSeatInputs({ [handoffDevice.seat]: 'gan' })
    void inputs.adoptSoloBluetooth(handoffDevice.seat, handoffDevice.device).then(() => {
      onHandoffConsumed?.()
    })
  }, [handoffDevice, inputs, onHandoffConsumed])

  // Auto-start countdown once both players are ready and scramble is ready.
  useEffect(() => {
    if (!live || live.phase !== 'scrambling') return
    if (canStartCountdown(live)) {
      inputs.resetStackmatAttempts()
      match.startCountdown()
    }
  }, [inputs, live, match])

  // Warn before unloading tab while an unsaved round is in progress.
  useEffect(() => {
    if (!match.hasUnsavedRound) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [match.hasUnsavedRound])

  const requestExit = () => {
    if (match.hasUnsavedRound) {
      setConfirmExit(true)
      return
    }
    match.exitActiveMatch()
    onExit()
  }

  const recoverableDraft = (() => {
    if (!matchesData.draft) return null
    const draftMatch = matchesData.matches.find((m) => m.id === matchesData.draft!.matchId)
    if (!draftMatch) return null
    return { match: draftMatch, scramble: matchesData.draft.scramble }
  })()

  const score = live ? deriveMatchScore(live.match) : null
  const roundActive = live !== null && (
    live.phase === 'countdown' ||
    live.phase === 'inspection' ||
    live.phase === 'active' ||
    live.phase === 'review' ||
    live.phase === 'interrupted'
  )
  const otherAutoRunningFor = (seat: Seat) => {
    if (!live) return false
    const other: Seat = seat === 'left' ? 'right' : 'left'
    return live.match.players[other].inputKind !== 'manual' && live.lanes[other].phase === 'running'
  }

  return (
    <main className="mp-workspace" data-testid="local-match-page" aria-label="Local multiplayer match">
      <div className="sr-only" role="status" aria-live="polite" data-testid="mp-live-region">
        {announcement}
      </div>

      <header className="mp-header">
        <div className="mp-header-brand">
          <span className="eyebrow">CubeLab · Two players</span>
          <h1>Local match</h1>
        </div>
        <nav className="mp-tabs" aria-label="Local match views">
          <Button
            type="button"
            className={`button button-small ${tab === 'match' ? 'button-primary' : 'button-secondary'}`}
            aria-current={tab === 'match' ? 'page' : undefined}
            data-testid="mp-tab-match"
            onClick={() => setTab('match')}
          >
            Match
          </Button>
          <Button
            type="button"
            className={`button button-small ${tab === 'history' ? 'button-primary' : 'button-secondary'}`}
            aria-current={tab === 'history' ? 'page' : undefined}
            data-testid="mp-tab-history"
            onClick={() => setTab('history')}
          >
            History ({matchesData.matches.length})
          </Button>
        </nav>
        <Button
          type="button"
          className="button button-secondary button-small"
          data-testid="mp-exit"
          onClick={requestExit}
        >
          Exit to Timer
        </Button>
      </header>

      {match.writerBlocked ? (
        <Alert className="mp-inline-error" role="alert" data-testid="mp-writer-blocked">
          {match.writerBlocked}
        </Alert>
      ) : null}

      {confirmExit ? (
        <Alert className="mp-exit-warning" role="alertdialog" aria-label="Unsaved round warning">
          <span>You have an active or unconfirmed round. Leaving now keeps any saved draft, but will interrupt timing.</span>
          <div className="mp-draft-actions">
            <Button type="button" className="button button-secondary button-small" onClick={() => setConfirmExit(false)}>
              Stay in match
            </Button>
            <Button
              type="button"
              className="button button-danger button-small"
              data-testid="mp-confirm-exit"
              onClick={() => {
                setConfirmExit(false)
                match.exitActiveMatch()
                onExit()
              }}
            >
              Exit anyway
            </Button>
          </div>
        </Alert>
      ) : null}

      {tab === 'history' ? (
        <MatchHistory
          matches={matchesData.matches}
          useMilliseconds={settings.useMilliseconds}
          onCorrectRound={match.applyPostMatchCorrection}
          onDeleteMatch={async (matchId) => {
            const removed = await match.deleteMatch(matchId)
            if (removed) {
              onNotify('Match deleted', () => {
                void match.restoreDeletedMatch(removed)
              })
            }
          }}
        />
      ) : !live ? (
        <MatchSetup
          settings={settings}
          btState={inputs.btState}
          stackmatState={inputs.stackmatState}
          audioDevices={inputs.audioDevices}
          audioPermissionError={inputs.audioPermissionError}
          heldCodes={inputs.heldCodes}
          rehearsalNote={rehearsalNote}
          recoverableDraft={recoverableDraft}
          initialSeatInputs={initialSeatInputs}
          onResumeDraft={() => {
            if (!recoverableDraft) return
            const snap = inputs.getSeatConnectionSnapshot({
              left: recoverableDraft.match.players.left.inputKind,
              right: recoverableDraft.match.players.right.inputKind,
            })
            void match.resumeDraftMatch(
              recoverableDraft.match,
              matchesData.draft,
              snap.connected,
              snap.generations,
            )
          }}
          onDiscardDraft={() => {
            const next: MatchesData = { ...matchesData, draft: null }
            onMatchesChange(next)
          }}
          onConnectBluetooth={(seat) => void inputs.connectBluetooth(seat)}
          onReconnectBluetooth={(seat) => void inputs.reconnectBluetooth(seat)}
          onDisconnectBluetooth={inputs.disconnectBluetooth}
          onVerifyBluetooth={inputs.verifyBluetooth}
          onRequestAudioPermission={() => void inputs.requestAudioPermission()}
          onConnectStackmat={(seat, deviceId) => void inputs.connectStackmat(seat, deviceId)}
          onDisconnectStackmat={inputs.disconnectStackmat}
          onSetIsolationCheck={inputs.setStackmatIsolationCheck}
          onSwapHardwareSeats={inputs.swapHardwareSeats}
          onOpenKeyboardSettings={onOpenKeyboardSettings}
          onStartMatch={(config) => {
            const snap = inputs.getSeatConnectionSnapshot({
              left: config.players.left.inputKind,
              right: config.players.right.inputKind,
            })
            void match.startNewMatch(config, snap.connected, snap.generations)
          }}
        />
      ) : (
        <div className="mp-race-view" data-testid="mp-race-view" data-phase={live.phase}>
          <section className="mp-scoreboard" aria-label="Match score and scramble">
            <div className="mp-score-line">
              <div className="mp-score-player is-left">
                <span>{live.match.players.left.name}</span>
                <strong data-testid="mp-score-left">{score?.left ?? 0}</strong>
              </div>
              <div className="mp-score-center">
                <span>{getEventLabel(live.match.event)} · Round {live.ordinal}</span>
                <small>First to {live.match.targetWins}{live.match.inspection.enabled ? ' · Inspection on' : ' · No inspection'}</small>
              </div>
              <div className="mp-score-player is-right">
                <strong data-testid="mp-score-right">{score?.right ?? 0}</strong>
                <span>{live.match.players.right.name}</span>
              </div>
            </div>

            <div className="mp-scramble-box" data-testid="mp-scramble-box">
              {live.scrambleError ? (
                <div className="mp-scramble-error">
                  <span>{live.scrambleError}</span>
                  <Button type="button" className="button button-secondary button-small" onClick={match.retryScramble}>
                    Retry scramble
                  </Button>
                </div>
              ) : live.scramble ? (
                <p className="mp-scramble-text" data-testid="mp-scramble-text">{live.scramble}</p>
              ) : (
                <p className="mp-scramble-loading">Generating scramble…</p>
              )}
            </div>

            {live.phase === 'countdown' && match.display.countdown !== null ? (
              <div className="mp-countdown-overlay" data-testid="mp-countdown" aria-live="off">
                {match.display.countdown}
              </div>
            ) : null}

            {live.falseStartSeat ? (
              <Alert className="mp-inline-error" role="alert" data-testid="mp-false-start">
                Early start by {live.match.players[live.falseStartSeat].name}. Countdown cancelled — reset controls and confirm ready.
              </Alert>
            ) : null}
          </section>

          <div className="mp-lanes-grid">
            {SEATS.map((seat) => (
              <PlayerLane
                key={seat}
                seat={seat}
                name={live.match.players[seat].name}
                inputKind={live.match.players[seat].inputKind}
                lane={live.lanes[seat]}
                elapsedMs={match.display.laneElapsedMs[seat]}
                inspectionEnabled={live.match.inspection.enabled}
                inspectionElapsedMs={match.display.inspectionElapsedMs}
                inspectionDirection={live.match.inspection.countDirection}
                startKeys={live.settings.startKeys}
                stopWithAnyKey={live.settings.stopWithAnyKey}
                useMilliseconds={settings.useMilliseconds}
                roundActive={roundActive}
                otherAutoRunning={otherAutoRunningFor(seat)}
                onReadyAck={(ready) => match.dispatch({ type: 'set-ready', seat, ready })}
                onManualSubmit={(rawMs, penalty, inspectionRuling) =>
                  match.submitManualResult(seat, rawMs, penalty, inspectionRuling)}
                onMarkNeedsReviewDnf={() =>
                  match.editReviewSeat(seat, null, 'dnf', live.match.inspection.enabled ? 'dnf' : null, {
                    clearNeedsReview: true,
                    note: 'Marked DNF after interruption',
                  })}
                onReconnect={
                  live.match.players[seat].inputKind === 'gan'
                    ? () => void inputs.reconnectBluetooth(seat)
                    : undefined
                }
              />
            ))}
          </div>

          {live.phase === 'review' || live.phase === 'interrupted' || live.phase === 'committed' || live.phase === 'finished' ? (
            <RoundReview
              live={live}
              useMilliseconds={settings.useMilliseconds}
              onEditSeat={match.editReviewSeat}
              onCommit={() => void match.commitRound()}
              onNextRound={match.advanceToNextRound}
              onUndoLastRound={() => void match.undoLastRound()}
              onVoidRound={(reason) => void match.voidCurrentRound(reason)}
              onRematch={() => {
                const snap = inputs.getSeatConnectionSnapshot({
                  left: live.match.players.left.inputKind,
                  right: live.match.players.right.inputKind,
                })
                void match.rematch(snap.connected, snap.generations)
              }}
              onOpenHistory={() => setTab('history')}
              onExit={() => {
                match.exitActiveMatch()
                onExit()
              }}
            />
          ) : null}

          <div className="mp-race-controls">
            {live.phase === 'scrambling' && live.canUndoLastRound ? (
              <Button type="button" className="button button-secondary button-small" onClick={() => void match.undoLastRound()}>
                Undo last round
              </Button>
            ) : null}
            {live.phase === 'countdown' || live.phase === 'inspection' || live.phase === 'active' ? (
              <Button
                type="button"
                className="button button-secondary button-small"
                data-testid="mp-interrupt-round"
                onClick={() => match.dispatch({ type: 'interrupt', reason: 'Interrupted by players.', at: performance.now() })}
              >
                Interrupt round
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </main>
  )
}

export default LocalMatchPage
