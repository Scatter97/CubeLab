import type { Session, Solve } from '../types'
import { getCompetitionRounds, isCompetitionSession } from './competition'
import { isDateTimestamp } from './dates'
import { getEventLabel } from './events'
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

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Local time in a form that spreadsheets recognise as a date. */
function localDateTime(timestamp: number): string {
  if (!isDateTimestamp(timestamp)) return ''
  const date = new Date(timestamp)
  return `${localDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

const PENALTY_LABEL: Record<Solve['penalty'], string> = { none: '', '+2': '+2', dnf: 'DNF' }

/** Repeated phase names in one session stay in separate columns. */
function phaseColumns(session: Session): string[] {
  const names: string[] = []
  for (const phase of sessionPhases(session) ?? []) {
    let name = phase
    for (let copy = 2; names.includes(name); copy++) name = `${phase} ${copy}`
    names.push(name)
  }
  return names
}

function csv(sessions: readonly Session[], named: boolean): string {
  const competition = sessions.some(isCompetitionSession)
  const tagged = sessions.some((session) => session.solves.some((solve) => solve.tags))
  const phases = [...new Set(sessions.flatMap(phaseColumns))]
  const header = [
    ...(named ? ['Session', 'Event'] : []),
    'No.', 'Time (s)', 'Penalty', 'Time without penalty (s)', 'Scramble', 'Date', 'Comment',
    ...(competition ? ['Round'] : []),
    ...(tagged ? ['Tags'] : []),
    ...phases.map((name) => text(`${name} (s)`)),
  ]
  const rows = sessions.flatMap((session) => {
    const rounds = new Map<string, number>()
    if (isCompetitionSession(session)) {
      for (const round of getCompetitionRounds(session.solves, session.competitionFormat)) {
        for (const solve of round.solves) rounds.set(solve.id, round.number)
      }
    }
    const ownPhases = phaseColumns(session)
    const phaseIndexes = phases.map((name) => ownPhases.indexOf(name))
    return session.solves.toReversed().map((solve, index) => {
      const time = effectiveTimeMs(solve)
      const times = phaseTimes(solve, ownPhases.length)
      return [
        ...(named ? [text(session.name), text(getEventLabel(solve.event))] : []),
        String(index + 1),
        time === null ? 'DNF' : seconds(time, 2),
        PENALTY_LABEL[solve.penalty],
        seconds(solve.rawMs, 3),
        text(solve.scramble),
        localDateTime(solve.createdAt),
        text(solve.comment),
        ...(competition ? [String(rounds.get(solve.id) ?? '')] : []),
        ...(tagged ? [text(solve.tags?.join(', ') ?? '')] : []),
        ...phaseIndexes.map((phase) => times && phase >= 0 ? seconds(times[phase]!, 3) : ''),
      ]
    })
  })
  return BYTE_ORDER_MARK + [header, ...rows].map((row) => `${row.map(cell).join(',')}\r\n`).join('')
}

/** One row for each solve, oldest first. */
export function sessionCsv(session: Session): string {
  return csv([session], false)
}

/**
 * Every session in one file, in their usual order. Each row names its session
 * and event, and the solve numbers start again with each session.
 */
export function allSessionsCsv(sessions: readonly Session[]): string {
  return csv(sessions, true)
}

/** Drops characters that Windows, macOS or Linux do not allow in a file name. */
export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim()
}

export function sessionCsvFileName(name: string, now = new Date()): string {
  const safe = safeFileName(name)
  return `CubeLab ${safe || 'session'} ${localDate(now)}.csv`
}
