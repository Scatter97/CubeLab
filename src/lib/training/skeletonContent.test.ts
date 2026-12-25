import { describe, expect, it } from 'vitest'
import { createEmptyTrainingData } from './storage'
import { trainingSkeletonContent } from './skeletonContent'
import type { TrainingData, TrainingVisit } from './types'

const visit = (id: string, startedAt: number, extra: Partial<TrainingVisit> = {}): TrainingVisit => ({
  version: 1, id, startedAt, endedAt: startedAt + 60_000, startedCategoryId: 'oll:execution',
  categoryIds: ['oll:execution'], attemptIds: ['a'], summaryId: null,
  session: { version: 1, name: 'Session ' + id, cases: [] }, ...extra,
})

describe('trainingSkeletonContent', () => {
  it('describes an empty Hub from the selected set and mode', () => {
    const data = createEmptyTrainingData()
    const hub = trainingSkeletonContent({ data, category: null, statistics: null, split: null })
    expect(hub.categoryName).toBe('OLL Execution')
    expect(hub.caption).toBe('OLL · Execution')
    expect(hub.hasAttempts).toBe(false)
    expect(hub.casesLabel).toBe(`${data.preferences.sets.oll.enabledCaseIds.length} cases selected`)
    expect(hub.sessionAttempts).toBe(0)
    expect(hub.recent).toEqual([])
    expect(hub.session).toBeNull()
    expect(hub.statRows).toEqual([
      { label: 'Single', window: true }, { label: 'mo3', window: true },
      { label: 'ao5', window: true }, { label: 'ao12', window: true },
    ])
    expect(hub.split).toBeNull()
  })

  it('follows a recognition selection and keeps only the newest five completed sessions', () => {
    const empty = createEmptyTrainingData()
    const data: TrainingData = {
      ...empty,
      preferences: { ...empty.preferences, selectedSetId: 'pll', sets: {
        ...empty.preferences.sets, pll: { ...empty.preferences.sets.pll, includeSetupMoves: true },
      } },
      visits: [
        ...Array.from({ length: 5 }, (_, i) => visit('v' + i, 1_000 * (i + 1))),
        visit('v5', 6_000, { categoryIds: ['oll:execution', 'pll:recognition'], attemptIds: ['a', 'b'] }),
        visit('open', 9_000, { endedAt: null }),
        visit('empty', 10_000, { attemptIds: [] }),
        visit('legacy', 11_000, { session: undefined, categoryIds: ['oll:execution', 'pll:recognition'] }),
      ],
    }
    const hub = trainingSkeletonContent({ data, category: null, statistics: null, split: null })
    expect(hub.categoryName).toBe('PLL Recognition')
    expect(hub.caption).toBe('PLL · Recognition')
    expect(hub.setId).toBe('pll')
    expect(hub.recognition).toBe(true)
    // Open, empty and unnamed legacy visits are not listed, as on the Hub.
    expect(hub.recent.map(row => row.name)).toEqual(['Session v5', 'Session v4', 'Session v3', 'Session v2', 'Session v1', 'Session v0'])
    expect(hub.recent[0]!.detail).toBe('OLL execution, PLL recognition + execution · 2 attempts')
    expect(hub.recent[0]).toMatchObject({ type: 'OLL Execution, PLL Recognition (BETA)', attempts: 2 })
    expect(hub.recent[1]!.detail).toBe('OLL execution · 1 attempt')
  })

  it('describes the open session, its caption and the saved statistics rows and split', () => {
    const empty = createEmptyTrainingData()
    const open = visit('open', 5_000, {
      endedAt: null, attemptIds: ['a', 'b'],
      session: { version: 1, name: 'Evening OLL', cases: [
        { caseId: 'oll-1', algorithm: {} }, { caseId: 'oll-2', algorithm: {} },
      ] } as unknown as TrainingVisit['session'],
    })
    const attempt = (id: string, categoryId: string, visitId: string) =>
      ({ id, categoryId, visitId }) as unknown as TrainingData['attempts'][number]
    const data: TrainingData = { ...empty, visits: [open], activeVisitId: 'open', attempts: [
      attempt('a', 'oll:execution', 'open'), attempt('b', 'oll:execution', 'open'),
      attempt('c', 'oll:execution', 'earlier'), attempt('d', 'pll:execution', 'open'),
    ] }
    const statistics = JSON.stringify({ 'oll:execution': {
      rows: ['estimate', 'mean', 'single', 'ao100'], visible: ['estimate', 'mean', 'ao100'], metric: 'raw', current: true, best: false,
    } })
    const workspace = trainingSkeletonContent({ data, category: 'oll:execution', statistics, split: '52' })
    expect(workspace.session).toEqual({ name: 'Evening OLL', detail: 'OLL Execution · 2 cases' })
    expect(workspace.attemptsLabel).toBe('2 attempts this session')
    expect(workspace.sessionAttempts).toBe(2)
    expect(workspace.hasAttempts).toBe(true)
    // Recognition-only rows are skipped in execution; the saved order is kept.
    expect(workspace.statRows).toEqual([{ label: 'Mean successful time', window: false }, { label: 'ao100', window: true }])
    expect(workspace.current).toBe(true)
    expect(workspace.best).toBe(false)
    expect(workspace.split).toBe(52)
    expect(trainingSkeletonContent({ data, category: 'oll:execution', statistics: '{bad', split: '400' }).split).toBeNull()
  })

  it('stays usable without Training data', () => {
    const content = trainingSkeletonContent({ data: null, category: null, statistics: null, split: null })
    expect(content.categoryName).toBe('OLL Execution')
    expect(content.recent).toEqual([])
    expect(content.attemptsLabel).toBeNull()
  })
})
