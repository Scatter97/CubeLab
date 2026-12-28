import type { PuzzleEvent } from '../types'
import { getEventDefinition } from './events'
import { normalizeEnteredScramble } from './scramble'

/** Most scrambles taken from one pasted list. */
export const SCRAMBLE_LIST_LIMIT = 500
export const SCRAMBLE_LIST_MAX_LENGTH = 200_000

/** Usual move counts, for telling a wrapped scramble from a list of them. */
const USUAL_MOVES: Partial<Record<PuzzleEvent, number>> = {
  222: 10, 333: 20, '333oh': 20, '333bf': 20, '333fm': 20,
  444: 44, '444bf': 44, 555: 60, '555bf': 60, 666: 80, 777: 100,
  minx: 77, pyram: 10, skewb: 9, sq1: 24, clock: 14,
}

const NUMBERED = /^\s*#?\d+\s*[.):]\s+/

/** One scramble broken over several lines has lines far shorter than usual. */
function isWrapped(lines: readonly string[], event: PuzzleEvent): boolean {
  const enough = (USUAL_MOVES[event] ?? 0) * 0.6
  const short = lines.filter((line) => line.trim().split(/\s+/).length < enough)
  return short.length > lines.length / 2
}

function splitBlock(block: string, event: PuzzleEvent): string[] {
  const lines = block.split('\n').filter((line) => line.trim())
  if (lines.some((line) => NUMBERED.test(line))) {
    // A line without a number continues the one above it.
    return lines.reduce<string[]>((scrambles, line) => {
      if (!scrambles.length || NUMBERED.test(line)) scrambles.push(line.replace(NUMBERED, ''))
      else scrambles.push(`${scrambles.pop()} ${line}`)
      return scrambles
    }, [])
  }
  return isWrapped(lines, event) ? [lines.join(' ')] : lines
}

/**
 * Reads one scramble, or a list with one on each line. Numbers before scrambles
 * are dropped. Scrambles with several cubes hold numbered lines themselves, so
 * a blank line separates those.
 */
export function parseScrambles(text: string, event: PuzzleEvent): string[] {
  const format = getEventDefinition(event)?.scrambleFormat
  const several = format === 'relay' || format === 'multi-cube'
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[^\S\n]*\n/)
    .flatMap((block) => several ? [block] : splitBlock(block, event))
    .map(normalizeEnteredScramble)
    .filter((scramble) => scramble !== null)
    .slice(0, SCRAMBLE_LIST_LIMIT)
}
