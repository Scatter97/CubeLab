import { Segments, SwitchControl } from '@/components/ui/controls'
import { Alert, Button, Input, Table } from '@/components/ui/elements'
import { HoldPresets } from './HoldPresets'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react'
import type { Backup } from '../lib/backup'
import { MAX_BACKUP_BYTES } from '../lib/backupLimits'
import type { CsTimerImportPreview } from '../lib/csTimerImport'
import { unreadablePhasesNote } from '../lib/phases'
import { CUBELAB_EVENTS, getEventLabel } from '../lib/events'
import {
  buildFreshSessionSetup,
  chooseImportedMainSession,
  createOnboardingDraft,
  DEVICE_SPECIFIC_ONBOARDING_SETTINGS,
  importedPreviewEvents,
  resolveMainEvent,
  reconcileImportCheckpoint,
  saveOnboardingDraft,
  type FreshSessionSetup,
  type OnboardingDraft,
  type OnboardingImportCheckpoint,
  type OnboardingMode,
  type OnboardingPath,
  type OnboardingStage,
} from '../lib/onboarding'
import {
  countSolves,
  isUntouchedDefaultSession,
} from '../lib/sessions'
import type { DriveTransport } from '../lib/driveTransport'
import { PERSONAL_BEST_KINDS } from '../lib/personalBestBackup'
import type { DriveRestoreRequest, useFullDriveBackup } from '../hooks/useFullDriveBackup'
import type { DrawScrambleMode } from '../hooks/useDrawScrambleMode'
import { DriveBackupList } from './DriveBackupList'
import { DriveRestoreDialog } from './DriveRestoreDialog'
import { TransferProgressBar } from './TransferProgressBar'
import type { SessionsData, Settings } from '../types'
import { CheckIcon, ChevronRightIcon, CubeMark } from './Icons'
import { LegalLinks } from './LegalLinks'

const TIMER_UPDATE_OPTIONS = [
  { value: 'live', label: 'Live' },
  { value: 'tenths', label: '0.1 s' },
  { value: 'seconds', label: 'Seconds' },
  { value: 'none', label: 'None' },
] as const

const DRAW_SCRAMBLE_OPTIONS = [
  { value: 'net', label: '2D net' },
  { value: '3d', label: '3D puzzle' },
] as const

const THEME_CHOICES = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
] as const

const ACCENT_CHOICES = [
  { value: 'green', label: 'Green' },
  { value: 'blue', label: 'Blue' },
  { value: 'violet', label: 'Violet' },
  { value: 'amber', label: 'Amber' },
] as const

const BACKUP_SCHEDULE_CHOICES = [
  { value: 'off', label: 'Off' },
  { value: '25', label: 'Every 25 solves' },
  { value: '100', label: 'Every 100 solves' },
] as const

type SyncOutcome =
  | 'idle'
  | 'connecting'
  | 'found'
  | 'failed'

export interface OnboardingCompletionSummary {
  path: OnboardingPath
  sessions: number
  solves: number
  events?: number
  mainEvent?: string
  backup: 'restored' | 'connected' | 'not-connected'
}

export interface OnboardingProps {
  mode: OnboardingMode
  initialDraft?: OnboardingDraft
  sessionsData: SessionsData
  settings: Settings
  drive: ReturnType<typeof useFullDriveBackup>
  transport: DriveTransport | null
  drawScrambleMode: DrawScrambleMode
  onDrawScrambleModeChange: (mode: DrawScrambleMode) => void
  onChangeSettings: (next: Partial<Settings>) => void
  onCommitSetup: (
    sessionsData: SessionsData,
    settingsData: Settings,
    /** The collection the setup was built from. */
    basedOn: SessionsData,
  ) => Promise<boolean>
  onImportBackup: (
    backup: Backup,
  ) => Promise<
    { ok: true; importedSessionIds: string[] } | { ok: false; error: string }
  >
  onMarkComplete: () => void
  onSkip: () => void
  onClose: () => void
  onFinish: () => void
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm
}

function countLabel(count: number, singular: string, pluralForm: string): string {
  return `${count} ${plural(count, singular, pluralForm)}`
}

const countFormatter = new Intl.NumberFormat('en-US')

function formatCount(value: number): string {
  return countFormatter.format(value)
}

function sortSelectedEvents(events: readonly string[]): string[] {
  const builtInOrder = new Map(
    CUBELAB_EVENTS.map((event, index) => [event.id as string, index]),
  )
  return [...new Set(events)].sort(
    (left, right) =>
      (builtInOrder.get(left) ?? Number.MAX_SAFE_INTEGER) -
        (builtInOrder.get(right) ?? Number.MAX_SAFE_INTEGER) ||
      left.localeCompare(right),
  )
}

function initialEvents(draft: OnboardingDraft | undefined): string[] {
  const selected = sortSelectedEvents(draft?.selectedEvents ?? ['333'])
  return selected.length > 0 ? selected : ['333']
}

function initialStage(
  mode: OnboardingMode,
  draft: OnboardingDraft | undefined,
): OnboardingStage {
  if (mode === 'reopen' || !draft) return 'welcome'
  if (draft.path === 'cstimer' && draft.importCheckpoint?.status === 'committed') {
    return 'settings'
  }
  if (draft.stage === 'complete') {
    if (draft.path === 'fresh') return 'sync'
    if (draft.path === 'cstimer') return draft.importCheckpoint ? 'settings' : 'import'
    return 'restore'
  }
  return draft.stage
}

function previewIdentity(preview: CsTimerImportPreview): string {
  return preview.sessions
    .map(
      (session) =>
        `${session.sessionNumber}\u0000${session.name}\u0000${session.event}\u0000${session.solveCount}`,
    )
    .join('\u0001')
}

