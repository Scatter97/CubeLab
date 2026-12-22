import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DataDialog } from './DataDialog'
import { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import { BACKUP_SCHEDULE_KEY, loadBackupSchedule } from '../lib/backupSchedule'
import { loadPersonalBestBackup, notePersonalBests, personalBestBackupDue } from '../lib/personalBestBackup'
import { createMemoryDriveTransport } from '../lib/driveTransport'
import { createSealedBackup, publishSealedBackup } from '../lib/fullBackupDrive'
import { getApplicationRepository, installApplicationRepository } from '../lib/repository/authority'
import { createMemoryIdb } from '../lib/repository/memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from '../lib/repository/repository'
import { countSolves } from '../lib/sessions'
import { addPendingSolveRestore, createPendingSolveRestore } from '../lib/solveRecovery'
import { SESSIONS_STORAGE_KEY } from '../lib/storage'
import { TRAINING_STORAGE_KEY } from '../lib/training/storage'
import { FullDriveBackupDialog } from './FullDriveBackupDialog'
import { Onboarding } from './Onboarding'

beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = true },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = false },
  })
})

afterEach(() => {
  cleanup()
  getApplicationRepository()?.close()
  installApplicationRepository(null)
  localStorage.clear()
  vi.restoreAllMocks()
})

async function fixture() {
  const idb = createMemoryIdb()
  localStorage.setItem(SESSIONS_STORAGE_KEY, readFileSync('tests/fixtures/storage/sessions-v7.json', 'utf8'))
  localStorage.setItem(TRAINING_STORAGE_KEY, readFileSync('tests/fixtures/storage/training-v1.json', 'utf8'))
  const opened = await openLocalRepository(idb)
  if (opened.status !== 'needs-migration') throw new Error('Expected a new database')
  await migrateLocalStorageInto(opened.database, localStorage)
  const repository = getApplicationRepository()!
  const original = repository.getSessionsData()
  const local = {
    ...original,
    sessions: original.sessions.map((session, index) => ({
      ...session,
      name: 'Local only',
      solves: index === 0 ? [...session.solves, { ...session.solves[0]!, id: 'local-only-solve' }] : session.solves,
    })),
  }
  const transport = createMemoryDriveTransport()
  await transport.connect()
  const sealed = await createSealedBackup(repository, 'Older device')
  if (!sealed.ok) throw new Error(sealed.error)
  const published = await publishSealedBackup(transport, repository, sealed.sealed)
  if (!published.ok) throw new Error(published.error)
  expect(await repository.saveSessions(local)).toBe(true)
  const newer = await createSealedBackup(repository, 'Latest device')
  if (!newer.ok) throw new Error(newer.error)
  expect((await publishSealedBackup(transport, repository, newer.sealed)).ok).toBe(true)
  transport.disconnect()

  return {
    idb, repository, original, local, transport,
    olderId: sealed.sealed.opened.id,
    olderFileId: published.fileId,
    latestId: newer.sealed.opened.id,
    trainingCount: sealed.sealed.opened.counts.trainingAttempts,
    download: vi.spyOn(transport, 'downloadFileBytes'),
    upload: vi.spyOn(transport, 'uploadImmutableFile'),
    onAdopted: vi.fn(),
    onNotify: vi.fn(),
    onSkip: vi.fn(),
    onCommitSetup: vi.fn(async () => true),
    timerStatusRef: { current: 'idle' } as { current: 'idle' | 'running' },
  }
}

type Fixture = Awaited<ReturnType<typeof fixture>>

