import { Toggle } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import { useState } from 'react'
import type { TrainingAttempt } from '../../lib/training/types'
import type { TrainingController } from '../../lib/training/controller'
import { copyText } from '../../lib/clipboard'
import { dateTimeAttribute } from '../../lib/dates'
import { INSPECTION_PENALTY_LOCKED_REASON } from '../../lib/sessions'
import { isTrainingInspectionPenaltyLocked, trainingPenalty } from '../../lib/training/results'
import { trainingCase } from '../../lib/training/catalog/trainingCases'
import { TrainingDialog } from './TrainingDialog'
import { CaseDiagram } from './CaseDiagram'
import { ScrambleHold } from './ScrambleHold'
import { ShortestCross } from './ShortestCross'
import { storedTrainingEstimate } from '../../lib/training/stats'
import { trainingResultLabel, trainingTime } from '../../lib/training/format'
import { trainingCategoryLabel } from '../../lib/training/names'

interface Props {
  attempt: TrainingAttempt
  controller: TrainingController
  locked: boolean
  onDelete: (id: string) => boolean
  onClose: () => void
}

const attemptDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

export function AttemptDetailsDialog({
  attempt,
  controller,
  locked,
  onDelete,
  onClose,
}: Props) {
  const [copyStatus, setCopyStatus] = useState('')
  const penalty = trainingPenalty(attempt)
  const penaltyLocked = isTrainingInspectionPenaltyLocked(attempt)
  const raw = trainingTime(attempt.rawMs)
  const setup = attempt.setup.generated.scramble

  return (
    <TrainingDialog
      title="Attempt details"
      className="training-attempt-dialog"
      onClose={onClose}
    >
      <div className="training-attempt-summary">
        <CaseDiagram caseId={attempt.caseId} size={64} decorative />
        <div className="training-attempt-case">
          <h3>{trainingCase(attempt.caseId)?.name ?? attempt.caseId}</h3>
          <p>{trainingCategoryLabel(attempt.categoryId)}</p>
          <time dateTime={dateTimeAttribute(attempt.createdAt)}>
            {attemptDate.format(attempt.createdAt)}
          </time>
        </div>
        <div className="training-attempt-result" aria-label="Attempt result">
          <strong className={penalty === 'dnf' ? 'is-dnf' : undefined}>
            {trainingResultLabel(attempt)}
          </strong>
          <p>
            {penalty === null
              ? 'Unsupported legacy result'
              : penalty === 'none'
                ? 'Successful'
                : `Raw ${raw}`}
          </p>
        </div>
      </div>
      {attempt.mode === 'recognition' ? (
        <dl className="training-attempt-measures">
          <div>
            <dt>Estimated recognition + execution</dt>
            <dd>{trainingTime(storedTrainingEstimate(attempt))}</dd>
            {attempt.estimateUnavailableReason ? (
              <dd className="training-attempt-measure-note">
                {attempt.estimateUnavailableReason.replaceAll('-', ' ')}
              </dd>
            ) : null}
          </div>
          <div>
            <dt>Captured calibration median</dt>
            <dd>{trainingTime(attempt.calibration?.medianMs ?? null)}</dd>
          </div>
        </dl>
      ) : null}
      <section className="training-attempt-section">
        <h3>Setup</h3>
        <div className="training-attempt-setup">
          <p className="training-notation">{setup}</p>
          <Button
            type="button"
            className="button button-secondary button-small"
            aria-label="Copy setup"
            onClick={async (event) => {
              const trigger = event.currentTarget
              const copied = await copyText(
                setup,
                trigger.closest('dialog') ?? undefined,
              )
              setCopyStatus(copied ? 'Setup copied' : 'Could not copy setup')
            }}
          >
            Copy
          </Button>
        </div>
        <span
          className={copyStatus ? 'training-attempt-copy-status' : 'sr-only'}
          role="status"
        >
          {copyStatus}
        </span>
        {attempt.setup.generated.precursor ? (
          <p>
            Fixed precursor{' '}
            <span className="training-notation">
              {attempt.setup.generated.precursor}
            </span>
          </p>
        ) : null}
        {attempt.setId === 'cross' ? <>
          <ScrambleHold setup={attempt.setup} />
          <ShortestCross setup={attempt.setup} />
        </> : null}
      </section>
      <footer className="training-attempt-footer">
        <div className="training-actions" role="group" aria-label="Result">
          {(['none', '+2', 'dnf'] as const).map((value) => (
            <Toggle
              key={value}
              type="button"
              className="button button-secondary button-small"
              aria-label={value === 'none' ? 'OK, no penalty' : value.toUpperCase()}
              aria-pressed={penalty === value}
              disabled={
                locked ||
                penalty === null ||
                penaltyLocked ||
                (value === '+2' && attempt.rulesVersion !== 1)
              }
              title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
              onClick={() => controller.correctResult(attempt.id, value)}
            >
              {value === 'none' ? 'OK' : value.toUpperCase()}
            </Toggle>
          ))}
        </div>
        <Button
          type="button"
          className="button button-small training-attempt-delete"
          disabled={locked}
          onClick={() => {
            if (onDelete(attempt.id)) onClose()
          }}
        >
          Delete attempt
        </Button>
      </footer>
    </TrainingDialog>
  )
}
