import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DataDialog } from './DataDialog'
import { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import { BACKUP_SCHEDULE_KEY, beginBackupSeal, loadBackupSchedule } from '../lib/backupSchedule'
import { loadPersonalBestBackup, notePersonalBests, personalBestBackupDue } from '../lib/personalBestBackup'
import { createMemoryDriveTransport, DriveSignInError, DriveTransferError, type DriveConnectOptions, type DriveSignInReason, type DriveTransferOptions } from '../lib/driveTransport'
import { SIGN_IN_LOCK, SIGN_IN_LOAD_MS } from '../lib/driveSignIn'
import { DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY, markAutoRedirectAttempted } from '../lib/driveRedirect'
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

vi.mock('../lib/backupSchedule', async original => ({ ...await original<object>(), AUTOMATIC_BACKUP_IDLE_MS: 50 }))
/** Longer than the shortened idle wait, so a backup that is due would have started. */
const pastIdle = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 200) }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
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
  sessionStorage.clear()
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

function renderScreen(entry: string, f: Fixture, connect = true, options: { mergeOnRestore?: boolean } = {}) {
  const settings = f.repository.settingsSnapshot()
  if (!settings.ok) throw new Error(settings.message)
  const localSettings = settings.settings
  const mergeOnRestore = options.mergeOnRestore ?? false
  function RestoreScreen() {
    const drive = useFullDriveBackup({
      transport: f.transport,
      timerStatus: f.timerStatusRef.current,
      timerStatusRef: f.timerStatusRef,
      blockedReason: () => null,
      mergeOnRestore,
      onAdopted: f.onAdopted,
      onNotify: f.onNotify,
    })
    if (entry === 'Settings' || entry === 'Homepage') {
      return <FullDriveBackupDialog open inline={entry === 'Settings'} drive={drive} transport={f.transport} mergeOnRestore={mergeOnRestore} onClose={vi.fn()} localContent={entry === 'Homepage' ? <DataDialog open embedded externallyDisabled={drive.busy || Boolean(drive.restoreRequest)} sessions={f.local.sessions} sessionCount={f.local.sessions.length} solveCount={countSolves(f.local.sessions)} onClose={vi.fn()} onExport={vi.fn()} onImport={vi.fn()}/> : undefined} />
    }
    return <Onboarding mode="first-run" drive={drive} transport={f.transport}
      sessionsData={f.local} settings={{ ...localSettings, experimentalBackupMerge: mergeOnRestore }}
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
  const offer = await screen.findByRole('dialog', { name: 'Restore your CubeLab data?' }, { timeout: 5_000 })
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
  expect(screen.getByText('Restoring a backup replaces this browser’s sessions, solves, settings, Training history, and match history.')).toBeVisible()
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
  // The interrupted attempt had already checked its download, so it is used again.
  expect(f.download).toHaveBeenCalledTimes(2)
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
  await pastIdle()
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
  await pastIdle()
  expect(f.upload).not.toHaveBeenCalled()
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-checked', 'true')
  await act(() => savePersonalBest(f, 'slow', 90_000))
  await pastIdle()
  expect(f.upload).not.toHaveBeenCalled()
  await act(() => savePersonalBest(f, 'best', 800))
  await waitFor(() => expect(f.onNotify).toHaveBeenCalledWith('Google Drive backup saved'))
  expect(personalBestBackupDue()).toBe(false)
  await act(() => savePersonalBest(f, 'slow-again', 90_000))
  await pastIdle()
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
  await pastIdle()
  expect(personalBestBackupDue()).toBe(true)
  expect(f.upload).not.toHaveBeenCalled()
})

const due = (f: Fixture, pending = 25) => f.repository.changeSchedule(store => store.setItem(
  BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), mode: '25', pending })))

