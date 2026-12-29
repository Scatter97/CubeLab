import { Alert, Button } from '@/components/ui/elements'
import { useState } from 'react'
import type { TrainingController } from '../../lib/training/controller'
import { trainingArchiveVisits, type TrainingArchiveFilters } from '../../lib/training/archive'
import { trainingSetName } from '../../lib/training/names'
import { TRAINING_SETS, type TrainingData, type TrainingVisit } from '../../lib/training/types'
import { addLocalDays } from '../../lib/analytics'
import { useLocalDayRefresh } from '../../hooks/useLocalDayRefresh'
import { ConfirmDialog } from '../ConfirmDialog'
import { AttemptDetailsDialog } from './AttemptDetailsDialog'
import { downloadTrainingRecovery } from './downloadTrainingRecovery'
import { TrainingArchiveRows } from './TrainingArchiveRows'
import { TrainingDialog } from './TrainingDialog'
import { AdaptiveSelect } from '../ShadcnSelectAdapter'
import { TrainingReportsDialog } from './TrainingReportsDialog'
import { TrainingSaveRecoveryProvider } from './TrainingSaveRecovery'

export interface TrainingArchiveRequest {
  reviewId?: string
  filters?: TrainingArchiveFilters
  dateRange?: number
}

export default function TrainingArchive({ data, controller, request, error, pendingSave, canDelete, onClose }: {
  data: TrainingData
  controller: TrainingController
  request: TrainingArchiveRequest
  error: string | null
  pendingSave: boolean
  canDelete: boolean
  onClose: () => void
}) {
  const [set, setSet] = useState<TrainingArchiveFilters['set']>(request.filters?.set ?? 'all')
  const [mode, setMode] = useState<TrainingArchiveFilters['mode']>(request.filters?.mode ?? 'all')
  const [days, setDays] = useState(request.dateRange ?? 0)
  const day = useLocalDayRefresh()
  const [limit, setLimit] = useState(20)
  const [review, setReview] = useState(request.reviewId)
  const [deleteTarget, setDeleteTarget] = useState<TrainingVisit | null>(null)
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const attempt = data.attempts.find(item => item.id === attemptId)
  const visits = trainingArchiveVisits(data, { set, mode, since: days ? addLocalDays(day, 1 - days) : undefined })
  const recovery = pendingSave ? { error, retry: controller.retrySave, download: () => downloadTrainingRecovery(controller) } : null
  const closeReview = () => {
    if (request.reviewId) onClose()
    else setReview(undefined)
  }

  return <TrainingSaveRecoveryProvider recovery={recovery}>
    {!request.reviewId ? <TrainingDialog title="Practice history" onClose={onClose}>
      {error && !pendingSave ? <Alert role="alert">{error}</Alert> : null}
      <div className="training-actions">
        <label>Set <AdaptiveSelect
          ariaLabel="Set"
          value={set}
          options={[
            { value: 'all', label: 'All sets' },
            ...TRAINING_SETS.map(id => ({ value: id, label: trainingSetName(id) })),
          ]}
          onChange={(value) => { setSet(value as typeof set); setLimit(20) }}
        /></label>
        <label>Practice type <AdaptiveSelect
          ariaLabel="Practice type"
          value={mode}
          options={[
            { value: 'all', label: 'All types' },
            { value: 'execution', label: 'Execution' },
            { value: 'recognition', label: 'Recognition (BETA)' },
          ]}
          onChange={(value) => { setMode(value as typeof mode); setLimit(20) }}
        /></label>
        <label>Date range <AdaptiveSelect
          ariaLabel="Date range"
          value={String(days)}
          options={[
            { value: '0', label: 'All dates' },
            { value: '30', label: 'Last 30 days' },
            { value: '90', label: 'Last 90 days' },
          ]}
          onChange={(value) => { setDays(Number(value)); setLimit(20) }}
        /></label>
      </div>
      {visits.length ? <TrainingArchiveRows data={data} visits={visits.slice(0, limit)}
        onReview={setReview} onDelete={canDelete && !pendingSave ? setDeleteTarget : undefined} />
        : <p>{trainingArchiveVisits(data).length ? 'No sessions match these filters.' : 'Completed practice sessions appear here.'}</p>}
      {visits.length > limit ? <Button type="button" className="button button-secondary" onClick={() => setLimit(limit + 20)}>Show more</Button> : null}
    </TrainingDialog> : null}
    {review ? <TrainingReportsDialog data={data} controller={controller} reviewId={review}
      onOpenAttempt={setAttemptId} onClose={closeReview} /> : null}
    {attempt ? <AttemptDetailsDialog controller={controller} attempt={attempt}
      locked onDelete={() => false} onClose={() => setAttemptId(null)} /> : null}
    {deleteTarget ? <ConfirmDialog open eyebrow="Practice history" title={`Delete ${deleteTarget.session?.name}?`}
      description={`This permanently deletes the session and its ${deleteTarget.attemptIds.length} saved ${deleteTarget.attemptIds.length === 1 ? 'attempt' : 'attempts'}.`}
      holdToConfirm cancelLabel="Cancel" confirmLabel="Delete session" onCancel={() => setDeleteTarget(null)}
      onConfirm={() => { controller.deleteArchivedSession(deleteTarget.id); setDeleteTarget(null) }} /> : null}
  </TrainingSaveRecoveryProvider>
}
