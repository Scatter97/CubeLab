import { useMemo, useState } from 'react'
import { Button, Table } from '@/components/ui/elements'
import type { AnalyticsSolve } from '../lib/analytics'
import { getEventLabel } from '../lib/events'
import { formatSolveCount, formatTime } from '../lib/format'
import {
  BREAKDOWN_MIN_SOLVES,
  breakdownGroups,
  practiceTip,
  rollingMeans,
  summarizeBreakdown,
  type BreakdownGroup,
  type StepChange,
} from '../lib/solveBreakdown'
import type { Session } from '../types'
import { AnalyticsLineChart, type AnalyticsSeries } from './AnalyticsCharts'
import { Select } from './Select'
import './solve-breakdown.css'

/** Follows the step, so a step keeps its color in the bars, the table and the chart. */
const stepColor = (step: number) => `var(--step-${step + 1})`
/** Differences use the times as they are shown, so they agree with them. */
const shownDifference = (left: number, right: number) => (Math.floor(left / 10) - Math.floor(right / 10)) * 10
const withUnit = (ms: number) => (ms < 60_000 ? `${formatTime(ms)} s` : formatTime(ms))
const formatShare = (share: number) => `${Math.round(share * 100)}%`

const CHANGE_LABELS: Record<StepChange, string> = {
  faster: 'Faster than before',
  slower: 'Slower than before',
  same: 'About the same as before',
}

interface Props {
  /** Solves matching the Analytics filters, oldest first. */
  solves: readonly AnalyticsSolve[]
  /** Every session, to explain why there are no step times. */
  sessions: readonly Session[]
  onSelectSolve: (solve: AnalyticsSolve) => void
  onStartTraining?: () => void
}

/** Where the time of a phased solve goes, how that changed, and which step to practice. */
export function SolveBreakdown({ solves, sessions, onSelectSolve, onStartTraining }: Props) {
  const groups = useMemo(() => breakdownGroups(solves), [solves])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const group = groups.find((entry) => entry.key === selectedKey) ?? groups[0]
  if (!group) {
    const phased = sessions.filter((session) => session.kind === 'phased')
    return (
      <p className="analytics-empty" role="status" data-testid="solve-breakdown-empty">
        {phased.length === 0
          ? 'No step times yet. Make a new session, choose Phased as its type and name your steps, such as Cross, F2L, OLL and PLL. Then press the timer at the end of each step.'
          : phased.every((session) => session.unofficial)
            ? 'Your phased sessions are unofficial, and unofficial sessions are not included in Analytics.'
            : 'No solves with step times match these filters.'}
      </p>
    )
  }
  const manyEvents = new Set(groups.map((entry) => entry.event)).size > 1
  return (
    <div className="analytics-chart-stack solve-breakdown" data-testid="solve-breakdown">
      {groups.length > 1 ? (
        <div className="analytics-chart-toolbar">
          <label>
            Steps
            <Select
              className="solve-breakdown-select"
              value={group.key}
              ariaLabel="Steps to show"
              testId="solve-breakdown-steps"
              options={groups.map((entry) => ({
                value: entry.key,
                label: `${manyEvents ? `${getEventLabel(entry.event)}: ` : ''}${entry.steps.join(', ')}`,
              }))}
              onChange={setSelectedKey}
            />
          </label>
        </div>
      ) : null}
      <GroupBreakdown
        key={group.key}
        group={group}
        onSelectSolve={onSelectSolve}
        onStartTraining={onStartTraining}
      />
    </div>
  )
}