function renderScreen(entry: string, f: Fixture, connect = true) {
  const settings = f.repository.settingsSnapshot()
  if (!settings.ok) throw new Error(settings.message)
  const localSettings = settings.settings
  function RestoreScreen() {
    const drive = useFullDriveBackup({
      transport: f.transport,
      timerStatus: f.timerStatusRef.current,
      timerStatusRef: f.timerStatusRef,
      blockedReason: () => null,
      onAdopted: f.onAdopted,
      onNotify: f.onNotify,
    })
    if (entry === 'Settings' || entry === 'Homepage') {
      return <FullDriveBackupDialog open inline={entry === 'Settings'} drive={drive} transport={f.transport} onClose={vi.fn()} localContent={entry === 'Homepage' ? <DataDialog open embedded externallyDisabled={drive.busy || Boolean(drive.restoreRequest)} sessions={f.local.sessions} sessionCount={f.local.sessions.length} solveCount={countSolves(f.local.sessions)} onClose={vi.fn()} onExport={vi.fn()} onImport={vi.fn()}/> : undefined} />
    }
    return <Onboarding mode="first-run" drive={drive} transport={f.transport}
      sessionsData={f.local} settings={localSettings}
      drawScrambleMode="net" onDrawScrambleModeChange={vi.fn()} onChangeSettings={vi.fn()}
      onCommitSetup={f.onCommitSetup} onImportBackup={vi.fn()} onMarkComplete={vi.fn()}
      onSkip={f.onSkip} onClose={vi.fn()} onFinish={vi.fn()} />
  }
  const rendered = render(<RestoreScreen />)
  if (entry === 'Onboarding') fireEvent.click(screen.getByTestId('onboarding-returning'))
  if (entry === 'Fresh setup') {
    fireEvent.click(screen.getByTestId('onboarding-start-fresh'))
    fireEvent.click(screen.getByTestId('onboarding-events-continue'))
    fireEvent.click(screen.getByTestId('onboarding-settings-continue'))
    fireEvent.click(screen.getByTestId('onboarding-appearance-continue'))
  }
  const connectButton = screen.queryByTestId(entry === 'Onboarding' ? 'onboarding-returning-connect' : entry === 'Fresh setup' ? 'onboarding-backup-connect' : 'drive-connect')
  if (connect && connectButton) fireEvent.click(connectButton)
  return rendered
}

async function connectionOffer(f: Fixture) {
  const offer = await screen.findByRole('dialog', { name: 'Restore your CubeLab data?' })
  expect(within(offer).getByTestId(`drive-restore-option-${f.latestId}`)).toBeChecked()
  expect(within(offer).getByText('Latest', { exact: true })).toBeVisible()
  return offer
}

async function requestManualRestore(f: Fixture) {
  const show = screen.queryByTestId('drive-show-restore') ?? screen.queryByTestId('onboarding-backup-list-toggle')
  if (show && show.getAttribute('aria-expanded') !== 'true') fireEvent.click(show)
  const restore = within(await screen.findByTestId('drive-backup-list')).getByTestId(`restore-backup-${f.olderId}`)
  fireEvent.click(restore)
  const dialog = await screen.findByRole('dialog', { name: 'Restore backup?' })
  expect(within(dialog).getByText('Older device', { exact: false })).toBeVisible()
  expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
  return { restore, dialog, confirm: within(dialog).getByRole('button', { name: 'Restore backup' }) }
}

