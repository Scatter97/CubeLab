import { lazy, Suspense } from 'react'
import { Toggle } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import type { TrainingData } from '../lib/training/types'
import type { PuzzleEvent, Session, Settings } from '../types'
import { AnalyticsSkeleton } from './ContentSkeletons'
import type { TrainingArchiveRequest } from './training/TrainingArchive'

const AnalyticsPage = lazy(() => import('./AnalyticsPage'))
const AlgorithmsAnalytics = lazy(() => import('./training/AlgorithmsAnalytics'))

export type AnalyticsMode = 'solves' | 'algorithms'

interface AnalyticsViewProps {
  mode: AnalyticsMode
  /** Views opened so far. They stay mounted so their filters are kept. */
  opened: Record<AnalyticsMode, boolean>
  onModeChange: (mode: AnalyticsMode) => void
  sessions: Session[]
  event: PuzzleEvent
  settings: Settings
  onChange: (next: Partial<Settings>) => void
  trainingData: TrainingData | null
  onStartTraining: () => void
  onHistory: (request: TrainingArchiveRequest) => void
  onOpenRecap: () => void
  /** The last tag renamed in Settings. */
  renamedTag: { from: string; to: string } | null
}

/** The Solves and Algorithms views of Analytics, and the switch between them. */
export function AnalyticsView({
  mode,
  opened,
  onModeChange,
  sessions,
  event,
  settings,
  onChange,
  trainingData,
  onStartTraining,
  onHistory,
  onOpenRecap,
  renamedTag,
}: AnalyticsViewProps) {
  return (
    <>
      <nav className="analytics-view-switcher" aria-label="Analytics views">
        <Toggle type="button" className="button button-secondary button-small" aria-pressed={mode === 'solves'}
          onClick={() => onModeChange('solves')}>Solves</Toggle>
        <Toggle type="button" className="button button-secondary button-small" aria-pressed={mode === 'algorithms'}
          onClick={() => onModeChange('algorithms')}>Algorithms</Toggle>
        <Button type="button" className="button button-secondary button-small weekly-recap-open" onClick={onOpenRecap}
          data-testid="weekly-recap-open">Weekly recap</Button>
      </nav>
      <Suspense
        fallback={mode === 'algorithms' ? <AnalyticsSkeleton algorithms /> : (
          <AnalyticsSkeleton
            sections={settings.analytics.sections}
            showFooter={settings.showTimerFooter}
            count={sessions.reduce((total, session) =>
              (session.event ?? session.solves[0]?.event) === event
                ? total + session.solves.length : total, 0)}
          />
        )}
      >
        {opened.solves ? <AnalyticsPage
          sessions={sessions}
          initialEvent={event}
          settings={settings}
          onChange={onChange}
          onStartTraining={onStartTraining}
          renamedTag={renamedTag}
          hidden={mode !== 'solves'}
        /> : null}
        {opened.algorithms ? <AlgorithmsAnalytics data={trainingData} hidden={mode !== 'algorithms'}
          onStart={onStartTraining} onHistory={onHistory} /> : null}
      </Suspense>
    </>
  )
}
