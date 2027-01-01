import type { Penalty, Solve, StatPrecision } from '../types'
import type { StatResult } from './stats'
import { isDateTimestamp } from './dates'

/** Truncate the readout without rounding into the next second. */
export function formatTime(ms: number, useMilliseconds = false): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, Math.floor(ms)) : 0
  const minutes = Math.floor(safeMs / 60_000)
  const seconds = Math.floor(safeMs / 1_000) % 60
  const whole = minutes ? `${minutes}:${String(seconds).padStart(2, '0')}` : String(seconds)
  const fraction = String(safeMs % 1_000).padStart(3, '0')
  return `${whole}.${useMilliseconds ? fraction : fraction.slice(0, 2)}`
}

/**
 * Lists commonly show the raw time with a penalty suffix. The effective time
 * used for statistics is available via `solveEffectiveTimeMs`.
 */
export function formatSolveTime(
  rawMs: number,
  penalty: Penalty,
  useMilliseconds = false,
): { display: string; suffix: string | null } {
  if (penalty === 'dnf') return { display: 'DNF', suffix: null }
  return {
    display: formatTime(rawMs, useMilliseconds),
    suffix: penalty === '+2' ? '+2' : null,
  }
}

export function formatSolveRaw(solve: Solve): string {
  return formatTime(solve.rawMs)
}

function formatTimeTenths(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, Math.floor(ms)) : 0
  const tenths = Math.floor(safeMs / 100)
  const minutes = Math.floor(tenths / 600)
  const secondsPart = Math.floor((tenths % 600) / 10)
  const tenthsPart = tenths % 10

  if (minutes > 0) {
    return `${minutes}:${String(secondsPart).padStart(2, '0')}.${tenthsPart}`
  }

  return `${secondsPart}.${tenthsPart}`
}

/** Formats statistics without changing the stored centisecond value. */
export function formatTimeWithPrecision(
  ms: number,
  precision: StatPrecision = 'centiseconds',
): string {
  return precision === 'tenths' ? formatTimeTenths(ms) : formatTime(ms)
}

/** A change in time, such as `−0.39` or `+0.04`. Most are small, so it keeps the hundredths. */
export function formatTimeChange(ms: number): string {
  return `${ms < 0 ? '−' : ms > 0 ? '+' : ''}${formatTime(Math.abs(ms))}`
}

export function formatStatValue(
  result: StatResult,
  precision: StatPrecision = 'centiseconds',
): string {
  if (result === null) return '—'
  if (result.status === 'dnf') return 'DNF'
  return formatTimeWithPrecision(result.ms, precision)
}

export function formatOptionalTime(
  ms: number | null,
  precision: StatPrecision = 'centiseconds',
): string {
  return ms === null ? '—' : formatTimeWithPrecision(ms, precision)
}

export function formatSolveCount(count: number): string {
  return `${count} ${count === 1 ? 'solve' : 'solves'}`
}

export function formatMoveCount(count: number): string {
  return `${count} ${count === 1 ? 'move' : 'moves'}`
}

/**
 * Session totals are summarized in hours rather than timer notation. Two
 * decimals keep the value readable while still distinguishing large sessions.
 * The input is the effective-time sum used by `getSessionSummary`.
 */
export function formatSessionHours(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0
  const hours = safeMs / 3_600_000
  const formatted = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(hours)
  return `${formatted} h`
}

/** How long ago, or null for an unknown date or one at least a week old. */
export function formatAge(timestamp: number, now = Date.now()): string | null {
  if (!isDateTimestamp(timestamp)) return null
  const elapsed = Math.max(0, now - timestamp)
  if (elapsed < 60_000) return 'Just now'
  if (elapsed < 3_600_000) {
    const minutes = Math.floor(elapsed / 60_000)
    return `${minutes}m ago`
  }
  if (elapsed < 86_400_000) {
    const hours = Math.floor(elapsed / 3_600_000)
    return `${hours}h ago`
  }
  const days = Math.floor(elapsed / 86_400_000)
  return days < 7 ? `${days}d ago` : null
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  if (!isDateTimestamp(timestamp)) return 'Unknown date'
  return formatAge(timestamp, now) ?? new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(timestamp)
}

export function formatEffectiveSolveTime(solve: Solve): string {
  if (solve.penalty === 'dnf') return 'DNF'
  return formatTime(solve.rawMs + (solve.penalty === '+2' ? 2_000 : 0))
}
