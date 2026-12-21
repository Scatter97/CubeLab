import { describe, expect, it } from 'vitest'
import type { SessionsData, Solve } from '../types'
import {
  correctImportedSolveEvents,
  createCustomEvent,
  csTimerCustomEventId,
  deleteCustomEvent,
  findImportedEventCorrections,
  getCustomEventNameError,
  parseCustomEvents,
  reassignSessionsEvent,
  renameCustomEvent,
  resolveCsTimerEvent,
  setCustomEventPlaceholder,
} from './customEvents'

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    id: 'solve-1',
    event: '333',
    rawMs: 12_000,
    penalty: 'none',
    scramble: 'R U',
    comment: 'keep me',
    createdAt: 1_700_000_000_000,
    ...overrides,
  }
}

function data(overrides: Partial<SessionsData> = {}): SessionsData {
  return {
    activeSessionId: 'session-1',
    sessions: [
      {
        id: 'session-1',
        name: 'Session 1',
        event: '333',
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
        solves: [solve()],
      },
    ],
    ...overrides,
  }
}

describe('custom event definitions', () => {
  it('creates, renames and updates a placeholder without touching solves', () => {
    const created = createCustomEvent(data(), {
      name: '  Redi  ',
      placeholder: '',
      id: 'custom:redi',
      now: 100,
    })
    expect(created).not.toBeNull()
    if (!created) return
    expect(created.data.customEvents).toEqual([
      expect.objectContaining({ id: 'custom:redi', name: 'Redi', placeholder: '' }),
    ])
    expect(created.data.sessions).toEqual(data().sessions)

    const renamed = renameCustomEvent(created.data, 'custom:redi', 'Redi Cube', 200, 'laptop')
    expect(renamed?.customEvents?.[0]).toMatchObject({
      name: 'Redi Cube',
      updatedAt: 200,
      fieldUpdates: { name: { updatedAt: 200, editorId: 'laptop' } },
    })
    const withPlaceholder = setCustomEventPlaceholder(renamed!, 'custom:redi', 'No scramble yet', 300, 'laptop')
    expect(withPlaceholder?.customEvents?.[0]).toMatchObject({
      placeholder: 'No scramble yet',
      updatedAt: 300,
      fieldUpdates: {
        name: { updatedAt: 200, editorId: 'laptop' },
        placeholder: { updatedAt: 300, editorId: 'laptop' },
      },
    })
    expect(withPlaceholder?.sessions).toEqual(data().sessions)
  })

  it('rejects duplicate names and malformed input', () => {
    const withEvent = createCustomEvent(data(), { name: 'Redi', id: 'custom:redi' })!.data
    expect(getCustomEventNameError('redi', withEvent.customEvents!)).toMatch(/already exists/i)
    expect(getCustomEventNameError('3×3', withEvent.customEvents!)).toMatch(/built-in/i)
    expect(getCustomEventNameError('FTO', withEvent.customEvents!)).toMatch(/built-in/i)
    expect(createCustomEvent(withEvent, { name: 'Redi' })).toBeNull()
    expect(parseCustomEvents([{ id: 'not-custom', name: 'x', createdAt: 1, updatedAt: 1 }])).toEqual([])
    expect(parseCustomEvents([{ id: 'custom:ok', name: '', createdAt: 1, updatedAt: 1 }])).toEqual([])
  })

  it('blocks deletion while sessions or solves still reference the event', () => {
    const withEvent = createCustomEvent(data(), { name: 'Redi', id: 'custom:redi' })!.data
    const referenced: SessionsData = {
      ...withEvent,
      sessions: [
        {
          ...withEvent.sessions[0]!,
          event: 'custom:redi',
          solves: [solve({ event: 'custom:redi' })],
        },
      ],
    }
    expect(deleteCustomEvent(referenced, 'custom:redi')).toEqual({
      error: expect.stringMatching(/reassign/i),
    })
    const unused = {
      ...withEvent,
      sessions: [{ ...withEvent.sessions[0]!, solves: [] }],
    }
    expect(deleteCustomEvent(unused, 'custom:redi')).toEqual({
      data: { ...unused, customEvents: [] },
    })
  })

  it('reassigns whole sessions while preserving solve data', () => {
    const withEvent = createCustomEvent(data(), { name: 'Redi', id: 'custom:redi' })!.data
    const reassigned = reassignSessionsEvent(withEvent, ['session-1'], 'custom:redi', 500, 'laptop')
    expect(reassigned?.sessions[0]).toMatchObject({
      event: 'custom:redi',
      updatedAt: 500,
      fieldUpdates: { event: { updatedAt: 500, editorId: 'laptop' } },
    })
    expect(reassigned?.sessions[0]!.solves[0]).toMatchObject({
      event: 'custom:redi',
      rawMs: 12_000,
      penalty: 'none',
      scramble: 'R U',
      comment: 'keep me',
      createdAt: 1_700_000_000_000,
      fieldUpdates: { event: { updatedAt: 500, editorId: 'laptop' } },
    })
    expect(reassignSessionsEvent(withEvent, ['session-1'], 'custom:missing')).toBeNull()
  })
})

