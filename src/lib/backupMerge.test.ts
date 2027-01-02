import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Session, SessionsData, Solve } from '../types'
import { assignRoundMembership } from './competition'
import { formatMergeSummary, mergeBackupData, totalSkippedDeleted } from './backupMerge'
import { parseMatchesData, type MatchDeletionTombstone } from './multiplayer/storage'
import type { MatchesData } from './multiplayer/types'
import { SeededRandom } from './seededRandom'
import { DEFAULT_SETTINGS, findSessionEventMismatches, parseSessionsData } from './storage'
import {
  appendTrainingAttempt,
  createTrainingAttempt,
  finishTrainingVisit,
} from './training/records'
import {
  calibration as fixtureCalibration,
  closedTrainingHistory,
  FIXTURE_CASE,
  NOW,
  setup as fixtureSetup,
} from './training/persistenceFixtures.test-support'
import { algorithmSnapshotFor } from './training/algorithmSelection'
import { builtInAlgorithmOf } from './training/catalog/trainingAlgorithms'
import { assertTrainingData } from './training/schema'
import { createEmptyTrainingData } from './training/storage'
import { acknowledgeTrainingReport, beginTrainingSession } from './training/visits'
import type { TrainingData } from './training/types'

const BASE_TIME = 1_790_000_000_000

function makeSolve(overrides: Partial<Solve> = {}): Solve {
  const id = overrides.id ?? 'solve-1'
  return {
    id,
    event: '333',
    rawMs: 12_345,
    penalty: 'none',
    scramble: "R U R' U'",
    comment: '',
    createdAt: BASE_TIME,
    ...overrides,
  }
}

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-1',
    name: 'Main',
    event: '333',
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    solves: [],
    ...overrides,
  }
}

function makeSessionsData(
  sessions: Session[],
  activeSessionId = sessions[0]?.id ?? 'session-1',
  extra: Partial<SessionsData> = {},
): SessionsData {
  return {
    activeSessionId,
    sessions,
    ...extra,
  }
}

function loadFixtureMatches(): MatchesData {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), 'tests/fixtures/storage/matches-v1.json'), 'utf8'),
  )
  const parsed = parseMatchesData(raw)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.data
}

function makeSecondTrainingHistory(options: {
  visitId: string
  attemptId: string
  at: number
  rawMs?: number
  calibrationId?: string
  presetId?: string
}): TrainingData {
  const caseId = FIXTURE_CASE.oll
  const algorithm = algorithmSnapshotFor(builtInAlgorithmOf(caseId)!)
  const baseSetup = fixtureSetup('oll', 'execution')
  const attemptSetup = {
    ...baseSetup,
    generatedAt: options.at,
    generatorAlgorithm: algorithm,
    generated: {
      ...baseSetup.generated,
      targetAlgorithmId: algorithm.id,
      targetAlgorithmNotation: algorithm.notation!,
    },
  }
  let data = beginTrainingSession(createEmptyTrainingData(), {
    id: options.visitId,
    at: options.at,
    categoryId: 'oll:execution',
    session: {
      version: 1,
      name: 'Extra session',
      cases: [{ caseId, algorithm }],
    },
  })
  data = appendTrainingAttempt(
    data,
    createTrainingAttempt({
      id: options.attemptId,
      setup: attemptSetup,
      visitId: options.visitId,
      rawMs: options.rawMs ?? 2_345,
      createdAt: options.at + 1_000,
    }),
  )
  data = finishTrainingVisit(data, options.visitId, options.at + 2_000, 'manual')
  data = acknowledgeTrainingReport(data, options.visitId, 'session')
  const calibrations = options.calibrationId
    ? [{ ...fixtureCalibration('oll'), id: options.calibrationId, measuredAt: options.at - 1_000 }]
    : []
  const presets = options.presetId
    ? [
        {
          version: 1 as const,
          id: options.presetId,
          name: 'Custom Preset',
          setId: 'oll' as const,
          caseIds: [caseId],
          includeSetupMoves: false,
          kind: 'user' as const,
          createdAt: options.at,
          updatedAt: options.at,
        },
      ]
    : []
  return { ...data, calibrations, presets }
}

