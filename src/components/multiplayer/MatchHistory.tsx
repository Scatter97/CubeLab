import { useMemo, useState } from 'react'
import { Alert, Button, Input, Table } from '@/components/ui/elements'
import { HoldToConfirmButton } from '../HoldToConfirmButton'
import { downloadFile } from '../../lib/downloadFile'
import { getEventLabel } from '../../lib/events'
import { parseTypedTime, TYPED_TIME_ERRORS } from '../../lib/timeEntry'
import { matchCsvFileName, matchesCsv } from '../../lib/multiplayer/csv'
import {
  deriveMatchScore,
  formatSeatRawTime,
  formatSeatScoredTime,
  previewRoundCorrection,
  scoreRound,
  type CorrectionReviewImpact,
} from '../../lib/multiplayer/scoring'
import type { MatchRecord, Seat, SeatResult } from '../../lib/multiplayer/types'

interface MatchHistoryProps {
  matches: readonly MatchRecord[]
  useMilliseconds: boolean
  onCorrectRound: (matchId: string, roundId: string, seat: Seat, nextResult: SeatResult, reason?: string) => Promise<boolean>
  onDeleteMatch: (matchId: string) => Promise<void>
}

export function MatchHistory({
  matches,
  useMilliseconds,
  onCorrectRound,
  onDeleteMatch,
}: MatchHistoryProps) {
  const [playerFilter, setPlayerFilter] = useState('')
  const [eventFilter, setEventFilter] = useState('all')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ matchId: string; roundId: string; seat: Seat } | null>(null)
  const [editText, setEditText] = useState('')
  const [editReason, setEditReason] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [impact, setImpact] = useState<{ impact: CorrectionReviewImpact; nextResult: SeatResult } | null>(null)

  const events = useMemo(
    () => [...new Set(matches.map((m) => m.event))].sort(),
    [matches],
  )

  const filtered = useMemo(() => {
    const query = playerFilter.trim().toLowerCase()
    return matches.filter((match) => {
      if (eventFilter !== 'all' && match.event !== eventFilter) return false
      if (!query) return true
      return (
        match.players.left.name.toLowerCase().includes(query) ||
        match.players.right.name.toLowerCase().includes(query)
      )
    })
  }, [eventFilter, matches, playerFilter])

  const previewCorrection = (match: MatchRecord) => {
    if (!editing) return
    const round = match.rounds.find((r) => r.id === editing.roundId)
    const existing = round?.seats[editing.seat]
    if (!round || !existing) return
    const parsed = parseTypedTime(editText)
    if (!parsed.ok) {
      setEditError(TYPED_TIME_ERRORS[parsed.reason])
      return
    }
    const nextResult: SeatResult = {
      ...existing,
      rawMs: parsed.rawMs,
      penalty: parsed.penalty,
      originalReading: existing.originalReading ?? {
        source: existing.source,
        rawMs: existing.rawMs,
        penalty: existing.penalty,
        inspectionRuling: existing.inspectionRuling,
      },
      manualOverride: true,
    }
    const computed = previewRoundCorrection(match, editing.roundId, editing.seat, nextResult)
    if (!computed) return
    setEditError(null)
    setImpact({ impact: computed, nextResult })
  }

  const confirmCorrection = async (match: MatchRecord) => {
    if (!editing || !impact) return
    const ok = await onCorrectRound(match.id, editing.roundId, editing.seat, impact.nextResult, editReason.trim() || undefined)
    if (ok) {
      setEditing(null)
      setImpact(null)
      setEditText('')
      setEditReason('')
    }
  }

  return (
    <section className="mp-history" data-testid="mp-history">
      <div className="mp-history-toolbar">
        <Input
          placeholder="Filter by player name"
          aria-label="Filter match history by player name"
          data-testid="mp-history-player-filter"
          value={playerFilter}
          onChange={(e) => setPlayerFilter(e.target.value)}
        />
        <select
          className="mp-select"
          aria-label="Filter match history by event"
          data-testid="mp-history-event-filter"
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
        >
          <option value="all">All events</option>
          {events.map((event) => (
            <option key={event} value={event}>{getEventLabel(event)}</option>
          ))}
        </select>
        <Button
          type="button"
          className="button button-secondary button-small"
          disabled={filtered.length === 0}
          data-testid="mp-history-export-all"
          onClick={() => downloadFile(matchesCsv(filtered), matchCsvFileName('local-matches'), 'text/csv;charset=utf-8')}
        >
          Export CSV
        </Button>
      </div>

      {filtered.length === 0 ? (
        <p className="settings-note" data-testid="mp-history-empty">No local matches recorded yet.</p>
      ) : (
        <ul className="mp-history-list">
          {filtered.map((match) => {
            const score = deriveMatchScore(match)
            const expanded = expandedId === match.id
            const winnerLabel = score.winner ? match.players[score.winner].name : 'In progress'
            return (
              <li key={match.id} className="mp-history-item" data-testid={`mp-history-item-${match.id}`}>
                <div className="mp-history-row">
                  <div>
                    <strong>
                      {match.players.left.name} vs {match.players.right.name}
                    </strong>
                    <span className="mp-history-meta">
                      {getEventLabel(match.event)} · {score.left}–{score.right} (first to {match.targetWins}) · {winnerLabel} · {new Date(match.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mp-history-actions">
                    <Button
                      type="button"
                      className="button button-secondary button-small"
                      aria-expanded={expanded}
                      onClick={() => setExpandedId(expanded ? null : match.id)}
                    >
                      {expanded ? 'Hide rounds' : 'View rounds'}
                    </Button>
                    <Button
                      type="button"
                      className="button button-secondary button-small"
                      onClick={() => downloadFile(matchesCsv([match]), matchCsvFileName(`${match.players.left.name}-vs-${match.players.right.name}`), 'text/csv;charset=utf-8')}
                    >
                      CSV
                    </Button>
                    <HoldToConfirmButton
                      className="button button-danger button-small"
                      data-testid={`mp-delete-match-${match.id}`}
                      onConfirm={() => void onDeleteMatch(match.id)}
                    >
                      Hold to delete
                    </HoldToConfirmButton>
                  </div>
                </div>

                {expanded ? (
                  <div className="mp-history-detail">
                    <Table className="mp-rounds-table">
                      <thead>
                        <tr>
                          <th scope="col">#</th>
                          <th scope="col">{match.players.left.name}</th>
                          <th scope="col">{match.players.right.name}</th>
                          <th scope="col">Scramble</th>
                          <th scope="col">Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {match.rounds.map((round) => {
                          const rScore = scoreRound(round, match.inspection.enabled)
                          return (
                            <tr key={round.id}>
                              <td>{round.ordinal}</td>
                              <td>
                                {formatSeatScoredTime(round.seats.left)}
                                <small className="mp-raw-sub"> ({formatSeatRawTime(round.seats.left, useMilliseconds)})</small>
                              </td>
                              <td>
                                {formatSeatScoredTime(round.seats.right)}
                                <small className="mp-raw-sub"> ({formatSeatRawTime(round.seats.right, useMilliseconds)})</small>
                              </td>
                              <td className="mp-history-scramble">{round.scramble}</td>
                              <td>
                                {rScore.outcome !== 'void' ? (
                                  <div className="mp-edit-links">
                                    <Button
                                      type="button"
                                      className="button button-secondary button-small"
                                      onClick={() => {
                                        setEditing({ matchId: match.id, roundId: round.id, seat: 'left' })
                                        setEditText(formatSeatRawTime(round.seats.left, true))
                                        setImpact(null)
                                      }}
                                    >
                                      P1
                                    </Button>
                                    <Button
                                      type="button"
                                      className="button button-secondary button-small"
                                      onClick={() => {
                                        setEditing({ matchId: match.id, roundId: round.id, seat: 'right' })
                                        setEditText(formatSeatRawTime(round.seats.right, true))
                                        setImpact(null)
                                      }}
                                    >
                                      P2
                                    </Button>
                                  </div>
                                ) : 'Void'}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </Table>

                    {editing?.matchId === match.id ? (
                      <div className="mp-correction-box">
                        <h4>Correct round ({editing.seat === 'left' ? match.players.left.name : match.players.right.name})</h4>
                        <div className="mp-manual-row">
                          <Input
                            value={editText}
                            placeholder="12.34, 12.34+, DNF(12.34)"
                            onChange={(e) => {
                              setEditText(e.target.value)
                              setImpact(null)
                            }}
                          />
                          <Input
                            value={editReason}
                            placeholder="Reason (optional)"
                            onChange={(e) => setEditReason(e.target.value)}
                          />
                          <Button type="button" className="button button-secondary button-small" onClick={() => previewCorrection(match)}>
                            Review impact
                          </Button>
                          <Button
                            type="button"
                            className="button button-secondary button-small"
                            onClick={() => {
                              setEditing(null)
                              setImpact(null)
                              setEditError(null)
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                        {editError ? <Alert className="mp-inline-error" role="alert">{editError}</Alert> : null}
                        {impact ? (
                          <div className="mp-impact-preview">
                            <p>
                              Score: {impact.impact.previousScore.left}–{impact.impact.previousScore.right} →{' '}
                              <strong>{impact.impact.nextScore.left}–{impact.impact.nextScore.right}</strong>.{' '}
                              Affected rounds: {impact.impact.affectedRoundIds.length}.{' '}
                              {impact.impact.winnerChanged ? <strong>This change alters the match winner.</strong> : 'Match winner unchanged.'}
                            </p>
                            <Button
                              type="button"
                              className="button button-primary button-small"
                              onClick={() => void confirmCorrection(match)}
                            >
                              Apply correction
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
