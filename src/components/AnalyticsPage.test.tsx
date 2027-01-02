import { pressOutside } from '../test/select'
import { useState } from 'react'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AnalyticsPage from './AnalyticsPage'
import * as analytics from '../lib/analytics'
import { DEFAULT_SETTINGS } from '../lib/storage'
import { createDefaultAnalyticsSettings } from '../lib/analyticsSettings'
import type { Session, Settings, Solve } from '../types'

const NOW = new Date(2026, 10, 3, 12).getTime()

function solve(
  id: string,
  rawMs: number,
  offsetMs: number,
  event: '333' | '222' = '333',
  penalty: Solve['penalty'] = 'none',
): Solve {
  return {
    id,
    event,
    rawMs,
    penalty,
    scramble: `Scramble ${id}`,
    comment: id === 'a3' ? 'Look ahead' : '',
    createdAt: NOW + offsetMs,
  }
}

const sessions: Session[] = [
  {
    id: 'a',
    name: 'Morning',
    event: '333',
    createdAt: NOW - 10_000,
    updatedAt: NOW,
    solves: [
      solve('a5', 13_000, -1_000),
      solve('a4', 12_000, -2_000, '333', 'dnf'),
      solve('a3', 11_500, -3_000),
      solve('a2', 11_000, -4_000),
      solve('a1', 10_000, -5_000),
    ],
  },
  {
    id: 'b',
    name: 'Evening',
    event: '333',
    createdAt: NOW - 10_000,
    updatedAt: NOW,
    solves: [
      solve('b2', 20_000, -1_500),
      solve('b1', 19_000, -2_500),
    ],
  },
  {
    id: 'c',
    name: 'Two by two',
    event: '222',
    createdAt: NOW - 10_000,
    updatedAt: NOW,
    solves: [solve('c1', 4_000, -1_200, '222')],
  },
]

function Harness({
  initial = DEFAULT_SETTINGS,
  data = sessions,
}: {
  initial?: Settings
  data?: Session[]
}) {
  const [settings, setSettings] = useState<Settings>(initial)
  return (
    <AnalyticsPage
      sessions={data}
      initialEvent="333"
      settings={settings}
      onChange={(next) =>
        setSettings((previous) => ({ ...previous, ...next }))
      }
    />
  )
}

function selectAnalysis(name: string) {
  fireEvent.click(screen.getByRole('tab', { name }))
}

