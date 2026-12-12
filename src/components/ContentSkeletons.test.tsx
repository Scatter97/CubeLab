import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AnalyticsSkeleton } from './ContentSkeletons'
import { createDefaultAnalyticsSettings } from '../lib/analyticsSettings'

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
