import { useMemo, type ReactNode } from 'react'
import { ArrowLeftRightIcon } from 'lucide-react'
import { Toggle } from '@/components/ui/controls'
import { Button, Table } from '@/components/ui/elements'
import type { AnalyticsFilters } from '../lib/analytics'
import {
  buildComparisonSide,
  comparisonChoices,
  comparisonRows,
  comparisonSummary,
  resolveComparisonPair,
  sharesEvent,
  shareUnder,
  type ComparisonMode,
  type ComparisonPair,
  type ComparisonSide,
  type ComparisonState,
} from '../lib/comparison'
import { getEventLabel } from '../lib/events'
import { formatSolveCount, formatTime } from '../lib/format'
import type { AverageTrimming, PuzzleEvent, Session } from '../types'
import { AnalyticsLineChart, type AnalyticsSeries } from './AnalyticsCharts'
import { DayPicker } from './DayPicker'
import { Select } from './Select'
import './analytics-comparison.css'

const MODES: readonly { id: ComparisonState['mode']; label: string }[] = [
  { id: 'sessions', label: 'Two sessions' },
  { id: 'events', label: 'Two events' },
  { id: 'months', label: 'Two months' },
  { id: 'days', label: 'Two days' },
  { id: 'all', label: 'Every session' },
]

const TOO_FEW: Record<ComparisonMode, string> = {
  sessions: 'Only one session here has solves. Compare two months instead, or change the filters above.',
  events: 'Only one event here has solves. Compare two months instead, or change the filters above.',
  months: 'Only one month here has solves. Compare two sessions instead, or change the filters above.',
  days: 'Only one day here has solves. Compare two sessions instead, or change the filters above.',
}

const SIDE_COLORS = ['var(--trend-ao12)', 'var(--trend-ao5)'] as const

interface ComparisonSectionProps {
  sessions: readonly Session[]
  filters: AnalyticsFilters
  trimming: AverageTrimming
  /** Sub-X target for an event, or for mixed events when null. */
  targetFor: (event: PuzzleEvent | null) => number
  now: number
  /** The event the page is about, used as the first side of two events. */
  event: PuzzleEvent
  state: ComparisonState
  onChange: (next: ComparisonState) => void
  /** Shown in `all` mode. */
  allSessions: ReactNode
}

/** Two sessions, events, months or days next to each other. */
export function ComparisonSection({ state, onChange, allSessions, ...props }: ComparisonSectionProps) {
  const { mode } = state
  return (
    <div className="analytics-chart-stack">
      <div className="analytics-chart-toolbar" role="group" aria-label="What to compare">
        <span>Compare</span>
        {MODES.map(({ id, label }) => (
          <Toggle
            key={id}
            type="button"
            className="time-trend-chip"
            aria-pressed={mode === id}
            onClick={() => onChange({ ...state, mode: id })}
          >
            {label}
          </Toggle>
        ))}
      </div>
      {mode === 'all' ? allSessions : (
        <SideBySide
          key={mode}
          {...props}
          mode={mode}
          picked={state.picks[mode]}
          onPick={(pair) => onChange({ ...state, picks: { ...state.picks, [mode]: pair } })}
        />
      )}
    </div>
  )
}

