/** What the blindfolded trainer asks for, and the results it keeps on this device. */
import type { BlindSetup } from '../../types'
import { isSiteResetInProgress } from '../siteReset'
import { BLIND_PIECES } from './cube'
import { bestMemo } from './scrambleMemo'
import { pairsOf, readRecall } from './words'

const STORAGE_KEY = 'cubelab:blindTrainer:v1'
export const KEPT_MEMO_RESULTS = 100
/** A pause, not a word that is hard to find. */
export const MAX_RECALL_MS = 60_000

export interface PairResult {
  seen: number
  missed: number
  /** Mean time to the word, over the times it was known. `null` until then. */
  meanMs: number | null
}

export interface MemoResult {
  at: number
  kind: 'cube' | 'pairs'
  pairs: number
  right: number
  memoMs: number
  recallMs: number
}

export interface BlindPractice {
  pairs: Record<string, PairResult>
  /** Newest first. */
  memos: MemoResult[]
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parsePractice(value: unknown): BlindPractice {
  const saved = isRecord(value) ? value : {}
  return {
    pairs: Object.fromEntries(Object.entries(isRecord(saved.pairs) ? saved.pairs : {}).flatMap(([pair, result]) =>
      [...pair].length === 2 && isRecord(result) && isCount(result.seen) && isCount(result.missed)
      && result.missed <= result.seen && (result.meanMs === null || isTime(result.meanMs))
        ? [[pair, { seen: result.seen, missed: result.missed, meanMs: result.meanMs }]]
        : [])),
    memos: (Array.isArray(saved.memos) ? saved.memos : []).filter((result): result is MemoResult =>
      isRecord(result) && isTime(result.at) && (result.kind === 'cube' || result.kind === 'pairs')
      && isCount(result.pairs) && isCount(result.right) && result.right <= result.pairs
      && isTime(result.memoMs) && isTime(result.recallMs)).slice(0, KEPT_MEMO_RESULTS),
  }
}

export function loadPractice(): BlindPractice {
  try {
    return parsePractice(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return parsePractice(null)
  }
}

/** Reads what is stored first, so practice in two tabs adds up. */
function update(change: (practice: BlindPractice) => BlindPractice): BlindPractice {
  const next = change(loadPractice())
  try {
    if (!isSiteResetInProgress()) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // The round still counts until the page closes.
  }
  return next
}

/** `ms` is how long the word took, or `null` when it was missed. */
export function recordPair(pair: string, ms: number | null): BlindPractice {
  return update((practice) => {
    const old = practice.pairs[pair] ?? { seen: 0, missed: 0, meanMs: null }
    const known = old.seen - old.missed
    return {
      ...practice,
      pairs: {
        ...practice.pairs,
        [pair]: ms === null
          ? { ...old, seen: old.seen + 1, missed: old.missed + 1 }
          : {
              seen: old.seen + 1,
              missed: old.missed,
              meanMs: ((old.meanMs ?? 0) * known + Math.min(ms, MAX_RECALL_MS)) / (known + 1),
            },
      },
    }
  })
}

export const recordMemo = (result: MemoResult): BlindPractice =>
  update((practice) => ({ ...practice, memos: [result, ...practice.memos].slice(0, KEPT_MEMO_RESULTS) }))

/** Every letter the person uses, whichever piece it is on. */
export function lettersOf(setup: BlindSetup): string[] {
  return [...new Set(BLIND_PIECES.flatMap((piece) => [...setup.letters[piece]]))].sort((a, b) => a.localeCompare(b))
}

export function allPairs(letters: readonly string[]): string[] {
  return letters.flatMap((first) => letters.filter((second) => second !== first).map((second) => first + second))
}

type Random = () => number

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const list = [...items]
  for (let last = list.length - 1; last > 0; last -= 1) {
    const other = Math.floor(random() * (last + 1))
    ;[list[last], list[other]] = [list[other]!, list[last]!]
  }
  return list
}

/** How much a pair needs practice: missed ones most, then new ones, then slow ones. */
export function weakness(result: PairResult | undefined): number {
  if (!result?.seen) return 1
  return (result.missed / result.seen) * 3 + Math.min((result.meanMs ?? 0) / 5000, 0.9)
}

/** A round of pairs in random order, `first` limiting it to one starting letter. */
export function drillPairs(
  practice: BlindPractice, letters: readonly string[], count: number,
  { weakest, first, random = Math.random }: { weakest: boolean; first?: string; random?: Random },
): string[] {
  const pairs = shuffled(allPairs(letters).filter((pair) => !first || pair.startsWith(first)), random)
  // Sorting keeps the order of equal pairs, so new ones still come at random.
  if (weakest) pairs.sort((a, b) => weakness(practice.pairs[b]) - weakness(practice.pairs[a]))
  return shuffled(pairs.slice(0, count), random)
}

/** Random pairs without the same letter twice in a row, as in a real memo. */
export function randomPairs(letters: readonly string[], count: number, random: Random = Math.random): string {
  let memo: string[] = []
  while (memo.length < count * 2) {
    memo = [...memo, ...shuffled(letters, random)]
      .filter((letter, index, all) => letter !== all[index - 1])
  }
  return memo.slice(0, count * 2).join('')
}

const FACE_TURNS = ['U', 'D', 'L', 'R', 'F', 'B'].map((face) => [face, `${face}2`, `${face}'`])

/** The letters of a mixed 3×3, by piece type. Only for memory practice: solves use official scrambles. */
export function randomCubeMemo(setup: BlindSetup, random: Random = Math.random) {
  const moves: string[] = []
  let last = -1
  while (moves.length < 40) {
    const face = Math.floor(random() * 6)
    if (face === last) continue
    last = face
    moves.push(FACE_TURNS[face]![Math.floor(random() * 3)]!)
  }
  return bestMemo(moves.join(' '), 3, setup)!.pieces
}

/** Marks the most wanted pairs that were given in the right order. Each one found uses up `step` of the given items. */
function inOrder(wanted: readonly string[], given: readonly (readonly string[])[], step: number): boolean[] {
  const same = (i: number, j: number) => given[j]!.includes(wanted[i]!)
  const best = Array.from({ length: wanted.length + 1 }, () => Array<number>(given.length + step).fill(0))
  for (let i = wanted.length - 1; i >= 0; i -= 1) {
    for (let j = given.length - 1; j >= 0; j -= 1) {
      best[i]![j] = same(i, j) ? best[i + 1]![j + step]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!)
    }
  }
  const right: boolean[] = []
  for (let i = 0, j = 0; i < wanted.length; i += 1) {
    while (j < given.length && !same(i, j) && best[i]![j + 1] === best[i]![j]) j += 1
    const found = j < given.length && same(i, j)
    right.push(found)
    if (found) j += step
  }
  return right
}

/**
 * Marks the pairs that were recalled, typed as letters or words. A forgotten,
 * extra or wrong letter or pair does not make the ones after it wrong.
 */
export function markRecall(memo: string, typed: string, own: BlindSetup['words'] = {}): boolean[] {
  const wanted = pairsOf(memo)
  const { groups, letters } = readRecall(typed, own)
  const asGroups = inOrder(wanted, groups, 1)
  // Without groups to go by, a pair can begin at any letter.
  const inRow = inOrder(wanted, [...letters].map((letter, index, all) => [letter + (all[index + 1] ?? '')]), 2)
  const count = (marks: readonly boolean[]) => marks.filter(Boolean).length
  return count(inRow) > count(asGroups) ? inRow : asGroups
}
