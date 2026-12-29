import { Toggle } from '@/components/ui/controls'
import { Button, Card, Table } from '@/components/ui/elements'
import { useMemo, useState } from 'react'
import { addLocalDays, analyticsSpansMultipleYears, formatAnalyticsAxisDate } from '../../lib/analytics'
import { buildTrainingAnalytics } from '../../lib/training/analytics'
import { listsPracticedOnly } from '../../lib/training/catalog/trainingCases'
import { trainingTime } from '../../lib/training/format'
import { trainingPercentage } from '../../lib/training/statisticsView'
import type { TrainingArchiveRequest } from './TrainingArchive'
import { hasRecognition, trainingCategory, type TrainingData, type TrainingMode, type TrainingSetId } from '../../lib/training/types'
import { useLocalDayRefresh } from '../../hooks/useLocalDayRefresh'
import { AnalyticsLineChart } from '../AnalyticsCharts'
import { TrainingSetSelect } from './TrainingSetup'
import { AdaptiveSelect } from '../ShadcnSelectAdapter'

const countLabel = (count: number) => count.toLocaleString()

export default function AlgorithmsAnalytics({ data, hidden, onStart, onHistory }: {
  data: TrainingData | null
  hidden: boolean
  onStart: () => void
  onHistory: (request: TrainingArchiveRequest) => void
}) {
  const [set, setSet] = useState<TrainingSetId>(() => data?.preferences.selectedSetId ?? 'oll')
  const [chosenMode, setMode] = useState<TrainingMode>('execution')
  const mode = hasRecognition(set) ? chosenMode : 'execution'
  const [range, setRange] = useState(90)
  const day = useLocalDayRefresh()
  const since = range ? addLocalDays(day, 1 - range) : undefined
  const category = trainingCategory(set, mode === 'recognition')
  const analytics = useMemo(() => data ? buildTrainingAnalytics(data.attempts, category, since) : null, [category, data, since])
  const rows = analytics?.cases.filter(row => !listsPracticedOnly(set) || row.statistics.recordedAttempts > 0) ?? []
  const dates = analytics?.days.map(point => point.date) ?? []
  const showYear = analyticsSpansMultipleYears(dates)
  const dateLabel = (index: number) => formatAnalyticsAxisDate(dates[index] ?? day, showYear)
  return <main className="analytics-page training-algorithms" hidden={hidden} aria-labelledby="algorithms-analytics-title">
    <header className="analytics-heading">
      <div className="analytics-heading-copy"><h1 id="algorithms-analytics-title">Algorithms</h1></div>
      <div className="analytics-heading-actions">
        <Button type="button" className="analytics-action" disabled={!data} onClick={() => onHistory({ filters: { set, mode }, dateRange: range })}>Practice history</Button>
        <Button type="button" className="analytics-action is-primary" onClick={onStart}>Start new session</Button>
      </div>
    </header>
    {analytics ? <>
      <div className="training-algorithms-overview">
        <div className="panel training-algorithms-filters">
          <div role="group" aria-label="Practice type" className="training-actions">
            {(['execution', 'recognition'] as const).map(option => <Toggle type="button" key={option}
              className="button button-secondary button-small" aria-pressed={mode === option}
              disabled={option === 'recognition' && !hasRecognition(set)} onClick={() => setMode(option)}>
              {option === 'execution' ? 'Execution' : 'Recognition (BETA)'}</Toggle>)}
          </div>
          <label>Training set <TrainingSetSelect setId={set} onChange={setSet} /></label>
          <label>Date range <AdaptiveSelect
            className="training-select"
            ariaLabel="Date range"
            value={String(range)}
            options={[
              { value: '30', label: 'Last 30 days' },
              { value: '90', label: 'Last 90 days' },
              { value: '0', label: 'All dates' },
            ]}
            onChange={(value) => setRange(Number(value))}
          /></label>
        </div>
        <Card className="panel training-algorithms-section training-algorithms-summary" aria-label="Practice summary">
          <h2>Practice summary</h2>
          {mode === 'recognition' ? <p className="training-muted">Measured times include setup moves.</p> : null}
          <dl className="training-stat-grid">
            <div><dt>Attempts</dt><dd data-testid="algorithms-attempt-count">{analytics.statistics.recordedAttempts}</dd></div>
            <div><dt>Successes</dt><dd>{analytics.statistics.successfulAttempts}</dd></div>
            <div><dt>DNF rate</dt><dd>{trainingPercentage(analytics.statistics.dnfPercentage)}</dd></div>
            <div><dt>Best measured</dt><dd>{trainingTime(analytics.statistics.raw.bestMs)}</dd></div>
            <div><dt>Mean measured</dt><dd>{trainingTime(analytics.statistics.raw.meanMs)}</dd></div>
            {analytics.statistics.unsupportedAttempts ? <div><dt>Unsupported legacy</dt><dd>{analytics.statistics.unsupportedAttempts}</dd></div> : null}
          </dl>
        </Card>
        <div className="training-algorithms-charts">
          <Card className="panel training-algorithms-section">
            <AnalyticsLineChart key={category} title="Time progression" ariaLabel="Daily mean measured time"
              series={[{ key: 'time', label: 'Mean measured time', color: 'var(--accent-strong)', values: analytics.days.map(point => point.meanMs) }]}
              xLabel={dateLabel} formatValue={trainingTime} formatTick={trainingTime}
              emptyMessage="No successful attempts in this range." testId="algorithms-progression" />
          </Card>
          <Card className="panel training-algorithms-section">
            <AnalyticsLineChart key={category} title="Practice volume" ariaLabel="Attempts per practice day"
              series={[{ key: 'volume', label: 'Attempts', color: 'var(--trend-pb)', values: analytics.days.map(point => point.count) }]}
              xLabel={dateLabel} formatValue={countLabel} formatTick={countLabel}
              emptyMessage="No attempts in this range." testId="algorithms-volume" />
          </Card>
        </div>
      </div>
      <Card className="panel training-algorithms-section training-algorithms-cases" aria-labelledby="algorithms-case-title">
        <h2 id="algorithms-case-title">Case performance</h2>
        {rows.length ? <div key={category} className="training-table-wrap" tabIndex={0} role="region" aria-label="Case performance table">
          <Table><thead><tr><th>Case</th><th>Attempts</th><th>DNF rate</th><th>Mean measured</th><th>Best measured</th></tr></thead>
            <tbody>{rows.map(row => {
              const { caseId, name, statistics } = row
              return <tr key={caseId}>
                <th scope="row">{name}</th>
                <td>{statistics.recordedAttempts}</td><td>{trainingPercentage(statistics.dnfPercentage)}</td>
                <td>{trainingTime(statistics.raw.meanMs)}</td><td>{trainingTime(statistics.raw.bestMs)}</td>
              </tr>
            })}</tbody></Table>
        </div> : <p className="training-muted">Cases you practice in this range appear here.</p>}
      </Card>
    </> : <p>Training history is unavailable.</p>}
  </main>
}
