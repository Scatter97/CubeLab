import type { Penalty } from '../../types'
import { isDateTimestamp } from '../dates'
import { getEventLabel } from '../events'
import { localDate, safeFileName } from '../sessionCsv'
import { deriveMatchScore, effectiveSeatTimeMs, scoreRound } from './scoring'
import type { MatchRecord, SeatResult } from './types'

const BYTE_ORDER_MARK = '\uFEFF'

/** RFC-4180 cell quoting for commas, quotes and line breaks. */
function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

/** Prevents spreadsheet formula execution for user-entered names, notes or scrambles. */
function safeText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

function formatSeconds(ms: number, digits: 2 | 3): string {
  const unit = digits === 2 ? 10 : 1
  return ((Math.floor(ms / unit) * unit) / 1_000).toFixed(digits)
}

const pad = (value: number) => String(value).padStart(2, '0')

function localDateTime(timestamp: number | null): string {
  if (timestamp === null || !isDateTimestamp(timestamp)) return ''
  const date = new Date(timestamp)
  return `${localDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

const PENALTY_LABEL: Record<Penalty, string> = {
  none: '',
  '+2': '+2',
  dnf: 'DNF',
}

function rawCell(result: SeatResult | null): string {
  if (!result || result.rawMs === null) return ''
  return formatSeconds(result.rawMs, 3)
}

function scoredCell(result: SeatResult | null): string {
  if (!result) return ''
  if (result.penalty === 'dnf') return 'DNF'
  const ms = effectiveSeatTimeMs(result)
  if (ms === null) return ''
  return formatSeconds(ms, 2)
}

function originalCell(result: SeatResult | null): string {
  if (!result?.originalReading) return ''
  if (result.originalReading.rawMs === null) {
    return result.originalReading.penalty === 'dnf' ? 'DNF' : ''
  }
  return formatSeconds(result.originalReading.rawMs, 3)
}

export function matchesCsv(matches: readonly MatchRecord[]): string {
  const header = [
    'Match ID',
    'Match Date',
    'Event',
    'Target Wins',
    'Match Status',
    'Match Winner',
    'Player 1',
    'Player 2',
    'Round',
    'Round State',
    'Confirmed At',
    'Scramble',
    'P1 Source',
    'P1 Raw (s)',
    'P1 Penalty',
    'P1 Inspection',
    'P1 Scored (s)',
    'P1 Corrected',
    'P1 Original Raw (s)',
    'P1 Note',
    'P2 Source',
    'P2 Raw (s)',
    'P2 Penalty',
    'P2 Inspection',
    'P2 Scored (s)',
    'P2 Corrected',
    'P2 Original Raw (s)',
    'P2 Note',
    'Round Winner',
    'Score P1',
    'Score P2',
  ]

  const rows: string[][] = []
  for (const match of matches) {
    const summary = deriveMatchScore(match)
    const winnerName =
      summary.winner === 'left'
        ? match.players.left.name
        : summary.winner === 'right'
          ? match.players.right.name
          : ''
    let runningLeft = 0
    let runningRight = 0
    for (const round of match.rounds) {
      const scored = scoreRound(round, match.inspection.enabled)
      if (round.state === 'committed') {
        if (scored.outcome === 'left') runningLeft += 1
        else if (scored.outcome === 'right') runningRight += 1
      }
      const roundWinnerLabel =
        round.state === 'void'
          ? 'Void'
          : scored.outcome === 'left'
            ? match.players.left.name
            : scored.outcome === 'right'
              ? match.players.right.name
              : scored.outcome === 'tie'
                ? 'Tie'
                : 'Unresolved'
      const left = round.seats.left
      const right = round.seats.right
      rows.push([
        safeText(match.id),
        localDateTime(match.createdAt),
        safeText(getEventLabel(match.event)),
        String(match.targetWins),
        match.status,
        safeText(winnerName),
        safeText(match.players.left.name),
        safeText(match.players.right.name),
        String(round.ordinal),
        round.state,
        localDateTime(round.confirmedAt),
        safeText(round.scramble),
        left?.source ?? '',
        rawCell(left),
        left ? PENALTY_LABEL[left.penalty] : '',
        left?.inspectionRuling ? PENALTY_LABEL[left.inspectionRuling] || 'OK' : '',
        scoredCell(left),
        left?.manualOverride ? 'Yes' : 'No',
        originalCell(left),
        safeText(left?.note ?? ''),
        right?.source ?? '',
        rawCell(right),
        right ? PENALTY_LABEL[right.penalty] : '',
        right?.inspectionRuling ? PENALTY_LABEL[right.inspectionRuling] || 'OK' : '',
        scoredCell(right),
        right?.manualOverride ? 'Yes' : 'No',
        originalCell(right),
        safeText(right?.note ?? ''),
        safeText(roundWinnerLabel),
        String(runningLeft),
        String(runningRight),
      ])
    }
  }

  return BYTE_ORDER_MARK + [header, ...rows].map((row) => `${row.map(cell).join(',')}\r\n`).join('')
}

export function matchCsvFileName(label = 'local-matches', now = new Date()): string {
  const safe = safeFileName(label)
  return `CubeLab ${safe || 'local-matches'} ${localDate(now)}.csv`
}
