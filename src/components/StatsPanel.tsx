import { Button, Table } from '@/components/ui/elements'
import { memo, useMemo } from 'react'
import { StatColumns, StatisticsPanel } from './StatisticsPanel'
import type { CSSProperties, ReactNode } from 'react'
import {
  formatOptionalTime,
  formatSessionHours,
  formatStatValue,
  formatTimeWithPrecision,
} from '../lib/format'
import { DEFAULT_AVERAGE_TRIMMING } from '../lib/averageTrimming'
import {
  calculateStatInsights,
  type NextSolveTarget,
  type StatInsightKind,
  type StatInsights,
} from '../lib/statInsights'
import { findStatWindow, type StatWindow } from '../lib/statWindows'
import { BUILT_IN_STAT_DEFINITIONS, canShowStat } from '../lib/statDefinitions'
import type { SessionStats, StatPair, StatResult } from '../lib/stats'
import type { CompetitionRound } from '../lib/competition'
import type {
  AverageTrimming,
  CompetitionFormat,
  CustomAverageSetting,
  Solve,
  StatMetricVisibility,
  StatPrecision,
  StatVisibility,
} from '../types'
import { useStatColumns, type StatColumn } from '../hooks/useStatColumns'
import { useStatsTableFit } from '../hooks/useStatsTableFit'
import { GripVerticalIcon } from './Icons'
import { CompetitionRounds } from './competition/CompetitionRounds'

interface StatsPanelProps {
  csTimerStats?: boolean
  onFinishReorder?: () => void
  /** Opens the solves behind a Current or Best value in the csTimer table. */
  onOpenResult?: (window: StatWindow) => void
  stats: SessionStats
  visibleStats: StatVisibility
  customAverages: readonly CustomAverageSetting[]
  metricVisibility: StatMetricVisibility
  precision: StatPrecision
  solves: readonly Solve[]
  /** Completed solve time shown at the right of the heading. */
  totalTimeMs?: number
  sessionName?: string
  trimming?: AverageTrimming
  competition?: {
    format: CompetitionFormat
    rounds: readonly CompetitionRound[]
  }
  /** Receives the intrinsic panel height needed to show every enabled row. */
  onMinimumHeightChange?: (height: number) => void
  style?: CSSProperties
}

interface StatRowModel {
  key: string
  label: string
  kind: StatInsightKind
  size: number | null
  pair: StatPair
  testId: string
  currentTestId: string
}

const EMPTY_PAIR: StatPair = { best: null, latest: null }

function resultClass(result: StatResult): string {
  if (result === null) return 'is-empty'
  return result.status === 'dnf' ? 'is-dnf' : ''
}

interface TargetDisplay {
  text: string
  className: string
  title: string
}

function targetDisplay(
  target: NextSolveTarget,
  precision: StatPrecision,
  label: string,
): TargetDisplay {
  switch (target.status) {
    case 'insufficient':
      return {
        text: '—',
        className: 'is-empty',
        title: `Target for ${label}: not enough history to establish a session best.`,
      }
    case 'impossible':
      return {
        text: 'N/A',
        className: 'is-empty',
        title: `No next result can produce a new ${label} best.`,
      }
    case 'any':
      return {
        text: '∞',
        className: 'is-reachable',
        title: `Any next result, including a DNF, produces a new ${label} best.`,
      }
    case 'any-valid':
      return {
        text: '∞',
        className: 'is-reachable',
        title: `Any finite next result produces a new ${label} best.`,
      }
    case 'value':
      if (target.ms === null) {
        return {
          text: '—',
          className: 'is-empty',
          title: `Target for ${label}: not available.`,
        }
      }
      return {
        text: formatTimeWithPrecision(target.ms, precision),
        className: 'is-reachable',
        title: `Maximum next result for a new ${label} best; a tie does not count.`,
      }
  }
}

