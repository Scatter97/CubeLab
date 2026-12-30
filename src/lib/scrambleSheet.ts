import type { PuzzleEvent } from '../types'
import { getEventDefinition } from './events'

export const SCRAMBLE_SHEET_DEFAULT = 12
export const SCRAMBLE_SHEET_MAX = 1000

/** Whole numbers from 1 to the maximum, or null. */
export function parseSheetCount(text: string): number | null {
  const count = /^\d+$/.test(text.trim()) ? Number(text) : 0
  return count >= 1 && count <= SCRAMBLE_SHEET_MAX ? count : null
}

/**
 * The sheet as text. It can be pasted back into the scramble box as a list, so
 * scrambles that hold numbered cubes are separated by blank lines instead.
 */
export function scrambleSheetText(scrambles: readonly string[], event: PuzzleEvent): string {
  const format = getEventDefinition(event)?.scrambleFormat
  return format === 'relay' || format === 'multi-cube'
    ? scrambles.join('\n\n')
    : scrambles.map((scramble, index) => `${index + 1}. ${scramble}`).join('\n')
}
