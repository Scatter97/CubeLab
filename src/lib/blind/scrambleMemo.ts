/** Reads a scramble with a person's own setup: the best letters for it, and whether typed ones are right. */
import type { BlindSetup } from '../../types'
import { isCenter, readCube, spotName, stickersOf, type BlindPiece, type CubeReading } from './cube'
import {
  carryOut, checkMemo, isOdd, lettersNeeded, shortestMemo, withSwappedEdges, type MemoCheck, type Tracing,
} from './memo'
import { pairCost, readTypedMemo } from './words'

export const PIECE_LABELS: Readonly<Record<BlindPiece, string>> = {
  corners: 'Corners', edges: 'Edges', wings: 'Wings', xCenters: 'X-centers', tCenters: 'T-centers',
}

const letterAt = (setup: BlindSetup, piece: BlindPiece, spot: number): string => [...setup.letters[piece]][spot]!

const trace = (reading: CubeReading, piece: BlindPiece, setup: BlindSetup): Tracing =>
  ({ piece, state: reading.pieces[piece]!, buffer: setup.buffers[piece] })

/** The pieces of one reading, traced the way the person traces them. */
function tracingsOf(reading: CubeReading, setup: BlindSetup) {
  const pieces = Object.keys(reading.pieces) as BlindPiece[]
  const swapped = Boolean(setup.edgeSwap && reading.pieces.edges && isOdd(trace(reading, 'corners', setup)))
  return {
    swapped,
    tracings: pieces.map((piece) => {
      const tracing = trace(reading, piece, setup)
      return piece === 'edges' && swapped ? withSwappedEdges(tracing, setup.edgeSwap!) : tracing
    }),
  }
}

const readings = (scramble: string, size: number, setup: BlindSetup) => readCube(scramble, size, setup.top, setup.front)

export interface ScrambleMemo {
  /** Whole-cube turns to make before starting. */
  hold: string
  /** The person's two edges are left swapped, because the scramble is odd. */
  swapped: boolean
  pieces: { piece: BlindPiece; letters: string }[]
}

/**
 * The fewest letters for a scramble, choosing pairs that are easy to remember
 * where that costs nothing. A 4×4 may be held in any way, so the shortest counts.
 */
export function bestMemo(scramble: string, size: number, setup: BlindSetup): ScrambleMemo | null {
  const options = readings(scramble, size, setup)?.map((reading) => {
    const traced = tracingsOf(reading, setup)
    return { ...traced, hold: reading.hold, letters: traced.tracings.reduce((sum, tracing) => sum + lettersNeeded(tracing), 0) }
  })
  if (!options) return null
  const best = options.reduce((least, option) => (option.letters < least.letters ? option : least))
  return {
    hold: best.hold,
    swapped: best.swapped,
    pieces: best.tracings.map((tracing) => {
      const { piece } = tracing
      const spots = shortestMemo(tracing, (first, second) =>
        pairCost(letterAt(setup, piece, first) + letterAt(setup, piece, second), setup.words))
      return { piece, letters: spots.map((spot) => letterAt(setup, piece, spot)).join('') }
    }),
  }
}

export type PieceCheck =
  | { result: 'unknown'; letter: string }
  | (MemoCheck & { letters: string; swapped: boolean })

/** How far a memo gets before it goes wrong, to find the reading the person used. */
function progress(check: PieceCheck): number {
  if (check.result === 'right') return 1000
  if (check.result === 'unknown') return 0
  return check.result === 'wrong' ? check.index : [...check.letters].length
}

const isRightSoFar = ({ result }: PieceCheck): boolean => result !== 'wrong' && result !== 'unknown'

/** The option that comes first by its scores, comparing the next one only on a tie. */
function bestBy<T>(options: readonly T[], scoresOf: (option: T) => readonly number[]): T {
  const isBetter = (scores: readonly number[], others: readonly number[]) => {
    const index = scores.findIndex((score, each) => score !== others[each])
    return index >= 0 && scores[index]! > others[index]!
  }
  return options.reduce((best, option) => (isBetter(scoresOf(option), scoresOf(best)) ? option : best))
}

/** A check with the letters its memo saves and leaves, which tell the holds of a 4×4 apart. */
interface Rated { check: PieceCheck; saved: number; left: number }

