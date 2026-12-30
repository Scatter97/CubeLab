import { Toggle } from '@/components/ui/controls'
import { Alert, Button, ButtonGroup, Card, Input } from '@/components/ui/elements'
import { useMemo, useState } from 'react'
import { MAX_SESSION_NAME_LENGTH, suggestSessionName } from '../../lib/sessionNames'
import { CUBE_FACES } from '../../lib/cubeNet'
import { canPracticeCase } from '../../lib/training/algorithmSelection'
import { crossCaseId, crossFaces } from '../../lib/training/catalog/crossCases'
import { trainingCase } from '../../lib/training/catalog/trainingCases'
import type { TrainingController } from '../../lib/training/controller'
import { trainingCategoryCaption, trainingCategoryName, trainingSetName } from '../../lib/training/names'
import { trainingTime } from '../../lib/training/format'
import { trainingStatistics } from '../../lib/training/stats'
import { defaultTrainingSetPreferences } from '../../lib/training/setPreferences'
import { hasRecognition, TRAINING_SETS, trainingCategory, type TrainingCaseId, type TrainingData } from '../../lib/training/types'
import { FaceToggles } from '../FaceToggles'
import { TodayCard, type TodayProps } from '../practice/TodayCard'
import { CaseSelectionDialog } from './CaseSelectionDialog'
import { selectedTrainingCasesLabel, trainingModeNote, trainingSelectionMessage } from './trainingSelectionPresentation'
import { TrainingSaveRecovery, TrainingSaveRecoveryProvider } from './TrainingSaveRecovery'
import { RECENT_SESSION_PAGE, RECENT_SESSION_SHORT, recentTrainingSessions } from '../../lib/training/recentSessions'
import { TrainingArchiveRows } from './TrainingArchiveRows'
import { TrainingRecentSessions } from './TrainingRecentSessions'
import { TrainingPracticeActivity } from './TrainingPracticeActivity'
import { downloadTrainingRecovery } from './downloadTrainingRecovery'
import { AppVersion } from '../AppVersion'