describe('mergeBackupData — solves and sessions', () => {
  it('skips identical duplicates without fabricating metadata or changing primary settings', () => {
    const solve = makeSolve({ id: 's-1' })
    const primarySessions = makeSessionsData([makeSession({ solves: [solve] })])
    const primarySettings = { ...DEFAULT_SETTINGS, holdDurationMs: 420 }
    const incomingSettings = { ...DEFAULT_SETTINGS, holdDurationMs: 900 }

    const result = mergeBackupData({
      primary: { sessions: primarySessions, settings: primarySettings },
      incoming: { sessions: primarySessions, settings: incomingSettings },
      now: BASE_TIME + 50_000,
    })

    expect(result.report.solvesAdded).toBe(0)
    expect(result.report.solvesDuplicateExact).toBe(1)
    expect(result.report.solvesDuplicateCombined).toBe(0)
    expect(result.report.hasOverlap).toBe(true)
    expect(result.report.hasIncomingAdditions).toBe(false)
    expect(result.report.hasChanges).toBe(false)
    expect(result.data.settings.holdDurationMs).toBe(420)
    const kept = result.data.sessions.sessions[0]!.solves[0]!
    expect(kept).toEqual(solve)
    expect(kept.updatedAt).toBeUndefined()
    expect(kept.fieldUpdates).toBeUndefined()
  })

  it('produces the full union for disjoint backups and is idempotent on repeat merge', () => {
    const a = makeSessionsData([
      makeSession({ id: 'sess-a', name: 'Alpha', solves: [makeSolve({ id: 'a1', createdAt: BASE_TIME + 1 })] }),
    ])
    const b = makeSessionsData([
      makeSession({ id: 'sess-b', name: 'Beta', solves: [makeSolve({ id: 'b1', createdAt: BASE_TIME + 2 })] }),
    ])

    const first = mergeBackupData({
      primary: { sessions: a, settings: DEFAULT_SETTINGS },
      incoming: { sessions: b, settings: DEFAULT_SETTINGS },
      now: BASE_TIME + 10_000,
    })
    expect(first.report.solvesAdded).toBe(1)
    expect(first.report.sessionsAdded).toBe(1)
    expect(first.report.hasOverlap).toBe(false)
    expect(first.report.hasIncomingAdditions).toBe(true)
    expect(first.data.sessions.sessions.flatMap((s) => s.solves.map((x) => x.id)).sort()).toEqual([
      'a1',
      'b1',
    ])

    const second = mergeBackupData({
      primary: first.data,
      incoming: { sessions: b, settings: DEFAULT_SETTINGS },
      now: BASE_TIME + 20_000,
    })
    expect(second.report.solvesAdded).toBe(0)
    expect(second.report.solvesDuplicateExact).toBe(1)
    expect(second.report.sessionsAdded).toBe(0)
    expect(second.report.hasChanges).toBe(false)
    expect(second.data.sessions.sessions.flatMap((s) => s.solves.map((x) => x.id)).sort()).toEqual([
      'a1',
      'b1',
    ])
  })

  it('folds differing edits on the same solve ID deterministically regardless of argument order', () => {
    const leftSolve = makeSolve({
      id: 'shared',
      penalty: '+2',
      comment: 'old comment',
      tags: ['lockup'],
      updatedAt: BASE_TIME + 200,
      fieldUpdates: {
        penalty: { updatedAt: BASE_TIME + 200, editorId: 'dev-a' },
        comment: { updatedAt: BASE_TIME + 100, editorId: 'dev-a' },
        tags: { updatedAt: BASE_TIME + 200, editorId: 'dev-a' },
      },
    })
    const rightSolve = makeSolve({
      id: 'shared',
      penalty: 'none',
      comment: 'new comment',
      tags: ['smooth'],
      updatedAt: BASE_TIME + 300,
      fieldUpdates: {
        penalty: { updatedAt: BASE_TIME + 100, editorId: 'dev-b' },
        comment: { updatedAt: BASE_TIME + 300, editorId: 'dev-b' },
        tags: { updatedAt: BASE_TIME + 150, editorId: 'dev-b' },
      },
    })

    const ab = mergeBackupData({
      primary: { sessions: makeSessionsData([makeSession({ solves: [leftSolve] })]), settings: DEFAULT_SETTINGS },
      incoming: { sessions: makeSessionsData([makeSession({ solves: [rightSolve] })]), settings: DEFAULT_SETTINGS },
    })
    const ba = mergeBackupData({
      primary: { sessions: makeSessionsData([makeSession({ solves: [rightSolve] })]), settings: DEFAULT_SETTINGS },
      incoming: { sessions: makeSessionsData([makeSession({ solves: [leftSolve] })]), settings: DEFAULT_SETTINGS },
    })

    expect(ab.data.sessions.sessions[0]!.solves[0]).toEqual(ba.data.sessions.sessions[0]!.solves[0])
    expect(ab.data.sessions.sessions[0]!.solves[0]).toMatchObject({
      id: 'shared',
      penalty: '+2',
      comment: 'new comment',
      tags: ['lockup'],
    })
    expect(ab.report.solvesDuplicateCombined).toBe(1)
  })

  it('matches different solve IDs one-to-one by content key without collapsing pre-existing duplicates', () => {
    const s1 = makeSolve({ id: 'p-1', rawMs: 11_000, scramble: "R U R'", createdAt: BASE_TIME })
    const s2 = makeSolve({ id: 'p-2', rawMs: 11_000, scramble: "R U R'", createdAt: BASE_TIME })
    const s3 = makeSolve({ id: 'p-3', rawMs: 13_000, scramble: "F U F'", createdAt: BASE_TIME + 1000 })

    const i1 = makeSolve({ id: 'i-1', rawMs: 11_000, scramble: "R U R'", createdAt: BASE_TIME })
    const i2 = makeSolve({ id: 'i-2', rawMs: 13_000, scramble: "F U F'", createdAt: BASE_TIME + 1000, comment: 'edited', updatedAt: BASE_TIME + 5000 })
    const i3 = makeSolve({ id: 'i-3', rawMs: 14_000, scramble: "L U L'", createdAt: BASE_TIME + 2000 })

    const merged = mergeBackupData({
      primary: {
        sessions: makeSessionsData([makeSession({ id: 'local-cs', name: 'csTimer', solves: [s1, s2, s3] })]),
        settings: DEFAULT_SETTINGS,
      },
      incoming: {
        sessions: makeSessionsData([makeSession({ id: 'remote-cs', name: 'csTimer', solves: [i1, i2, i3] })]),
        settings: DEFAULT_SETTINGS,
      },
    })

    // Primary's pre-existing duplicate (p-1, p-2) is preserved, i-1 matches one of them,
    // i-2 folds its comment onto p-3, and i-3 joins the overlap session instead of making a new session.
    expect(merged.data.sessions.sessions).toHaveLength(1)
    const solves = merged.data.sessions.sessions[0]!.solves
    expect(solves).toHaveLength(4)
    expect(solves.map((s) => s.id).sort()).toEqual(['i-3', 'p-1', 'p-2', 'p-3'])
    expect(solves.find((s) => s.id === 'p-3')?.comment).toBe('edited')
    expect(merged.report.solvesDuplicateExact).toBe(1)
    expect(merged.report.solvesDuplicateCombined).toBe(1)
    expect(merged.report.solvesAdded).toBe(1)
    expect(merged.report.sessionsAdded).toBe(0)
  })

  it('separates incompatible sessions on ID collision and renames disjoint colliding session names', () => {
    const primary = makeSessionsData([
      makeSession({
        id: 'same-id',
        name: 'Practice',
        event: '333',
        solves: [makeSolve({ id: 'p-1', event: '333' })],
      }),
      makeSession({
        id: 'name-clash-local',
        name: 'OH',
        event: '333oh',
        solves: [makeSolve({ id: 'p-2', event: '333oh' })],
      }),
    ])
    const incoming = makeSessionsData([
      makeSession({
        id: 'same-id',
        name: 'Practice',
        kind: 'phased',
        phases: ['Cross', 'F2L', 'OLL', 'PLL'],
        event: '333',
        solves: [makeSolve({ id: 'i-1', event: '333', phaseSplitsMs: [1000, 4000, 7000] })],
      }),
      makeSession({
        id: 'name-clash-remote',
        name: 'OH',
        event: '333oh',
        solves: [makeSolve({ id: 'i-2', event: '333oh', createdAt: BASE_TIME + 999 })],
      }),
    ])

    const merged = mergeBackupData({
      primary: { sessions: primary, settings: DEFAULT_SETTINGS },
      incoming: { sessions: incoming, settings: DEFAULT_SETTINGS },
    })

    expect(merged.data.sessions.sessions).toHaveLength(4)
    expect(merged.report.sessionsAdded).toBe(2)
    expect(merged.report.sessionsRenamed).toBe(2)
    expect(findSessionEventMismatches(merged.data.sessions)).toEqual([])
    const names = merged.data.sessions.sessions.map((s) => s.name)
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length)
  })

  it('merges competition sessions using assignRoundMembership and drops untouched default placeholders', () => {
    const placeholder = makeSession({
      id: 'default-placeholder',
      name: 'Session 1',
      isAutoCreatedDefault: true,
      createdAt: BASE_TIME,
      updatedAt: BASE_TIME,
      solves: [],
    })
    const incoming = makeSessionsData([
      makeSession({
        id: 'real-1',
        name: 'Session 1',
        solves: [makeSolve({ id: 'r1' })],
      }),
    ])
    const replacedPlaceholder = mergeBackupData({
      primary: { sessions: makeSessionsData([placeholder]), settings: DEFAULT_SETTINGS },
      incoming: { sessions: incoming, settings: DEFAULT_SETTINGS },
    })
    expect(replacedPlaceholder.data.sessions.sessions).toHaveLength(1)
    expect(replacedPlaceholder.data.sessions.sessions[0]!.name).toBe('Session 1')
    expect(replacedPlaceholder.data.sessions.sessions[0]!.id).toBe('real-1')

    const compExisting = makeSession({
      id: 'comp-1',
      name: 'Weekly',
      kind: 'competition',
      competitionFormat: { type: 'ao', size: 5 },
      solves: [],
    })
    compExisting.solves = assignRoundMembership(
      [makeSolve({ id: 'c1', createdAt: BASE_TIME })],
      compExisting,
      compExisting.competitionFormat!,
    )
    const compIncoming = makeSession({
      id: 'comp-1',
      name: 'Weekly',
      kind: 'competition',
      competitionFormat: { type: 'ao', size: 5 },
      solves: [makeSolve({ id: 'c2', createdAt: BASE_TIME + 1000 })],
    })
    const compMerged = mergeBackupData({
      primary: { sessions: makeSessionsData([compExisting]), settings: DEFAULT_SETTINGS },
      incoming: { sessions: makeSessionsData([compIncoming]), settings: DEFAULT_SETTINGS },
    })
    expect(compMerged.data.sessions.sessions[0]!.solves).toHaveLength(2)
    expect(compMerged.data.sessions.sessions[0]!.solves.every((s) => Boolean(s.roundId))).toBe(true)
  })

  it('skips all-duplicate incoming sessions and honors session transfers', () => {
    const shared = makeSolve({ id: 'shared-move', createdAt: BASE_TIME })
    const primary = makeSessionsData([
      makeSession({ id: 'src', name: 'Source', solves: [shared] }),
      makeSession({ id: 'dst', name: 'Dest', solves: [] }),
    ])
    const incoming = makeSessionsData(
      [
        makeSession({ id: 'dup-sess', name: 'Duplicate', solves: [shared] }),
      ],
      'dup-sess',
      {
        sessionTransfers: [
          {
            id: 'tx-1',
            fromSessionId: 'src',
            toSessionId: 'dst',
            solveIds: ['shared-move'],
            transferredAt: BASE_TIME + 5000,
            byDeviceId: 'dev-1',
          },
        ],
      },
    )

    const merged = mergeBackupData({
      primary: { sessions: primary, settings: DEFAULT_SETTINGS },
      incoming: { sessions: incoming, settings: DEFAULT_SETTINGS },
    })
    expect(merged.data.sessions.sessions.map((s) => s.id)).toEqual(['src', 'dst'])
    expect(merged.data.sessions.sessions.find((s) => s.id === 'src')!.solves).toHaveLength(0)
    expect(merged.data.sessions.sessions.find((s) => s.id === 'dst')!.solves.map((s) => s.id)).toEqual([
      'shared-move',
    ])
  })

  it('respects local deletion tombstones by default and includes them when includeDeleted is true', () => {
    const kept = makeSolve({ id: 'kept', createdAt: BASE_TIME })
    const deleted = makeSolve({ id: 'deleted-locally', createdAt: BASE_TIME + 1000 })
    const primary = makeSessionsData([makeSession({ solves: [kept] })])
    const incoming = makeSessionsData([makeSession({ solves: [kept, deleted] })])
    const tombstones = [
      {
        kind: 'solve' as const,
        id: 'deleted-locally',
        deletedAt: BASE_TIME + 2000,
        deletedByDeviceId: 'dev-local',
      },
    ]

    const skipped = mergeBackupData({
      primary: { sessions: primary, settings: DEFAULT_SETTINGS },
      incoming: { sessions: incoming, settings: DEFAULT_SETTINGS },
      solveTombstones: tombstones,
    })
    expect(skipped.report.solvesSkippedDeleted).toBe(1)
    expect(totalSkippedDeleted(skipped.report)).toBe(1)
    expect(skipped.data.sessions.sessions[0]!.solves.map((s) => s.id)).toEqual(['kept'])

    const included = mergeBackupData({
      primary: { sessions: primary, settings: DEFAULT_SETTINGS },
      incoming: { sessions: incoming, settings: DEFAULT_SETTINGS },
      solveTombstones: tombstones,
      includeDeleted: true,
    })
    expect(included.report.solvesSkippedDeleted).toBe(0)
    expect(included.report.solvesAdded).toBe(1)
    expect(included.data.sessions.sessions[0]!.solves.map((s) => s.id).sort()).toEqual([
      'deleted-locally',
      'kept',
    ])
  })

  it('satisfies union, validity, and idempotency invariants on seeded random fixtures', () => {
    const rng = new SeededRandom('backup-merge-property-v1')
    const events = ['333', '222', '444'] as const
    const makePool = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, idx) => {
        const event = events[rng.nextUint32() % events.length]!
        return makeSolve({
          id: `${prefix}-${idx}`,
          event,
          rawMs: 5_000 + (rng.nextUint32() % 20_000),
          scramble: `R U${idx % 3 === 0 ? "'" : ''} F${idx % 2 === 0 ? '2' : ''}`,
          createdAt: BASE_TIME + idx * 1_000,
          penalty: (['none', '+2', 'dnf'] as const)[rng.nextUint32() % 3]!,
        })
      })

    const pool = makePool('sol', 40)
    const buildSide = (side: string): SessionsData => {
      const sessions = events.map((event) =>
        makeSession({
          id: `${side}-${event}`,
          name: `${side.toUpperCase()} ${event}`,
          event,
          solves: [],
        }),
      )
      for (const solve of pool) {
        if (rng.random() < 0.6) {
          const target = sessions.find((s) => s.event === solve.event)!
          target.solves.push(solve)
        }
      }
      return makeSessionsData(sessions)
    }

    const a = buildSide('a')
    const b = buildSide('b')
    const expectedIds = new Set(
      [...a.sessions, ...b.sessions].flatMap((s) => s.solves.map((x) => x.id)),
    )

    const merged = mergeBackupData({
      primary: { sessions: a, settings: DEFAULT_SETTINGS },
      incoming: { sessions: b, settings: DEFAULT_SETTINGS },
      now: BASE_TIME + 999_000,
    })

    const parsed = parseSessionsData(merged.data.sessions)
    expect(parsed).not.toBeNull()
    expect(findSessionEventMismatches(merged.data.sessions)).toEqual([])
    const mergedIds = merged.data.sessions.sessions.flatMap((s) => s.solves.map((x) => x.id))
    expect(new Set(mergedIds).size).toBe(mergedIds.length)
    expect(new Set(mergedIds)).toEqual(expectedIds)

    const again = mergeBackupData({
      primary: merged.data,
      incoming: { sessions: b, settings: DEFAULT_SETTINGS },
      now: BASE_TIME + 1_000_000,
    })
    expect(again.report.solvesAdded).toBe(0)
    expect(again.report.hasChanges).toBe(false)
  })
})