it.each(['Settings', 'Homepage', 'Onboarding'])('%s offers a backup after explicit connection and restores the exact confirmed older file', async (entry) => {
  const f = await fixture()
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 25 })))
  renderScreen(entry, f)
  const offer = await connectionOffer(f)
  if (entry === 'Homepage') expect(screen.getByTestId('import-backup')).toBeDisabled()
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(within(offer).queryByRole('textbox')).not.toBeInTheDocument()

  fireEvent.click(within(offer).getByTestId(`drive-restore-option-${f.olderId}`))
  const counts = within(offer).getByRole('table')
  const solves = within(counts).getByRole('row', { name: /Solves/ })
  expect(within(solves).getAllByRole('cell').map(cell => cell.textContent)).toEqual([
    countSolves(f.local.sessions).toLocaleString(), countSolves(f.original.sessions).toLocaleString(),
  ])
  expect(within(counts).getByRole('row', { name: /Training attempts/ })).toHaveTextContent(f.trainingCount.toLocaleString())
  expect(f.download).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)

  let activate!: () => void
  const activation = new Promise<void>((resolve) => { activate = resolve })
  const replace = f.repository.replacePortableData.bind(f.repository)
  vi.spyOn(f.repository, 'replacePortableData').mockImplementationOnce((incoming, revision, options) =>
    replace(incoming, revision, {
      beforeActivate: async () => {
        await activation
        await options?.beforeActivate?.()
      },
    }),
  )
  const confirm = within(offer).getByRole('button', { name: 'Restore backup' })
  act(() => {
    confirm.click()
    confirm.click()
  })
  expect(await screen.findByText('Replacing local data…')).toBeVisible()
  expect(screen.queryByRole('dialog', { name: 'Restore backup?' })).not.toBeInTheDocument()
  expect(f.download).toHaveBeenCalledTimes(1)
  expect(f.download.mock.calls[0]?.[0]).toBe(f.olderFileId)
  expect(f.onNotify).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(screen.queryByTestId('onboarding-device-finish')).not.toBeInTheDocument()
  expect(f.upload).not.toHaveBeenCalled()
  if (entry === 'Onboarding') expect(within(screen.getByTestId('drive-backup-list')).getByTestId(`restore-backup-${f.olderId}`)).toBeDisabled()
  else expect(screen.getByTestId('drive-restore-latest')).toBeDisabled()

  await act(async () => { activate() })
  if (entry === 'Onboarding') {
    expect(await screen.findByTestId('onboarding-device-finish')).toBeVisible()
    expect(f.onCommitSetup).not.toHaveBeenCalled()
  } else expect(await screen.findByText('Backup restored.')).toBeVisible()
  expect(f.onAdopted).toHaveBeenCalledOnce()
  expect(f.onNotify).toHaveBeenCalledWith('Backup restored.')
  expect(f.upload).not.toHaveBeenCalled()
  expect(loadBackupSchedule().pending).toBe(0)
  f.repository.close()
  installApplicationRepository(null)
  expect((await openLocalRepository(f.idb)).status).toBe('active')
  expect(getApplicationRepository()!.getSessionsData()).toEqual(f.original)
})

it.each(['Settings', 'Onboarding'])('%s manual Restore requires confirmation, checks timer and integrity, and preserves data on interrupted staging', async (entry) => {
  const f = await fixture()
  // An already-connected account should allow manual restore, without offering
  // the automatic login popup on a Settings reopen or a returning-user step.
  await f.transport.connect()
  renderScreen(entry, f)
  if (entry === 'Settings') {
    const show = await screen.findByTestId('drive-show-restore')
    await waitFor(() => expect(show).toBeEnabled())
    fireEvent.click(show)
  }
  const label = await screen.findByText(/Older device/)
  expect(screen.queryByRole('dialog', { name: 'Restore your CubeLab data?' })).not.toBeInTheDocument()
  expect(screen.getByText('Restoring a backup replaces this browser’s sessions, solves, settings, and Training history.')).toBeVisible()
  fireEvent.click(label)

  let manual = await requestManualRestore(f)
  expect(f.download).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)
  fireEvent.click(within(manual.dialog).getByRole('button', { name: 'Cancel' }))
  expect(manual.restore).toHaveFocus()
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)

  manual = await requestManualRestore(f)
  f.timerStatusRef.current = 'running'
  fireEvent.click(manual.confirm)
  expect(await screen.findByRole('alert')).toHaveTextContent(/timer to return to idle/)
  expect(f.download).not.toHaveBeenCalled()
  f.timerStatusRef.current = 'idle'

  f.download.mockResolvedValueOnce(new Uint8Array([1, 2, 3]))
  manual = await requestManualRestore(f)
  fireEvent.click(manual.confirm)
  expect(await screen.findByRole('alert')).toHaveTextContent(/integrity/)
  expect(f.onAdopted).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)

  const replace = f.repository.replacePortableData.bind(f.repository)
  vi.spyOn(f.repository, 'replacePortableData').mockImplementationOnce((incoming, revision) =>
    replace(incoming, revision, { interruptAtChunk: 0 }),
  )
  manual = await requestManualRestore(f)
  fireEvent.click(manual.confirm)
  expect(await screen.findByText(/Restoring the backup was interrupted/)).toBeVisible()
  expect(f.onAdopted).not.toHaveBeenCalled()
  expect(f.onNotify).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(f.upload).not.toHaveBeenCalled()

  manual = await requestManualRestore(f)
  fireEvent.click(manual.confirm)
  if (entry === 'Settings') expect(await screen.findByText('Backup restored.')).toBeVisible()
  else expect(await screen.findByTestId('onboarding-device-finish')).toBeVisible()
  expect(f.download).toHaveBeenCalledTimes(3)
  expect(f.download.mock.calls.every(([fileId]) => fileId === f.olderFileId)).toBe(true)
  expect(f.onAdopted).toHaveBeenCalledOnce()
  expect(f.repository.getSessionsData()).toEqual(f.original)
  expect(f.upload).not.toHaveBeenCalled()
})

