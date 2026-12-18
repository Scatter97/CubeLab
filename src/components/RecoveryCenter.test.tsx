import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RecoveryCenter } from './RecoveryCenter'
import {
  DEFAULT_SETTINGS,
  SESSIONS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  SETTINGS_STORAGE_VERSION,
  saveSessions,
  saveSettings,
} from '../lib/storage'
import {
  createLocalStorageUpgradeArchiveStore,
  createUpgradeArchive,
  markUpgradeArchiveStatus,
} from '../lib/upgradeArchive'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

function failure(kind = 'settings') {
  return {
    kind,
    message: 'Saved settings could not be validated. The original data has been kept.',
  }
}

describe('RecoveryCenter', () => {
  it('renders the failure, inspects strict stores and retries without writing', async () => {
    saveSessions({
      activeSessionId: 'session-1',
      sessions: [
        {
          id: 'session-1',
          name: 'Keep',
          createdAt: 1_700_000_000_000,
          updatedAt: 1_700_000_000_000,
          solves: [],
        },
      ],
    })
    saveSettings(DEFAULT_SETTINGS)
    const corrupt = JSON.stringify({ version: SETTINGS_STORAGE_VERSION + 1, settings: { future: true } })
    localStorage.setItem(SETTINGS_STORAGE_KEY, corrupt)
    const onRetry = vi.fn()
    render(<RecoveryCenter failure={failure()} busy={false} onRetry={onRetry} />)

    expect(
      screen.getByRole('heading', { name: 'Recovery required' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('startup-recovery-retry')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('startup-recovery-retry'))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBe(corrupt)
    expect(localStorage.getItem(SESSIONS_STORAGE_KEY)).not.toBeNull()

    fireEvent.click(
      screen.getByRole('button', { name: 'View recovery information' }),
    )
    await waitFor(() =>
      expect(screen.getByText(/Unsupported version/)).toBeInTheDocument(),
    )
    expect(screen.getAllByText(/Sessions/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Training/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Local deletion records/)).toBeInTheDocument()
  })

  it('downloads the exact raw bytes and only enables reset after explicit confirmation', async () => {
    const corruptSessions = '{"version":7,"sessions":"broken"}'
    localStorage.setItem(SESSIONS_STORAGE_KEY, corruptSessions)
    localStorage.setItem(SETTINGS_STORAGE_KEY, '{bad settings')
    const captured: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      captured.push(blob as Blob)
      return 'blob:recovery'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    render(<RecoveryCenter failure={failure('sessions')} busy={false} onRetry={vi.fn()} />)
    fireEvent.click(screen.getByTestId('recovery-download'))
    await waitFor(() => expect(captured).toHaveLength(1))
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(captured[0]!)
    })
    const pkg = JSON.parse(text) as {
      records: Array<{ key: string; raw: string | null; present: boolean }>
    }
    expect(
      pkg.records.find((record) => record.key === SESSIONS_STORAGE_KEY),
    ).toMatchObject({ present: true, raw: corruptSessions })
    expect(localStorage.getItem(SESSIONS_STORAGE_KEY)).toBe(corruptSessions)

    const reset = screen.getByTestId('recovery-reset')
    expect(reset).toBeDisabled()
    fireEvent.click(screen.getByLabelText(/I saved the recovery copy/))
    fireEvent.change(screen.getByLabelText(/Type RESET CUBELAB/), {
      target: { value: 'RESET' },
    })
    expect(reset).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/Type RESET CUBELAB/), {
      target: { value: 'RESET CUBELAB' },
    })
    expect(reset).toBeEnabled()
  })

  it('downloads a partial copy but keeps reset blocked when a record cannot be read', async () => {
    localStorage.setItem(SESSIONS_STORAGE_KEY, '{"version":7,"sessions":[]}')
    localStorage.setItem(SETTINGS_STORAGE_KEY, '{bad settings')
    const storage = {
      get length() {
        return localStorage.length
      },
      key(index: number) {
        return localStorage.key(index)
      },
      getItem(key: string) {
        if (key === SESSIONS_STORAGE_KEY) throw new Error('synthetic read failure')
        return localStorage.getItem(key)
      },
      setItem(key: string, value: string) {
        localStorage.setItem(key, value)
      },
      removeItem(key: string) {
        localStorage.removeItem(key)
      },
    }
    const captured: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      captured.push(blob as Blob)
      return 'blob:recovery'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    render(
      <RecoveryCenter
        failure={failure('sessions')}
        busy={false}
        onRetry={vi.fn()}
        storage={storage}
      />,
    )
    fireEvent.click(screen.getByTestId('recovery-download'))
    await waitFor(() => expect(captured).toHaveLength(1))
    await waitFor(() =>
      expect(screen.getByText(/incomplete recovery copy/i)).toHaveTextContent(
        SESSIONS_STORAGE_KEY,
      ),
    )

    fireEvent.click(screen.getByLabelText(/I saved the recovery copy/))
    fireEvent.change(screen.getByLabelText(/Type RESET CUBELAB/), {
      target: { value: 'RESET CUBELAB' },
    })
    expect(screen.getByTestId('recovery-reset')).toBeDisabled()
    expect(localStorage.getItem(SESSIONS_STORAGE_KEY)).toBe(
      '{"version":7,"sessions":[]}',
    )
  })

  it('blocks reset after the local bytes change following the acknowledged export', async () => {
    const original = '{"version":7,"sessions":[]}'
    localStorage.setItem(SESSIONS_STORAGE_KEY, original)
    localStorage.setItem(SETTINGS_STORAGE_KEY, '{bad settings')
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:recovery')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    render(<RecoveryCenter failure={failure('sessions')} busy={false} onRetry={vi.fn()} />)
    fireEvent.click(screen.getByTestId('recovery-download'))
    await waitFor(() =>
      expect(screen.getByTestId('recovery-reset')).toBeDisabled(),
    )
    fireEvent.click(screen.getByLabelText(/I saved the recovery copy/))
    fireEvent.change(screen.getByLabelText(/Type RESET CUBELAB/), {
      target: { value: 'RESET CUBELAB' },
    })
    const changed = `${original} `
    localStorage.setItem(SESSIONS_STORAGE_KEY, changed)

    fireEvent.click(screen.getByTestId('recovery-reset'))
    await waitFor(() =>
      expect(screen.getByText(/no longer matches the recovery copy/i)).toBeInTheDocument(),
    )
    expect(localStorage.getItem(SESSIONS_STORAGE_KEY)).toBe(changed)
  })

  it('previews a verified local archive before restoring it', async () => {
    localStorage.setItem(SESSIONS_STORAGE_KEY, '{broken')
    saveSettings(DEFAULT_SETTINGS)
    const store = createLocalStorageUpgradeArchiveStore(localStorage)
    const archive = await createUpgradeArchive(
      {
        reason: 'schema-migration',
        sources: [
          {
            key: SESSIONS_STORAGE_KEY,
            raw: JSON.stringify({ version: 6, sessions: [] }),
            sourceVersion: 6,
          },
        ],
      },
      store,
    )
    await markUpgradeArchiveStatus(archive.id, 'complete', store)

    render(<RecoveryCenter failure={failure('sessions')} busy={false} onRetry={vi.fn()} />)
    fireEvent.click(
      screen.getByRole('button', { name: 'View recovery information' }),
    )
    await waitFor(() =>
      expect(screen.getByText(/schema migration/)).toBeInTheDocument(),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Preview and restore this archive' }),
    )
    expect(
      screen.getByText(/This replaces the current sessions/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Confirm archive restore' }),
    ).toBeInTheDocument()
    expect(localStorage.getItem(SESSIONS_STORAGE_KEY)).toBe('{broken')
  })
})
