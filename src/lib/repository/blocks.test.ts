import { describe, expect, it } from 'vitest'
import type { Solve } from '../../types'
import { canonicalJson, planAttemptBlocks, planSolveBlocks, sameJson, solvesFromBlocks } from './blocks'
import { SOLVE_BLOCK_SIZE } from './schema'

function solve(id: string, rawMs = 1000): Solve {
  return {
    id,
    event: '333',
    rawMs,
    penalty: 'none',
    scramble: 'R U',
    comment: '',
    createdAt: Number(id.replace(/\D/g, '')) || 1,
  }
}

describe('sameJson', () => {
  // Small value ranges make equal and nearly equal pairs both common.
  let seed = 7
  const next = (limit: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor(seed / 65_536) % limit
  }
  const leaves = [null, undefined, true, false, 0, -0, 1, Number.NaN, Infinity, '', '0', 'a']
  const random = (depth: number): unknown => {
    const kind = depth === 0 ? 0 : next(3)
    if (kind === 0) return leaves[next(leaves.length)]
    if (kind === 1) return Array.from({ length: next(3) }, () => random(depth - 1))
    const entries: [string, unknown][] = Array.from({ length: next(4) }, () => [
      ['b', 'a', '444', '333bf', 'constructor'][next(5)]!, random(depth - 1),
    ])
    return Object.fromEntries(entries)
  }

  it('always gives the verdict of canonicalJson', () => {
    let same = 0
    for (let index = 0; index < 20_000; index += 1) {
      const left = random(2)
      const right = random(2)
      const expected = canonicalJson(left) === canonicalJson(right)
      if (expected) same += 1
      if (sameJson(left, right) !== expected) throw new Error(`${canonicalJson(left)} / ${canonicalJson(right)}`)
    }
    expect(same).toBeGreaterThan(100)
    expect(same).toBeLessThan(19_900)
  })

  it('handles key order, undefined members and prototype keys', () => {
    expect(sameJson({ a: 1, b: undefined, c: [2] }, { c: [2], a: 1 })).toBe(true)
    expect(sameJson([], {})).toBe(false)
    const own = JSON.parse('{"__proto__":{}}')
    expect(sameJson(own, { c: 1 })).toBe(canonicalJson(own) === canonicalJson({ c: 1 }))
    expect(sameJson(own, {})).toBe(canonicalJson(own) === '{}')
  })
})

describe('solve blocks', () => {
  it('stores 100 solves per block, oldest first', () => {
    expect(SOLVE_BLOCK_SIZE).toBe(100)
    const newestFirst = Array.from({ length: 101 }, (_, index) =>
      solve(`s${101 - index}`, 101 - index),
    )
    const plan = planSolveBlocks('session', [], newestFirst)
    expect(plan.puts.map((block) => block.solves.length)).toEqual([100, 1])
    expect(plan.puts[0]?.solves[0]?.id).toBe('s1')
    expect(plan.puts[1]?.solves[0]?.id).toBe('s101')
    expect(solvesFromBlocks(plan.puts).map((item) => item.id)).toEqual(
      newestFirst.map((item) => item.id),
    )
  })

  it('appends a solve by rewriting only the tail block', () => {
    const initial = planSolveBlocks(
      'session',
      [],
      [solve('s2', 2), solve('s1', 1)],
    )
    const next = planSolveBlocks('session', initial.puts, [
      solve('s3', 3),
      solve('s2', 2),
      solve('s1', 1),
    ])
    expect(next.deleteIndexes).toEqual([])
    expect(next.puts).toHaveLength(1)
    expect(next.puts[0]?.solves.map((item) => item.id)).toEqual(['s1', 's2', 's3'])
  })

  it('edits one solve without rewriting a later block', () => {
    const solves = Array.from({ length: 101 }, (_, index) =>
      solve(`s${101 - index}`, 101 - index),
    )
    const initial = planSolveBlocks('session', [], solves)
    const edited = solves.map((item) =>
      item.id === 's1' ? { ...item, penalty: 'dnf' as const } : item,
    )
    const next = planSolveBlocks('session', initial.puts, edited)
    expect(next.deleteIndexes).toEqual([])
    expect(next.puts.map((block) => block.blockIndex)).toEqual([0])
    expect(next.puts[0]?.solves[0]?.penalty).toBe('dnf')
  })

  it('deletes a solve from its own block', () => {
    const initial = planSolveBlocks('session', [], [
      solve('s3', 3),
      solve('s2', 2),
      solve('s1', 1),
    ])
    const next = planSolveBlocks('session', initial.puts, [
      solve('s3', 3),
      solve('s1', 1),
    ])
    expect(next.puts[0]?.solves.map((item) => item.id)).toEqual(['s1', 's3'])
    expect(solvesFromBlocks(next.puts).map((item) => item.id)).toEqual(['s3', 's1'])
  })
})

describe('training attempt blocks', () => {
  it('appends attempts without rebuilding the earlier block', () => {
    const attempts = Array.from({ length: 3 }, (_, index) => ({
      id: `a${index + 1}`,
    })) as unknown as Parameters<typeof planAttemptBlocks>[1]
    const initial = planAttemptBlocks([], attempts)
    const next = planAttemptBlocks(initial.puts, [
      ...attempts,
      { id: 'a4' } as (typeof attempts)[number],
    ])
    expect(next.puts).toHaveLength(1)
    expect(next.puts[0]?.attempts.map((attempt) => attempt.id)).toEqual([
      'a1',
      'a2',
      'a3',
      'a4',
    ])
  })
})
