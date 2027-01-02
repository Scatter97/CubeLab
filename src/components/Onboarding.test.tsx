import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Backup } from '../lib/backup'
import type { DriveTransport } from '../lib/driveTransport'
import type { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import { DEFAULT_SETTINGS } from '../lib/storage'
import type { SessionsData, Settings } from '../types'
import { createOnboardingDraft } from '../lib/onboarding'
import { Onboarding } from './Onboarding'

function defaultSessions(): SessionsData {
  return {
    activeSessionId: 'default',
    sessions: [
      {
        id: 'default',
        name: 'Session 1',
        isAutoCreatedDefault: true,
        createdAt: 10,
        updatedAt: 10,
        solves: [],
      },
    ],
  }
}

function createDrive() {
  return {
    configured: false,
    connected: false,
    busy: false,
    backingUp: false,
    renamingId: null,
    renameBackup: vi.fn(async () => true),
    reconnecting: false,
    remembered: false,
    error: null,
    message: null,
    progress: null,
    cancellable: false,
    cancelTransfer: vi.fn(),
    restoreRetry: null,
    retryable: false,
    backups: [],
    backupListAvailable: false,
    restoreRequest: null,
    status: { version: 1 as const, lastBackupAt: null, lastBackupId: null, lastRestoreAt: null },
    currentBackup: null,
    waitingSeal: null,
    inflightInvalid: false,
    signInNotice: null,
    signInNow: vi.fn(),
    dismissSignInNotice: vi.fn(),
    schedule: {
      version: 1 as const,
      mode: 'off' as const,
      pending: 0,
      duringSeal: 0,
      awaiting: [],
      sealing: false,
      sealToken: 0,
    },
    setScheduleMode: vi.fn(),
    personalBestBackup: { single: true, ao5: true, ao12: true },
    setPersonalBestBackup: vi.fn(),
    connect: vi.fn<ReturnType<typeof useFullDriveBackup>['connect']>(async () => ({ ok: true, backups: [] })),
    disconnect: vi.fn(),
    backupNow: vi.fn(async () => {}),
    discardUnfinished: vi.fn(async () => {}),
    requestRestore: vi.fn(),
    confirmRestore: vi.fn(async () => undefined),
    cancelRestore: vi.fn(() => true),
    refresh: vi.fn(async () => {}),
  }
}

function baseProps(overrides: {
  sessionsData?: SessionsData
  settings?: Settings
  drive?: ReturnType<typeof createDrive>
  transport?: DriveTransport | null
  onCommitSetup?: (
    sessionsData: SessionsData,
    settingsData: Settings,
  ) => Promise<boolean>
  onImportBackup?: (
    backup: Backup,
  ) => Promise<
    { ok: true; importedSessionIds: string[] } | { ok: false; error: string }
  >
  onMarkComplete?: () => void
  onSkip?: () => void
  onClose?: () => void
  onFinish?: () => void
} = {}) {
  return {
    mode: 'first-run' as const,
    sessionsData: overrides.sessionsData ?? defaultSessions(),
    settings: overrides.settings ?? DEFAULT_SETTINGS,
    drive: overrides.drive ?? createDrive(),
    transport: overrides.transport ?? null,
    drawScrambleMode: 'net' as const,
    onDrawScrambleModeChange: vi.fn(),
    onChangeSettings: vi.fn(),
    onCommitSetup: overrides.onCommitSetup ?? vi.fn(async () => true),
    onImportBackup:
      overrides.onImportBackup ??
      vi.fn(async () => ({ ok: true as const, importedSessionIds: ['import-1'] })),
    onMarkComplete: overrides.onMarkComplete ?? vi.fn(),
    onSkip: overrides.onSkip ?? vi.fn(),
    onClose: overrides.onClose ?? vi.fn(),
    onFinish: overrides.onFinish ?? vi.fn(),
  }
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Onboarding welcome and Start Fresh', () => {
  it('presents the three paths and skips without changing data', () => {
    const onSkip = vi.fn()
    render(<Onboarding {...baseProps({ onSkip })} />)
    expect(
      screen.getByRole('heading', { name: 'Welcome to CubeLab' }),
    ).toBeVisible()
    expect(screen.getByTestId('onboarding-start-fresh')).toBeVisible()
    expect(screen.getByTestId('onboarding-import-cstimer')).toBeVisible()
    expect(screen.getByTestId('onboarding-returning')).toBeVisible()
    fireEvent.click(screen.getByTestId('onboarding-skip'))
    expect(onSkip).toHaveBeenCalledOnce()
  })

  it('ignores a stale MISC Main Event when resuming setup', () => {
    const draft = {
      ...createOnboardingDraft('fresh', 'settings'),
      selectedEvents: ['misc', '333'],
      mainEvent: 'misc',
    }
    render(<Onboarding {...baseProps()} initialDraft={draft} />)
    expect(screen.getByTestId('onboarding-main-333')).toBeChecked()
    expect(screen.queryByTestId('onboarding-main-misc')).toBeNull()
  })

  it('selects 3×3 by default, prevents an empty selection, and commits one empty session per event', async () => {
    const onCommitSetup = vi.fn<
      (sessionsData: SessionsData, settingsData: Settings) => Promise<boolean>
    >(async () => true)
    const onMarkComplete = vi.fn()
    render(
      <Onboarding
        {...baseProps({ onCommitSetup, onMarkComplete })}
      />,
    )
    fireEvent.click(screen.getByTestId('onboarding-start-fresh'))

    const three = screen.getByTestId('onboarding-event-333') as HTMLInputElement
    expect(three.checked).toBe(true)
    fireEvent.click(three)
    expect(three.checked).toBe(true)
    expect(screen.getByText('Keep at least one event selected.')).toBeVisible()

    fireEvent.click(screen.getByTestId('onboarding-event-222'))
    expect((screen.getByTestId('onboarding-event-222') as HTMLInputElement).checked).toBe(
      true,
    )
    fireEvent.click(screen.getByTestId('onboarding-events-continue'))

    expect(
      screen.getByRole('heading', { name: 'Set up CubeLab' }),
    ).toBeVisible()
    expect(screen.getByText(/You can turn this on later in Settings/)).toBeVisible()
    expect(screen.getByTestId('onboarding-blind-training')).not.toBeChecked()
    expect(screen.getByTestId('onboarding-main-333')).toBeVisible()
    expect(screen.getByTestId('onboarding-main-222')).toBeVisible()
    fireEvent.click(screen.getByTestId('onboarding-main-222'))
    fireEvent.click(screen.getByTestId('onboarding-settings-continue'))
    expect(screen.getByRole('heading', { name: 'Make it yours' })).toBeVisible()
    fireEvent.click(screen.getByTestId('onboarding-appearance-continue'))

    expect(
      screen.getByRole('heading', { name: 'Protect your progress' }),
    ).toBeVisible()
    await act(async () => {
      fireEvent.click(screen.getByTestId('onboarding-maybe-later'))
    })

    await waitFor(() => {
      expect(onMarkComplete).toHaveBeenCalledOnce()
    })
    expect(onCommitSetup).toHaveBeenCalledOnce()
    const committed = onCommitSetup.mock.calls[0]![0]
    expect(committed.sessions).toHaveLength(2)
    expect(
      committed.sessions.map((session) => [session.name, session.event]),
    ).toEqual([
      ['3×3', '333'],
      ['2×2', '222'],
    ])
    expect(committed.activeSessionId).toBe(
      committed.sessions.find((session) => session.event === '222')!.id,
    )
    expect(
      screen.getByRole('heading', { name: "You're all set!" }),
    ).toBeVisible()
    expect(screen.getByText('Main Event')).toBeVisible()
    expect(screen.getByText('2×2')).toBeVisible()
    expect(screen.queryByRole('button', { name: /start cubing/i })).toBeNull()
  })

  it('offers only theme and accent preset cards with no timer preview or custom color editors', () => {
    const props = baseProps()
    render(<Onboarding {...props} />)
    fireEvent.click(screen.getByTestId('onboarding-start-fresh'))
    fireEvent.click(screen.getByTestId('onboarding-events-continue'))
    fireEvent.click(screen.getByTestId('onboarding-settings-continue'))
    expect(screen.getByRole('group', { name: 'Theme' })).toBeVisible()
    expect(screen.getByRole('group', { name: 'Accent color' })).toBeVisible()
    expect(screen.getAllByRole('radio')).toHaveLength(7)
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(props.onChangeSettings).toHaveBeenCalledWith({ theme: 'dark' })
    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }))
    expect(props.onChangeSettings).toHaveBeenLastCalledWith({ accentColor: 'blue' })
    expect(screen.queryByText('Timer colors')).not.toBeInTheDocument()
    expect(screen.queryByText('Custom accent')).not.toBeInTheDocument()
  })

  it('keeps existing custom colors unless an accent preset is explicitly chosen', () => {
    const settings = { ...DEFAULT_SETTINGS, appearance: { ...DEFAULT_SETTINGS.appearance, accent: '#123456', timerText: '#654321' } }
    const props = baseProps({ settings })
    render(<Onboarding {...props} />)
    fireEvent.click(screen.getByTestId('onboarding-start-fresh'))
    fireEvent.click(screen.getByTestId('onboarding-events-continue'))
    fireEvent.click(screen.getByTestId('onboarding-settings-continue'))
    expect(props.onChangeSettings).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Green' }))
    expect(props.onChangeSettings).toHaveBeenCalledWith({
      accentColor: 'green',
      appearance: { ...settings.appearance, accent: null },
    })
  })

  it('reports a save failure instead of showing success', async () => {
    const onCommitSetup = vi.fn(async () => false)
    const onMarkComplete = vi.fn()
    render(
      <Onboarding
        {...baseProps({ onCommitSetup, onMarkComplete })}
      />,
    )
    fireEvent.click(screen.getByTestId('onboarding-start-fresh'))
    fireEvent.click(screen.getByTestId('onboarding-events-continue'))
    fireEvent.click(screen.getByTestId('onboarding-settings-continue'))
    fireEvent.click(screen.getByTestId('onboarding-appearance-continue'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('onboarding-maybe-later'))
    })
    expect(
      await screen.findByText(
        'CubeLab could not save the setup. Check browser storage and retry.',
      ),
    ).toBeVisible()
    expect(onMarkComplete).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('heading', { name: "You're all set!" }),
    ).toBeNull()
  })
})

