/**
 * Tracing: which spots a blindfolded solver sends the buffer to, one after another.
 *
 * Each letter of a memo swaps the piece in the buffer with the one at that spot.
 * A memo is right when all its swaps together solve the pieces, however the
 * person chose to start each new cycle.
 */
import { SPOTS, forEachPiece, isCenter, spotName, stickersOf, type BlindPiece, type SpotState } from './cube'

export interface Tracing {
  piece: BlindPiece
  state: SpotState
  /** The spot every swap goes through. */
  buffer: number
}

const SPOT_LIST: readonly number[] = Array.from({ length: SPOTS }, (_, spot) => spot)

/** What has to be told apart: for a piece the piece itself, for a center only its face. */
const PLACES = forEachPiece((piece): readonly number[] =>
  SPOT_LIST.map((spot) => (isCenter(piece) ? spot >> 2 : Math.min(...stickersOf(piece, spot)))))
const placeOf = (piece: BlindPiece, spot: number): number => PLACES[piece][spot]!

/** One spot for each piece, or every spot where a piece has one letter. */
const PIECE_SPOTS = forEachPiece((piece): readonly number[] =>
  SPOT_LIST.filter((spot) => Math.min(...stickersOf(piece, spot)) === spot))

const isSolved = (piece: BlindPiece, state: SpotState, spot: number): boolean =>
  isCenter(piece) ? state[spot]! >> 2 === spot >> 2 : state[spot] === spot

const isBuffer = ({ piece, buffer }: Tracing, spot: number): boolean => stickersOf(piece, buffer).includes(spot)

/** The cube after one letter. */
export function shoot(tracing: Tracing, target: number): Tracing {
  const { piece, state, buffer } = tracing
  const next = [...state]
  const targets = stickersOf(piece, target)
  stickersOf(piece, buffer).forEach((from, index) => {
    const to = targets[index]!
    next[from] = state[to]!
    next[to] = state[from]!
  })
  return { ...tracing, state: next }
}

/**
 * The fewest letters that solve these pieces from this buffer: one for each piece
 * out of place, and one more for each cycle the buffer has to break into.
 */
export function lettersNeeded(tracing: Tracing): number {
  const { piece, state, buffer } = tracing
  // Joins the places that trade pieces, so that each cycle ends up with one name.
  const cycle = [...SPOT_LIST]
  const nameOf = (place: number): number => (cycle[place] === place ? place : nameOf(cycle[place]!))
  const unsolved = PIECE_SPOTS[piece].filter((spot) => !isSolved(piece, state, spot))
  for (const spot of unsolved) cycle[nameOf(placeOf(piece, spot))] = nameOf(placeOf(piece, state[spot]!))

  const cycles = new Set(unsolved.map((spot) => nameOf(placeOf(piece, spot))))
  cycles.delete(nameOf(placeOf(piece, buffer)))
  return unsolved.filter((spot) => !isBuffer(tracing, spot)).length + cycles.size
}

/**
 * The spots the next letter can name. Usually that is the one place where the
 * piece in the buffer belongs. When the buffer has its own piece, any sticker
 * that is still wrong starts a new cycle. Empty when everything is solved.
 */
export function nextSpots(tracing: Tracing): number[] {
  const { piece, state, buffer } = tracing
  const held = state[buffer]!
  const ownPiece = placeOf(piece, held) === placeOf(piece, buffer)
  if (!ownPiece && !isCenter(piece)) return [held]

  const unsolved = SPOT_LIST
    .filter((spot) => !isBuffer(tracing, spot) && !isSolved(piece, state, spot))
  // Any of the four spots of a face will do for a center.
  const onItsFace = isCenter(piece) ? unsolved.filter((spot) => spot >> 2 === held >> 2) : []
  return onItsFace.length > 0 ? onItsFace : unsolved
}

/** How many unfinished memos are kept at each letter. Centers offer a choice at nearly every letter. */
const KEPT_MEMOS = 60
const KEPT_CENTER_MEMOS = 12

/**
 * A memo with the fewest letters. Where the person is free to choose, it takes
 * the pairs `pairCost` rates lowest.
 */