function checkPiece(tracing: Tracing, text: string, setup: BlindSetup, swapped: boolean): Rated {
  const letters = [...setup.letters[tracing.piece]]
  const needed = lettersNeeded(tracing)
  const spotsOf = (memo: string) => [...memo].map((letter) => letters.indexOf(letter))
  const checkOf = (memo: string): PieceCheck => ({ ...checkMemo(tracing, spotsOf(memo)), letters: memo, swapped })
  const typed = readTypedMemo(text, letters.join(''), setup.words, (memo) => progress(checkOf(memo)))
  return bestBy(typed.map((memo): Rated => {
    if ('unknown' in memo) return { check: { result: 'unknown', letter: memo.unknown }, saved: 0, left: needed }
    const left = lettersNeeded(carryOut(tracing, spotsOf(memo.letters)))
    return { check: checkOf(memo.letters), saved: needed - left, left }
  }), ({ check }) => [
    Number(check.result === 'right'),
    Number(isRightSoFar(check)),
    // With a mistake in it, a known word is still a word. It has fewer letters than when it is spelled out.
    'letters' in check ? -check.letters.length : 0,
    progress(check),
  ])
}

export interface TypedCheck {
  hold: string
  pieces: Partial<Record<BlindPiece, PieceCheck>>
}

/** Checks what the person typed for each piece type. Pieces left out are not checked. */
export function checkTypedMemo(
  scramble: string, size: number, setup: BlindSetup, typed: Partial<Record<BlindPiece, string>>,
): TypedCheck | null {
  const checks = readings(scramble, size, setup)?.map((reading) => {
    const { swapped, tracings } = tracingsOf(reading, setup)
    const rated = tracings.flatMap((tracing) => {
      const text = typed[tracing.piece]
      if (!text?.trim()) return []
      const isSwapped = swapped && tracing.piece === 'edges'
      const own = checkPiece(tracing, text, setup, isSwapped)
      // Someone may trace an odd scramble as it is, and that solves it as well.
      const plain = isSwapped && own.check.result !== 'right' ? checkPiece(trace(reading, 'edges', setup), text, setup, false) : own
      return [{ piece: tracing.piece, ...(plain.check.result === 'right' ? plain : own) }]
    })
    return { hold: reading.hold, rated }
  })
  if (!checks) return null
  const sum = (rated: readonly Rated[], valueOf: (each: Rated) => number) => rated.reduce((total, each) => total + valueOf(each), 0)
  const { hold, rated } = bestBy(checks, (each) => [
    Number(each.rated.every(({ check }) => check.result === 'right')),
    sum(each.rated, ({ check }) => Number(isRightSoFar(check))),
    sum(each.rated, ({ saved }) => saved),
    -sum(each.rated, ({ left }) => left),
    sum(each.rated, ({ check }) => progress(check)),
  ])
  return { hold, pieces: Object.fromEntries(rated.map(({ piece, check }) => [piece, check])) }
}

const listed = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)!}`

/** Says what a check found, in one or two sentences. */
export function describeCheck(piece: BlindPiece, check: PieceCheck, setup: BlindSetup): string {
  if (check.result === 'unknown') return `${check.letter} is not one of your letters.`
  const letterOf = (spot: number) => letterAt(setup, piece, spot)
  /** One letter, a few that will all do, or an example where nearly any will. */
  const next = (spots: readonly number[]) => spots.length === 1 || (isCenter(piece) && spots.length <= 4)
    ? listed(spots.map(letterOf))
    : `any unsolved ${isCenter(piece) ? 'center' : piece.slice(0, -1)}, such as ${letterOf(spots[0]!)}`

  if (check.result === 'right') {
    const swapped = check.swapped ? `, with ${setup.edgeSwap!.replace('-', ' and ')} swapped` : ''
    if (!check.extra) return `Right${swapped}.`
    return `Right${swapped}, but ${check.extra} ${check.extra === 1 ? 'letter' : 'letters'} longer than it has to be.`
  }
  if (check.result === 'turned') {
    const buffer = stickersOf(piece, setup.buffers[piece])
    const spots = check.spots.filter((spot) => !buffer.includes(spot))
    return `Right so far. Still ${piece === 'corners' ? 'twisted' : 'flipped'} in place: ${spots.map((spot) => spotName(piece, spot)).join(', ')}.`
  }
  if (check.result === 'unfinished') {
    return `Right so far, but ${check.left} ${check.left === 1 ? 'letter is' : 'letters are'} missing. Next is ${next(check.spots)}.`
  }
  const letters = [...check.letters]
  const pairStart = check.index - (check.index % 2)
  const pair = letters.slice(pairStart, pairStart + 2).join('')
  const place = `Letter ${check.index + 1}, ${letters[check.index]!}${pair.length > 1 ? ` in ${pair}` : ''}`
  if (!check.spots.length) return `${place}, is one too many. Everything is solved before it.`
  return `${place}, is wrong. It should be ${next(check.spots)}.`
}
