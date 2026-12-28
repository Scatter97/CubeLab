import { describe, expect, it } from 'vitest'
import type { Session, SessionsData, Solve } from '../types'
import {
  defaultPhases,
  isPhaseSplits,
  parsePhases,
  phaseMeans,
  phasePresetId,
  phaseTimes,
  resizePhases,
} from './phases'
import {
  addSolve,
  createSession,
  getSessionMergeError,
  mergeSessions,
  reconcileExternalSessions,
  removeSolve,
  restoreSolve,
  splitSession,
} from './sessions'
import { mergeSolveFields } from './solveMerge'

const CFOP = ['Cross', 'F2L', 'OLL', 'PLL']

function solve(id: string, overrides: Partial<Solve> = {}): Solve {
  return { id, event: '333', rawMs: 10_000, penalty: 'none', scramble: 'R U', comment: '', createdAt: 1_700_000_000_000, ...overrides }
}
const phasedSolve = (id: string, overrides: Partial<Solve> = {}) =>
  solve(id, { phaseSplitsMs: [1_000, 6_000, 8_000], ...overrides })

function session(id: string, overrides: Partial<Session> = {}): Session {
  return { id, name: id, event: '333', createdAt: 1, updatedAt: 1, solves: [], ...overrides }
}
const phased = (id: string, overrides: Partial<Session> = {}) =>
  session(id, { kind: 'phased', phases: CFOP, solves: [phasedSolve(`${id}-1`)], ...overrides })

const collection = (...sessions: Session[]): SessionsData => ({ activeSessionId: sessions[0]!.id, sessions })

describe('phase names and times', () => {
  it('suggests a method for the event', () => {
    expect(defaultPhases('333')).toEqual(CFOP)
    expect(defaultPhases('333bf')).toEqual(['Memo', 'Execution'])
    expect(defaultPhases('444')).toEqual(['Phase 1', 'Phase 2'])
    expect(phasePresetId(CFOP)).toBe('cfop')
    expect(phasePresetId(['Cross'])).toBeNull()
  })

  it('tidies names and keeps them when the count changes', () => {
    expect(parsePhases([' Cross ', '', 'x'.repeat(40)])).toEqual(['Cross', 'Phase 2', 'x'.repeat(20)])
    expect(parsePhases(['One'])).toBeNull()
    expect(resizePhases(CFOP, 2)).toEqual(['Cross', 'F2L'])
    expect(resizePhases(CFOP, 5)).toEqual([...CFOP, 'Phase 5'])
  })

  it('accepts only ordered splits inside the solve', () => {
    expect(isPhaseSplits([0, 5, 5, 10], 10)).toBe(true)
    for (const splits of [[], [5, 4], [11], [-1], [Number.NaN], 'x', undefined]) {
      expect(isPhaseSplits(splits, 10)).toBe(false)
    }
  })

  it('gives the length of each phase, which add up to the time', () => {
    expect(phaseTimes(phasedSolve('a'), 4)).toEqual([1_000, 5_000, 2_000, 2_000])
    expect(phaseTimes(phasedSolve('a'), 3)).toBeNull()
    expect(phaseTimes(solve('a'), 4)).toBeNull()
    expect(phaseMeans([
      phasedSolve('a'),
      phasedSolve('b', { phaseSplitsMs: [3_000, 6_000, 8_000] }),
      phasedSolve('c', { penalty: 'dnf', phaseSplitsMs: [1, 2, 3] }),
      solve('d'),
    ], 4)).toEqual([2_000, 4_000, 2_000, 2_000])
    expect(phaseMeans([solve('d')], 4)).toBeNull()
  })
})

