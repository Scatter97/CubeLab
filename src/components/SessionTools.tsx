import { Button, Table } from '@/components/ui/elements'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Solve } from '../types'
import { effectiveTimeMs } from '../lib/stats'
import { timeDistribution } from '../lib/timeDistribution'
import { formatTime } from '../lib/format'

function validTimes(solves: readonly Solve[]): number[] {
  return solves
    .map((solve) => effectiveTimeMs(solve))
    .filter((time): time is number => time !== null && Number.isFinite(time))
}

export function StatisticsTool({ solves }: { solves: readonly Solve[] }) {
  const values = useMemo(() => validTimes(solves), [solves])
  const stats = useMemo(() => {
    if (solves.length === 0) return null
    const sorted = [...values].sort((a, b) => a - b)
    let total = 0
    for (const value of values) total += value
    const middle = Math.floor(sorted.length / 2)
    return {
      count: solves.length,
      valid: values.length,
      dnf: solves.length - values.length,
      best: sorted[0] ?? null,
      worst: sorted[sorted.length - 1] ?? null,
      mean: values.length > 0 ? total / values.length : null,
      median:
        sorted.length === 0
          ? null
          : sorted.length % 2 === 0
            ? (sorted[middle - 1]! + sorted[middle]!) / 2
            : sorted[middle]!,
      total: values.length > 0 ? total : null,
    }
  }, [solves.length, values])

  if (!stats) return <p className="tool-note">No solves in this session yet.</p>
  const allDnf = stats.count > 0 && stats.valid === 0
  const times = [stats.best, stats.worst, stats.mean, stats.median, stats.total]
    .map((time) => (time === null ? '—' : formatTime(time)))
  const [best, worst, mean, median, total] = times
  const longest = Math.max(String(stats.count).length, ...times.map((time) => time.length))
  return (
    <div className="tool-scroll tool-stats">
      <dl
        className="tool-stat-grid"
        style={{ '--stat-chars': longest } as React.CSSProperties}
      >
        <div><dt>Solves</dt><dd>{stats.count}</dd></div>
        <div><dt>Valid</dt><dd>{stats.valid}</dd></div>
        <div><dt>DNF</dt><dd>{stats.dnf}</dd></div>
        <div><dt>Best</dt><dd>{best}</dd></div>
        <div><dt>Worst</dt><dd>{worst}</dd></div>
        <div><dt>Mean</dt><dd>{mean}</dd></div>
        <div><dt>Median</dt><dd>{median}</dd></div>
        <div><dt>Total</dt><dd>{total}</dd></div>
      </dl>
      {allDnf ? (
        <p className="tool-note" data-testid="statistics-all-dnf">
          100% DNF. That’s consistency.
        </p>
      ) : null}
    </div>
  )
}

const distributionCount = new Intl.NumberFormat('en-US')

function rangeLabel(startMs: number, endMs: number) {
  // The last reportable result before the cutoff is a hundredth below
  // ten minutes and a whole second above it.
  const lastMs = endMs - (endMs > 600_000 ? 1000 : 10)
  const start = String(startMs / 1000)
  if (lastMs <= startMs) return start
  return start + '–' + (lastMs / 1000).toFixed(lastMs >= 600_000 ? 0 : 2)
}

export function DistributionTool({ solves }: { solves: readonly Solve[] }) {
  const { rows, validCount, peak } = useMemo(() => timeDistribution(solves), [solves])
  const host = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const hasRows = rows.length > 0
  useLayoutEffect(() => {
    const element = host.current
    if (!element || typeof ResizeObserver === 'undefined') return
    setSize(element.getBoundingClientRect())
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize(entry.contentRect)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasRows])

  if (!solves.length) return <p className="tool-note">No solves in this session yet.</p>
  if (!validCount) return <p className="tool-note">No valid solves to distribute.</p>

  const labels = rows.map(({ startMs, endMs }) => rangeLabel(startMs, endMs))
  const rangeWidth = Math.max('Range (s)'.length, ...labels.map(label => label.length))
  function measure(format: (n: number) => string) {
    const totalWidth = format(validCount).length
    const countDigits = format(peak).length
    const countWidth = Math.max('Count'.length, countDigits)
    const pairWidth = Math.max('Streak/Total'.length, 2 * totalWidth + 1)
    return { format, totalWidth, countDigits, columns: rangeWidth + countWidth + pairWidth }
  }

  // With 1px cell padding and at most 0.8px tighter letter spacing, a
  // 10px monospace character needs 5.2px. Drop commas only if necessary.
  const capacityChars = (size.width - 6) / 5.2
  const grouped = measure(distributionCount.format)
  const { format, totalWidth, countDigits, columns } =
    size.width && grouped.columns > capacityChars ? measure(String) : grouped
  const padding = Math.min(7, Math.max(1, Math.floor(size.width * .04 - 5)))
  const singleLineWidth = 6 * columns + 6 * padding + 4
  const compact = size.width < singleLineWidth
  // For unusually long ranges or counts, wrap only the range at the dash.
  const wrapRange = columns > capacityChars
  const showBars = size.width >= singleLineWidth + 20
  // Reserve one row for the headings. Slice only the presentation, after
  // computing the ranges, streaks and totals from the complete session.
  // At the 10px floor, allow 1.08 line height per line and a 1px border.
  const minRowHeight = Math.ceil(10 * 1.08 * (wrapRange ? 2 : 1) + 1)
  const capacity = Math.max(1, Math.floor(size.height / minRowHeight) - 1)
  const visible = size.height ? rows.slice(0, capacity) : rows
  const hint = visible.length < rows.length
    ? `Showing the fastest ${visible.length} of ${rows.length} ranges. Enlarge the panel to see more.`
    : undefined
  return (
    <div className="tool-bars" ref={host} data-wrap-range={wrapRange} data-compact={compact} data-bars={showBars}>
      <div
        className="distribution-table"
        role="table"
        aria-label="Time distribution"
        aria-describedby="distribution-description"
        title={hint}
        style={{
          '--pad': (compact ? 1 : padding) + 'px',
          '--distribution-rows': visible.length + 1,
          '--distribution-columns': columns,
          '--distribution-digits': totalWidth,
          '--count-digits': countDigits,
        } as React.CSSProperties}
      >
        <div role="row" className="distribution-head">
          <span role="columnheader">Range (s)</span>
          <span role="columnheader">Count</span>
          <span role="columnheader" title="Current streak and total solves below each upper cutoff">
            <strong>Streak</strong>/Total
          </span>
        </div>
        {visible.map(({ startMs, endMs, count, total, streak }, index) => {
          const description = `${streak} in a row, ${total} total under ${endMs / 1000} seconds`
          return (
            <div role="row" className="tool-bar-row" key={startMs}>
              <span role="cell">{labels[index]}</span>
              <span role="cell" className="distribution-count">
                <span className="tool-bar-track" aria-hidden="true">
                  <span style={{ width: `${count / peak * 100}%` }} />
                </span>
                <b>{format(count)}</b>
              </span>
              <span role="cell" className="distribution-pair" title={description} aria-label={description}>
                <strong>{format(streak)}</strong>/<span>{format(total)}</span>
              </span>
            </div>
          )
        })}
      </div>
      <span className="sr-only" id="distribution-description">
        <span>{validCount} valid solves</span>. Streak counts consecutive attempts below the cutoff,
        starting with the latest attempt. Total includes all faster ranges. {hint}
      </span>
    </div>
  )
}