it.each(['Settings', 'Onboarding'])('%s Restore later preserves local data, the connection and a due automatic-backup count', async (entry) => {
  const f = await fixture()
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 25 })))
  renderScreen(entry, f)
  const offer = await connectionOffer(f)
  fireEvent.click(within(offer).getByTestId(`drive-restore-option-${f.olderId}`))
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  await act(async () => { fireEvent.click(within(offer).getByRole('button', { name: 'Restore later' })) })
  expect(screen.queryByRole('dialog', { name: 'Restore your CubeLab data?' })).not.toBeInTheDocument()
  expect(f.transport.isConnected()).toBe(true)
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(loadBackupSchedule().pending).toBe(25)
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  expect(f.onAdopted).not.toHaveBeenCalled()
  expect(f.onSkip).toHaveBeenCalledTimes(entry === 'Onboarding' ? 1 : 0)
})

it('Fresh setup links without a restore offer or uploading a due backup', async () => {
  const f = await fixture()
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 25 })))
  renderScreen('Fresh setup', f)
  expect(await screen.findByTestId('onboarding-backup-list-toggle')).toBeEnabled()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByTestId('onboarding-maybe-later')).toBeEnabled()
  expect(loadBackupSchedule().pending).toBe(25)
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(f.onAdopted).not.toHaveBeenCalled()
})

it.each(['Settings', 'Onboarding'])('%s does not open an offer for a successfully listed empty account', async entry => {
  const f = await fixture()
  await f.transport.connect()
  for (const file of f.transport.__peekRemote?.() ?? []) {
    await f.transport.deleteBackup(file.id)
  }
  f.transport.disconnect()
  renderScreen(entry, f)
  expect(await screen.findByText(entry === 'Settings' ? 'No complete backups yet.' : 'No complete backup found')).toBeVisible()
  expect(screen.queryByRole('dialog', { name: 'Restore your CubeLab data?' })).not.toBeInTheDocument()
  expect(f.transport.isConnected()).toBe(true)
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
})

it('Fresh setup can recover from a failed restore without committing the setup or uploading', async () => {
  const f = await fixture()
  renderScreen('Fresh setup', f)
  await screen.findByTestId('onboarding-backup-list-toggle')
  const first = await requestManualRestore(f)
  f.download.mockResolvedValueOnce(new Uint8Array([1, 2, 3]))
  fireEvent.click(first.confirm)
  expect(await screen.findByRole('alert')).toHaveTextContent(/integrity/)
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(f.onCommitSetup).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  const manual = await requestManualRestore(f)
  fireEvent.click(manual.confirm)
  expect(await screen.findByTestId('onboarding-device-finish')).toBeVisible()
  expect(f.repository.getSessionsData()).toEqual(f.original)
  expect(f.onCommitSetup).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
})

