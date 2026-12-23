import type { Solve } from '../../types'
import type { TrainingAttempt } from '../training/types'
import { ATTEMPT_BLOCK_SIZE, SOLVE_BLOCK_SIZE } from './schema'

export interface OrderedBlock<T> {
  blockIndex: number
  records: T[]
}

export interface OrderedBlockPlan<T> {
  puts: OrderedBlock<T>[]
  deleteIndexes: number[]
}

export interface SolveBlock {
  sessionId: string
  blockIndex: number
  solves: Solve[]
  /** Set only on blocks stored for a restore generation. Legacy blocks omit it. */
  generation?: string
}

export interface AttemptBlock {
  blockIndex: number
  attempts: TrainingAttempt[]
  /** Set only on blocks stored for a restore generation. Legacy blocks omit it. */
  generation?: string
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value))
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) sorted[key] = canonicalize(source[key])
    }
    return sorted
  }
  return value
}

/**
 * Same verdict as comparing two `canonicalJson` texts, without building them
 * when the values match. Any difference is decided by `canonicalJson`.
 */
export function sameJson(left: unknown, right: unknown): boolean {
  return sameValue(left, right) || canonicalJson(left) === canonicalJson(right)
}

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((item, index) => sameValue(item, right[index]))
  }
  const a = left as Record<string, unknown>
  const b = right as Record<string, unknown>
  let unmatched = 0
  for (const key of Object.keys(a)) {
    if (a[key] === undefined) continue
    // Reading this key can reach the prototype instead of an own member.
    if (key === '__proto__' || b[key] === undefined || !sameValue(a[key], b[key])) return false
    unmatched += 1
  }
  for (const key of Object.keys(b)) if (b[key] !== undefined) unmatched -= 1
  return unmatched === 0
}

function sameRecord<T>(left: T, right: T): boolean {
  if (Object.is(left, right)) return true
  return canonicalJson(left) === canonicalJson(right)
}

function chunk<T>(records: readonly T[], blockSize: number): OrderedBlock<T>[] {
  const blocks: OrderedBlock<T>[] = []
  for (let index = 0; index < records.length; index += blockSize) {
    blocks.push({
      blockIndex: blocks.length,
      records: records.slice(index, index + blockSize),
    })
  }
  return blocks
}

function isSubsequence(source: readonly string[], target: readonly string[]): boolean {
  let cursor = 0
  for (const id of source) {
    if (id === target[cursor]) cursor += 1
    if (cursor === target.length) return true
  }
  return cursor === target.length
}

/**
 * Plans writes for an append-stable block list.
 *
 * A new tail record touches only the last block (and a new block when that
 * one is full). An in-place edit or a deletion touches only the blocks that
 * contain the changed records. Any other order change rebuilds that list.
 */
export function planOrderedBlocks<T extends { id: string }>(
  previous: readonly OrderedBlock<T>[],
  next: readonly T[],
  blockSize: number,
): OrderedBlockPlan<T> {
  const previousSorted = [...previous].sort(
    (left, right) => left.blockIndex - right.blockIndex,
  )
  const previousRecords = previousSorted.flatMap((block) => block.records)
  if (previousRecords.length === 0) {
    return {
      puts: chunk(next, blockSize),
      deleteIndexes: previousSorted.map((block) => block.blockIndex),
    }
  }
  if (
    previousRecords.length === next.length &&
    previousRecords.every((record, index) => record.id === next[index]?.id)
  ) {
    return planEdits(previousSorted, next)
  }
  if (
    next.length >= previousRecords.length &&
    previousRecords.every((record, index) => sameRecord(record, next[index]))
  ) {
    return planAppend(
      previousSorted,
      next.slice(previousRecords.length),
      blockSize,
    )
  }
  const previousIds = previousRecords.map((record) => record.id)
  const nextIds = next.map((record) => record.id)
  if (
    isSubsequence(previousIds, nextIds) &&
    next.every((record) => {
      const prior = previousRecords.find((candidate) => candidate.id === record.id)
      return prior !== undefined && sameRecord(prior, record)
    })
  ) {
    return planRemove(previousSorted, new Set(nextIds))
  }
  const puts = chunk(next, blockSize)
  const kept = new Set(puts.map((block) => block.blockIndex))
  return {
    puts,
    deleteIndexes: previousSorted
      .map((block) => block.blockIndex)
      .filter((index) => !kept.has(index)),
  }
}

