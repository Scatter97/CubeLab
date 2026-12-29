import { Button } from '@/components/ui/elements'
import type { TrainingController, TrainingControllerState } from '../../lib/training/controller'
import { activeTrainingSession } from '../../lib/training/visits'
import type { AppView } from '../AppHeader'
import { downloadTrainingRecovery } from './downloadTrainingRecovery'
import { TrainingEndConfirmation } from './TrainingEndConfirmation'

interface TrainingNoticesProps {
  view: AppView
  /** The blindfolded trainer is in place of the Training pages, which show unsaved changes themselves. */
  blindTrainer: boolean
  state: TrainingControllerState
  controller: TrainingController
  savedSession: ReturnType<typeof activeTrainingSession>
  reportRequired: boolean
  timerActive: boolean
  endRequest: { anchor: HTMLButtonElement; destination: AppView } | null
  onCancelEnd: () => void
  onEndSession: (destination: AppView) => void
  onResumed: () => void
}

/** Messages about an unsaved, closed or unfinished Training session. */
export function TrainingNotices({
  view,
  blindTrainer,
  state,
  controller,
  savedSession,
  reportRequired,
  timerActive,
  endRequest,
  onCancelEnd,
  onEndSession,
  onResumed,
}: TrainingNoticesProps) {
  return (
    <>
      {view === 'training' && state.closedSessionName ? <div className="training-notice" role="status">
        <span>{state.closedSessionName} ended when the site closed.</span>
        <Button type="button" onClick={controller.dismissClosureNotice}>Dismiss</Button>
      </div> : null}
      {state.pendingSave && (view !== 'training' || blindTrainer) && !reportRequired ? <div className="training-notice" role="alert" data-timer-space-ignore>
        <span>Training changes weren’t saved. Keep this page open.</span>
        <Button type="button" disabled={timerActive} onClick={controller.retrySave}>Retry save</Button>
        <Button type="button" onClick={() => downloadTrainingRecovery(controller)}>Download recovery copy</Button>
      </div> : null}
      {(state.needsContinuity || (view === 'training' && state.data?.activeVisitId && !activeTrainingSession(state.data))) ? <div className="training-notice" role="status" data-timer-space-ignore>
        <span>{savedSession ? `Unfinished Training session: ${savedSession.session?.name}` : 'Finish your previous Training visit before starting a session.'}</span>
        {savedSession ? <>
          <Button type="button" disabled={timerActive || state.pendingSave} onClick={() => {
            controller.resumeSession(onResumed)
          }}>{view === 'training' ? 'Resume session' : 'Continue session'}</Button>
          <Button type="button" disabled={timerActive || state.pendingSave} onClick={() => onEndSession(view)}>End session</Button>
        </> : <Button type="button" disabled={timerActive || state.pendingSave} onClick={() => {
          if (state.needsContinuity && state.data?.visits.find(v => v.id === state.data?.activeVisitId)?.lifecycle) controller.recover('closed')
          else controller.finishLegacyVisit()
        }}>End visit</Button>}
      </div> : null}
      {endRequest ? <TrainingEndConfirmation key={endRequest.destination}
        anchor={endRequest.anchor}
        onClose={onCancelEnd} onConfirm={() => onEndSession(endRequest.destination)} /> : null}
    </>
  )
}