const CS_TIMER_FILE = JSON.stringify({
  session1: [[12_345, 'R U', '', 1_700_000_000]],
  session2: [[9_000, 'F R', '', 1_700_000_001]],
  properties: {
    sessionData: JSON.stringify({
      1: { name: 'Main', opt: { scrType: '333' }, rank: 1, date: [1_700_000_000] },
      2: { name: 'Two', opt: { scrType: '222' }, rank: 2, date: [1_700_000_001] },
    }),
  },
})

describe('Onboarding csTimer import', () => {
  it('previews session and solve counts, event mapping, and imports without creating event sessions', async () => {
    const onImportBackup = vi.fn<
      (backup: Backup) => Promise<
        { ok: true; importedSessionIds: string[] } | { ok: false; error: string }
      >
    >(async () => ({ ok: true, importedSessionIds: ['import-1', 'import-2'] }))
    const onCommitSetup = vi.fn(async () => true)
    render(
      <Onboarding
        {...baseProps({ onImportBackup, onCommitSetup })}
      />,
    )
    fireEvent.click(screen.getByTestId('onboarding-import-cstimer'))
    const input = screen.getByTestId('onboarding-import-file')
    const file = new File([CS_TIMER_FILE], 'timer.txt', { type: 'text/plain' })
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } })
    })
    expect(await screen.findByText('Main')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'About MISC' })).toBeNull()
    expect(screen.getByText('Two')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Import 2 sessions' })).toBeVisible()
    expect(screen.getAllByText('2', { selector: '.onboarding-import-summary strong' })).toHaveLength(2)

    await act(async () => {
      fireEvent.click(screen.getByTestId('onboarding-import-confirm'))
    })
    await waitFor(() => {
      expect(onImportBackup).toHaveBeenCalledOnce()
    })
    expect(onCommitSetup).not.toHaveBeenCalled()
    expect(
      screen.getByRole('heading', { name: 'Set up CubeLab' }),
    ).toBeVisible()
    expect(screen.getByTestId('onboarding-main-333')).toBeVisible()
    expect(screen.getByTestId('onboarding-main-222')).toBeVisible()
  })
})

