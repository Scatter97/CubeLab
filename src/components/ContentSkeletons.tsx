import { Card, Skeleton } from '@/components/ui/elements'
import { useMemo, type CSSProperties } from 'react'
import { ANALYTICS_SECTION_LABELS, normalizeAnalyticsSections } from '../lib/analyticsSettings'
import { cubeFaceFill } from '../lib/cubeColors'
import { CUBE_FACES } from '../lib/cubeNet'
import { crossFaces } from '../lib/training/catalog/crossCases'
import { trainingSetName } from '../lib/training/names'
import { RECENT_SESSION_SHORT } from '../lib/training/recentSessions'
import { trainingSkeletonContent, type TrainingSkeletonContent } from '../lib/training/skeletonContent'
import {
  readTrainingPresentation, TRAINING_SPLIT_KEY, TRAINING_STATISTICS_KEY,
} from '../lib/training/statisticsPreferences'
import { TRAINING_SETS, type TrainingCategoryId, type TrainingData } from '../lib/training/types'
import type { AnalyticsSectionSetting } from '../types'
import { AppVersion } from './AppVersion'
import './face-toggles.css'
import { CubeMark } from './Icons'
import { TodayCard, type TodayProps } from './practice/TodayCard'
import { DEFAULT_STATS_SPLIT } from './SidebarSplit'
import { trainingModeNote } from './training/trainingSelectionPresentation'

const filters = [
  ['Event', 'is-event'], ['Session type', 'is-kind'], ['Sessions', 'analytics-multiselect'],
  ['Date range', 'is-date'], ['Last solves', 'is-limit'], ['Penalty', 'is-penalty'],
] as const

