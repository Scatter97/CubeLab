import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Bootstrap from './bootstrap'
import * as repository from './lib/repository/repository'
import * as authority from './lib/repository/authority'
import * as startupRecovery from './lib/startupRecovery'
import * as pendingCompletion from './lib/pendingCompletion'
import * as solveRecovery from './lib/solveRecovery'
import * as csTimerMigration from './lib/csTimerMigration'
import * as onboarding from './lib/onboarding'
import { DEFAULT_SETTINGS } from './lib/storage'

vi.mock('./App', () => ({
  default: () => <div data-testid="mock-app">Loaded app</div>,
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Bootstrap startup presentation', () => {
  it('shows no startup card while checking without a shell, then shows a quiet status only if startup stalls', async () => {
    vi.useFakeTimers()
    let resolveOpen!: (value: Awaited<ReturnType<typeof repository.openLocalRepository>>) => void
    vi.spyOn(repository, 'openLocalRepository').mockImplementation(
      () => new Promise((resolve) => { resolveOpen = resolve }),
    )
    vi.spyOn(startupRecovery, 'recoverReplacementAtStartup').mockResolvedValue({
      status: 'ready',
      recovery: { status: 'none' },
    })
    vi.spyOn(pendingCompletion, 'applyPendingCompletionToRepository').mockResolvedValue({ ok: true })
    vi.spyOn(solveRecovery, 'applyPendingSolveRestoresAtStartup').mockResolvedValue({ ok: true })
    vi.spyOn(csTimerMigration, 'migrateCsTimerSessions').mockResolvedValue(true)
    vi.spyOn(onboarding, 'loadOnboardingBootstrap').mockReturnValue({ show: false, mode: 'first-run' })
    vi.spyOn(authority, 'getApplicationRepository').mockReturnValue({
      sessionsSnapshot: () => ({
        sourceVersion: 8,
        data: { activeSessionId: 'main', sessions: [] },
      }),
      settingsSnapshot: () => ({ ok: true, settings: DEFAULT_SETTINGS }),
    } as unknown as ReturnType<typeof authority.getApplicationRepository>)

    render(<Bootstrap />)

    const checking = screen.getByTestId('startup-checking')
    expect(checking.querySelector('.startup-recovery-card')).toBeNull()
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.queryByText(/interrupted replacement/i)).toBeNull()
    expect(screen.queryByText('Loading your saved data…')).toBeNull()
    expect(screen.queryByTestId('mock-app')).toBeNull()

    act(() => { vi.advanceTimersByTime(600) })
    expect(screen.getByText('Loading your saved data…')).toBeInTheDocument()
    expect(screen.queryByText(/interrupted replacement/i)).toBeNull()

    await act(async () => {
      resolveOpen({ status: 'active' })
      await Promise.resolve()
    })

    expect(screen.getByTestId('mock-app')).toBeInTheDocument()
    expect(screen.queryByTestId('startup-checking')).toBeNull()
  })

  it('renders the provided startup shell while checking and still opens RecoveryCenter when blocked', async () => {
    let resolveOpen!: (value: Awaited<ReturnType<typeof repository.openLocalRepository>>) => void
    vi.spyOn(repository, 'openLocalRepository').mockImplementation(
      () => new Promise((resolve) => { resolveOpen = resolve }),
    )

    render(<Bootstrap shell={<div data-testid="startup-shell">Locked timer shell</div>} />)

    expect(screen.getByTestId('startup-shell')).toBeInTheDocument()
    expect(screen.queryByTestId('startup-checking')).toBeNull()

    await act(async () => {
      resolveOpen({ status: 'blocked', message: 'Synthetic storage block.' })
      await Promise.resolve()
    })

    expect(screen.getByTestId('startup-recovery')).toBeInTheDocument()
    expect(screen.getByText('Synthetic storage block.')).toBeInTheDocument()
    expect(screen.queryByTestId('startup-shell')).toBeNull()
  })
})
