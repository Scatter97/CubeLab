import { Card } from '@/components/ui/elements'
import { Toggle } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import { DEFAULT_CUBE_SIZE } from './lib/practiceScramble'
import { STORED_DATA_CHANGED, exclusiveActivity, BUSY_MESSAGE } from './lib/repository/tabLocks'
import { useTabUpdates } from './hooks/useTabUpdates'
import type { SessionsSnapshot, SettingsSnapshot } from './lib/storage'
import type {
  OnboardingBootstrap,
  OnboardingDraft,
  OnboardingMode,
} from './lib/onboarding'
import {
  clearOnboardingDraft,
  markOnboardingDecision,
} from './lib/onboarding'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal, flushSync } from 'react-dom'
import { DriveSignInNotice } from './components/DriveSignInNotice'
import { AboutDialog } from './components/AboutDialog'
import { exportStoredBackup } from './lib/exportStoredBackup'
import { backupProgressLabel, transferPercent, type TransferProgress } from './lib/transferProgress'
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
import { ScramblePanel } from './components/ScramblePanel'
import { ToolPanel } from './components/ToolPanel'
import { AnalyticsSkeleton, TrainingSkeleton } from './components/ContentSkeletons'
import { useDrawScrambleMode } from './hooks/useDrawScrambleMode'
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
import { TimerAverages, type TimerAverage } from './components/TimerAverages'
import { TimerStage } from './components/TimerStage'
import { Toast } from './components/Toast'
import { useScramble } from './hooks/useScramble'
import { useScrambleSeed } from './hooks/useScrambleSeed'
import { useSessions } from './hooks/useSessions'
import { useSettings } from './hooks/useSettings'
import { ExperimentalUiProvider } from './hooks/useExperimentalUi'
import { useTheme } from './hooks/useTheme'
import { useToolPanels } from './hooks/useToolPanels'
import { readShowUpcomingCase, saveTrainingPresentation, TRAINING_UPCOMING_CASE_KEY } from './lib/training/statisticsPreferences'
import type { TrainingDomainSettings, TrainingSetId } from './lib/training/types'
import { useTraining } from './hooks/useTraining'
import { useLocalDeletions } from './hooks/useLocalDeletions'
import { useFullDriveBackup } from './hooks/useFullDriveBackup'
import { activeTrainingSession } from './lib/training/visits'
import { TrainingEndConfirmation } from './components/training/TrainingEndConfirmation'
import { downloadTrainingRecovery } from './components/training/downloadTrainingRecovery'
import type { TrainingArchiveRequest } from './components/training/TrainingArchive'
import { useTimer } from './hooks/useTimer'
import { useBluetoothTimer } from './hooks/useBluetoothTimer'
import { BluetoothTimerDialog } from './components/BluetoothTimerDialog'
import { bluetoothSupport } from './lib/bluetooth/support'
import { loadBluetoothInput, saveBluetoothInput } from './lib/bluetooth/inputMode'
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
import { useSolveBeeps } from './hooks/useSolveBeeps'
import { getMetronomePrefs } from './lib/metronome'
import {
  inspectionWarningEvents,
  playAlertSound,
  primeAlertAudio,
  vibrateAlert,
  type AlertTone,
} from './lib/alerts'
import {
  createBackup,
  type Backup,
} from './lib/backup'
import { preparePortableBackupExport } from './lib/portableBackup'
import { summarizeTrainingData } from './lib/training/backupSection'
import { closeApplicationRepository, getApplicationRepository } from './lib/repository/authority'
import { stageTrainingSnapshot } from './lib/training/storage'
import { getEventLabel, isUnscrambledEvent } from './lib/events'
import { formatSolveCount, formatStatValue, formatTime } from './lib/format'
import { countSolves, getSessionMergeError, getSessionSummary, appendSessionsInOrder, isUntouchedDefaultSession } from './lib/sessions'
import { recordMessages } from './lib/recordMessages'
import { calculateAverage, getSessionStats } from './lib/stats'
import {
  getCompetitionRounds,
  isCompetitionSession,
  type CompetitionRound,
} from './lib/competition'
import { createDriveTransport } from './lib/driveTransport'
import {
  beginSiteResetGate,
  createFailedSiteResetResult,
  createSiteResetRunId,
  isSiteResetInProgress,
  publishSiteResetSignal,
  resetSiteStorage,
  subscribeToSiteReset,
  waitForSyncIdle,
  type SiteResetSignal,
  type SiteResetStorageResult,
} from './lib/siteReset'
import { requestStoragePersistence } from './lib/storagePersistence'
import { loadLocalDeletionsChecked } from './lib/localDeletions'
import { isFullBackupBusy } from './lib/fullBackupDrive'
import {
  addPendingSolveRestore,
  applyPendingSolveRestores,
  createPendingSolveRestore,
  loadSolveRecoveryChecked,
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
  AlertChannel,
  CompetitionFormat,
  Penalty,
  PuzzleEvent,
  SessionPreferences,
  Session,
  SessionsData,
  Settings,
} from './types'
import type { TimerInput, TimerState } from './timer/machine'

interface ConfirmContent {
  eyebrow: string
  title: string
  description: ReactNode
  details?: ReactNode
  cancelLabel: string
  confirmLabel: string
  holdToConfirm?: boolean
  onConfirm: () => void
}

const TrainingPage = lazy(() => import('./components/TrainingPage'))
const TrainingHub = lazy(() => import('./components/training/TrainingHub'))
const TrainingLifecycleDialog = lazy(() => import('./components/training/TrainingLifecycleDialog'))
const TrainingArchive = lazy(() => import('./components/training/TrainingArchive'))
const AnalyticsPage = lazy(() => import('./components/AnalyticsPage'))
const AlgorithmsAnalytics = lazy(() => import('./components/training/AlgorithmsAnalytics'))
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
const SplitSessionDialog = lazy(() =>
  import('./components/SplitSessionDialog').then((module) => ({
    default: module.SplitSessionDialog,
  })),
)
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

function isTextEntryTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, textarea, [contenteditable="true"]') !== null
  )
}

/**
 * Disclosure summaries and custom combobox/listbox controls use Space to
 * activate their own UI, so they must not start or stop the timer. Native
 * selects, buttons and switches keep the established Space-for-timing boundary
 * because Enter/arrows still operate them and existing timer flows rely on a
 * focused session select not blocking timing.
 */
function isSpaceControlTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      'summary, [role="combobox"], [role="listbox"], [role="option"], [data-timer-space-ignore]',
    ) !== null
  )
}

/** A stop can land on several keys. None of them may start a comment. */
const COMMENT_FOCUS_DELAY_MS = 500

function isModifierKey(key: string): boolean {
  return (
    key === 'Shift' ||
    key === 'Control' ||
    key === 'Alt' ||
    key === 'Meta' ||
    key === 'CapsLock' ||
    key === 'NumLock' ||
    key === 'ScrollLock'
  )
}

function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return typeof (value as { then?: unknown } | null)?.then === 'function'
}

function whenSettled<T>(value: T | Promise<T>, handle: (value: T) => void): void {
  if (isPromise(value)) {
    void value.then(handle)
    return
  }
  handle(value)
}

function activeInspectionStartedAt(state: TimerState): number | null {
  if (state.status === 'inspection') return state.inspectionStartedAt
  if (state.status === 'holding' || state.status === 'ready') {
    return state.inspectionStartedAt
  }
  return null
}

interface TimerAlert {
  tone: AlertTone
  id: number
  message?: string
  visualTone?: AlertTone
}