const tableHeaders = {
  current: ['current', 'Latest result'],
  best: ['best', 'Session best'],
  target: ['target', 'Maximum next result for a new session best.'],
  bpa: ['BPA', 'Best possible average if the next solve is 0.00.'],
  wpa: ['WPA', 'Worst possible average if the next solve is a DNF.'],
} as const

function MetricLabel({
  children,
  title,
}: {
  children: string
  title?: string
}) {
  return (
    <span className="stat-metric-label">
      {title ? <abbr title={title}>{children}</abbr> : children}
    </span>
  )
}

function StatRowContent({
  row,
  precision,
  metricVisibility,
  insights,
  columns,
  dragging,
  measurement = false,
  onOpen,
}: {
  row: StatRowModel
  precision: StatPrecision
  metricVisibility: StatMetricVisibility
  insights: StatInsights | null
  columns?: StatColumn[]
  dragging?: StatColumn | null
  measurement?: boolean
  onOpen?: (row: StatRowModel, which: 'current' | 'best') => void
}) {
  const showCurrent = metricVisibility.current
  const showBest = metricVisibility.best
  const showTarget = metricVisibility.target
  const showBpa = metricVisibility.bpa && row.kind !== 'single'
  const showWpa = metricVisibility.wpa && row.kind === 'average'
  const target = showTarget ? insights?.target : undefined
  const display = target
    ? targetDisplay(target, precision, row.label)
    : null
  const hasSecondary = showBpa || showWpa || display !== null

  if (columns) {
    const result = (which: 'current' | 'best', text: string, empty: boolean) => onOpen && !empty ? (
      <button type="button" aria-haspopup="dialog"
        aria-label={`${which === 'current' ? 'Current' : 'Best'} ${row.kind === 'single' ? 'single' : row.label} ${text}`}
        onClick={event => {
          // Safari does not focus a clicked button, and the dialog returns focus here.
          event.currentTarget.focus({ preventScroll: true })
          onOpen(row, which)
        }}>{text}</button>
    ) : text
    return (
      <>
        <th scope="row">{row.kind === 'single' ? 'time' : row.label}</th>
        {columns.map(key => {
          switch (key) {
            case 'current':
              return <td key={key} data-lifted={dragging === key || undefined} className={`stat-result ${resultClass(row.pair.latest)}`} data-testid={measurement ? undefined : row.currentTestId}>
                {result('current', formatStatValue(row.pair.latest, precision), row.pair.latest === null)}
              </td>
            case 'best':
              return <td key={key} data-lifted={dragging === key || undefined} className={row.pair.best === null ? 'is-empty' : 'stat-result'} data-testid={measurement ? undefined : row.testId}>
                {result('best', formatOptionalTime(row.pair.best, precision), row.pair.best === null)}
              </td>
            case 'target':
              return <td key={key} data-lifted={dragging === key || undefined} title={display?.title} data-testid={measurement ? undefined : `target-${row.key}`}>
                {display?.text ?? '—'}
              </td>
            case 'bpa':
            case 'wpa': {
              const shown = key === 'bpa' ? showBpa : showWpa
              return <td key={key} data-lifted={dragging === key || undefined} data-testid={measurement || !shown ? undefined : `${key}-${row.key}`}>
                {shown && insights ? formatStatValue(insights[key], precision) : '—'}
              </td>
            }
          }
        })}
      </>
    )
  }

  return (
    <>
      <StatColumns
        label={row.label}
        current={showCurrent ? {
          text: formatStatValue(row.pair.latest, precision),
          className: resultClass(row.pair.latest),
          testId: measurement ? undefined : row.currentTestId,
        } : undefined}
        best={showBest ? {
          text: formatOptionalTime(row.pair.best, precision),
          className: row.pair.best === null ? 'is-empty' : '',
          testId: measurement ? undefined : row.testId,
        } : undefined}
      />

      {hasSecondary && insights ? (
        <div className="stat-secondary">
          {showBpa ? (
            <span className={`stat-metric ${resultClass(insights.bpa)}`}>
              <MetricLabel title="Best possible average if the next solve is 0.00.">
                BPA
              </MetricLabel>
              <strong data-testid={measurement ? undefined : `bpa-${row.key}`}>
                {formatStatValue(insights.bpa, precision)}
              </strong>
            </span>
          ) : null}
          {showWpa ? (
            <span className={`stat-metric ${resultClass(insights.wpa)}`}>
              <MetricLabel title="Worst possible average if the next solve is a DNF.">
                WPA
              </MetricLabel>
              <strong data-testid={measurement ? undefined : `wpa-${row.key}`}>
                {formatStatValue(insights.wpa, precision)}
              </strong>
            </span>
          ) : null}
          {display ? (
            <span className={`stat-metric stat-target ${display.className}`}>
              <MetricLabel title="Maximum next result for a new session best.">
                Target
              </MetricLabel>
              <strong
                title={display.title}
                aria-label={`Target for ${row.label}: ${display.text}. ${display.title}`}
                data-testid={measurement ? undefined : `target-${row.key}`}
              >
                {display.text}
              </strong>
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

const StatRow = memo(function StatRow({
  row,
  precision,
  metricVisibility,
  insights,
}: {
  row: StatRowModel
  precision: StatPrecision
  metricVisibility: StatMetricVisibility
  insights: StatInsights | null
}) {
  return (
    <div className="stat-entry" data-testid={`stat-row-${row.key}`}>
      <StatRowContent
        row={row}
        precision={precision}
        metricVisibility={metricVisibility}
        insights={insights}
      />
    </div>
  )
})

/** A component of its own so the hidden copy sizes the text before StatisticsPanel reads its height. */
function TableBox({ measurement, editing, children }: { measurement: boolean; editing: boolean; children: ReactNode }) {
  const box = useStatsTableFit(measurement, editing)
  return <div className="stats-table-scroll" aria-hidden={measurement || undefined} ref={box}>{children}</div>
}

export const StatsPanel = memo(function StatsPanel({
  stats,
  csTimerStats = false,
  onFinishReorder,
  onOpenResult,
  visibleStats,
  customAverages,
  metricVisibility,
  precision,
  solves,
  totalTimeMs,
  sessionName,
  trimming = DEFAULT_AVERAGE_TRIMMING,
  competition,
  onMinimumHeightChange,
  style,
}: StatsPanelProps) {
  const enabledTiles = useMemo(() => {
    const builtInTiles = BUILT_IN_STAT_DEFINITIONS.filter(
      (definition) => visibleStats[definition.key],
    ).map((definition): StatRowModel => {
      const pair =
        definition.key === 'single'
          ? stats.single
          : definition.key === 'mo3'
            ? stats.mo3
            : stats.averages.get(definition.size as number) ?? EMPTY_PAIR

      return {
        key: definition.key,
        label:
          definition.key === 'single'
            ? 'Single'
            : definition.key === 'mo3'
              ? 'mo3'
              : `ao${definition.size}`,
        kind:
          definition.key === 'single'
            ? 'single'
            : definition.key === 'mo3'
              ? 'mo3'
              : 'average',
        size: definition.size,
        pair,
        testId: `best-${definition.key}`,
        currentTestId: `current-${definition.key}`,
      }
    })

    const customTiles = customAverages
      .filter((average) => average.visible)
      .map((average): StatRowModel => {
        const key = `custom:${average.id}`
        return {
          key,
          label: `ao${average.size}`,
          kind: 'average',
          size: average.size,
          pair: stats.averages.get(average.size) ?? EMPTY_PAIR,
          testId: `best-ao${average.size}`,
          currentTestId: `current-ao${average.size}`,
        }
      })

    return [...builtInTiles, ...customTiles]
  }, [customAverages, stats, visibleStats])

  const tiles = useMemo(
    () => enabledTiles.filter(row => canShowStat(stats.count, row.size)),
    [enabledTiles, stats.count],
  )

  const insightsByKey = useMemo(() => {
    const insights = new Map<string, StatInsights | null>()
    for (const row of tiles) {
      const wantsBpa = metricVisibility.bpa && row.kind !== 'single'
      const wantsWpa = metricVisibility.wpa && row.kind === 'average'
      const wantsTarget = metricVisibility.target
      if (!wantsBpa && !wantsWpa && !wantsTarget) {
        insights.set(row.key, null)
        continue
      }
      insights.set(
        row.key,
        calculateStatInsights({
          solves,
          kind: row.kind,
          size: row.size,
          trimming,
          bestMs: row.pair.best,
          metrics: {
            bpa: wantsBpa,
            wpa: wantsWpa,
            target: wantsTarget,
          },
        }),
      )
    }
    return insights
  }, [metricVisibility, solves, tiles, trimming])

  const editing = Boolean(onFinishReorder)
  const totalHours = totalTimeMs === undefined ? null : formatSessionHours(totalTimeMs)
  const { columns, dragging, start, rowHandlers, tableRef, doneRef } =
    useStatColumns(metricVisibility, onFinishReorder)

  const openResult = onOpenResult && !editing
    ? (row: StatRowModel, which: 'current' | 'best') => {
        const window = findStatWindow(solves, which, row.kind, row.size, trimming)
        if (window) onOpenResult(window)
      }
    : undefined

  function renderTable(measurement: boolean) {
    const interactive = editing && !measurement
    return (
      <TableBox measurement={measurement} editing={editing}>
        <Table ref={interactive ? tableRef : undefined} className="stats-table" aria-label="Session statistics">
          <thead>
            <tr {...(interactive ? rowHandlers : {})}>
              <th scope="col" aria-label="Statistic" />
              {columns.map((key, index) => {
                const [label, title] = tableHeaders[key]
                return (
                  <th
                    scope="col"
                    data-lifted={dragging === key || undefined}
                    key={key}
                    title={editing ? 'Drag to reorder' : title}
                    className={editing ? 'stats-drag-handle' : undefined}
                    onPointerDown={interactive ? event => start(event, index) : undefined}
                  >
                    {editing && <GripVerticalIcon size={14} />}
                    {label}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {tiles.map(row => (
              <tr key={row.key} data-testid={measurement ? undefined : `stat-row-${row.key}`}>
                <StatRowContent columns={columns} dragging={dragging} measurement={measurement} row={row} precision={precision} onOpen={openResult}
                  metricVisibility={metricVisibility} insights={insightsByKey.get(row.key) ?? null} />
              </tr>
            ))}
          </tbody>
        </Table>
      </TableBox>
    )
  }

  return (
    <StatisticsPanel
      headingAction={onFinishReorder ? (
        <>
          <span className="stats-drag-hint">Drag headers</span>
          <Button ref={doneRef} type="button" className="button button-secondary stats-reorder-done"
            aria-label="Done reordering columns" onClick={onFinishReorder}>Done</Button>
        </>
      ) : totalHours && (
        <span className="stats-total-time" data-testid="session-total-time"
          aria-label={`Total completed solve time${sessionName ? ` in ${sessionName}` : ''}: ${totalHours.replace(/ h$/, ' hours')}`}
          title="Sum of completed solve times; DNFs excluded, +2 included">
          Total <strong>{totalHours}</strong>
        </span>
      )}
      hasRows={editing || tiles.length > 0}
      empty={enabledTiles.length ? 'More solves needed.' : 'No statistics shown. Enable at least one in Settings.'}
      onMinimumHeightChange={onMinimumHeightChange}
      style={style}
      footer={
        competition ? (
          <CompetitionRounds
            format={competition.format}
            rounds={competition.rounds}
            precision={precision}
          />
        ) : undefined
      }
      renderRows={measurement => csTimerStats ? renderTable(measurement) : tiles.map(row => {
        const props = { row, precision, metricVisibility, insights: insightsByKey.get(row.key) ?? null }
        return measurement ? (
          <div className="stat-entry" key={row.key}>
            <StatRowContent {...props} measurement />
          </div>
        ) : <StatRow key={row.key} {...props} />
      })}
    />
  )
})