function planEdits<T extends { id: string }>(
  previousSorted: readonly OrderedBlock<T>[],
  next: readonly T[],
): OrderedBlockPlan<T> {
  const puts: OrderedBlock<T>[] = []
  let cursor = 0
  for (const block of previousSorted) {
    let dirty = false
    const records = block.records.map((record) => {
      const replacement = next[cursor]
      cursor += 1
      if (!replacement || sameRecord(record, replacement)) return record
      dirty = true
      return replacement
    })
    if (dirty) puts.push({ blockIndex: block.blockIndex, records })
  }
  return { puts, deleteIndexes: [] }
}

function planAppend<T>(
  previousSorted: readonly OrderedBlock<T>[],
  extra: readonly T[],
  blockSize: number,
): OrderedBlockPlan<T> {
  if (extra.length === 0) return { puts: [], deleteIndexes: [] }
  const blocks = previousSorted.map((block) => ({
    blockIndex: block.blockIndex,
    records: [...block.records],
  }))
  const puts = new Map<number, OrderedBlock<T>>()
  const remember = (block: OrderedBlock<T>) => {
    puts.set(block.blockIndex, {
      blockIndex: block.blockIndex,
      records: [...block.records],
    })
  }
  for (const record of extra) {
    const last = blocks[blocks.length - 1]
    if (!last || last.records.length >= blockSize) {
      const created = {
        blockIndex: last ? last.blockIndex + 1 : 0,
        records: [record],
      }
      blocks.push(created)
      remember(created)
    } else {
      last.records.push(record)
      remember(last)
    }
  }
  return { puts: [...puts.values()], deleteIndexes: [] }
}

function planRemove<T extends { id: string }>(
  previousSorted: readonly OrderedBlock<T>[],
  keep: ReadonlySet<string>,
): OrderedBlockPlan<T> {
  const puts: OrderedBlock<T>[] = []
  const deleteIndexes: number[] = []
  for (const block of previousSorted) {
    const records = block.records.filter((record) => keep.has(record.id))
    if (records.length === block.records.length) continue
    if (records.length === 0) deleteIndexes.push(block.blockIndex)
    else puts.push({ blockIndex: block.blockIndex, records })
  }
  return { puts, deleteIndexes }
}

export function chronologicalSolves(solves: readonly Solve[]): Solve[] {
  return [...solves].reverse()
}

export function planSolveBlocks(
  sessionId: string,
  previous: readonly SolveBlock[],
  nextNewestFirst: readonly Solve[],
): { puts: SolveBlock[]; deleteIndexes: number[] } {
  const planned = planOrderedBlocks(
    previous.map((block) => ({
      blockIndex: block.blockIndex,
      records: block.solves,
    })),
    chronologicalSolves(nextNewestFirst),
    SOLVE_BLOCK_SIZE,
  )
  return {
    puts: planned.puts.map((block) => ({
      sessionId,
      blockIndex: block.blockIndex,
      solves: block.records,
    })),
    deleteIndexes: planned.deleteIndexes,
  }
}

export function solvesFromBlocks(blocks: readonly SolveBlock[]): Solve[] {
  return [...blocks]
    .sort((left, right) => left.blockIndex - right.blockIndex)
    .flatMap((block) => block.solves)
    .reverse()
}

export function planAttemptBlocks(
  previous: readonly AttemptBlock[],
  next: readonly TrainingAttempt[],
): { puts: AttemptBlock[]; deleteIndexes: number[] } {
  const planned = planOrderedBlocks(
    previous.map((block) => ({
      blockIndex: block.blockIndex,
      records: block.attempts,
    })),
    next,
    ATTEMPT_BLOCK_SIZE,
  )
  return {
    puts: planned.puts.map((block) => ({
      blockIndex: block.blockIndex,
      attempts: block.records,
    })),
    deleteIndexes: planned.deleteIndexes,
  }
}

export function attemptsFromBlocks(blocks: readonly AttemptBlock[]): TrainingAttempt[] {
  return [...blocks]
    .sort((left, right) => left.blockIndex - right.blockIndex)
    .flatMap((block) => block.attempts)
}

export function solveBlockKey(sessionId: string, blockIndex: number): string {
  return `${sessionId}\u0000${blockIndex}`
}
