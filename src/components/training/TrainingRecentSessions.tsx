import { Button } from '@/components/ui/elements'
import { memo, useMemo } from 'react'
import { archivedTrainingChange } from '../../lib/training/archive'
import { trainingChangeLabel } from '../../lib/training/format'
import { recentSessionType } from '../../lib/training/recentSessions'
import type { TrainingData, TrainingVisit } from '../../lib/training/types'

/** One session. It is a table row in a wide panel and a stacked card in a narrow one. */
const RecentSession = memo(function RecentSession({ data, visit, onReview, onContinue }: {
  data: TrainingData
  visit: TrainingVisit
  onReview: (id: string) => void
  onContinue?: (id: string) => void
}) {
  const name = visit.session!.name
  const change = useMemo(() => archivedTrainingChange(data, visit), [data, visit])
  const count = visit.attemptIds.length
  return <li className="training-recent-row">
    <strong>{name}</strong>
    <span>{recentSessionType(visit)}</span>
    <span className="training-recent-attempts">{count}<span> {count === 1 ? 'attempt' : 'attempts'}</span></span>
    <span className={change === null ? undefined : change < 0 ? 'training-faster' : change > 0 ? 'training-slower' : undefined}>{trainingChangeLabel(change)}</span>
    <time dateTime={new Date(visit.startedAt).toISOString()}>{new Date(visit.startedAt).toLocaleDateString()}</time>
    <div className="training-actions">
      {onContinue && !visit.lifecycle?.reportPending &&
        <Button type="button" className="button button-primary button-small" onClick={() => onContinue(visit.id)}>Continue</Button>}
      <Button type="button" className="button button-secondary button-small" aria-label={`Review ${name}`} onClick={() => onReview(visit.id)}>Review</Button>
    </div>
  </li>
})

/** The Hub's session list. On desktop this is the only part of the Hub that scrolls. */
export function TrainingRecentSessions({ data, visits, onReview, onContinue, onShowMore }: {
  data: TrainingData
  /** Newest first. */
  visits: readonly TrainingVisit[]
  onReview: (id: string) => void
  /** Offered on the latest session only. */
  onContinue?: (id: string) => void
  onShowMore?: () => void
}) {
  return <div className="training-recent-scroll">
    <div className="training-recent-row training-recent-head" aria-hidden="true">
      <span>Session</span><span>Type</span><span>Attempts</span><span>Change</span><span>Date</span><span />
    </div>
    <ul className="training-recent-rows">
      {visits.map((visit, index) => <RecentSession key={visit.id} data={data} visit={visit}
        onReview={onReview} onContinue={index === 0 ? onContinue : undefined} />)}
    </ul>
    {onShowMore ? <Button type="button" className="button button-secondary training-recent-more" onClick={onShowMore}>Show more</Button> : null}
  </div>
}
