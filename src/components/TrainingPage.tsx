import { Toggle } from '@/components/ui/controls'
import { Alert, Button, Card } from '@/components/ui/elements'
import { downloadTrainingRecovery } from './training/downloadTrainingRecovery'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ComponentProps, type RefCallback } from 'react'
import type { Penalty, Settings } from '../types'
import { useSolveShortcuts } from '../hooks/useSolveShortcuts'
import type { TimerController } from '../hooks/useTimer'
import type { TimerInput } from '../timer/machine'
import { INSPECTION_PENALTY_LOCKED_REASON } from '../lib/sessions'
import { resultLabel } from '../lib/shortcuts'
import { whenSettled } from '../lib/whenSettled'
import { PRESENTATION_RESTORED_EVENT } from '../lib/presentationBackup'
import type { TrainingController, TrainingControllerState } from '../lib/training/controller'
import { canPracticeCase } from '../lib/training/algorithmSelection'
import { trainingCategoryCaption, trainingSessionDetail } from '../lib/training/names'
import { trainingSetPreferences } from '../lib/training/setPreferences'
import { trainingCategory, trainingSetOf, type TrainingAttempt, type TrainingCategoryId } from '../lib/training/types'
import { trainingCase } from '../lib/training/catalog/trainingCases'
import { getTrainingDomainSettings } from '../lib/training/settings'
import { isTrainingInspectionPenaltyLocked, trainingPenalty } from '../lib/training/results'
import { compareTrainingAttempts, storedTrainingEstimate, type TrainingMetric } from '../lib/training/stats'
import {
  DEFAULT_TRAINING_STATISTICS, parseTrainingStatisticsPreferences, readTrainingPresentation, saveTrainingPresentation,
  readShowUpcomingCase, TRAINING_SPLIT_KEY, TRAINING_STAT_BY_ID, TRAINING_STATISTICS_KEY, type TrainingStatId, type TrainingStatisticsPreferences,
} from '../lib/training/statisticsPreferences'
import { latestCategoryVisit } from '../lib/training/statisticsView'
import { latestTrainingCalibration } from '../lib/training/calibration'
import { activeTrainingSession } from '../lib/training/visits'
import {
  CSTIMER_TRAINING_SCRAMBLE_HEIGHT_STORAGE_KEY,
  TRAINING_SCRAMBLE_HEIGHT_MIN,
} from '../lib/cstimerLayout'
import { usePhoneLayout } from '../hooks/usePhoneLayout'
import { TimerStage } from './TimerStage'
import { TimesWidthHandle } from './TimesWidthHandle'
import { TRAINING_GRID_PANEL_SCOPE, TRAINING_PANEL_SCOPE } from '../lib/panelSizes'
import { ScrambleHeightHandle } from './ScrambleHeightHandle'
import { ToolPanel } from './ToolPanel'
import { AppVersion } from './AppVersion'
import { DEFAULT_STATS_SPLIT, SidebarSplit } from './SidebarSplit'
import { CaseDiagram } from './training/CaseDiagram'
import { CaseSelectionDialog } from './training/CaseSelectionDialog'
import { ShortestCross } from './training/ShortestCross'
import { TrainingStatistics } from './training/TrainingStatistics'
import { TrainingDetailedStatistics } from './training/TrainingDetailedStatistics'
import { TrainingTimingDetails } from './training/TrainingTimingDetails'
import { TrainingStatisticsSettings } from './training/TrainingStatisticsSettings'
import { TrainingAttempts } from './training/TrainingAttempts'
import { TrainingPreparation } from './training/TrainingPreparation'
import { CalibrationReview } from './training/CalibrationReview'
import { TrainingSaveRecovery, TrainingSaveRecoveryProvider } from './training/TrainingSaveRecovery'
import { TrainingSetup } from './training/TrainingSetup'
import { trainingResultLabel, trainingTime } from '../lib/training/format'
import { TrainingReportsDialog } from './training/TrainingReportsDialog'
import { AttemptDetailsDialog } from './training/AttemptDetailsDialog'

