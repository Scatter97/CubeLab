import { useState } from 'react'
import { Alert, Button, ButtonGroup, Input, Table } from '@/components/ui/elements'
import { parseTypedTime, TYPED_TIME_ERRORS } from '../../lib/timeEntry'
import {
  deriveMatchScore,
  formatSeatRawTime,
  formatSeatScoredTime,
  scoreRound,
} from '../../lib/multiplayer/scoring'
import { matchCsvFileName, matchesCsv } from '../../lib/multiplayer/csv'
import { downloadFile } from '../../lib/downloadFile'
import { INSPECTION_PENALTY_LOCKED_REASON } from '../../lib/sessions'
import { lockedSeatInspectionPenalty, type LiveMatchState } from '../../lib/multiplayer/machine'
import { SEATS, type Seat, type SeatResult } from '../../lib/multiplayer/types'
import type { Penalty } from '../../types'

interface RoundReviewProps {
  live: LiveMatchState
  useMilliseconds: boolean
  onEditSeat: (
    seat: Seat,
    rawMs: number | null,
    penalty: Penalty,
    inspectionRuling: Penalty | null,
    options?: { note?: string; clearNeedsReview?: boolean },
  ) => void
  onCommit: () => void
  onNextRound: () => void
  onUndoLastRound: () => void
  onVoidRound: (reason: string) => void
  onRematch: () => void
  onOpenHistory: () => void
  onExit: () => void
}