it('Fresh setup connects to an empty account, chooses an automatic schedule and finishes without uploading', async () => {
  const f = await fixture()
  await f.transport.connect()
  for (const file of f.transport.__peekRemote?.() ?? []) await f.transport.deleteBackup(file.id)
  f.transport.disconnect()
  renderScreen('Fresh setup', f)
  expect(await screen.findByText('No complete backups yet.')).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Off' })).toBeChecked()
  fireEvent.click(screen.getByRole('radio', { name: 'Every 25 solves' }))
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Every 25 solves' })).toBeChecked())
  expect(loadBackupSchedule().mode).toBe('25')
  fireEvent.click(screen.getByTestId('onboarding-maybe-later'))
  expect(await screen.findByRole('heading', { name: "You're all set!" })).toBeVisible()
  expect(screen.getByText('Connected', { exact: true })).toBeVisible()
  expect(f.onCommitSetup).toHaveBeenCalledOnce()
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
})

it('rejects local edits committed after review and requires a new confirmation', async () => {
  const f = await fixture()
  renderScreen('Settings', f)
  const offer = await connectionOffer(f)
  await act(async () => {
    expect(await f.repository.saveSessions({
      ...f.local,
      sessions: f.local.sessions.map(session => ({ ...session, name: 'Edit after review' })),
    })).toBe(true)
  })
  fireEvent.click(within(offer).getByRole('button', { name: 'Restore backup' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/Local data changed after/i)
  expect(f.repository.getSessionsData().sessions[0]?.name).toBe('Edit after review')
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  expect(f.onAdopted).not.toHaveBeenCalled()
  const manual = await requestManualRestore(f)
  fireEvent.click(manual.confirm)
  await waitFor(() => expect(f.onAdopted).toHaveBeenCalledOnce())
  expect(f.repository.getSessionsData()).toEqual(f.original)
})

it.each(['Settings', 'Onboarding', 'Fresh setup'])('%s reports a listing failure without offering a restore or treating it as an empty account, then respects the connection choice on retry', async entry => {
  const f = await fixture()
  vi.spyOn(f.transport, 'listAppData').mockRejectedValueOnce(new Error('Could not read backup list'))
  renderScreen(entry, f)
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not read backup list')
  expect(screen.queryByRole('dialog', { name: 'Restore your CubeLab data?' })).not.toBeInTheDocument()
  expect(screen.queryByText('No complete backups yet.')).not.toBeInTheDocument()
  expect(screen.queryByText('No complete backup found')).not.toBeInTheDocument()
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: entry === 'Onboarding' ? 'Retry' : 'Retry backup list' }))
  if (entry === 'Fresh setup') {
    expect(await screen.findByTestId('onboarding-backup-list-toggle')).toBeEnabled()
    expect(screen.queryByRole('dialog')).toBeNull()
  } else await connectionOffer(f)
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
})

it('does not upload on a failed restore with an already-due schedule; a later committed solve can trigger backup', async () => {
  const f = await fixture()
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 25 })))
  renderScreen('Settings', f)
  const offer = await connectionOffer(f)
  f.download.mockResolvedValueOnce(new Uint8Array([1, 2, 3]))
  fireEvent.click(within(offer).getByRole('button', { name: 'Restore backup' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/integrity/)
  expect(f.upload).not.toHaveBeenCalled()
  expect(loadBackupSchedule().pending).toBe(25)
  expect(f.repository.getSessionsData()).toEqual(f.local)
  const session = f.local.sessions[0]!
  const solve = { ...session.solves[0]!, id: 'after-restore-failure' }
  await act(async () => {
    expect(await f.repository.saveSessions({
      ...f.local,
      sessions: f.local.sessions.map(item => item.id === session.id
        ? { ...item, solves: [...item.solves, solve] } : item),
    }, f.local, new Set([solve.id]))).toBe(true)
  })
  await waitFor(() => expect(f.upload).toHaveBeenCalledOnce())
  await waitFor(() => expect(loadBackupSchedule().pending).toBe(0))
  expect(f.onAdopted).not.toHaveBeenCalled()
})