function renderBackup(f: Fixture) {
  return renderHook(() => useFullDriveBackup({
    transport: f.transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
}

it('retries a failed solve-count backup with the next solve, then backs up the newest data', async () => {
  const f = await fixture()
  await f.transport.connect()
  await due(f)
  f.upload.mockRejectedValueOnce(new Error('offline'))
  const { result } = renderBackup(f)
  await waitFor(() => expect(result.current.error).toMatch(/offline/))
  await waitFor(() => expect(result.current.busy).toBe(false))
  expect(f.upload).toHaveBeenCalledOnce()
  await act(() => savePersonalBest(f, 'slow', 90_000))
  await waitFor(() => expect(loadBackupSchedule()).toMatchObject({ pending: 0, sealing: false }))
  await waitFor(() => expect(result.current.busy).toBe(false))
  expect(f.upload).toHaveBeenCalledTimes(3)
  expect(result.current.backups[0]!.solves).toBe(countSolves(f.repository.getSessionsData().sessions))
})

it('does not reuse a prepared backup that another tab replaced', async () => {
  const f = await fixture()
  await f.transport.connect()
  const { result } = renderBackup(f)
  f.upload.mockRejectedValueOnce(new Error('offline'))
  await act(() => result.current.backupNow())
  const old = result.current.waitingSeal!.opened.id
  const other = await createSealedBackup(f.repository, 'Other tab')
  if (!other.ok) throw new Error(other.error)
  f.upload.mockRejectedValueOnce(new Error('offline'))
  expect((await publishSealedBackup(f.transport, f.repository, other.sealed)).ok).toBe(false)
  await act(() => result.current.backupNow())
  expect(result.current.error).toBeNull()
  expect(result.current.backups.map(backup => backup.backupId)).not.toContain(old)
  expect(result.current.backups).toHaveLength(3)
})

it('offers Discard after an upload that does not match', async () => {
  const f = await fixture()
  f.upload.mockRestore()
  const upload = f.transport.uploadImmutableFile!.bind(f.transport)
  f.transport.uploadImmutableFile = request => upload({ ...request, bytes: request.bytes.map(byte => byte ^ 1) })
  await f.transport.connect()
  const { result } = renderBackup(f)
  await act(() => result.current.backupNow())
  expect(result.current.error).toMatch(/Discard this unfinished upload/)
  expect(result.current.inflightInvalid).toBe(true)
  f.transport.uploadImmutableFile = upload
  await act(() => result.current.discardUnfinished())
  expect(result.current.inflightInvalid).toBe(false)
  await act(() => result.current.backupNow())
  expect(result.current.message).toBe('Backup saved.')
})

it('uploads nothing after a fresh setup when recovery returns solves to the count', async () => {
  const f = await fixture()
  await due(f)
  await f.repository.changeSchedule(beginBackupSeal)
  await f.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), duringSeal: 2 })))
  const { result } = renderBackup(f)
  await act(async () => { await result.current.connect({ offerRestore: false }) })
  await pastIdle()
  expect(loadBackupSchedule()).toMatchObject({ pending: 27, sealing: false })
  expect(result.current.busy).toBe(false)
  expect(f.upload).not.toHaveBeenCalled()
})

/** A remembered account whose sign-in has run out. `answer` and `fail` act as Google's window. */
async function expired(options: { modalOpen?: boolean; blocked?: string; timer?: 'idle' | 'running' } = {}) {
  const f = await fixture()
  let settle: { answer: () => void; fail: (reason: DriveSignInReason) => void } | null = null
  let waiting: Promise<void> | null = null
  const windows = vi.fn()
  const known = { current: true }
  const connect = vi.fn(async (automatic?: DriveConnectOptions) => {
    if (automatic && !automatic.mayOpen()) throw new DriveSignInError('skipped', 'skipped')
    windows(automatic)
    // Like the real transport, a click joins the request that is already waiting.
    waiting ??= new Promise<void>((resolve, reject) => {
      settle = { answer: resolve, fail: reason => reject(new DriveSignInError(reason, `failed: ${reason}`)) }
    }).finally(() => { waiting = null })
    await waiting
    await f.transport.connect()
  })
  const reconnect = vi.fn(async () => { throw new DriveSignInError('expired', 'expired') })
  const transport = { ...f.transport, hasRememberedConnection: () => known.current, reconnect, connect }
  if (options.timer) f.timerStatusRef.current = options.timer
  const hook = renderHook((props: { modalOpen?: boolean; blocked?: string }) => useFullDriveBackup({
    transport, timerStatus: f.timerStatusRef.current, timerStatusRef: f.timerStatusRef,
    blockedReason: () => props.blocked ?? null, modalOpen: props.modalOpen ?? false,
    onAdopted: f.onAdopted, onNotify: f.onNotify,
  }), { initialProps: options })
  const returnToPage = () => act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
  })
  return {
    ...f, ...hook, windows, known, reconnect, returnToPage,
    answer: () => act(async () => { settle!.answer() }),
    fail: (reason: DriveSignInReason) => act(async () => { settle!.fail(reason) }),
    block: () => act(async () => { (windows.mock.lastCall![0] as DriveConnectOptions).onBlocked() }),
  }
}
type Expired = Awaited<ReturnType<typeof expired>>
const checked = (e: Expired) => waitFor(() => expect(e.reconnect).toHaveBeenCalled())

