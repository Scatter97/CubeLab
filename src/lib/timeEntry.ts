import type { Penalty } from '../types'

/** Longest result a typed entry may record. Digit-only typos land far above it. */
export const MAX_TYPED_TIME_MS = 24 * 60 * 60 * 1_000

export const TIME_ENTRY_HELP = 'Enter adds the time. 1234 is 12.34, 12.34+ is a +2, DNF(12.34) is a DNF.'

export type TypedTimeResult =
  | { ok: true; rawMs: number; penalty: Penalty }
  | { ok: false; reason: 'empty' | 'format' | 'zero' | 'plus-two' | 'too-long' }

export const TYPED_TIME_ERRORS: Record<Exclude<TypedTimeResult, { ok: true }>['reason'], string> = {
  empty: 'Type a time first.',
  format: 'Not a time. Try 12.34, 1:23.45 or 1234.',
  zero: 'The time must be above zero.',
  'plus-two': 'A +2 result must be over 2 seconds.',
  'too-long': 'The time must be under 24 hours.',
}

/** `12`, `12.`, `.5` and `12.345678` to whole milliseconds, rounding the fourth decimal. */
function secondsToMs(text: string): number | null {
  const match = /^(\d*)(?:\.(\d*))?$/.exec(text)
  if (!match) return null
  const whole = match[1] ?? ''
  const fraction = match[2] ?? ''
  if (!whole && !fraction) return null
  const ms = Number(whole || '0') * 1_000 + Number(fraction.slice(0, 3).padEnd(3, '0'))
  return ms + (Number(fraction[3] ?? '0') >= 5 ? 1 : 0)
}

/**
 * Reads a time the way csTimer's typing input does.
 *
 * - `12.34`, `1:23.45` and `1:02:03.45` are read as written.
 * - Digits alone are `[h]mmsscc`: `1234` is 12.34 and `12345` is 1:23.45.
 * - A trailing `+` is a +2 whose typed value already includes the penalty.
 * - `DNF(12.34)` or `DNF 12.34` is a DNF that keeps its time.
 *
 * Each part is added up without range checks, so `90.00` and `1:30.00` match.
 */
export function parseTypedTime(input: string): TypedTimeResult {
  let text = input.trim().toLowerCase()
  if (!text) return { ok: false, reason: 'empty' }

  let dnf = false
  const dnfMatch = /^dnf\s*\(?\s*(.*?)\s*\)?$/.exec(text)
  if (dnfMatch) {
    dnf = true
    text = dnfMatch[1] ?? ''
  }
  let plusTwo = false
  const plusMatch = /^(.*?)\s*\+\s*2?$/.exec(text)
  if (plusMatch) {
    plusTwo = true
    text = plusMatch[1] ?? ''
  }
  if (!text) return { ok: false, reason: 'format' }

  let totalMs: number
  if (/^\d+$/.test(text)) {
    if (text.length > 12) return { ok: false, reason: 'too-long' }
    const digits = text.padStart(6, '0')
    const centiseconds = Number(digits.slice(-2))
    const seconds = Number(digits.slice(-4, -2))
    const minutes = Number(digits.slice(-6, -4))
    const hours = Number(digits.slice(0, -6) || '0')
    totalMs = ((hours * 60 + minutes) * 60 + seconds) * 1_000 + centiseconds * 10
  } else {
    const parts = text.split(':')
    if (parts.length > 3) return { ok: false, reason: 'format' }
    const secondsMs = secondsToMs(parts[parts.length - 1] ?? '')
    if (secondsMs === null) return { ok: false, reason: 'format' }
    let larger = 0
    for (const part of parts.slice(0, -1)) {
      if (!/^\d{1,6}$/.test(part)) return { ok: false, reason: 'format' }
      larger = larger * 60 + Number(part)
    }
    totalMs = larger * 60_000 + secondsMs
  }

  if (!Number.isSafeInteger(totalMs)) return { ok: false, reason: 'too-long' }
  if (totalMs <= 0) return { ok: false, reason: 'zero' }
  if (totalMs >= MAX_TYPED_TIME_MS) return { ok: false, reason: 'too-long' }
  if (dnf) return { ok: true, rawMs: totalMs, penalty: 'dnf' }
  if (plusTwo) {
    if (totalMs <= 2_000) return { ok: false, reason: 'plus-two' }
    return { ok: true, rawMs: totalMs - 2_000, penalty: '+2' }
  }
  return { ok: true, rawMs: totalMs, penalty: 'none' }
}