it('blocks confirmation while an Undo is pending, without downloading anything', async () => {
  const f = await fixture()
  renderScreen('Settings', f)
  const offer = await connectionOffer(f)
  const session = f.local.sessions[0]!
  const solve = session.solves[0]!
  expect(addPendingSolveRestore(createPendingSolveRestore(solve, 0, session.id, session.name))).toBe(true)
  fireEvent.click(within(offer).getByRole('button', { name: 'Restore backup' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/pending Undo/)
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
})


it('shows compact homepage backup status and actions before connection', async () => {
  const f = await fixture()
  renderScreen('Homepage', f, false)
  const dialog = screen.getByRole('dialog', { name: 'Backup & restore' })
  expect(within(dialog).getByTestId('drive-account')).toHaveTextContent('Not connected')
  expect(within(dialog).getByTestId('drive-account').querySelector('.backup-status-badge')).not.toBeNull()
  expect(within(dialog).getByTestId('settings-automatic-backup')).toHaveTextContent('Off')
  expect(within(dialog).getByTestId('drive-last-backup')).toHaveTextContent('Not yet')
  expect(within(dialog).getByTestId('drive-connect')).toBeEnabled()
  expect(within(dialog).getByTestId('import-backup')).toBeEnabled()
  expect(within(dialog).queryByText('Automatic backup is off.')).not.toBeInTheDocument()
  expect(f.upload).not.toHaveBeenCalled()
  expect(f.download).not.toHaveBeenCalled()
})

it('reports automatic backup activity until the verified upload completes', async () => {
  const f = await fixture()
  await f.transport.connect()
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 25 })))
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  f.upload.mockRestore()
  const upload = f.transport.uploadImmutableFile!.bind(f.transport)
  const delayedUpload = vi.spyOn(f.transport, 'uploadImmutableFile').mockImplementationOnce(async input => { await gate; return upload(input) })
  const { result } = renderHook(() => useFullDriveBackup({
    transport: f.transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(delayedUpload).toHaveBeenCalledOnce())
  expect(result.current.backingUp).toBe(true)
  expect(result.current.connected).toBe(true)
  expect(f.onNotify).not.toHaveBeenCalled()
  await act(async () => { release() })
  await waitFor(() => expect(result.current.backingUp).toBe(false))
  expect(result.current.error).toBeNull()
  expect(result.current.status.lastBackupAt).not.toBeNull()
  expect(f.onNotify).toHaveBeenCalledWith('Google Drive backup saved')
})


it('reconnects a remembered account without offering restore and resumes due automatic backup', async () => {
  const f = await fixture()
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 25 })))
  const reconnect = vi.fn(async () => f.transport.connect())
  const transport = { ...f.transport, hasRememberedConnection: () => true, reconnect }
  const { result } = renderHook(() => useFullDriveBackup({
    transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(f.onNotify).toHaveBeenCalledWith('Google Drive backup saved'))
  expect(reconnect).toHaveBeenCalledOnce()
  expect(result.current.restoreRequest).toBeNull()
  expect(f.onAdopted).not.toHaveBeenCalled()
  expect(f.upload).toHaveBeenCalledOnce()
})

it('fails a remembered reconnection once without downloading or uploading', async () => {
  const f = await fixture()
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending: 25 })))
  const reconnect = vi.fn(async () => { throw new Error('popup blocked') })
  const transport = { ...f.transport, hasRememberedConnection: () => true, reconnect }
  const { result } = renderHook(() => useFullDriveBackup({
    transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(result.current.error).toMatch(/needs authorization/))
  expect(result.current.connected).toBe(false)
  expect(result.current.remembered).toBe(true)
  expect(result.current.restoreRequest).toBeNull()
  expect(reconnect).toHaveBeenCalledOnce()
  expect(f.upload).not.toHaveBeenCalled()
  expect(f.download).not.toHaveBeenCalled()
  expect(loadBackupSchedule().pending).toBe(25)
})