const EMPTY_ATTEMPTS: readonly TrainingAttempt[] = []
const ignoreToolSelection = () => {}
const NO_TIME_ENTRY = { current: null }

interface Props {
  controller: TrainingController
  state: TrainingControllerState
  timer: TimerController
  settings: Settings
  onPress: (input: TimerInput) => void
  onCancel: () => void
  onModalChange: (open: boolean) => void
  onNotify: (message: string) => void
  onDeleteAttempt: (id: string) => boolean | Promise<boolean>
  toastHostRef?: RefCallback<HTMLDivElement>
  bluetooth?: ComponentProps<typeof TimerStage>['bluetooth']
  inspectionEnabled?: boolean
  alert?: ComponentProps<typeof TimerStage>['alert']
  initialHistoryOpen?: boolean
  sessionFlow?: boolean
  onCloseHistory?: () => void
  onRequestEnd?: () => void
  lifecycleLocked?: boolean
  showUpcomingCase?: boolean
  cstimerLayout?: boolean
}
export default function TrainingPage({ controller, state, timer, settings, onPress, onCancel, onModalChange, onNotify, onDeleteAttempt, toastHostRef, bluetooth, inspectionEnabled = false, alert, initialHistoryOpen, sessionFlow, onCloseHistory, onRequestEnd, lifecycleLocked, showUpcomingCase: showUpcomingCaseProp, cstimerLayout = false }: Props) {
  const { data, category, setup, calibration, sample } = state
  const { phone } = usePhoneLayout()
  const [dialog, setDialog] = useState<'cases' | 'reports' | 'statistics' | 'customize' | null>(initialHistoryOpen ? 'reports' : null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [timingId, setTimingId] = useState<TrainingStatId | null>(null)
  const [localShowUpcomingCase] = useState(readShowUpcomingCase)
  const showUpcomingCase = showUpcomingCaseProp ?? localShowUpcomingCase
  const [minimizedResultId, setMinimizedResultId] = useState<string | null>(null)
  const [statisticsByCategory, setStatisticsByCategory] = useState(() =>
    parseTrainingStatisticsPreferences(readTrainingPresentation(TRAINING_STATISTICS_KEY)))
  const [split, setSplit] = useState(() => {
    const stored = Number(readTrainingPresentation(TRAINING_SPLIT_KEY))
    return stored >= 5 && stored <= 95 ? stored : DEFAULT_STATS_SPLIT
  })
  useEffect(() => {
    const refresh = () => {
      setStatisticsByCategory(parseTrainingStatisticsPreferences(readTrainingPresentation(TRAINING_STATISTICS_KEY)))
      const stored = Number(readTrainingPresentation(TRAINING_SPLIT_KEY))
      setSplit(stored >= 5 && stored <= 95 ? stored : DEFAULT_STATS_SPLIT)
    }
    window.addEventListener(PRESENTATION_RESTORED_EVENT, refresh)
    return () => window.removeEventListener(PRESENTATION_RESTORED_EVENT, refresh)
  }, [])
  const savedData = state.pendingSave ? controller.getSavedData() : data
  const currentSession = activeTrainingSession(savedData)
  const currentSessionId = currentSession ? String(currentSession.id) : undefined
  const session = currentSession?.session
  const setId = category ? trainingSetOf(category) : data?.preferences.selectedSetId ?? 'oll'
  const prefs = data ? trainingSetPreferences(data.preferences, setId) : undefined
  const selectedCategory = trainingCategory(setId, prefs?.includeSetupMoves ?? false)
  const displayedCategory = category ?? selectedCategory
  const savedMetric = (data?.preferences.categories as Partial<Record<TrainingCategoryId, { recognitionMetric: TrainingMetric }>> | undefined)?.[displayedCategory]?.recognitionMetric ?? 'raw'
  const preferences = useMemo(() => statisticsByCategory[displayedCategory] ?? {
    ...DEFAULT_TRAINING_STATISTICS, metric: savedMetric,
  }, [displayedCategory, savedMetric, statisticsByCategory])
  const active = timer.state.status !== 'idle'
  const running = timer.state.status === 'running'
  const locked = active || state.pendingSave || state.needsContinuity
  const records = savedData?.attempts ?? EMPTY_ATTEMPTS
  const attempts = useMemo(() => records.filter(attempt => attempt.categoryId === displayedCategory &&
    (currentSessionId ? attempt.visitId === currentSessionId : !sessionFlow)).sort(compareTrainingAttempts),
  [displayedCategory, records, currentSessionId, sessionFlow])
  const categoryHistory = useMemo(() => records.filter(attempt => attempt.categoryId === displayedCategory).sort(compareTrainingAttempts),
    [displayedCategory, records])
  const eligible = useMemo(() => data && prefs ? prefs.enabledCaseIds.filter(id => canPracticeCase(data, id)).length : 0,
    [data, prefs])
  const newestFirst = useMemo(() => attempts.toReversed(), [attempts])
  const last = useMemo(() => sessionFlow ? attempts.at(-1) : records.find(attempt => attempt.id === state.lastResultId),
    [sessionFlow, attempts, records, state.lastResultId])
  const detail = useMemo(() => records.find(attempt => attempt.id === detailId), [detailId, records])
  if (detailId && !detail) setDetailId(null)
  const timing = timingId ? TRAINING_STAT_BY_ID.get(timingId) : undefined
  const modalOpen = dialog !== null || detail !== undefined || timing !== undefined
  useLayoutEffect(() => { onModalChange(modalOpen) }, [modalOpen, onModalChange])
  useLayoutEffect(() => () => onModalChange(false), [onModalChange])

  const setPenalty = useCallback((id: string, penalty: Penalty, message?: string) => {
    if (isTrainingInspectionPenaltyLocked(records.find(attempt => attempt.id === id))) return
    whenSettled(controller.correctResult(id, penalty), (saved) => {
      if (controller.getSnapshot().pendingSave) setDetailId(id)
      else if (saved && message) onNotify(message)
    })
  }, [controller, onNotify, records])
  useSolveShortcuts(
    settings.keyboardShortcuts && !locked && !lifecycleLocked && !modalOpen && !calibration,
    NO_TIME_ENTRY,
    (action) => {
      if (action.type !== 'penalty') return
      if (!last) {
        onNotify('No attempts in this session yet')
        return
      }
      if (isTrainingInspectionPenaltyLocked(last)) {
        onNotify(INSPECTION_PENALTY_LOCKED_REASON)
        return
      }
      setPenalty(last.id, action.penalty, `Last attempt: ${resultLabel(action.penalty)}`)
    },
  )
  const deleteAttempt = useCallback((id: string) => {
    const deleted = onDeleteAttempt(id)
    const reveal = (ok: boolean | undefined) => {
      if (!ok && controller.getSnapshot().pendingSave) setDetailId(id)
      return Boolean(ok)
    }
    if (deleted instanceof Promise) {
      void deleted.then((ok) => reveal(ok))
      return false
    }
    return reveal(deleted)
  }, [controller, onDeleteAttempt])

  const customize = useCallback(() => setDialog('customize'), [])
  const showStatistics = useCallback(() => setDialog('statistics'), [])
  const updateStatistics = useCallback((next: TrainingStatisticsPreferences) => {
    const updated = { ...statisticsByCategory, [displayedCategory]: next }
    setStatisticsByCategory(updated)
    saveTrainingPresentation(TRAINING_STATISTICS_KEY, updated)
  }, [displayedCategory, statisticsByCategory])
  const changeMetric = useCallback((metric: TrainingMetric) =>
    updateStatistics({ ...preferences, metric }), [preferences, updateStatistics])
  const resizeSidebar = useCallback((percent: number) => {
    setSplit(percent)
    saveTrainingPresentation(TRAINING_SPLIT_KEY, percent)
  }, [])

  if (!data || !prefs) return (
    <main className="training-unavailable">
      <h1>Training unavailable</h1><Alert role="alert">{state.error}</Alert>
      <p>You can still use Timer.</p>
      <Button type="button" className="button button-secondary" onClick={controller.retrySave}>Retry</Button>
      <Button type="button" className="button button-secondary" onClick={() => downloadTrainingRecovery(controller)}>Download recovery copy</Button>
    </main>
  )
  const lastPenalty = last ? trainingPenalty(last) : null
  const lastPenaltyLocked = isTrainingInspectionPenaltyLocked(last)
  const result = sample !== null ? { rawMs: sample, penalty: 'none' as const }
    : !calibration && last ? { rawMs: last.rawMs, penalty: lastPenalty ?? 'none' } : null
  const ready = !locked && !lifecycleLocked && (calibration ? calibration.status === 'collecting' && sample === null : Boolean(setup && data.activeVisitId))
  const visit = sessionFlow ? currentSession : latestCategoryVisit(savedData?.visits ?? [], displayedCategory)
  const visitCount = visit && visit.id === savedData?.activeVisitId ? visit.attemptIds.length : null
  const retryCategory = last ? trainingCategory(last.setId, false) : null
  const canRetry = last && (session ? session.cases.some(choice => choice.caseId === last.caseId)
    : trainingSetPreferences(data.preferences, last.setId).enabledCaseIds.includes(last.caseId) && canPracticeCase(data, last.caseId))
  const canPrepare = (session?.cases.length ?? eligible) >= (displayedCategory.endsWith(':recognition') ? 2 : 1)
  const trim = getTrainingDomainSettings(data.preferences).trimPercent
  const recovery = state.pendingSave ? {
    error: state.error, retry: controller.retrySave, download: () => downloadTrainingRecovery(controller),
  } : null
  const showTimer = !sessionFlow || Boolean(category && session) || Boolean(calibration)
  const hasSidebar = showTimer && (!sessionFlow || Boolean(session))
  return <TrainingSaveRecoveryProvider recovery={recovery}><main
    className={`workspace training-workspace${cstimerLayout ? ' is-cstimer' : ''}`}
    data-layout={cstimerLayout ? 'cstimer' : undefined}
    data-sidebar={hasSidebar ? 'open' : 'closed'}
  >
    <h1 className="sr-only">CubeLab Training</h1>
    <div className="primary-column">
      {modalOpen ? null : <TrainingSaveRecovery />}
      {showTimer ? <><TrainingPreparation state={state} controller={controller} setId={setId} selectedCategory={displayedCategory}
        locked={locked} eligible={canPrepare} inspectionEnabled={inspectionEnabled} showUpcomingCase={showUpcomingCase}
        resizeHandle={cstimerLayout ? (
          <ScrambleHeightHandle
            locked={locked}
            storageKey={CSTIMER_TRAINING_SCRAMBLE_HEIGHT_STORAGE_KEY}
            minHeight={TRAINING_SCRAMBLE_HEIGHT_MIN}
            label="Resize Setup panel"
          />
        ) : null} />
      <TimerStage
        timerFont={settings.timerFont}
        state={timer.state}
        eventLabel="Training"
        useMilliseconds={settings.useMilliseconds}
        timerInputMode={settings.timerInputMode}
        showHoldProgressBar={settings.showHoldProgressBar}
        showInspectionProgressBar={settings.showInspectionProgressBar}
        timerUpdateMode={settings.timerUpdateMode}
        inspectionElapsedMs={timer.inspectionElapsedMs}
        holdProgress={timer.holdProgress}
        latestResult={result}
        disabled={!ready && !active}
        disabledHint={state.pendingSave ? 'Retry saving Training changes.' : sample !== null ? 'Review the calibration sample.'
          : state.preparing ? 'Preparing setup…' : !canPrepare ? 'Edit cases to continue.'
          : data.activeVisitId ? 'Prepare a setup to continue.' : category ? 'Resume practice.' : 'Begin training.'}
        inspectionEnabled={inspectionEnabled}
        bluetooth={bluetooth}
        inspectionCountDirection={settings.inspectionCountDirection}
        inspectionWarningVisualScope={settings.inspectionWarningVisualScope}
        csTimerInspectionColors={settings.csTimerInspectionColors}
        csTimerInspectionCues={settings.csTimerInspectionCues}
        alert={alert}
        showTimerDecimalSmall={settings.showTimerDecimalSmall}
        onPress={onPress}
        onRelease={timer.release}
        onCancel={onCancel}
        overlay={calibration ? <CalibrationReview state={state} controller={controller} active={active} locked={locked} /> : last ? (
          <ToolPanel
            event="333"
            scramble={null}
            mode="net"
            activeTool="drawScramble"
            onSelectTool={ignoreToolSelection}
            panelId="training-last-result"
            title="Last Result"
            timerActive={running}
            minimized={running || minimizedResultId === last.id}
            onToggleMinimized={() => setMinimizedResultId(id => id === last.id ? null : last.id)}
          >
            <div className="training-last-content" data-timer-space-ignore>
              <CaseDiagram caseId={last.caseId} size={64} decorative />
              <div>
                <strong>{trainingCase(last.caseId)?.name}</strong>
                <p className="training-last-time">{lastPenalty === '+2' || lastPenalty === 'dnf' ? `${trainingResultLabel(last)} · ` : ''}Raw {trainingTime(last.rawMs)}
                  {last.mode === 'recognition' && storedTrainingEstimate(last) !== null ? ` · Est. ${trainingTime(storedTrainingEstimate(last))}` : ''}
                </p>
              </div>
              {last.setId === 'cross' ? <ShortestCross setup={last.setup} disabled={active} /> : null}
              <div className="training-actions">
                {(['+2', 'dnf'] as const).map(penalty => (
                  <Toggle key={penalty} type="button" className="button button-secondary button-small"
                    disabled={locked || lastPenalty === null || lastPenaltyLocked}
                    title={lastPenaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
                    aria-pressed={lastPenalty === penalty} onClick={() => setPenalty(last.id, lastPenalty === penalty ? 'none' : penalty)}>
                    {penalty.toUpperCase()}
                  </Toggle>
                ))}
                {last.setId !== 'cross' && (!sessionFlow || last.mode === 'execution') ? <Button type="button" className="button button-secondary button-small" disabled={locked || !canRetry}
                  title={canRetry ? undefined : 'Enable this case in Edit cases to retry it.'}
                  onClick={() => { setMinimizedResultId(null); void controller.retryCase(last.caseId) }}>
                  {displayedCategory === retryCategory ? 'Retry case' : `Retry in ${last.setId.toUpperCase()} execution`}
                </Button> : null}
                {last.setId !== 'cross' ? <Toggle type="button" className="button button-secondary button-small" disabled={locked}
                  aria-pressed={trainingSetPreferences(data.preferences, last.setId).difficultCaseIds.includes(last.caseId)}
                  onClick={() => controller.toggleDifficult(last.caseId)}>Mark difficult</Toggle> : null}
                <Button type="button" className="button button-secondary button-small" disabled={locked}
                  onClick={() => setDetailId(last.id)}>Attempt details</Button>
              </div>
            </div>
          </ToolPanel>
        ) : null}
      />
      <div className="session-caption">
        <span>{trainingCategoryCaption(displayedCategory)}</span>
        {visitCount !== null ? <span className="session-footer-summary">{visitCount} {visitCount === 1 ? 'attempt' : 'attempts'} this {sessionFlow ? 'session' : 'visit'}</span> : null}
        {settings.showTimerFooter ? <AppVersion /> : null}
      </div></> : null}
    </div>
    {hasSidebar && !phone ? <TimesWidthHandle key={String(cstimerLayout)} locked={locked} grid={!cstimerLayout}
      scope={cstimerLayout ? TRAINING_PANEL_SCOPE : TRAINING_GRID_PANEL_SCOPE} /> : null}
    {hasSidebar ? <aside className="side-column training-sidebar" aria-label="Training controls and insights">
      {session ? <Card className="panel session-panel training-controls" aria-label="Current session">
        <div className="panel-heading"><h2>Current session</h2></div>
        <p><strong>{session.name}</strong></p>
        <p className="training-muted">{trainingSessionDetail(displayedCategory, session)}</p>
        <div className="training-actions">
          {!sessionFlow && category?.endsWith(':recognition') && !calibration && !locked ? (
            <Button type="button" className="text-button" onClick={() => controller.startCalibration()}>
              {latestTrainingCalibration(data, setId) ? 'Recalibrate' : 'Calibrate'} {setId.toUpperCase()}
            </Button>
          ) : null}
          <Button type="button" className="button button-secondary button-small" disabled={locked}
            onClick={onRequestEnd}>End session</Button>
        </div>
      </Card> : <TrainingSetup data={data} state={state} controller={controller} eligible={eligible} locked={locked}
        openCases={() => setDialog('cases')} openReports={() => setDialog('reports')} />}
      <SidebarSplit historyLabel="Attempts" percent={split} onPercentChange={resizeSidebar}
        statistics={layout => (
          <TrainingStatistics attempts={attempts} history={categoryHistory} category={displayedCategory} trim={trim} preferences={preferences}
            difficult={prefs.difficultCaseIds} visit={preferences.visible.includes('improvement') ? visit : undefined} locked={locked}
            onChangeMetric={changeMetric} onConfigure={customize} onDetails={showStatistics} onTimingDetails={setTimingId} {...layout} />
        )}>
        <TrainingAttempts key={displayedCategory} attempts={newestFirst} selectedId={detailId} locked={locked}
          showEstimated={preferences.metric === 'estimated'} onOpen={setDetailId}
          onSetPenalty={setPenalty} onDelete={deleteAttempt} onNotify={onNotify} />
      </SidebarSplit>
    </aside> : null}
    {dialog === 'statistics' ? <TrainingDetailedStatistics data={data} attempts={attempts} history={categoryHistory} category={displayedCategory}
      metric={preferences.metric} visit={visit} onClose={() => setDialog(null)} /> : null}
    {dialog === 'customize' ? <TrainingStatisticsSettings category={displayedCategory} preferences={preferences}
      onChange={updateStatistics} onClose={() => setDialog(null)} /> : null}
    {timing && 'size' in timing ? <TrainingTimingDetails label={timing.label} size={timing.size} trim={timing.size > 3 ? trim : 0}
      metric={preferences.metric} attempts={attempts} onClose={() => setTimingId(null)} /> : null}
    {dialog === 'cases' ? <CaseSelectionDialog data={savedData ?? data} controller={controller} setId={setId} locked={locked} onClose={() => setDialog(null)} /> : null}
    {dialog === 'reports' ? <TrainingReportsDialog data={savedData ?? data} controller={controller} onOpenAttempt={setDetailId} onClose={() => {
      setDialog(null)
      onCloseHistory?.()
    }} toastHostRef={toastHostRef} /> : null}
    {detail ? <AttemptDetailsDialog attempt={detail} controller={controller}
      locked={locked || Boolean(savedData?.visits.some(v => v.id === detail.visitId && v.session && v.endedAt !== null))}
      onDelete={deleteAttempt} onClose={() => setDetailId(null)} /> : null}
  </main></TrainingSaveRecoveryProvider>
}