describe('csTimer custom event mapping', () => {
  it('derives stable IDs for unknown and missing identifiers', () => {
    expect(csTimerCustomEventId('oll')).toBe(csTimerCustomEventId(' OLL '))
    expect(csTimerCustomEventId('oll')).not.toBe(csTimerCustomEventId('pll'))
    expect(csTimerCustomEventId('')).toBe('custom:cstimer:unspecified')
    expect(csTimerCustomEventId('')).toBe(csTimerCustomEventId('   '))
  })

  it('never maps a missing or unknown type to 3×3', () => {
    for (const scrType of ['', '   ', 'oll', 'unsupported-puzzle']) {
      const resolved = resolveCsTimerEvent({ scrType, definitions: [], now: 1 })
      expect(resolved.resolution.eventId).not.toBe('333')
      expect(resolved.resolution.eventId).toMatch(/^custom:/)
    }
    expect(
      resolveCsTimerEvent({ scrType: '333', definitions: [], now: 1 }).resolution,
    ).toEqual({ eventId: '333', created: false })
  })

  it('reuses existing definitions and keeps distinct types separate', () => {
    const first = resolveCsTimerEvent({ scrType: 'redi', definitions: [], now: 1 })
    const second = resolveCsTimerEvent({
      scrType: 'other',
      definitions: first.definitions,
      now: 2,
    })
    expect(first.definitions).toHaveLength(1)
    expect(second.definitions).toHaveLength(2)
    expect(new Set(second.definitions.map((item) => item.id)).size).toBe(2)

    const repeated = resolveCsTimerEvent({
      scrType: 'redi',
      definitions: second.definitions,
      now: 3,
    })
    expect(repeated.definitions).toEqual(second.definitions)
    expect(repeated.resolution.created).toBe(false)
  })
})

describe('automatic imported solve correction', () => {
  it('uses original csTimer metadata, never solve duration', () => {
    const withEvent = createCustomEvent(data(), { name: 'Redi', id: csTimerCustomEventId('redi') })!.data
    const imported: SessionsData = {
      ...withEvent,
      customEvents: [],
      sessions: [
        {
          ...withEvent.sessions[0]!,
          solves: [
            solve({
              event: '333',
              importSource: {
                provider: 'cstimer',
                scrType: 'redi',
                sessionNumber: 1,
                solveIndex: 0,
              },
            }),
          ],
        },
      ],
    }
    expect(findImportedEventCorrections(imported)).toEqual([
      {
        solveId: 'solve-1',
        sessionId: 'session-1',
        scrType: 'redi',
        targetEvent: csTimerCustomEventId('redi'),
      },
    ])

    const corrected = correctImportedSolveEvents(imported, 500, 'laptop')
    expect(corrected.movedCount).toBe(1)
    expect(corrected.data.customEvents?.[0]?.id).toBe(csTimerCustomEventId('redi'))
    const moved = corrected.data.sessions.flatMap((session) => session.solves)[0]!
    expect(moved).toMatchObject({
      id: 'solve-1',
      event: csTimerCustomEventId('redi'),
      rawMs: 12_000,
      scramble: 'R U',
      comment: 'keep me',
      createdAt: 1_700_000_000_000,
    })
    expect(findImportedEventCorrections(corrected.data)).toEqual([])
  })

  it('does nothing when provenance is missing', () => {
    const input = data()
    const result = correctImportedSolveEvents(input, 500, 'laptop')
    expect(result.movedCount).toBe(0)
    expect(result.data).toBe(input)
  })
})