it('opens one Google window for an expired sign-in and resumes without a restore offer', async () => {
  const e = await expired()
  await due(e)
  await waitFor(() => expect(e.windows).toHaveBeenCalledOnce())
  await waitFor(() => expect(e.result.current.busy).toBe(false))
  await e.returnToPage()
  expect(e.windows).toHaveBeenCalledOnce()
  await e.answer()
  await waitFor(() => expect(e.onNotify).toHaveBeenCalledWith('Google Drive backup saved'))
  await waitFor(() => expect(e.result.current.busy).toBe(false))
  expect(e.result.current.connected).toBe(true)
  expect(e.result.current.error).toBeNull()
  expect(e.result.current.restoreRequest).toBeNull()
  expect(e.onAdopted).not.toHaveBeenCalled()
})

it('finishes an unfinished upload check before an automatic backup', async () => {
  const e = await expired()
  await due(e)
  await waitFor(() => expect(e.windows).toHaveBeenCalledOnce())
  const order: string[] = []
  const readMeta = e.repository.readMeta.bind(e.repository)
  vi.spyOn(e.repository, 'readMeta').mockImplementation(key => { order.push('check'); return readMeta(key) })
  e.upload.mockImplementationOnce(async () => { order.push('upload'); throw new Error('offline') })
  await e.answer()
  await waitFor(() => expect(order).toContain('upload'))
  expect(order[0]).toBe('check')
})

it.each<[string, Parameters<typeof expired>[0]]>([
  ['a dialog is open', { modalOpen: true }], ['Training is open', { blocked: 'An active Training session is open.' }],
  ['the timer runs', { timer: 'running' }],
])('opens no window while %s', async (_, options) => {
  const e = await expired(options)
  if (options?.modalOpen) await checked(e)
  await e.returnToPage()
  expect(e.windows).not.toHaveBeenCalled()
  if (options?.modalOpen) {
    e.rerender({ modalOpen: false })
    await e.returnToPage()
    expect(e.windows).toHaveBeenCalledOnce()
  }
})

it.each(['hidden', 'offline'])('opens no window while the page is %s', async state => {
  if (state === 'hidden') vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  else vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const e = await expired()
  await checked(e)
  await e.returnToPage()
  expect(e.windows).not.toHaveBeenCalled()
  vi.restoreAllMocks()
  await e.returnToPage()
  expect(e.windows).toHaveBeenCalledOnce()
})

it('opens no window after a key press or once the page has been open for a while', async () => {
  const used = await expired({ modalOpen: true })
  await checked(used)
  fireEvent.keyDown(window, { key: ' ' })
  used.rerender({ modalOpen: false })
  await used.returnToPage()
  expect(used.windows).not.toHaveBeenCalled()
  used.unmount()

  const idle = await expired({ modalOpen: true })
  await checked(idle)
  idle.rerender({ modalOpen: false })
  const now = performance.now()
  vi.spyOn(performance, 'now').mockReturnValue(now + SIGN_IN_LOAD_MS)
  await idle.returnToPage()
  expect(idle.windows).not.toHaveBeenCalled()
})

it('opens no window when a sign-in runs out while the page stays open', async () => {
  const e = await expired()
  await waitFor(() => expect(e.windows).toHaveBeenCalledOnce())
  await e.answer()
  await waitFor(() => expect(e.result.current.connected).toBe(true))
  await waitFor(() => expect(e.result.current.busy).toBe(false))
  // The regular check sees the valid sign-in before it runs out.
  await e.returnToPage()
  const checks = e.reconnect.mock.calls.length
  e.transport.disconnect()
  await e.returnToPage()
  await waitFor(() => expect(e.reconnect.mock.calls.length).toBeGreaterThan(checks))
  await waitFor(() => expect(e.result.current.error).toMatch(/needs authorization/))
  await e.returnToPage()
  expect(e.windows).toHaveBeenCalledOnce()
})

it('does not ask again after the window was closed', async () => {
  const e = await expired()
  await waitFor(() => expect(e.windows).toHaveBeenCalledOnce())
  await e.fail('closed')
  await e.returnToPage()
  expect(e.windows).toHaveBeenCalledOnce()
  expect(e.result.current.signInNotice).toBeNull()
  expect(e.result.current.error).toBe('failed: closed')
})

it('shows a row for a blocked window, and one click finishes the same request', async () => {
  const e = await expired()
  await waitFor(() => expect(e.windows).toHaveBeenCalledOnce())
  await e.block()
  expect(e.result.current.signInNotice?.message).toMatch(/Allow pop-ups/)
  expect(e.result.current.busy).toBe(false)
  act(() => e.result.current.signInNow())
  expect(e.windows).toHaveBeenLastCalledWith(undefined)
  await e.answer()
  await waitFor(() => expect(e.result.current.connected).toBe(true))
  expect(e.result.current.signInNotice).toBeNull()
})

it('asks for a click after another account, and drops the row when another tab disconnects', async () => {
  const e = await expired()
  await waitFor(() => expect(e.windows).toHaveBeenCalledOnce())
  await e.fail('account')
  expect(e.result.current.signInNotice).toEqual({ reason: 'account', message: 'failed: account' })
  e.known.current = false
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(e.result.current.signInNotice).toBeNull()
  expect(e.result.current.remembered).toBe(false)
})