export function shortestMemo(start: Tracing, pairCost: (first: number, second: number) => number = () => 0): number[] {
  interface Unfinished { tracing: Tracing; spots: number[]; cost: number }
  const kept = isCenter(start.piece) ? KEPT_CENTER_MEMOS : KEPT_MEMOS
  let memos: Unfinished[] = [{ tracing: start, spots: [], cost: 0 }]

  for (let left = lettersNeeded(start); left > 0; left -= 1) {
    const longer = new Map<string, Unfinished>()
    for (const { tracing, spots, cost } of memos) {
      for (const spot of nextSpots(tracing)) {
        const next = shoot(tracing, spot)
        // Some choices of center cut the rest off and would cost a letter later.
        if (isCenter(start.piece) && lettersNeeded(next) !== left - 1) continue
        const endsPair = spots.length % 2 === 1
        const memo = {
          tracing: next,
          spots: [...spots, spot],
          cost: endsPair ? cost + pairCost(spots.at(-1)!, spot) : cost,
        }
        // From here on, only the cube and an open pair make a difference.
        const key = `${next.state.join()}|${endsPair ? '' : spot}`
        const known = longer.get(key)
        if (!known || memo.cost < known.cost) longer.set(key, memo)
      }
    }
    memos = [...longer.values()].sort((a, b) => a.cost - b.cost).slice(0, kept)
  }
  return memos[0]!.spots
}

export type MemoCheck =
  /** `extra` letters could have been saved. */
  | { result: 'right'; extra: number }
  /** Everything is in its place, but these pieces still have to be flipped or twisted. */
  | { result: 'turned'; spots: number[] }
  /** Right so far. `spots` can come next. */
  | { result: 'unfinished'; left: number; spots: number[] }
  /** The letter at `index` is the first wrong one. `spots` would have been right; none when nothing was left. */
  | { result: 'wrong'; index: number; spots: number[] }

/** What is left after carrying a memo out. A letter of the buffer itself does nothing. */
export const carryOut = (start: Tracing, memo: readonly number[]): Tracing =>
  memo.reduce((tracing, spot) => (isBuffer(start, spot) ? tracing : shoot(tracing, spot)), start)

/**
 * Whether a letter can come next. Leaving a cycle early for another one costs
 * nothing, but one wrong letter often looks the same. So that only counts when
 * the letter after it goes on correctly.
 */
function continues(tracing: Tracing, spot: number, after: number | undefined): boolean {
  if (nextSpots(tracing).includes(spot)) return true
  if (after === undefined || isBuffer(tracing, spot)) return false
  const next = shoot(tracing, spot)
  return lettersNeeded(next) === lettersNeeded(tracing) - 1 && nextSpots(next).includes(after)
}

/** Tests a memo by carrying it out. */
export function checkMemo(start: Tracing, memo: readonly number[]): MemoCheck {
  let tracing = start
  let mistake: { index: number; spots: number[] } | null = null
  let namesBuffer = false
  for (const [index, spot] of memo.entries()) {
    if (!mistake && !continues(tracing, spot, memo[index + 1])) mistake = { index, spots: nextSpots(tracing) }
    if (isBuffer(start, spot)) namesBuffer = true
    else tracing = shoot(tracing, spot)
  }

  const left = lettersNeeded(tracing)
  // An unusual order can still solve everything, and then it is right.
  if (left === 0 && !namesBuffer) return { result: 'right', extra: memo.length - lettersNeeded(start) }
  if (mistake) return { result: 'wrong', ...mistake }

  const { piece, state } = tracing
  const unsolved = PIECE_SPOTS[piece].filter((spot) => !isSolved(piece, state, spot))
  return unsolved.every((spot) => placeOf(piece, state[spot]!) === placeOf(piece, spot))
    ? { result: 'turned', spots: unsolved }
    : { result: 'unfinished', left, spots: nextSpots(tracing) }
}

/** An odd number of swaps. On a 3×3 and a 5×5 the corners and edges are always odd together. */
export const isOdd = (corners: Tracing): boolean => lettersNeeded(corners) % 2 === 1

/**
 * The edges as they are traced by people who, on an odd scramble, leave two of
 * them swapped for the last algorithm to put right.
 */
export function withSwappedEdges(edges: Tracing, swap: string): Tracing {
  const spotOf = (name: string) =>
    SPOT_LIST.find((spot) => spotName('edges', spot) === name)!
  const [first, second] = swap.split('-').map((name) => stickersOf('edges', spotOf(name))) as [number[], number[]]
  return {
    ...edges,
    state: edges.state.map((home) => {
      const inFirst = first.indexOf(home)
      const inSecond = second.indexOf(home)
      return inFirst >= 0 ? second[inFirst]! : inSecond >= 0 ? first[inSecond]! : home
    }),
  }
}
