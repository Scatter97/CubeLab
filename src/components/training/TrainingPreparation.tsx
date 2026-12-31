import { Alert, Button, Card } from '@/components/ui/elements'
import type { ReactNode } from 'react'
import type { TrainingController, TrainingControllerState } from '../../lib/training/controller'
import { CALIBRATION_PROTOCOLS } from '../../lib/training/calibration'
import { trainingCase } from '../../lib/training/catalog/trainingCases'
import { hasInspection, type TrainingCategoryId, type TrainingSetId } from '../../lib/training/types'
import { CaseDiagram } from './CaseDiagram'
import { ScrambleHold } from './ScrambleHold'
import { TrainingActions } from './TrainingActions'

interface Props {
  state: TrainingControllerState
  controller: TrainingController
  selectedCategory: TrainingCategoryId
  setId: TrainingSetId
  locked: boolean
  eligible: boolean
  inspectionEnabled: boolean
  showUpcomingCase: boolean
  resizeHandle?: ReactNode
}

const STOP_WHEN: Readonly<Record<TrainingSetId, string>> = {
  cross: 'Hold the cube as shown to scramble it. When only the bottom color is given, any side can be in front. Stop when the cross is solved.',
  f2l: 'Stop when the front-right pair is in its slot. The last layer can remain unsolved.',
  vls: 'Stop when the last pair is in and the last layer is oriented. PLL can remain unsolved.',
  oll: 'Stop after OLL orientation. PLL can remain unsolved.',
  pll: 'Stop after PLL, including AUF if needed.',
  coll: 'Stop after COLL. A last U turn and the edges can remain unsolved.',
  zbll: 'Stop after ZBLL, including AUF if needed.',
  '1lll': 'Stop after the last layer, including AUF if needed.',
}

export function TrainingPreparation({ state, controller, selectedCategory, setId, locked, eligible, inspectionEnabled, showUpcomingCase, resizeHandle }: Props) {
  const { category, setup, calibration, preparing, pendingSave, error } = state
  const generated = setup?.generated
  const matchesCategory = generated && category === `${generated.setId}:${generated.mode}`
  // The cross color is what to solve, not a case to recognize, so it always shows.
  const target = (showUpcomingCase || generated?.setId === 'cross') && matchesCategory && !preparing && !pendingSave
    && generated.mode === 'execution' && generated.targetHidden === false
    ? trainingCase(generated.caseId) : null
  const protocol = calibration ? CALIBRATION_PROTOCOLS[calibration.setId] : null
  const visitActive = Boolean(state.data?.activeVisitId)
  const activated = Boolean(category && visitActive)
  const action = preparing ? 'Preparing…' : !activated ? (category ? 'Resume practice' : 'Begin training')
    : error ? 'Retry setup' : 'Next setup'
  const setupError = eligible && !pendingSave ? error : null

  return (
    <Card className="panel scramble-panel training-scramble" aria-label={calibration ? 'Calibration setup' : 'Practice setup'}>
      <div className="scramble-header">
        <div className="section-heading">
          <h2>{calibration ? `${calibration.setId.toUpperCase()} calibration` : 'Setup'}</h2>
          {!calibration && matchesCategory && generated.setId === 'cross' ? <ScrambleHold setup={setup} /> : null}
        </div>
        <div className="training-setup-toolbar">
          <TrainingActions label="Practice help" symbol="?">{() => <div className="training-practice-help">
            {calibration ? <p>Repeat from solved each time. Keep seven valid samples.</p> : <>
              <p>{STOP_WHEN[setId]}</p>
              {selectedCategory.endsWith(':recognition') ? <p>Start before doing the fixed precursor. The target is revealed after the attempt.</p> : null}
              <p>{!hasInspection(setId) ? 'This set has no inspection.' : inspectionEnabled
                ? 'Press once to start inspection, then hold and release to start. Over 15 seconds is +2 and over 17 is a DNF. Turn inspection off in Settings to plan for longer.'
                : 'Plan for as long as you like. Turn on inspection in Settings to limit it to 15 seconds.'}</p>
              <p>Add a +2 or DNF in Last Result or Attempts.</p>
            </>}
          </div>}</TrainingActions>
          {!calibration ? (
            <Button type="button" className={`button ${activated && !error ? 'button-secondary' : 'button-primary'} button-small`}
              disabled={locked || !eligible || preparing}
              onClick={() => { void (activated ? controller.prepare() : controller.selectCategory(selectedCategory)) }}>
              {action}
            </Button>
          ) : <span className="training-muted" role="status">{calibration.samplesMs.length} of 7 samples</span>}
        </div>
      </div>
      <div className="scramble-body training-setup-body" role="region" aria-label="Setup moves"
        aria-busy={preparing} tabIndex={protocol || matchesCategory ? 0 : undefined} data-timer-space-ignore>
        {protocol ? (
          <div className="training-calibration">
            <div>
              <p>From solved, apply setup</p>
              <p className="scramble-text" data-testid="training-scramble">{protocol.scramble}</p>
            </div>
            <div>
              <p>Start, perform precursor, stop at solved</p>
              <p className="training-notation">{protocol.precursor}</p>
            </div>
          </div>
        ) : matchesCategory ? (
          <div className={`training-preparation${generated.mode === 'recognition' ? ' is-recognition' : ''}`}>
            <p className="scramble-text" data-testid="training-scramble">{generated.scramble}</p>
            {generated.mode === 'recognition' ? (
              <div className="training-precursor">
                <span>Precursor after start</span>
                <strong className="training-notation">{generated.precursor}</strong>
              </div>
            ) : target ? (
              <div className="training-current-case">
                <CaseDiagram caseId={target.id} size={48} decorative /><strong>{target.name}</strong>
              </div>
            ) : null}
          </div>
        ) : preparing ? <p className="training-muted" role="status">Preparing setup…</p>
          : setupError ? <Alert className="training-muted training-setup-error" role="alert">{setupError}</Alert>
          : pendingSave || state.needsContinuity || !eligible ? <p className="training-muted">{pendingSave ? 'Save Training changes to continue.'
            : state.needsContinuity ? 'Choose whether to continue your previous visit.'
            : 'Edit cases to prepare a setup.'}</p> : null}
      </div>
      {resizeHandle}
    </Card>
  )
}