it('lets only one tab ask, and none while another tab is signed in', async () => {
  let taken = true
  const request = vi.fn(async (name: string, options: unknown, callback?: (lock: object | null) => unknown) => {
    const run = (callback ?? options) as (lock: object | null) => unknown
    if (name !== SIGN_IN_LOCK || !(options as { ifAvailable?: boolean }).ifAvailable) return run({})
    if (taken) return run(null)
    taken = true
    try { return await run({}) } finally { taken = false }
  })
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
  try {
    const e = await expired()
    await checked(e)
    await e.returnToPage()
    expect(e.windows).not.toHaveBeenCalled()
    taken = false
    await e.returnToPage()
    expect(e.windows).toHaveBeenCalledOnce()
    expect(taken).toBe(true)
    // A blocked request keeps waiting, but must not stop another tab.
    await e.block()
    expect(taken).toBe(false)
  } finally {
    Reflect.deleteProperty(navigator, 'locks')
  }
})

it('checks a saved sign-in again when the connection returns', async () => {
  const f = await fixture()
  const reconnect = vi.fn(async () => f.transport.connect())
    .mockRejectedValueOnce(new DriveSignInError('unreachable', 'offline'))
  const connect = vi.fn(f.transport.connect)
  const transport = { ...f.transport, hasRememberedConnection: () => true, reconnect, connect }
  const { result } = renderHook(() => useFullDriveBackup({
    transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(result.current.error).toMatch(/could not be reached/))
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(reconnect).toHaveBeenCalledOnce()
  await act(async () => { window.dispatchEvent(new Event('online')) })
  await waitFor(() => expect(result.current.connected).toBe(true))
  expect(result.current.error).toBeNull()
  expect(connect).not.toHaveBeenCalled()
})

it('auto-redirects once on load in Firefox Android PWA mode and falls back to a click notice after Back/reload or user input', async () => {
  const f = await fixture()
  const startRedirectConnect = vi.fn(() => true)
  const connect = vi.fn(f.transport.connect)
  const reconnect = vi.fn(async () => { throw new DriveSignInError('expired', 'expired') })
  const transport = {
    ...f.transport,
    hasRememberedConnection: () => true,
    usesRedirectSignIn: () => true,
    startRedirectConnect,
    hasPendingRedirectSignIn: () => false,
    reconnect,
    connect,
  }
  const first = renderHook(() => useFullDriveBackup({
    transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(startRedirectConnect).toHaveBeenCalledOnce())
  expect(startRedirectConnect).toHaveBeenCalledWith({
    intent: 'renew',
    newConnection: false,
  })
  expect(connect).not.toHaveBeenCalled()
  expect(sessionStorage.getItem(DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY)).toBe('1')

  // Restoring from bfcache after pressing Back clears the redirecting message and shows the fallback banner.
  act(() => {
    const event = new Event('pageshow') as PageTransitionEvent
    Object.defineProperty(event, 'persisted', { value: true })
    window.dispatchEvent(event)
  })
  expect(first.result.current.message).toBeNull()
  expect(first.result.current.signInNotice?.reason).toBe('redirect')
  first.unmount()

  // A subsequent load in the same tab session does not loop; it shows the manual Sign in banner instead.
  startRedirectConnect.mockClear()
  const second = renderHook(() => useFullDriveBackup({
    transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(second.result.current.signInNotice?.reason).toBe('redirect'))
  expect(startRedirectConnect).not.toHaveBeenCalled()

  act(() => second.result.current.signInNow())
  expect(startRedirectConnect).toHaveBeenCalledWith({
    intent: 'renew',
    newConnection: false,
    prompt: undefined,
  })
  second.unmount()

  // If the user interacts before auto-redirect can run, show the banner instead of yanking them away.
  sessionStorage.clear()
  startRedirectConnect.mockClear()
  const third = renderHook(
    ({ modalOpen }: { modalOpen: boolean }) => useFullDriveBackup({
      transport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef, modalOpen,
      blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
    }),
    { initialProps: { modalOpen: true } },
  )
  await waitFor(() => expect(third.result.current.error).toMatch(/needs authorization/))
  expect(startRedirectConnect).not.toHaveBeenCalled()
  fireEvent.pointerDown(window)
  third.rerender({ modalOpen: false })
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  await waitFor(() => expect(third.result.current.signInNotice?.reason).toBe('redirect'))
  expect(startRedirectConnect).not.toHaveBeenCalled()
  third.unmount()
})

it('completes a new-connection redirect with a restore offer and keeps renewals offer-free', async () => {
  const f = await fixture()

  // Returning from a new connection in Settings/Onboarding offers restore
  let pendingConnect = true
  const connectTransport = {
    ...f.transport,
    hasRememberedConnection: () => true,
    usesRedirectSignIn: () => true,
    hasPendingRedirectSignIn: () => pendingConnect,
    completeRedirectSignIn: vi.fn(async () => {
      pendingConnect = false
      await f.transport.connect()
      return { intent: 'connect' as const, newConnection: true }
    }),
  }
  const first = renderHook(() => useFullDriveBackup({
    transport: connectTransport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(first.result.current.restoreRequest?.kind).toBe('connection'))
  expect(first.result.current.connected).toBe(true)
  first.unmount()

  // Returning from a renewal connects without offering restore and clears the auto-redirect attempt guard
  f.transport.disconnect()
  markAutoRedirectAttempted()
  let pendingRenew = true
  const renewTransport = {
    ...f.transport,
    hasRememberedConnection: () => true,
    usesRedirectSignIn: () => true,
    hasPendingRedirectSignIn: () => pendingRenew,
    completeRedirectSignIn: vi.fn(async () => {
      pendingRenew = false
      await f.transport.connect()
      return { intent: 'renew' as const, newConnection: false }
    }),
  }
  const second = renderHook(() => useFullDriveBackup({
    transport: renewTransport, timerStatus: 'idle', timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }))
  await waitFor(() => expect(second.result.current.connected).toBe(true))
  await waitFor(() => expect(second.result.current.backupListAvailable).toBe(true))
  expect(second.result.current.restoreRequest).toBeNull()
  expect(sessionStorage.getItem(DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY)).toBeNull()
})

/** Never answers. Only Cancel, or the transport's own time limit, ends it. */
function frozen(options?: DriveTransferOptions): Promise<never> {
  options?.onProgress?.(1_258_291, 2_726_298)
  return new Promise((_resolve, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new DriveTransferError('cancelled')))
  })
}

it.each(['Settings', 'Homepage'])('%s shows upload progress, cancels, and retries the prepared copy', async entry => {
  const f = await fixture()
  await f.transport.connect()
  renderScreen(entry, f)
  const start = await screen.findByTestId('drive-backup-now')
  await waitFor(() => expect(start).toBeEnabled())
  const sent: string[] = []
  f.upload.mockImplementationOnce((request, options) => { sent.push(request.name); return frozen(options) })
  fireEvent.click(start)
  const bar = await screen.findByText('1.2 of 2.6 MB · 46%')
  expect(bar).toBeVisible()
  expect(screen.getByTestId('drive-backup-status')).toHaveTextContent('Uploading the backup…')
  if (entry === 'Homepage') expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled()
  fireEvent.click(screen.getByTestId('transfer-cancel'))
  expect(await screen.findByText(/Backup cancelled/)).toBeVisible()
  expect(screen.queryByTestId('drive-backup-error')).toBeNull()
  expect(screen.queryByTestId('transfer-progress')).toBeNull()
  await waitFor(() => expect(start).toHaveTextContent('Retry backup'))
  f.upload.mockClear()
  fireEvent.click(start)
  await waitFor(() => expect(screen.getByTestId('drive-backup-status')).toHaveTextContent('Backup saved.'))
  expect(f.upload.mock.calls.map(([request]) => request.name)).toEqual(sent)
})

it('recovers from a restore that stopped responding, after the same confirmation', async () => {
  const f = await fixture()
  await f.transport.connect()
  renderScreen('Settings', f)
  await waitFor(() => expect(screen.getByTestId('drive-restore-latest')).toBeEnabled())
  let manual = await requestManualRestore(f)
  f.download.mockRejectedValueOnce(new DriveTransferError('stalled'))
  fireEvent.click(manual.confirm)
  expect(await screen.findByRole('alert')).toHaveTextContent('stopped responding')
  expect(f.repository.getSessionsData()).toEqual(f.local)
  fireEvent.click(await screen.findByTestId('drive-retry-restore'))
  const dialog = await screen.findByRole('dialog', { name: 'Restore backup?' })
  expect(f.download).toHaveBeenCalledOnce()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Restore backup' }))
  expect(await screen.findByText('Backup restored.')).toBeVisible()
  expect(f.repository.getSessionsData()).toEqual(f.original)
  expect(screen.queryByTestId('drive-retry-restore')).toBeNull()
  manual = await requestManualRestore(f)
  expect(f.download).toHaveBeenCalledTimes(2)
})

it('cancels a restore while downloading and just before the switch, without a change', async () => {
  const f = await fixture()
  await f.transport.connect()
  renderScreen('Settings', f)
  await waitFor(() => expect(screen.getByTestId('drive-restore-latest')).toBeEnabled())
  let manual = await requestManualRestore(f)
  f.download.mockImplementationOnce((_id, _max, options) => frozen(options))
  fireEvent.click(manual.confirm)
  expect(await screen.findByText('Downloading the backup…')).toBeVisible()
  fireEvent.click(await screen.findByTestId('transfer-cancel'))
  expect(await screen.findByText('Restore cancelled. Local data was not changed.')).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()

  const replace = f.repository.replacePortableData.bind(f.repository)
  vi.spyOn(f.repository, 'replacePortableData').mockImplementationOnce((incoming, revision, options) =>
    replace(incoming, revision, { ...options, chunkSize: 1, onProgress: () => { fireEvent.click(screen.getByTestId('transfer-cancel')) } }))
  manual = await requestManualRestore(f)
  fireEvent.click(manual.confirm)
  await waitFor(() => expect(f.repository.replacePortableData).toHaveBeenCalled())
  expect(await screen.findByText('Restore cancelled. Local data was not changed.')).toBeVisible()
  expect(f.onAdopted).not.toHaveBeenCalled()
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(await f.repository.storedDataIntact()).toBe(true)
})

it('unlocks at Backup saved and removes older backups afterwards', async () => {
  const f = await fixture()
  await f.transport.connect()
  const { result } = renderBackup(f)
  await waitFor(() => expect(result.current.backupListAvailable || result.current.connected).toBe(true))
  await act(() => result.current.refresh())
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const list = f.transport.listAppData!.bind(f.transport)
  vi.spyOn(f.transport, 'listAppData').mockImplementation(async () => { await held; return list() })
  await act(() => result.current.backupNow())
  expect(result.current.message).toBe('Backup saved.')
  expect(result.current.busy).toBe(false)
  expect(result.current.backups).toHaveLength(3)
  expect(result.current.backups[0]!.backupId).toBe(result.current.status.lastBackupId)
  await act(async () => { release() })
  expect(result.current.backups).toHaveLength(3)
})

it('starts an automatic backup only after an idle pause', async () => {
  const f = await fixture()
  await f.transport.connect()
  await due(f)
  const view = renderHook((props: { timerStatus: 'idle' | 'running' }) => useFullDriveBackup({
    transport: f.transport, timerStatus: props.timerStatus, timerStatusRef: f.timerStatusRef,
    blockedReason: () => null, onAdopted: f.onAdopted, onNotify: f.onNotify,
  }), { initialProps: { timerStatus: 'idle' } })
  view.rerender({ timerStatus: 'running' })
  await pastIdle()
  expect(f.upload).not.toHaveBeenCalled()
  view.rerender({ timerStatus: 'idle' })
  await waitFor(() => expect(f.upload).toHaveBeenCalledOnce())
})

it('shows the backup this browser is on, and whether the data changed since', async () => {
  const f = await fixture()
  await f.transport.connect()
  renderScreen('Settings', f)
  await waitFor(() => expect(screen.getByTestId('drive-restore-latest')).toBeEnabled())
  expect(screen.queryByTestId('drive-current-backup')).toBeNull()
  expect(screen.queryByText('Current', { exact: true })).toBeNull()

  const manual = await requestManualRestore(f)
  fireEvent.click(manual.confirm)
  expect(await screen.findByText('Backup restored.')).toBeVisible()
  const line = screen.getByTestId('drive-current-backup')
  expect(line).toHaveTextContent('Older device')
  expect(line).toHaveTextContent('No changes since this backup.')
  const rows = within(screen.getByTestId('drive-backup-list'))
  expect(rows.getByText('Current', { exact: true })).toBeVisible()
  expect(within(screen.getByTestId('drive-latest')).queryByText('Current', { exact: true })).toBeNull()

  // Opening another session is not a change.
  const restored = f.repository.getSessionsData()
  const other = { ...restored.sessions[0]!, id: 'other-session', solves: [] }
  const selected = { ...restored, activeSessionId: restored.sessions.at(-1)!.id }
  await act(async () => { expect(await f.repository.saveSessions(selected)).toBe(true) })
  expect(line).toHaveTextContent('No changes since this backup.')
  await act(async () => {
    expect(await f.repository.saveSessions({ ...selected, sessions: [...selected.sessions, other] })).toBe(true)
  })
  expect(line).toHaveTextContent('You have made changes since this backup.')

  fireEvent.click(screen.getByTestId('drive-backup-now'))
  await waitFor(() => expect(within(screen.getByTestId('drive-latest')).getByText('Current', { exact: true })).toBeVisible())
  expect(line).toHaveTextContent('No changes since this backup.')
  await waitFor(() => expect(screen.getByTestId('drive-disconnect')).toBeEnabled())
  fireEvent.click(screen.getByTestId('drive-disconnect'))
  expect(screen.getByTestId('drive-current-backup')).toHaveTextContent('Current backup:')
})

it('merges a Drive backup that shares solves and adds new solves while keeping local-only solves and settings', async () => {
  const f = await fixture()
  await f.transport.connect()
  const baseSession = f.original.sessions[0]!
  const sharedSolve = baseSession.solves[0]!
  const driveOnlySolve = { ...sharedSolve, id: 'drive-only-solve', rawMs: 14_321, createdAt: sharedSolve.createdAt + 5_000 }
  const localOnlySolve = { ...sharedSolve, id: 'local-only-extra', rawMs: 11_222, createdAt: sharedSolve.createdAt + 9_000 }

  // Publish a Drive backup containing sharedSolve + driveOnlySolve.
  const driveData = {
    ...f.original,
    sessions: f.original.sessions.map((session, index) =>
      index === 0 ? { ...session, solves: [driveOnlySolve, ...session.solves] } : session,
    ),
  }
  expect(await f.repository.saveSessions(driveData)).toBe(true)
  const mergedBackup = await createSealedBackup(f.repository, 'Other PC')
  if (!mergedBackup.ok) throw new Error(mergedBackup.error)
  const publishedMerged = await publishSealedBackup(f.transport, f.repository, mergedBackup.sealed)
  if (!publishedMerged.ok) throw new Error(publishedMerged.error)

  // Now put local data into a diverged state with sharedSolve + localOnlySolve and a custom setting.
  const localData = {
    ...f.original,
    sessions: f.original.sessions.map((session, index) =>
      index === 0 ? { ...session, solves: [localOnlySolve, ...session.solves] } : session,
    ),
  }
  expect(await f.repository.saveSessions(localData)).toBe(true)
  const localSettings = f.repository.settingsSnapshot()
  if (!localSettings.ok) throw new Error(localSettings.message)
  expect(await f.repository.saveSettings({ ...localSettings.settings, holdDurationMs: 777 })).toBe(true)

  f.upload.mockClear()
  renderScreen('Settings', f, true, { mergeOnRestore: true })
  const restoreLatest = await screen.findByTestId('drive-restore-latest')
  await waitFor(() => expect(restoreLatest).toBeEnabled())
  fireEvent.click(restoreLatest)
  const dialog = await screen.findByRole('dialog', { name: 'Restore backup?' })
  expect(within(dialog).getByText(/merges them without duplicating solves/)).toBeVisible()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Restore backup' }))

  expect(await screen.findByText(/Backup merged: 1 solve added/)).toBeVisible()
  expect(f.upload).not.toHaveBeenCalled()

  const adopted = f.repository.getSessionsData()
  const mergedSolveIds = adopted.sessions[0]!.solves.map((s) => s.id)
  expect(mergedSolveIds).toContain('drive-only-solve')
  expect(mergedSolveIds).toContain('local-only-extra')
  expect(mergedSolveIds).toContain(sharedSolve.id)
  expect(new Set(mergedSolveIds).size).toBe(mergedSolveIds.length)
  const savedSettings = f.repository.settingsSnapshot()
  expect(savedSettings.ok && savedSettings.settings.holdDurationMs).toBe(777)

  // Verify persistence across repository reopen.
  f.repository.close()
  installApplicationRepository(null)
  expect((await openLocalRepository(f.idb)).status).toBe('active')
  const reopenedIds = getApplicationRepository()!.getSessionsData().sessions[0]!.solves.map((s) => s.id)
  expect(reopenedIds).toContain('drive-only-solve')
  expect(reopenedIds).toContain('local-only-extra')
  expect(new Set(reopenedIds).size).toBe(reopenedIds.length)
})

it('replaces local data without merging by default when restoring an overlapping Drive backup', async () => {
  const f = await fixture()
  await f.transport.connect()
  const baseSession = f.original.sessions[0]!
  const sharedSolve = baseSession.solves[0]!
  const driveOnlySolve = { ...sharedSolve, id: 'drive-only-solve', rawMs: 14_321, createdAt: sharedSolve.createdAt + 5_000 }
  const localOnlySolve = { ...sharedSolve, id: 'local-only-extra', rawMs: 11_222, createdAt: sharedSolve.createdAt + 9_000 }

  // Publish a Drive backup containing sharedSolve + driveOnlySolve and the default holdDurationMs.
  const baseSettings = f.repository.settingsSnapshot()
  if (!baseSettings.ok) throw new Error(baseSettings.message)
  const driveData = {
    ...f.original,
    sessions: f.original.sessions.map((session, index) =>
      index === 0 ? { ...session, solves: [driveOnlySolve, ...session.solves] } : session,
    ),
  }
  expect(await f.repository.saveSessions(driveData)).toBe(true)
  const backup = await createSealedBackup(f.repository, 'Other PC')
  if (!backup.ok) throw new Error(backup.error)
  const published = await publishSealedBackup(f.transport, f.repository, backup.sealed)
  if (!published.ok) throw new Error(published.error)

  // Diverge local data with sharedSolve + localOnlySolve and a custom holdDurationMs.
  const localData = {
    ...f.original,
    sessions: f.original.sessions.map((session, index) =>
      index === 0 ? { ...session, solves: [localOnlySolve, ...session.solves] } : session,
    ),
  }
  expect(await f.repository.saveSessions(localData)).toBe(true)
  expect(await f.repository.saveSettings({ ...baseSettings.settings, holdDurationMs: 777 })).toBe(true)

  f.upload.mockClear()
  renderScreen('Settings', f)
  const restoreLatest = await screen.findByTestId('drive-restore-latest')
  await waitFor(() => expect(restoreLatest).toBeEnabled())
  fireEvent.click(restoreLatest)
  const dialog = await screen.findByRole('dialog', { name: 'Restore backup?' })
  expect(within(dialog).queryByText(/merges them without duplicating solves/)).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Restore backup' }))

  expect(await screen.findByText('Backup restored.')).toBeVisible()
  expect(f.upload).not.toHaveBeenCalled()

  const adopted = f.repository.getSessionsData()
  const restoredSolveIds = adopted.sessions[0]!.solves.map((s) => s.id)
  expect(restoredSolveIds).toContain('drive-only-solve')
  expect(restoredSolveIds).toContain(sharedSolve.id)
  expect(restoredSolveIds).not.toContain('local-only-extra')
  const savedSettings = f.repository.settingsSnapshot()
  expect(savedSettings.ok && savedSettings.settings.holdDurationMs).toBe(baseSettings.settings.holdDurationMs)
  expect(screen.getByTestId('drive-current-backup')).toHaveTextContent('Other PC')
  expect(screen.getByTestId('drive-current-backup')).toHaveTextContent('No changes since this backup.')
})

it('renames a backup from its name, with a loading circle until the original is replaced', async () => {
  const f = await fixture()
  renderScreen('Settings', f)
  fireEvent.click(within(await connectionOffer(f)).getByRole('button', { name: 'Restore later' }))
  fireEvent.click(screen.getByTestId('drive-show-restore'))

  const row = () => screen.getByTestId(`restore-backup-${f.olderId}`).closest('li')!
  fireEvent.click(within(row()).getByRole('button', { name: /^Rename backup/ }))
  const input = within(row()).getByRole('textbox', { name: 'Backup name' })
  expect(input).toHaveFocus()
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(within(row()).queryByRole('textbox')).not.toBeInTheDocument()
  expect(f.upload).not.toHaveBeenCalled()

  // A failure keeps the typed name for another try.
  f.upload.mockRejectedValueOnce(new Error('offline.'))
  fireEvent.click(within(row()).getByRole('button', { name: /^Rename backup/ }))
  fireEvent.change(within(row()).getByRole('textbox'), { target: { value: 'Before comp' } })
  fireEvent.keyDown(within(row()).getByRole('textbox'), { key: 'Enter' })
  expect(await screen.findByTestId('drive-backup-error')).toHaveTextContent('the original backup was kept')
  await waitFor(() => expect(within(row()).getByRole('textbox')).toHaveValue('Before comp'))

  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const remove = f.transport.deleteBackup
  const deleted = vi.spyOn(f.transport, 'deleteBackup').mockImplementation(async id => { await held; await remove(id) })
  fireEvent.click(within(row()).getByRole('button', { name: 'Save' }))
  expect(await within(row()).findByTestId('drive-backup-saving')).toBeVisible()
  expect(screen.getByTestId('drive-restore-latest')).toBeDisabled()
  await waitFor(() => expect(deleted).toHaveBeenCalledWith(f.olderFileId))
  await act(async () => { release() })
  const title = await within(row()).findByRole('button', { name: 'Rename backup Before comp' })
  await waitFor(() => expect(title).toHaveFocus())
  expect(screen.getByTestId('drive-backup-status')).toHaveTextContent('Backup renamed.')
  expect(f.onNotify).toHaveBeenCalledWith('Backup renamed.')
  expect(f.repository.getSessionsData()).toEqual(f.local)
  expect(f.transport.__peekRemote!()).toHaveLength(2)

  const { dialog, confirm } = await requestManualRestore(f)
  expect(within(dialog).getByText('Before comp')).toBeVisible()
  fireEvent.click(confirm)
  expect(await screen.findByText('Backup restored.')).toBeVisible()
  expect(f.repository.getSessionsData()).toEqual(f.original)
})
