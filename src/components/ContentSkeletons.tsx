import { ANALYTICS_SECTION_LABELS, normalizeAnalyticsSections } from '../lib/analyticsSettings'
import type { AnalyticsSectionSetting } from '../types'
import { AppVersion } from './AppVersion'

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
          {count > 0 && <span className="skeleton-block is-scope" />}
        </div>
      </header>
      {count === 0 ? <div className="analytics-overview-empty"><span className="skeleton-block is-scope" /></div> : (
        <div className="analytics-overview">
          {([['hero', hero], ['detail', detail]] as const).map(([variant, labels]) => (
            <div key={variant} className={'analytics-overview-' + variant} data-count={labels.length}>
              {labels.map(label => (
                <div className={'analytics-stat is-' + variant} key={label}>
                  <span className="analytics-stat-label">{label}</span>
                  <strong><span className="skeleton-block is-value" /></strong>
                  {(label.startsWith('Current') || label === 'Total solves') && (
                    <span className="analytics-stat-detail"><span className="skeleton-block is-note" /></span>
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
        {Array.from({ length: 5 }, (_, i) => <span key={i} className="skeleton-block" />)}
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
          Analysis<span className="skeleton-block is-control" />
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
                  <span className="time-trend-chip" key={label}><span className="skeleton-block is-chip" /></span>
                ))}
              </div>
            )}
            {empty || table ? Array.from({ length: empty ? 1 : 5 }, (_, i) => (
              <span key={i} className="skeleton-block is-row" />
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
          <span className="skeleton-block is-action" /><span className="skeleton-block is-action" />
        </div>
      </header>
      <div className="panel training-algorithms-filters" aria-hidden="true">
        <span className="skeleton-block is-action" /><span className="skeleton-block is-action" />
        <span className="skeleton-block is-action" />
      </div>
      <section className="panel training-algorithms-section training-algorithms-summary" aria-hidden="true">
        <h2>Practice summary</h2>
        <dl className="training-stat-grid">
          {['Attempts', 'Successes', 'DNF rate', 'Best measured', 'Mean measured'].map(label => (
            <div key={label}><dt>{label}</dt><dd><span className="skeleton-block is-value" /></dd></div>
          ))}
        </dl>
      </section>
      <div className="training-algorithms-charts" aria-hidden="true">
        {['Time progression', 'Practice volume'].map(title => (
          <section key={title} className="panel training-algorithms-section"><h2>{title}</h2><Plot /></section>
        ))}
      </div>
    </main>
  )
}

type SkeletonProps = { algorithms: true } | {
  algorithms?: false
  count: number
  sections: AnalyticsSectionSetting[]
}

export function AnalyticsSkeleton(props: SkeletonProps) {
  if (props.algorithms) return <AlgorithmsSkeleton />
  const { count, sections } = props
  const visible = normalizeAnalyticsSections(sections).filter(section => section.visible)
  return (
    <main className={'analytics-page analytics-skeleton' + (count ? '' : ' is-empty')}
      role="status" aria-label="Loading analytics">
      <header className="analytics-heading" aria-hidden="true">
        <div className="analytics-heading-copy">
          <h1>Analytics</h1><span className="skeleton-block is-count" />
        </div>
        <div className="analytics-heading-actions">
          <span className="skeleton-block is-action" /><span className="skeleton-block is-action" />
        </div>
      </header>
      <span className="analytics-action analytics-filters-toggle" aria-hidden="true">Filters</span>
      <section className="analytics-filters is-collapsed" aria-hidden="true">
        <div className="analytics-filter-controls">
          {filters.map(([label, field]) => (
            <span className={'analytics-filter-field ' + field} key={field}>
              {label}<span className="skeleton-block is-control" />
            </span>
          ))}
          <span className="skeleton-block is-action" />
        </div>
      </section>
      {visible.some(section => section.id === 'overview') && <Overview count={count} />}
      <Analysis tabs={visible.filter(section => section.id !== 'overview')} empty={!count} />
      <footer className="analytics-footer" aria-hidden="true"><AppVersion /></footer>
    </main>
  )
}

export function TrainingSkeleton() {
  return (
    <main
      className="training-workspace training-skeleton"
      role="status"
      aria-label="Loading training"
    >
      <div className="primary-column">
        <div className="skeleton-panel is-timer">
          <span className="skeleton-block is-timer-readout" />
        </div>
        <span className="skeleton-block is-caption" />
      </div>
      <aside className="side-column" aria-hidden="true">
        <span className="skeleton-block is-card" />
        <span className="skeleton-block is-chart" />
      </aside>
    </main>
  )
}