describe('mergeBackupData — Training and matches', () => {
  it('merges Training visits, attempts, calibrations, presets, corrections, and tombstones safely', () => {
    const primaryTraining = closedTrainingHistory('oll')
    const extraTraining = makeSecondTrainingHistory({
      visitId: 'extra-visit',
      attemptId: 'extra-attempt',
      at: NOW + 10_000,
      calibrationId: 'calibration-oll-extra',
      presetId: 'preset-extra',
    })
    const duplicateWithCorrection: TrainingData = {
      ...primaryTraining,
      attempts: primaryTraining.attempts.map((attempt) => ({
        ...attempt,
        result: { status: 'valid', penalty: '+2' as const },
        resultCorrectedAt: NOW + 20_000,
      })),
    }
    const incomingTraining: TrainingData = {
      ...extraTraining,
      attempts: [...duplicateWithCorrection.attempts, ...extraTraining.attempts],
      visits: [...duplicateWithCorrection.visits, ...extraTraining.visits],
      calibrations: [...duplicateWithCorrection.calibrations, ...extraTraining.calibrations],
      recognitionCounts: { oll: 5, pll: 2 },
    }
    assertTrainingData(incomingTraining)

    const baseSessions = makeSessionsData([makeSession({ solves: [makeSolve({ id: 's-1' })] })])
    const skipped = mergeBackupData({
      primary: { sessions: baseSessions, settings: DEFAULT_SETTINGS, training: primaryTraining },
      incoming: { sessions: baseSessions, settings: DEFAULT_SETTINGS, training: incomingTraining },
      trainingTombstones: [
        {
          kind: 'attempt',
          id: 'extra-attempt',
          deletedAt: NOW + 30_000,
          deletedByDeviceId: 'dev-1',
        },
      ],
    })
    expect(skipped.report.trainingAttemptsSkippedDeleted).toBe(1)
    expect(skipped.report.trainingAttemptsAdded).toBe(0)
    expect(skipped.data.training!.attempts).toHaveLength(1)
    expect(skipped.data.training!.attempts[0]!.result).toEqual({ status: 'valid', penalty: '+2' })

    const merged = mergeBackupData({
      primary: { sessions: baseSessions, settings: DEFAULT_SETTINGS, training: primaryTraining },
      incoming: { sessions: baseSessions, settings: DEFAULT_SETTINGS, training: incomingTraining },
      includeDeleted: true,
    })
    assertTrainingData(merged.data.training!)
    expect(merged.report.trainingAttemptsAdded).toBe(1)
    expect(merged.report.trainingAttemptsDuplicate).toBe(1)
    expect(merged.report.trainingVisitsAdded).toBe(1)
    expect(merged.report.trainingCalibrationsAdded).toBe(1)
    expect(merged.report.trainingPresetsAdded).toBe(1)
    expect(merged.data.training!.attempts.map((a) => a.id).sort()).toEqual([
      'extra-attempt',
      'fixture-attempt',
    ])
    expect(merged.data.training!.recognitionCounts?.oll).toBeGreaterThanOrEqual(5)
    expect(formatMergeSummary(merged.report)).toContain('1 Training attempt added')
  })

  it('merges Local multiplayer matches by ID picking higher revision and respecting tombstones', () => {
    const fixture = loadFixtureMatches()
    const baseMatch = fixture.matches[0]!
    const newerRevision = {
      ...baseMatch,
      revision: baseMatch.revision + 2,
      updatedAt: baseMatch.updatedAt + 5_000,
      status: 'completed' as const,
    }
    const extraMatch = {
      ...baseMatch,
      id: 'match-extra',
      createdAt: baseMatch.createdAt + 10_000,
      updatedAt: baseMatch.updatedAt + 10_000,
    }
    const baseSessions = makeSessionsData([makeSession({ solves: [makeSolve({ id: 's-1' })] })])
    const matchTombstones: MatchDeletionTombstone[] = [
      {
        kind: 'match',
        id: 'match-extra',
        deletedAt: baseMatch.updatedAt + 20_000,
        deletedByDeviceId: 'dev-1',
      },
    ]

    const skipped = mergeBackupData({
      primary: { sessions: baseSessions, settings: DEFAULT_SETTINGS, matches: fixture },
      incoming: {
        sessions: baseSessions,
        settings: DEFAULT_SETTINGS,
        matches: { version: 1, matches: [newerRevision, extraMatch], draft: null },
      },
      matchTombstones,
    })
    expect(skipped.report.matchesUpdated).toBe(1)
    expect(skipped.report.matchesSkippedDeleted).toBe(1)
    expect(skipped.data.matches!.matches).toHaveLength(1)
    expect(skipped.data.matches!.matches[0]!.revision).toBe(newerRevision.revision)

    const merged = mergeBackupData({
      primary: { sessions: baseSessions, settings: DEFAULT_SETTINGS, matches: fixture },
      incoming: {
        sessions: baseSessions,
        settings: DEFAULT_SETTINGS,
        matches: { version: 1, matches: [newerRevision, extraMatch], draft: null },
      },
      matchTombstones,
      includeDeleted: true,
    })
    expect(merged.report.matchesAdded).toBe(1)
    expect(merged.report.matchesUpdated).toBe(1)
    expect(merged.data.matches!.matches.map((m) => m.id)).toEqual(['match-extra', baseMatch.id])
  })

  it('preserves locked inspectionPenalty across merges even when the other copy tries to clear penalty', () => {
    const baseSolve = {
      id: 'insp-locked',
      event: '333',
      rawMs: 12_000,
      penalty: '+2' as const,
      inspectionPenalty: '+2' as const,
      scramble: 'R U',
      comment: '',
      createdAt: 1000,
      updatedAt: 1000,
      fieldUpdates: { penalty: { updatedAt: 1000, editorId: 'a' } },
    }
    const { inspectionPenalty: _removed, ...restBase } = baseSolve
    const unlockedCopy = {
      ...restBase,
      penalty: 'none' as const,
      updatedAt: 5000,
      fieldUpdates: { penalty: { updatedAt: 5000, editorId: 'b' } },
    }

    const primarySessions = {
      activeSessionId: 's1',
      sessions: [{ id: 's1', name: 'Main', event: '333', createdAt: 1000, updatedAt: 1000, solves: [baseSolve] }],
    }
    const incomingSessions = {
      activeSessionId: 's1',
      sessions: [{ id: 's1', name: 'Main', event: '333', createdAt: 1000, updatedAt: 5000, solves: [unlockedCopy] }],
    }
    const merged = mergeBackupData({
      primary: { sessions: primarySessions, settings: DEFAULT_SETTINGS },
      incoming: { sessions: incomingSessions, settings: DEFAULT_SETTINGS },
    })
    const result = merged.data.sessions.sessions[0]!.solves[0]!
    expect(result.penalty).toBe('+2')
    expect(result.inspectionPenalty).toBe('+2')
  })
})