interface DailyGroup {
  key: string
  date: Date
  year: number
  count: number
  total: number
  validCount: number
  best: number | null
}

type DailySortKey = 'day' | 'solves' | 'best' | 'mean'

// The first click puts the most useful end on top: latest, most, fastest.
const DAILY_COLUMNS = [
  { key: 'day', label: 'Day', descendingFirst: true },
  { key: 'solves', label: 'Solves', descendingFirst: true },
  { key: 'best', label: 'Best', descendingFirst: false },
  { key: 'mean', label: 'Mean', descendingFirst: false },
] as const

export function DailyStatsTool({ solves }: { solves: readonly Solve[] }) {
  const [sort, setSort] = useState<{ key: DailySortKey; descending: boolean }>({
    key: 'day',
    descending: true,
  })
  const days = useMemo(() => {
    const groups = new Map<string, DailyGroup>()
    for (const solve of solves) {
      const date = new Date(solve.createdAt)
      if (Number.isNaN(date.getTime())) continue
      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const dayOfMonth = String(date.getDate()).padStart(2, '0')
      const key = `${year}-${month}-${dayOfMonth}`
      const group = groups.get(key) ?? {
        key,
        date,
        year,
        count: 0,
        total: 0,
        validCount: 0,
        best: null,
      }
      group.count += 1
      const time = effectiveTimeMs(solve)
      if (time !== null) {
        group.total += time
        group.validCount += 1
        if (group.best === null || time < group.best) group.best = time
      }
      groups.set(key, group)
    }
    const values = [...groups.values()]
    const spansYears = new Set(values.map((group) => group.year)).size > 1
    const formatter = new Intl.DateTimeFormat(undefined, {
      ...(spansYears ? { year: 'numeric' as const } : {}),
      month: 'short',
      day: 'numeric',
    })
    return values.map((group) => ({
      ...group,
      // Narrow panels may break a date before its year, never inside the day.
      label: formatter.format(group.date).replace(/(?<!,) /g, '\u00a0'),
      mean: group.validCount > 0 ? group.total / group.validCount : null,
    }))
  }, [solves])
  const rows = useMemo(() => {
    const direction = sort.descending ? -1 : 1
    return [...days].sort((a, b) => {
      const newestFirst = b.date.getTime() - a.date.getTime()
      if (sort.key === 'day') return sort.descending ? newestFirst : -newestFirst
      if (sort.key === 'solves') {
        // Valid solves decide; total attempts only separate equal valid counts.
        const difference = a.validCount - b.validCount || a.count - b.count
        return direction * difference || newestFirst
      }
      const left = a[sort.key]
      const right = b[sort.key]
      // Days with only DNFs have no time and stay last in both directions.
      if (left === null || right === null) {
        return Number(left === null) - Number(right === null) || newestFirst
      }
      return direction * (left - right) || newestFirst
    })
  }, [days, sort])

  if (days.length === 0) return <p className="tool-note">No dated solves yet.</p>
  return (
    <div className="daily-tool"><div className="tool-scroll">
      <Table className="tool-table">
        <thead>
          <tr>
            {DAILY_COLUMNS.map(({ key, label, descendingFirst }) => {
              const active = sort.key === key
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
                >
                  <Button
                    type="button"
                    title={key === 'solves' ? 'Sort by valid solves, then total attempts' : undefined}
                    onClick={() => setSort({
                      key,
                      descending: active ? !sort.descending : descendingFirst,
                    })}
                  >
                    <span>{label}</span>
                    {key === 'solves' ? <small>Valid/total</small> : null}
                  </Button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((day) => (
            <tr key={day.key} data-date={day.key}>
              <th scope="row">{day.label}</th>
              <td><b>{day.validCount}</b>/{day.count}</td>
              <td>{day.best === null ? '—' : formatTime(day.best)}</td>
              <td>{day.mean === null ? '—' : formatTime(day.mean)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div></div>
  )
}