function SideBySide({
  sessions,
  filters,
  trimming,
  targetFor,
  now,
  event,
  mode,
  picked,
  onPick,
}: Omit<ComparisonSectionProps, 'state' | 'onChange' | 'allSessions'> & {
  mode: ComparisonMode
  picked: ComparisonPair | undefined
  onPick: (pair: ComparisonPair) => void
}) {
  const choices = useMemo(
    () => comparisonChoices(sessions, filters, mode, now),
    [sessions, filters, mode, now],
  )
  const comparison = useMemo(() => {
    const pair = resolveComparisonPair(
      choices,
      mode,
      picked,
      mode === 'events' ? [event] : mode === 'sessions' ? filters.sessionIds ?? [] : [],
    )
    if (!pair) return null
    const [left, right] = pair.map((id) => buildComparisonSide(
      choices.find((choice) => choice.id === id)!, filters.solveLimit, trimming, targetFor,
    )) as [ComparisonSide, ComparisonSide]
    return { pair, left, right, rows: comparisonRows(left, right, mode), summary: comparisonSummary(left, right) }
  }, [choices, mode, picked, event, filters.sessionIds, filters.solveLimit, trimming, targetFor])

  if (!comparison) {
    return (
      <p className="analytics-empty">
        {choices.some((choice) => choice.solves.length > 0)
          ? TOO_FEW[mode]
          : 'No solves match the filters above.'}
      </p>
    )
  }

  const { pair, left, right, rows, summary } = comparison
  const sides = [left, right]
  const pick = (side: 0 | 1, id: string) => {
    // Choosing what the other side already shows swaps the two.
    if (id === pair[1 - side]) onPick([pair[1], pair[0]])
    else onPick(side === 0 ? [id, pair[1]] : [pair[0], id])
  }
  const options = mode === 'days' ? [] : choices.map((choice) => ({
    value: choice.id,
    label: `${choice.label} (${choice.solves.length.toLocaleString()})`,
    text: choice.label,
  }))
  const picker = (side: 0 | 1) => {
    const shared = {
      className: 'analytics-compare-select',
      value: pair[side],
      ariaLabel: `${side === 0 ? 'Left' : 'Right'} ${mode.slice(0, -1)}`,
      testId: `analytics-compare-${side === 0 ? 'left' : 'right'}`,
      onChange: (id: string) => pick(side, id),
    }
    return mode === 'days'
      ? <DayPicker {...shared} days={choices} />
      : <Select {...shared} options={options} />
  }

  return (
    <div className="analytics-compare">
      <div className="analytics-compare-pickers">
        {picker(0)}
        <Button
          type="button"
          className="analytics-action"
          aria-label="Swap sides"
          title="Swap sides"
          onClick={() => onPick([pair[1], pair[0]])}
        >
          <ArrowLeftRightIcon size={14} aria-hidden="true" />
        </Button>
        {picker(1)}
      </div>
      <p className="analytics-compare-summary" role="status" data-testid="analytics-compare-summary">
        {summary}
      </p>
      {mode === 'months' && filters.datePreset !== 'all' ? (
        <p className="analytics-note">
          The date range above does not apply here. Each side is a whole month.
        </p>
      ) : mode === 'days' && filters.datePreset !== 'all' ? (
        <p className="analytics-note">
          The date range above does not apply here. Pick any two days.
        </p>
      ) : mode === 'events' && filters.sessionIds !== null ? (
        <p className="analytics-note">
          The session filter above does not apply here. Each side includes every session of its event.
        </p>
      ) : mode === 'sessions' && filters.sessionIds !== null &&
        pair.some((id) => !filters.sessionIds!.includes(id)) ? (
        <p className="analytics-note">
          The session filter above does not apply here. Pick any two sessions.
        </p>
      ) : null}
      <div className="analytics-compare-body">
        <div className="analytics-table-wrap">
          <Table className="analytics-table analytics-compare-pair">
            <caption className="sr-only">
              {left.label} compared with {right.label}. The better result is marked.
            </caption>
            <thead>
              <tr>
                <th scope="col">Measure</th>
                {sides.map((side, index) => (
                  <th scope="col" key={side.id} title={side.label}>
                    <span className="analytics-compare-name">
                      <i style={{ background: SIDE_COLORS[index] }} aria-hidden="true" />
                      <span>{side.label}</span>
                    </span>
                    <span className="analytics-column-note">{sideNote(side, mode !== 'events' && !sharesEvent(left, right))}</span>
                  </th>
                ))}
                <th scope="col">Difference</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {(['left', 'right'] as const).map((side) => (
                    <td key={side} className={row.better === side ? 'is-better' : undefined}>
                      {row[side]}
                      {row.better === side ? <span className="sr-only"> (better)</span> : null}
                    </td>
                  ))}
                  <td>{row.difference}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
        <div className="analytics-compare-charts">
          <ComparisonCharts left={left} right={right} />
        </div>
      </div>
    </div>
  )
}

/** What a column holds: its event when the title leaves that open, and its size. */
function sideNote(side: ComparisonSide, showEvent: boolean): string {
  const count = side.overview.count
  return [
    showEvent && side.event !== null ? getEventLabel(side.event) : null,
    count < side.total
      ? `latest ${count.toLocaleString()} of ${side.total.toLocaleString()}`
      : formatSolveCount(count),
  ].filter(Boolean).join(' · ')
}

function ComparisonCharts({ left, right }: { left: ComparisonSide; right: ComparisonSide }) {
  const sides = useMemo(() => [left, right], [left, right])
  const shared = sharesEvent(left, right)
  const under = useMemo(() => (shared ? shareUnder(left, right) : null), [shared, left, right])
  const size = sides.every((side) => side.overview.count >= 12) ? 12 : 5
  const average = useMemo(() => {
    const longest = Math.max(...sides.map((side) => side.overview.count))
    return sides.map((side, index): AnalyticsSeries => {
      const values = side.trend.averages.get(size) ?? []
      return {
        key: side.id,
        label: side.label,
        color: SIDE_COLORS[index]!,
        line: 'smooth',
        values: shared
          ? Array.from({ length: longest }, (_, solve) => values[solve] ?? null)
          : values,
      }
    })
  }, [sides, size, shared])
  const underSeries = useMemo(
    () => under && sides.map((side, index): AnalyticsSeries => ({
      key: side.id,
      label: side.label,
      color: SIDE_COLORS[index]!,
      values: index === 0 ? under.left : under.right,
    })),
    [under, sides],
  )

  return (
    <>
      {under && underSeries ? (
        <AnalyticsLineChart
          title="Solves under each time"
          ariaLabel="Percent of solves under each time"
          series={underSeries}
          xLabel={(index) => `Under ${formatTime(under.thresholds[index] ?? 0)}`}
          formatValue={(value) => `${value.toFixed(1)}%`}
          formatTick={(value) => `${Math.round(value)}%`}
          fixedView
          testId="analytics-compare-under"
        />
      ) : null}
      {/* Different events get their own scale, or the faster one is a flat line. */}
      {(shared ? [average] : average.map((series) => [series])).map((series) => (
        <AnalyticsLineChart
          key={series.map((entry) => entry.key).join()}
          title={shared ? `ao${size} by solve` : `${series[0]!.label} ao${size}`}
          ariaLabel={shared ? `ao${size} by solve number` : `${series[0]!.label} ao${size} by solve number`}
          series={series}
          xLabel={(index) => `#${index + 1}`}
          formatValue={(value) => formatTime(value)}
          formatTick={(value) => formatTime(value)}
          emptyMessage={`An ao${size} needs ${size} solves.`}
          testId="analytics-compare-average"
        />
      ))}
    </>
  )
}