it.each(['Settings', 'Homepage'])('%s separates the latest backup from older choices and waits for confirmation', async entry => {
  const f = await fixture()
  await f.transport.connect()
  renderScreen(entry, f)
  const latest = await screen.findByTestId('drive-restore-latest')
  await waitFor(() => expect(latest).toBeEnabled())
  expect(screen.queryByTestId('drive-backup-list')).toBeNull()
  fireEvent.click(latest)
  const review = await screen.findByRole('dialog', { name: 'Restore backup?' })
  expect(within(review).queryByText(/Older device/)).toBeNull()
  expect(f.download).not.toHaveBeenCalled()
  fireEvent.click(within(review).getByRole('button', { name: 'Cancel' }))
  expect(latest).toHaveFocus()
  fireEvent.click(screen.getByTestId('drive-show-restore'))
  const older = within(screen.getByTestId('drive-backup-list'))
  expect(older.getAllByRole('listitem')).toHaveLength(1)
  expect(older.getByTestId(`restore-backup-${f.olderId}`)).toBeEnabled()
  expect(f.download).not.toHaveBeenCalled()
  expect(f.upload).not.toHaveBeenCalled()
})

async function savePersonalBest(f: Fixture, id: string, rawMs: number) {
  const data = f.repository.getSessionsData()
  const session = data.sessions[0]!
  const solve = { ...session.solves[0]!, id, rawMs, penalty: 'none' as const }
  const ids = new Set([id])
  expect(await f.repository.saveSessions({
    ...data,
    sessions: data.sessions.map(item => item === session ? { ...item, solves: [solve, ...item.solves] } : item),
  }, data, ids)).toBe(true)
  const { solves } = loadPersonalBestBackup()
  notePersonalBests(f.repository, ids)
  if (Object.values(loadPersonalBestBackup().enabled).some(Boolean)) await waitFor(() => expect(loadPersonalBestBackup().solves).toBe(solves + 1))
}

it('backs up once after a personal best, not after a slower solve, and not when its switch is off', async () => {
  const f = await fixture()
  await f.transport.connect()
  renderScreen('Settings', f)
  for (const kind of ['ao5', 'ao12']) {
    expect(await screen.findByRole('switch', { name: `Back up after a PB ${kind}` })).toHaveAttribute('aria-checked', 'true')
  }
  const toggle = screen.getByRole('switch', { name: 'Back up after a PB single' })
  expect(toggle).toHaveAttribute('aria-checked', 'true')
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-checked', 'false')
  await act(() => savePersonalBest(f, 'off', 900))
  expect(f.upload).not.toHaveBeenCalled()
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-checked', 'true')
  await act(() => savePersonalBest(f, 'slow', 90_000))
  expect(f.upload).not.toHaveBeenCalled()
  await act(() => savePersonalBest(f, 'best', 800))
  await waitFor(() => expect(f.onNotify).toHaveBeenCalledWith('Google Drive backup saved'))
  expect(personalBestBackupDue()).toBe(false)
  await act(() => savePersonalBest(f, 'slow-again', 90_000))
  expect(f.upload).toHaveBeenCalledOnce()
  expect(loadBackupSchedule().mode).toBe('off')
})

it('keeps a personal best due after a failed upload and retries with the next solve', async () => {
  const f = await fixture()
  await f.transport.connect()
  renderScreen('Settings', f)
  await screen.findByRole('switch', { name: 'Back up after a PB single' })
  f.upload.mockRejectedValueOnce(new Error('offline'))
  await act(() => savePersonalBest(f, 'best', 800))
  await waitFor(() => expect(f.upload).toHaveBeenCalledOnce())
  await waitFor(() => expect(screen.getByTestId('settings-backup-after-pb-single')).toBeEnabled())
  expect(personalBestBackupDue()).toBe(true)
  await act(() => savePersonalBest(f, 'slow', 90_000))
  await waitFor(() => expect(personalBestBackupDue()).toBe(false))
})

it('does not upload a waiting personal best when the restore offer is dismissed', async () => {
  const f = await fixture()
  await savePersonalBest(f, 'best', 800)
  renderScreen('Settings', f)
  const offer = await connectionOffer(f)
  fireEvent.click(within(offer).getByRole('button', { name: 'Restore later' }))
  await waitFor(() => expect(screen.getByTestId('settings-backup-after-pb-single')).toBeEnabled())
  expect(personalBestBackupDue()).toBe(true)
  expect(f.upload).not.toHaveBeenCalled()
})
