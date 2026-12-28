import type { Session, Solve } from '../types'
import { getCompetitionRounds, isCompetitionSession } from './competition'
import { isDateTimestamp } from './dates'
import { phaseTimes, sessionPhases } from './phases'
import { effectiveTimeMs } from './stats'

/** Lets Excel read the file as UTF-8, so names and comments keep their letters. */
const BYTE_ORDER_MARK = '\uFEFF'

/** Quotes only where the format needs it. Scrambles and comments can span lines. */
function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

/**
 * Spreadsheets run text that starts with one of these as a formula. Comments can
 * come from an imported file, so an apostrophe marks them as text.
 */
function text(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

/** Plain seconds, so a spreadsheet can average the column. */
function seconds(ms: number, digits: 2 | 3): string {
  const unit = digits === 2 ? 10 : 1
  return (Math.floor(ms / unit) * unit / 1_000).toFixed(digits)
}

const pad = (value: number) => String(value).padStart(2, '0')

function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Local time in a form that spreadsheets recognise as a date. */
function localDateTime(timestamp: number): string {
  if (!isDateTimestamp(timestamp)) return ''
  const date = new Date(timestamp)
  return `${localDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

const PENALTY_LABEL: Record<Solve['penalty'], string> = { none: '', '+2': '+2', dnf: 'DNF' }

/** One row for each solve, oldest first. */
export function sessionCsv(session: Session): string {
  const rounds = new Map<string, number>()
  const competition = isCompetitionSession(session)
  if (competition) {
    for (const round of getCompetitionRounds(session.solves, session.competitionFormat)) {
      for (const solve of round.solves) rounds.set(solve.id, round.number)
    }
  }
  const header = ['No.', 'Time (s)', 'Penalty', 'Time without penalty (s)', 'Scramble', 'Date', 'Comment']
  if (competition) header.push('Round')
  const phases = sessionPhases(session) ?? []
  header.push(...phases.map((name) => text(`${name} (s)`)))
  const rows = session.solves.toReversed().map((solve, index) => {
    const time = effectiveTimeMs(solve)
    const row = [
      String(index + 1),
      time === null ? 'DNF' : seconds(time, 2),
      PENALTY_LABEL[solve.penalty],
      seconds(solve.rawMs, 3),
      text(solve.scramble),
      localDateTime(solve.createdAt),
      text(solve.comment),
    ]
    if (competition) row.push(String(rounds.get(solve.id) ?? ''))
    const times = phaseTimes(solve, phases.length)
    row.push(...phases.map((_, phase) => times ? seconds(times[phase]!, 3) : ''))
    return row
  })
  return BYTE_ORDER_MARK + [header, ...rows].map((row) => `${row.map(cell).join(',')}\r\n`).join('')
}

export function sessionCsvFileName(name: string, now = new Date()): string {
  // Characters that Windows, macOS or Linux do not allow in a file name.
  const safe = name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim()
  return `CubeLab ${safe || 'session'} ${localDate(now)}.csv`
}
