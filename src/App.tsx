import { Card } from '@/components/ui/elements'
import { Button } from '@/components/ui/elements'
import { DEFAULT_CUBE_SIZE } from './lib/practiceScramble'
import { getApplicationRepository } from './lib/repository/authority'
import { STORED_DATA_CHANGED, TAB_REFRESH, timingActive } from './lib/repository/tabLocks'
import { isFullBackupBusy } from './lib/fullBackupDrive'
import { createEmptyMatchesData, MATCHES_STORAGE_KEY, parseMatchesData } from './lib/multiplayer/storage'
import type { MatchesData, Seat } from './lib/multiplayer/types'
import { SoloTimerHandoffDialog } from './components/multiplayer/SoloTimerHandoffDialog'
import { useTabUpdates } from './hooks/useTabUpdates'
import type { SessionsSnapshot, SettingsSnapshot } from './lib/storage'
import type { OnboardingBootstrap } from './lib/onboarding'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { DriveSignInNotice } from './components/DriveSignInNotice'
import { AboutDialog } from './components/AboutDialog'
import { backupProgressLabel, transferPercent } from './lib/transferProgress'
import { AppHeader, type AppView } from './components/AppHeader'
import { PhoneNav, type PhoneDestination, type PhonePane } from './components/PhoneNav'
import { PhoneSolveStrip } from './components/PhoneSolveStrip'
import { PhoneLandscapePanel } from './components/PhoneLandscapePanel'
import { TimeTrend } from './components/TimeTrend'
import { usePhoneLayout } from './hooks/usePhoneLayout'
import { TimesWidthHandle } from './components/TimesWidthHandle'
import { ScrambleHeightHandle } from './components/ScrambleHeightHandle'
import { CsTimerDock } from './components/CsTimerDock'
import { ConfirmDialog } from './components/ConfirmDialog'
import {
  confirmClearSessionContent,
  confirmConvertToPracticeContent,
  confirmDeleteAllSessionsContent,
  confirmDeleteSessionContent,
  confirmImportContent,
  confirmResetAllSolvesContent,
  confirmSiteResetContent,
  confirmTagMergeContent,
  type ConfirmContent,
} from './components/confirmContent'
import { ScramblePanel } from './components/ScramblePanel'
import { TimeCuesIndicator } from './components/TimeCuesIndicator'
import { ToolPanel } from './components/ToolPanel'
import { ToolPanels } from './components/ToolPanels'
import { GoalsButton } from './components/practice/GoalsButton'
import type { TodayProps } from './components/practice/TodayCard'
import { AnalyticsView, type AnalyticsMode } from './components/AnalyticsView'
import { TrainingSkeleton } from './components/ContentSkeletons'
import { useDrawScrambleMode } from './hooks/useDrawScrambleMode'
import { useDrawScrambleRotate } from './hooks/useDrawScrambleRotate'
import { SessionPanel } from './components/SessionPanel'
import { AppVersion } from './components/AppVersion'
import { SessionSettingsDialog } from './components/SessionSettingsDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { QuickCommentDialog } from './components/QuickCommentDialog'
import { SolveDetailsDialog } from './components/SolveDetailsDialog'
import { SolveHistory } from './components/SolveHistory'
import { StatsPanel } from './components/StatsPanel'
import { DEFAULT_STATS_SPLIT, SidebarSplit } from './components/SidebarSplit'
import { TimeEntry } from './components/TimeEntry'
import type { TimerBest } from './components/BestLabel'
import { AverageButtons, TimerAverages, type TimerAverage } from './components/TimerAverages'
import { PhaseStrip } from './components/PhaseStrip'
import { TimerStage } from './components/TimerStage'
import { VirtualCube } from './components/VirtualCube'
import { setUiLanguage } from './lib/i18n/runtime'
import { PbCelebration } from './components/PbCelebration'
import { Toast } from './components/Toast'
import { useBackupFiles } from './hooks/useBackupFiles'
import { useOnboardingActions, type OnboardingState } from './hooks/useOnboardingActions'
import { useScramble } from './hooks/useScramble'
import { useScrambleSeed } from './hooks/useScrambleSeed'
import { useSessions } from './hooks/useSessions'
import { useSettings } from './hooks/useSettings'
import { OpenAboutContext } from './hooks/useOpenAbout'
import { SolveTagsContext } from './hooks/useSolveTags'
import { useTagRename } from './hooks/useTagRename'
import { useTheme } from './hooks/useTheme'
import { useToolPanels } from './hooks/useToolPanels'
import { readShowUpcomingCase, saveTrainingPresentation, TRAINING_UPCOMING_CASE_KEY } from './lib/training/statisticsPreferences'
import type { TrainingRenewals } from './lib/training/controller'
import { hasInspection, trainingSetOf, type TrainingDomainSettings, type TrainingReportDestination } from './lib/training/types'
import { trainingSetName } from './lib/training/names'
import { useTraining } from './hooks/useTraining'
import { useLocalDeletions } from './hooks/useLocalDeletions'
import { useFullDriveBackup } from './hooks/useFullDriveBackup'
import { activeTrainingSession } from './lib/training/visits'
import { TrainingNotices } from './components/training/TrainingNotices'
import type { TrainingArchiveRequest } from './components/training/TrainingArchive'
import { useInspectionVoice } from './hooks/useInspectionVoice'
import { useSolveShortcuts } from './hooks/useSolveShortcuts'
import { useSolveUndo } from './hooks/useSolveUndo'
import { useTimer } from './hooks/useTimer'
import type { TimerSwipes } from './hooks/useTimerSwipe'
import { useInspectionWarnings, useTimerAlerts } from './hooks/useTimerAlerts'
import { useTimerKeyboard } from './hooks/useTimerKeyboard'
import { useBluetoothTimer } from './hooks/useBluetoothTimer'
import { BluetoothTimerDialog } from './components/BluetoothTimerDialog'
import { bluetoothSupport } from './lib/bluetooth/support'
import { loadBluetoothInput, saveBluetoothInput } from './lib/bluetooth/inputMode'
import { loadTimerSwipes, saveTimerSwipes } from './lib/timerSwipes'
import { useNewWeeklyRecap } from './hooks/useWeeklyRecap'
import { useWelcomeRoute } from './hooks/useWelcomeRoute'
import { useAfterFirstPaint, usePostPaintValue } from './hooks/usePostPaintValue'
import { useToast } from './hooks/useToast'
import { SCRAMBLE_COPIED } from './lib/clipboard'
import { panelSizeScope } from './lib/panelSizes'
import { INLINE_SCRAMBLE_HEIGHT, loadCsTimerPanels, publishLogoHint, saveCsTimerPanels } from './lib/cstimerLayout'
import { serializeStartupShellHint, writeStartupShellHint } from './lib/startupShell'
import { SessionSetupDialog } from './components/SessionSetupDialog'
import { RoundSummaryDialog } from './components/competition/RoundSummaryDialog'
import { useDurableReplacement } from './hooks/useDurableReplacement'
import { useSessionTransfers } from './hooks/useSessionTransfers'
import { useSessionRemoval } from './hooks/useSessionRemoval'
import { useSiteReset } from './hooks/useSiteReset'
import { SiteResetStatus } from './components/SiteResetStatus'
import { useSolveBeeps } from './hooks/useSolveBeeps'
import { getMetronomePrefs } from './lib/metronome'
import { primeAlertAudio, withoutSound } from './lib/alerts'
import { loadInspectionCalls } from './lib/inspectionVoice'
import { applyOwnCubeColors } from './lib/cubeColors'
import { restoreBackgroundPicture } from './lib/backgroundPicture'
import { sessionCsv, sessionCsvFileName } from './lib/sessionCsv'
import { downloadFile } from './lib/downloadFile'
import type { StatWindow } from './lib/statWindows'
import { stageTrainingSnapshot } from './lib/training/storage'
import { getEventLabel, isBlindfoldedEvent, isUnscrambledEvent } from './lib/events'
import { mixSessionToContinue, sessionForGoal, type MixTrainingBlock } from './lib/dailyMix'
import { canHaveGoal, goalBelongsOn, goalKey, pinGoal, removeGoal, saveGoal, type PracticeGoal } from './lib/practiceGoal'
import { formatSolveCount, formatStatValue, formatTime } from './lib/format'
import {
  countSolves,
  getSessionSummary,
  INSPECTION_PENALTY_LOCKED_REASON,
  isInspectionPenaltyLocked,
} from './lib/sessions'
import { recordMessages } from './lib/recordMessages'
import { bestGains, chosenBests, personalBests, solveWindows, windowLabel, type PersonalBest } from './lib/personalBests'
import type { PbCardRequest } from './components/PbCardDialog'
import { resultLabel, type ShortcutAction } from './lib/shortcuts'
import { calculateAverage, getSessionStats, type StatResult } from './lib/stats'
import {
  getCompetitionRounds,
  isCompetitionSession,
  type CompetitionRound,
} from './lib/competition'
import { defaultPhases, phasesWithoutBluetooth, sessionPhases } from './lib/phases'
import { suggestSessionName } from './lib/sessionNames'
import { createDriveTransport } from './lib/driveTransport'
import { isSiteResetInProgress } from './lib/siteReset'
import { whenSettled } from './lib/whenSettled'
import { requestStoragePersistence } from './lib/storagePersistence'
import { loadLocalDeletionsChecked } from './lib/localDeletions'
import {
  addPendingSolveRestore,
  createPendingSolveRestore,
  removePendingSolveRestore,
} from './lib/solveRecovery'
import type { ExternalTimerEvent } from './timer/external'
import {
  loadReplacementJournal,
  pendingReplacementMessage,
  recoverPendingReplacement,
} from './lib/replacement'
import { BUILT_IN_STAT_DEFINITIONS } from './lib/statDefinitions'
import type {
  BlindSetup,
  CompetitionFormat,
  Penalty,
  PuzzleEvent,
  Session,
  SessionPreferences,
  Solve,
} from './types'
import { activeInspectionStartedAt, type TimerCompletion, type TimerInput } from './timer/machine'
import type { SwipeAction } from './timer/swipe'

const TrainingPage = lazy(() => import('./components/TrainingPage'))
const TrainingHub = lazy(() => import('./components/training/TrainingHub'))
const BlindTrainer = lazy(() => import('./components/blind/BlindTrainer'))
const BlindSetupDialog = lazy(() => import('./components/blind/BlindSetupDialog'))
const LocalMatchPage = lazy(() => import('./components/multiplayer/LocalMatchPage'))
const GoalDialog = lazy(() => import('./components/practice/GoalDialog'))
const GoalsDialog = lazy(() => import('./components/practice/GoalsDialog'))
const TrainingLifecycleDialog = lazy(() => import('./components/training/TrainingLifecycleDialog'))
const TrainingArchive = lazy(() => import('./components/training/TrainingArchive'))
const DataDialog = lazy(() =>
  import('./components/DataDialog').then((module) => ({
    default: module.DataDialog,
  })),
)
const FullDriveBackupDialog = lazy(() =>
  import('./components/FullDriveBackupDialog').then((module) => ({
    default: module.FullDriveBackupDialog,
  })),
)
const MergeSessionsDialog = lazy(() =>
  import('./components/MergeSessionsDialog').then((module) => ({
    default: module.MergeSessionsDialog,
  })),
)
const WeeklyRecapDialog = lazy(() =>
  import('./components/WeeklyRecapDialog').then((module) => ({
    default: module.WeeklyRecapDialog,
  })),
)
const SplitSessionDialog = lazy(() =>
  import('./components/SplitSessionDialog').then((module) => ({
    default: module.SplitSessionDialog,
  })),
)
const PbCardDialog = lazy(() => import('./components/PbCardDialog'))
const newBests = (event: PuzzleEvent, bests: readonly PersonalBest[]) =>
  `New ${getEventLabel(event)} PB: ${bests.map(best => `${formatTime(best.ms)} ${windowLabel(best)}`).join(', ')}`
const Onboarding = lazy(() =>
  import('./components/Onboarding').then((module) => ({
    default: module.Onboarding,
  })),
)

function DialogLoadingFallback() {
  return (
    <div className="dialog-loading-overlay" role="status" aria-live="polite">
      <span>Loading dialog…</span>
    </div>
  )
}

