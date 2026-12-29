import type { PuzzleEvent, Session, Settings, Solve } from '../types'
import { isBlindfoldedEvent } from './events'

export const MIN_PHASES = 2
export const MAX_PHASES = 10
export const MAX_PHASE_NAME_LENGTH = 20

export interface PhasePreset {
  id: string
  label: string
  phases: readonly string[]
}

export const PHASE_PRESETS: readonly PhasePreset[] = [
  { id: 'cfop', label: 'CFOP', phases: ['Cross', 'F2L', 'OLL', 'PLL'] },
  { id: 'roux', label: 'Roux', phases: ['First block', 'Second block', 'CMLL', 'LSE'] },
  { id: 'blind', label: 'Blindfolded', phases: ['Memo', 'Execution'] },
]

export function phasePresetId(phases: readonly string[]): string | null {
  return PHASE_PRESETS.find((preset) => samePhases(preset.phases, phases))?.id ?? null
}

function phaseName(value: unknown, index: number): string {
  const name = typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_PHASE_NAME_LENGTH).trim()
    : ''
  return name || `Phase ${index + 1}`
}

/** Names for a new session. Blank ones become "Phase n". */
export function parsePhases(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < MIN_PHASES || value.length > MAX_PHASES) return null
  return value.map(phaseName)
}

/** Keeps the names already typed when the number of phases changes. */
export function resizePhases(phases: readonly string[], count: number): string[] {
  return Array.from({ length: count }, (_, index) => phases[index] ?? `Phase ${index + 1}`)
}

export function defaultPhases(event: PuzzleEvent): string[] {
  if (isBlindfoldedEvent(event)) return ['Memo', 'Execution']
  if (event === '333' || event === '333oh') return ['Cross', 'F2L', 'OLL', 'PLL']
  return resizePhases([], MIN_PHASES)
}

function samePhases(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((name, index) => name === right[index])
}

/** The phases of a phased session, or null for any other session. */
export function sessionPhases(
  session: Pick<Session, 'kind' | 'phases'>,
): readonly string[] | null {
  return session.kind === 'phased' && session.phases ? session.phases : null
}

/**
 * Split times count up from the start of the solve, one for every phase except
 * the last, which ends when the solve does.
 */
export function isPhaseSplits(value: unknown, rawMs: number): value is number[] {
  if (!Array.isArray(value) || value.length < MIN_PHASES - 1 || value.length > MAX_PHASES - 1) return false
  let previous = 0
  for (const split of value) {
    if (typeof split !== 'number' || !Number.isFinite(split) || split < previous || split > rawMs) return false
    previous = split
  }
  return true
}

export function withoutPhaseSplits(solve: Solve): Solve {
  if (solve.phaseSplitsMs === undefined) return solve
  const { phaseSplitsMs: _splits, ...rest } = solve
  return rest
}

/** Ordinary sessions never hold splits, and a phased one holds only its own number of them. */
export function solveForSession(solve: Solve, session: Pick<Session, 'kind' | 'phases'>): Solve {
  const phases = sessionPhases(session)
  return phases && solve.phaseSplitsMs?.length === phases.length - 1 ? solve : withoutPhaseSplits(solve)
}

/** The length of each phase, or null when the solve has no splits for this many phases. */
export function phaseTimes(
  solve: Pick<Solve, 'rawMs' | 'phaseSplitsMs'>,
  count: number,
): number[] | null {
  const splits = solve.phaseSplitsMs
  if (!splits || splits.length !== count - 1) return null
  return [...splits, solve.rawMs].map((end, index) => end - (splits[index - 1] ?? 0))
}

/** Mean length of each phase. A DNF is left out, as it is from the session mean. */
export function phaseMeans(solves: readonly Solve[], count: number): number[] | null {
  const totals = Array.from({ length: count }, () => 0)
  let counted = 0
  for (const solve of solves) {
    const times = solve.penalty === 'dnf' ? null : phaseTimes(solve, count)
    if (!times) continue
    counted += 1
    times.forEach((time, index) => { totals[index]! += time })
  }
  return counted ? totals.map((total) => total / counted) : null
}

export function unreadablePhasesNote(count: number): string {
  return count === 1
    ? '1 solve has phase times that CubeLab could not read. It will import without them.'
    : `${count} solves have phase times that CubeLab could not read. They will import without them.`
}

/** A Bluetooth timer only sends a start and a stop, so CubeLab times these sessions itself. */
export function phasesWithoutBluetooth(inputMode: Settings['timerInputMode']): string {
  const input = { keyboard: 'Space or touch', mouse: 'a click or touch', both: 'Space, a click or touch' }[inputMode]
  return `Use ${input} here. Your Bluetooth timer can’t time phases.`
}