function GroupBreakdown({
  group,
  onSelectSolve,
  onStartTraining,
}: { group: BreakdownGroup } & Pick<Props, 'onSelectSolve' | 'onStartTraining'>) {
  const summary = useMemo(() => summarizeBreakdown(group), [group])
  const series = useMemo(
    () => group.steps.map((label, step): AnalyticsSeries => ({
      key: String(step),
      label,
      color: stepColor(step),
      line: 'smooth',
      values: rollingMeans(group.times[step]!),
    })),
    [group],
  )
  const { steps, latestCount, beforeCount, meanMs, beforeMs } = summary
  const compared = beforeMs !== null
  const practice = summary.practice === null ? null : steps[summary.practice]!
  const slower = summary.slower === null ? null : steps[summary.slower]!
  const tip = practice && practiceTip(practice.name, group.event)
  const latestLabel = compared ? `Latest ${latestCount}` : formatSolveCount(latestCount)
  const longest = Math.max(meanMs, beforeMs ?? 0)

  return (
    <>
      <div className="solve-breakdown-practice" data-testid="solve-breakdown-practice">
        {practice ? (
          <>
            <h3>Practice {practice.name}</h3>
            <p>
              It has the most to gain: <b>{withUnit(shownDifference(practice.medianMs, practice.fastMs))}</b> a
              solve. You usually take {formatTime(practice.medianMs)}, and{' '}
              {formatTime(practice.fastMs)} or less in your fastest quarter.
              {tip ? ` ${tip.text}` : ''}
            </p>
          </>
        ) : null}
        {slower ? (
          <p>
            {slower === practice ? 'It' : slower.name} got slower:{' '}
            {formatTime(slower.meanMs)} on average, up from {formatTime(slower.beforeMs!)}.
          </p>
        ) : null}
        {!compared ? (
          <p>
            {latestCount < BREAKDOWN_MIN_SOLVES ? `A suggestion needs ${BREAKDOWN_MIN_SOLVES} solves. ` : ''}
            After {2 * BREAKDOWN_MIN_SOLVES} solves, your latest ones are compared with those before them.
          </p>
        ) : null}
        {tip?.training && onStartTraining ? (
          <Button type="button" className="time-trend-button" onClick={onStartTraining}>Open Training</Button>
        ) : null}
      </div>

      <div className="solve-breakdown-bars">
        <StepBar
          label={latestLabel}
          totalMs={meanMs}
          scale={longest}
          steps={steps.map((step) => ({ name: step.name, ms: step.meanMs }))}
        />
        {compared ? (
          <StepBar
            label={`${beforeCount.toLocaleString()} before`}
            totalMs={beforeMs}
            scale={longest}
            steps={steps.map((step) => ({ name: step.name, ms: step.beforeMs! }))}
          />
        ) : null}
      </div>

      <div className={`solve-breakdown-main${compared ? ' has-chart' : ''}`}>
        <div className="analytics-table-wrap">
          <Table className="analytics-table solve-breakdown-table" data-testid="solve-breakdown-table">
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">{compared ? latestLabel : 'Mean'}</th>
                {compared ? <th scope="col" className="is-before">Before</th> : null}
                {compared ? <th scope="col">Change</th> : null}
                <th scope="col">Share</th>
                <th scope="col" title="How much a typical solve would save if this step took as long as in your fastest quarter">
                  To gain
                </th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step, index) => (
                <tr key={index}>
                  <th scope="row">
                    <i style={{ background: stepColor(index) }} aria-hidden="true" />
                    {step.name}
                  </th>
                  <td>{formatTime(step.meanMs)}</td>
                  {compared ? <td className="is-before">{formatTime(step.beforeMs!)}</td> : null}
                  {compared ? <ChangeCell change={step.change!} ms={shownDifference(step.meanMs, step.beforeMs!)} /> : null}
                  <td>{formatShare(step.share)}</td>
                  <td className={index === summary.practice ? 'is-most' : undefined}>
                    {latestCount < BREAKDOWN_MIN_SOLVES ? '—' : formatTime(shownDifference(step.medianMs, step.fastMs))}
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row">Solve</th>
                <td>{formatTime(meanMs)}</td>
                {compared ? <td className="is-before">{formatTime(beforeMs)}</td> : null}
                {compared ? <ChangeCell change={summary.change!} ms={shownDifference(meanMs, beforeMs)} /> : null}
                <td>100%</td>
                <td />
              </tr>
            </tbody>
          </Table>
        </div>
        {compared ? (
          <AnalyticsLineChart
            title={`Step times (mean of ${BREAKDOWN_MIN_SOLVES})`}
            ariaLabel={`Mean of ${BREAKDOWN_MIN_SOLVES} solves for each step`}
            series={series}
            xLabel={(index) => `#${index + 1}`}
            formatValue={formatStep}
            formatTick={formatStep}
            onSelectIndex={(index) => {
              const solve = group.solves[index]
              if (solve) onSelectSolve(solve)
            }}
            testId="solve-breakdown-chart"
          />
        ) : null}
      </div>
      <p className="analytics-note">
        Times are means. DNFs, the extra 2 seconds of a +2 and solves without step times are left out.
        {compared ? ' A change is colored when it is larger than your usual spread explains.' : ''}
      </p>
    </>
  )
}

const formatStep = (ms: number) => formatTime(ms)

function ChangeCell({ change, ms }: { change: StepChange; ms: number }) {
  return (
    <td className={`is-${change}`} title={CHANGE_LABELS[change]}>
      {ms === 0 ? '' : ms < 0 ? '−' : '+'}{formatTime(Math.abs(ms))}
      <span className="sr-only"> {CHANGE_LABELS[change]}</span>
    </td>
  )
}

function StepBar({ label, totalMs, scale, steps }: {
  label: string
  totalMs: number
  /** The longest solve shown, so the bars share one scale. */
  scale: number
  steps: readonly { name: string; ms: number }[]
}) {
  const describe = ({ name, ms }: { name: string; ms: number }) =>
    `${name}: ${formatTime(ms)} (${formatShare(totalMs > 0 ? ms / totalMs : 0)})`
  return (
    <>
      <span>{label}</span>
      <div className="solve-breakdown-track">
        <div
          className="solve-breakdown-bar"
          role="img"
          aria-label={`${label}, ${formatTime(totalMs)}. ${steps.map(describe).join(', ')}`}
          style={{ width: `${scale > 0 ? (totalMs / scale) * 100 : 0}%` }}
        >
          {steps.map((step, index) => step.ms > 0 ? (
            <span key={index} title={describe(step)} style={{ flexGrow: step.ms }}>
              <i style={{ background: stepColor(index) }} />
            </span>
          ) : null)}
        </div>
      </div>
      <strong>{formatTime(totalMs)}</strong>
    </>
  )
}