function chooseOption(testId: string, value: string) {
  fireEvent.click(screen.getByTestId(testId))
  fireEvent.click(screen.getByTestId(`${testId}-option-${value}`))
}

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = true
    }),
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = false
    }),
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('AnalyticsPage', () => {
  it('breaks down phased solves and shows the step times of the one opened', () => {
    const phases = ['Cross', 'F2L', 'Last layer']
    render(<Harness data={[...sessions, {
      id: 'steps', name: 'Steps', event: '333', kind: 'phased', phases, createdAt: NOW, updatedAt: NOW,
      solves: Array.from({ length: 24 }, (_, index) => ({
        ...solve(`step-${index}`, 12_000 + (index % 3) * 100, -10_000 - index), phaseSplitsMs: [2_000, 9_000],
      })),
    }]} />)
    selectAnalysis('Solve breakdown')
    expect(screen.getByTestId('solve-breakdown-table')).toHaveTextContent('F2L7.00')
    expect(screen.getByRole('heading', { name: 'Practice Last layer' })).toBeVisible()
    const chart = within(screen.getByTestId('solve-breakdown-chart')).getByRole('group', { name: /^Mean of 12 solves/ })
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    fireEvent.keyDown(chart, { key: 'Enter' })
    expect(screen.getByTestId('solve-phases')).toHaveTextContent('Cross2.00F2L7.00Last layer3.00')
  })

  it('keeps the overview visible and shows one selected analysis at a time', () => {
    render(<Harness />)
    expect(screen.getByRole('heading', { name: 'Analytics' })).toBeVisible()
    expect(screen.getByText('7 matching solves')).toBeVisible()
    expect(
      within(screen.getByTestId('analytics-overview')).getByText('7'),
    ).toBeVisible()
    expect(screen.getByTestId('analytics-section-overview')).toBeVisible()
    expect(
      screen.getByRole('tab', { name: 'Time progression' }),
    ).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('analytics-section-progression')).toBeVisible()
    expect(screen.queryByTestId('analytics-section-explorer')).toBeNull()
    expect(
      screen.queryByRole('tab', { name: 'Solve explorer' }),
    ).toBeNull()

    selectAnalysis('Solve time distribution')
    expect(screen.getByTestId('analytics-section-distribution')).toBeVisible()
    expect(screen.queryByTestId('analytics-section-progression')).toBeNull()
  })

  it('calculates an analysis only after that section is selected', () => {
    const histogram = vi.spyOn(analytics, 'buildHistogram')
    const consistency = vi.spyOn(analytics, 'computeConsistency')
    const advanced = vi.spyOn(analytics, 'computeAdvanced')
    const activity = vi.spyOn(analytics, 'buildActivity')

    render(<Harness />)
    expect(histogram).not.toHaveBeenCalled()
    expect(consistency).not.toHaveBeenCalled()
    expect(advanced).not.toHaveBeenCalled()
    expect(activity).not.toHaveBeenCalled()

    selectAnalysis('Solve time distribution')
    expect(histogram).toHaveBeenCalledTimes(1)
    expect(consistency).not.toHaveBeenCalled()
    expect(advanced).not.toHaveBeenCalled()

    selectAnalysis('Consistency')
    expect(consistency).toHaveBeenCalledTimes(1)
    expect(advanced).not.toHaveBeenCalled()

    selectAnalysis('Advanced analytics')
    expect(advanced).toHaveBeenCalledTimes(1)
    expect(activity).not.toHaveBeenCalled()

    selectAnalysis('Practice activity')
    expect(activity).toHaveBeenCalledTimes(1)
  })

  it('shares one prepared rolling-series build across the averages views', () => {
    const trend = vi.spyOn(analytics, 'buildAnalyticsTrend')
    const rebuild = vi.spyOn(analytics, 'buildAnalyticsAverages')
    const renderWith = (settings: Settings) => (
      <AnalyticsPage
        sessions={sessions}
        initialEvent="333"
        settings={settings}
        onChange={() => {}}
      />
    )
    const view = render(renderWith(DEFAULT_SETTINGS))

    // One prepared build carries the five standard series for the overview
    // and every analysis view; nothing rebuilds rolling averages.
    expect(trend).toHaveBeenCalledTimes(1)
    expect(trend.mock.calls[0]?.[1]).toEqual([5, 12, 50, 100, 1_000])
    expect(rebuild).not.toHaveBeenCalled()

    selectAnalysis('Average progression')
    expect(rebuild).not.toHaveBeenCalled()
    selectAnalysis('Historical personal bests')
    expect(rebuild).not.toHaveBeenCalled()
    selectAnalysis('Time progression')
    fireEvent.click(screen.getByRole('button', { name: 'ao100' }))
    expect(rebuild).not.toHaveBeenCalled()
    expect(screen.getByTestId('analytics-progression')).toBeVisible()

    // Changing a trimming rule invalidates the prepared result exactly once;
    // views keep consuming the refreshed series.
    view.rerender(
      renderWith({ ...DEFAULT_SETTINGS, averageTrimBetter: '0' }),
    )
    expect(trend).toHaveBeenCalledTimes(2)
    expect(rebuild).not.toHaveBeenCalled()

    view.unmount()
    trend.mockRestore()
    rebuild.mockRestore()
  })

  it('refreshes relative filters and the current streak at local midnight', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    render(<Harness />)

    chooseOption('analytics-date-range', 'today')
    expect(screen.getByText('7 matching solves')).toBeVisible()

    selectAnalysis('Practice activity')
    expect(screen.getByText('Current streak')).toBeVisible()
    expect(screen.getByText('1 d')).toBeVisible()

    act(() => {
      vi.setSystemTime(new Date(NOW + 2 * 86_400_000))
      vi.advanceTimersByTime(2 * 86_400_000)
    })

    expect(screen.getByText('0 matching solves')).toBeVisible()
    expect(screen.getByText('0 d')).toBeVisible()
  })

  it('bounds the activity calendar and keeps the full history navigable', () => {
    const oldDate = new Date(2026, 0, 1 - 100_000)
    const longSession: Session = {
      id: 'long-range',
      name: 'Long range',
      event: '333',
      createdAt: NOW - 10_000,
      updatedAt: NOW,
      solves: [
        solve('new', 10_000, 0),
        solve('old', 11_000, oldDate.getTime() - NOW),
      ],
    }
    render(<Harness data={[longSession]} />)
    selectAnalysis('Practice activity')

    const navigation = screen.getByRole('group', {
      name: 'Activity calendar range',
    })
    expect(navigation).toBeVisible()
    const region = screen.getByRole('region', {
      name: /Daily solve activity/,
    })
    expect(
      region.querySelectorAll('.analytics-heatmap-cell').length,
    ).toBeLessThanOrEqual(analytics.ACTIVITY_CALENDAR_WINDOW_DAYS + 12)
    const initialRange = screen.getByTestId('activity-heatmap-range')
      .textContent

    fireEvent.click(within(navigation).getByRole('button', { name: 'Earliest' }))
    expect(screen.getByTestId('activity-heatmap-range').textContent).not.toBe(
      initialRange,
    )
    expect(screen.getByTestId('activity-heatmap-range').textContent).toContain(
      String(oldDate.getFullYear()),
    )
    expect(
      within(navigation).getByRole('button', { name: 'Earliest' }),
    ).toBeDisabled()

    fireEvent.click(within(navigation).getByRole('button', { name: 'Latest' }))
    expect(screen.getByTestId('activity-heatmap-range').textContent).not.toContain(
      String(oldDate.getFullYear()),
    )
    expect(
      within(navigation).getByRole('button', { name: 'Latest' }),
    ).toBeDisabled()
    expect(
      region.querySelectorAll('.analytics-heatmap-cell').length,
    ).toBeLessThanOrEqual(analytics.ACTIVITY_CALENDAR_WINDOW_DAYS + 12)
  })

  it('orders filters as event, session type, sessions, date, last solves and penalty', () => {
    render(<Harness />)
    const field = (testId: string) =>
      screen.getByTestId(testId).closest('.analytics-filter-field')
    const event = field('analytics-event')!
    const kind = field('analytics-session-kind')!
    const sessions = field('analytics-sessions-trigger')!
    const date = field('analytics-date-range')!
    const limit = field('analytics-solve-limit')!
    const penalty = field('analytics-penalty')!

    expect(event.compareDocumentPosition(kind)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(kind.compareDocumentPosition(sessions)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(sessions.compareDocumentPosition(date)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(date.compareDocumentPosition(limit)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(limit.compareDocumentPosition(penalty)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('updates the overview and selected analysis from global filters and resets them', () => {
    render(<Harness />)
    chooseOption('analytics-event', '222')
    expect(screen.getByText('1 matching solve')).toBeVisible()
    expect(screen.getByTestId('analytics-overview')).toHaveTextContent(
      'Total solves1',
    )

    fireEvent.click(screen.getByTestId('analytics-reset-filters'))
    expect(screen.getByText('7 matching solves')).toBeVisible()

    chooseOption('analytics-penalty', 'dnf')
    expect(screen.getByText('1 matching solve')).toBeVisible()
    expect(screen.getByTestId('analytics-overview')).toHaveTextContent(
      '100.0%',
    )
  })

  it('leaves unofficial sessions out until they are made official again', () => {
    const marked = sessions.map((session) =>
      session.id === 'b' ? { ...session, unofficial: true } : session,
    )
    const { rerender } = render(<Harness data={sessions} />)
    fireEvent.click(screen.getByTestId('analytics-sessions-trigger'))
    expect(screen.getByTestId('analytics-session-option-b')).toBeInTheDocument()
    expect(screen.queryByTestId('analytics-unofficial-note')).toBeNull()

    rerender(<Harness data={marked} />)
    expect(screen.queryByTestId('analytics-session-option-b')).toBeNull()
    expect(screen.getByTestId('analytics-unofficial-note')).toHaveTextContent(
      '1 unofficial session is not included.',
    )
    expect(screen.queryByText('Evening')).toBeNull()

    rerender(<Harness data={sessions} />)
    expect(screen.getByTestId('analytics-session-option-b')).toBeInTheDocument()
  })

  it('offers a tag filter once a solve has a tag, keeps it across events and resets it', () => {
    const { unmount } = render(<Harness />)
    expect(screen.queryByTestId('analytics-tags-trigger')).toBeNull()
    unmount()

    const tags: Record<string, string[]> = { a5: ['Lockup'], b2: ['Lockup', 'pop'] }
    render(<Harness data={sessions.map((session) => ({
      ...session, solves: session.solves.map((item) => tags[item.id] ? { ...item, tags: tags[item.id]! } : item),
    }))} />)
    expect(screen.getByText('7 matching solves')).toBeVisible()
    const trigger = screen.getByTestId('analytics-tags-trigger')
    fireEvent.click(trigger)
    const menu = screen.getByRole('group', { name: 'Tag filter' })
    expect(within(menu).getAllByRole('checkbox').map((box) => box.parentElement!.textContent)).toEqual([
      'Lockup2 solves', 'pop1 solve',
    ])
    fireEvent.click(within(menu).getByRole('checkbox', { name: /Lockup/ }))
    expect(screen.getByText('2 matching solves')).toBeVisible()
    fireEvent.click(within(menu).getByRole('radio', { name: 'Without' }))
    expect(screen.getByText('5 matching solves')).toBeVisible()
    expect(trigger).toHaveTextContent('Without Lockup')
    expect(screen.getByTestId('analytics-filters-toggle')).toHaveTextContent('2 active')

    // The chosen tag stays listed for an event that never used it, so it can be cleared.
    chooseOption('analytics-event', '222')
    fireEvent.click(trigger)
    expect(within(screen.getByRole('group', { name: 'Tag filter' })).getByRole('checkbox')).toBeChecked()
    fireEvent.click(screen.getByTestId('analytics-reset-filters'))
    expect(trigger).toHaveTextContent('All solves')
    expect(screen.getByText('7 matching solves')).toBeVisible()
  })

  it('explains an empty dashboard when every session is unofficial', () => {
    render(<Harness data={sessions.map((session) => ({ ...session, unofficial: true }))} />)
    expect(screen.getByTestId('analytics-overview')).toHaveTextContent('No solves match this scope.')
  })

  it('filters practice and competition sessions and includes the filter in reset state', () => {
    const competition: Session = {
      ...sessions[0]!,
      id: 'competition',
      name: 'Friday',
      kind: 'competition',
      competitionFormat: { type: 'ao', size: 5 },
      solves: [solve('competition-1', 9_000, -500)],
    }
    render(<Harness data={[...sessions, competition]} />)
    expect(screen.getByText('8 matching solves')).toBeVisible()

    chooseOption('analytics-session-kind', 'competition')
    expect(screen.getByText('1 matching solve')).toBeVisible()
    expect(screen.getByTestId('analytics-filters-toggle')).toHaveTextContent(
      '2 active',
    )
    fireEvent.click(screen.getByTestId('analytics-reset-filters'))
    expect(screen.getByText('8 matching solves')).toBeVisible()

    chooseOption('analytics-session-kind', 'practice')
    expect(screen.getByText('7 matching solves')).toBeVisible()
  })

  it('groups hero metrics with the active scope context', () => {
    render(<Harness />)
    const overview = screen.getByTestId('analytics-overview')
    expect(overview).toHaveTextContent('Best single')
    expect(overview).toHaveTextContent('Current ao5')
    expect(overview).toHaveTextContent('Total solves')
    expect(overview).toHaveTextContent('6 valid · 1 DNF')
    expect(screen.getByTestId('analytics-section-overview')).toHaveTextContent(
      'sessions · 6 valid solves',
    )
  })

  it('shows per-series values and DNF gaps in the chart tooltip', () => {
    render(<Harness />)
    const plot = screen.getByRole('group', { name: /Solve time progression/ })
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    const tooltip = screen.getByTestId('analytics-chart-tooltip')
    expect(tooltip).toHaveTextContent('Single')
    expect(tooltip).toHaveTextContent('ao5')
    expect(tooltip).toHaveTextContent('ao12')
    expect(tooltip).toHaveTextContent('20.00')
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    expect(tooltip).toHaveTextContent('—')
  })

  it('does not show a stale chart legend when there are no values', () => {
    const { container } = render(<Harness data={[]} />)
    expect(container.querySelector('.analytics-legend')).toBeNull()
    expect(screen.getByTestId('analytics-section-overview')).toHaveTextContent(
      'No solves match this scope.',
    )
  })

  it('selects all, none and individual sessions from the compact rows', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('analytics-sessions-trigger')
    fireEvent.click(trigger)
    const panel = screen.getByRole('group', { name: 'Session filters' })
    const rows = panel.querySelectorAll<HTMLElement>(
      '.analytics-multiselect-row',
    )
    expect(rows).toHaveLength(3)

    const all = screen.getByTestId(
      'analytics-sessions-all',
    )
    expect(all).toBeChecked()
    expect(screen.getByText('7 matching solves')).toBeVisible()

    // Individual uncheck creates a partial selection.
    fireEvent.click(rows[2]!)
    expect(screen.getByText('5 matching solves')).toBeVisible()
    expect(all).not.toBeChecked()
    expect(all).toHaveAttribute('aria-checked', 'mixed')
    expect(trigger).toHaveTextContent('Morning')

    // Checking All restores every matching session.
    fireEvent.click(all)
    expect(all).toBeChecked()
    expect(screen.getByText('7 matching solves')).toBeVisible()
    expect(
      screen.getByTestId('analytics-session-option-a'),
    ).toBeChecked()
    expect(
      screen.getByTestId('analytics-session-option-b'),
    ).toBeChecked()

    // Unchecking All clears every session and shows an explicit empty state.
    fireEvent.click(all)
    expect(all).toHaveAttribute('aria-checked', 'false')
    expect(
      screen.getByTestId('analytics-session-option-a'),
    ).not.toBeChecked()
    expect(
      screen.getByTestId('analytics-session-option-b'),
    ).not.toBeChecked()
    expect(screen.getByText('0 matching solves')).toBeVisible()
    expect(screen.getByTestId('analytics-no-sessions')).toBeVisible()
    expect(trigger).toHaveTextContent('No sessions')

    // Selecting one session checks it and puts All in the mixed state.
    fireEvent.click(screen.getByTestId('analytics-session-option-a'))
    expect(
      screen.getByTestId('analytics-session-option-a'),
    ).toBeChecked()
    expect(all).toHaveAttribute('aria-checked', 'mixed')
    expect(screen.getByText('5 matching solves')).toBeVisible()

    // Individual sessions can be added and removed, including the last one.
    fireEvent.click(screen.getByTestId('analytics-session-option-b'))
    expect(all).toBeChecked()
    expect(screen.getByText('7 matching solves')).toBeVisible()
    fireEvent.click(screen.getByTestId('analytics-session-option-a'))
    fireEvent.click(screen.getByTestId('analytics-session-option-b'))
    expect(screen.getByText('0 matching solves')).toBeVisible()
    expect(screen.getByTestId('analytics-no-sessions')).toBeVisible()

    // The empty-state action restores the all-sessions selection.
    fireEvent.click(screen.getByTestId('analytics-select-all-sessions'))
    expect(screen.getByText('7 matching solves')).toBeVisible()
    expect(all).toBeChecked()
  })

  it('opens solve details from a chart and from an interval solve list', () => {
    render(<Harness />)
    const plot = screen.getByRole('group', { name: /Solve time progression/ })
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    fireEvent.keyDown(plot, { key: 'Enter' })
    const dialog = screen.getByRole('dialog', { name: 'Solve details' })
    expect(dialog).toBeVisible()
    expect(screen.getByTestId('analytics-solve-time')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close solve details' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    selectAnalysis('Solve time distribution')
    fireEvent.click(
      within(screen.getByTestId('analytics-histogram')).getAllByRole('button')[0]!,
    )
    const listDialog = screen.getByTestId('analytics-solve-list-dialog')
    fireEvent.click(within(listDialog).getAllByRole('listitem')[0]!)
    expect(screen.getByRole('dialog', { name: 'Solve details' })).toBeVisible()
  })

  it('filters the solve list from a histogram interval', () => {
    render(<Harness />)
    selectAnalysis('Solve time distribution')
    const histogram = screen.getByTestId('analytics-histogram')
    const bars = within(histogram).getAllByRole('button')
    fireEvent.click(bars[0]!)
    const listDialog = screen.getByTestId('analytics-solve-list-dialog')
    expect(listDialog).toHaveTextContent('Solves')
    expect(screen.getByTestId('analytics-solve-list')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close solve list' }))
    expect(
      screen.getAllByRole('button', { name: 'Clear interval filter' })[0],
    ).toBeVisible()
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Clear interval filter' })[0]!,
    )
    expect(
      screen.queryByRole('button', { name: 'Clear interval filter' }),
    ).toBeNull()
  })

  it('resets a drill-down interval when filters change', () => {
    render(<Harness />)
    selectAnalysis('Solve time distribution')
    fireEvent.click(
      within(screen.getByTestId('analytics-histogram')).getAllByRole('button')[0]!,
    )
    expect(screen.getByTestId('analytics-solve-list-dialog')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close solve list' }))
    chooseOption('analytics-penalty', 'none')
    expect(
      screen.queryByRole('button', { name: 'Clear interval filter' }),
    ).toBeNull()
  })

  it('handles empty data without hiding the analysis controls', () => {
    render(<Harness data={[]} />)
    expect(screen.getByText('0 matching solves')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'View solves' })).toBeNull()
    selectAnalysis('Practice activity')
    expect(
      screen.getByText('No practice activity matches the current filters.'),
    ).toBeVisible()
    expect(screen.getByTestId('analytics-activity-chart')).toHaveTextContent(
      'No practice activity yet.',
    )
  })

  it('attaches chart measurement when an empty scope becomes populated', async () => {
    const observed: Element[] = []
    class MockResizeObserver {
      constructor(_callback: ResizeObserverCallback) {}
      observe(target: Element) {
        observed.push(target)
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver)

    const { rerender } = render(<Harness data={[]} />)
    expect(observed).toHaveLength(0)

    rerender(<Harness data={sessions} />)
    await waitFor(() => expect(observed.length).toBeGreaterThan(0))
    expect(observed[0]).toHaveClass('analytics-chart-plot')
  })

  it('recomputes the overview when solve data changes', () => {
    const { rerender } = render(<Harness data={sessions} />)
    expect(screen.getByText('7 matching solves')).toBeVisible()
    const changed = sessions.map((session) => ({
      ...session,
      solves: session.solves.slice(1),
    }))
    rerender(<Harness data={changed} />)
    expect(screen.getByText('5 matching solves')).toBeVisible()
    expect(screen.getByTestId('analytics-overview')).toHaveTextContent('4')
  })

  it('persists visibility and order through the analysis navigation', () => {
    render(
      <Harness
        initial={{
          ...DEFAULT_SETTINGS,
          analytics: createDefaultAnalyticsSettings(),
        }}
      />,
    )
    fireEvent.click(screen.getByTestId('analytics-customize-toggle'))
    const checkbox = (name: string) => screen.getByRole('checkbox', { name })
    const action = (name: string) => screen.getByRole('button', { name })
    fireEvent.click(checkbox('Consistency'))
    fireEvent.click(checkbox('Statistics overview'))
    expect(screen.queryByTestId('analytics-overview')).toBeNull()
    expect(checkbox('Statistics overview')).not.toBeChecked()
    fireEvent.click(action('Cancel'))
    expect(screen.getByTestId('analytics-overview')).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Consistency' })).toBeVisible()

    fireEvent.click(action('Customize'))
    fireEvent.click(checkbox('Time progression'))
    expect(screen.getByTestId('analytics-section-averages')).toBeVisible()
    fireEvent.click(action('Reset layout'))
    expect(checkbox('Time progression')).toBeChecked()
    const grip = action('Reorder Practice activity')
    fireEvent.keyDown(grip, { key: 'ArrowUp' })
    expect(grip).toHaveFocus()
    fireEvent.click(checkbox('Consistency'))
    fireEvent.click(action('Done'))
    expect(screen.queryByRole('tab', { name: 'Consistency' })).toBeNull()
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent)
    expect(tabs.indexOf('Practice activity')).toBeLessThan(
      tabs.indexOf('Comparison'),
    )
  })

  it('drops a touch drag into the first slot and discards cancelled drags', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('analytics-customize-toggle'))
    const grip = screen.getByRole('button', { name: 'Reorder Historical personal bests' })
    const list = grip.closest('.analytics-editor') as HTMLElement
    Object.defineProperty(list, 'offsetHeight', { value: 360 })
    vi.spyOn(list, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 360))
    Array.from(list.children).forEach((child, i) => {
      Object.defineProperties(child, {
        offsetTop: { value: i * 40 }, offsetHeight: { value: 40 },
      })
    })
    grip.setPointerCapture = vi.fn()
    const pointer = { pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0 }
    const drag = () => {
      fireEvent.pointerDown(grip, { ...pointer, clientY: 100 })
      fireEvent.pointerMove(grip, { ...pointer, clientY: 20 })
      expect(list.querySelector('.analytics-drop-line')).toHaveStyle({ top: '0px' })
    }
    drag()
    fireEvent.pointerCancel(grip, pointer)
    expect(list.firstElementChild).toHaveTextContent('Time progression')
    drag()
    fireEvent.pointerUp(grip, { ...pointer, clientY: 20 })
    expect(list.firstElementChild).toHaveTextContent('Historical personal bests')
  })

  it('can recover from a completely hidden layout', () => {
    render(<Harness />)
    const customize = () => fireEvent.click(screen.getByTestId('analytics-customize-toggle'))
    customize()
    for (const box of screen.getAllByRole('checkbox').filter((box) =>
      box.closest('.analytics-analysis-nav, #analytics-overview'),
    )) fireEvent.click(box)
    customize()
    expect(screen.getByText(/Every section is hidden/)).toBeVisible()
    customize()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Practice activity' }))
    customize()
    expect(screen.getByRole('tab', { name: 'Practice activity' })).toBeVisible()
  })

  it('makes every analysis reachable and provides a narrow-screen selector', () => {
    render(<Harness />)
    const labels = [
      'Time progression',
      'Average progression',
      'Historical personal bests',
      'Solve time distribution',
      'Consistency',
      'Sub-X analysis',
      'Comparison',
      'Practice activity',
      'Advanced analytics',
    ]
    for (const label of labels) {
      selectAnalysis(label)
      expect(screen.getByRole('tab', { name: label })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      expect(screen.getByTestId('analytics-analysis-panel')).toBeVisible()
    }

    chooseOption('analytics-analysis-select', 'distribution')
    expect(
      screen.getByRole('tab', { name: 'Solve time distribution' }),
    ).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('analytics-section-distribution')).toBeVisible()
  })

  describe('comparison', () => {
    const summary = () => screen.getByTestId('analytics-compare-summary').textContent
    const row = (name: string) => within(screen.getByRole('row', { name: new RegExp(`^${name}`) }))
      .getAllByRole('cell').map((cell) => cell.textContent)
    const mode = (name: string) => fireEvent.click(
      within(screen.getByRole('group', { name: 'What to compare' })).getByRole('button', { name }),
    )

    it('puts two sessions side by side and swaps them', () => {
      render(<Harness />)
      selectAnalysis('Comparison')
      expect(row('Mean')).toEqual(['19.50', '11.37 (better)', '8.13'])
      expect(row('DNF rate')).toEqual(['0.0% (better)', '20.0%', '20.0%'])
      expect(summary()).toMatch(/^Morning is 8\.13 s faster on average \(41\.7%\)/)

      fireEvent.click(screen.getByRole('button', { name: 'Swap sides' }))
      expect(row('Mean')).toEqual(['11.37 (better)', '19.50', '8.13'])
      // Picking what the other side shows swaps them back.
      chooseOption('analytics-compare-left', 'b')
      expect(row('Mean')).toEqual(['19.50', '11.37 (better)', '8.13'])
    })

    it('says when a side is outside the session filter', () => {
      render(<Harness data={[...sessions, { ...sessions[1]!, id: 'd', name: 'Night' }]} />)
      selectAnalysis('Comparison')
      const note = () => screen.queryByText(/The session filter above does not apply here/)
      expect(note()).toBeNull()
      fireEvent.click(screen.getByTestId('analytics-sessions-trigger'))
      fireEvent.click(screen.getByTestId('analytics-session-option-d'))
      // The two sessions left in the filter are the two sides.
      expect(row('Mean')).toEqual(['19.50', '11.37 (better)', '8.13'])
      expect(note()).toBeNull()
      chooseOption('analytics-compare-left', 'd')
      expect(note()).toBeVisible()
    })

    it('compares events by ratio and keeps the choice in another analysis', () => {
      render(<Harness />)
      selectAnalysis('Comparison')
      mode('Two events')
      expect(row('Solves')).toEqual(['7', '1', '6'])
      expect(row('Mean')).toEqual(['14.08', '4.00', '3.52×'])
      expect(screen.queryByText('(better)')).toBeNull()
      expect(screen.queryByTestId('analytics-compare-under')).toBeNull()
      expect(screen.getAllByTestId('analytics-compare-average')).toHaveLength(2)

      selectAnalysis('Consistency')
      selectAnalysis('Comparison')
      expect(row('Mean')).toEqual(['14.08', '4.00', '3.52×'])
    })

    it('compares months across the whole history and says so', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(NOW)
      render(<Harness data={[{
        ...sessions[0]!,
        solves: [
          solve('m3', 10_000, -1_000),
          solve('m2', 12_000, -30 * 86_400_000),
          solve('m1', 14_000, -62 * 86_400_000),
        ],
      }]} />)
      chooseOption('analytics-date-range', '7d')
      selectAnalysis('Comparison')
      expect(screen.getByText(/Only one session here has solves/)).toBeVisible()
      mode('Two months')
      expect(row('Mean')).toEqual(['12.00', '10.00 (better)', '2.00'])
      expect(screen.getByText(/The date range above does not apply here/)).toBeVisible()
      chooseOption('analytics-compare-left', '2026-09')
      expect(row('Mean')).toEqual(['14.00', '10.00 (better)', '4.00'])
    })

    it('compares two days picked from a calendar', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(NOW)
      render(<Harness data={[{
        ...sessions[0]!,
        solves: [
          solve('d3', 10_000, -1_000),
          solve('d2', 12_000, -2 * 86_400_000),
          solve('d1', 14_000, -62 * 86_400_000),
        ],
      }]} />)
      chooseOption('analytics-date-range', '7d')
      selectAnalysis('Comparison')
      mode('Two days')
      expect(row('Mean')).toEqual(['12.00', '10.00 (better)', '2.00'])
      expect(screen.queryByRole('row', { name: /^Active days/ })).toBeNull()
      expect(screen.getByText(/The date range above does not apply here/)).toBeVisible()

      fireEvent.click(screen.getByTestId('analytics-compare-left'))
      const calendar = within(screen.getByTestId('analytics-day-calendar'))
      // Steps over months without solves, and only practiced days can be picked.
      fireEvent.click(calendar.getByRole('button', { name: 'Earlier month with solves' }))
      expect(calendar.getByRole('button', { name: 'Earlier month with solves' })).toBeDisabled()
      const days = calendar.getAllByRole('button', { name: /, 1 solve$/ })
      expect(days).toHaveLength(1)
      expect(calendar.getAllByRole('button', { name: /, 0 solves$/ })[0]).toBeDisabled()
      fireEvent.click(days[0]!)
      expect(screen.queryByTestId('analytics-day-calendar')).toBeNull()
      expect(row('Mean')).toEqual(['14.00', '10.00 (better)', '4.00'])
    })

    it('stays usable when the page filters match nothing', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(NOW + 40 * 86_400_000)
      const { container } = render(<Harness data={[{
        ...sessions[0]!,
        solves: [solve('m2', 12_000, -1_000), solve('m1', 14_000, -31 * 86_400_000)],
      }]} />)
      chooseOption('analytics-date-range', '7d')
      const page = container.querySelector('.analytics-page')
      expect(page).toHaveClass('is-empty')
      selectAnalysis('Comparison')
      // The empty-page styles would hide the mode buttons.
      expect(page).not.toHaveClass('is-empty')
      expect(screen.getByText('No solves match the filters above.')).toBeVisible()
      mode('Two months')
      expect(row('Mean')).toEqual(['14.00', '12.00 (better)', '2.00'])
    })

    it('still has the table of every session', () => {
      render(<Harness />)
      selectAnalysis('Comparison')
      mode('Every session')
      expect(screen.queryByTestId('analytics-compare-summary')).toBeNull()
      const headings = screen.getAllByRole('columnheader').map((cell) => cell.textContent)
      expect(headings.some((text) => text?.startsWith('Morning'))).toBe(true)
      expect(headings.some((text) => text?.startsWith('Evening'))).toBe(true)
    })
  })

  it('keeps every Sub-X session visible in a scrollable breakdown', () => {
    render(<Harness />)
    selectAnalysis('Sub-X analysis')
    const region = screen.getByTestId('analytics-subx-table-scroll')
    expect(region).toHaveAttribute('tabindex', '0')
    const table = within(region).getByRole('table')
    expect(table).toHaveTextContent('Morning')
    expect(table).toHaveTextContent('Evening')
    expect(table).toHaveTextContent('80.0%')
    expect(within(table).getAllByRole('row')).toHaveLength(3)

    const divider = screen.getByTestId('analytics-subx-divider')
    divider.focus()
    expect(divider).toHaveAttribute('aria-valuenow', '58')
    fireEvent.keyDown(divider, { key: 'ArrowDown' })
    expect(divider).toHaveAttribute('aria-valuenow', '61')
    fireEvent.keyDown(divider, { key: 'Home' })
    expect(divider).toHaveAttribute('aria-valuenow', '38')
    fireEvent.keyDown(divider, { key: 'End' })
    expect(divider).toHaveAttribute('aria-valuenow', '72')
  })

  it('closes the session filter on Escape and outside presses', async () => {
    render(<Harness />)
    const trigger = screen.getByTestId('analytics-sessions-trigger')
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByRole('group', { name: 'Session filters' })).toBeVisible()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Session filters' })).toBeNull()
    await waitFor(() => expect(trigger).toHaveFocus())

    fireEvent.click(trigger)
    expect(screen.getByRole('group', { name: 'Session filters' })).toBeVisible()
    await pressOutside()
    expect(screen.queryByRole('group', { name: 'Session filters' })).toBeNull()
  })

  it('supports typeahead focus navigation inside the Analytics session filter without toggling', () => {
    render(
      <Harness
        data={[
          { ...sessions[0]!, id: 's1', name: '3×3 Main' },
          { ...sessions[1]!, id: 's2', name: '3×3 OH' },
          { ...sessions[1]!, id: 's3', name: 'Practice' },
        ]}
      />,
    )
    const trigger = screen.getByTestId('analytics-sessions-trigger')
    fireEvent.click(trigger)
    const oh = screen.getByTestId('analytics-session-option-s2')
    const all = screen.getByTestId('analytics-sessions-all')
    expect(all).toHaveFocus()
    expect(oh).toBeChecked()
    for (const key of ['3', 'x', '3', ' ', 'o']) {
      fireEvent.keyDown(document.activeElement!, { key })
    }
    expect(oh).toHaveFocus()
    expect(oh).toBeChecked()
  })

  it('uses a compact accessible zoom group with reset semantics', () => {
    render(<Harness />)
    const chart = screen.getByTestId('analytics-progression')
    const zoomIn = within(chart).getByRole('button', {
      name: 'Zoom in on Time progression',
    })
    const zoomOut = within(chart).getByRole('button', {
      name: 'Zoom out of Time progression',
    })
    const reset = within(chart).getByRole('button', {
      name: 'Reset Time progression view',
    })
    expect(zoomOut).toBeDisabled()
    expect(reset).toBeDisabled()
    fireEvent.click(zoomIn)
    expect(zoomOut).toBeEnabled()
    expect(reset).toBeEnabled()
    expect(chart).toHaveTextContent('of 7')
    fireEvent.click(reset)
    expect(zoomOut).toBeDisabled()
    expect(reset).toBeDisabled()
  })

  it('fits the progression axis to the usual times and can show the full range', () => {
    const solves = Array.from({ length: 40 }, (_, index) =>
      solve(`s${index}`, index === 20 ? 80_000 : 15_000 + (index % 5) * 1_000, -index * 1_000))
    const { unmount } = render(<Harness data={[{ ...sessions[0]!, solves }]} />)
    const chart = screen.getByTestId('analytics-progression')
    const top = () => Number(within(chart).getByTestId('analytics-chart-svg').getAttribute('data-y-max'))
    expect(top()).toBeGreaterThan(19_000)
    expect(top()).toBeLessThan(40_000)
    // The slow solve still belongs to the data: only the axis leaves it out.
    expect(screen.getByText('40 matching solves')).toBeVisible()

    const fullRange = screen.getByRole('button', { name: 'Full range' })
    expect(fullRange).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(fullRange)
    expect(fullRange).toHaveAttribute('aria-pressed', 'true')
    expect(top()).toBeGreaterThan(80_000)
    fireEvent.click(fullRange)
    expect(top()).toBeLessThan(40_000)
    unmount()

    // Nothing is cut off here, so there is nothing to switch.
    render(<Harness />)
    expect(screen.queryByRole('button', { name: 'Full range' })).toBeNull()
  })

  it('accepts precise Sub-X targets and exposes useful presets', () => {
    render(<Harness />)
    selectAnalysis('Sub-X analysis')
    expect(screen.getByRole('button', { name: 'Sub-15' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Sub-15' }))
    expect(
      (screen.getByLabelText('Target for 3×3') as HTMLInputElement).value,
    ).toBe('15')

    let input = screen.getByLabelText('Target for 3×3') as HTMLInputElement
    fireEvent.change(input, { target: { value: '12.345' } })
    fireEvent.blur(input)
    input = screen.getByLabelText('Target for 3×3') as HTMLInputElement
    expect(input.value).toBe('12.345')

    fireEvent.change(input, { target: { value: 'abc' } })
    fireEvent.blur(input)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter seconds with up to three decimal places',
    )
    expect(
      screen.getByLabelText('Target for 3×3') as HTMLInputElement,
    ).toHaveAttribute('aria-invalid', 'true')
  })
})