function downloadFile(contents: BlobPart, fileName: string, type: string): void {
  const blob = new Blob([contents], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

const trainingDateFormatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const trainingCountFormatter = new Intl.NumberFormat('en-US')

function formatTrainingCount(count: number): string {
  return trainingCountFormatter.format(count)
}

function formatTrainingAttemptRange(first: number | null, last: number | null): string {
  if (first === null || last === null) return ''
  const from = trainingDateFormatter.format(new Date(first))
  const to = trainingDateFormatter.format(new Date(last))
  return from === to ? ` on ${from}` : ` from ${from} to ${to}`
}

export default function App({ initialSessions, initialSettings, initialOnboarding }: { initialSessions?: SessionsSnapshot; initialSettings?: SettingsSnapshot; initialOnboarding?: OnboardingBootstrap } = {}) {
  const [onboarding, setOnboarding] = useState<{
    mode: OnboardingMode
    draft?: OnboardingDraft
  } | null>(() =>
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
    setInspection,
    setUnofficial,
    deleteSolve,
    restoreSolve,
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
      renewals: Record<
        TrainingSetId,
        { renewalDays: number; renewalAttempts: number }
      >,
    ) => {
      return training.controller.updateGlobalSettings(domain, renewals)
    },
    [training.controller],
  )
  const [view, setView] = useState<AppView>(() => {
    try {
      const previous = sessionStorage.getItem('cubelab:view:v1')
      if (previous === 'training' || (previous === 'analytics' && activeTrainingSession(training.controller.getSavedData()))) return previous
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
  const [analyticsMode, setAnalyticsMode] = useState<'solves' | 'algorithms'>('solves')
  const [analyticsOpened, setAnalyticsOpened] = useState(() => ({ solves: view === 'analytics', algorithms: false }))
  const showAnalyticsMode = useCallback((mode: 'solves' | 'algorithms') => {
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

  const [clearOpen, setClearOpen] = useState(false)
  const [resetAllOpen, setResetAllOpen] = useState(false)
  const [deleteAllOpen, setDeleteAllOpen] = useState(false)
  const [driveOpen, setDriveOpen] = useState(false)
  const [localBackupBusy, setLocalBackupBusy] = useState(false)
  const backupFromHomeRef = useRef(false)
  const [sessionToDelete, setSessionToDelete] = useState<Session | null>(null)
  const [convertToPracticeOpen, setConvertToPracticeOpen] = useState(false)
  const [roundSummary, setRoundSummary] = useState<CompetitionRound | null>(null)
  const seenRoundCompletionRef = useRef(
    new Map<string, { id: string; complete: boolean }>(),
  )
  const [pendingImport, setPendingImport] = useState<Backup | null>(null)
  const [importProgress, setImportProgress] = useState<TransferProgress | null>(null)
  const [solveDetails, setSolveDetails] = useState<{
    sessionId: string
    id: string
    size: 1 | 5 | 12
  } | null>(null)
  const [quickComment, setQuickComment] = useState<{
    sessionId: string
    id: string
  } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [reorderingColumns, setReorderingColumns] = useState(false)
  const [siteResetOpen, setSiteResetOpen] = useState(false)
  const [siteResetPhase, setSiteResetPhase] = useState<
    'idle' | 'resetting' | 'failed'
  >('idle')
  const [siteResetResult, setSiteResetResult] =
    useState<SiteResetStorageResult | null>(null)
  const [remoteSiteReset, setRemoteSiteReset] = useState<
    'begin' | 'failed' | null
  >(null)
  const siteResetRunIdRef = useRef<string | null>(null)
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
  const tools = useToolPanels()
  const addToolRef = useRef<HTMLButtonElement>(null)
  const [drawScrambleMode, setDrawScrambleMode] = useDrawScrambleMode()
  const [sessionSettingsOpen, setSessionSettingsOpen] = useState(false)

  const [mergeSessionsOpen, setMergeSessionsOpen] = useState(false)
  const [mergeInitialTargetId, setMergeInitialTargetId] = useState<
    string | null
  >(null)
  const [mergeOpenedFromSettings, setMergeOpenedFromSettings] =
    useState(false)
  const [splitSessionId, setSplitSessionId] = useState<string | null>(null)
  const [createSessionOpen, setCreateSessionOpen] = useState(false)
  const createSessionOpenPrev = useRef(false)

  const [announcement, setAnnouncement] = useState('')
  const [timerAlert, setTimerAlert] = useState<TimerAlert | null>(null)
  const scrambleRef = useRef(scramble)
  const alertIdRef = useRef(0)
  const alertTimeoutRef = useRef<number | null>(null)
  const inspectionWarningRef = useRef<{
    startedAt: number | null
    warned: Record<'8s' | '12s', boolean>
  }>({
    startedAt: null,
    warned: { '8s': false, '12s': false },
  })

  useEffect(() => {
    scrambleRef.current = scramble
  }, [scramble])

  useEffect(
    () => () => {
      if (alertTimeoutRef.current !== null) {
        window.clearTimeout(alertTimeoutRef.current)
      }
    },
    [],
  )

  const triggerAlert = useCallback(
    (
      tone: AlertTone,
      channel: AlertChannel,
      volume: number,
      message?: string,
      forceVisual = false,
      visualTone?: AlertTone,
    ) => {
      if (channel !== 'off') {
        if (channel.includes('sound')) playAlertSound(tone, volume)
        if (channel.includes('haptic')) vibrateAlert(tone)
      }
      if (!forceVisual && !channel.includes('visual')) return

      alertIdRef.current += 1
      setTimerAlert({ tone, id: alertIdRef.current, message, visualTone })
      if (alertTimeoutRef.current !== null) {
        window.clearTimeout(alertTimeoutRef.current)
      }
      const duration = message ? 1_600 : tone === 'warning' ? 900 : 650
      alertTimeoutRef.current = window.setTimeout(
        () => setTimerAlert(null),
        duration,
      )
    },
    [],
  )

  // Only newly timed solves can trigger a logo record. Imports, edits and
  // session changes also refresh the statistics but never set this marker.
  const pendingRecord = useRef<string | null>(null)
  const handleSolve = useCallback(
    (completion: { rawMs: number; penalty: Penalty }, typedScramble?: string) => {
      // A typed entry passes the scramble of the render it was confirmed in.
      // It can be recorded from a child effect, before the ref is refreshed.
      const activeScramble = typedScramble ?? scrambleRef.current
      if (!activeScramble) return

      const recorded = addSolve(
        {
          rawMs: completion.rawMs,
          penalty: completion.penalty,
          scramble: activeScramble,
        },
        activeEvent,
      )

      pendingRecord.current = settings.timerLayout === 'cstimer' && !phone ? recorded.id : null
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

  const activeInspectionEnabled =
    activeSession.inspectionEnabled ??
    activeSession.preferences?.inspectionEnabled ??
    settings.inspectionEnabled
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
  }), [activeEvent, activeInspectionEnabled, activeSession.id, activeSession.name, onboarding, settings, shellAlignment, shellDecimalSmall])
  useEffect(() => writeStartupShellHint(startupShellHint), [startupShellHint])

  // Add solves by → Bluetooth timer. Browsers forget the timer on each load and
  // only show their list after a click or key press, so a window asks for one.
  const [bluetoothInput, setBluetoothInput] = useState(loadBluetoothInput)
  const [bluetoothPrompt, setBluetoothPrompt] = useState(() => bluetoothInput && onboarding === null)

  const timer = useTimer({
    inspectionEnabled: view === 'training' ? false : activeInspectionEnabled,
    holdDurationMs: view === 'training' ? settings.holdDurationMs : effectiveSettings.holdDurationMs,
    onStart: view === 'training' ? training.controller.beginAttempt : undefined,
    onExternalRefused: () => bluetoothTimer.refused(),
    onSolve: (completion) => {
      if (view === 'training') {
        const outcome = training.controller.completeAttempt(completion.rawMs)
        const announce = (value: typeof outcome extends Promise<infer R> ? R : typeof outcome) => {
          setAnnouncement(value === 'sample' ? `Sample ${formatTime(completion.rawMs, settings.useMilliseconds)}. Review to keep or retry.`
            : value === 'saved' ? `Attempt recorded. ${formatTime(completion.rawMs, settings.useMilliseconds)}.` : '')
        }
        whenSettled(outcome, announce)
      } else handleSolve(completion)
    },
  })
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
    (message: string) => {
      if (onboardingRef.current) return
      showToast({ message })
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

  useEffect(() => {
    return subscribeToSiteReset((signal) => {
      // Ignore our own broadcast; the initiating tab handles its phases
      // directly and must be able to show retry/failure UI.
      if (signal.runId === siteResetRunIdRef.current) return
      if (signal.phase === 'begin') {
        // Another tab owns the reset. Stop this tab's writes and Drive access
        // before that tab clears shared storage. Gate first: persisting the
        // disabled preference must not recreate a CubeLab key after the owner
        // has already cleared storage.
        beginSiteResetGate()
        closeApplicationRepository()
        driveTransport?.blockForReset?.()
        setRemoteSiteReset('begin')
        return
      }
      if (signal.phase === 'failed') {
        // Keep this tab gated and hold its stale in-memory collections. The
        // initiating tab retains the retry UI; reloading here would clear the
        // gate and risk writing a partial state back over the reset.
        setRemoteSiteReset('failed')
        return
      }
      // Complete or explicitly abandoned: reload so this document cannot
      // retain stale in-memory collections and write them back over the
      // reset storage.
      window.location.reload()
    })
  }, [driveTransport])

  const commitDurableReplacement = useDurableReplacement({
    timerStatusRef,
    stageSessions,
    stageSettings,
    replaceSessions,
    replaceSettings,
    stageTraining: (data) => {
      const repository = getApplicationRepository()
      if (repository) return repository.stageTraining(data)
      return stageTrainingSnapshot(data)
    },
    replaceTraining: (data, raw) => {
      training.controller.adoptSavedTraining(data, raw)
    },
    onCollectionReplaced: deletions.noteReplacedCollection,
    trainingBlockedReason: trainingImportBlockedReason,
    onNotify: handleNotify,
  })

  const finishOnboardingOverlay = useCallback(
    (mode: OnboardingMode) => {
      setOnboarding(null)
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          const target =
            mode === 'reopen'
              ? document.querySelector<HTMLElement>(
                  '[data-testid="settings-button"]',
                )
              : document.querySelector<HTMLElement>(
                  '[data-testid="timer-surface"]',
                )
          ;(target ??
            document.querySelector<HTMLElement>(
              '[data-testid="settings-button"]',
            ))?.focus()
        }, 0)
      })
    },
    [],
  )

  const handleOnboardingSkip = useCallback(() => {
    const mode = onboardingRef.current?.mode ?? 'first-run'
    if (mode === 'first-run') {
      markOnboardingDecision('skipped')
    } else {
      clearOnboardingDraft()
    }
    finishOnboardingOverlay(mode)
  }, [finishOnboardingOverlay])

  const handleOnboardingClose = useCallback(() => {
    const mode = onboardingRef.current?.mode ?? 'reopen'
    if (mode === 'reopen') clearOnboardingDraft()
    finishOnboardingOverlay(mode)
  }, [finishOnboardingOverlay])

  const handleOnboardingFinish = useCallback(() => {
    finishOnboardingOverlay(onboardingRef.current?.mode ?? 'first-run')
  }, [finishOnboardingOverlay])

  const handleOnboardingMarkComplete = useCallback(() => {
    markOnboardingDecision('completed')
    void requestStoragePersistence().catch(() => undefined)
  }, [])

  const handleOpenOnboardingFromSettings = useCallback(() => {
    if (timerStatusRef.current !== 'idle') return
    setSettingsOpen(false)
    setOnboarding({ mode: 'reopen' })
  }, [])

  const handleOnboardingCommitSetup = useCallback(
    async (nextSessions: SessionsData, nextSettings: Settings) => {
      return commitDurableReplacement({
        kind: 'additive-import',
        sessionsData: nextSessions,
        settingsData: nextSettings,
        successMessage: 'Setup saved',
        failurePrefix: 'Setup could not be saved',
        onSuccess: () => {},
      })
    },
    [commitDurableReplacement],
  )

  const handleOnboardingImportBackup = useCallback(
    async (
      backup: Backup,
    ): Promise<
      { ok: true; importedSessionIds: string[] } | { ok: false; error: string }
    > => {
      const imported = backup.sessions.sessions
      if (imported.length === 0) {
        return { ok: false, error: 'No csTimer sessions were found.' }
      }
      const keptSessions = syncSessionsData.sessions.filter(
        (session) => !isUntouchedDefaultSession(session),
      )
      const base: SessionsData = {
        activeSessionId: imported[0]!.id,
        sessions: [...keptSessions],
        ...(syncSessionsData.sessionOrder
          ? { sessionOrder: syncSessionsData.sessionOrder }
          : {}),
        ...(syncSessionsData.sessionTransfers
          ? { sessionTransfers: syncSessionsData.sessionTransfers }
          : {}),
      }
      const merged = appendSessionsInOrder(
        base,
        imported,
        undefined,
        'onboarding-import',
      )
      const activeSessionId = merged.sessions.some(
        (session) => session.id === imported[0]!.id,
      )
        ? imported[0]!.id
        : merged.sessions[0]?.id
      if (!activeSessionId) {
        return {
          ok: false,
          error: 'The csTimer import could not determine an active session.',
        }
      }
      const nextSessions = { ...merged, activeSessionId }
      const committed = await commitDurableReplacement({
        kind: 'additive-import',
        sessionsData: nextSessions,
        successMessage: 'csTimer sessions imported',
        failurePrefix: 'csTimer import blocked',
        onSuccess: () => {},
      })
      if (!committed) {
        return {
          ok: false,
          error: 'The csTimer import could not be saved. Nothing was imported.',
        }
      }
      return {
        ok: true,
        importedSessionIds: imported.map((session) => session.id),
      }
    },
    [commitDurableReplacement, syncSessionsData],
  )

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

  useEffect(() => {
    const startedAt = activeInspectionStartedAt(timer.state)
    if (startedAt === null) {
      inspectionWarningRef.current = {
        startedAt: null,
        warned: { '8s': false, '12s': false },
      }
      return
    }

    if (inspectionWarningRef.current.startedAt !== startedAt) {
      inspectionWarningRef.current = {
        startedAt,
        warned: { '8s': false, '12s': false },
      }
    }

    const elapsedMs = timer.inspectionElapsedMs ?? 0
    const events = inspectionWarningEvents(
      effectiveSettings.inspectionCountDirection,
      effectiveSettings.inspectionWarning8s,
      effectiveSettings.inspectionWarning12s,
    )

    for (const event of events) {
      if (
        inspectionWarningRef.current.warned[event.key] ||
        elapsedMs < event.elapsedMs
      ) {
        continue
      }

      inspectionWarningRef.current.warned[event.key] = true
      setAnnouncement(event.label)
      triggerAlert(
        'warning',
        settings.alertChannel,
        settings.alertVolume,
        undefined,
        true,
        event.key === '12s' ? 'danger' : 'warning',
      )
    }
  }, [
    settings.alertChannel,
    settings.alertVolume,
    effectiveSettings.inspectionCountDirection,
    effectiveSettings.inspectionWarning8s,
    effectiveSettings.inspectionWarning12s,
    timer.inspectionElapsedMs,
    timer.state,
    triggerAlert,
  ])

  const timerActive = timer.state.status !== 'idle'
  // Typed entry replaces the Timer view's timer. Training always uses the
  // timer, and a solve that is somehow in flight keeps its timer to the end.
  const typedEntry = view === 'timer' && settings.solveEntryMode === 'typing' && !timerActive
  const timeEntryRef = useRef<HTMLInputElement | null>(null)
  const confirmCommentRef = useRef<HTMLTextAreaElement | null>(null)
  const idleSinceRef = useRef(-Infinity)
  const wasTimerActiveRef = useRef(false)
  useEffect(() => {
    if (wasTimerActiveRef.current && !timerActive) {
      idleSinceRef.current = performance.now()
    }
    wasTimerActiveRef.current = timerActive
  }, [timerActive])
  const splitSessionSource = splitSessionId
    ? sessions.find((session) => session.id === splitSessionId) ?? null
    : null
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
    if (!timerActive) setSolveDetails({ sessionId: activeSession.id, id, size })
  }, [activeSession.id, timerActive])
  const modalOpen =
    bluetoothPrompt ||
    solveDetails !== null ||
    quickComment !== null ||
    trainingArchive !== null ||
    trainingLifecycleLocked ||
    trainingModalOpen ||
    onboarding !== null ||
    settingsOpen ||
    aboutOpen ||
    reorderingColumns ||
    sessionSettingsOpen ||
    clearOpen ||
    resetAllOpen ||
    deleteAllOpen ||
    sessionToDelete !== null ||
    convertToPracticeOpen ||
    roundSummary !== null ||
    pendingImport !== null ||
    driveOpen ||
    mergeSessionsOpen ||
    splitSessionSource !== null ||
    createSessionOpen ||
    siteResetOpen ||
    siteResetPhase === 'resetting' ||
    siteResetPhase === 'failed' ||
    remoteSiteReset !== null
  const cancelTimerBase = timer.cancel
  const timerCancel = useCallback(() => {
    // Escape cancels a hold/inspection, never a running solve. The machine
    // ignores cancel while running, so clear only the Training attempt context
    // when the timer is not running; otherwise the stop would lose its attempt.
    const running = timerStatusRef.current === 'running'
    if (cancelTimerBase()) advanceScramble()
    if (!running) training.controller.cancelAttempt()
  }, [advanceScramble, cancelTimerBase, training.controller])
  const timerPressBase = timer.press
  const bluetoothConnected = useRef(false)
  const askForBluetooth = useRef(() => {})
  const bluetoothTap = useRef(false)
  const timerPress = useCallback(
    (input: TimerInput) => {
      const at = performance.now()
      if (bluetoothInput && view === 'timer') {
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
        getMetronomePrefs().beepEnabled
      ) {
        primeAlertAudio()
      }
      timerPressBase(input, at)
    },
    [activeInspectionEnabled, bluetoothInput, settings.alertChannel, timerPressBase, view],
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
  const bluetoothStage = bluetoothInput
    ? { connected: bluetoothTimer.status === 'connected', hands: bluetoothTimer.hands } : null
  const chooseBluetoothInput = (on: boolean) => {
    setBluetoothInput(on)
    saveBluetoothInput(on)
    if (on) {
      setSettingsOpen(false)
      askForBluetooth.current()
    } else {
      setBluetoothPrompt(false)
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
  const previousStats = useRef({ sessionId: activeSessionId, stats })
  useEffect(() => {
    if (insightSolves !== solves) return
    const previous = previousStats.current
    previousStats.current = { sessionId: activeSessionId, stats }
    const id = pendingRecord.current
    pendingRecord.current = null
    if (!id || id !== solves[0]?.id || previous.sessionId !== activeSessionId || view !== 'timer') return
    const hints = recordMessages(previous.stats, stats, activeSession, sessions, settings)
    for (const hint of hints) publishLogoHint(hint)
  }, [activeSession, activeSessionId, insightSolves, sessions, solves, stats, settings, view])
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
  const timerAverages = useMemo<TimerAverage[]>(() => [
    ...(showAo5 ? [{ label: 'ao5' as const, value: formatStatValue(latestAo5, settings.statPrecision) }] : []),
    ...(showAo12 ? [{ label: 'ao12' as const, value: formatStatValue(latestAo12, settings.statPrecision) }] : []),
  ], [latestAo12, latestAo5, settings.statPrecision, showAo12, showAo5])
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

  const routeTo = useCallback((next: AppView, analyticsTarget: 'solves' | 'algorithms' = 'solves') => {
    setTrainingArchive(null)
    if (next === 'analytics') showAnalyticsMode(analyticsTarget)
    try {
      if (!isSiteResetInProgress()) {
        sessionStorage.setItem('cubelab:view:v1', next)
      }
    } catch { /* device-local presentation only */ }
    setView(next)
  }, [showAnalyticsMode])

  const endTrainingSession = (destination: AppView) => {
    if (timerActive) return
    setTrainingEndRequest(null)
    training.controller.endSession({ destination, onEmpty: () => routeTo(destination) })
  }

  const handleNavigate = useCallback(
    (next: AppView, anchor?: HTMLButtonElement) => {
      if (timer.state.status !== 'idle') return
      if (requiredReport || trainingIdle) return
      if (view === 'training' && next !== 'training' && trainingWorkspace) {
        if (savedTrainingSession || training.state.pendingSave) {
          if (anchor && !training.state.pendingSave) setTrainingEndRequest({ anchor, destination: next })
          return
        }
        training.controller.cancelCalibration()
      }
      setTrainingEndRequest(null)
      routeTo(next)
    },
    [timer.state.status, view, training.controller, training.state.pendingSave, trainingWorkspace, savedTrainingSession, requiredReport, trainingIdle, routeTo],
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

  const handleSetPenalty = useCallback(
    (id: string, penalty: Penalty) => {
      whenSettled(setPenalty(id, penalty), (saved) => {
        if (saved) return
        showToast({
          message:
            'The result change was not saved. Try again when browser storage is available.',
        })
      })
    },
    [setPenalty, showToast],
  )

  const handleSetComment = useCallback(
    (id: string, comment: string) => setComment(id, comment),
    [setComment],
  )

  const handleSetSessionInspection = useCallback(
    (enabled: boolean | undefined) => {
      if (timer.state.status !== 'idle') return
      setInspection(activeSession.id, enabled)
    },
    [activeSession.id, setInspection, timer.state.status],
  )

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
        onAction: () => {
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
        },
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
    ],
  )

  const requestClear = useCallback(() => {
    if (timer.state.status === 'idle' && solves.length > 0) {
      setClearOpen(true)
    }
  }, [solves.length, timer.state.status])

  const confirmClear = useCallback(() => exclusiveActivity(async () => {
    const removed = activeSession.solves.map((solve) => ({
      id: solve.id,
      sessionId: activeSession.id,
    }))
    if (removed.length === 0) {
      setClearOpen(false)
      setSessionSettingsOpen(false)
      return
    }
    // One checked batch write is the deletion-intent boundary. If it fails,
    // leave the collection and every solve untouched.
    if (!deletions.recordSolveDeletions(removed)) {
      showToast({
        message:
          'Session clear blocked: deletion records could not be saved. Nothing was removed.',
      })
      return
    }
    // The deletion intent is durable now. Do not publish or announce an empty
    // collection unless that collection also reached storage.
    await Promise.resolve(clearSolves()).then((cleared) => {
      setClearOpen(false)
      setSessionSettingsOpen(false)
      if (!cleared) {
        showToast({
          message:
            'Session clear could not be saved. Deletion records are saved; retry after storage recovers.',
        })
        return
      }
      showToast({ message: 'Session cleared' })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [
    activeSession.id,
    activeSession.solves,
    clearSolves,
    showToast,
    deletions,
  ])

  const resetAllDisabledReason = useMemo(() => {
    if (!storageHealthy) {
      return 'Reset is blocked because browser storage is unavailable. Start a backup first or restore storage access.'
    }
    if (timer.state.status !== 'idle') {
      return 'Reset is blocked while the timer is active. Finish or cancel the current attempt first.'
    }
    return null
  }, [storageHealthy, timer.state.status])

  const deleteAllSessionsDisabledReason = useMemo(() => {
    if (!storageHealthy) {
      return 'Deleting all sessions is blocked because browser storage is unavailable. Start a backup first or restore storage access.'
    }
    if (timer.state.status !== 'idle') {
      return 'Deleting all sessions is blocked while the timer is active. Finish or cancel the current attempt first.'
    }
    return null
  }, [storageHealthy, timer.state.status])

  const handleOpenResetAll = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setSettingsOpen(false)
    setResetAllOpen(true)
  }, [timer.state.status])

  const confirmResetAll = useCallback(() => exclusiveActivity(async () => {
    if (timer.state.status !== 'idle') {
      setResetAllOpen(false)
      showToast({
        message: 'Reset blocked: finish or cancel the current timer attempt first.',
      })
      return
    }
    if (!storageHealthy) {
      setResetAllOpen(false)
      showToast({
        message:
          'Reset blocked: browser storage is unavailable, so deletion records cannot be saved safely.',
      })
      return
    }
    const removed = sessions.flatMap((session) =>
      session.solves.map((solve) => ({
        id: solve.id,
        sessionId: session.id,
      })),
    )
    if (removed.length === 0) {
      setResetAllOpen(false)
      return
    }

    // Delete intent becomes durable before solve data is cleared. Even if the
    // app closes immediately, a later merge cannot resurrect these solves.
    if (!deletions.recordSolveDeletions(removed)) {
      setResetAllOpen(false)
      showToast({
        message:
          'Reset blocked: deletion records could not be saved. No solves were removed.',
      })
      return
    }

    await Promise.resolve(resetAllSolveData()).then((result) => {
    setResetAllOpen(false)
    if (!result.ok) {
      const revoked = deletions.restoreDeletions(
        removed.map(({ id }) => ({ kind: 'solve' as const, id })),
      )
      showToast({
        message: revoked
          ? 'Solve data could not be saved after the reset. Nothing was removed; retry after storage recovers.'
          : 'Solve data could not be saved and the deletion records could not be revoked. Retry after storage recovers.',
      })
      return
    }

    showToast({ message: 'All solves reset locally.' })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [
    deletions,
    resetAllSolveData,
    sessions,
    showToast,
    storageHealthy,
    timer.state.status,
  ])

  const siteResetRunningRef = useRef(false)

  const handleOpenSiteReset = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setSettingsOpen(false)
    setSiteResetOpen(true)
  }, [timer.state.status])

  const runSiteReset = useCallback(async () => {
    if (siteResetRunningRef.current) return
    siteResetRunningRef.current = true
    setSiteResetOpen(false)
    setSiteResetResult(null)
    setSiteResetPhase('resetting')

    const runId = createSiteResetRunId()
    siteResetRunIdRef.current = runId
    const signal = (
      phase: SiteResetSignal['phase'],
    ): SiteResetSignal => ({
      type: 'cubelab-site-reset',
      phase,
      runId,
      at: Date.now(),
    })

    beginSiteResetGate()
    publishSiteResetSignal(signal('begin'))
    driveTransport?.blockForReset?.()

    // Give other tabs a turn to receive the begin signal, gate their writes,
    // and block Drive access before shared storage is cleared. Other tabs must not
    // write stale data between the clear and reload.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 100))

    // Let any run that was already in flight abort and settle before local
    // storage is cleared. If it cannot stop, keep the data and fail closed.
    const backupStopped = await waitForSyncIdle(() => isFullBackupBusy())
    if (!backupStopped) {
      siteResetRunningRef.current = false
      publishSiteResetSignal(signal('failed'))
      setSiteResetResult(
        createFailedSiteResetResult(
          'A Google Drive backup did not stop. Nothing was cleared. Wait for it to finish, then retry.',
        ),
      )
      setSiteResetPhase('failed')
      return
    }

    const result = await resetSiteStorage()
    if (!result.ok) {
      siteResetRunningRef.current = false
      publishSiteResetSignal(signal('failed'))
      setSiteResetResult(result)
      setSiteResetPhase('failed')
      return
    }

    publishSiteResetSignal(signal('complete'))
    // Give BroadcastChannel a turn to notify other tabs before this document
    // reloads. The write gate remains active for every intervening task.
    window.setTimeout(() => window.location.reload(), 50)
  }, [driveTransport])

  const confirmSiteReset = useCallback(() => {
    void exclusiveActivity(runSiteReset, () => { showToast({ message: BUSY_MESSAGE }) })
  }, [runSiteReset, showToast])

  const retrySiteReset = useCallback(() => {
    void exclusiveActivity(runSiteReset, () => { showToast({ message: BUSY_MESSAGE }) })
  }, [runSiteReset, showToast])

  const abandonSiteReset = useCallback(() => {
    // The user explicitly chose to leave a partial reset. Tell gated tabs to
    // reload too, otherwise they would stay locked with no retry UI.
    publishSiteResetSignal({
      type: 'cubelab-site-reset',
      phase: 'abandoned',
      runId: siteResetRunIdRef.current ?? createSiteResetRunId(),
      at: Date.now(),
    })
    window.setTimeout(() => window.location.reload(), 50)
  }, [])

  const handleOpenDeleteAllSessions = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setSettingsOpen(false)
    setDeleteAllOpen(true)
  }, [timer.state.status])

  const confirmDeleteAllSessions = useCallback(() => exclusiveActivity(async () => {
    if (timer.state.status !== 'idle') {
      setDeleteAllOpen(false)
      showToast({
        message:
          'Delete all sessions blocked: finish or cancel the current timer attempt first.',
      })
      return
    }
    if (!storageHealthy) {
      setDeleteAllOpen(false)
      showToast({
        message:
          'Delete all sessions blocked: browser storage is unavailable, so deletion records cannot be saved safely.',
      })
      return
    }
    if (!deletions.recordAllSessionDeletions(sessions)) {
      setDeleteAllOpen(false)
      showToast({
        message:
          'Delete all sessions blocked: deletion records could not be saved. Nothing was removed.',
      })
      return
    }

    await Promise.resolve(deleteAllSessions()).then((deleted) => {
    if (!deleted) {
      setDeleteAllOpen(false)
      const revoked = deletions.restoreDeletions(
        sessions.map((session) => ({
          kind: 'session' as const,
          id: session.id,
          knownSolveIds: session.solves.map((solve) => solve.id),
        })),
      )
      showToast({
        message: revoked
          ? 'Sessions could not be saved after deletion. Nothing was removed; retry after storage recovers.'
          : 'Sessions could not be saved and the deletion records could not be revoked. Retry after storage recovers.',
      })
      return
    }

    setDeleteAllOpen(false)
    setSessionSettingsOpen(false)
    showToast({ message: 'All sessions deleted locally. Session 1 is ready.' })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [
    deleteAllSessions,
    deletions,
    sessions,
    showToast,
    storageHealthy,
    timer.state.status,
  ])

  const handleCreateSession = useCallback(
    (
      name: string,
      event?: PuzzleEvent,
      preferences?: SessionPreferences,
      competitionFormat?: CompetitionFormat,
      unofficial?: boolean,
    ): boolean => {
      if (timer.state.status !== 'idle') return false
      const id = createSession(
        name,
        preferences?.inspectionEnabled ?? activeInspectionEnabled,
        event,
        preferences,
        competitionFormat,
        unofficial,
      )
      if (id) {
        selectSession(id)
      }
      return Boolean(id)
    },
    [
      activeInspectionEnabled,
      createSession,
      selectSession,
      timer.state.status,
    ],
  )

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

  const requestDeleteSession = useCallback(() => {
    if (timer.state.status !== 'idle' || sessions.length <= 1) return
    setSessionToDelete(activeSession)
  }, [activeSession, sessions.length, timer.state.status])

  const requestConvertToPractice = useCallback(() => {
    if (timer.state.status !== 'idle' || !isCompetitionSession(activeSession)) return
    setSessionSettingsOpen(false)
    setConvertToPracticeOpen(true)
  }, [activeSession, timer.state.status])

  const confirmConvertToPractice = useCallback(() => {
    setConvertToPracticeOpen(false)
    if (!isCompetitionSession(activeSession)) return
    whenSettled(convertSessionToPractice(activeSession.id), (converted) => {
      if (!converted) {
        showToast({
          message:
            'Conversion could not be saved. The session is still a competition.',
        })
        return
      }
      showToast({
        message: `Converted “${activeSession.name}” to practice. Rounds were flattened.`,
      })
    })
  }, [activeSession, convertSessionToPractice, showToast])

  const confirmDeleteSession = useCallback(() => exclusiveActivity(async () => {
    if (!sessionToDelete) return
    if (!deletions.recordSessionDeletion(sessionToDelete)) {
      setSessionToDelete(null)
      setSessionSettingsOpen(false)
      showToast({
        message:
          'Session deletion blocked: deletion records could not be saved. Nothing was removed.',
      })
      return
    }
    const sessionId = sessionToDelete.id
    const solveIds = sessionToDelete.solves.map((solve) => solve.id)
    await Promise.resolve(deleteSession(sessionId)).then((deleted) => {
    setSessionToDelete(null)
    setSessionSettingsOpen(false)
    if (deleted) {
      showToast({ message: 'Session deleted' })
      return
    }
    // The collection write failed. Revoke the durable deletion intent written
    // above so a later sync cannot delete a session the UI kept.
    const revoked = deletions.restoreDeletion(
      'session',
      sessionId,
      solveIds,
    )
    showToast({
      message: revoked
        ? 'Session deletion failed. Nothing was removed.'
        : 'Session deletion failed and its deletion record could not be revoked. Retry after storage recovers.',
    })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [deleteSession, deletions, sessionToDelete, showToast])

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
    localBackupBusy, pendingImport, timerStatusRef,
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
      setTrainingShowUpcomingCase(readShowUpcomingCase())
    },
    onNotify: handleNotify,
  })

  const handleExport = useCallback(async (): Promise<
    { ok: true } | { ok: false; error: string }
  > => {
    if (timer.state.status !== 'idle') {
      return {
        ok: false,
        error: 'Wait for the timer to return to idle before exporting.',
      }
    }

    try {
      const trainingSnapshot = training.controller.getBackupSnapshot()
      if (trainingSnapshot.status === 'blocked') {
        return {
          ok: false,
          error: `Backup not exported: ${trainingSnapshot.reason}`,
        }
      }

      const localData = {
        activeSessionId,
        sessions,
        ...(customEvents.length > 0 ? { customEvents } : {}),
        ...(sessionOrder ? { sessionOrder } : {}),
        ...(sessionTransfers ? { sessionTransfers } : {}),
      }
      const pendingRecovery = loadSolveRecoveryChecked()
      if (!pendingRecovery.ok) {
        return {
          ok: false,
          error: `Backup not exported: ${pendingRecovery.message}`,
        }
      }
      let exportData = localData
      if (pendingRecovery.data.operations.length > 0) {
        const deletionRead = loadLocalDeletionsChecked()
        if (!deletionRead.ok) {
          return {
            ok: false,
            error: `Backup not exported: ${deletionRead.message}`,
          }
        }
        const materialized = applyPendingSolveRestores({
          data: localData,
          tombstones: deletionRead.data.tombstones,
          operations: pendingRecovery.data.operations,
        })
        if (materialized.remaining.length > 0) {
          return {
            ok: false,
            error:
              'Backup not exported: a pending Undo could not be materialized safely.',
          }
        }
        exportData = materialized.data
      }
      const trainingData = trainingSnapshot.status === 'ready' ? trainingSnapshot.data : undefined
      const serialized = (exportData === localData
        ? await exportStoredBackup({ sessions: exportData, settings, training: trainingData })
        : null) ?? await preparePortableBackupExport(createBackup(exportData, settings, new Date(), trainingData))
      if (!serialized.ok) {
        return { ok: false, error: `Backup not exported: ${serialized.error}` }
      }
      downloadFile(
        serialized.bytes as BlobPart,
        serialized.fileName,
        serialized.compressed ? 'application/gzip' : 'application/json',
      )
      setSettingsOpen(false)
      const trainingLabel =
        trainingSnapshot.status === 'ready' ? ' with Training history' : ''
      const formatLabel = serialized.compressed
        ? ' as a compressed .json.gz file'
        : serialized.compact
          ? ' in compact form to stay under the size limit'
          : ''
      showToast({ message: `Backup exported${trainingLabel}${formatLabel}` })
      restoreHeaderSettingsFocus()
      return { ok: true }
    } catch {
      return {
        ok: false,
        error: 'Backup not exported: the backup could not be built safely.',
      }
    }
  }, [activeSessionId, sessions, customEvents, sessionOrder, sessionTransfers, settings, showToast, timer.state.status, restoreHeaderSettingsFocus, training.controller])

  const handleImportRequested = useCallback((backup: Backup) => {
    setSettingsOpen(false)
    setDriveOpen(false)
    setPendingImport(backup)
  }, [])

  const confirmImport = useCallback(async () => {
    if (!pendingImport) return
    const onProgress = (loaded: number) => setImportProgress({ step: 'replace', loaded, total: 1 })
    onProgress(0)
    try {

    if (pendingImport.importMode === 'add') {
      const imported = pendingImport.sessions.sessions
      const merged = appendSessionsInOrder(
        {
          activeSessionId: activeSessionId ?? imported[0]?.id ?? '',
          sessions: [...sessions],
          ...(syncSessionsData.sessionOrder
            ? { sessionOrder: syncSessionsData.sessionOrder }
            : {}),
          ...(syncSessionsData.sessionTransfers
            ? { sessionTransfers: syncSessionsData.sessionTransfers }
            : {}),
        },
        imported,
        undefined,
        'local-import',
      )
      await commitDurableReplacement({
        kind: 'additive-import',
        onProgress,
        sessionsData: merged,
        successMessage: 'Backup imported',
        failurePrefix: 'Backup import blocked',
        onSuccess: () => {
          setPendingImport(null)
          restoreHeaderSettingsFocus()
        },
      })
      return
    }

    await commitDurableReplacement({
      kind: 'native-import',
      onProgress,
      sessionsData: pendingImport.sessions,
      settingsData: pendingImport.settings,
      clearLocalDeletions: true,
      trainingData: pendingImport.training?.data,
      ...(pendingImport.training ? { clearTrainingDeletions: true } : {}),
      successMessage: 'Backup imported',
      failurePrefix: 'Backup import blocked',
      onSuccess: () => {
        setPendingImport(null)
        restoreHeaderSettingsFocus()
      },
    })
    } finally {
      setImportProgress(null)
    }
  }, [
    commitDurableReplacement,
    pendingImport,
    activeSessionId,
    sessions,
    syncSessionsData.sessionOrder,
    syncSessionsData.sessionTransfers,
    restoreHeaderSettingsFocus,
  ])

  const splitFromSettingsRef = useRef(false)
  const restoreSessionSelectorFocus = useCallback(() => {
    const focusSelector = () => {
      document
        .querySelector<HTMLElement>('[data-testid="session-select"]')
        ?.focus()
    }
    // IndexedDB publish and dialog removal are separate turns. WebKit applies
    // the modal dialog's own focus restoration in a task after close(). Wait
    // until that modal is gone, then focus on the next frame so the session
    // button wins. The target is unchanged.
    const restore = (attempt: number) => {
      if (document.querySelector('dialog[open]') && attempt < 30) {
        window.setTimeout(() => restore(attempt + 1), 0)
        return
      }
      window.requestAnimationFrame(focusSelector)
    }
    window.setTimeout(() => restore(0), 0)
  }, [])

  const closeMergeSessions = useCallback(() => {
    const fromSettings = mergeOpenedFromSettings
    setMergeOpenedFromSettings(false)
    setMergeSessionsOpen(false)
    setMergeInitialTargetId(null)
    if (fromSettings) restoreSessionSelectorFocus()
  }, [mergeOpenedFromSettings, restoreSessionSelectorFocus])

  const closeSplitSession = useCallback(() => {
    const fromSettings = splitFromSettingsRef.current
    splitFromSettingsRef.current = false
    setSplitSessionId(null)
    if (fromSettings) restoreSessionSelectorFocus()
  }, [restoreSessionSelectorFocus])

  const handleOpenMergeSessions = useCallback(() => {
    if (timer.state.status !== 'idle') return
    setSessionSettingsOpen(false)
    setMergeInitialTargetId(activeSession.id)
    setMergeOpenedFromSettings(true)
    setMergeSessionsOpen(true)
  }, [activeSession.id, timer.state.status])

  const handleOpenSplitSession = useCallback(() => {
    if (timer.state.status !== 'idle' || activeSession.solves.length === 0) return
    setSessionSettingsOpen(false)
    splitFromSettingsRef.current = true
    setSplitSessionId(activeSession.id)
  }, [activeSession.id, activeSession.solves.length, timer.state.status])

  const handleMergeSessions = useCallback(
    (sourceIds: readonly string[], targetId: string): boolean | Promise<boolean> => {
      if (timer.state.status !== 'idle') {
        showToast({
          message:
            'Merge blocked: finish or cancel the current timer attempt first.',
        })
        return false
      }
      if (!storageHealthy) {
        showToast({
          message:
            'Merge blocked: browser storage is unavailable. Nothing was changed.',
        })
        return false
      }
      const current = {
        activeSessionId,
        sessions,
        ...(customEvents.length > 0 ? { customEvents } : {}),
        ...(sessionOrder ? { sessionOrder } : {}),
        ...(sessionTransfers ? { sessionTransfers } : {}),
      }
      const validationError = getSessionMergeError(
        current,
        targetId,
        sourceIds,
      )
      if (validationError) {
        showToast({ message: `Merge blocked: ${validationError}` })
        return false
      }

      const targetName =
        sessions.find((session) => session.id === targetId)?.name ?? 'session'
      const uniqueSources = [...new Set(sourceIds)]
      const merged = exclusiveActivity(async () => mergeSessions(targetId, uniqueSources), () => {
        showToast({ message: BUSY_MESSAGE })
        return false
      })
      return merged.then((ok) => {
        if (!ok) {
          showToast({ message: 'Merge could not be saved. Nothing was removed.' })
          return false
        }
        showToast({
          message: `Merged ${uniqueSources.length === 1 ? '1 session' : `${uniqueSources.length} sessions`} into “${targetName}”`,
        })
        return true
      })
    },
    [
      activeSessionId,
      customEvents,
      mergeSessions,
      sessionOrder,
      sessionTransfers,
      sessions,
      showToast,
      storageHealthy,
      timer.state.status,
    ],
  )

  const handleSplitSession = useCallback(
    (
      sessionId: string,
      name: string,
      solveIds: readonly string[],
      competitionFormat?: CompetitionFormat,
    ): string | null | Promise<string | null> => {
      if (timer.state.status !== 'idle') {
        showToast({
          message:
            'Split blocked: finish or cancel the current timer attempt first.',
        })
        return null
      }
      if (!storageHealthy) {
        showToast({
          message:
            'Split blocked: browser storage is unavailable. Nothing was changed.',
        })
        return null
      }
      const newSessionId = exclusiveActivity(async () => splitSession(
        sessionId,
        name,
        solveIds,
        competitionFormat,
      ), () => {
        showToast({ message: BUSY_MESSAGE })
        return null
      })
      const finishSplit = (createdId: string | null) => {
        if (!createdId) {
          showToast({
            message: 'Split could not be saved. Nothing was moved.',
          })
          return null
        }
        showToast({
          message: `Moved ${solveIds.length === 1 ? '1 solve' : `${solveIds.length} solves`} to “${name.trim()}”`,
        })
        return createdId
      }
      return newSessionId.then(finishSplit)
    },
    [showToast, splitSession, storageHealthy, timer.state.status],
  )

  const cancelConfirm = useCallback(() => {
    const cancelledImport = pendingImport !== null
    setClearOpen(false)
    setResetAllOpen(false)
    setDeleteAllOpen(false)
    setSiteResetOpen(false)
    setSessionToDelete(null)
    setConvertToPracticeOpen(false)
    setPendingImport(null)
    if (cancelledImport) restoreHeaderSettingsFocus()
  }, [pendingImport, restoreHeaderSettingsFocus])

  const confirmContent = useMemo<ConfirmContent | null>(() => {
    if (siteResetOpen) {
      return {
        eyebrow: 'Developer · Danger zone',
        title: 'Reset all site data?',
        description: (
          <>
            Permanently delete all local CubeLab data, caches, settings, and
            authentication state. CubeLab will restart as a new user.{' '}
            <strong>
              This action cannot be undone. Google Drive cloud data will not be
              deleted.
            </strong>
          </>
        ),
        details: (
          <ul>
            <li>All locally stored solves and sessions</li>
            <li>All Training attempts, calibration, and practice history</li>
            <li>All settings and preferences</li>
            <li>All onboarding and first-visit flags</li>
            <li>All IndexedDB databases owned by CubeLab</li>
            <li>All CubeLab localStorage and sessionStorage</li>
            <li>
              All CubeLab application caches and offline data the page can
              access
            </li>
            <li>
              All locally stored Google authentication and synchronization
              state
            </li>
          </ul>
        ),
        cancelLabel: 'Cancel',
        confirmLabel: 'Reset All Data',
        holdToConfirm: true,
        onConfirm: confirmSiteReset,
      }
    }

    if (deleteAllOpen) {
      return {
        eyebrow: 'Developer · Danger zone',
        title: 'Delete all sessions and solves?',
        description: (
          <>
            This permanently removes <strong>{sessions.length}</strong>{' '}
            {sessions.length === 1 ? 'session' : 'sessions'} and{' '}
            <strong>{totalSolveCount}</strong>{' '}
            {totalSolveCount === 1 ? 'solve' : 'solves'} from this browser. A
            new empty <strong>Session 1</strong> becomes active. Custom-event
            definitions and all application settings are kept. Statistics, PBs,
            averages, Analytics, and solve history reset because their solves
            are gone. Durable session and solve deletion records prevent
            synchronization from restoring the deleted data; Google Drive
            historical snapshots are not deleted. This cannot be undone without
            a previous backup.
          </>
        ),
        cancelLabel: 'Cancel deletion',
        confirmLabel: 'Delete all sessions',
        holdToConfirm: true,
        onConfirm: confirmDeleteAllSessions,
      }
    }

    if (resetAllOpen) {
      return {
        eyebrow: 'Developer · Danger zone',
        title: 'Reset all solve data?',
        description: (
          <>
            This will permanently remove <strong>{totalSolveCount}</strong>{' '}
            {totalSolveCount === 1 ? 'solve' : 'solves'} from{' '}
            <strong>{sessions.length}</strong>{' '}
            {sessions.length === 1 ? 'session' : 'sessions'} across every event,
            Session names, event assignments,
            inspection and timer preferences, and all
            application settings stay intact. Statistics, PBs, averages,
            Analytics, and solve history reset because their solves are gone.
            This cannot be undone without a previous backup. Google Drive
            historical snapshots are not deleted by this reset; deletion records
            for recorded solves use the existing tombstone system so they cannot
            reappear after synchronization.
          </>
        ),
        cancelLabel: 'Cancel reset',
        confirmLabel: 'Reset all solve data',
        holdToConfirm: true,
        onConfirm: confirmResetAll,
      }
    }

    if (pendingImport) {
      const importedSolveCount = countSolves(pendingImport.sessions.sessions)
      const importedSessionCount = pendingImport.sessions.sessions.length
      const isAdd = pendingImport.importMode === 'add'

      if (isAdd) {
        return {
          eyebrow: 'Import backup',
          title: 'Add imported sessions?',
          description: (
            <>
              Add <strong>{importedSessionCount}</strong>{' '}
              {importedSessionCount === 1 ? 'new session' : 'new sessions'} with{' '}
              <strong>{formatSolveCount(importedSolveCount)}</strong> to your
              existing local data. Existing sessions and solves remain untouched.
              Settings are not changed.
            </>
          ),
          confirmLabel: 'Import sessions',
          cancelLabel: 'Cancel import',
          onConfirm: () => {
            void confirmImport()
          },
        }
      }

      const currentSolveCount = countSolves(sessions)
      const backupTraining = pendingImport.training
        ? summarizeTrainingData(pendingImport.training.data)
        : null
      const localTraining = savedTrainingData
        ? summarizeTrainingData(savedTrainingData)
        : null

      return {
        eyebrow: 'Import backup',
        title: backupTraining
          ? 'Replace local sessions and Training?'
          : 'Replace local sessions?',
        description: (
          <>
            Replace <strong>{formatSolveCount(currentSolveCount)}</strong> across{' '}
            <strong>
              {sessions.length === 1
                ? '1 session'
                : `${sessions.length} sessions`}
            </strong>{' '}
            with <strong>{formatSolveCount(importedSolveCount)}</strong> across{' '}
            <strong>
              {importedSessionCount === 1
                ? '1 session'
                : `${importedSessionCount} sessions`}
            </strong>
            . Settings will also be restored.{' '}
            {backupTraining ? (
              <>
                Training history will be replaced: the backup contains{' '}
                <strong>{formatTrainingCount(backupTraining.attempts)}</strong>{' '}
                {backupTraining.attempts === 1 ? 'attempt' : 'attempts'},{' '}
                <strong>{formatTrainingCount(backupTraining.sessions)}</strong>{' '}
                {backupTraining.sessions === 1 ? 'saved session' : 'saved sessions'}{' '}
                and <strong>{formatTrainingCount(backupTraining.calibrations)}</strong>{' '}
                {backupTraining.calibrations === 1
                  ? 'calibration'
                  : 'calibrations'}
                {formatTrainingAttemptRange(
                  backupTraining.firstAttemptAt,
                  backupTraining.lastAttemptAt,
                )}
                .{' '}
                {localTraining ? (
                  <>
                    This replaces the local store ({formatTrainingCount(localTraining.attempts)}{' '}
                    {localTraining.attempts === 1 ? 'attempt' : 'attempts'},{' '}
                    {formatTrainingCount(localTraining.sessions)}{' '}
                    {localTraining.sessions === 1 ? 'saved session' : 'saved sessions'}
                    , {formatTrainingCount(localTraining.calibrations)}{' '}
                    {localTraining.calibrations === 1
                      ? 'calibration'
                      : 'calibrations'}
                    ).{' '}
                  </>
                ) : (
                  <>
                    Local Training history is unreadable, so the backup will
                    replace it.{' '}
                  </>
                )}
                Imported Training sessions stay ended and are not resumed.
              </>
            ) : (
              <>This backup has no Training section, so local Training stays unchanged.</>
            )}{' '}
            Export first if you need a copy.
          </>
        ),
        cancelLabel: 'Cancel import',
        confirmLabel: 'Import backup',
        onConfirm: () => {
          void confirmImport()
        },
      }
    }

    if (convertToPracticeOpen) {
      return {
        eyebrow: 'Convert session',
        title: `Convert “${activeSession.name}” to practice?`,
        description: (
          <>
            This removes the competition format and flattens every round in this
            session. Solves, times, penalties, scrambles, comments, dates,
            personal bests and Analytics history stay intact. Practice sessions
            cannot be converted back into competition sessions because their
            rounds never existed. This cannot be undone without a previous
            backup.
          </>
        ),
        cancelLabel: 'Keep competition',
        confirmLabel: 'Convert to practice',
        holdToConfirm: true,
        onConfirm: confirmConvertToPractice,
      }
    }

    if (sessionToDelete) {
      return {
        eyebrow: 'Delete session',
        title: `Delete “${sessionToDelete.name}”?`,
        description: (
          <>
            This will permanently remove{' '}
            <strong>{formatSolveCount(sessionToDelete.solves.length)}</strong>{' '}
            from this browser. The other sessions stay intact.
          </>
        ),
        cancelLabel: 'Keep session',
        confirmLabel: 'Delete session',
        holdToConfirm: true,
        onConfirm: confirmDeleteSession,
      }
    }

    if (clearOpen) {
      return {
        eyebrow: 'Clear session',
        title: 'Delete every solve?',
        description: (
          <>
            This will permanently remove{' '}
            <strong>{formatSolveCount(solves.length)}</strong> from{' '}
            <strong>{activeSession.name}</strong>. Your other sessions and
            settings stay intact.
          </>
        ),
        cancelLabel: 'Keep solves',
        confirmLabel: 'Clear session',
        holdToConfirm: true,
        onConfirm: confirmClear,
      }
    }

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
    confirmSiteReset,
    deleteAllOpen,
    pendingImport,
    resetAllOpen,
    savedTrainingData,
    sessionToDelete,
    sessions,
    siteResetOpen,
    solves.length,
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

  // One global keyboard controller keeps Space reliable even if the pointer is
  // over another panel. Space is reserved for timing except in text-entry
  // fields; buttons and switches remain keyboard-operable with Enter.
  useEffect(() => {
    if (view !== 'timer' && !(view === 'training' && trainingWorkspace)) return
    const isActive = timer.state.status !== 'idle'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (modalOpen) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === 'Escape') {
        if (isActive) {
          event.preventDefault()
          timerCancel()
        }
        return
      }

      if (typedEntry) {
        // Nothing starts the timer here, so Space keeps its native meaning.
        // A digit typed outside a field or control goes to the entry box.
        if (
          /^[0-9]$/.test(event.key) &&
          !isTextEntryTarget(event.target) &&
          !isSpaceControlTarget(event.target) &&
          !(event.target instanceof Element && event.target.closest('select, .tool-panel, [data-sidebar-divider]')) &&
          !document.querySelector('[role="menu"], [role="dialog"]')
        ) {
          timeEntryRef.current?.focus({ preventScroll: true })
        }
        return
      }

      // Typing with Confirm Time open writes the latest solve's comment. Space
      // stays with the timer, and keys struck while stopping it are ignored.
      const comment = confirmCommentRef.current
      if (
        comment && view === 'timer' && !isActive && !event.repeat &&
        event.key.length === 1 && event.key !== ' ' &&
        event.timeStamp - idleSinceRef.current > COMMENT_FOCUS_DELAY_MS &&
        !isTextEntryTarget(event.target) &&
        !(event.target instanceof Element && event.target.closest('select, [data-sidebar-divider]')) &&
        (!isSpaceControlTarget(event.target) || (event.target as Element).closest('.confirm-time-tool')) &&
        !document.querySelector('[role="menu"], [role="dialog"]')
      ) {
        comment.focus({ preventScroll: true })
        comment.setSelectionRange(comment.value.length, comment.value.length)
        return
      }

      // Optional Timer page type-to-comment opens a floating comment modal for
      // the latest solve when Confirm Time's comment box is not available.
      if (
        settings.timerTypeToComment &&
        latestSolveId &&
        !comment &&
        view === 'timer' && !isActive && !event.repeat && !event.isComposing &&
        event.key.length === 1 && event.key !== ' ' &&
        event.timeStamp - idleSinceRef.current > COMMENT_FOCUS_DELAY_MS &&
        !isTextEntryTarget(event.target) &&
        !isSpaceControlTarget(event.target) &&
        !(event.target instanceof Element && event.target.closest('select, [data-sidebar-divider]')) &&
        !document.querySelector('[role="menu"], [role="dialog"]')
      ) {
        flushSync(() => {
          setQuickComment({ sessionId: activeSession.id, id: latestSolveId })
        })
        return
      }

      if (settings.timerInputMode === 'mouse') return
      if (
        (view === 'training' ? settings.stopWithAnyKey : effectiveSettings.stopWithAnyKey) &&
        timer.state.status === 'running' &&
        !event.repeat &&
        !isModifierKey(event.key) &&
        !isTextEntryTarget(event.target) &&
        !isSpaceControlTarget(event.target) &&
        !(event.target instanceof Element && event.target.closest('[data-sidebar-divider]'))
      ) {
        // The optional any-key stop is intentionally limited to a running
        // timer. Tab is allowed through so keyboard focus can still move.
        if (event.key !== 'Tab') event.preventDefault()
        timerPress('keyboard')
        return
      }

      if (event.code !== 'Space') return

      // Space is reserved for timing throughout the app, including while a
      // button is focused. Keyboard users can activate those buttons with
      // Enter, so timer input never becomes dependent on current focus.
      // Disclosure and custom-combobox controls keep their own Space behavior
      // instead of accidentally starting the timer.
      if (isTextEntryTarget(event.target)) return
      if (isSpaceControlTarget(event.target)) return
      if (event.target instanceof Element && event.target.closest('[data-sidebar-divider]')) return
      event.preventDefault()
      if (event.repeat) return
      if (timer.state.status === 'idle' && !canStart) return

      timerPress('keyboard')
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (typedEntry) return
      if (settings.timerInputMode === 'mouse' || event.code !== 'Space') return
      // A keyboard hold must be releasable even if focus moved into a text
      // field, a tool, or a modal while Space was down. Otherwise the timer
      // stays armed but the next press is ignored.
      const keyboardHold =
        timer.state.status === 'holding' || timer.state.status === 'ready'
      if (!keyboardHold) {
        if (modalOpen) return
        if (isTextEntryTarget(event.target)) return
        if (isSpaceControlTarget(event.target)) return
      }
      event.preventDefault()
      timerRelease('keyboard')
    }

    window.addEventListener('keydown', handleKeyDown, { passive: false })
    window.addEventListener('keyup', handleKeyUp, { passive: false })
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [
    activeSession.id,
    canStart,
    latestSolveId,
    modalOpen,
    settings.timerInputMode,
    settings.timerTypeToComment,
    effectiveSettings.stopWithAnyKey,
    settings.stopWithAnyKey,
    timerCancel,
    timerPress,
    timerRelease,
    timer.state.status,
    trainingWorkspace,
    typedEntry,
    view,
  ])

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
      <ExperimentalUiProvider enabled={settings.experimentalUiComponents}>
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
            onCommitSetup={handleOnboardingCommitSetup}
            onImportBackup={handleOnboardingImportBackup}
            onMarkComplete={handleOnboardingMarkComplete}
            onSkip={handleOnboardingSkip}
            onClose={handleOnboardingClose}
            onFinish={handleOnboardingFinish}
          />
        </Suspense>
      </div>
      </ExperimentalUiProvider>
    )
  }

  const driveBusy = driveBackup.busy || Boolean(driveBackup.restoreRequest)
  const localFiles = (settingsOpen || driveOpen) && (
    <DataDialog
      open
      embedded
      externallyDisabled={driveBusy}
      onLocalBusy={setLocalBackupBusy}
      sessions={sessions}
      sessionCount={sessions.length}
      solveCount={totalSolveCount}
      trainingData={trainingBackupSnapshot.status === 'absent' ? null : savedTrainingData}
      trainingUnreadable={training.state.data === null}
      trainingIncluded={trainingBackupSnapshot.status === 'ready'}
      trainingExportBlockedReason={trainingBackupSnapshot.status === 'blocked' ? trainingBackupSnapshot.reason : null}
      trainingImportBlockedReason={trainingImportBlockedReason()}
      onClose={handleCloseDrive}
      onExport={async () => {
        const result = await handleExport()
        if (result.ok) setDriveOpen(false)
        return result
      }}
      onImport={handleImportRequested}
    >
      {settingsOpen && (
        <FullDriveBackupDialog
          open
          inline
          transport={driveTransport}
          drive={driveBackup}
          localBusy={localBackupBusy}
          onClose={handleCloseDrive}
        />
      )}
    </DataDialog>
  )

  // Native dialogs sit above the app. Keep passive notifications visible and
  // dismissible there, while actions such as Undo stay outside the editor.
  const notification = <Toast toast={toast} onAction={handleToastAction} onDismiss={dismissToast} />
  const notifyInSolveDialog = detailIndex >= 0 && !toast?.onAction

  const analyticsView = (
    <>
      <nav className="analytics-view-switcher" aria-label="Analytics views">
        <Toggle type="button" className="button button-secondary button-small" aria-pressed={analyticsMode === 'solves'}
          onClick={() => showAnalyticsMode('solves')}>Solves</Toggle>
        <Toggle type="button" className="button button-secondary button-small" aria-pressed={analyticsMode === 'algorithms'}
          onClick={() => showAnalyticsMode('algorithms')}>Algorithms</Toggle>
      </nav>
      <Suspense
        fallback={analyticsMode === 'algorithms' ? <AnalyticsSkeleton algorithms /> : (
          <AnalyticsSkeleton
            sections={settings.analytics.sections}
            showFooter={settings.showTimerFooter}
            count={sessions.reduce((total, session) =>
              (session.event ?? session.solves[0]?.event) === activeEvent
                ? total + session.solves.length : total, 0)}
          />
        )}
      >
        {analyticsOpened.solves ? <AnalyticsPage
          sessions={sessions}
          initialEvent={activeEvent}
          settings={settings}
          onChange={updateSettings}
          hidden={analyticsMode !== 'solves'}
        /> : null}
        {analyticsOpened.algorithms ? <AlgorithmsAnalytics data={savedTrainingData} hidden={analyticsMode !== 'algorithms'}
          onStart={() => routeTo('training')} onHistory={setTrainingArchive} /> : null}
      </Suspense>
    </>
  )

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

  const viewContent = view === 'timer' ? (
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
              phone || (timerCsTimerLayout && !cstimerPanels.scramble) ? null : (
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
            canNavigate={
              !timerActive &&
              !isUnscrambledEvent(activeEvent) &&
              !scrambleLoading &&
              scramble !== null
            }
            onNext={handleRegenerate}
            onRetry={retryScramble}
            showReload={scrambleRecoveryRequired}
            canReload={timer.state.status === 'idle' && storageHealthy}
            onReload={handleReloadScramble}
            onNotify={(message) => showToast({ message })}
            hasPrevious={hasPrevious}
            onPrevious={previousScramble}
            canEnter={!timerActive && !isUnscrambledEvent(activeEvent)}
            onEnter={replayScramble}
            seed={scrambleSeed}
            seedNumber={seedNumber}
            alignment={effectiveSettings.scrambleAlignment}
            placeholder={isUnscrambledEvent(activeEvent)}
            addToolRef={timerCsTimerLayout ? undefined : addToolRef}
            allToolsOpen={tools.allOpen}
            onAddToolPanel={tools.add}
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
            entry={typedEntry ? (
              <TimeEntry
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
            onPress={timerPress}
            onRelease={timerRelease}
            onCancel={handleCancel}
            overlay={tools.panels.map(({ slot, tool }) => (
              <ToolPanel
                key={slot}
                slot={slot}
                inFront={tools.front === slot}
                onActivate={() => tools.bringToFront(slot)}
                onClose={() => {
                  tools.close(slot)
                  requestAnimationFrame(() => addToolRef.current?.focus({ preventScroll: true }))
                }}
                openTools={tools.openTools}
                rows={tools.rows}
                scramble={scramble}
                event={activeEvent}
                mode={drawScrambleMode}
                onSelectMode={setDrawScrambleMode}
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
                onNotify={handleNotify}
                showConfirmTimeComment={settings.showConfirmTimeComment}
                commentRef={confirmCommentRef}
              />
            ))}
          />

          {timerCsTimerLayout || settings.showTimerFooter ? (
            <div className="session-caption">
              {timerCsTimerLayout ? <TimerAverages averages={timerAverages} /> : null}
              {settings.showTimerFooter ? <AppVersion /> : null}
            </div>
          ) : null}
          {!timerCsTimerLayout && timerAverages.length ? (
            <span className="sr-only" role="group" aria-label="Current averages">
              {timerAverages.map(({ label, value }) => `${label} ${value}`).join(', ')}
            </span>
          ) : null}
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
              onOpenDetails={openSolveDetails}
              solves={insightSolves}
              timerActive={timerActive}
              competition={competition ?? undefined}
              onSetPenalty={handleSetPenalty}
              onDelete={handleDelete}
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
    <Suspense fallback={<TrainingSkeleton data={savedTrainingData ?? training.state.data} category={training.state.category}
      workspace={trainingWorkspace} cstimerLayout={cstimerLayout} phone={phone} showFooter={settings.showTimerFooter} />}>
      {training.state.data && (!savedTrainingSession || !trainingWorkspace) ? (
        <TrainingHub key={`training-hub-${training.state.storeEpoch}`}
          data={training.controller.getSavedData() ?? training.state.data} controller={training.controller}
          hidden={trainingWorkspace} pendingSave={training.state.pendingSave}
          locked={Boolean(requiredReport || training.state.data.activeVisitId || training.state.needsContinuity || training.state.pendingSave)}
          error={training.state.error} onOpenHistory={reviewId => setTrainingArchive({ reviewId })}
          onOpenAlgorithms={() => routeTo('analytics', 'algorithms')}
          cstimerLayout={cstimerLayout} phone={phone} showFooter={settings.showTimerFooter} />
      ) : null}
      {trainingWorkspace || !training.state.data ? (
        <TrainingPage controller={training.controller} state={training.state} timer={timer} sessionFlow
        settings={settings} onPress={timerPress} onCancel={handleCancel} onModalChange={setTrainingModalOpen} onNotify={handleNotify} onDeleteAttempt={handleDeleteTrainingAttempt} showUpcomingCase={trainingShowUpcomingCase}
        onRequestEnd={() => endTrainingSession('training')} lifecycleLocked={trainingLifecycleLocked}
        toastHostRef={setTrainingToastHost} cstimerLayout={cstimerLayout} bluetooth={bluetoothStage?.connected ? bluetoothStage : null} />
      ) : null}
    </Suspense>
  ) : cstimerLayout ? (
    <div className="analytics-shell is-cstimer">{analyticsView}</div>
  ) : analyticsView

  return (
    <ExperimentalUiProvider enabled={settings.experimentalUiComponents}>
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
        onOpenSettings={handleOpenSettings}
        onOpenBackups={handleOpenHomeBackups}
        backupState={{ connected: driveBackup.connected, backingUp: driveBackup.backingUp, percent: transferPercent(driveBackup.progress), reconnecting: driveBackup.reconnecting, error: Boolean(driveBackup.error || (driveBackup.remembered && !driveBackup.connected)), lastBackupAt: driveBackup.status.lastBackupAt }}
        settingsLocked={timerActive || Boolean(requiredReport) || trainingIdle}
        storageOk={storageHealthy}
        view={view}
        onNavigate={handleNavigate}
      />}

      {driveBackup.signInNotice ? <DriveSignInNotice {...driveBackup.signInNotice}
        onSignIn={driveBackup.signInNow} onDismiss={driveBackup.dismissSignInNotice} /> : null}
      {view === 'training' && training.state.closedSessionName ? <div className="training-notice" role="status">
        <span>{training.state.closedSessionName} ended when the site closed.</span>
        <Button type="button" onClick={training.controller.dismissClosureNotice}>Dismiss</Button>
      </div> : null}
      {training.state.pendingSave && view !== 'training' && !requiredReport ? <div className="training-notice" role="alert" data-timer-space-ignore>
        <span>Training changes weren’t saved. Keep this page open.</span>
        <Button type="button" disabled={timerActive} onClick={training.controller.retrySave}>Retry save</Button>
        <Button type="button" onClick={() => downloadTrainingRecovery(training.controller)}>Download recovery copy</Button>
      </div> : null}
      {(training.state.needsContinuity || (view === 'training' && !savedTrainingSession && training.state.data?.activeVisitId)) ? <div className="training-notice" role="status" data-timer-space-ignore>
        <span>{savedTrainingSession ? `Unfinished Training session: ${savedTrainingSession.session?.name}` : 'Finish your previous Training visit before starting a session.'}</span>
        {savedTrainingSession ? <>
          <Button type="button" disabled={timerActive || training.state.pendingSave} onClick={() => {
            training.controller.resumeSession(() => routeTo('training'))
          }}>{view === 'training' ? 'Resume session' : 'Continue session'}</Button>
          <Button type="button" disabled={timerActive || training.state.pendingSave} onClick={() => endTrainingSession(view)}>End session</Button>
        </> : <Button type="button" disabled={timerActive || training.state.pendingSave} onClick={() => {
          if (training.state.needsContinuity && training.state.data?.visits.find(v => v.id === training.state.data?.activeVisitId)?.lifecycle) training.controller.recover('closed')
          else training.controller.finishLegacyVisit()
        }}>End visit</Button>}
      </div> : null}
      {trainingEndRequest ? <TrainingEndConfirmation key={trainingEndRequest.destination}
        anchor={trainingEndRequest.anchor}
        onClose={() => setTrainingEndRequest(null)} onConfirm={() => endTrainingSession(trainingEndRequest.destination)} /> : null}
      {cstimerLayout ? (
        <div className="cstimer-shell" data-view={view}>
          <CsTimerDock
            logoKey={[activeSessionId, settings.logoSessionSingle, settings.logoSessionAverage, settings.logoSinglePB, settings.logoAveragePB, settings.logoScrambleCopied].join('-')}
            addToolRef={addToolRef}
            allToolsOpen={tools.allOpen}
            toolsDisabled={view !== 'timer'}
            settingsLocked={timerActive || Boolean(requiredReport) || trainingIdle}
            storageOk={storageHealthy}
            backupLabel={driveBackup.reconnecting ? 'Reconnecting Google Drive' : driveBackup.backingUp ? backupProgressLabel(transferPercent(driveBackup.progress)) : driveBackup.error || (driveBackup.remembered && !driveBackup.connected) ? 'Backup needs attention' : driveBackup.connected ? 'Google Drive connected' : 'Google Drive not connected'}
            timerActive={timerActive}
            view={view}
            onOpenSettings={handleOpenSettings}
            onOpenBackups={handleOpenHomeBackups}
            onOpenAbout={handleOpenAbout}
            onAddToolPanel={tools.add}
            onNavigate={handleNavigate}
          />
          {viewContent}
        </div>
      ) : viewContent}
      {phone ? (
        <PhoneNav
          view={view}
          pane={phonePane}
          rail={phoneLandscape}
          locked={timerActive || Boolean(requiredReport) || trainingIdle}
          onNavigate={handlePhoneNavigate}
          onOpenSettings={handleOpenSettings}
        />
      ) : null}

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <SolveDetailsDialog
        solves={solves}
        index={detailIndex}
        size={solveDetails?.size ?? 1}
        event={activeEvent}
        trimming={averageTrimming}
        precision={settings.statPrecision}
        onSetPenalty={setPenalty}
        onSetComment={handleSetComment}
        onDelete={handleDelete}
        onReplay={replayScramble}
        onNotify={handleNotify}
        notification={notifyInSolveDialog ? notification : null}
        onClose={() => setSolveDetails(null)}
      />
      <QuickCommentDialog
        solve={quickCommentSolve}
        solveNumber={quickCommentIndex >= 0 ? solves.length - quickCommentIndex : 0}
        onSetComment={handleSetComment}
        onNotify={handleNotify}
        onClose={() => setQuickComment(null)}
      />
      <SettingsDialog
        open={settingsOpen}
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
        onChange={updateSettings}
        bluetooth={{
          active: bluetoothInput,
          status: bluetoothTimer.status === 'connected' ? `${bluetoothTimer.name} is connected.`
            : bluetoothTimer.status === 'lost' ? `Lost ${bluetoothTimer.name}. Reconnecting…` : 'No timer is connected.',
          onChoose: chooseBluetoothInput,
        }}
        backupContent={<Suspense fallback={<p role="status">Loading backup controls…</p>}>{localFiles}</Suspense>}
        backupBusy={localBackupBusy || driveBusy}
        closeLocked={localBackupBusy || (driveBusy && !driveBackup.backingUp)}
        onOpenOnboarding={handleOpenOnboardingFromSettings}
        onRequestResetAllSolveData={handleOpenResetAll}
        resetAllDisabledReason={resetAllDisabledReason}
        onRequestDeleteAllSessions={handleOpenDeleteAllSessions}
        deleteAllSessionsDisabledReason={deleteAllSessionsDisabledReason}
        onRequestResetAllSiteData={handleOpenSiteReset}
        trainingData={training.state.data}
        showUpcomingCase={trainingShowUpcomingCase}
        onShowUpcomingCaseChange={handleTrainingUpcomingCaseChange}
        onUpdateTrainingSettings={handleUpdateTrainingSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <BluetoothTimerDialog
        open={bluetoothPrompt}
        timer={bluetoothTimer}
        onClose={() => setBluetoothPrompt(false)}
        onUseKeyboard={() => chooseBluetoothInput(false)}
      />

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <SessionSettingsDialog
        open={sessionSettingsOpen}
        sessions={sessions}
        session={activeSession}
        effectiveInspectionEnabled={activeInspectionEnabled}
        canDelete={sessions.length > 1}
        onRenameSession={(id, name) => handleRenameSession(id, name)}
        onSetSessionEvent={(id, event) => handleSetSessionEvent(id, event)}
        onSetInspection={handleSetSessionInspection}
        onSetUnofficial={handleSetSessionUnofficial}
        onRequestClear={requestClear}
        onRequestDelete={requestDeleteSession}
        onRequestMerge={handleOpenMergeSessions}
        onRequestSplit={handleOpenSplitSession}
        onRequestConvertToPractice={requestConvertToPractice}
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
        holdToConfirm={confirmContent?.holdToConfirm}
        progress={pendingImport ? importProgress : null}
        onCancel={cancelConfirm}
        onConfirm={handleConfirm}
      />

      {mergeSessionsOpen ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <MergeSessionsDialog
            open
            sessions={{
              activeSessionId,
              sessions,
              ...(customEvents.length > 0 ? { customEvents } : {}),
              ...(sessionOrder ? { sessionOrder } : {}),
              ...(sessionTransfers ? { sessionTransfers } : {}),
            }}
            initialTargetId={mergeInitialTargetId ?? undefined}
            onClose={closeMergeSessions}
            onMerge={handleMergeSessions}
          />
        </Suspense>
      ) : null}

      {splitSessionSource !== null ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          <SplitSessionDialog
            open
            session={splitSessionSource}
            sessions={sessions}
            onClose={closeSplitSession}
            onSplit={(name, solveIds, competitionFormat) =>
              splitSessionSource
                ? handleSplitSession(
                    splitSessionSource.id,
                    name,
                    solveIds,
                    competitionFormat,
                  )
                : null
            }
          />
        </Suspense>
      ) : null}

      <SessionSetupDialog
        open={createSessionOpen}
        sessions={sessions}
        defaultEvent={activeEvent}
        defaultInspectionEnabled={activeInspectionEnabled}
        onClose={() => setCreateSessionOpen(false)}
        onCreate={(name, event, preferences, competitionFormat, unofficial) =>
          Boolean(
            handleCreateSession(
              name,
              event,
              preferences,
              competitionFormat,
              unofficial,
            ),
          )
        }
      />

      {savedTrainingData && trainingArchive && !requiredReport ? <Suspense fallback={<DialogLoadingFallback />}>
        <TrainingArchive data={savedTrainingData} controller={training.controller} request={trainingArchive}
          pendingSave={training.state.pendingSave} error={training.state.error}
          canDelete={!training.state.needsContinuity && !timerActive} onClose={() => setTrainingArchive(null)} />
      </Suspense> : null}

      {savedTrainingData && (requiredReport || (trainingIdle && !trainingModalOpen && !settingsOpen && !trainingEndRequest)) ? (
        <Suspense fallback={<DialogLoadingFallback />}>
          {requiredReport ? <TrainingLifecycleDialog key={requiredReport.id} reportId={requiredReport.id}
            controller={training.controller} data={savedTrainingData} pendingSave={training.state.pendingSave} error={training.state.error}
            onDone={() => training.controller.closeSessionReport(requiredReport.id, () => routeTo(requiredReport.lifecycle?.reportDestination ?? view))} />
            : <TrainingLifecycleDialog controller={training.controller} data={savedTrainingData} pendingSave={training.state.pendingSave}
              error={training.state.error} onEnd={() => endTrainingSession('training')} />}
        </Suspense>
      ) : null}

      {siteResetPhase === 'resetting' || remoteSiteReset ? (
        <div
          className="dialog-loading-overlay"
          data-testid="site-reset-progress"
          role="status"
          aria-live="polite"
        >
          {siteResetPhase === 'resetting'
            ? 'Resetting CubeLab…'
            : remoteSiteReset === 'failed'
              ? 'Another CubeLab tab could not finish resetting site data. This tab is locked to prevent stale writes. Retry or close that tab.'
              : 'Another CubeLab tab is resetting site data…'}
        </div>
      ) : null}

      {siteResetPhase === 'failed' && siteResetResult ? (
        <ConfirmDialog
          open
          eyebrow="Developer · Danger zone"
          title="Reset could not finish"
          description={
            <>
              CubeLab did not report success. Google Drive synchronization
              remains disabled, local sign-in remains blocked, and other
              CubeLab tabs stay locked to prevent stale writes. Close other
              CubeLab tabs, then retry.
            </>
          }
          details={
            <ul>
              {siteResetResult.errors.map((error, index) => (
                <li key={`${index}-${error}`}>{error}</li>
              ))}
            </ul>
          }
          cancelLabel="Reload without finishing"
          confirmLabel="Retry reset"
          onCancel={abandonSiteReset}
          onConfirm={retrySiteReset}
        />
      ) : null}

      {!notifyInSolveDialog && (trainingToastHost ? createPortal(notification, trainingToastHost) : notification)}
    </div>
    </ExperimentalUiProvider>
  )
}