export function RoundReview({
  live,
  useMilliseconds,
  onEditSeat,
  onCommit,
  onNextRound,
  onUndoLastRound,
  onVoidRound,
  onRematch,
  onOpenHistory,
  onExit,
}: RoundReviewProps) {
  const [editingSeat, setEditingSeat] = useState<Seat | null>(null)
  const [editText, setEditText] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [showVoidInput, setShowVoidInput] = useState(false)

  const inspectionEnabled = live.match.inspection.enabled
  const currentRoundScore = scoreRound(
    {
      state: 'review',
      seats: { left: live.lanes.left.result, right: live.lanes.right.result },
    },
    inspectionEnabled,
  )
  const matchScore = deriveMatchScore(live.match)
  const isCommitted = live.phase === 'committed'
  const isFinished = live.phase === 'finished'
  const canConfirm =
    (live.phase === 'review' || live.phase === 'interrupted') &&
    currentRoundScore.outcome !== 'unresolved' &&
    !live.commitPending

  const applyPenalty = (seat: Seat, nextPenalty: Penalty) => {
    const result = live.lanes[seat].result
    if (!result) return
    onEditSeat(seat, result.rawMs, nextPenalty, result.inspectionRuling, { clearNeedsReview: true })
  }

  const applyInspection = (seat: Seat, ruling: Penalty) => {
    const result = live.lanes[seat].result
    if (!result) return
    const nextPenalty: Penalty = ruling === 'dnf' ? 'dnf' : ruling === '+2' ? '+2' : result.penalty === 'dnf' && result.rawMs !== null ? 'none' : result.penalty === '+2' && result.inspectionRuling === '+2' ? 'none' : result.penalty
    onEditSeat(seat, result.rawMs, nextPenalty, ruling, { clearNeedsReview: true })
  }

  const beginEdit = (seat: Seat) => {
    const result = live.lanes[seat].result
    setEditingSeat(seat)
    setEditText(result?.rawMs !== null && result?.rawMs !== undefined ? formatSeatRawTime(result, true) : '')
    setEditError(null)
  }

  const saveEdit = (seat: Seat) => {
    const parsed = parseTypedTime(editText)
    if (!parsed.ok) {
      setEditError(TYPED_TIME_ERRORS[parsed.reason])
      return
    }
    const existing = live.lanes[seat].result
    onEditSeat(
      seat,
      parsed.rawMs,
      parsed.penalty,
      existing?.inspectionRuling ?? (inspectionEnabled ? 'none' : null),
      { clearNeedsReview: true, note: 'Corrected in round review' },
    )
    setEditingSeat(null)
    setEditError(null)
  }

  if (isFinished && matchScore.winner) {
    const winnerName = live.match.players[matchScore.winner].name
    return (
      <section className="mp-review-card mp-match-complete" data-testid="mp-match-complete">
        <span className="eyebrow">Match complete</span>
        <h2>{winnerName} wins {matchScore.left}–{matchScore.right}!</h2>
        <p className="settings-note">
          First to {live.match.targetWins} · {matchScore.committedRounds} scored rounds
          {matchScore.ties > 0 ? ` · ${matchScore.ties} ties` : ''}
          {matchScore.voids > 0 ? ` · ${matchScore.voids} voided` : ''}
        </p>

        <Table className="mp-rounds-table" aria-label="Completed match rounds">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{live.match.players.left.name}</th>
              <th scope="col">{live.match.players.right.name}</th>
              <th scope="col">Winner</th>
            </tr>
          </thead>
          <tbody>
            {live.match.rounds.map((round) => {
              const rScore = scoreRound(round, inspectionEnabled)
              const label =
                rScore.outcome === 'left'
                  ? live.match.players.left.name
                  : rScore.outcome === 'right'
                    ? live.match.players.right.name
                    : rScore.outcome === 'tie'
                      ? 'Tie (no point)'
                      : rScore.outcome === 'void'
                        ? 'Void'
                        : 'Unresolved'
              return (
                <tr key={round.id}>
                  <td>{round.ordinal}</td>
                  <td>{formatSeatScoredTime(round.seats.left)}</td>
                  <td>{formatSeatScoredTime(round.seats.right)}</td>
                  <td>{label}</td>
                </tr>
              )
            })}
          </tbody>
        </Table>

        <ButtonGroup className="mp-review-actions">
          {live.canUndoLastRound ? (
            <Button type="button" className="button button-secondary" data-testid="mp-undo-last-round" onClick={onUndoLastRound}>
              Undo winning round
            </Button>
          ) : null}
          <Button type="button" className="button button-primary" data-testid="mp-rematch" onClick={onRematch}>
            Rematch
          </Button>
          <Button type="button" className="button button-secondary" data-testid="mp-view-history" onClick={onOpenHistory}>
            History
          </Button>
          <Button
            type="button"
            className="button button-secondary"
            data-testid="mp-export-match-csv"
            onClick={() => downloadFile(matchesCsv([live.match]), matchCsvFileName(`${live.match.players.left.name}-vs-${live.match.players.right.name}`), 'text/csv;charset=utf-8')}
          >
            Export CSV
          </Button>
          <Button type="button" className="button button-secondary" onClick={onExit}>
            Exit
          </Button>
        </ButtonGroup>
      </section>
    )
  }

  const proposedWinnerLabel =
    currentRoundScore.outcome === 'left'
      ? `${live.match.players.left.name} wins this round`
      : currentRoundScore.outcome === 'right'
        ? `${live.match.players.right.name} wins this round`
        : currentRoundScore.outcome === 'tie'
          ? 'Tie — no point awarded'
          : 'Resolve both seats before confirming'

  return (
    <section className="mp-review-card" data-testid="mp-round-review">
      <div className="mp-review-header">
        <div>
          <span className="eyebrow">Round {live.ordinal} review</span>
          <h2 data-testid="mp-proposed-winner">{proposedWinnerLabel}</h2>
        </div>
        <span className="mp-precision-note">{currentRoundScore.precisionLabel}</span>
      </div>

      <div className="mp-review-seats">
        {SEATS.map((seat) => {
          const result: SeatResult | null = live.lanes[seat].result
          const name = live.match.players[seat].name
          const penaltyLocked = lockedSeatInspectionPenalty(result) !== null
          return (
            <div key={seat} className={`mp-review-seat is-${seat}`} data-testid={`mp-review-seat-${seat}`}>
              <div className="mp-review-seat-top">
                <strong>{name}</strong>
                <span className="mp-source-badge">{result?.source ?? live.match.players[seat].inputKind}</span>
              </div>
              <div className="mp-review-times">
                <span className="mp-review-scored" data-testid={`mp-review-scored-${seat}`}>
                  {formatSeatScoredTime(result)}
                </span>
                <span className="mp-review-raw">
                  Raw: {formatSeatRawTime(result, useMilliseconds)}
                </span>
              </div>
              {result?.originalReading ? (
                <p className="mp-original-reading">
                  Original reading: {formatSeatRawTime(
                    { ...result.originalReading, manualOverride: false, originalReading: null },
                    true,
                  )} ({result.originalReading.penalty})
                </p>
              ) : null}
              {result?.needsReview ? (
                <Alert className="mp-inline-error" role="alert">
                  {result.note ?? 'Review required before confirming.'}
                </Alert>
              ) : null}

              {!isCommitted && result ? (
                <div className="mp-review-controls">
                  <div className="mp-penalty-buttons" role="group" aria-label={`Penalty for ${name}`}>
                    <Button
                      type="button"
                      className={`button button-small ${result.penalty === 'none' ? 'button-primary' : 'button-secondary'}`}
                      disabled={result.rawMs === null || penaltyLocked}
                      title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
                      onClick={() => applyPenalty(seat, 'none')}
                    >
                      OK
                    </Button>
                    <Button
                      type="button"
                      className={`button button-small ${result.penalty === '+2' ? 'button-primary' : 'button-secondary'}`}
                      disabled={result.rawMs === null || penaltyLocked}
                      title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
                      onClick={() => applyPenalty(seat, '+2')}
                    >
                      +2
                    </Button>
                    <Button
                      type="button"
                      className={`button button-small ${result.penalty === 'dnf' ? 'button-danger' : 'button-secondary'}`}
                      disabled={penaltyLocked}
                      title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
                      onClick={() => applyPenalty(seat, 'dnf')}
                    >
                      DNF
                    </Button>
                    <Button
                      type="button"
                      className="button button-secondary button-small"
                      data-testid={`mp-edit-seat-${seat}`}
                      onClick={() => beginEdit(seat)}
                    >
                      Correct time
                    </Button>
                  </div>

                  {inspectionEnabled ? (
                    <div className="mp-penalty-buttons" role="group" aria-label={`Inspection ruling for ${name}`}>
                      <span className="mp-ruling-label">Inspection:</span>
                      {(['none', '+2', 'dnf'] as const).map((ruling) => (
                        <Button
                          key={ruling}
                          type="button"
                          className={`button button-small ${result.inspectionRuling === ruling ? 'button-primary' : 'button-secondary'}`}
                          aria-pressed={result.inspectionRuling === ruling}
                          disabled={penaltyLocked}
                          title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
                          onClick={() => applyInspection(seat, ruling)}
                        >
                          {ruling === 'none' ? 'OK' : ruling === '+2' ? '+2' : 'DNF'}
                        </Button>
                      ))}
                    </div>
                  ) : null}

                  {editingSeat === seat ? (
                    <div className="mp-edit-inline">
                      <Input
                        value={editText}
                        data-testid={`mp-edit-input-${seat}`}
                        placeholder="12.34, 12.34+, DNF(12.34)"
                        onChange={(e) => {
                          setEditText(e.target.value)
                          setEditError(null)
                        }}
                      />
                      <Button type="button" className="button button-primary button-small" onClick={() => saveEdit(seat)}>
                        Save
                      </Button>
                      <Button type="button" className="button button-secondary button-small" onClick={() => setEditingSeat(null)}>
                        Cancel
                      </Button>
                      {editError ? <span className="mp-inline-error">{editError}</span> : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      {live.commitError ? (
        <Alert className="mp-inline-error" role="alert" data-testid="mp-commit-error">
          {live.commitError}
        </Alert>
      ) : null}

      <div className="mp-review-footer">
        {!isCommitted ? (
          <>
            <Button
              type="button"
              className="button button-primary"
              data-testid="mp-confirm-round"
              disabled={!canConfirm}
              onClick={onCommit}
            >
              {live.commitPending ? 'Saving…' : live.commitError ? 'Retry save round' : 'Confirm round'}
            </Button>
            {showVoidInput ? (
              <div className="mp-void-inline">
                <Input
                  value={voidReason}
                  placeholder="Reason (optional)"
                  onChange={(e) => setVoidReason(e.target.value)}
                />
                <Button
                  type="button"
                  className="button button-danger button-small"
                  data-testid="mp-void-confirm"
                  onClick={() => {
                    onVoidRound(voidReason)
                    setShowVoidInput(false)
                    setVoidReason('')
                  }}
                >
                  Void round
                </Button>
                <Button type="button" className="button button-secondary button-small" onClick={() => setShowVoidInput(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                className="button button-secondary"
                data-testid="mp-void-round"
                onClick={() => setShowVoidInput(true)}
              >
                Void &amp; replace round
              </Button>
            )}
          </>
        ) : (
          <>
            <Button
              type="button"
              className="button button-primary"
              data-testid="mp-next-round"
              onClick={onNextRound}
            >
              Next round
            </Button>
            {live.canUndoLastRound ? (
              <Button
                type="button"
                className="button button-secondary"
                data-testid="mp-undo-last-round"
                onClick={onUndoLastRound}
              >
                Undo last round
              </Button>
            ) : null}
          </>
        )}
      </div>
    </section>
  )
}