export function Onboarding({
  mode,
  initialDraft,
  sessionsData,
  settings,
  drive,
  transport,
  drawScrambleMode,
  onDrawScrambleModeChange,
  onChangeSettings,
  onCommitSetup,
  onImportBackup,
  onMarkComplete,
  onSkip,
  onClose,
  onFinish,
}: OnboardingProps) {
  const sessions = sessionsData.sessions
  const sessionsRef = useRef(sessionsData)
  sessionsRef.current = sessionsData
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const [draft, setDraft] = useState<OnboardingDraft | null>(
    initialDraft ?? null,
  )
  const draftRef = useRef(draft)
  draftRef.current = draft
  const [stage, setStage] = useState<OnboardingStage>(() =>
    initialStage(mode, initialDraft),
  )
  const [selectedEvents, setSelectedEvents] = useState<string[]>(() =>
    initialEvents(initialDraft),
  )
  const [eventError, setEventError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [importPreview, setImportPreview] =
    useState<CsTimerImportPreview | null>(null)
  const [importRaw, setImportRaw] = useState<string | null>(null)
  const [importFileName, setImportFileName] = useState('')
  const [importDragging, setImportDragging] = useState(false)
  const [importNotice, setImportNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importReadRef = useRef(0)

  const [syncOutcome, setSyncOutcome] = useState<SyncOutcome>('idle')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [showBackupList, setShowBackupList] = useState(false)
  const [freshSetup, setFreshSetup] = useState<FreshSessionSetup | null>(null)
  const [completion, setCompletion] =
    useState<OnboardingCompletionSummary | null>(null)
  const [exiting, setExiting] = useState(false)
  const localCommitRef = useRef<Promise<boolean> | null>(null)
  const completionRef = useRef(false)
  const importInFlightRef = useRef(false)

  const headingRef = useRef<HTMLHeadingElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)

  const patchDraft = useCallback((patch: Partial<OnboardingDraft>) => {
    const base =
      draftRef.current ??
      createOnboardingDraft(
        patch.path ?? 'fresh',
        patch.stage ?? 'welcome',
      )
    const next: OnboardingDraft = {
      ...base,
      ...patch,
      updatedAt: Date.now(),
    }
    draftRef.current = next
    setDraft(next)
    saveOnboardingDraft(next)
  }, [])

  const beginPath = useCallback(
    (path: OnboardingPath, nextStage: OnboardingStage) => {
      const next = createOnboardingDraft(path, nextStage)
      const events = initialEvents(next)
      const nextDraft: OnboardingDraft = {
        ...next,
        ...(path === 'fresh' ? { selectedEvents: events, mainEvent: events[0] } : {}),
      }
      draftRef.current = nextDraft
      setDraft(nextDraft)
      setSelectedEvents(events)
      setEventError(null)
      setActionError(null)
      setImportPreview(null)
      setImportRaw(null)
      setImportNotice(null)
      setSyncOutcome('idle')
      setSyncError(null)
      setShowBackupList(false)
      setFreshSetup(null)
      setBusy(false)
      completionRef.current = false
      importInFlightRef.current = false
      saveOnboardingDraft(nextDraft)
      setStage(nextStage)
    },
    [],
  )

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [stage])

  // Resume an additive import that was interrupted after its durable commit.
  useEffect(() => {
    if (mode === 'reopen' || !initialDraft) return
    const checkpoint = initialDraft.importCheckpoint
    if (!checkpoint || checkpoint.status === 'committed') return
    const reconciliation = reconcileImportCheckpoint(checkpoint, sessions)
    if (reconciliation.committed) {
      patchDraft({
        stage: 'settings',
        importCheckpoint: {
          ...checkpoint,
          status: 'committed',
          sessionIds: reconciliation.sessionIds,
        },
        mainEvent: resolveMainEvent(importedPreviewEvents(checkpoint), initialDraft.mainEvent),
      })
      setStage('settings')
    } else {
      patchDraft({
        stage: 'import',
        importCheckpoint: undefined,
      })
      setStage('import')
      setImportNotice(
        'The previous import did not finish. Choose the csTimer file again.',
      )
    }
    // Only the initial checkpoint matters for recovery.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const availableMainEvents = useMemo(() => {
    const events = draft?.path === 'cstimer'
      ? draft.importCheckpoint ? importedPreviewEvents(draft.importCheckpoint) : []
      : selectedEvents
    return events.filter((event) => event !== 'misc')
  }, [draft?.importCheckpoint, draft?.path, selectedEvents])
  const mainEvent = resolveMainEvent(availableMainEvents, draft?.mainEvent)

  const backupBusy = busy || drive.busy || Boolean(drive.restoreRequest) || syncOutcome === 'connecting'
  const selectedEventSet = useMemo(() => new Set(selectedEvents), [selectedEvents])

  const handleToggleEvent = (eventId: string) => {
    setEventError(null)
    const selected = selectedEventSet.has(eventId)
    if (selected && selectedEvents.length === 1) {
      setEventError('Keep at least one event selected.')
      return
    }
    const next = selected
      ? selectedEvents.filter((event) => event !== eventId)
      : sortSelectedEvents([...selectedEvents, eventId])
    setSelectedEvents(next)
    if (draftRef.current?.path === 'fresh') {
      patchDraft({
        selectedEvents: next,
        mainEvent: resolveMainEvent(next, mainEvent),
        stage: 'events',
      })
    }
  }

  const handleMainEventChange = (eventId: string) => {
    if (draftRef.current) patchDraft({ mainEvent: eventId })
  }

  const goToWelcome = () => {
    setActionError(null)
    setBusy(false)
    setSyncOutcome('idle')
    setSyncError(null)
    setShowBackupList(false)
    if (draftRef.current) patchDraft({ stage: 'welcome' })
    setStage('welcome')
  }

  const finishWithSummary = useCallback(
    (summary: OnboardingCompletionSummary) => {
      if (completionRef.current) return
      completionRef.current = true
      setCompletion(summary)
      onMarkComplete()
      setStage('complete')
    },
    [onMarkComplete],
  )

  const completionTimerRef = useRef<number | null>(null)
  useEffect(() => {
    if (stage !== 'complete') return
    setExiting(false)
    const exitTimer = window.setTimeout(() => setExiting(true), 1_250)
    completionTimerRef.current = window.setTimeout(() => {
      completionTimerRef.current = null
      onFinish()
    }, 1_500)
    return () => {
      window.clearTimeout(exitTimer)
      if (completionTimerRef.current !== null) {
        window.clearTimeout(completionTimerRef.current)
        completionTimerRef.current = null
      }
    }
  }, [onFinish, stage])

  const finishNow = () => {
    if (completionTimerRef.current !== null) {
      window.clearTimeout(completionTimerRef.current)
      completionTimerRef.current = null
    }
    onFinish()
  }

  const commitFreshSetup = useCallback(async (): Promise<FreshSessionSetup | null> => {
    if (!draftRef.current || draftRef.current.path !== 'fresh') return null
    const basedOn = sessionsRef.current
    const setup = buildFreshSessionSetup({
      data: basedOn,
      events: selectedEvents,
      mainEvent,
      runId: draftRef.current.runId,
      createdSessionIdsByEvent: draftRef.current.createdSessionIdsByEvent,
    })
    if (!setup) {
      setActionError('Select at least one event before continuing.')
      return null
    }
    setBusy(true)
    setActionError(null)
    const committed = await onCommitSetup(setup.data, settingsRef.current, basedOn)
    setBusy(false)
    if (!committed) {
      setActionError(
        'CubeLab could not save the setup. Check browser storage and retry.',
      )
      return null
    }
    setFreshSetup(setup)
    patchDraft({
      selectedEvents,
      mainEvent,
      createdSessionIdsByEvent: setup.sessionIdsByEvent,
      localCommitted: true,
      stage: draftRef.current.stage === 'sync'
        ? 'sync'
        : draftRef.current.stage === 'appearance'
          ? 'appearance'
          : 'settings',
    })
    return setup
  }, [mainEvent, onCommitSetup, patchDraft, selectedEvents])

  const commitImportedSetup = useCallback(async (): Promise<boolean> => {
    const currentDraft = draftRef.current
    const checkpoint = currentDraft?.importCheckpoint
    if (!currentDraft || currentDraft.path !== 'cstimer' || !checkpoint) {
      setActionError('Import a csTimer backup before continuing.')
      return false
    }
    const target = chooseImportedMainSession({
      sessions,
      importedSessionIds: checkpoint.sessionIds ?? [],
      activeSessionId: sessionsData.activeSessionId,
      mainEvent,
    })
    if (!target) {
      setActionError('Choose an event represented by the imported sessions.')
      return false
    }
    setBusy(true)
    setActionError(null)
    const basedOn = sessionsRef.current
    const committed = await onCommitSetup(
      { ...basedOn, activeSessionId: target.id },
      settingsRef.current,
      basedOn,
    )
    setBusy(false)
    if (!committed) {
      setActionError(
        'CubeLab could not save the imported setup. Check browser storage and retry.',
      )
      return false
    }
    patchDraft({ mainEvent, localCommitted: true, stage: 'sync' })
    return true
  }, [mainEvent, onCommitSetup, patchDraft, sessions, sessionsData.activeSessionId])

  const handleConnectForSync = useCallback(async () => {
    if (!transport) {
      setSyncOutcome('failed')
      setSyncError('Google Drive is not configured for this build.')
      return
    }
    setSyncError(null)
    setSyncOutcome('connecting')
    try {
      const result = await drive.connect({
        offerRestore: draftRef.current?.path === 'returning',
      })
      if ('redirecting' in result && result.redirecting) {
        return
      }
      if (!result.ok) {
        setSyncOutcome('failed')
        setSyncError(result.error)
        return
      }
      setSyncOutcome('found')
      if (draftRef.current?.path === 'returning') {
        patchDraft({ path: 'returning', stage: 'restore' })
        setStage('restore')
      }
    } catch (error) {
      setSyncOutcome('failed')
      setSyncError(error instanceof Error ? error.message : 'Could not read Google Drive.')
    }
  }, [drive, patchDraft, transport])

  const restoreReturningBackup = async (request: DriveRestoreRequest, fileId: string) => {
    const data = await drive.confirmRestore(request, fileId)
    if (!data) return
    if (DEVICE_SPECIFIC_ONBOARDING_SETTINGS.length === 0) {
      finishWithSummary({
        path: 'returning',
        sessions: data.sessions.length,
        solves: countSolves(data.sessions),
        mainEvent: data.sessions.find(session => session.id === data.activeSessionId)?.event ?? '333',
        backup: 'restored',
      })
      return
    }
    patchDraft({ path: 'returning', stage: 'device', localCommitted: undefined, selectedEvents: undefined, mainEvent: undefined, createdSessionIdsByEvent: undefined, importCheckpoint: undefined })
    setStage('device')
  }

  const finishFreshOrImport = useCallback(
    async (backupStatus: OnboardingCompletionSummary['backup']) => {
      const currentDraft = draftRef.current
      if (!currentDraft) return
      if (currentDraft.path === 'fresh') {
        const setup =
          freshSetup ??
          buildFreshSessionSetup({
            data: sessionsRef.current,
            events: selectedEvents,
            mainEvent,
            runId: currentDraft.runId,
            createdSessionIdsByEvent: currentDraft.createdSessionIdsByEvent,
          })
        if (setup) setFreshSetup(setup)
        finishWithSummary({
          path: 'fresh',
          sessions: setup?.configuredSessionIds.length ?? selectedEvents.length,
          solves: 0,
          events: selectedEvents.length,
          mainEvent,
          backup: backupStatus,
        })
        return
      }
      const checkpoint = currentDraft.importCheckpoint
      finishWithSummary({
        path: 'cstimer',
        sessions:
          checkpoint?.importedSessionCount ??
          sessionsRef.current.sessions.filter((session) =>
            checkpoint?.sessionIds?.includes(session.id),
          ).length,
        solves: checkpoint?.importedSolveCount ?? 0,
        mainEvent,
        backup: backupStatus,
      })
    },
    [
      finishWithSummary,
      freshSetup,
      mainEvent,
      selectedEvents,
    ],
  )

  const ensureLocalCommit = useCallback(async (): Promise<boolean> => {
    if (localCommitRef.current) return localCommitRef.current
    const currentDraft = draftRef.current
    if (!currentDraft) return false
    if (currentDraft.localCommitted) return true
    const promise = (async () => {
      if (currentDraft.path === 'fresh') {
        const setup = await commitFreshSetup()
        return Boolean(setup)
      }
      if (currentDraft.path === 'cstimer') {
        return commitImportedSetup()
      }
      return true
    })()
    localCommitRef.current = promise
    try {
      return await promise
    } finally {
      localCommitRef.current = null
    }
  }, [commitFreshSetup, commitImportedSetup])

  const handleFinishSetup = useCallback(async () => {
    const currentDraft = draftRef.current
    if (!currentDraft || backupBusy) return
    if (currentDraft.path === 'returning') {
      onSkip()
      return
    }
    setBusy(true)
    const committed = await ensureLocalCommit()
    setBusy(false)
    if (!committed) return
    await finishFreshOrImport(drive.connected ? 'connected' : 'not-connected')
  }, [backupBusy, drive.connected, ensureLocalCommit, finishFreshOrImport, onSkip])

  const handleReturningConnect = useCallback(
    async (chooseDifferentAccount = false) => {
      if (!transport) {
        setSyncOutcome('failed')
        setSyncError('Google Drive is not configured for this build.')
        return
      }
      if (drive.busy || drive.restoreRequest) return
      if (chooseDifferentAccount && transport.isConnected()) {
        drive.disconnect()
      }
      setSyncOutcome('connecting')
      setSyncError(null)
      setShowBackupList(false)
      setStage('restore')
      patchDraft({ path: 'returning', stage: 'restore' })
      await handleConnectForSync()
    },
    [drive, handleConnectForSync, patchDraft, transport],
  )

  const handleStartFreshFromNoCloud = () => {
    beginPath('fresh', 'events')
  }

  const handleImportFromNoCloud = () => {
    beginPath('cstimer', 'import')
  }

  const handleWelcomeFresh = () => {
    beginPath('fresh', 'events')
  }

  const handleWelcomeImport = () => {
    beginPath('cstimer', 'import')
  }

  const handleWelcomeReturning = () => {
    beginPath('returning', 'signin')
  }

  const handleEventsContinue = () => {
    if (selectedEvents.length === 0) {
      setEventError('Select at least one event.')
      return
    }
    patchDraft({
      path: 'fresh',
      stage: 'settings',
      selectedEvents,
      mainEvent,
    })
    setStage('settings')
  }

  const handleSettingsContinue = useCallback(async () => {
    const currentDraft = draftRef.current
    if (!currentDraft) return
    setActionError(null)
    patchDraft({ stage: 'appearance', mainEvent })
    setStage('appearance')
  }, [mainEvent, patchDraft])

  const handleAppearanceContinue = useCallback(async () => {
    const currentDraft = draftRef.current
    if (!currentDraft) return
    setActionError(null)
    if (currentDraft.path === 'cstimer') {
      const committed = await commitImportedSetup()
      if (!committed) return
    } else {
      patchDraft({ stage: 'sync', mainEvent })
    }
    setStage('sync')
  }, [commitImportedSetup, mainEvent, patchDraft])

  const handleBackFromAppearance = () => {
    setStage('settings')
  }

  const handleBackFromSettings = () => {
    const path = draftRef.current?.path
    setStage(path === 'cstimer' ? 'import' : 'events')
  }

  const handleDeviceFinish = () => {
    const data = sessionsRef.current
    const active =
      data.sessions.find((session) => session.id === data.activeSessionId) ??
      data.sessions[0]
    if (!active) {
      setActionError('No restored session is available.')
      return
    }
    finishWithSummary({
      path: 'returning',
      sessions: data.sessions.length,
      solves: countSolves(data.sessions),
      mainEvent: active.event ?? '333',
      backup: 'restored',
    })
  }

  // Import file handling -----------------------------------------------------

  const existingImportNames = useMemo(
    () =>
      sessions
        .filter((session) => !isUntouchedDefaultSession(session))
        .map((session) => session.name),
    [sessions],
  )

  const prepareFile = useCallback(
    async (file: File) => {
      setActionError(null)
      setImportNotice(null)
      if (file.size > MAX_BACKUP_BYTES) {
        setActionError('That backup is larger than 10 MB.')
        return
      }
      const readId = importReadRef.current + 1
      importReadRef.current = readId
      setBusy(true)
      try {
        const raw = await file.text()
        if (readId !== importReadRef.current) return
        // The csTimer parser and native-backup parser are loaded only when the
        // user actually selects a file, keeping Start Fresh/returning onboarding
        // free of import code.
        const { analyzeCsTimerBackup, isCsTimerBackup } = await import(
          '../lib/csTimerImport'
        )
        if (!isCsTimerBackup(raw)) {
          const { parseBackup } = await import('../lib/backup')
          const native = parseBackup(raw)
          setActionError(
            native.ok
              ? 'That is a CubeLab backup. Use Settings → Backup & restore to restore it.'
              : 'That file is not a csTimer backup.',
          )
          return
        }
        const analyzed = analyzeCsTimerBackup(raw, {
          existingSessionNames: existingImportNames,
        })
        if (!analyzed.ok) {
          setActionError(analyzed.error)
          return
        }
        setImportRaw(raw)
        setImportFileName(file.name)
        setImportPreview(analyzed.preview)
      } catch {
        if (readId === importReadRef.current) {
          setActionError('Could not read that file.')
        }
      } finally {
        if (readId === importReadRef.current) setBusy(false)
      }
    },
    [existingImportNames],
  )

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) await prepareFile(file)
  }

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setImportDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) await prepareFile(file)
  }

  const handleCancelImportPreview = () => {
    setImportPreview(null)
    setImportRaw(null)
    setImportFileName('')
    setActionError(null)
    setImportNotice(null)
  }

  const handleConfirmImport = async () => {
    if (!importRaw || !importPreview || importInFlightRef.current) return
    importInFlightRef.current = true
    try {
      const { parseCsTimerBackup } = await import('../lib/csTimerImport')
      const parsed = parseCsTimerBackup(importRaw, settings, {
        existingSessionNames: existingImportNames,
      })
      if (!parsed.ok) {
        setActionError(parsed.error)
        setImportPreview(null)
        setImportRaw(null)
        return
      }
      if (previewIdentity(parsed.preview) !== previewIdentity(importPreview)) {
        setImportPreview(parsed.preview)
        setImportNotice(
          'Some session names changed to avoid conflicts. Review the updated list, then import again.',
        )
        return
      }

      const checkpoint: OnboardingImportCheckpoint = {
        status: 'committing',
        fileName: importFileName,
        beforeSessionIds: sessions.map((session) => session.id),
        preview: parsed.preview.sessions.map((session) => ({
          sessionNumber: session.sessionNumber,
          name: session.name,
          event: session.event,
          solveCount: session.solveCount,
        })),
        importedSessionCount: parsed.preview.totalSessions,
        importedSolveCount: parsed.preview.totalSolves,
      }
      patchDraft({
        path: 'cstimer',
        stage: 'import',
        importCheckpoint: checkpoint,
        mainEvent: resolveMainEvent(importedPreviewEvents(checkpoint)),
        selectedEvents: undefined,
      })
      setBusy(true)
      setActionError(null)
      const result = await onImportBackup(parsed.backup)
      setBusy(false)
      if (!result.ok) {
        setActionError(result.error)
        patchDraft({ importCheckpoint: undefined, stage: 'import' })
        return
      }
      const committedCheckpoint: OnboardingImportCheckpoint = {
        ...checkpoint,
        status: 'committed',
        sessionIds: result.importedSessionIds,
      }
      patchDraft({
        path: 'cstimer',
        stage: 'settings',
        importCheckpoint: committedCheckpoint,
        mainEvent: resolveMainEvent(importedPreviewEvents(committedCheckpoint)),
      })
      setImportPreview(null)
      setImportRaw(null)
      setImportNotice(null)
      setStage('settings')
    } catch {
      setActionError(
        'Could not load the csTimer importer. Check your connection and retry.',
      )
    } finally {
      importInFlightRef.current = false
    }
  }

  // Focus containment --------------------------------------------------------

  const handleShellKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && mode === 'reopen') {
      event.preventDefault()
      if (!backupBusy) onClose()
      return
    }
    if (event.key !== 'Tab') return
    const shell = shellRef.current
    if (!shell) return
    const focusable = [
      ...shell.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ),
    ].filter(
      (element) =>
        element.offsetParent !== null ||
        element.getClientRects().length > 0,
    )
    if (focusable.length === 0) return
    const first = focusable[0]!
    const last = focusable[focusable.length - 1]!
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  // Rendering ---------------------------------------------------------------

  const progressSteps =
    draft?.path === 'returning'
      ? ['Google', 'Restore', 'Device']
      : draft?.path === 'cstimer'
        ? ['Import', 'Settings', 'Appearance', 'Backup']
        : ['Events', 'Settings', 'Appearance', 'Backup']
  const progressStageIndex =
    draft?.path === 'returning'
      ? stage === 'signin'
        ? 0
        : stage === 'restore'
          ? 1
          : 2
      : stage === 'events' || stage === 'import'
        ? 0
        : stage === 'settings'
          ? 1
          : stage === 'appearance'
            ? 2
            : 3
  const showProgress =
    stage !== 'welcome' && stage !== 'complete' && draft !== null

  const stageTitle =
    stage === 'welcome'
      ? 'Welcome to CubeLab'
      : stage === 'events'
        ? 'Select your events'
        : stage === 'import'
          ? 'Import from csTimer'
          : stage === 'settings'
            ? 'Set up CubeLab'
            : stage === 'appearance'
              ? 'Make it yours'
              : stage === 'sync'
              ? 'Protect your progress'
              : stage === 'signin'
                ? 'Welcome Back'
                : stage === 'restore'
                  ? 'Restore your CubeLab data'
                  : stage === 'device'
                    ? 'Device settings'
                    : "You're all set!"

  return (
    <>
    <div
      ref={shellRef}
      className="onboarding-screen"
      onKeyDown={handleShellKeyDown}
    >
      <div className="onboarding-topbar">
        <div className="onboarding-brand">
          <span className="brand-mark">
            <CubeMark size={24} />
          </span>
          <span>CubeLab</span>
        </div>
        {mode === 'reopen' ? (
          <Button
            type="button"
            className="onboarding-text-button"
            onClick={onClose}
            disabled={backupBusy}
          >
            Close setup
          </Button>
        ) : null}
      </div>

      <main className="onboarding-main">
        {showProgress ? (
          <nav className="onboarding-progress" aria-label="Setup progress">
            <ol>
              {progressSteps.map((label, index) => (
                <li
                  key={label}
                  className={
                    index === progressStageIndex
                      ? 'is-current'
                      : index < progressStageIndex
                        ? 'is-complete'
                        : ''
                  }
                  aria-current={index === progressStageIndex ? 'step' : undefined}
                >
                  <span className="onboarding-progress-number" aria-hidden="true">
                    {index < progressStageIndex ? (
                      <CheckIcon size={11} />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}

        <section
          className={`onboarding-panel${stage === 'welcome' ? ' is-wide' : ''}${
            stage === 'complete' ? ' is-complete' : stage === 'appearance' || stage === 'sync' ? ' is-compact-step' : ''
          }${exiting ? ' is-exiting' : ''}`}
          aria-labelledby="onboarding-heading"
          key={stage}
        >
          {stage !== 'complete' ? (
            <header className="onboarding-heading">
              <h1 id="onboarding-heading" ref={headingRef} tabIndex={-1}>
                {stageTitle}
              </h1>
              <p>
                {stage === 'welcome'
                  ? 'Time your solves, track your averages, and practice algorithms. Back up to Google Drive if you choose.'
                  : stage === 'events'
                    ? 'Pick the puzzles you want ready to time. Each one gets its own session.'
                    : stage === 'import'
                      ? 'Bring your csTimer sessions and solves into CubeLab.'
                      : stage === 'settings'
                        ? 'A few preferences now. Everything stays changeable in Settings.'
                        : stage === 'appearance'
                          ? 'Choose how CubeLab looks. You can change this anytime in Settings.'
                          : stage === 'sync'
                            ? 'Your solves are saved in this browser. Connect Google Drive to keep a backup of your data.'
                            : stage === 'signin'
                            ? 'Sign in to restore your CubeLab data.'
                            : stage === 'restore'
                              ? 'Choose the backup you want to restore.'
                              : stage === 'device'
                                ? 'Choose the display preferences for this browser.'
                                : ''}
              </p>
            </header>
          ) : null}

          {actionError ? (
            <Alert className="onboarding-error" role="alert" data-testid="onboarding-error">
              {actionError}
            </Alert>
          ) : null}

          {stage === 'welcome' ? (
            <div className="onboarding-welcome">
              <div className="onboarding-paths">
                <Button
                  type="button"
                  className="onboarding-path"
                  onClick={handleWelcomeFresh}
                  data-testid="onboarding-start-fresh"
                >
                  <span className="onboarding-path-copy">
                    <span className="onboarding-path-title">Start Fresh</span>
                    <span className="onboarding-path-description">
                      Choose your events, create your sessions, and get started.
                    </span>
                  </span>
                  <ChevronRightIcon size={16} />
                </Button>
                <Button
                  type="button"
                  className="onboarding-path"
                  onClick={handleWelcomeImport}
                  data-testid="onboarding-import-cstimer"
                >
                  <span className="onboarding-path-copy">
                    <span className="onboarding-path-title">
                      Import from csTimer
                    </span>
                    <span className="onboarding-path-description">
                      Bring your existing sessions and solves into CubeLab.
                    </span>
                  </span>
                  <ChevronRightIcon size={16} />
                </Button>
                <Button
                  type="button"
                  className="onboarding-path"
                  onClick={handleWelcomeReturning}
                  data-testid="onboarding-returning"
                >
                  <span className="onboarding-path-copy">
                    <span className="onboarding-path-title">
                      Already Use CubeLab?
                    </span>
                    <span className="onboarding-path-description">
                      Restore a complete Google Drive backup.
                    </span>
                  </span>
                  <ChevronRightIcon size={16} />
                </Button>
              </div>
              {mode === 'first-run' ? (
                <Button
                  type="button"
                  className="onboarding-skip"
                  onClick={onSkip}
                  data-testid="onboarding-skip"
                >
                  Skip Setup
                </Button>
              ) : (
                <Button
                  type="button"
                  className="onboarding-skip"
                  onClick={onClose}
                >
                  Return to CubeLab
                </Button>
              )}
              <LegalLinks className="onboarding-legal-links" />
            </div>
          ) : null}

          {stage === 'events' ? (
            <div className="onboarding-step">
              <fieldset className="onboarding-fieldset">
                <legend className="sr-only">Events</legend>
                <div className="onboarding-event-grid">
                  {CUBELAB_EVENTS.map((event) => {
                    const selected = selectedEventSet.has(event.id)
                    return (
                      <label
                        key={event.id}
                        className={`onboarding-event${selected ? ' is-selected' : ''}`}
                        data-testid={`onboarding-event-card-${event.id}`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => handleToggleEvent(event.id)}
                          data-testid={`onboarding-event-${event.id}`}
                        />
                        <span>{event.label}</span>
                        {selected ? (
                          <CheckIcon size={12} className="onboarding-event-check" />
                        ) : null}
                      </label>
                    )
                  })}
                </div>
              </fieldset>
              {eventError ? (
                <p className="onboarding-note is-warning" role="status">
                  {eventError}
                </p>
              ) : (
                <p className="onboarding-note">
                  At least one event stays selected.
                </p>
              )}
              <div className="onboarding-actions">
                <Button
                  type="button"
                  className="button button-secondary"
                  onClick={goToWelcome}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  className="button button-primary"
                  onClick={handleEventsContinue}
                  data-testid="onboarding-events-continue"
                >
                  Continue
                </Button>
              </div>
            </div>
          ) : null}

          {stage === 'import' ? (
            <div className="onboarding-step">
              {importPreview ? (
                <div className="onboarding-import-preview">
                  <div className="onboarding-import-summary">
                    <span>
                      <strong>{formatCount(importPreview.totalSessions)}</strong>{' '}
                      {plural(importPreview.totalSessions, 'session', 'sessions')}
                    </span>
                    <span>
                      <strong>{formatCount(importPreview.totalSolves)}</strong>{' '}
                      {plural(importPreview.totalSolves, 'solve', 'solves')}
                    </span>
                    {importPreview.hasUnknown && (
                      <span className="settings-hint onboarding-misc-hint">
                        MISC
                        <Button
                          type="button"
                          className="settings-hint-trigger"
                          aria-label="About MISC"
                          aria-describedby="onboarding-misc-tip"
                        >
                          ?
                        </Button>
                        <span id="onboarding-misc-tip" className="settings-hint-bubble" role="tooltip">
                          Unsupported scramble types go into MISC. When CubeLab adds
                          support, it automatically moves eligible sessions to the
                          matching event the next time you open the app.
                        </span>
                      </span>
                    )}
                  </div>
                  <div
                    className="onboarding-import-scroll"
                    role="region"
                    aria-label="Sessions in this csTimer backup"
                    tabIndex={0}
                  >
                    <Table className="onboarding-import-table">
                      <caption className="sr-only">
                        Session names, events and solve counts in this csTimer
                        backup
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">Session</th>
                          <th scope="col">Event</th>
                          <th scope="col">Solves</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.sessions.map((session) => (
                          <tr key={`${session.sessionNumber}-${session.index}`}>
                            <th scope="row" title={session.name}>
                              <span className="onboarding-cs-name">
                                {session.name}
                              </span>
                              {session.phaseCount ? (
                                <span className="competition-format-badge">{session.phaseCount} phases</span>
                              ) : null}
                            </th>
                            <td>{session.eventLabel}</td>
                            <td>{formatCount(session.solveCount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                  {importPreview.unreadablePhaseCount > 0 ? (
                    <p className="onboarding-note">
                      {unreadablePhasesNote(importPreview.unreadablePhaseCount)}
                    </p>
                  ) : null}
                  {importNotice ? (
                    <p className="onboarding-note" role="status">
                      {importNotice}
                    </p>
                  ) : null}
                  <div className="onboarding-actions">
                    <Button
                      type="button"
                      className="button button-secondary"
                      onClick={handleCancelImportPreview}
                      disabled={busy}
                    >
                      Choose another file
                    </Button>
                    <Button
                      type="button"
                      className="button button-primary"
                      onClick={handleConfirmImport}
                      disabled={busy}
                      data-testid="onboarding-import-confirm"
                    >
                      {busy
                        ? 'Importing…'
                        : `Import ${formatCount(
                            importPreview.totalSessions,
                          )} ${plural(
                            importPreview.totalSessions,
                            'session',
                            'sessions',
                          )}`}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,text/plain"
                    hidden
                    data-testid="onboarding-import-file"
                    onChange={handleFileChange}
                  />
                  <div
                    className={`onboarding-dropzone${importDragging ? ' is-dragging' : ''}`}
                    onDragOver={(event) => {
                      event.preventDefault()
                      setImportDragging(true)
                    }}
                    onDragLeave={() => setImportDragging(false)}
                    onDrop={handleDrop}
                  >
                    <p>
                      Drop a csTimer <code>.txt</code> file here, or choose one.
                    </p>
                    <Button
                      type="button"
                      className="button button-primary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={busy}
                      data-testid="onboarding-choose-file"
                    >
                      {busy ? 'Reading…' : 'Choose csTimer file'}
                    </Button>
                  </div>
                  {importNotice ? (
                    <p className="onboarding-note" role="status">
                      {importNotice}
                    </p>
                  ) : null}
                  <div className="onboarding-actions">
                    <Button
                      type="button"
                      className="button button-secondary"
                      onClick={goToWelcome}
                    >
                      Back
                    </Button>
                  </div>
                </>
              )}
              {draft?.importCheckpoint?.status === 'committed' && !importPreview ? (
                <div className="onboarding-imported-state">
                  <p className="onboarding-note">
                    This csTimer file was already imported:{' '}
                    {countLabel(
                      draft.importCheckpoint.importedSessionCount,
                      'session',
                      'sessions',
                    )}{' '}
                    and{' '}
                    {countLabel(
                      draft.importCheckpoint.importedSolveCount,
                      'solve',
                      'solves',
                    )}
                    .
                  </p>
                  <Button
                    type="button"
                    className="button button-primary"
                    onClick={() => setStage('settings')}
                  >
                    Continue to settings
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {stage === 'settings' ? (
            <div className="onboarding-step">
              <div className="onboarding-preference-list">
                <div className="onboarding-preference">
                  <div className="onboarding-preference-copy">
                    <span className="onboarding-preference-title">
                      WCA inspection
                    </span>
                    <span className="onboarding-preference-description">
                      15 seconds before each solve.
                    </span>
                  </div>
                  <SwitchControl
                    checked={settings.inspectionEnabled}
                    aria-label="WCA inspection"
                    className="settings-switch"
                    onCheckedChange={() =>
                      onChangeSettings({
                        inspectionEnabled: !settings.inspectionEnabled,
                      })
                    } />
                </div>

                <fieldset className="onboarding-choice-group">
                  <legend>Hold to start</legend>
                  <HoldPresets
                    name="onboarding-hold"
                    value={settings.holdDurationMs}
                    onChange={holdDurationMs => onChangeSettings({ holdDurationMs })}
                  />
                  <label className="onboarding-custom-hold">
                    <span>Custom hold time</span>
                    <Input
                      type="number"
                      min={0}
                      max={10000}
                      step={50}
                      value={settings.holdDurationMs}
                      aria-label="Custom hold time in milliseconds"
                      data-testid="onboarding-custom-hold"
                      onChange={(event) =>
                        onChangeSettings({
                          holdDurationMs: Math.max(
                            0,
                            Math.min(10000, Number(event.target.value || 0)),
                          ),
                        })
                      }
                    />
                    <span>ms</span>
                  </label>
                  <HoldTestArea holdDurationMs={settings.holdDurationMs} />
                </fieldset>

                <fieldset className="onboarding-choice-group">
                  <legend>Timer update is:</legend>
                  <Segments name="onboarding-timer-update" label="Timer update" options={TIMER_UPDATE_OPTIONS}
                    value={settings.timerUpdateMode} onChange={timerUpdateMode => onChangeSettings({ timerUpdateMode })} />
                </fieldset>

                <div className="onboarding-preference">
                  <div className="onboarding-preference-copy">
                    <span className="onboarding-preference-title">
                      Blindfolded training
                    </span>
                    <span className="onboarding-preference-description">
                      Adds a Blindfolded tab for letter pairs, memos and timed solves. You can turn this on later in Settings.
                    </span>
                  </div>
                  <SwitchControl
                    checked={settings.blindTraining}
                    aria-label="Blindfolded training"
                    className="settings-switch"
                    data-testid="onboarding-blind-training"
                    onCheckedChange={() =>
                      onChangeSettings({
                        blindTraining: !settings.blindTraining,
                      })
                    } />
                </div>

              </div>

              {availableMainEvents.length > 0 && (
                <fieldset className="onboarding-choice-group onboarding-main-event">
                  <legend>Main Event</legend>
                  <div className="onboarding-main-event-grid">
                    {availableMainEvents.map((event) => (
                      <label
                        key={event}
                        className={`onboarding-main-event-option${
                          mainEvent === event ? ' is-selected' : ''
                        }`}
                        data-testid={`onboarding-main-card-${event}`}
                      >
                        <input
                          type="radio"
                          name="onboarding-main-event"
                          checked={mainEvent === event}
                          onChange={() => handleMainEventChange(event)}
                          data-testid={`onboarding-main-${event}`}
                        />
                        <span>{getEventLabel(event)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              <div className="onboarding-actions">
                <Button
                  type="button"
                  className="button button-secondary"
                  onClick={handleBackFromSettings}
                  disabled={busy}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  className="button button-primary"
                  onClick={() => void handleSettingsContinue()}
                  disabled={busy}
                  data-testid="onboarding-settings-continue"
                >
                  Continue
                </Button>
              </div>
            </div>
          ) : null}

          {stage === 'appearance' ? (
            <div className="onboarding-step">
              <fieldset className="onboarding-choice-group onboarding-appearance-group">
                <legend>Theme</legend>
                <div className="onboarding-theme-grid">
                  {THEME_CHOICES.map(({ value, label }) => (
                    <label key={value} className="onboarding-theme-card" data-testid={`onboarding-theme-card-${value}`}>
                      <input
                        type="radio"
                        name="onboarding-theme"
                        checked={settings.theme === value}
                        onChange={() => onChangeSettings({ theme: value })}
                        data-testid={`onboarding-theme-${value}`}
                      />
                      <span className={`onboarding-theme-art is-${value}`} aria-hidden="true">
                        <span className="onboarding-theme-chrome" />
                        <span className="onboarding-theme-surface" />
                        <span className="onboarding-theme-detail" />
                      </span>
                      <span className="onboarding-theme-label">
                        {label}
                        {settings.theme === value && <span className="onboarding-choice-check" aria-hidden="true"><CheckIcon size={12} /></span>}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="onboarding-choice-group onboarding-appearance-group">
                <legend>Accent color</legend>
                <div className="onboarding-accent-grid">
                  {ACCENT_CHOICES.map(({ value, label }) => (
                    <label key={value} className="onboarding-accent-card">
                      <input
                        type="radio"
                        name="onboarding-accent"
                        checked={!settings.appearance.accent && settings.accentColor === value}
                        onChange={() => onChangeSettings({
                          accentColor: value,
                          ...(settings.appearance.accent ? { appearance: { ...settings.appearance, accent: null } } : {}),
                        })}
                        data-testid={`onboarding-accent-${value}`}
                      />
                      <span className={`accent-sample accent-sample-${value}`} aria-hidden="true" />
                      <span>{label}</span>
                      {!settings.appearance.accent && settings.accentColor === value && <span className="onboarding-choice-check" aria-hidden="true"><CheckIcon size={12} /></span>}
                    </label>
                  ))}
                </div>
                {settings.appearance.accent && <p className="onboarding-note">Your custom accent is kept until you choose a preset.</p>}
                <p className="onboarding-note">More customization is available in Settings → Appearance.</p>
              </fieldset>
              <div className="onboarding-actions">
                <Button
                  type="button"
                  className="button button-secondary"
                  onClick={handleBackFromAppearance}
                  disabled={busy}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  className="button button-primary"
                  onClick={() => void handleAppearanceContinue()}
                  disabled={busy}
                  data-testid="onboarding-appearance-continue"
                >
                  {busy ? 'Saving…' : 'Continue'}
                </Button>
              </div>
            </div>
          ) : null}

          {stage === 'sync' ? (
            <div className="onboarding-step onboarding-backup-step" data-testid="onboarding-sync">
              <section className="onboarding-backup-card" aria-label="Google Drive backup">
                <header className="onboarding-backup-header">
                  <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
                    <path fill="#188038" d="M11 3h10L8 25H2l-2-4z"/>
                    <path fill="#fbbc04" d="M21 3 32 22l-5 8L11 3z"/>
                    <path fill="#4285f4" d="M8 22h24l-5 8H3z"/>
                  </svg>
                  <h2>Google Drive</h2>
                  <span data-testid="onboarding-backup-status" className={`backup-status-badge${drive.connected ? ' is-connected' : ''}`}>
                    <span className="backup-status-dot" aria-hidden="true"/>
                    {!drive.configured ? 'Unavailable' : drive.connected ? 'Connected' : drive.reconnecting || syncOutcome === 'connecting' ? 'Connecting…' : drive.remembered ? 'Authorization required' : 'Not connected'}
                  </span>
                </header>
                <p>Back up your solves, sessions, settings and Training history.</p>
                {!drive.connected && drive.configured && (
                  <Button type="button" className="button button-secondary onboarding-backup-connect"
                    data-testid="onboarding-backup-connect" disabled={backupBusy}
                    onClick={() => void handleConnectForSync()}>
                    {drive.busy || syncOutcome === 'connecting' ? 'Connecting…' : drive.remembered ? 'Reconnect Google Drive' : 'Connect Google Drive'}
                  </Button>
                )}
                {!drive.configured && <p className="onboarding-note">Google Drive is not configured for this build. You can still finish setup.</p>}
                {drive.message && drive.busy && <div className="onboarding-status" role="status"><span className="onboarding-spinner" aria-hidden="true" />{drive.message}</div>}
                {drive.busy && <TransferProgressBar progress={drive.progress} cancellable={drive.cancellable} onCancel={drive.cancelTransfer} />}
                {(drive.error || syncError) && <Alert className="onboarding-error" role="alert">{drive.error || syncError}</Alert>}
                {drive.connected && (
                  <>
                    <fieldset className="onboarding-choice-group onboarding-automatic-backup" disabled={backupBusy}>
                      <legend>Automatic backups</legend>
                      <Segments name="onboarding-backup-schedule" label="Automatic backups" options={BACKUP_SCHEDULE_CHOICES}
                        testPrefix="onboarding-schedule-" value={drive.schedule.mode} disabled={backupBusy}
                        onChange={value => drive.setScheduleMode(value)} />
                      {PERSONAL_BEST_KINDS.map(kind => (
                        <div key={kind} className="onboarding-pb-backup">
                          <span id={`onboarding-backup-after-pb-${kind}-label`}>Back up after a PB {kind}</span>
                          <SwitchControl className="settings-switch" data-testid={`onboarding-backup-after-pb-${kind}`}
                            aria-labelledby={`onboarding-backup-after-pb-${kind}-label`} checked={drive.personalBestBackup[kind]}
                            onCheckedChange={() => drive.setPersonalBestBackup(kind, !drive.personalBestBackup[kind])} />
                        </div>
                      ))}
                    </fieldset>
                    {drive.backupListAvailable ? (
                      drive.backups.length > 0 ? (
                        <>
                          <Button type="button" className="onboarding-text-button" data-testid="onboarding-backup-list-toggle"
                            aria-expanded={showBackupList} disabled={backupBusy}
                            onClick={() => setShowBackupList((shown) => !shown)}>
                            {showBackupList ? 'Hide backups' : 'View existing backups'}
                          </Button>
                          {showBackupList && <DriveBackupList backups={drive.backups} busy={backupBusy} transport={transport} onRequestRestore={drive.requestRestore} />}
                        </>
                      ) : <p className="onboarding-note">No complete backups yet.</p>
                    ) : !backupBusy && (
                      <Button type="button" className="button button-secondary" onClick={() => { setSyncError(null); void drive.refresh() }}>Retry backup list</Button>
                    )}
                  </>
                )}
              </section>
              <div className="onboarding-actions">
                <Button type="button" className="button button-secondary"
                  onClick={() => {
                    setSyncError(null)
                    setSyncOutcome('idle')
                    patchDraft({ stage: 'appearance' })
                    setStage('appearance')
                  }}
                  disabled={backupBusy || (draft?.path === 'fresh' && Boolean(draft.localCommitted))}>
                  Back
                </Button>
                <Button type="button" className="button button-primary" data-testid="onboarding-maybe-later"
                  disabled={backupBusy} onClick={() => void handleFinishSetup()}>
                  {busy
                    ? 'Saving…'
                    : syncOutcome === 'connecting' || drive.reconnecting
                      ? 'Connecting…'
                      : drive.connected
                        ? 'Finish setup'
                        : 'Continue without Google Drive'}
                </Button>
              </div>
              <p className="onboarding-note onboarding-backup-note">
                {drive.connected ? 'You can change your backup preferences anytime.' : 'You can connect later using the backup button on the timer page.'}
              </p>
            </div>
          ) : null}

          {stage === 'signin' ? (
            <div className="onboarding-step">
              <p className="onboarding-sync-lead">
                Use the same Google account you use for CubeLab on your other
                device.
              </p>
              <div className="onboarding-actions is-start">
                <Button
                  type="button"
                  className="button button-primary"
                  onClick={() => void handleReturningConnect()}
                  data-testid="onboarding-returning-connect"
                >
                  Connect with Google
                </Button>
                <Button
                  type="button"
                  className="button button-secondary"
                  onClick={goToWelcome}
                >
                  Back
                </Button>
              </div>
              {syncOutcome === 'failed' && syncError ? (
                <Alert className="onboarding-error" role="alert">
                  {syncError}
                </Alert>
              ) : null}
              {!transport ? (
                <p className="onboarding-note is-warning">
                  Google Drive is not configured for this build. You can still
                  start fresh or import from csTimer.
                </p>
              ) : null}
            </div>
          ) : null}

          {stage === 'restore' ? (
            <div className="onboarding-step">
              {syncOutcome === 'connecting' ? (
                <div className="onboarding-status" role="status">
                  <span className="onboarding-spinner" aria-hidden="true" />
                  Connecting to Google Drive…
                </div>
              ) : null}
              {drive.connected && drive.backupListAvailable && drive.backups.length > 0 ? (
                <div className="onboarding-cloud-found">
                  <h2>Choose a complete backup</h2>
                  <DriveBackupList backups={drive.backups} busy={drive.busy} transport={transport} onRequestRestore={drive.requestRestore} />
                  <div className="onboarding-actions is-start">
                    <Button
                      type="button"
                      className="button button-secondary"
                      onClick={onSkip}
                      disabled={drive.busy}
                    >
                      Continue without restoring
                    </Button>
                  </div>
                </div>
              ) : null}
              {drive.connected && drive.backupListAvailable && drive.backups.length === 0 && !drive.busy && syncOutcome !== 'connecting' ? (
                <div className="onboarding-cloud-none">
                  <h2>No complete backup found</h2>
                  <p>
                    This Google account has no CubeLab complete backup. Older sync
                    files are left in place and are not restored automatically.
                  </p>
                  <div className="onboarding-actions is-start">
                    <Button type="button" className="button button-secondary" onClick={() => void handleReturningConnect(true)}>
                      Try another Google account
                    </Button>
                    <Button type="button" className="button button-secondary" onClick={handleStartFreshFromNoCloud}>
                      Start Fresh
                    </Button>
                    <Button type="button" className="button button-secondary" onClick={handleImportFromNoCloud}>
                      Import from csTimer
                    </Button>
                  </div>
                </div>
              ) : null}
              {drive.error && syncOutcome !== 'failed' ? (
                <Alert className="onboarding-error" role="alert">{drive.error}</Alert>
              ) : null}
              {!drive.busy && syncOutcome !== 'connecting' && syncOutcome !== 'failed' && !drive.connected ? (
                <Button
                  type="button"
                  className="button button-primary"
                  onClick={() => void handleReturningConnect()}
                  data-testid="onboarding-returning-connect"
                >
                  Connect with Google
                </Button>
              ) : null}
              {drive.busy && syncOutcome !== 'connecting' ? (
                <div className="onboarding-status" role="status">
                  <span className="onboarding-spinner" aria-hidden="true" />
                  {drive.message}
                </div>
              ) : null}
              {drive.busy ? <TransferProgressBar progress={drive.progress} cancellable={drive.cancellable} onCancel={drive.cancelTransfer} /> : null}
              {syncOutcome === 'failed' ? (
                <div className="onboarding-sync-error" role="alert">
                  <h2>Restore did not complete</h2>
                  <p>{syncError || 'Google Drive could not be reached.'}</p>
                  <div className="onboarding-actions is-start">
                    <Button
                      type="button"
                      className="button button-primary"
                      onClick={() => void handleReturningConnect()}
                      disabled={drive.busy}
                    >
                      Retry
                    </Button>
                    <Button
                      type="button"
                      className="button button-secondary"
                      onClick={onSkip}
                    disabled={drive.busy}
                    >
                      Continue without restoring
                    </Button>
                  </div>
                  <p className="onboarding-note">
                    Your cloud data is unchanged. Start fresh or import a
                    backup later from Settings.
                  </p>
                </div>
              ) : null}
              <div className="onboarding-actions">
                <Button
                  type="button"
                  className="button button-secondary"
                  onClick={goToWelcome}
                  disabled={drive.busy}
                >
                  Back
                </Button>
              </div>
            </div>
          ) : null}

          {stage === 'device' ? (
            <div className="onboarding-step">
              <fieldset className="onboarding-choice-group">
                <legend>Scramble view</legend>
                <Segments name="onboarding-draw-scramble" label="Scramble view" options={DRAW_SCRAMBLE_OPTIONS}
                  value={drawScrambleMode} onChange={onDrawScrambleModeChange} />
                <p className="onboarding-note">
                  Choose your preferred scramble view after restoring your backup.
                </p>
              </fieldset>
              <div className="onboarding-actions">
                <Button
                  type="button"
                  className="button button-primary"
                  onClick={handleDeviceFinish}
                  data-testid="onboarding-device-finish"
                >
                  Finish setup
                </Button>
              </div>
            </div>
          ) : null}

          {stage === 'complete' && completion ? (
            <div className="onboarding-complete">
              <span className="onboarding-complete-icon" aria-hidden="true">
                <CheckIcon size={22} />
              </span>
              <h1 id="onboarding-heading" ref={headingRef} tabIndex={-1}>
                You're all set!
              </h1>
              <p>Your CubeLab setup is ready.</p>
              <dl className="onboarding-summary" aria-live="polite">
                {completion.path === 'fresh' ? (
                  <>
                    <div>
                      <dt>Events selected</dt>
                      <dd>{completion.events ?? completion.sessions}</dd>
                    </div>
                    <div>
                      <dt>Sessions ready</dt>
                      <dd>{completion.sessions}</dd>
                    </div>
                  </>
                ) : completion.path === 'cstimer' ? (
                  <>
                    <div>
                      <dt>Imported sessions</dt>
                      <dd>{formatCount(completion.sessions)}</dd>
                    </div>
                    <div>
                      <dt>Imported solves</dt>
                      <dd>{formatCount(completion.solves)}</dd>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <dt>Restored sessions</dt>
                      <dd>{formatCount(completion.sessions)}</dd>
                    </div>
                    <div>
                      <dt>Restored solves</dt>
                      <dd>{formatCount(completion.solves)}</dd>
                    </div>
                  </>
                )}
                {completion.mainEvent && completion.mainEvent !== 'misc' && (
                  <div>
                    <dt>Main Event</dt>
                    <dd>{getEventLabel(completion.mainEvent)}</dd>
                  </div>
                )}
                <div>
                  <dt>Google Drive</dt>
                  <dd>
                    {completion.backup === 'restored'
                      ? 'Backup restored'
                      : completion.backup === 'connected'
                        ? 'Connected'
                        : 'Not connected'}
                  </dd>
                </div>
              </dl>
              <Button
                type="button"
                className="button button-primary onboarding-complete-dismiss"
                data-testid="onboarding-complete-dismiss"
                onClick={finishNow}
              >
                Skip to timer
              </Button>
            </div>
          ) : null}
        </section>
      </main>
    </div>
    <DriveRestoreDialog
      request={drive.restoreRequest}
      transport={transport}
      mergeOnRestore={settings.experimentalBackupMerge}
      onCancel={(request, reason) => {
        if (!drive.cancelRestore(request) || request.kind !== 'connection') return
        if (reason === 'button' && draftRef.current?.path === 'returning') onSkip()
        else headingRef.current?.focus({ preventScroll: true })
      }}
      onConfirm={(request, fileId) => { void restoreReturningBackup(request, fileId) }}
    />
    </>
  )
}

/**
 * A small self-contained hold/start/stop trainer for the onboarding hold-time
 * step. It mirrors the real timer's hold gate without mounting the application
 * timer or recording a solve.
 */
function HoldTestArea({ holdDurationMs }: { holdDurationMs: number }) {
  const [phase, setPhase] = useState<'idle' | 'holding' | 'ready' | 'running' | 'result'>(
    'idle',
  )
  const [elapsedMs, setElapsedMs] = useState(0)
  const phaseRef = useRef(phase)
  const holdTimeoutRef = useRef<number | null>(null)
  const frameRef = useRef<number | null>(null)
  const startedAtRef = useRef(0)

  const setPhaseSafe = (next: typeof phase) => {
    phaseRef.current = next
    setPhase(next)
  }

  const cancelFrame = () => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
  }

  const clearHold = () => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current)
      holdTimeoutRef.current = null
    }
  }

  useEffect(
    () => () => {
      clearHold()
      cancelFrame()
    },
    [],
  )

  // oxlint-disable-next-line react/purity -- animation-frame timing is inherently impure
  const tick = () => {
    frameRef.current = null
    if (phaseRef.current !== 'running') return
    // oxlint-disable-next-line react/purity -- rAF timing is inherently impure
    setElapsedMs(performance.now() - startedAtRef.current)
    frameRef.current = window.requestAnimationFrame(tick)
  }

  const begin = () => {
    if (phaseRef.current === 'holding' || phaseRef.current === 'ready') return
    if (phaseRef.current === 'running') {
      cancelFrame()
      setPhaseSafe('result')
      return
    }
    if (phaseRef.current === 'result') {
      setElapsedMs(0)
      setPhaseSafe('idle')
      return
    }
    setElapsedMs(0)
    setPhaseSafe('holding')
    holdTimeoutRef.current = window.setTimeout(() => {
      holdTimeoutRef.current = null
      if (phaseRef.current === 'holding') setPhaseSafe('ready')
    }, Math.max(0, holdDurationMs))
  }

  const release = () => {
    if (phaseRef.current !== 'holding' && phaseRef.current !== 'ready') return
    clearHold()
    if (phaseRef.current !== 'ready') {
      setPhaseSafe('idle')
      return
    }
    startedAtRef.current = performance.now()
    setElapsedMs(0)
    setPhaseSafe('running')
    frameRef.current = window.requestAnimationFrame(tick)
  }

  const cancel = () => {
    clearHold()
    cancelFrame()
    if (phaseRef.current === 'running') return
    setElapsedMs(0)
    setPhaseSafe('idle')
  }

  const label =
    phase === 'holding'
      ? 'Keep holding…'
      : phase === 'ready'
        ? 'Ready — release to start'
        : phase === 'running'
          ? 'Running — press to stop'
          : phase === 'result'
            ? 'Press to try again'
            : 'Hold here, or press and hold Space'

  return (
    <div className="onboarding-hold-test">
      <button
        type="button"
        className={`onboarding-hold-surface is-${phase}`}
        aria-label="Hold to start test"
        aria-describedby="onboarding-hold-test-help"
        data-testid="onboarding-hold-test"
        onPointerDown={(event) => {
          if (event.pointerType === 'mouse' && event.button !== 0) return
          event.preventDefault()
          event.currentTarget.setPointerCapture?.(event.pointerId)
          begin()
        }}
        onPointerUp={(event) => {
          event.preventDefault()
          release()
        }}
        onPointerCancel={cancel}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            cancel()
            return
          }
          if (event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) begin()
        }}
        onKeyUp={(event) => {
          if (event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          release()
        }}
        onBlur={cancel}
      >
        {phase === 'running' || phase === 'result'
          ? `${(elapsedMs / 1000).toFixed(2)} s`
          : '12.34'}
      </button>
      <span className="onboarding-note" id="onboarding-hold-test-help" role="status">
        {label}
      </span>
    </div>
  )
}
