import { Checkbox } from '@/components/ui/controls'
import { Button, Card } from '@/components/ui/elements'
import { pendingTrainingReports } from '../../lib/training/visits'
import type { TrainingController, TrainingControllerState } from '../../lib/training/controller'
import type { TrainingData, TrainingSetId } from '../../lib/training/types'
import { TrainingActions } from './TrainingActions'
import { Select } from '../Select'
import { AdaptiveSelect } from '../ShadcnSelectAdapter'
import { selectedTrainingCasesLabel, trainingSelectionMessage } from './trainingSelectionPresentation'

interface Props {
  data: TrainingData
  state: TrainingControllerState
  controller: TrainingController
  eligible: number
  locked: boolean
  openCases: () => void
  openReports: () => void
}

export function TrainingSetSelect({ setId, onChange }: { setId: TrainingSetId; onChange: (setId: TrainingSetId) => void }) {
  return <Select className="compact-select training-select" value={setId} testId="training-set-select"
    ariaLabel="Algorithm set"
    options={[{ value: 'oll', label: 'OLL' }, { value: 'pll', label: 'PLL' }]}
    onChange={value => onChange(value as TrainingSetId)} />
}

export function TrainingSetup({ data, state, controller, eligible, locked, openCases, openReports }: Props) {
  const setId = data.preferences.selectedSetId
  const prefs = data.preferences.sets[setId]
  const count = prefs.enabledCaseIds.length
  const selectedCases = selectedTrainingCasesLabel(count)
  const reports = pendingTrainingReports(data).length
  const presets = data.presets.filter(preset => preset.setId === setId)
  const eligibility = trainingSelectionMessage(count, eligible, prefs.includeSetupMoves)

  return (
    <Card className="panel session-panel training-controls" aria-label="Training Setup">
      <div className="panel-heading">
        <h2>Training Setup</h2>
        <TrainingActions label={reports ? `Training options, ${reports} new reports` : 'Training options'}
          disabled={locked} indicator={reports} focusFallback>{close => <>
          <Button type="button" className="text-button" onClick={() => { close(); openReports() }}>
            Practice history{reports ? ` (${reports} new)` : ''}
          </Button>
          {presets.length ? (
            <label className="training-preset-field">Preset
              <AdaptiveSelect
                className="training-select"
                ariaLabel="Preset"
                value={prefs.selectedPresetId ?? ''}
                options={[
                  { value: '', label: 'Choose preset' },
                  ...presets.map((preset) => ({ value: preset.id, label: preset.name })),
                ]}
                onChange={(id) => {
                  if (id) {
                    close()
                    void controller.applyPreset(id)
                  }
                }}
              />
            </label>
          ) : null}
        </>}</TrainingActions>
      </div>
      <fieldset disabled={locked}>
        <legend className="sr-only">Training mode</legend>
        <div className="training-mode">
          <label>
            <span className="sr-only">Algorithm set</span>
            <TrainingSetSelect setId={setId} onChange={next => {
              void controller.selectCategory(`${next}:${data.preferences.sets[next].includeSetupMoves ? 'recognition' : 'execution'}`)
            }} />
          </label>
          <label className="settings-checkbox">
            <Checkbox checked={prefs.includeSetupMoves} onCheckedChange={next => {
              void controller.selectCategory(`${setId}:${next ? 'recognition' : 'execution'}`)
            }} /> Include setup moves
          </label>
        </div>
        <Button type="button" className="text-button training-selected-cases" aria-label={`${selectedCases}, edit cases`} onClick={openCases}>
          {selectedCases}
        </Button>
      </fieldset>
      {eligibility ? <p className="training-muted" role="status">{eligibility}</p> : null}
      {state.renewalRecommended && !state.calibration ? <p className="training-muted" role="status">Recalibration recommended.</p> : null}
    </Card>
  )
}
