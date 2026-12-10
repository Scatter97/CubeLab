import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import { createMemoryDriveTransport } from '../lib/driveTransport'
import { createSealedBackup, publishSealedBackup } from '../lib/fullBackupDrive'
import { getApplicationRepository, installApplicationRepository } from '../lib/repository/authority'
import { createMemoryIdb } from '../lib/repository/memoryIdb'
import { migrateLocalStorageInto, openLocalRepository } from '../lib/repository/repository'
import { SESSIONS_STORAGE_KEY } from '../lib/storage'
import { FullDriveBackupDialog } from './FullDriveBackupDialog'
import { Onboarding } from './Onboarding'

afterEach(() => {
  cleanup()
  installApplicationRepository(null)
  localStorage.clear()
  vi.restoreAllMocks()
})

it.each(['Settings', 'Onboarding'])('%s restores only the clicked backup and advances only after commit', async (entry) => {
  const idb = createMemoryIdb()
  localStorage.setItem(SESSIONS_STORAGE_KEY, readFileSync('tests/fixtures/storage/sessions-v7.json', 'utf8'))
  const opened = await openLocalRepository(idb)
  if (opened.status !== 'needs-migration') throw new Error('Expected a new database')
  await migrateLocalStorageInto(opened.database, localStorage)
  const repository = getApplicationRepository()!
  const original = repository.getSessionsData()
  const local = { ...original, sessions: original.sessions.map(s => ({ ...s, name: 'Local only' })) }
  const transport = createMemoryDriveTransport()
  await transport.connect()
  const sealed = await createSealedBackup(repository, 'Backup device')
  if (!sealed.ok) throw new Error(sealed.error)
  const published = await publishSealedBackup(transport, repository, sealed.sealed)
  if (!published.ok) throw new Error(published.error)
  expect(await repository.saveSessions(local)).toBe(true)
  const newer = await createSealedBackup(repository, 'Other device')
  if (!newer.ok) throw new Error(newer.error)
  expect((await publishSealedBackup(transport, repository, newer.sealed)).ok).toBe(true)
  transport.disconnect()

  const download = vi.spyOn(transport, 'downloadFileBytes')
  const upload = vi.spyOn(transport, 'uploadImmutableFile')
  const onAdopted = vi.fn()
  const onNotify = vi.fn()
  const settings = repository.settingsSnapshot()
  if (!settings.ok) throw new Error(settings.message)
  const localSettings = settings.settings
  const timerStatusRef: { current: 'idle' | 'running' } = { current: 'idle' }
  function RestoreScreen() {
    const drive = useFullDriveBackup({
      transport,
      timerStatus: timerStatusRef.current,
      timerStatusRef,
      blockedReason: () => null,
      onAdopted,
      onNotify,
    })
    if (entry === 'Settings') {
      return <FullDriveBackupDialog open drive={drive} transport={transport} onClose={vi.fn()} />
    }
    return <Onboarding mode="first-run" drive={drive} transport={transport}
      sessionsData={local} settings={localSettings}
      drawScrambleMode="net" onDrawScrambleModeChange={vi.fn()} onChangeSettings={vi.fn()}
      onCommitSetup={vi.fn()} onImportBackup={vi.fn()} onMarkComplete={vi.fn()}
      onSkip={vi.fn()} onClose={vi.fn()} onFinish={vi.fn()} />
  }
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  render(<RestoreScreen />)
  if (entry === 'Onboarding') fireEvent.click(screen.getByTestId('onboarding-returning'))
  fireEvent.click(screen.getByTestId(entry === 'Settings' ? 'drive-connect' : 'onboarding-returning-connect'))
  const label = await screen.findByText(/Backup device/)
  const restore = within(label.closest('li')!).getByRole('button', { name: 'Restore' })
  expect(screen.getByText('Restoring a backup replaces this browser’s sessions, solves, settings, and Training history.')).toBeVisible()
  fireEvent.click(label)
  expect(download).not.toHaveBeenCalled()
  expect(repository.getSessionsData()).toEqual(local)

  timerStatusRef.current = 'running'
  fireEvent.click(restore)
  expect(await screen.findByRole('alert')).toHaveTextContent(/timer to return to idle/)
  expect(download).not.toHaveBeenCalled()
  timerStatusRef.current = 'idle'

  download.mockResolvedValueOnce(new Uint8Array([1, 2, 3]))
  fireEvent.click(restore)
  expect(await screen.findByRole('alert')).toHaveTextContent(/integrity/)
  expect(onAdopted).not.toHaveBeenCalled()
  expect(repository.getSessionsData()).toEqual(local)

  const replace = repository.replacePortableData.bind(repository)
  const staging = vi.spyOn(repository, 'replacePortableData')
  staging.mockImplementationOnce((incoming, revision) => replace(incoming, revision, { interruptAtChunk: 0 }))
  fireEvent.click(restore)
  expect(await screen.findByText(/Restoring the backup was interrupted/)).toBeVisible()
  expect(onAdopted).not.toHaveBeenCalled()
  expect(onNotify).not.toHaveBeenCalled()
  expect(repository.getSessionsData()).toEqual(local)

  let activate!: () => void
  const activation = new Promise<void>((resolve) => { activate = resolve })
  staging.mockImplementationOnce((incoming, revision, options) =>
    replace(incoming, revision, {
      beforeActivate: async () => {
        await activation
        await options?.beforeActivate?.()
      },
    }),
  )
  act(() => {
    restore.click()
    restore.click()
  })
  expect(await screen.findByText('Replacing local data…')).toBeVisible()
  expect(restore).toBeDisabled()
  expect(download).toHaveBeenCalledTimes(3)
  expect(download.mock.calls.every(([fileId]) => fileId === published.fileId)).toBe(true)
  expect(onNotify).not.toHaveBeenCalled()
  await act(async () => { activate() })
  if (entry === 'Settings') expect(await screen.findByText('Backup restored.')).toBeVisible()
  else expect(await screen.findByTestId('onboarding-device-finish')).toBeVisible()
  expect(onAdopted).toHaveBeenCalledOnce()
  expect(onNotify).toHaveBeenCalledWith('Backup restored.')
  expect(upload).not.toHaveBeenCalled()
  repository.close()
  installApplicationRepository(null)
  expect((await openLocalRepository(idb)).status).toBe('active')
  expect(getApplicationRepository()!.getSessionsData()).toEqual(original)
})
