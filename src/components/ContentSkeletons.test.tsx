import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AnalyticsSkeleton, TrainingSkeleton } from './ContentSkeletons'
import { createDefaultAnalyticsSettings } from '../lib/analyticsSettings'
import { createEmptyTrainingData } from '../lib/training/storage'
import type { TrainingData } from '../lib/training/types'

const sections = createDefaultAnalyticsSettings().sections

it('reserves only available averages and skips the plot for an empty event', () => {
  for (const [count, heroes, details] of [[0, 0, 0], [4, 2, 8], [12, 4, 8], [1000, 5, 10]] as const) {
    const html = renderToStaticMarkup(<AnalyticsSkeleton count={count} sections={sections} />)
    expect(html.match(/analytics-stat is-hero/g) ?? []).toHaveLength(heroes)
    expect(html.match(/analytics-stat is-detail/g) ?? []).toHaveLength(details)
    expect(html.includes('analytics-chart-plot')).toBe(count > 0)
    expect(html).not.toMatch(/<(button|input|select|a)\b/)
  }
})

it('reflects customized sections and keeps algorithm loading separate', () => {
  const custom = sections.map(section => ({ ...section, visible: section.id === 'sessions' }))
  const html = renderToStaticMarkup(<AnalyticsSkeleton count={10} sections={custom} />)
  expect(html).toContain('Session comparison')
  expect(html).not.toContain('Statistics overview')
  expect(html).not.toContain('Time progression')
  const algorithms = renderToStaticMarkup(<AnalyticsSkeleton algorithms />)
  expect(algorithms).toContain('Practice summary')
  expect(algorithms).not.toContain('analytics-overview')
})

it('mirrors the Training Hub with its saved labels and no controls', () => {
  const data = createEmptyTrainingData()
  const html = renderToStaticMarkup(<TrainingSkeleton data={data} category={null} />)
  expect(html).toContain('class="training-hub training-skeleton is-one-page"')
  expect(html).toContain('Training Hub')
  expect(html).toContain('OLL Execution statistics')
  expect(html).toContain(`${data.preferences.sets.oll.enabledCaseIds.length} cases selected`)
  expect(html).toContain('No practice yet.')
  expect(html).toContain('Completed sessions appear here.')
  expect(html.match(/is-active/g)).toHaveLength(2)
  expect(html).not.toMatch(/<(button|input|select|a)\b|tabindex|role="separator"/)
  const cstimer = renderToStaticMarkup(<TrainingSkeleton data={data} category={null} cstimerLayout />)
  expect(cstimer).toContain('training-hub-mode-tag">OLL · Execution<')
  for (const other of [cstimer, renderToStaticMarkup(<TrainingSkeleton data={data} category={null} phone />)]) {
    expect(other).not.toContain('is-one-page')
    expect(other).toContain('Session setup')
  }
})

it('mirrors the open Training workspace with its session and statistics rows', () => {
  const empty = createEmptyTrainingData()
  const data: TrainingData = {
    ...empty, activeVisitId: 'open', visits: [{
      version: 1, id: 'open', startedAt: 1, endedAt: null, startedCategoryId: 'oll:execution',
      categoryIds: ['oll:execution'], attemptIds: [], summaryId: null,
      session: { version: 1, name: 'Evening OLL', cases: [] },
    }],
  }
  const html = renderToStaticMarkup(<TrainingSkeleton data={data} category="oll:execution" workspace />)
  expect(html).toContain('class="workspace training-workspace training-skeleton"')
  expect(html).toContain('Evening OLL')
  expect(html).toContain('OLL Execution · 0 cases')
  expect(html).toContain('0 attempts this session')
  for (const label of ['Single', 'mo3', 'ao5', 'ao12']) expect(html).toContain(`stat-label">${label}<`)
  expect(html).toContain('No attempts yet.')
  expect(html).not.toMatch(/<(button|input|select|a)\b|tabindex|role="separator"/)
})