export default function App({ initialSessions, initialSettings, initialOnboarding }: { initialSessions?: SessionsSnapshot; initialSettings?: SettingsSnapshot; initialOnboarding?: OnboardingBootstrap } = {}) {
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(() =>
    initialOnboarding?.show
      ? {
          mode: initialOnboarding.mode,
          ...(initialOnboarding.draft ? { draft: initialOnboarding.draft } : {}),
        }
      : null,
  )
  useWelcomeRoute(onboarding?.mode === 'first-run')
  const onboardingRef = useRef(onboarding)
  useLayoutEffect(() => {
    onboardingRef.current = onboarding
  }, [onboarding])
  const {
    sessions,
    customEvents,
    sessionOrder,
    sessionTransfers,
    activeSession,
    activeSessionId,
    storageOk,
    addSolve,
    setPenalty,
    setComment,
    getTags,
    setTag,
    renameTag,
    undoTagRename,
    setInspection,
    setUnofficial,
    setAlgHelper,
    deleteSolve,
    deleteSolves,
    restoreSolve,
    restoreSolves,
    clearSolves,
    resetAllSolveData,
    createSession,
    convertSessionToPractice,
    renameSession,
    deleteSession,
    selectSession,
    setSessionEvent,
    mergeSessions,
    splitSession,
    moveSessionTo,
    deleteAllSessions,
    replaceSessions,
    stageSessions,
  } = useSessions(initialSessions)
  const solves = activeSession.solves
  const totalSolveCount = useMemo(() => countSolves(sessions), [sessions])
  // Only presentation may lag. Storage, the final readout and sync receive
  // current data; switching sessions must never show another session's solves.
  const deferredSession = usePostPaintValue(activeSession)
  const insightSolves = deferredSession.id === activeSession.id ? deferredSession.solves : solves
  // Insight controls lock only while a solve is missing or extra. An edit in
  // place, such as each comment autosave, must not blink them for a frame.
  const insightsBehind = insightSolves.length !== solves.length || insightSolves[0]?.id !== solves[0]?.id
  const activeEvent = activeSession.event ?? '333'
  // The selector lists every session. A session's event is its own property,
  // not a filter for session visibility.
  const visibleSessions = sessions
  const {
    settings,
    settingsStorageOk,
    updateSettings,
    replaceSettings,
    stageSettings,
    setTimerActive: setSettingsTimerActive,
  } = useSettings(initialSettings)
  const storageHealthy = storageOk && settingsStorageOk
  const resolvedTheme = useTheme(settings.theme, settings.appearance, settings.accentColor)
  useLayoutEffect(() => applyOwnCubeColors(settings.cubeColors), [settings.cubeColors])
  useLayoutEffect(() => { setUiLanguage(settings.uiLanguage) }, [settings.uiLanguage])
  useEffect(() => { void restoreBackgroundPicture() }, [])
  const training = useTraining()
  const [trainingShowUpcomingCase, setTrainingShowUpcomingCase] = useState(() =>
    readShowUpcomingCase(),
  )
  const handleTrainingUpcomingCaseChange = useCallback((value: boolean) => {
    if (!saveTrainingPresentation(TRAINING_UPCOMING_CASE_KEY, value)) return false
    setTrainingShowUpcomingCase(value)
    return true
  }, [])
  const handleUpdateTrainingSettings = useCallback(
    (
      domain: TrainingDomainSettings,
      renewals: TrainingRenewals,
    ) => {
      return training.controller.updateGlobalSettings(domain, renewals)
    },
    [training.controller],
  )
  const [view, setView] = useState<AppView>(() => {
    try {
      const previous = sessionStorage.getItem('cubelab:view:v1')
      if (previous === 'training' || (previous === 'blind' && settings.blindTraining) || (previous === 'analytics' && activeTrainingSession(training.controller.getSavedData()))) return previous
    } catch { /* use the default view */ }
    return 'timer'
  })
  useEffect(() => {
    try {
      if (!isSiteResetInProgress() && view === 'timer' && sessionStorage.getItem('cubelab:view:v1') === 'analytics') {
        sessionStorage.setItem('cubelab:view:v1', 'timer')
      }
    } catch { /* device-local presentation only */ }
  }, [view])
  const { phone, landscape: phoneLandscape } = usePhoneLayout()
  const [phonePane, setPhonePane] = useState<PhonePane>('timer')
  const [swipesOn, setSwipesOn] = useState(loadTimerSwipes)
  const [analyticsMode, setAnalyticsMode] = useState<AnalyticsMode>('solves')
  const [analyticsOpened, setAnalyticsOpened] = useState(() => ({ solves: view === 'analytics', algorithms: false }))
  const showAnalyticsMode = useCallback((mode: AnalyticsMode) => {
    setAnalyticsMode(mode)
    setAnalyticsOpened(previous => previous[mode] ? previous : { ...previous, [mode]: true })
  }, [])
  const [cubeSize, setCubeSize] = useState(DEFAULT_CUBE_SIZE)
  const scrambleSeed = useScrambleSeed()
  const {
    scramble,
    isLoading: scrambleLoading,
    seedNumber,
    error: scrambleError,
    recoveryRequired: scrambleRecoveryRequired,
    hasPrevious,
    previous: previousScramble,
    advance: advanceScramble,
    retry: retryScramble,
    replay: replayScramble,
    list: scrambleList,
    leaveList: leaveScrambleList,
  } = useScramble(activeEvent, view === 'timer', activeEvent === 'cubennn' ? cubeSize : undefined, scrambleSeed.active)
  const { toast, showToast: showToastPopup, dismissToast } = useToast()
  const showToast = useCallback((input: { message: string; actionLabel?: string; onAction?: () => void }) => {
    if (!input.onAction && input.message === SCRAMBLE_COPIED && settings.timerLayout === 'cstimer' && !phone
        && settings.logoScrambleCopied && publishLogoHint('Scramble copied')) return
    showToastPopup(input)
  }, [showToastPopup, settings.logoScrambleCopied, settings.timerLayout, phone])
  useEffect(() => {
    const refused = () => showToast({
      message: 'Saved data changed outside this tab, so it was not overwritten. New solves are kept. Reload CubeLab to continue.',
    })
    window.addEventListener(STORED_DATA_CHANGED, refused)
    return () => window.removeEventListener(STORED_DATA_CHANGED, refused)
  }, [showToast])
  const [cstimerPanels, setCsTimerPanels] = useState(loadCsTimerPanels)
  const togglePane = (key: 'scramble' | 'times') => {
    const next = { ...cstimerPanels, [key]: !cstimerPanels[key] }
    setCsTimerPanels(next)
    saveCsTimerPanels(next)
    requestAnimationFrame(() => document.getElementById('toggle-' + key)?.focus({ preventScroll: true }))
  }
  const panelButton = (key: 'scramble' | 'times') => {
    const open = cstimerPanels[key]
    const title = key === 'scramble' ? 'Scramble' : 'Times'
    const label = (open ? 'Close ' : 'Show ') + title
    return (
      <Button type="button" id={'toggle-' + key} aria-label={label} title={label}
        className={open ? 'icon-button cl-close' : 'cl-restore restore-' + key}
        onClick={() => togglePane(key)}>
        {open ? '×' : key === 'times' ? '› Times' : '⌄ Scramble'}
      </Button>
    )
  }

  const [trainingToastHost, setTrainingToastHost] = useState<HTMLDivElement | null>(null)
  const driveTransport = useMemo(() => createDriveTransport(), [])

  const [driveOpen, setDriveOpen] = useState(false)
  const [localBackupBusy, setLocalBackupBusy] = useState(false)
  const backupFromHomeRef = useRef(false)
  const [roundSummary, setRoundSummary] = useState<CompetitionRound | null>(null)
  const seenRoundCompletionRef = useRef(
    new Map<string, { id: string; complete: boolean }>(),
  )
  const [solvesConfirming, setSolvesConfirming] = useState(false)
  const [solveDetails, setSolveDetails] = useState<{
    sessionId: string
    id: string
    size: number
    mean?: boolean
    report?: boolean
  } | null>(null)
  const [quickComment, setQuickComment] = useState<{
    sessionId: string
    id: string
  } | null>(null)
  const [pbCard, setPbCard] = useState<PbCardRequest | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [focusMultiplayerKey, setFocusMultiplayerKey] = useState(0)
  const [localMatchOpen, setLocalMatchOpen] = useState(false)
  const [localMatchLocked, setLocalMatchLocked] = useState(false)
  const [soloHandoffOpen, setSoloHandoffOpen] = useState(false)
  const [handoffDevice, setHandoffDevice] = useState<{ seat: Seat; device: BluetoothDevice } | null>(null)
  const localMatchAnchorRef = useRef<HTMLElement | null>(null)
  const [matchesData, setMatchesData] = useState<MatchesData>(() => {
    const repo = getApplicationRepository()
    if (repo) return repo.getMatchesData()
    try {
      const raw = localStorage.getItem(MATCHES_STORAGE_KEY)
      if (!raw) return createEmptyMatchesData()
      const parsed = parseMatchesData(JSON.parse(raw))
      return parsed.ok ? parsed.data : createEmptyMatchesData()
    } catch {
      return createEmptyMatchesData()
    }
  })
  useEffect(() => {
    const syncMatches = () => {
      const repo = getApplicationRepository()
      if (repo) setMatchesData(repo.getMatchesData())
    }
    window.addEventListener(TAB_REFRESH, syncMatches)
    return () => window.removeEventListener(TAB_REFRESH, syncMatches)
  }, [])
  const [aboutOpen, setAboutOpen] = useState(false)
  const [recapOpen, setRecapOpen] = useState(false)
  const [reorderingColumns, setReorderingColumns] = useState(false)
  const savedTrainingData = training.controller.getSavedData()
  const trainingBackupSnapshot = training.controller.getBackupSnapshot()
  const savedTrainingSession = activeTrainingSession(savedTrainingData)
  const trainingWorkspace = Boolean(training.state.category)
  const requiredReport = !savedTrainingData?.activeVisitId ? savedTrainingData?.visits.findLast(visit => visit.session && visit.lifecycle?.reportPending) : undefined
  const [trainingEndRequest, setTrainingEndRequest] = useState<{ anchor: HTMLButtonElement; destination: Exclude<AppView, 'training'> } | null>(null)
  const trainingIdle = training.state.idlePrompt !== null
  const trainingLifecycleLocked = Boolean(requiredReport || trainingIdle || trainingEndRequest)
  const [trainingArchive, setTrainingArchive] = useState<TrainingArchiveRequest | null>(null)
  const [trainingModalOpen, setTrainingModalOpen] = useState(false)
  const tools = useToolPanels(
    isBlindfoldedEvent(activeEvent), message => showToast({ message }), settings.toolPanelOverlap,
  )
  const [blindSetupOpen, setBlindSetupOpen] = useState(false)
  const setBlindSetup = useCallback((blind: BlindSetup) => updateSettings({ blind }), [updateSettings])
  const addToolRef = useRef<HTMLButtonElement>(null)
  const [drawScrambleMode, setDrawScrambleMode] = useDrawScrambleMode()
  const [drawScrambleRotate, setDrawScrambleRotate] = useDrawScrambleRotate()
  const [sessionSettingsOpen, setSessionSettingsOpen] = useState(false)

  const [createSessionOpen, setCreateSessionOpen] = useState(false)
  const [createSessionEvent, setCreateSessionEvent] = useState<PuzzleEvent | null>(null)
  /** The goal in the goal window. Null adds one. */
  const [editedGoal, setEditedGoal] = useState<PracticeGoal | null | undefined>(undefined)
  const [shownGoal, setShownGoal] = useState<string | null>(null)
  const [goalsOpen, setGoalsOpen] = useState(false)
  const createSessionOpenPrev = useRef(false)

  const [announcement, setAnnouncement] = useState('')
  const { timerAlert, triggerAlert } = useTimerAlerts()
  const scrambleRef = useRef(scramble)
  useEffect(() => {
    scrambleRef.current = scramble
  }, [scramble])

  // Only newly timed solves can trigger a logo record. Imports, edits and
  // session changes also refresh the statistics but never set this marker.
  const pendingRecord = useRef<string | null>(null)
  const pendingBest = useRef<string | null>(null)
  // The label stays above the time until the next solve. The stickers end on their own.
  const [celebration, setCelebration] = useState<{ solve: Solve; bests: PersonalBest[]; over: boolean } | null>(null)
  const handleSolve = useCallback(
    (completion: TimerCompletion, typedScramble?: string) => {
      // A typed entry passes the scramble of the render it was confirmed in.
      // It can be recorded from a child effect, before the ref is refreshed.
      const activeScramble = typedScramble ?? scrambleRef.current
      if (!activeScramble) return

      const recorded = addSolve(
        {
          rawMs: completion.rawMs,
          penalty: completion.penalty,
          ...(completion.inspectionPenalty
            ? { inspectionPenalty: completion.inspectionPenalty }
            : {}),
          scramble: activeScramble,
          phaseSplitsMs: completion.phaseSplitsMs,
        },
        activeEvent,
      )

      pendingRecord.current = settings.timerLayout === 'cstimer' && !phone ? recorded.id : null
      pendingBest.current = recorded.id
      if (completion.penalty === 'dnf') {
        setAnnouncement('Solve recorded. DNF.')
      } else if (completion.penalty === '+2') {
        setAnnouncement(
          `Solve recorded. ${formatTime(completion.rawMs + 2_000, settings.useMilliseconds)}, plus two.`,
        )
      } else {
        setAnnouncement(`Solve recorded. ${formatTime(completion.rawMs, settings.useMilliseconds)}.`)
      }

      triggerAlert(
        completion.penalty === 'dnf' ? 'danger' : 'success',
        settings.alertChannel,
        settings.alertVolume,
      )
      advanceScramble()
      // Ask after the accepted solve has been scheduled and never block the
      // timing path on a browser permission API.
      void requestStoragePersistence().catch(() => undefined)
    },
    [
      addSolve,
      advanceScramble,
      activeEvent,
      settings.useMilliseconds,
      settings.timerLayout,
      phone,
      settings.alertChannel,
      settings.alertVolume,
      triggerAlert,
    ],
  )

  const sessionInspectionEnabled =
    activeSession.inspectionEnabled ??
    activeSession.preferences?.inspectionEnabled ??
    settings.inspectionEnabled
  const blindInspectionSkipped = settings.skipBlindInspection && isBlindfoldedEvent(activeEvent)
  const activeInspectionEnabled = sessionInspectionEnabled && !blindInspectionSkipped
  const effectiveSettings = {
    ...settings,
    inspectionEnabled: activeInspectionEnabled,
    inspectionCountDirection:
      activeSession.preferences?.inspectionCountDirection ??
      settings.inspectionCountDirection,
    inspectionWarning8s:
      activeSession.preferences?.inspectionWarning8s ?? settings.inspectionWarning8s,
    inspectionWarning12s:
      activeSession.preferences?.inspectionWarning12s ?? settings.inspectionWarning12s,
    inspectionWarningVisualScope:
      activeSession.preferences?.inspectionWarningVisualScope ??
      settings.inspectionWarningVisualScope,
    timerUpdateMode:
      activeSession.preferences?.timerUpdateMode ?? settings.timerUpdateMode,
    holdDurationMs:
      activeSession.preferences?.holdDurationMs ?? settings.holdDurationMs,
    stopWithAnyKey:
      activeSession.preferences?.stopWithAnyKey ?? settings.stopWithAnyKey,
    showTimerDecimalSmall:
      activeSession.preferences?.showTimerDecimalSmall ??
      settings.showTimerDecimalSmall,
    scrambleAlignment:
      activeSession.preferences?.scrambleAlignment ?? settings.scrambleAlignment,
  }
  const phases = sessionPhases(activeSession)
  // Presentation copy for the next reload's locked Timer shell. Onboarding
  // removes it so a reload there keeps the plain startup card.
  const shellDecimalSmall = effectiveSettings.showTimerDecimalSmall
  const shellAlignment = effectiveSettings.scrambleAlignment
  const startupShellHint = useMemo(() => onboarding ? null : serializeStartupShellHint({
    settings,
    sessionId: activeSession.id,
    sessionName: activeSession.name,
    event: activeEvent,
    inspectionEnabled: activeInspectionEnabled,
    showTimerDecimalSmall: shellDecimalSmall,
    scrambleAlignment: shellAlignment,
    phases: phases ?? undefined,
  }), [activeEvent, activeInspectionEnabled, activeSession.id, activeSession.name, onboarding, phases, settings, shellAlignment, shellDecimalSmall])
  useEffect(() => writeStartupShellHint(startupShellHint), [startupShellHint])

  // Add solves by → Bluetooth timer. Browsers forget the timer on each load and
  // only show their list after a click or key press, so a window asks for one.
  const [bluetoothInput, setBluetoothInput] = useState(loadBluetoothInput)
  // It only sends a start and a stop, so a phased session keeps CubeLab's timer.
  const bluetoothTiming = bluetoothInput && !(view === 'timer' && phases)
  const [bluetoothPrompt, setBluetoothPrompt] = useState(() => bluetoothInput && onboarding === null && !phases)
  const [bluetoothPanelOpen, setBluetoothPanelOpen] = useState(false)

  // Training has no session overrides, so it follows the global settings.
  const trainingInspection = settings.inspectionEnabled && training.state.category !== null &&
    hasInspection(trainingSetOf(training.state.category))
  const timer = useTimer({
    inspectionEnabled: view === 'training' ? trainingInspection : activeInspectionEnabled,
    holdDurationMs: view === 'training' ? settings.holdDurationMs : effectiveSettings.holdDurationMs,
    phaseCount: view === 'training' ? undefined : phases?.length,
    onStart: view === 'training' ? training.controller.beginAttempt : undefined,
    onExternalRefused: () => bluetoothTimer.refused(),
    onSolve: (completion) => {
      if (view === 'training') {
        const outcome = training.controller.completeAttempt(
          completion.rawMs,
          completion.penalty,
          completion.inspectionPenalty,
        )
        const announce = (value: typeof outcome extends Promise<infer R> ? R : typeof outcome) => {
          setAnnouncement(value === 'sample' ? `Sample ${formatTime(completion.rawMs, settings.useMilliseconds)}. Review to keep or retry.`
            : value !== 'saved' ? '' : completion.penalty === 'dnf' ? 'Attempt recorded. DNF.'
            : completion.penalty === '+2' ? `Attempt recorded. ${formatTime(completion.rawMs + 2_000, settings.useMilliseconds)}, plus two.`
            : `Attempt recorded. ${formatTime(completion.rawMs, settings.useMilliseconds)}.`)
        }
        whenSettled(outcome, announce)
      } else handleSolve(completion)
    },
  })
  const runningPhase = timer.state.status === 'running' && timer.state.phases
    ? phases?.[timer.state.phases.splitsMs.length]
    : undefined
  useTabUpdates(timer.state.status === 'idle')
  useSolveBeeps(
    view !== 'training' && timer.state.status === 'running'
      ? timer.state.startedAt
      : null,
  )
  const timerStatusRef = useRef(timer.state.status)
  useLayoutEffect(() => {
    timerStatusRef.current = timer.state.status
    training.controller.setTimerActive(timer.state.status !== 'idle')
    setSettingsTimerActive(timer.state.status !== 'idle')
  }, [timer.state.status, setSettingsTimerActive, training.controller])

  const handleDeleteTrainingAttempt = useCallback((id: string) => {
    if (timerStatusRef.current !== 'idle') return false
    const controller = training.controller
    const saved = controller.deleteAttempt(id, deleted => {
      const undo = () => {
        const { pendingSave, needsContinuity } = controller.getSnapshot()
        const blocked = timerStatusRef.current !== 'idle' ? 'Finish timing to undo'
          : pendingSave ? 'Retry the pending Training save before undoing'
            : needsContinuity ? 'Resolve the Training visit before undoing' : null
        if (blocked) {
          showToast({ message: blocked, actionLabel: 'Undo', onAction: undo })
          return
        }
        const restored = controller.undoDeleteAttempt(deleted, () => showToast({ message: 'Attempt restored' }))
        whenSettled(restored, (ok) => {
          if (!ok && !controller.getSnapshot().pendingSave) showToast({ message: 'Could not restore attempt' })
        })
      }
      showToast({ message: 'Attempt deleted', actionLabel: 'Undo', onAction: undo })
    })
    whenSettled(saved, (ok) => {
      if (!ok && !controller.getSnapshot().pendingSave) showToast({ message: 'Could not delete attempt' })
    })
    if (saved instanceof Promise) return saved
    return saved !== false && saved !== undefined
  }, [showToast, training.controller])

  const syncSessionsData = useMemo(
    () => ({
      activeSessionId,
      sessions,
      ...(customEvents.length > 0 ? { customEvents } : {}),
      ...(sessionOrder ? { sessionOrder } : {}),
      ...(sessionTransfers ? { sessionTransfers } : {}),
    }),
    [activeSessionId, sessions, customEvents, sessionOrder, sessionTransfers],
  )

  const handleNotify = useCallback(
    (message: string, undo?: () => void) => {
      if (onboardingRef.current) return
      showToast(undo ? { message, actionLabel: 'Undo', onAction: undo } : { message })
    },
    [showToast],
  )

  const trainingImportBlockedReason = useCallback((): string | null => {
    if (training.state.pendingSave) {
      return 'A Training save is pending. Retry the save or download a recovery copy first.'
    }
    if (training.state.needsContinuity) {
      return 'Training is waiting for a resume or end decision. Open Training and choose Resume session or End session first.'
    }
    if (training.state.data?.activeVisitId) {
      return 'An active Training session is open. Finish or end it before importing Training history.'
    }
    return null
  }, [
    training.state.data?.activeVisitId,
    training.state.needsContinuity,
    training.state.pendingSave,
  ])

  const deletions = useLocalDeletions(syncSessionsData, storageOk && settingsStorageOk)
  const { recordDeletion, restoreDeletion } = deletions

  const siteReset = useSiteReset(driveTransport, showToast)
  const setSiteResetOpen = siteReset.setOpen
  const transfers = useSessionTransfers({
    activeSession,
    mergeSessions,
    splitSession,
    sessionsData: syncSessionsData,
    storageHealthy,
    timerStatus: timer.state.status,
    setSessionSettingsOpen,
    showToast,
  })
  const removal = useSessionRemoval({
    activeSession,
    sessions,
    clearSolves,
    resetAllSolveData,
    deleteSession,
    deleteAllSessions,
    convertSessionToPractice,
    deletions,
    storageHealthy,
    timerStatus: timer.state.status,
    setSettingsOpen,
    setSessionSettingsOpen,
    showToast,
  })
  const {
    clearOpen,
    confirmClear,
    resetAllOpen,
    confirmResetAll,
    deleteAllOpen,
    confirmDeleteAllSessions,
    sessionToDelete,
    confirmDeleteSession,
    convertToPracticeOpen,
    confirmConvertToPractice,
    cancel: cancelRemoval,
  } = removal

  const commitDurableReplacement = useDurableReplacement({
    timerStatusRef,
    stageSessions,
    stageSettings,
    replaceSessions,
    replaceSettings,
    stageTraining: stageTrainingSnapshot,
    replaceTraining: (data, raw) => {
      training.controller.adoptSavedTraining(data, raw)
    },
    replaceMatches: (data) => {
      setMatchesData(data)
    },
    onCollectionReplaced: deletions.noteReplacedCollection,
    trainingBlockedReason: trainingImportBlockedReason,
    onNotify: handleNotify,
  })

  const restoreHeaderSettingsFocus = useCallback(() => {
    // Wait for the dialog to unmount and close before moving focus back to the
    // visible header control; an open modal would otherwise keep focus inside
    // or restore it to a removed element.
    const selector = backupFromHomeRef.current ? '[data-testid="home-backups-button"]' : '[data-testid="settings-button"]'
    backupFromHomeRef.current = false
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        document
          .querySelector<HTMLElement>(selector)
          ?.focus()
      }, 0)
    })
  }, [])

  const {
    pendingImport,
    importMode,
    setImportMode,
    includeDeleted,
    setIncludeDeleted,
    mergeReport,
    mergeError,
    importProgress,
    importChanged,
    exportBackup,
    requestImport,
    confirmImport,
    cancelImport,
  } = useBackupFiles({
    sessionsData: syncSessionsData,
    settings,
    trainingController: training.controller,
    matchesData,
    mergeEnabled: settings.experimentalBackupMerge,
    timerStatus: timer.state.status,
    commitDurableReplacement,
    restoreHeaderSettingsFocus,
    setSettingsOpen,
    setDriveOpen,
    showToast,
  })

  const onboardingActions = useOnboardingActions({
    onboardingRef,
    setOnboarding,
    commitDurableReplacement,
    sessionsData: syncSessionsData,
    timerStatusRef,
    setSettingsOpen,
  })

  useEffect(() => {
    const journal = loadReplacementJournal()
    if (journal.status === 'invalid') {
      showToast({ message: journal.message })
      return
    }
    if (journal.status === 'none') return
    if (journal.journal.phase === 'prepared') {
      // Another tab may still be writing its recovery record. Do not roll it
      // back from this tab; startup/main recovery handles abandoned records.
      showToast({
        message:
          'A backup replacement is in progress in another tab. Synchronization and new imports stay paused until it finishes.',
      })
      return
    }
    const recovery = recoverPendingReplacement()
    const message = pendingReplacementMessage(recovery)
    if (message) showToast({ message })
  }, [showToast])

  const inspectionSettings = view === 'training' ? settings : effectiveSettings
  useInspectionWarnings({
    state: timer.state,
    inspectionElapsedMs: timer.inspectionElapsedMs,
    direction: inspectionSettings.inspectionCountDirection,
    warnAt8s: inspectionSettings.inspectionWarning8s,
    warnAt12s: inspectionSettings.inspectionWarning12s,
    channel: settings.inspectionVoice ? withoutSound(settings.alertChannel) : settings.alertChannel,
    volume: settings.alertVolume,
    announce: setAnnouncement,
    triggerAlert,
  })
  useInspectionVoice(
    settings.inspectionVoice,
    activeInspectionStartedAt(timer.state),
    timer.inspectionElapsedMs,
    settings.alertVolume,
  )

  const timerActive = timer.state.status !== 'idle'
  // A press waits a moment for the tab lock before the timer's state changes.
  // A window opened in that moment would sit over the running solve.
  const solveStarted = useCallback(() => timingActive() || timerStatusRef.current !== 'idle', [])
  const settingsLocked = timerActive || Boolean(requiredReport) || trainingIdle || localMatchLocked
  // Typed entry replaces the Timer view's timer. Training always uses the
  // timer, and a solve that is somehow in flight keeps its timer to the end.
  // Phase times come only from the timer, so a phased session always uses it.
  const typedEntry = view === 'timer' && settings.solveEntryMode === 'typing' && !timerActive && !phases
  const virtualCube = view === 'timer' && activeEvent === 'virtual' && !phases
  const timeEntryRef = useRef<HTMLInputElement | null>(null)
  const commentToolRef = useRef<HTMLTextAreaElement | null>(null)
  const detailIndex = solveDetails && solveDetails.sessionId === activeSession.id && view === 'timer'
    ? solves.findIndex(solve => solve.id === solveDetails.id) : -1
  // A replacement, deletion or session switch must never retarget an open editor.
  if (solveDetails && (detailIndex < 0 || detailIndex + solveDetails.size > solves.length)) {
    setSolveDetails(null)
  }
  const quickCommentIndex =
    quickComment && quickComment.sessionId === activeSession.id && view === 'timer'
      ? solves.findIndex(solve => solve.id === quickComment.id)
      : -1
  const quickCommentSolve = quickCommentIndex >= 0 ? solves[quickCommentIndex] ?? null : null
  if (quickComment && !quickCommentSolve) {
    setQuickComment(null)
  }
  const latestSolveId = solves[0]?.id ?? null
  const openSolveDetails = useCallback((id: string, size: 1 | 5 | 12) => {
    if (!solveStarted()) setSolveDetails({ sessionId: activeSession.id, id, size })
  }, [activeSession.id, solveStarted])
  const openStatResult = useCallback((result: StatWindow) => {
    if (!solveStarted()) setSolveDetails({ sessionId: activeSession.id, ...result, report: true })
  }, [activeSession.id, solveStarted])
  // A window here would stop the keys from ending a phased solve.
  const bluetoothAsks = bluetoothPrompt && (bluetoothTiming || !timerActive)
  const modalOpen =
    bluetoothAsks ||
    bluetoothPanelOpen ||
    solveDetails !== null ||
    pbCard !== null ||
    quickComment !== null ||
    trainingArchive !== null ||
    trainingLifecycleLocked ||
    trainingModalOpen ||
    onboarding !== null ||
    settingsOpen ||
    localMatchOpen ||
    soloHandoffOpen ||
    aboutOpen ||
    recapOpen ||
    reorderingColumns ||
    sessionSettingsOpen ||
    removal.confirming ||
    roundSummary !== null ||
    pendingImport !== null ||
    driveOpen ||
    transfers.mergeOpen ||
    transfers.splitSource !== null ||
    createSessionOpen ||
    blindSetupOpen ||
    editedGoal !== undefined ||
    goalsOpen ||
    siteReset.blocking ||
    solvesConfirming
  if (celebration) {
    const solve = solves[0]
    if (timerActive || solve?.id !== celebration.solve.id || solve.penalty !== celebration.solve.penalty) setCelebration(null)
    else if (!celebration.over && (modalOpen || view !== 'timer' || (phone && phonePane !== 'timer'))) setCelebration({ ...celebration, over: true })
  }
  // Switching it off, or one kind of it, takes that off the label at once.
  const celebrated = celebration ? chosenBests(celebration.bests, settings.pbCelebration) : []
  const cancelTimerBase = timer.cancel
  const timerCancel = useCallback(() => {
    // Escape cancels a hold/inspection, never a running solve. The machine
    // ignores cancel while running, so clear only the Training attempt context
    // when the timer is not running; otherwise the stop would lose its attempt.
    const running = timerStatusRef.current === 'running'
    const inspected = cancelTimerBase()
    if (inspected && view === 'training') training.controller.cancelInspection()
    else {
      if (inspected) advanceScramble()
      if (!running) training.controller.cancelAttempt()
    }
  }, [advanceScramble, cancelTimerBase, training.controller, view])
  const timerPressBase = timer.press
  const bluetoothConnected = useRef(false)
  const askForBluetooth = useRef(() => {})
  const bluetoothTap = useRef(false)
  const timerPress = useCallback(
    (input: TimerInput, at = performance.now()) => {
      if (bluetoothTiming && view === 'timer') {
        // The Bluetooth timer starts and stops. A press here only asks for it
        // to be connected, or starts inspection.
        if (!bluetoothConnected.current) {
          // A touch only counts as a click for the browser once it ends.
          if (input === 'pointer') bluetoothTap.current = true
          else askForBluetooth.current()
          return
        }
        if (timerStatusRef.current !== 'idle' || !activeInspectionEnabled) return
      }
      if (
        settings.alertChannel.includes('sound') ||
        settings.inspectionVoice ||
        getMetronomePrefs().beepEnabled
      ) {
        primeAlertAudio()
      }
      timerPressBase(input, at)
      // Only the press that begins inspection needs it, and never before timing.
      if (settings.inspectionVoice && timerStatusRef.current === 'idle') void loadInspectionCalls()
    },
    [activeInspectionEnabled, bluetoothTiming, settings.alertChannel, settings.inspectionVoice, timerPressBase, view],
  )
  const timerReleaseBase = timer.release
  const timerRelease = useCallback((input: TimerInput) => {
    if (input === 'pointer' && bluetoothTap.current) {
      bluetoothTap.current = false
      askForBluetooth.current()
      return
    }
    timerReleaseBase(input)
  }, [timerReleaseBase])
  const canStart = view === 'training'
    ? trainingWorkspace && !!training.state.data && !training.state.pendingSave && !training.state.needsContinuity && !modalOpen &&
      (training.state.calibration ? training.state.calibration.status === 'collecting' && training.state.sample === null : Boolean(training.state.setup && training.state.data.activeVisitId))
    : !trainingLifecycleLocked && scramble !== null
  const externalBase = timer.external
  const bluetoothTimer = useBluetoothTimer({
    external: useCallback((event: ExternalTimerEvent) => {
      externalBase(event)
      // A solve that ends without a time also ends its Training attempt.
      if (event.type === 'reset') training.controller.cancelAttempt()
    }, [externalBase, training.controller]),
    blocked: () => {
      if (timerStatusRef.current === 'running') return 'CubeLab is already timing a solve.'
      if (view !== 'timer' && !(view === 'training' && trainingWorkspace)) return 'The Timer page is not open.'
      if (modalOpen) return 'A window is open in CubeLab.'
      if (!bluetoothTiming) return 'Phased sessions use the keyboard or touch.'
      return canStart ? null : view === 'training' ? 'Training is not ready.' : 'The scramble is not ready.'
    },
    notify: message => {
      setAnnouncement(message)
      showToast({ message })
    },
    onConnected: () => setBluetoothPrompt(false),
    onProblem: () => setBluetoothPrompt(true),
    onStranded: () => setBluetoothPrompt(true),
  })
  useLayoutEffect(() => {
    const { status, solving } = bluetoothTimer
    bluetoothConnected.current = status === 'connected'
    askForBluetooth.current = () => {
      if (bluetoothSupport() !== 'ready' || status === 'lost' || solving) setBluetoothPrompt(true)
      else if (status === 'gone') bluetoothTimer.reconnect()
      else if (status === 'off') bluetoothTimer.connect()
    }
  })
  const bluetoothStage = bluetoothTiming
    ? { connected: bluetoothTimer.status === 'connected', hands: bluetoothTimer.hands } : null
  const bluetoothShortcut = bluetoothTimer.status === 'connected' ? { name: bluetoothTimer.name } : undefined
  const bluetoothDialogOpen = bluetoothAsks || (bluetoothPanelOpen && bluetoothTimer.status === 'connected')
  useEffect(() => {
    if (bluetoothTimer.status !== 'connected') setBluetoothPanelOpen(false)
  }, [bluetoothTimer.status])
  const chooseBluetoothInput = (on: boolean) => {
    setBluetoothInput(on)
    saveBluetoothInput(on)
    if (on) {
      setSettingsOpen(false)
      askForBluetooth.current()
    } else {
      setBluetoothPrompt(false)
      setBluetoothPanelOpen(false)
      bluetoothTimer.disconnect()
    }
  }
  const visibleAverageSizes = useMemo(() => {
    const sizes: number[] = []
    for (const definition of BUILT_IN_STAT_DEFINITIONS) {
      if (
        definition.size !== null &&
        definition.key !== 'single' &&
        definition.key !== 'mo3' &&
        settings.statVisibility[definition.key]
      ) {
        sizes.push(definition.size)
      }
    }
    for (const average of settings.customAverages) {
      if (average.visible) sizes.push(average.size)
    }
    return sizes
  }, [settings.customAverages, settings.statVisibility])
  const averageTrimming = useMemo(() => ({ better: settings.averageTrimBetter, worse: settings.averageTrimWorse }), [settings.averageTrimBetter, settings.averageTrimWorse])
  // Best-average windows scan the whole session. The first frame shows the
  // exact latest values and fills best averages in after it has painted.
  const averageBests = useAfterFirstPaint()
  const stats = useMemo(
    () => getSessionStats(insightSolves, visibleAverageSizes, averageTrimming, { averageBests }),
    [insightSolves, visibleAverageSizes, averageTrimming, averageBests],
  )
  const recapStatistics = useMemo(
    () => ({ averageSizes: visibleAverageSizes, mo3: settings.statVisibility.mo3, trimming: averageTrimming }),
    [averageTrimming, settings.statVisibility.mo3, visibleAverageSizes],
  )
  const { ready: recapReady, markSeen: markRecapSeen } = useNewWeeklyRecap(sessions)
  const previousStats = useRef({ sessionId: activeSessionId, stats })
  useEffect(() => {
    if (insightSolves !== solves) return
    const previous = previousStats.current
    previousStats.current = { sessionId: activeSessionId, stats }
    const recordedId = pendingBest.current
    pendingBest.current = null
    if (recordedId && recordedId === solves[0]?.id && view === 'timer') {
      // The first result of its kind only sets a baseline.
      const bests = personalBests(sessions, activeSessionId, solveWindows(recordedId), averageTrimming)
        .filter(best => best.previousMs !== null)
      const chosen = chosenBests(bests, settings.pbCelebration)
      if (chosen.length) {
        setCelebration({ solve: solves[0], bests: chosen, over: false })
        // The label above the time is only drawn.
        setAnnouncement(newBests(solves[0].event, chosen))
      }
    }
    const id = pendingRecord.current
    pendingRecord.current = null
    if (!id || id !== solves[0]?.id || previous.sessionId !== activeSessionId || view !== 'timer') return
    const hints = recordMessages(previous.stats, stats, activeSession, sessions, settings)
    for (const hint of hints) publishLogoHint(hint)
  }, [activeSession, activeSessionId, averageTrimming, insightSolves, sessions, solves, stats, settings, view])
  const openPbCard = (sessionId: string, windows: readonly StatWindow[]) => {
    // A press can be waiting for the tab lock while Share is still on screen.
    if (solveStarted()) return
    // Another tab can change the solves behind a button that is still on screen.
    const bests = personalBests(sessions, sessionId, windows, averageTrimming)
    if (bests.length) setPbCard({ sessions, sessionId, windows: bests, trimming: averageTrimming })
    else showToast({ message: 'This is no longer a personal best' })
  }
  const openPbCardRef = useRef(openPbCard)
  useEffect(() => { openPbCardRef.current = openPbCard })
  const openSessionPbCard = useCallback(
    (windows: readonly StatWindow[]) => openPbCardRef.current(activeSessionId, windows), [activeSessionId])
  const findBests = useCallback(
    (id: string) => personalBests(sessions, activeSessionId, solveWindows(id), averageTrimming),
    [activeSessionId, averageTrimming, sessions])
  const detailBests = useMemo(() => !solveDetails ? [] : solveDetails.size === 1
    ? findBests(solveDetails.id)
    : personalBests(sessions, activeSessionId, [{ id: solveDetails.id, size: solveDetails.size, mean: !!solveDetails.mean }], averageTrimming),
  [activeSessionId, averageTrimming, findBests, sessions, solveDetails])
  const timerBest: TimerBest | undefined = celebrated.length
    ? { bests: bestGains(celebrated), onShare: () => openSessionPbCard(celebrated) }
    : undefined
  // The readout below the timer has its own switches and keeps a dash until a
  // full window exists. Hidden Statistics rows are not in stats.averages.
  const showAo5 = settings.showTimerAo5
  const showAo12 = settings.showTimerAo12
  const timerAverageCount = (showAo5 ? 1 : 0) + (showAo12 ? 1 : 0)
  const latestAo5 = useMemo(() => !showAo5 ? null : stats.averages.has(5)
    ? stats.averages.get(5)!.latest : calculateAverage(insightSolves, 5, averageTrimming),
  [averageTrimming, insightSolves, showAo5, stats])
  const latestAo12 = useMemo(() => !showAo12 ? null : stats.averages.has(12)
    ? stats.averages.get(12)!.latest : calculateAverage(insightSolves, 12, averageTrimming),
  [averageTrimming, insightSolves, showAo12, stats])
  const timerAverages = useMemo<TimerAverage[]>(() => {
    const id = insightSolves[0]?.id
    const average = (size: 5 | 12, result: StatResult): TimerAverage => ({
      label: `ao${size}`,
      value: formatStatValue(result, settings.statPrecision),
      onOpen: id && result ? () => openStatResult({ id, size, mean: false }) : undefined,
    })
    return [...(showAo5 ? [average(5, latestAo5)] : []), ...(showAo12 ? [average(12, latestAo12)] : [])]
  }, [insightSolves, latestAo12, latestAo5, openStatResult, settings.statPrecision, showAo12, showAo5])
  const sessionSummary = useMemo(
    () => getSessionSummary(activeSession.solves),
    [activeSession.solves],
  )
  const activeCompetitionFormat = isCompetitionSession(activeSession)
    ? activeSession.competitionFormat
    : null
  const competition = useMemo(
    () =>
      activeCompetitionFormat
        ? {
            format: activeCompetitionFormat,
            rounds: getCompetitionRounds(
              insightSolves,
              activeCompetitionFormat,
              averageTrimming,
            ),
          }
        : null,
    [activeCompetitionFormat, averageTrimming, insightSolves],
  )
  useEffect(() => {
    if (timer.state.status !== 'idle') return
    const sessionId = activeSession.id
    if (!isCompetitionSession(activeSession)) {
      seenRoundCompletionRef.current.delete(sessionId)
      return
    }
    // Detection runs after paint, so scanning the current history cannot add
    // work to the stop path. The rail presentation still uses the deferred
    // `competition` value above.
    const currentRounds = getCompetitionRounds(
      activeSession.solves,
      activeSession.competitionFormat,
      averageTrimming,
    )
    if (currentRounds.length === 0) {
      seenRoundCompletionRef.current.delete(sessionId)
      return
    }
    const latest = currentRounds[currentRounds.length - 1]!
    const previous = seenRoundCompletionRef.current.get(sessionId)
    seenRoundCompletionRef.current.set(sessionId, {
      id: latest.id,
      complete: latest.complete,
    })
    if (
      previous &&
      previous.id === latest.id &&
      !previous.complete &&
      latest.complete &&
      !latest.contested
    ) {
      setRoundSummary(latest)
    }
  }, [activeSession, averageTrimming, timer.state.status])

  const handleOpenSettings = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setSettingsOpen(true)
  }, [timer.state.status])

  const handleOpenAbout = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setAboutOpen(true)
  }, [timer.state.status])

  const handleOpenRecap = useCallback(() => {
    if (timer.state.status !== 'idle') return
    markRecapSeen()
    setRecapOpen(true)
  }, [markRecapSeen, timer.state.status])

  const handleOpenBluetooth = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setBluetoothPanelOpen(true)
  }, [timer.state.status])

  const handleOpenLocalMatch = useCallback((anchor?: HTMLElement | null) => {
    if (timerStatusRef.current !== 'idle' || settingsLocked || isFullBackupBusy()) return
    localMatchAnchorRef.current = anchor ?? null
    if (bluetoothTimer.status === 'connected') {
      setSoloHandoffOpen(true)
      return
    }
    setLocalMatchOpen(true)
  }, [bluetoothTimer.status, settingsLocked])

  const handleCloseLocalMatch = useCallback(() => {
    setLocalMatchOpen(false)
    setLocalMatchLocked(false)
    setHandoffDevice(null)
    window.requestAnimationFrame(() => {
      localMatchAnchorRef.current?.focus({ preventScroll: true })
    })
  }, [])

  const routeTo = useCallback((next: AppView, analyticsTarget: AnalyticsMode = 'solves') => {
    setTrainingArchive(null)
    if (next === 'analytics') showAnalyticsMode(analyticsTarget)
    try {
      if (!isSiteResetInProgress()) {
        sessionStorage.setItem('cubelab:view:v1', next)
      }
    } catch { /* device-local presentation only */ }
    setView(next)
  }, [showAnalyticsMode])
  if (view === 'blind' && !settings.blindTraining) setView('timer')

  const pendingTrainingDestination = useRef<AppView | null>(null)
  const endTrainingSession = useCallback((destination: AppView) => {
    if (timerActive) return
    setTrainingEndRequest(null)
    pendingTrainingDestination.current = destination
    // Training reports only name Timer, Analytics or Training. Blindfolded still
    // ends the session, then opens after the report.
    const reportDestination: TrainingReportDestination = destination === 'blind' ? 'timer' : destination
    training.controller.endSession({ destination: reportDestination, onEmpty: () => routeTo(destination) })
  }, [routeTo, timerActive, training.controller])

  const handleNavigate = useCallback(
    (next: AppView, anchor?: HTMLButtonElement) => {
      if (timer.state.status !== 'idle') return
      if (requiredReport || trainingIdle) return
      if (next === 'blind' && !settings.blindTraining) return
      if (view === 'training' && next !== 'training' && trainingWorkspace) {
        const session = activeTrainingSession(training.state.data)
        if (session || savedTrainingSession || training.state.pendingSave) {
          // Without a shown session, its end is still being saved.
          if (!session || training.state.pendingSave) return
          // An empty session has nothing to lose, so it ends without asking.
          if (session.attemptIds.length === 0) endTrainingSession(next)
          else if (anchor) setTrainingEndRequest({ anchor, destination: next })
          return
        }
        training.controller.cancelCalibration()
      }
      setTrainingEndRequest(null)
      routeTo(next)
    },
    [timer.state.status, view, training.controller, training.state.data, training.state.pendingSave, trainingWorkspace, endTrainingSession, savedTrainingSession, requiredReport, trainingIdle, routeTo, settings.blindTraining],
  )

  const handlePhoneNavigate = useCallback(
    (destination: PhoneDestination, anchor: HTMLButtonElement) => {
      if (timer.state.status !== 'idle') return
      if (destination === 'timer' || destination === 'solves') {
        setPhonePane(destination)
        if (view !== 'timer') handleNavigate('timer', anchor)
        return
      }
      handleNavigate(destination, anchor)
    },
    [handleNavigate, timer.state.status, view],
  )

  // A solve started from the keyboard while Solves is showing needs the clock.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (timer.state.status !== 'idle') setPhonePane('timer')
  }, [timer.state.status])

  const canChangeScramble = !timerActive && !isUnscrambledEvent(activeEvent) &&
    !scrambleLoading && scramble !== null
  const handleRegenerate = useCallback(() => {
    if (timer.state.status !== 'idle' || scrambleLoading) return
    advanceScramble()
  }, [advanceScramble, scrambleLoading, timer.state.status])

  const handleReloadScramble = useCallback(() => {
    if (timer.state.status !== 'idle' || !storageHealthy) return
    window.location.reload()
  }, [storageHealthy, timer.state.status])

  const handleCancel = useCallback(() => {
    timerCancel()
  }, [timerCancel])

  const { undoStack, setPenaltyWithUndo } = useSolveUndo(
    activeSessionId, solves, setPenalty, handleNotify,
  )

  const tagRename = useTagRename({
    renameTag, undoTagRename, storageHealthy, timerStatus: timer.state.status, settingsOpen, undoStack, notify: handleNotify,
  })
  const { asking: tagMerge, cancel: cancelTagMerge, save: saveTagRename } = tagRename

  const handleSetPenalty = useCallback(
    (id: string, penalty: Penalty, saved?: { message: string; actionLabel?: string; onAction?: () => void }) => {
      if (isInspectionPenaltyLocked(solves.find((entry) => entry.id === id))) return
      whenSettled(setPenaltyWithUndo(id, penalty), (ok) => {
        if (ok) {
          if (saved) showToast(saved)
          return
        }
        showToast({
          message:
            'The result change was not saved. Try again when browser storage is available.',
        })
      })
    },
    [setPenaltyWithUndo, showToast, solves],
  )

  const solveTags = useMemo(() => ({ getTags, setTag }), [getTags, setTag])

  const handleSetComment = useCallback(
    (id: string, comment: string) => setComment(id, comment),
    [setComment],
  )

  const handleSetSessionInspection = useCallback(
    (enabled: boolean) => {
      if (timer.state.status !== 'idle') return
      // A switch that matches Settings follows it again, so no override is kept.
      setInspection(activeSession.id, enabled === settings.inspectionEnabled ? undefined : enabled)
    },
    [activeSession.id, setInspection, settings.inspectionEnabled, timer.state.status],
  )

  /** A few solves from the session. Without its rounds, which need every solve. */
  const handleExportSolvesCsv = (chosen: Solve[]) => {
    const part = { ...activeSession, kind: undefined, competitionFormat: undefined, solves: chosen }
    downloadFile(sessionCsv(part), sessionCsvFileName(activeSession.name), 'text/csv;charset=utf-8')
    handleNotify(`Exported ${formatSolveCount(chosen.length)} as a CSV file`)
  }

  const handleSetSessionUnofficial = useCallback(
    (unofficial: boolean) => {
      if (timer.state.status !== 'idle') return
      setUnofficial(activeSession.id, unofficial)
    },
    [activeSession.id, setUnofficial, timer.state.status],
  )

  const handleDelete = useCallback(
    (id: string) => {
      const solve = activeSession.solves.find((entry) => entry.id === id)
      if (!solve) return
      // Deletion intent must be durable before the solve disappears.
      if (!recordDeletion('solve', id, activeSession.id)) {
        showToast({
          message:
            'Solve deletion blocked: deletion records could not be saved. Nothing was removed.',
        })
        return
      }
      whenSettled(deleteSolve(id), (removed) => {
      if (!removed) {
        const revoked = restoreDeletion('solve', id)
        showToast({
          message: revoked
            ? 'Solve deletion could not be saved. Nothing was removed.'
            : 'Solve deletion could not be saved. The deletion record remains and will apply when storage recovers.',
        })
        return
      }

      showToast({
        message: 'Solve deleted',
        actionLabel: 'Undo',
        onAction: undoStack.push(() => {
          const deletionRead = loadLocalDeletionsChecked()
          const deletedTombstone = deletionRead.ok
            ? deletionRead.data.tombstones.find(
                (tombstone) =>
                  tombstone.kind === 'solve' && tombstone.id === removed.solve.id,
              )
            : undefined
          const recovery = createPendingSolveRestore(
            removed.solve,
            removed.index,
            removed.sessionId,
            activeSession.name,
            deletedTombstone
              ? {
                  deletedAt: deletedTombstone.deletedAt,
                  deletedByDeviceId: deletedTombstone.deletedByDeviceId,
                }
              : undefined,
          )
          if (!addPendingSolveRestore(recovery)) {
            showToast({
              message:
                'Undo blocked: the recovery record could not be saved. The solve remains deleted.',
            })
            return
          }
          if (!restoreDeletion('solve', removed.solve.id)) {
            removePendingSolveRestore(recovery.operationId)
            showToast({
              message:
                'Undo blocked: the deletion record could not be updated. The solve remains deleted.',
            })
            return
          }
          whenSettled(
            restoreSolve(removed.solve, removed.index, removed.sessionId),
            (restored) => {
              if (!restored) {
                showToast({
                  message:
                    'Undo is pending recovery: the solve could not be restored immediately. It will be retried before synchronization or after reload.',
                })
                return
              }
              removePendingSolveRestore(recovery.operationId)
            },
          )
        }),
      })
      })
    },
    [
      activeSession.id,
      activeSession.name,
      activeSession.solves,
      deleteSolve,
      recordDeletion,
      restoreDeletion,
      restoreSolve,
      showToast,
      undoStack,
    ],
  )

  const handleDeleteMany = useCallback(
    (ids: readonly string[]) => {
      if (ids.length === 0) return
      if (!deletions.recordSolveDeletions(ids.map((id) => ({ id, sessionId: activeSession.id })))) {
        showToast({
          message:
            'Solve deletion blocked: deletion records could not be saved. Nothing was removed.',
        })
        return
      }
      whenSettled(deleteSolves(ids), (removed) => {
        if (!removed) {
          deletions.restoreDeletions(ids.map((id) => ({ kind: 'solve' as const, id })))
          showToast({
            message: 'Solve deletion could not be saved. Nothing was removed.',
          })
          return
        }
        showToast({
          message: removed.length === 1 ? 'Solve deleted' : `${removed.length} solves deleted`,
          actionLabel: 'Undo',
          onAction: undoStack.push(() => {
            if (!deletions.restoreDeletions(removed.map((item) => ({ kind: 'solve' as const, id: item.solve.id })))) {
              showToast({
                message:
                  'Undo blocked: the deletion record could not be updated. The solves remain deleted.',
              })
              return
            }
            whenSettled(restoreSolves(removed), (restored) => {
              if (!restored) {
                showToast({
                  message:
                    'Undo is pending recovery: the solves could not be restored immediately.',
                })
              }
            })
          }),
        })
      })
    },
    [activeSession.id, deleteSolves, deletions, restoreSolves, showToast, undoStack],
  )

  const handleShortcut = useCallback((action: ShortcutAction) => {
    if (action.type === 'undo') {
      // The toast for a deletion offers the same undo, so it goes with it.
      dismissToast()
      if (!undoStack.undo()) showToast({ message: 'Nothing to undo' })
      return
    }
    if (action.type === 'scramble') {
      // Going back needs no new scramble, so it need not wait for the next one.
      if (action.direction === 'next') { if (canChangeScramble) handleRegenerate() }
      else if (hasPrevious) previousScramble()
      return
    }
    if (!latestSolveId) {
      showToast({ message: 'No solves in this session yet' })
      return
    }
    if (action.type === 'delete') {
      handleDelete(latestSolveId)
      return
    }
    if (isInspectionPenaltyLocked(solves[0])) {
      showToast({ message: INSPECTION_PENALTY_LOCKED_REASON })
      return
    }
    handleSetPenalty(latestSolveId, action.penalty, { message: `Last solve: ${resultLabel(action.penalty)}` })
  }, [canChangeScramble, dismissToast, handleDelete, handleRegenerate, handleSetPenalty, hasPrevious, latestSolveId, previousScramble, showToast, solves, undoStack])
  useSolveShortcuts(
    settings.keyboardShortcuts && view === 'timer' && !timerActive && !modalOpen,
    timeEntryRef,
    handleShortcut,
  )

  const latestPenalty = solves[0]?.penalty
  const latestPenaltyLocked = isInspectionPenaltyLocked(solves[0])
  const swipeLabel = (action: SwipeAction): string | null => {
    if (action === 'scramble') return canChangeScramble ? 'New scramble' : null
    if (!latestPenalty) return null
    if (action === 'delete') return 'Delete solve'
    if (latestPenaltyLocked) return null
    return latestPenalty === '+2' ? 'Remove +2' : '+2'
  }
  const handleSwipe = (action: SwipeAction) => {
    if (action === 'scramble') handleRegenerate()
    else if (latestSolveId && latestPenalty) {
      if (action === 'delete') handleDelete(latestSolveId)
      else {
        if (latestPenaltyLocked) return
        const penalty = latestPenalty === '+2' ? 'none' : '+2'
        handleSetPenalty(latestSolveId, penalty, {
          message: `Last solve: ${resultLabel(penalty)}`,
          actionLabel: 'Undo',
          onAction: () => handleSetPenalty(latestSolveId, latestPenalty),
        })
      }
    }
  }
  const swipes: TimerSwipes | undefined = phone && swipesOn && !modalOpen
    ? { label: swipeLabel, run: handleSwipe, takeBackPress: timer.cancel } : undefined

  const handleOpenSiteReset = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setSettingsOpen(false)
    setSiteResetOpen(true)
  }, [setSiteResetOpen, timer.state.status])

  const handleCreateSession = useCallback(
    (
      name: string,
      event?: PuzzleEvent,
      preferences?: SessionPreferences,
      competitionFormat?: CompetitionFormat,
      unofficial?: boolean,
      phases?: readonly string[],
    ): boolean => {
      if (timer.state.status !== 'idle') return false
      // Only a choice that differs from Settings is stored; otherwise the session follows it.
      const { inspectionEnabled, ...otherPreferences } = preferences ?? {}
      const id = createSession(
        name,
        inspectionEnabled === settings.inspectionEnabled ? undefined : inspectionEnabled,
        event,
        Object.keys(otherPreferences).length > 0 ? otherPreferences : undefined,
        competitionFormat,
        unofficial,
        phases,
      )
      if (id) {
        selectSession(id)
      }
      return Boolean(id)
    },
    [
      settings.inspectionEnabled,
      createSession,
      selectSession,
      timer.state.status,
    ],
  )

  /** Goes on in the latest session that splits this event in two, or makes one. */
  const handleTimeBlindSolves = (event: PuzzleEvent) => {
    if (timer.state.status !== 'idle') return
    const latest = (session: Session) => session.solves[0]?.createdAt ?? session.createdAt
    const existing = sessions.filter((session) => session.event === event && sessionPhases(session)?.length === 2)
      .sort((a, b) => latest(b) - latest(a))[0]
    if (existing) selectSession(existing.id)
    else if (!handleCreateSession(
      suggestSessionName(getEventLabel(event), sessions.map((session) => session.name)),
      // Memo time starts with the solve, so the first press must not start an inspection.
      event, { inspectionEnabled: false }, undefined, undefined, defaultPhases(event),
    )) {
      handleNotify('Could not create the session')
      return
    }
    setPhonePane('timer')
    handleNavigate('timer')
  }

  const handleRenameSession = useCallback(
    (id: string, name: string): boolean => {
      if (timer.state.status !== 'idle') return false
      return renameSession(id, name)
    },
    [renameSession, timer.state.status],
  )

  const handleSelectSession = useCallback(
    (id: string) => {
      if (timer.state.status !== 'idle') return
      selectSession(id)
    },
    [selectSession, timer.state.status],
  )

  const handleOpenSessionSettings = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setSessionSettingsOpen(true)
  }, [timer.state.status])

  const handleReorderSession = useCallback(
    (id: string, targetIndex: number) => {
      if (timer.state.status !== 'idle') return
      moveSessionTo(id, targetIndex)
    },
    [moveSessionTo, timer.state.status],
  )

  const handleSetSessionEvent = useCallback(
    (id: string, event: PuzzleEvent) => {
      if (timer.state.status !== 'idle') return false
      return setSessionEvent(id, event)
    },
    [setSessionEvent, timer.state.status],
  )

  const handleCloseDrive = useCallback(() => {
    setDriveOpen(false)
    restoreHeaderSettingsFocus()
  }, [restoreHeaderSettingsFocus])

  const handleOpenHomeBackups = useCallback(() => {
    if (timer.state.status !== 'idle') return
    backupFromHomeRef.current = true
    setDriveOpen(true)
  }, [timer.state.status])

  const fullBackupBlockedReason = useCallback((): string | null => {
    if (localMatchLocked) return 'Finish or exit the active local match first.'
    if (localBackupBusy || pendingImport) return "Finish the local file operation first."
    if (timerStatusRef.current !== 'idle') {
      return 'Wait for the timer to return to idle.'
    }
    if (training.state.pendingSave) {
      return 'A Training save is pending. Retry it before backing up or restoring.'
    }
    if (training.state.needsContinuity) {
      return 'Training is waiting for a resume or end decision. Open Training and choose Resume session or End session first.'
    }
    if (training.state.data?.activeVisitId) {
      return 'An active Training session is open. Finish or end it before backing up or restoring.'
    }
    return null
  }, [
    localBackupBusy, localMatchLocked, pendingImport, timerStatusRef,
    training.state.data?.activeVisitId,
    training.state.needsContinuity,
    training.state.pendingSave,
  ])

  const driveBackup = useFullDriveBackup({
    transport: driveTransport,
    timerStatusRef,
    timerStatus: timer.state.status,
    blockedReason: fullBackupBlockedReason,
    modalOpen,
    mergeOnRestore: settings.experimentalBackupMerge,
    onAdopted: (restored) => {
      deletions.noteReplacedCollection({
        activeSessionId: restored.sessions.activeSessionId,
        sessions: restored.sessions.sessions,
        ...(restored.sessions.customEvents ? { customEvents: restored.sessions.customEvents } : {}),
        ...(restored.sessions.sessionOrder ? { sessionOrder: restored.sessions.sessionOrder } : {}),
        ...(restored.sessions.sessionTransfers
          ? { sessionTransfers: restored.sessions.sessionTransfers }
          : {}),
      })
      replaceSessions(restored.sessions)
      replaceSettings(restored.settings)
      training.controller.adoptSavedTraining(restored.training, restored.trainingRaw)
      if (restored.matches) setMatchesData(restored.matches)
      setTrainingShowUpcomingCase(readShowUpcomingCase())
    },
    onNotify: handleNotify,
  })

  const cancelConfirm = useCallback(() => {
    const cancelledImport = pendingImport !== null
    cancelRemoval()
    cancelTagMerge()
    setSiteResetOpen(false)
    cancelImport()
    if (cancelledImport) restoreHeaderSettingsFocus()
  }, [cancelImport, cancelRemoval, cancelTagMerge, pendingImport, restoreHeaderSettingsFocus, setSiteResetOpen])

  const confirmContent = useMemo<ConfirmContent | null>(() => {
    if (siteReset.open) return confirmSiteResetContent(siteReset.confirm)
    if (tagMerge) return confirmTagMergeContent(tagMerge, () => { void saveTagRename(tagMerge) })
    if (deleteAllOpen) return confirmDeleteAllSessionsContent(sessions.length, totalSolveCount, confirmDeleteAllSessions)
    if (resetAllOpen) return confirmResetAllSolvesContent(sessions.length, totalSolveCount, confirmResetAll)
    if (pendingImport) {
      return confirmImportContent(
        pendingImport,
        sessions,
        savedTrainingData,
        importChanged,
        () => {
          void confirmImport()
        },
        matchesData.matches.length,
        settings.experimentalBackupMerge
          ? {
              mode: importMode,
              onModeChange: setImportMode,
              includeDeleted,
              onIncludeDeletedChange: setIncludeDeleted,
              report: mergeReport,
              error: mergeError,
            }
          : undefined,
      )
    }
    if (convertToPracticeOpen) return confirmConvertToPracticeContent(activeSession.name, confirmConvertToPractice)
    if (sessionToDelete) return confirmDeleteSessionContent(sessionToDelete, confirmDeleteSession)
    if (clearOpen) return confirmClearSessionContent(activeSession.name, solves.length, confirmClear)
    return null
  }, [
    activeSession.name,
    clearOpen,
    confirmClear,
    confirmConvertToPractice,
    confirmDeleteAllSessions,
    confirmDeleteSession,
    confirmImport,
    convertToPracticeOpen,
    confirmResetAll,
    deleteAllOpen,
    pendingImport,
    resetAllOpen,
    importChanged,
    importMode,
    includeDeleted,
    mergeError,
    mergeReport,
    setImportMode,
    setIncludeDeleted,
    settings.experimentalBackupMerge,
    matchesData.matches.length,
    savedTrainingData,
    saveTagRename,
    sessionToDelete,
    sessions,
    siteReset.confirm,
    siteReset.open,
    solves.length,
    tagMerge,
    totalSolveCount,
  ])

  const handleConfirm = useCallback(() => {
    confirmContent?.onConfirm()
  }, [confirmContent])

  const handleToastAction = useCallback(() => {
    const action = toast?.onAction
    // Dismiss the original action toast first so a replacement notification
    // created by the callback is not cleared by this handler.
    dismissToast()
    action?.()
  }, [dismissToast, toast])

  const openQuickComment = useCallback(() => {
    if (latestSolveId && !solveStarted()) setQuickComment({ sessionId: activeSession.id, id: latestSolveId })
  }, [activeSession.id, latestSolveId, solveStarted])
  useTimerKeyboard({
    view,
    trainingWorkspace,
    status: timer.state.status,
    modalOpen,
    typedEntry,
    virtualCube,
    canStart,
    inputMode: settings.timerInputMode,
    stopWithAnyKey: view === 'training' ? settings.stopWithAnyKey : effectiveSettings.stopWithAnyKey,
    canComment: settings.timerTypeToComment && latestSolveId !== null,
    openQuickComment,
    timeEntryRef,
    commentToolRef,
    press: timerPress,
    release: timerRelease,
    cancel: timerCancel,
  })

  useEffect(() => {
    if (createSessionOpenPrev.current && !createSessionOpen && timer.state.status === 'idle') {
      window.setTimeout(() => {
        document.querySelector<HTMLElement>('[data-testid="session-select"]')?.focus()
      }, 0)
    }
    createSessionOpenPrev.current = createSessionOpen
  }, [createSessionOpen, timer.state.status])

  // Without inspection a short, unarmed hold leaves the scramble visible.
  const timingOverlay = view === 'timer' && (
    activeInspectionStartedAt(timer.state) !== null ||
    timer.state.status === 'ready' ||
    timer.state.status === 'running'
  )
  // Phones share one layout: bottom tabs, and every panel yields to the clock while timing.
  const fullscreenTimer = timingOverlay && (settings.fullscreenTimer || settings.timerLayout === 'cstimer' || phone)
  const cstimerLayout = settings.timerLayout === 'cstimer' && !phone
  const timerCsTimerLayout = view === 'timer' && cstimerLayout
  const panelScope = panelSizeScope(settings.timerLayout, activeSession.id)
  const appShellClassName = [
    'app-shell',
    phone ? 'is-phone' : '',
    phoneLandscape ? 'is-phone-landscape' : '',
    fullscreenTimer ? 'is-timer-fullscreen' : '',
    settings.showTimerDecimalSmall ? 'is-decimal-small' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const appShellStyle = {
    '--ui-scale': `${settings.uiZoomPercent / 100}`,
  } as React.CSSProperties

  if (onboarding) {
    return (
      <div
        className={`${appShellClassName} onboarding-shell`}
        data-accent={settings.appearance.accent ? 'custom' : settings.accentColor}
        data-theme={resolvedTheme}
        data-ui-zoom={settings.uiZoomPercent}
        style={appShellStyle}
      >
        <Suspense
          fallback={
            <main className="onboarding-loading" role="status">
              <span className="onboarding-spinner" aria-hidden="true" />
              Opening setup…
            </main>
          }
        >
          <Onboarding
            mode={onboarding.mode}
            {...(onboarding.draft ? { initialDraft: onboarding.draft } : {})}
            sessionsData={syncSessionsData}
            settings={settings}
            drive={driveBackup}
            transport={driveTransport}
            drawScrambleMode={drawScrambleMode}
            onDrawScrambleModeChange={setDrawScrambleMode}
            onChangeSettings={updateSettings}
            onCommitSetup={onboardingActions.commitSetup}
            onImportBackup={onboardingActions.importBackup}
            onMarkComplete={onboardingActions.markComplete}
            onSkip={onboardingActions.skip}
            onClose={onboardingActions.close}
            onFinish={onboardingActions.finish}
          />
        </Suspense>
      </div>
    )
  }

  const trainingBusy = Boolean(requiredReport || training.state.data?.activeVisitId || training.state.needsContinuity || training.state.pendingSave)
  const { practiceGoals } = settings
  const trainingData = savedTrainingData ?? training.state.data
  const today: TodayProps = {
    goals: practiceGoals,
    shownGoal,
    onShowGoal: setShownGoal,
    sessions,
    training: trainingData,
    trimming: averageTrimming,
    disabled: timerActive || insightsBehind || trainingBusy,
    solvesReady: goal => view === 'timer' && sessionForGoal(sessions, activeSession, goal) === activeSession,
    onEditGoal: setEditedGoal,
    onPinGoal: key => updateSettings({ practiceGoals: pinGoal(practiceGoals, key) }),
    onStartSolves: goal => {
      const goalSession = sessionForGoal(sessions, activeSession, goal)
      if (goalSession) handleSelectSession(goalSession.id)
      else {
        setCreateSessionEvent(goal.event)
        setCreateSessionOpen(true)
      }
      handleNavigate('timer')
      setPhonePane('timer')
    },
    onStartTraining: (block: MixTrainingBlock, dayStart: number) => {
      if (timerActive || !trainingData) return
      openTrainingHub()
      const earlier = mixSessionToContinue(trainingData, block, dayStart)
      if (earlier && training.controller.continueSession(earlier)) return
      const names = trainingData.visits.flatMap(visit => visit.session ? [visit.session.name] : [])
      void training.controller.beginSession({
        name: suggestSessionName(`Daily ${trainingSetName(trainingSetOf(block.categoryId))}`, names),
        categoryId: block.categoryId, caseIds: block.caseIds, keepSelection: true,
      })
    },
  }

  const pinnedGoal = practiceGoals.find(goal => goal.pinned)
  const goalsButton = pinnedGoal && goalBelongsOn(pinnedGoal, view) ? (
    <GoalsButton goal={pinnedGoal} sessions={sessions} training={trainingData} dock={cstimerLayout}
      locked={settingsLocked} onOpen={() => { if (timer.state.status === 'idle') setGoalsOpen(true) }} />
  ) : null

  const driveBusy = driveBackup.busy || Boolean(driveBackup.restoreRequest)
  const localFiles = (settingsOpen || driveOpen) && (
    <DataDialog
      open
      embedded
      externallyDisabled={driveBusy}
      onLocalBusy={setLocalBackupBusy}
      sessions={sessions}
      activeSessionId={activeSession.id}
      sessionCount={sessions.length}
      solveCount={totalSolveCount}
      trainingData={trainingBackupSnapshot.status === 'absent' ? null : savedTrainingData}
      trainingUnreadable={training.state.data === null}
      trainingIncluded={trainingBackupSnapshot.status === 'ready'}
      trainingExportBlockedReason={trainingBackupSnapshot.status === 'blocked' ? trainingBackupSnapshot.reason : null}
      trainingImportBlockedReason={trainingImportBlockedReason()}
      mergeEnabled={settings.experimentalBackupMerge}
      onClose={handleCloseDrive}
      onExport={async () => {
        const result = await exportBackup()
        if (result.ok) setDriveOpen(false)
        return result
      }}
      onImport={requestImport}
    >
      {settingsOpen && (
        <FullDriveBackupDialog
          open
          inline
          transport={driveTransport}
          drive={driveBackup}
          localBusy={localBackupBusy}
          mergeOnRestore={settings.experimentalBackupMerge}
          onClose={handleCloseDrive}
        />
      )}
    </DataDialog>
  )

  // Native dialogs sit above the app. Keep passive notifications visible and
  // dismissible there, while actions such as Undo stay outside the editor.
  const notification = <Toast toast={toast} onAction={handleToastAction} onDismiss={dismissToast} />
  const notifyInSolveDialog = detailIndex >= 0 && !toast?.onAction

  const openTrainingHub = () => {
    routeTo('training')
  }

  const analyticsView = (
    <AnalyticsView
      mode={analyticsMode}
      opened={analyticsOpened}
      onModeChange={showAnalyticsMode}
      sessions={sessions}
      event={activeEvent}
      settings={settings}
      onChange={updateSettings}
      trainingData={savedTrainingData}
      onStartTraining={openTrainingHub}
      onHistory={setTrainingArchive}
      onOpenRecap={handleOpenRecap}
      renamedTag={tagRename.renamed}
    />
  )

  const { splitSource } = transfers

  // Portrait phones show the session picker in the header, above both panes.
  const phoneSessionInHeader = phone && !phoneLandscape
  const sessionPanel = (
    <SessionPanel
      closeButton={timerCsTimerLayout && cstimerPanels.times ? panelButton('times') : null}
      sessions={visibleSessions}
      activeSessionId={activeSessionId}
      locked={timerActive}
      onRequestCreate={() => setCreateSessionOpen(true)}
      onSelect={handleSelectSession}
      onOpenSessionSettings={handleOpenSessionSettings}
      onReorder={handleReorderSession}
    />
  )

  const timeCuesIndicator = (className: string) => (
    <TimeCuesIndicator
      className={className}
      panelOpen={tools.openTools.includes('metronome')}
      disabled={timerActive}
      onOpen={() => {
        tools.open('metronome')
        requestAnimationFrame(() => addToolRef.current?.focus({ preventScroll: true }))
      }}
    />
  )

  const viewContent = view === 'blind' && settings.blindTraining ? (
    <Suspense fallback={<main className="blind-trainer" role="status">Opening Blindfolded…</main>}>
      <BlindTrainer setup={settings.blind} sessions={sessions} onSetup={setBlindSetup} onOpenSetup={() => setBlindSetupOpen(true)}
        onTimeSolves={handleTimeBlindSolves} cstimerLayout={cstimerLayout} phone={phone} showFooter={settings.showTimerFooter} />
    </Suspense>
  ) : view === 'timer' ? (
      <main
        className={phone ? 'workspace is-phone' : settings.timerLayout === 'merged' ? 'workspace is-merged' : settings.timerLayout === 'cstimer' ? 'workspace is-cstimer' : 'workspace'}
        data-testid="timer-workspace"
        data-phone-pane={phone ? phonePane : undefined}
        data-layout={phone ? 'separate' : settings.timerLayout}
        data-scramble={cstimerPanels.scramble ? 'open' : 'closed'}
        data-times={cstimerPanels.times ? 'open' : 'closed'}
        data-averages={settings.timerAverageStyle === 'inline' ? Math.min(timerAverageCount, 1) : timerAverageCount}
        data-average-style={settings.timerAverageStyle}
        data-footer={settings.showTimerFooter ? undefined : 'hidden'}
      >
        <h1 className="sr-only">CubeLab — offline speedcubing timer</h1>
        {timerCsTimerLayout && !cstimerPanels.times && panelButton('times')}
        {timerCsTimerLayout && !cstimerPanels.scramble && panelButton('scramble')}
        <div className="primary-column">
          <ScramblePanel
            cubeSize={cubeSize}
            onChangeCubeSize={setCubeSize}
            closeButton={timerCsTimerLayout && cstimerPanels.scramble ? panelButton('scramble') : null}
            resizeHandle={
              phone || virtualCube || (timerCsTimerLayout && !cstimerPanels.scramble) ? null : (
                <ScrambleHeightHandle
                  key={panelScope}
                  scope={panelScope}
                  locked={timerActive || reorderingColumns}
                  {...(timerCsTimerLayout ? {} : INLINE_SCRAMBLE_HEIGHT)}
                />
              )
            }
            event={activeEvent}
            scramble={scramble}
            isLoading={scrambleLoading}
            error={scrambleError}
            canNavigate={canChangeScramble}
            onNext={handleRegenerate}
            onRetry={retryScramble}
            showReload={scrambleRecoveryRequired}
            canReload={timer.state.status === 'idle' && storageHealthy}
            onReload={handleReloadScramble}
            onNotify={(message) => showToast({ message })}
            hasPrevious={hasPrevious}
            onPrevious={previousScramble}
            canEnter={!timerActive && !isUnscrambledEvent(activeEvent)}
            onEnter={(scrambles) => {
              replayScramble(scrambles)
              if (scrambles.length > 1) showToast({ message: `${scrambles.length} scrambles added` })
            }}
            list={scrambleList}
            onLeaveList={leaveScrambleList}
            seed={scrambleSeed}
            seedNumber={seedNumber}
            alignment={effectiveSettings.scrambleAlignment}
            placeholder={isUnscrambledEvent(activeEvent)}
            addToolRef={timerCsTimerLayout ? undefined : addToolRef}
            allToolsOpen={tools.allOpen}
            onAddToolPanel={tools.add}
            timeCuesIndicator={timerCsTimerLayout ? null : timeCuesIndicator('icon-button')}
            hideBody={virtualCube}
          />

          <TimerStage
            timerFont={settings.timerFont}
            previous={settings.showSolveDelta ? solves[1] : undefined}
            state={timer.state}
            eventLabel={getEventLabel(activeEvent)}
            useMilliseconds={settings.useMilliseconds}
            timerInputMode={settings.timerInputMode}
            csTimerInspectionColors={settings.csTimerInspectionColors}
            csTimerInspectionCues={settings.csTimerInspectionCues}
            showHoldProgressBar={settings.showHoldProgressBar}
            showInspectionProgressBar={settings.showInspectionProgressBar}
            timerUpdateMode={effectiveSettings.timerUpdateMode}
            inspectionElapsedMs={timer.inspectionElapsedMs}
            holdProgress={timer.holdProgress}
            latestSolve={solves[0] ?? null}
            personalBest={timerBest}
            celebration={celebration && !celebration.over ? (
              <PbCelebration key={celebration.solve.id}
                onDone={() => setCelebration(current => current && { ...current, over: true })} />
            ) : null}
            averages={timerCsTimerLayout ? undefined : timerAverages}
            disabled={!canStart && !timerActive}
            disabledHint={
              scrambleError
                ? 'Scramble unavailable. Retry above.'
                : 'Generating scramble…'
            }
            showTimerDecimalSmall={effectiveSettings.showTimerDecimalSmall}
            inspectionEnabled={activeInspectionEnabled}
            inspectionCountDirection={effectiveSettings.inspectionCountDirection}
            alert={timerAlert}
            inspectionWarningVisualScope={effectiveSettings.inspectionWarningVisualScope}
            phaseStrip={phases ? (
              <PhaseStrip
                phases={phases}
                state={timer.state}
                solves={solves}
                useMilliseconds={settings.useMilliseconds}
                hideRunningTimes={effectiveSettings.timerUpdateMode === 'none'}
                note={bluetoothInput ? phasesWithoutBluetooth(settings.timerInputMode) : undefined}
              />
            ) : undefined}
            runningAction={runningPhase ? `finish ${runningPhase}` : undefined}
            entry={typedEntry ? (
              <TimeEntry
                personalBest={timerBest}
                averages={timerCsTimerLayout ? undefined : timerAverages}
                timerFont={settings.timerFont}
                showHoldProgressBar={settings.showHoldProgressBar}
                disabled={!canStart}
                disabledHint={
                  scrambleError
                    ? 'Scramble unavailable. Retry above.'
                    : 'Generating scramble…'
                }
                autoFocus={!phone && !modalOpen}
                resetKey={`${activeSession.id}:${activeEvent}`}
                inputRef={timeEntryRef}
                onSubmit={(solve) => handleSolve(solve, scramble ?? undefined)}
                onEmptySubmit={isUnscrambledEvent(activeEvent) ? undefined : handleRegenerate}
              />
            ) : undefined}
            bluetooth={bluetoothStage}
            swipes={swipes}
            onPress={timerPress}
            onRelease={timerRelease}
            onCancel={handleCancel}
            overlay={<ToolPanels tools={tools} onNotify={handleNotify} render={({ slot, tool }, place) => (
              <ToolPanel
                key={slot}
                slot={slot}
                place={place}
                inFront={tools.front === slot}
                onActivate={() => tools.bringToFront(slot)}
                onClose={() => {
                  tools.close(slot)
                  requestAnimationFrame(() => addToolRef.current?.focus({ preventScroll: true }))
                }}
                openTools={tools.openTools}
                scramble={scramble}
                event={activeEvent}
                cubeSize={cubeSize}
                seed={scrambleSeed}
                seedNumber={seedNumber}
                mode={drawScrambleMode}
                onSelectMode={setDrawScrambleMode}
                rotate3d={drawScrambleRotate}
                activeTool={tool}
                onSelectTool={next => tools.select(slot, next)}
                solves={insightSolves}
                sessions={sessions}
                activeSessionId={activeSessionId}
                timerActive={timerActive || insightsBehind}
                trimming={averageTrimming}
                timeTrendScale={settings.timeTrendScale}
                timeTrendCutoff={settings.timeTrendCutoff}
                onSetPenalty={handleSetPenalty}
                onSetComment={handleSetComment}
                onSetAlgHelper={setAlgHelper}
                onNotify={handleNotify}
                today={today}
                commentRef={commentToolRef}
                blindSetup={settings.blind}
                onBlindSetup={setBlindSetup}
                onOpenBlindSetup={() => setBlindSetupOpen(true)}
              />
            )} />}
          />

          {virtualCube ? (
            <VirtualCube
              key={`${activeEvent}:${scramble ?? ''}`}
              event={activeEvent}
              scramble={scramble ?? ''}
              state={timer.state}
              disabled={!canStart && !timerActive}
              inspectionEnabled={activeInspectionEnabled}
              onMoveStart={(at) => {
                if (!canStart && timer.state.status === 'idle') return
                timer.startNow(at)
              }}
              onSolved={() => {
                timer.press('keyboard')
              }}
            />
          ) : null}

          {timerCsTimerLayout || settings.showTimerFooter ? (
            <div className="session-caption">
              {timerCsTimerLayout ? <TimerAverages averages={timerAverages} timing={timerActive} /> : null}
              {settings.showTimerFooter ? <AppVersion /> : null}
            </div>
          ) : null}
          {timerCsTimerLayout ? null : <AverageButtons averages={timerAverages} />}
          {phone ? (
            <PhoneSolveStrip
              solves={insightSolves}
              bestMs={stats.single.best}
              disabled={timerActive}
              useMilliseconds={settings.useMilliseconds}
              onSetPenalty={handleSetPenalty}
              onOpenDetails={openSolveDetails}
            />
          ) : null}
        </div>

        {phone || (timerCsTimerLayout && !cstimerPanels.times) ? null
          : <TimesWidthHandle key={panelScope} scope={panelScope} grid={!timerCsTimerLayout} locked={timerActive || reorderingColumns} />}
        <aside className="side-column" aria-label="Sessions and solve insights">
          {phoneSessionInHeader ? null : sessionPanel}

          {phoneLandscape && phonePane === 'timer' ? (
            <PhoneLandscapePanel
              solves={insightSolves}
              trimming={averageTrimming}
              precision={settings.statPrecision}
              useMilliseconds={settings.useMilliseconds}
              disabled={timerActive}
              onOpenDetails={openSolveDetails}
            />
          ) : (
          <SidebarSplit
            historyLabel="Solves"
            percent={settings.statsPanelHeightPercent ?? DEFAULT_STATS_SPLIT}
            onPercentChange={statsPanelHeightPercent => updateSettings({ statsPanelHeightPercent })}
            statistics={layout => (
              <StatsPanel
                stats={stats}
                visibleStats={settings.statVisibility}
                onFinishReorder={reorderingColumns ? () => setReorderingColumns(false) : undefined}
                onOpenResult={openStatResult}
                customAverages={settings.customAverages}
                csTimerStats={settings.csTimerStats && !phone}
                metricVisibility={settings.statMetricVisibility}
                precision={settings.statPrecision}
                solves={insightSolves}
                totalTimeMs={settings.showSessionTotalTime ? sessionSummary.totalTimeMs : undefined}
                sessionName={activeSession.name}
                trimming={averageTrimming}
                competition={competition ?? undefined}
                {...layout}
              />
            )}
          >
            <SolveHistory
              key={activeSession.id + ':' + (phone ? 'list' : settings.csTimerSolves ? 'table' : settings.solvesView)}
              view={phone ? 'list' : settings.solvesView}
              compact={settings.csTimerSolves && !phone}
              showAo5={settings.solvesAo5}
              showAo12={settings.solvesAo12}
              summary={sessionSummary}
              sessionName={activeSession.name}
              showProgress={settings.showSessionSolveProgress}
              precision={settings.statPrecision}
              trimming={averageTrimming}
              csTimerSolveMenu={settings.csTimerSolveMenu && !phone}
              drawScrambleMode={drawScrambleMode}
              drawScrambleRotate={drawScrambleRotate}
              onOpenDetails={openSolveDetails}
              findBests={findBests}
              onOpenPbCard={openSessionPbCard}
              solves={insightSolves}
              phases={phases ?? undefined}
              timerActive={timerActive}
              competition={competition ?? undefined}
              onSetPenalty={handleSetPenalty}
              onDelete={handleDelete}
              onDeleteMany={handleDeleteMany}
              onConfirmingChange={setSolvesConfirming}
              onSetComment={handleSetComment}
              onNotify={handleNotify}
            />
          </SidebarSplit>
          )}
          {phone && phonePane === 'solves' && insightSolves.length > 1 ? (
            <Card className="panel phone-trend" aria-label="Time Trend" data-testid="phone-time-trend">
              <TimeTrend
                solves={insightSolves}
                disabled={timerActive || insightsBehind}
                trimming={averageTrimming}
                scale={settings.timeTrendScale}
                cutoff={settings.timeTrendCutoff}
              />
            </Card>
          ) : null}
        </aside>
      </main>
  ) : view === 'training' ? (
    <Suspense fallback={<TrainingSkeleton data={trainingWorkspace ? training.state.data : savedTrainingData ?? training.state.data} category={training.state.category}
      workspace={trainingWorkspace} cstimerLayout={cstimerLayout} phone={phone} showFooter={settings.showTimerFooter} today={today} />}>
      {training.state.data && (!savedTrainingSession || !trainingWorkspace) ? (
        <TrainingHub key={`training-hub-${training.state.storeEpoch}`}
          data={training.controller.getSavedData() ?? training.state.data} controller={training.controller}
          hidden={trainingWorkspace} pendingSave={training.state.pendingSave}
          locked={trainingBusy}
          error={training.state.error} onOpenHistory={reviewId => setTrainingArchive({ reviewId })}
          onOpenAlgorithms={() => routeTo('analytics', 'algorithms')}
          cstimerLayout={cstimerLayout} phone={phone} showFooter={settings.showTimerFooter} today={today} />
      ) : null}
      {trainingWorkspace || !training.state.data ? (
        <TrainingPage controller={training.controller} state={training.state} timer={timer} sessionFlow
        settings={settings} onPress={timerPress} onCancel={handleCancel} onModalChange={setTrainingModalOpen} onNotify={handleNotify} onDeleteAttempt={handleDeleteTrainingAttempt} showUpcomingCase={trainingShowUpcomingCase}
        onRequestEnd={() => endTrainingSession('training')} lifecycleLocked={trainingLifecycleLocked}
        toastHostRef={setTrainingToastHost} cstimerLayout={cstimerLayout} bluetooth={bluetoothStage?.connected ? bluetoothStage : null}
        inspectionEnabled={trainingInspection} alert={timerAlert} />
      ) : null}
    </Suspense>
  ) : cstimerLayout ? (
    <div className="analytics-shell is-cstimer">{analyticsView}</div>
  ) : analyticsView

  return (
    <OpenAboutContext value={settingsLocked ? null : handleOpenAbout}>
    <SolveTagsContext value={solveTags}>
    <div
      className={appShellClassName}
      data-accent={settings.appearance.accent ? 'custom' : settings.accentColor}
      data-theme={resolvedTheme}
      data-ui-zoom={settings.uiZoomPercent}
      data-phone-pane={phone && view === 'timer' ? phonePane : undefined}
      style={appShellStyle}
    >
      {cstimerLayout || phoneLandscape ? null : <AppHeader
        phone={phone}
        sessionSlot={phoneSessionInHeader && view === 'timer' ? sessionPanel : null}
        inspectionEnabled={activeInspectionEnabled}
        blindTraining={settings.blindTraining}
        onOpenSettings={handleOpenSettings}
        onOpenAbout={handleOpenAbout}
        onOpenBackups={handleOpenHomeBackups}
        onOpenRecap={handleOpenRecap}
        onOpenBluetooth={handleOpenBluetooth}
        onOpenLocalMatch={handleOpenLocalMatch}
        recapReady={recapReady}
        bluetooth={bluetoothShortcut}
        backupState={{ connected: driveBackup.connected, backingUp: driveBackup.backingUp, percent: transferPercent(driveBackup.progress), reconnecting: driveBackup.reconnecting, error: Boolean(driveBackup.error || (driveBackup.remembered && !driveBackup.connected)), lastBackupAt: driveBackup.status.lastBackupAt }}
        settingsLocked={settingsLocked}
        storageOk={storageHealthy}
        view={view}
        onNavigate={handleNavigate}
        goals={goalsButton}
      />}

      {driveBackup.signInNotice ? <DriveSignInNotice {...driveBackup.signInNotice}
        onSignIn={driveBackup.signInNow} onDismiss={driveBackup.dismissSignInNotice} /> : null}
      <TrainingNotices
        view={view}
        state={training.state}
        controller={training.controller}
        savedSession={savedTrainingSession}
        reportRequired={Boolean(requiredReport)}
        timerActive={timerActive}
        endRequest={trainingEndRequest}
        onCancelEnd={() => setTrainingEndRequest(null)}
        onEndSession={endTrainingSession}
        onResumed={openTrainingHub}
      />
      {cstimerLayout ? (
        <div className="cstimer-shell" data-view={view}>
          <CsTimerDock
            logoKey={[activeSessionId, settings.logoSessionSingle, settings.logoSessionAverage, settings.logoSinglePB, settings.logoAveragePB, settings.logoScrambleCopied].join('-')}
            addToolRef={addToolRef}
            allToolsOpen={tools.allOpen}
            toolsDisabled={view !== 'timer'}
            settingsLocked={settingsLocked}
            storageOk={storageHealthy}
            backupLabel={driveBackup.reconnecting ? 'Reconnecting Google Drive' : driveBackup.backingUp ? backupProgressLabel(transferPercent(driveBackup.progress)) : driveBackup.error || (driveBackup.remembered && !driveBackup.connected) ? 'Backup needs attention' : driveBackup.connected ? 'Google Drive connected' : 'Google Drive not connected'}
            timerActive={timerActive}
            view={view}
            blindTraining={settings.blindTraining}
            onOpenSettings={handleOpenSettings}
            onOpenBackups={handleOpenHomeBackups}
            onOpenRecap={handleOpenRecap}
            onOpenBluetooth={handleOpenBluetooth}
            onOpenLocalMatch={handleOpenLocalMatch}
            recapReady={recapReady}
            bluetooth={bluetoothShortcut}
            onOpenAbout={handleOpenAbout}
            onAddToolPanel={tools.add}
            timeCuesIndicator={view === 'timer' ? timeCuesIndicator('is-dock') : null}
            onNavigate={handleNavigate}
            goals={goalsButton}
          />
          {viewContent}
        </div>
      ) : viewContent}
      {phone ? (
        <PhoneNav
          view={view}
          pane={phonePane}
          rail={phoneLandscape}
          locked={settingsLocked}
          blindTraining={settings.blindTraining}
          bluetooth={bluetoothShortcut}
          onNavigate={handlePhoneNavigate}
          onOpenSettings={handleOpenSettings}
          onOpenBluetooth={handleOpenBluetooth}
          onOpenLocalMatch={handleOpenLocalMatch}
        />
      ) : null}

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <SolveDetailsDialog
        solves={solves}
        index={detailIndex}
        size={solveDetails?.size ?? 1}
        mean={solveDetails?.mean}
        startWithReport={solveDetails?.report}
        onExportCsv={handleExportSolvesCsv}
        onOpenPbCard={detailBests.length ? () => openSessionPbCard(detailBests) : undefined}
        event={activeEvent}
        phases={phases ?? undefined}
        trimming={averageTrimming}
        precision={settings.statPrecision}
        drawScrambleMode={drawScrambleMode}
        drawScrambleRotate={drawScrambleRotate}
        onSetPenalty={setPenaltyWithUndo}
        onSetComment={handleSetComment}
        onDelete={handleDelete}
        onReplay={replayScramble}
        onNotify={handleNotify}
        notification={notifyInSolveDialog ? notification : null}
        onClose={() => setSolveDetails(null)}
      />
      {pbCard ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <PbCardDialog request={pbCard} onClose={() => setPbCard(null)} />
        </Suspense>
      ) : null}
      <QuickCommentDialog
        solve={quickCommentSolve}
        solveNumber={quickCommentIndex >= 0 ? solves.length - quickCommentIndex : 0}
        onSetComment={handleSetComment}
        onNotify={handleNotify}
        onClose={() => setQuickComment(null)}
      />
      <SettingsDialog
        open={settingsOpen}
        focusMultiplayerKey={focusMultiplayerKey}
        onOpenBlindSetup={() => {
          setSettingsOpen(false)
          setBlindSetupOpen(true)
        }}
        onReorderColumns={!timerActive && !(view === 'training' && trainingWorkspace) ? () => {
          setSettingsOpen(false)
          if (view !== 'timer') handleNavigate('timer')
          if (settings.timerLayout === 'cstimer' && !cstimerPanels.times) {
            const open = { ...cstimerPanels, times: true }
            setCsTimerPanels(open)
            saveCsTimerPanels(open)
          }
          setPhonePane('solves')
          setReorderingColumns(true)
        } : undefined}
        settings={settings}
        storageOk={storageHealthy}
        sessionCount={sessions.length}
        solveCount={totalSolveCount}
        drawScrambleMode={drawScrambleMode}
        onDrawScrambleModeChange={setDrawScrambleMode}
        drawScrambleRotate={drawScrambleRotate}
        onDrawScrambleRotateChange={setDrawScrambleRotate}
        onChange={updateSettings}
        bluetooth={{
          active: bluetoothInput,
          status: bluetoothTimer.status === 'connected' ? `${bluetoothTimer.name} is connected.`
            : bluetoothTimer.status === 'lost' ? `Lost ${bluetoothTimer.name}. Reconnecting…` : 'No timer is connected.',
          onChoose: chooseBluetoothInput,
        }}
        swipes={{
          enabled: swipesOn,
          onChange: on => {
            setSwipesOn(on)
            saveTimerSwipes(on)
          },
        }}
        tags={{ sessions, status: tagRename.status, onRename: tagRename.request }}
        backupContent={<Suspense fallback={<p role="status">Loading backup controls…</p>}>{localFiles}</Suspense>}
        backupBusy={localBackupBusy || driveBusy}
        closeLocked={localBackupBusy || (driveBusy && !driveBackup.backingUp)}
        onOpenOnboarding={onboardingActions.reopen}
        onRequestResetAllSolveData={removal.openResetAll}
        resetAllDisabledReason={removal.resetAllDisabledReason}
        onRequestDeleteAllSessions={removal.openDeleteAll}
        deleteAllSessionsDisabledReason={removal.deleteAllSessionsDisabledReason}
        onRequestResetAllSiteData={handleOpenSiteReset}
        trainingData={training.state.data}
        showUpcomingCase={trainingShowUpcomingCase}
        onShowUpcomingCaseChange={handleTrainingUpcomingCaseChange}
        onUpdateTrainingSettings={handleUpdateTrainingSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <BluetoothTimerDialog
        open={bluetoothDialogOpen}
        timer={bluetoothTimer}
        onClose={() => { setBluetoothPrompt(false); setBluetoothPanelOpen(false) }}
        onUseKeyboard={() => chooseBluetoothInput(false)}
      />

      <SoloTimerHandoffDialog
        open={soloHandoffOpen}
        timerName={bluetoothTimer.name}
        onTransfer={(seat) => {
          const device = bluetoothTimer.detachForMatch()
          setSoloHandoffOpen(false)
          if (device) setHandoffDevice({ seat, device })
          setLocalMatchOpen(true)
        }}
        onDisconnect={() => {
          bluetoothTimer.disconnect()
          setSoloHandoffOpen(false)
          setHandoffDevice(null)
          setLocalMatchOpen(true)
        }}
        onCancel={() => setSoloHandoffOpen(false)}
      />

      {localMatchOpen ? (
        <div className="mp-overlay-host">
          <Suspense fallback={<DialogLoadingFallback />}>
            <LocalMatchPage
              matchesData={matchesData}
              onMatchesChange={setMatchesData}
              settings={settings}
              onOpenKeyboardSettings={() => {
                setFocusMultiplayerKey((k) => k + 1)
                setSettingsOpen(true)
              }}
              onNotify={handleNotify}
              onExit={handleCloseLocalMatch}
              onMatchLockChange={setLocalMatchLocked}
              handoffDevice={handoffDevice}
              onHandoffConsumed={() => setHandoffDevice(null)}
            />
          </Suspense>
        </div>
      ) : null}

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />

      {recapOpen ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <WeeklyRecapDialog
            sessions={sessions}
            statistics={recapStatistics}
            precision={settings.statPrecision}
            onClose={() => setRecapOpen(false)}
          />
        </Suspense>
      ) : null}

      <SessionSettingsDialog
        open={sessionSettingsOpen}
        sessions={sessions}
        session={activeSession}
        effectiveInspectionEnabled={activeInspectionEnabled}
        inspectionSkipped={blindInspectionSkipped}
        canDelete={sessions.length > 1}
        onRenameSession={(id, name) => handleRenameSession(id, name)}
        onSetSessionEvent={(id, event) => handleSetSessionEvent(id, event)}
        onSetInspection={handleSetSessionInspection}
        onSetUnofficial={handleSetSessionUnofficial}
        onRequestClear={removal.requestClear}
        onRequestDelete={removal.requestDeleteSession}
        onRequestMerge={transfers.openMerge}
        onRequestSplit={transfers.openSplit}
        onRequestConvertToPractice={removal.requestConvertToPractice}
        onClose={() => setSessionSettingsOpen(false)}
      />

      <RoundSummaryDialog
        round={roundSummary}
        rounds={competition?.rounds ?? []}
        format={roundSummary && isCompetitionSession(activeSession)
          ? activeSession.competitionFormat
          : { type: 'ao', size: 5 }}
        precision={settings.statPrecision}
        onClose={() => setRoundSummary(null)}
      />

      {driveOpen && (
        <Suspense fallback={<DialogLoadingFallback />}>
          <FullDriveBackupDialog
            open
            transport={driveTransport}
            drive={driveBackup}
            onClose={handleCloseDrive}
            localBusy={localBackupBusy}
            mergeOnRestore={settings.experimentalBackupMerge}
            localContent={localFiles}
          />
        </Suspense>
      )}

      <ConfirmDialog
        open={confirmContent !== null}
        eyebrow={confirmContent?.eyebrow ?? ''}
        title={confirmContent?.title ?? ''}
        description={confirmContent?.description ?? null}
        details={confirmContent?.details}
        cancelLabel={confirmContent?.cancelLabel ?? 'Cancel'}
        confirmLabel={confirmContent?.confirmLabel ?? 'Confirm'}
        confirmVariant={confirmContent?.confirmVariant}
        holdToConfirm={confirmContent?.holdToConfirm}
        progress={pendingImport ? importProgress : null}
        onCancel={cancelConfirm}
        onConfirm={handleConfirm}
      />

      {transfers.mergeOpen ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <MergeSessionsDialog
            open
            sessions={syncSessionsData}
            initialTargetId={transfers.mergeInitialTargetId ?? undefined}
            onClose={transfers.closeMerge}
            onMerge={transfers.merge}
          />
        </Suspense>
      ) : null}

      {splitSource !== null ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <SplitSessionDialog
            open
            session={splitSource}
            sessions={sessions}
            onClose={transfers.closeSplit}
            onSplit={(name, solveIds, competitionFormat) =>
              transfers.split(splitSource.id, name, solveIds, competitionFormat)}
          />
        </Suspense>
      ) : null}

      {goalsOpen ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <GoalsDialog today={today} onClose={() => setGoalsOpen(false)} />
        </Suspense>
      ) : null}

      {editedGoal !== undefined ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <GoalDialog
            goal={editedGoal}
            goals={practiceGoals}
            defaultEvent={canHaveGoal(activeEvent) ? activeEvent : '333'}
            sessions={sessions}
            trimming={averageTrimming}
            onSave={goal => {
              updateSettings({ practiceGoals: saveGoal(practiceGoals, editedGoal, goal) })
              setShownGoal(goalKey(goal))
              setEditedGoal(undefined)
            }}
            onRemove={() => {
              updateSettings({ practiceGoals: removeGoal(practiceGoals, goalKey(editedGoal!)) })
              setEditedGoal(undefined)
            }}
            onClose={() => setEditedGoal(undefined)}
          />
        </Suspense>
      ) : null}

      <SessionSetupDialog
        open={createSessionOpen}
        sessions={sessions}
        defaultEvent={createSessionEvent ?? activeEvent}
        defaultInspectionEnabled={settings.inspectionEnabled}
        skipBlindInspection={settings.skipBlindInspection}
        onClose={() => {
          setCreateSessionOpen(false)
          setCreateSessionEvent(null)
        }}
        onCreate={(name, event, preferences, competitionFormat, unofficial, phases) =>
          Boolean(
            handleCreateSession(
              name,
              event,
              preferences,
              competitionFormat,
              unofficial,
              phases,
            ),
          )
        }
      />

      {blindSetupOpen ? <Suspense fallback={<DialogLoadingFallback />}>
        <BlindSetupDialog setup={settings.blind} onChange={setBlindSetup} onClose={() => setBlindSetupOpen(false)} />
      </Suspense> : null}

      {savedTrainingData && trainingArchive && !requiredReport ? <Suspense fallback={<DialogLoadingFallback />}>
        <TrainingArchive data={savedTrainingData} controller={training.controller} request={trainingArchive}
          pendingSave={training.state.pendingSave} error={training.state.error}
          canDelete={!training.state.needsContinuity && !timerActive} onClose={() => setTrainingArchive(null)} />
      </Suspense> : null}

      {savedTrainingData && (requiredReport || (trainingIdle && !trainingModalOpen && !settingsOpen && !trainingEndRequest)) ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          {requiredReport ? <TrainingLifecycleDialog key={requiredReport.id} reportId={requiredReport.id}
            controller={training.controller} data={savedTrainingData} pendingSave={training.state.pendingSave} error={training.state.error}
            onDone={() => training.controller.closeSessionReport(requiredReport.id, () => {
              const next = pendingTrainingDestination.current ?? requiredReport.lifecycle?.reportDestination ?? view
              pendingTrainingDestination.current = null
              routeTo(next)
            })} />
            : <TrainingLifecycleDialog controller={training.controller} data={savedTrainingData} pendingSave={training.state.pendingSave}
              error={training.state.error} onEnd={() => endTrainingSession('training')} />}
        </Suspense>
      ) : null}

      <SiteResetStatus reset={siteReset} />

      {!notifyInSolveDialog && (trainingToastHost ? createPortal(notification, trainingToastHost) : notification)}
    </div>
    </SolveTagsContext>
    </OpenAboutContext>
  )
}