describe('phased sessions', () => {
  it('are chosen at creation and never combined with a competition', () => {
    const created = createSession(collection(session('a')), 'Phased', { id: 'new', phases: CFOP })
    expect(created?.data.sessions[1]).toMatchObject({ kind: 'phased', phases: CFOP })
    expect(createSession(collection(session('a')), 'Plain', { id: 'new' })?.data.sessions[1]).not.toHaveProperty('phases')
    const both = createSession(collection(session('a')), 'Both', {
      id: 'new', phases: CFOP, competitionFormat: { type: 'ao', size: 5 },
    })
    expect(both?.data.sessions[1]?.kind).toBe('competition')
    expect(both?.data.sessions[1]).not.toHaveProperty('phases')
  })

  it('store splits, and an ordinary session never does', () => {
    const stored = (target: Session, added: Solve) => addSolve(collection(target), added).sessions[0]!.solves[0]!
    expect(stored(phased('p'), phasedSolve('new')).phaseSplitsMs).toEqual([1_000, 6_000, 8_000])
    expect(stored(session('a'), phasedSolve('new'))).toMatchObject({ id: 'new', rawMs: 10_000 })
    expect(stored(session('a'), phasedSolve('new'))).not.toHaveProperty('phaseSplitsMs')
    expect(stored(phased('p'), phasedSolve('new', { phaseSplitsMs: [1] }))).not.toHaveProperty('phaseSplitsMs')
  })

  it('keep splits through delete and Undo', () => {
    const data = collection(phased('p'))
    const { data: without, removed } = removeSolve(data, 'p-1')!
    expect(without.sessions[0]!.solves).toEqual([])
    const restored = restoreSolve(without, 'p', removed.solve, removed.index)!
    expect(restored.sessions[0]!.solves[0]).toMatchObject(phasedSolve('p-1'))
  })

  it('merge only with the same number of phases, and refuse without changing anything', () => {
    const data = collection(phased('p'), phased('same', { phases: ['A', 'B', 'C', 'D'] }), phased('two', {
      phases: ['Memo', 'Execution'], solves: [phasedSolve('two-1', { phaseSplitsMs: [4_000] })],
    }), session('plain', { solves: [solve('plain-1')] }))
    expect(getSessionMergeError(data, 'p', ['plain'])).toMatch(/no phase times/)
    expect(getSessionMergeError(data, 'plain', ['p'])).toMatch(/only a phased session can keep/)
    expect(getSessionMergeError(data, 'p', ['two'])).toMatch(/2 phases and the destination has 4/)
    for (const [target, source] of [['p', 'plain'], ['plain', 'p'], ['p', 'two']]) {
      expect(mergeSessions(data, target!, [source!])).toBeNull()
    }
    const merged = mergeSessions(data, 'p', ['same'])!
    expect(merged.sessions[0]).toMatchObject({ kind: 'phased', phases: CFOP })
    expect(merged.sessions[0]!.solves.map((item) => [item.id, item.phaseSplitsMs])).toEqual(expect.arrayContaining([
      ['p-1', [1_000, 6_000, 8_000]], ['same-1', [1_000, 6_000, 8_000]],
    ]))
  })

  it('split into another phased session with the same phases', () => {
    const result = splitSession(collection(phased('p', { solves: [phasedSolve('b'), phasedSolve('a')] })), 'p', 'Part', ['a'], { id: 'part' })!
    expect(result.data.sessions.map((item) => [item.id, item.kind, item.phases, item.solves])).toEqual([
      ['p', 'phased', CFOP, [phasedSolve('b')]],
      ['part', 'phased', CFOP, [phasedSolve('a')]],
    ])
  })

  it('keep the splits of a solve recorded while another tab changed the sessions', () => {
    const baseline = collection(phased('p'))
    const local = addSolve(baseline, phasedSolve('during'))
    const added = (external: SessionsData) => reconcileExternalSessions({ external, local, baseline })
      .sessions.find((item) => item.solves.some((entry) => entry.id === 'during'))!
    expect(added(baseline).solves[0]).toMatchObject(phasedSolve('during'))
    // The session is gone there, so the solve goes to a recovered phased session.
    expect(added(collection(session('other')))).toMatchObject({ kind: 'phased', phases: CFOP, solves: [{ phaseSplitsMs: [1_000, 6_000, 8_000] }] })
  })

  it('keep the splits of the time that wins when two copies of a solve meet', () => {
    const update = (updatedAt: number) => ({ fieldUpdates: { rawMs: { updatedAt, editorId: 'e' } } })
    const plain = solve('a')
    expect(mergeSolveFields(plain, phasedSolve('a')).phaseSplitsMs).toEqual([1_000, 6_000, 8_000])
    expect(mergeSolveFields(phasedSolve('a'), plain).phaseSplitsMs).toEqual([1_000, 6_000, 8_000])
    const older = phasedSolve('a', update(1))
    const newer = phasedSolve('a', { ...update(2), rawMs: 5_000, phaseSplitsMs: [1, 2, 3] })
    expect(mergeSolveFields(older, newer)).toMatchObject({ rawMs: 5_000, phaseSplitsMs: [1, 2, 3] })
    expect(mergeSolveFields(newer, older)).toMatchObject({ rawMs: 5_000, phaseSplitsMs: [1, 2, 3] })
    expect(mergeSolveFields(older, solve('a', { ...update(2), rawMs: 5_000 }))).not.toHaveProperty('phaseSplitsMs')
  })
})