function Overview({ count }: { count: number }) {
  const hero = ['Best single', ...[5, 12, 50].filter(n => n <= count).map(n => 'Current ao' + n), 'Total solves']
  const detail = [
    'Worst single', 'Mean', 'Median', 'Standard deviation', 'Practice time',
    'Active days', 'DNF rate', 'Improvement',
    ...[100, 1000].filter(n => n <= count).map(n => 'Current ao' + n),
  ]
  return (
    <section className="analytics-section is-wide skeleton-overview" aria-hidden="true">
      <header className="analytics-section-header">
        <div className="analytics-section-heading">
          <h2>{ANALYTICS_SECTION_LABELS.overview}</h2>
          {count > 0 && <Skeleton className="skeleton-block is-scope" />}
        </div>
      </header>
      {count === 0 ? <div className="analytics-overview-empty"><Skeleton className="skeleton-block is-scope" /></div> : (
        <div className="analytics-overview">
          {([['hero', hero], ['detail', detail]] as const).map(([variant, labels]) => (
            <div key={variant} className={'analytics-overview-' + variant} data-count={labels.length}>
              {labels.map(label => (
                <div className={'analytics-stat is-' + variant} key={label}>
                  <span className="analytics-stat-label">{label}</span>
                  <strong><Skeleton className="skeleton-block is-value" /></strong>
                  {(label.startsWith('Current') || label === 'Total solves') && (
                    <span className="analytics-stat-detail"><Skeleton className="skeleton-block is-note" /></span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function Plot() {
  return (
    <div className="analytics-chart">
      <div className="analytics-chart-plot skeleton-plot">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="skeleton-block" />)}
      </div>
    </div>
  )
}

function Analysis({ tabs, empty }: { tabs: AnalyticsSectionSetting[], empty: boolean }) {
  const first = tabs[0]?.id
  if (!first) return null
  const table = first === 'personalBests' || first === 'sessions'
  return (
    <div className="analytics-analysis-layout" aria-hidden="true">
      <div className="analytics-analysis-nav">
        <div className="analytics-analysis-nav-heading"><h2>Analysis</h2></div>
        <div className="analytics-analysis-tabs">
          {tabs.map(({ id }) => (
            <span className={'analytics-analysis-tab' + (id === first ? ' is-selected' : '')} key={id}>
              {ANALYTICS_SECTION_LABELS[id]}
            </span>
          ))}
        </div>
        <div className="analytics-analysis-mobile-select">
          Analysis<Skeleton className="skeleton-block is-control" />
        </div>
      </div>
      <div className="analytics-analysis-content">
        <section className="analytics-section">
          <header className="analytics-section-header"><h2>{ANALYTICS_SECTION_LABELS[first]}</h2></header>
          <div className="analytics-chart-stack">
            {first === 'progression' && (
              <div className="analytics-chart-toolbar">
                <span>Series</span>
                {['Single', 'ao5', 'ao12', 'ao50', 'ao100', 'ao1000', 'Solve #', 'Date'].map(label => (
                  <span className="time-trend-chip" key={label}><Skeleton className="skeleton-block is-chip" /></span>
                ))}
              </div>
            )}
            {empty || table ? Array.from({ length: empty ? 1 : 5 }, (_, i) => (
              <Skeleton key={i} className="skeleton-block is-row" />
            )) : <Plot />}
          </div>
        </section>
      </div>
    </div>
  )
}

function AlgorithmsSkeleton() {
  return (
    <main className="analytics-page training-algorithms analytics-skeleton" role="status" aria-label="Loading algorithms">
      <header className="analytics-heading" aria-hidden="true">
        <h1>Algorithms</h1>
        <div className="analytics-heading-actions">
          <Skeleton className="skeleton-block is-action" /><Skeleton className="skeleton-block is-action" />
        </div>
      </header>
      <div className="panel training-algorithms-filters" aria-hidden="true">
        <Skeleton className="skeleton-block is-action" /><Skeleton className="skeleton-block is-action" />
        <Skeleton className="skeleton-block is-action" />
      </div>
      <Card className="panel training-algorithms-section training-algorithms-summary" aria-hidden="true">
        <h2>Practice summary</h2>
        <dl className="training-stat-grid">
          {['Attempts', 'Successes', 'DNF rate', 'Best measured', 'Mean measured'].map(label => (
            <div key={label}><dt>{label}</dt><dd><Skeleton className="skeleton-block is-value" /></dd></div>
          ))}
        </dl>
      </Card>
      <div className="training-algorithms-charts" aria-hidden="true">
        {['Time progression', 'Practice volume'].map(title => (
          <Card key={title} className="panel training-algorithms-section"><h2>{title}</h2><Plot /></Card>
        ))}
      </div>
    </main>
  )
}

type SkeletonProps = { algorithms: true } | {
  algorithms?: false
  count: number
  sections: AnalyticsSectionSetting[]
  showFooter?: boolean
}

export function AnalyticsSkeleton(props: SkeletonProps) {
  if (props.algorithms) return <AlgorithmsSkeleton />
  const { count, sections, showFooter = true } = props
  const visible = normalizeAnalyticsSections(sections).filter(section => section.visible)
  return (
    <main className={'analytics-page analytics-skeleton' + (count ? '' : ' is-empty')}
      role="status" aria-label="Loading analytics">
      <header className="analytics-heading" aria-hidden="true">
        <div className="analytics-heading-copy">
          <h1>Analytics</h1><Skeleton className="skeleton-block is-count" />
        </div>
        <div className="analytics-heading-actions">
          <Skeleton className="skeleton-block is-action" />
        </div>
      </header>
      <span className="analytics-action analytics-filters-toggle" aria-hidden="true">Filters</span>
      <section className="analytics-filters is-collapsed" aria-hidden="true">
        <div className="analytics-filter-controls">
          {filters.map(([label, field]) => (
            <span className={'analytics-filter-field ' + field} key={field}>
              {label}<Skeleton className="skeleton-block is-control" />
            </span>
          ))}
          <Skeleton className="skeleton-block is-action" />
        </div>
      </section>
      {visible.some(section => section.id === 'overview') && <Overview count={count} />}
      <Analysis tabs={visible.filter(section => section.id !== 'overview')} empty={!count} />
      {showFooter ? <footer className="analytics-footer" aria-hidden="true"><AppVersion placeholder /></footer> : null}
    </main>
  )
}

/** Label rows with a placeholder value, in the Hub's statistics list style. */
function HubRows({ labels, className = '' }: { labels: readonly string[], className?: string }) {
  return (
    <dl className={'training-hub-stats ' + className}>
      {labels.map(label => (
        <div key={label}><dt>{label}</dt><dd><Skeleton className="skeleton-block is-value" /></dd></div>
      ))}
    </dl>
  )
}

const WEEKDAYS = ['M', '', 'W', '', 'F', '', 'S'] as const
const ACTIVITY_WEEKS = 12

/** The Practice activity calendar's grid and legend, so it takes the same room. */
function ActivityCalendar() {
  return (
    <div className="training-activity-calendar">
      <div className="training-activity-grid">
        {Array.from({ length: ACTIVITY_WEEKS + 1 }, (_, i) => <span key={i} className="training-activity-axis" />)}
        {WEEKDAYS.map((label, day) => [
          <span key={'d' + day} className="training-activity-axis training-activity-weekday">{label}</span>,
          ...Array.from({ length: ACTIVITY_WEEKS }, (_, week) => (
            <span key={day + '-' + week} className="training-activity-cell" />
          )),
        ])}
      </div>
      <div className="training-activity-legend">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map(level => <span key={level} className={'training-activity-legend-swatch level-' + level} />)}
        <span>More</span>
      </div>
    </div>
  )
}

type TrainingSkeletonViewProps = { content: TrainingSkeletonContent, cstimerLayout: boolean, showFooter?: boolean, today?: TodayProps }

/** Stands in for the Training Hub (no session open). */
function TrainingHubSkeleton({ content, cstimerLayout, phone, showFooter = true, today }: TrainingSkeletonViewProps & { phone: boolean }) {
  const onePage = !cstimerLayout && !phone
  const faces = content.setId === 'cross' ? crossFaces(content.enabledCaseIds) : []
  const header = (
    <header className="training-hub-header">
      <h1>Training Hub</h1>
      {cstimerLayout ? <span className="training-hub-mode-tag">{content.caption}</span> : null}
    </header>
  )
  // The goal and the solves are already loaded, so this card is the real one.
  const todayPanel = today ? <Card className="panel training-hub-panel today-panel"><TodayCard today={today} /></Card> : null
  const headline = content.hasAttempts ? (
    <div className="training-activity-headline">
      <p className="training-activity-cadence"><Skeleton className="skeleton-block is-cadence" /></p>
    </div>
  ) : null
  const recentPanel = (
    <Card className="panel training-hub-panel training-hub-recent">
      <div className="training-hub-cases">
        <h2>Recent sessions</h2><span className="text-button">View all</span>
      </div>
      {!content.recent.length ? <p className="training-muted">Completed sessions appear here.</p> : onePage ? (
        <div className="training-recent-scroll">
          <div className="training-recent-row training-recent-head">
            <span>Session</span><span>Type</span><span>Attempts</span><span>Change</span><span>Date</span><span />
          </div>
          <ul className="training-recent-rows">
            {content.recent.map((row, i) => (
              <li key={i} className="training-recent-row">
                <strong>{row.name}</strong>
                <span>{row.type}</span>
                <span className="training-recent-attempts">{row.attempts}<span> {row.attempts === 1 ? 'attempt' : 'attempts'}</span></span>
                <Skeleton className="skeleton-block is-date" />
                <Skeleton className="skeleton-block is-date" />
                <div className="training-actions"><span className="button button-secondary button-small">Review</span></div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ul className="training-archive-rows">
          {content.recent.slice(0, RECENT_SESSION_SHORT).map((row, i) => (
            <li key={i}>
              <div className="training-archive-row-copy"><strong>{row.name}</strong><span>{row.detail}</span></div>
              <Skeleton className="skeleton-block is-date" />
              <div className="training-actions"><span className="button button-secondary button-small">Review</span></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
  return (
    <main className={'training-hub training-skeleton' + (cstimerLayout ? ' is-cstimer' : '') + (onePage ? ' is-one-page' : '')}
      role="status" aria-label="Loading training">
      <div className="training-hub-content" aria-hidden="true" inert>
        {onePage ? null : header}
        {onePage ? null : todayPanel}
        <div className="training-hub-grid">
          <Card className="panel training-hub-panel training-hub-setup">
            {onePage ? header : <h2>Session setup</h2>}
            <div className="training-hub-field">Session name<Skeleton className="skeleton-block is-input" /></div>
            <div className="training-hub-category">
              {([
                ['Training set', TRAINING_SETS.map(id => [trainingSetName(id), content.setId === id] as const)],
                ...(faces.length ? [] : [['Practice type', [['Execution', !content.recognition], ['Recognition (BETA)', content.recognition]]] as const]),
              ] as const).map(([legend, options]) => (
                <fieldset className="training-hub-switch" key={legend}>
                  <legend>{legend}</legend>
                  <div className="competition-kind-toggle">
                    {options.map(([option, active]) => (
                      <span key={option} className={'button button-secondary button-small' + (active ? ' is-active' : '')}>
                        {option}
                      </span>
                    ))}
                  </div>
                </fieldset>
              ))}
              {faces.length ? <div className="training-hub-switch training-hub-colors">
                <span>Cross color</span>
                <div className="training-hub-color-choices">
                  <div className="face-toggles">
                    {CUBE_FACES.map(face => <span key={face} className={faces.includes(face) ? 'is-active' : undefined}
                      style={{ background: cubeFaceFill(face) }} />)}
                  </div>
                  <span className={'button button-secondary button-small' + (faces.length === CUBE_FACES.length ? ' is-active' : '')}>All</span>
                </div>
              </div> : null}
            </div>
            {onePage ? null : <p className="training-muted">{trainingModeNote(content.setId)}</p>}
            <div className={onePage ? 'training-hub-start' : 'training-hub-cases'}>
              <span>{content.casesLabel}</span>
              {faces.length ? null : <span className="button button-secondary">Edit cases</span>}
              {onePage ? <span className="button button-primary">Begin training</span> : null}
            </div>
            {onePage ? null : (
              <div className="training-hub-workspace">
                <span className="button button-primary">Begin training</span>
              </div>
            )}
          </Card>
          <div className="training-hub-rail">
            <Card className="panel training-hub-panel training-hub-stats-panel">
              <div className="training-hub-cases">
                <h2>{content.categoryName} statistics</h2>
                <span className="text-button">Algorithms</span>
              </div>
              <HubRows labels={['Attempts', 'Best raw time', 'Mean raw time', 'DNF rate']} />
            </Card>
            <Card className="panel training-hub-panel training-hub-activity-panel">
              <div className="training-hub-cases">
                <h2>Practice activity</h2>
                {onePage ? headline : null}
              </div>
              {!content.hasAttempts ? (
                <p className="training-muted training-activity-empty">
                  No practice yet. Days you train appear here after your first attempt.
                </p>
              ) : onePage ? null : headline}
              <ActivityCalendar />
              <HubRows className="training-activity-rows"
                labels={['Current streak', 'Longest streak', 'Attempts (7 days)', 'Last practiced']} />
            </Card>
          </div>
          {onePage ? <div className="training-hub-main">{todayPanel}{recentPanel}</div> : null}
        </div>
        {onePage ? null : recentPanel}
        {cstimerLayout && showFooter ? <footer className="training-hub-footer"><AppVersion placeholder /></footer> : null}
      </div>
    </main>
  )
}

/** Stands in for the Training workspace (a session open): Setup, clock and sidebar. */
function TrainingWorkspaceSkeleton({ content, cstimerLayout, showFooter = true }: TrainingSkeletonViewProps) {
  const split = content.split ?? DEFAULT_STATS_SPLIT
  return (
    <main className={'workspace training-workspace training-skeleton' + (cstimerLayout ? ' is-cstimer' : '')}
      data-layout={cstimerLayout ? 'cstimer' : undefined} data-sidebar="open"
      role="status" aria-label="Loading training">
      <div className="primary-column" aria-hidden="true">
        <Card className="panel scramble-panel training-scramble">
          <div className="scramble-header">
            <div className="section-heading"><h2>Setup</h2></div>
            <div className="training-setup-toolbar">
              <span className="training-action-trigger"><span>?</span></span>
              <span className="button button-secondary button-small">Next setup</span>
            </div>
          </div>
          <div className="scramble-body training-setup-body">
            <div className={'training-preparation' + (content.recognition ? ' is-recognition' : '')}>
              <Skeleton className="skeleton-block is-scramble" />
              {content.recognition ? (
                <div className="training-precursor">
                  <span>Precursor after start</span><Skeleton className="skeleton-block is-precursor" />
                </div>
              ) : (
                <div className="training-current-case">
                  <Skeleton className="skeleton-block is-case" /><Skeleton className="skeleton-block is-case-name" />
                </div>
              )}
            </div>
          </div>
        </Card>
        <div className="timer-stage phase-idle is-disabled">
          <div className="timer-surface">
            <span className="readout-zone"><Skeleton className="skeleton-block is-timer-readout" /></span>
          </div>
        </div>
        <div className="session-caption">
          <span>{content.caption}</span>
          {content.attemptsLabel ? <span className="session-footer-summary">{content.attemptsLabel}</span> : null}
          {showFooter ? <AppVersion placeholder /> : null}
        </div>
      </div>
      <aside className="side-column training-sidebar" aria-hidden="true">
        <Card className="panel session-panel training-controls">
          <div className="panel-heading"><h2>Current session</h2></div>
          {content.session ? <>
            <p><strong>{content.session.name}</strong></p>
            <p className="training-muted">{content.session.detail}</p>
          </> : <>
            <p><Skeleton className="skeleton-block is-name" /></p>
            <p className="training-muted"><Skeleton className="skeleton-block is-note" /></p>
          </>}
          <div className="training-actions"><span className="button button-secondary button-small">End session</span></div>
        </Card>
        <div className="sidebar-split" style={{ '--skeleton-split': split } as CSSProperties}>
          <Card className="panel stats-panel">
            <div className="stats-scroll">
              <div className="panel-heading">
                <h2>Statistics</h2>
                <div className="statistics-heading-meta">
                  <span className="count-pill">{content.sessionAttempts} {content.sessionAttempts === 1 ? 'attempt' : 'attempts'}</span>
                  <span className="training-action-trigger"><span>⋯</span></span>
                </div>
              </div>
              {content.statRows.length ? (
                <div className="stats-grid">
                  {content.statRows.map(row => (
                    <div className="stat-entry" key={row.label}>
                      {row.window ? (
                        <span className={'stat-main' + (content.current ? ' has-current' : '') + (content.best ? ' has-best' : '')}>
                          <span className="stat-label">{row.label}</span>
                          {content.current ? <span className="stat-current"><span>Current</span><strong><Skeleton className="skeleton-block is-stat" /></strong></span> : null}
                          {content.best ? <span className="stat-best"><span>Best</span><strong><Skeleton className="skeleton-block is-stat" /></strong></span> : null}
                        </span>
                      ) : (
                        <div className="training-stat-metric">
                          <span className="stat-label">{row.label}</span><strong><Skeleton className="skeleton-block is-stat" /></strong>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : <p className="stats-empty">No statistics shown. Choose rows in Customize.</p>}
              <div className="stats-footer" />
            </div>
          </Card>
          <div className="sidebar-divider" />
          <Card className="panel history-panel">
            <div className="panel-heading history-heading">
              <h2>Attempts<span className="heading-count">{content.sessionAttempts}</span></h2>
            </div>
            <div className="history-scroll">
              {content.sessionAttempts ? (
                <ol className="history-list">
                  {Array.from({ length: Math.min(content.sessionAttempts, 12) }, (_, i) => (
                    <li key={i} className="history-row">
                      <span className="history-main">
                        <span className="history-time"><Skeleton className="skeleton-block is-stat" /></span>
                        <span className="history-copy"><Skeleton className="skeleton-block is-note" /></span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="history-empty">
                  <span className="empty-mark"><CubeMark size={44} /></span>
                  <p>No attempts yet.</p>
                </div>
              )}
            </div>
          </Card>
        </div>
      </aside>
    </main>
  )
}

/**
 * Shown while the Training chunks download. It mirrors the screen that will
 * appear (the Hub, or the workspace when a session is open) with the saved
 * labels and counts, so nothing moves when the real screen replaces it.
 */
export function TrainingSkeleton({ data, category, workspace = false, cstimerLayout = false, phone = false, showFooter = true, today }: {
  data: TrainingData | null
  /** The open workspace category, or null on the Hub. */
  category: TrainingCategoryId | null
  workspace?: boolean
  cstimerLayout?: boolean
  phone?: boolean
  showFooter?: boolean
  today?: TodayProps
}) {
  const content = useMemo(() => trainingSkeletonContent({
    data, category: workspace ? category : null,
    statistics: readTrainingPresentation(TRAINING_STATISTICS_KEY),
    split: readTrainingPresentation(TRAINING_SPLIT_KEY),
  }), [category, data, workspace])
  return workspace
    ? <TrainingWorkspaceSkeleton content={content} cstimerLayout={cstimerLayout} showFooter={showFooter} />
    : <TrainingHubSkeleton content={content} cstimerLayout={cstimerLayout} phone={phone} showFooter={showFooter} today={today} />
}