describe('Onboarding returning user', () => {
  it('finishes a local setup without connecting Google Drive', () => {
    const drive = createDrive()
    render(<Onboarding {...baseProps({ drive })} />)
    fireEvent.click(screen.getByTestId('onboarding-start-fresh'))
    fireEvent.click(screen.getByTestId('onboarding-events-continue'))
    fireEvent.click(screen.getByTestId('onboarding-settings-continue'))
    fireEvent.click(screen.getByTestId('onboarding-appearance-continue'))
    expect(screen.getByRole('button', { name: 'Continue without Google Drive' })).toBeEnabled()
    expect(drive.connect).not.toHaveBeenCalled()
  })

  it('labels the optional backup action for disconnected, connecting and connected states', async () => {
    const drive = createDrive()
    drive.configured = true
    const transport = { configured: true } as DriveTransport
    let finishConnection!: () => void
    drive.connect.mockImplementationOnce(() => new Promise(resolve => {
      finishConnection = () => {
        drive.connected = true
        drive.backupListAvailable = true
        resolve({ ok: true, backups: [] })
      }
    }))
    const props = baseProps({ drive, transport })
    render(<Onboarding {...props} />)
    fireEvent.click(screen.getByTestId('onboarding-start-fresh'))
    fireEvent.click(screen.getByTestId('onboarding-events-continue'))
    fireEvent.click(screen.getByTestId('onboarding-settings-continue'))
    fireEvent.click(screen.getByTestId('onboarding-appearance-continue'))
    const finish = screen.getByTestId('onboarding-maybe-later')
    expect(finish).toHaveTextContent('Continue without Google Drive')
    expect(finish).toBeEnabled()
    fireEvent.click(screen.getByTestId('onboarding-backup-connect'))
    expect(finish).toHaveTextContent('Connecting…')
    expect(finish).toBeDisabled()
    expect(props.onCommitSetup).not.toHaveBeenCalled()
    await act(async () => { finishConnection() })
    expect(finish).toHaveTextContent('Finish setup')
    expect(finish).toBeEnabled()
    expect(drive.backupNow).not.toHaveBeenCalled()
    expect(props.onCommitSetup).not.toHaveBeenCalled()
  })

  it('shows an OAuth failure on the restore screen and does not create sessions', async () => {
    const drive = createDrive()
    drive.connect.mockRejectedValue(
      new Error('The Google sign-in window was closed before access was granted.'),
    )
    const transport = {
      configured: true,
      accountLabel: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      isConnected: () => false,
    } as unknown as DriveTransport
    const onCommitSetup = vi.fn(async () => true)
    render(<Onboarding {...baseProps({ drive, transport, onCommitSetup })} />)
    fireEvent.click(screen.getByTestId('onboarding-returning'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('onboarding-returning-connect'))
    })
    expect(
      await screen.findAllByText(
        'The Google sign-in window was closed before access was granted.',
      ),
    ).not.toHaveLength(0)
    expect(onCommitSetup).not.toHaveBeenCalled()
  })

  it('reports no complete backup without creating sessions', async () => {
    const drive = createDrive()
    drive.connect.mockImplementation(async () => {
      drive.connected = true
      drive.backupListAvailable = true
      return { ok: true, backups: [] }
    })
    const transport = {
      configured: true,
      accountLabel: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      isConnected: () => false,
    } as unknown as DriveTransport
    const onCommitSetup = vi.fn(async () => true)
    render(<Onboarding {...baseProps({ drive, transport, onCommitSetup })} />)
    fireEvent.click(screen.getByTestId('onboarding-returning'))
    expect(screen.getByRole('heading', { name: 'Welcome Back' })).toBeVisible()
    fireEvent.click(screen.getByTestId('onboarding-returning-connect'))
    expect(
      await screen.findByRole('heading', { name: 'No complete backup found' }),
    ).toBeVisible()
    expect(drive.connect).toHaveBeenCalledOnce()
    expect(onCommitSetup).not.toHaveBeenCalled()
  })
})
