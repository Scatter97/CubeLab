/**
 * Compact fingerprints of solves, to count which solves of a backup this
 * browser already has without keeping a second copy of the history. The rules
 * are those of `backupMerge.ts`: the same ID first, then one-to-one by content.
 */
import type { Session } from '../types'
import { solveContentKey } from './backupMerge'

/** One 53-bit number per solve in each list, in the same order. */
export interface SolveKeys {
  ids: Float64Array<ArrayBuffer>
  contents: Float64Array<ArrayBuffer>
}

/** cyrb53: fast, and wide enough that two of a million solves practically never share a number. */
function hash(text: string): number {
  let high = 0xdeadbeef
  let low = 0x41c6ce57
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    high = Math.imul(high ^ code, 2654435761)
    low = Math.imul(low ^ code, 1597334677)
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909)
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909)
  return 4294967296 * (2097151 & low) + (high >>> 0)
}

export function solveKeys(sessions: readonly Session[]): SolveKeys {
  const solves = sessions.flatMap((session) => session.solves)
  return {
    ids: Float64Array.from(solves, (solve) => hash(solve.id)),
    contents: Float64Array.from(solves, (solve) => hash(solveContentKey(solve))),
  }
}

/** How many solves of the backup are already among the local ones. */
export function countDuplicateSolves(local: SolveKeys, backup: SolveKeys): number {
  const localIds = new Set(local.ids)
  const backupIds = new Set(backup.ids)
  /** Local solves no ID has claimed, by content. */
  const free = new Map<number, number>()
  local.ids.forEach((id, index) => {
    if (backupIds.has(id)) return
    const content = local.contents[index]!
    free.set(content, (free.get(content) ?? 0) + 1)
  })
  let duplicates = 0
  backup.ids.forEach((id, index) => {
    if (!localIds.has(id)) {
      const content = backup.contents[index]!
      const left = free.get(content) ?? 0
      if (left === 0) return
      free.set(content, left - 1)
    }
    duplicates += 1
  })
  return duplicates
}