export default function TrainingHub({ data, controller, locked, error, onOpenHistory, onOpenAlgorithms, hidden, pendingSave, cstimerLayout = false, phone = false, showFooter = true, today }: {
  data: TrainingData
  controller: TrainingController
  locked: boolean
  error: string | null
  onOpenHistory: (id?: string) => void
  onOpenAlgorithms: () => void
  hidden: boolean
  pendingSave: boolean
  cstimerLayout?: boolean
  phone?: boolean
  showFooter?: boolean
  today?: TodayProps
}) {
  // Desktop fits on one page with only Recent sessions scrolling. The csTimer
  // layout and phones keep their own arrangement.
  const onePage = !cstimerLayout && !phone
  const [name, setName] = useState('')
  const [setId, setSetId] = useState(data.preferences.selectedSetId)
  const [sets, setSets] = useState(data.preferences.sets)
  const [limit, setLimit] = useState(RECENT_SESSION_PAGE)
  const [dialog, setDialog] = useState<'cases' | null>(null)
  const chosen = sets[setId] ?? defaultTrainingSetPreferences(setId)
  // The colors chosen for a cross make one case.
  const faces = setId === 'cross' ? crossFaces(chosen.enabledCaseIds) : []
  const allCrossColors = faces.length === CUBE_FACES.length
  const enabledCaseIds = faces.length ? [crossCaseId(faces)] : chosen.enabledCaseIds
  const includeSetupMoves = chosen.includeSetupMoves && hasRecognition(setId)
  const mode = includeSetupMoves ? 'recognition' : 'execution'
  const categoryId = trainingCategory(setId, includeSetupMoves)
  const categoryName = trainingCategoryName(categoryId)
  const suggestion = useMemo(() => suggestSessionName(
    categoryName, data.visits.flatMap(visit => visit.session ? [visit.session.name] : []),
  ), [categoryName, data.visits])
  const stats = useMemo(() => trainingStatistics(data.attempts, { categoryId }, 0), [categoryId, data.attempts])
  const recent = useMemo(() => recentTrainingSessions(data), [data])
  const shown = useMemo(() => recent.slice(0, onePage ? limit : RECENT_SESSION_SHORT), [limit, onePage, recent])
  const usableCount = useMemo(() => chosen.enabledCaseIds.filter(id => canPracticeCase(data, id)).length,
    [data, chosen.enabledCaseIds])
  const selectionMessage = trainingSelectionMessage(enabledCaseIds.length, usableCount, includeSetupMoves)

  function applyCases(caseIds: readonly TrainingCaseId[], recognition: boolean) {
    setSets(previous => ({ ...previous, [setId]: { ...(previous[setId] ?? defaultTrainingSetPreferences(setId)), enabledCaseIds: caseIds, includeSetupMoves: recognition } }))
    setDialog(null)
  }

  const header = (
    <header className="training-hub-header">
      <h1 id="training-hub-title">Training Hub</h1>
      {cstimerLayout ? <span className="training-hub-mode-tag">{trainingCategoryCaption(categoryId)}</span> : null}
    </header>
  )
  const alert = error && !pendingSave ? <Alert role="alert">{error}</Alert> : null
  const begin = (
    <Button type="button" className="button button-primary" disabled={locked || usableCount < (includeSetupMoves ? 2 : 1)}
      onClick={() => { void controller.beginSession({ name, categoryId, caseIds: enabledCaseIds }) }}>Begin training</Button>
  )
  const onContinue = locked ? undefined : controller.continueSession
  const recentPanel = (
    <Card className="panel training-hub-panel training-hub-recent" aria-labelledby="training-hub-recent-title">
      <div className="training-hub-cases">
        <h2 id="training-hub-recent-title">Recent sessions</h2>
        <Button type="button" className="text-button" aria-label="View all practice history" disabled={pendingSave}
          onClick={() => onOpenHistory()} data-training-focus-fallback>View all</Button>
      </div>
      {!recent.length ? <p className="training-muted">Completed sessions appear here.</p>
        : onePage ? <TrainingRecentSessions data={data} visits={shown} onReview={onOpenHistory} onContinue={onContinue}
          onShowMore={recent.length > limit ? () => setLimit(limit + RECENT_SESSION_PAGE) : undefined} />
          : <TrainingArchiveRows data={data} visits={shown} onReview={onOpenHistory} onContinue={onContinue} />}
    </Card>
  )
  const todayPanel = today ? <Card className="panel training-hub-panel today-panel"><TodayCard today={today} /></Card> : null
  const recovery = pendingSave ? { error, retry: controller.retrySave, download: () => downloadTrainingRecovery(controller) } : null
  return <TrainingSaveRecoveryProvider recovery={recovery}>
    <main className={`training-hub${cstimerLayout ? ' is-cstimer' : ''}${onePage ? ' is-one-page' : ''}`} aria-labelledby="training-hub-title" hidden={hidden}>
      <div className="training-hub-content">
        {onePage ? null : header}
        {!dialog && !hidden ? <TrainingSaveRecovery /> : null}
        {onePage ? null : todayPanel}
        <div className="training-hub-grid">
          <Card className="panel training-hub-panel training-hub-setup" aria-label="Session setup">
            {onePage ? header : <h2>Session setup</h2>}
            <label className="training-hub-field">
              Session name
              <Input className="session-name-input training-select" value={name} placeholder={suggestion}
                maxLength={MAX_SESSION_NAME_LENGTH} onChange={event => {
                  const value = event.target.value
                  setName(value.trim() ? value : '')
                }} />
            </label>
            <div className="training-hub-category">
              <fieldset className="training-hub-switch">
                <legend>Training set</legend>
                <ButtonGroup className="competition-kind-toggle">
                  {TRAINING_SETS.map(option => (
                    <Toggle type="button" key={option} className={`button button-secondary button-small${setId === option ? ' is-active' : ''}`}
                      aria-pressed={setId === option} onClick={() => setSetId(option)}>
                      {trainingSetName(option)}
                    </Toggle>
                  ))}
                </ButtonGroup>
              </fieldset>
              {setId === 'cross' ? <div className="training-hub-switch training-hub-colors">
                <span aria-hidden="true">Cross color</span>
                <div className="training-hub-color-choices">
                  <FaceToggles pressed={faces} onPress={face => {
                    const next = faces.includes(face) ? faces.filter(other => other !== face) : [...faces, face]
                    if (next.length) applyCases([crossCaseId(next)], false)
                  }} />
                  <Toggle type="button" className={`button button-secondary button-small${allCrossColors ? ' is-active' : ''}`}
                    aria-pressed={allCrossColors} onClick={() => applyCases([crossCaseId(CUBE_FACES)], false)}>All</Toggle>
                </div>
              </div> : <fieldset className="training-hub-switch">
                <legend>Practice type</legend>
                <ButtonGroup className="competition-kind-toggle">
                  {(['execution', 'recognition'] as const).map(option => (
                    <Toggle type="button" key={option} className={`button button-secondary button-small${mode === option ? ' is-active' : ''}`}
                      aria-pressed={mode === option} disabled={option === 'recognition' && !hasRecognition(setId)}
                      aria-describedby="training-hub-mode-description"
                      onClick={() => {
                        setSets(previous => ({
                          ...previous, [setId]: { ...(previous[setId] ?? defaultTrainingSetPreferences(setId)), includeSetupMoves: option === 'recognition' },
                        }))
                      }}>
                      {option === 'execution' ? 'Execution' : 'Recognition (BETA)'}
                    </Toggle>
                  ))}
                </ButtonGroup>
              </fieldset>}
            </div>
            <p className={onePage ? 'sr-only' : 'training-muted'} id="training-hub-mode-description">{trainingModeNote(setId)}</p>
            <div className={onePage ? 'training-hub-start' : 'training-hub-cases'}>
              {faces.length ? <span>{trainingCase(enabledCaseIds[0]!)!.name}</span> : <>
                <span>{selectedTrainingCasesLabel(enabledCaseIds.length)}</span>
                <Button type="button" className="button button-secondary" disabled={locked} onClick={() => setDialog('cases')}>Edit cases</Button>
              </>}
              {onePage ? begin : null}
            </div>
            {selectionMessage ? <p className="training-muted" role="status">{selectionMessage}</p> : null}
            {onePage ? alert : <div className="training-hub-workspace">{alert}{begin}</div>}
          </Card>
          <div className="training-hub-rail">
            <Card className="panel training-hub-panel training-hub-stats-panel" aria-labelledby="training-hub-stats-title">
              <div className="training-hub-cases">
                <h2 id="training-hub-stats-title">{categoryName} statistics</h2>
                <Button type="button" className="text-button" onClick={onOpenAlgorithms}>Algorithms</Button>
              </div>
              <dl className="training-hub-stats">
                <div><dt>Attempts</dt><dd>{stats.recordedAttempts}</dd></div>
                <div><dt>Best raw time</dt><dd>{trainingTime(stats.raw.bestMs)}</dd></div>
                <div><dt>Mean raw time</dt><dd>{trainingTime(stats.raw.meanMs)}</dd></div>
                <div><dt>DNF rate</dt><dd>{stats.dnfPercentage === null ? '—' : `${stats.dnfPercentage.toFixed(1)}%`}</dd></div>
              </dl>
            </Card>
            <TrainingPracticeActivity attempts={data.attempts} inlineHeadline={onePage} />
          </div>
          {onePage ? <div className="training-hub-main">{todayPanel}{recentPanel}</div> : null}
        </div>
        {onePage ? null : recentPanel}
        {cstimerLayout && showFooter ? <footer className="training-hub-footer"><AppVersion /></footer> : null}
      </div>
      {dialog === 'cases' ? <CaseSelectionDialog data={data} setId={setId} controller={controller} locked={locked} onClose={() => setDialog(null)}
        draft={{ caseIds: enabledCaseIds, includeSetupMoves, onApply: applyCases }} /> : null}
    </main>
  </TrainingSaveRecoveryProvider>
}
