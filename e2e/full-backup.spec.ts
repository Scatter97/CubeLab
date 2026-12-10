import { expect, test, type Page } from '@playwright/test'
import { chooseTestOption } from './interactions'
import { readLiveRepository, readLiveSessions } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('cubelab:settings:v1')) return
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({
        version: 13,
        settings: { inspectionEnabled: false, holdDurationMs: 0 },
      }),
    )
  })
})

async function waitForApp(page: Page) {
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function recordSolve(page: Page) {
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready', { timeout: 3_000 })
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
}

async function openDrive(page: Page) {
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await settings.getByTestId('settings-drive-button').click()
  const drive = page.getByRole('dialog', { name: 'Google Drive backup' })
  await expect(drive).toBeVisible()
  return drive
}

test('Settings restores the requested backup with one click and keeps it after reload', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await waitForApp(page)
  await recordSolve(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  const drive = await openDrive(page)
  await drive.getByTestId('drive-connect').click()
  await expect(drive.getByTestId('drive-account')).toContainText('mock')
  await drive.getByTestId('drive-backup-now').click()
  await expect(drive.getByTestId('drive-backup-status')).toContainText('Backup saved', {
    timeout: 20_000,
  })
  await expect(drive.getByTestId('drive-backup-list')).toContainText('1 solve')
  const backedUp = await readLiveRepository(page)
  await drive.getByRole('button', { name: 'Close' }).click()
  await recordSolve(page)
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  const again = await openDrive(page)
  await expect(again.getByText('Restoring a backup replaces this browser’s sessions, solves, settings, and Training history.')).toBeVisible()
  const row = again.getByRole('listitem').filter({ hasText: '1 solve' })
  await row.getByText(/1 solve/).click()
  expect((await readLiveSessions(page))?.sessions[0]?.solves).toHaveLength(2)
  await row.getByRole('button', { name: 'Restore' }).click()
  await expect(again.getByRole('status')).toHaveText('Backup restored.')
  await expect(again.getByRole('listitem')).toHaveCount(1)
  await page.reload()
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  const restored = await readLiveRepository(page)
  expect(restored.sessions).toEqual(backedUp.sessions)
  expect(restored.settings).toEqual(backedUp.settings)
})

test('a corrupt backup and an old snapshot family do not replace local solves', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  await recordSolve(page)
  const drive = await openDrive(page)
  await drive.getByTestId('drive-connect').click()
  await page.evaluate(async () => {
    const transport = (window as {
      __cubeLabMockDrive?: {
        uploadImmutableFile: (request: {
          name: string
          bytes: Uint8Array
          mimeType: string
          appProperties: Record<string, string>
        }) => Promise<{ id: string }>
        uploadDeviceBackup: (content: string, deviceId: string) => Promise<unknown>
      }
    }).__cubeLabMockDrive
    if (!transport) throw new Error('Mock Drive is not installed')
    await transport.uploadDeviceBackup('{"app":"CubeLab","format":"cubelab-backup"}', 'legacy-device')
    await transport.uploadImmutableFile({
      name: 'cubelab-full-backup-00000000-0000-4000-8000-000000000001.json.gz',
      bytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: 'application/gzip',
      appProperties: {
        app: 'CubeLab',
        format: 'cubelab-full-backup',
        version: '1',
        backupId: '00000000-0000-4000-8000-000000000001',
        status: 'complete',
        createdAt: new Date().toISOString(),
        deviceLabel: 'Corrupt',
        sessions: '1',
        solves: '9',
        trainingAttempts: '0',
        sha256: 'a'.repeat(64),
      },
    })
  })
  await drive.getByRole('button', { name: 'Close' }).click()
  const again = await openDrive(page)
  await expect(again.getByTestId('drive-backup-list')).toContainText('Corrupt')
  await again.getByRole('button', { name: 'Restore' }).click()
  await expect(again.getByTestId('drive-backup-error')).toContainText(/not changed|does not match|could not/i, {
    timeout: 15_000,
  })
  await expect(page.getByRole('dialog', { name: 'Replace local data?' })).toHaveCount(0)
  expect((await readLiveSessions(page))?.sessions.reduce((count, session) => count + session.solves.length, 0)).toBe(1)
})

test('first-run onboarding browses, rejects corrupt bytes, then restores a specific backup in one click', async ({
  browser,
}) => {
  test.setTimeout(90_000)
  const first = await browser.newContext({ storageState: 'e2e/storage-state.json' })
  const second = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const left = await first.newPage()
  const right = await second.newPage()
  await left.addInitScript(() => {
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 13, settings: { inspectionEnabled: false, holdDurationMs: 0 },
    }))
  })
  await left.goto('/')
  await waitForApp(left)
  await right.goto('/')
  await expect(right.getByTestId('onboarding-returning')).toBeVisible()
  await recordSolve(left)
  const drive = await openDrive(left)
  await drive.getByTestId('drive-connect').click()
  await drive.getByTestId('drive-backup-now').click()
  await expect(drive.getByTestId('drive-backup-status')).toContainText('Backup saved', { timeout: 20_000 })
  const transferred = await left.evaluate(async () => {
    const transport = (window as {
      __cubeLabMockDrive?: {
        listAppData: () => Promise<Array<{ id: string; name: string; appProperties?: Record<string, string> }>>
        downloadFileBytes: (id: string, max: number) => Promise<Uint8Array>
      }
    }).__cubeLabMockDrive
    if (!transport?.listAppData) throw new Error('Mock Drive cannot list files')
    const files = await transport.listAppData()
    const backup = files.find((file) => file.name.startsWith('cubelab-full-backup-'))
    if (!backup) throw new Error('No complete backup was uploaded')
    const bytes = await transport.downloadFileBytes(backup.id, 16 * 1024 * 1024)
    return {
      name: backup.name,
      appProperties: backup.appProperties ?? {},
      bytes: Array.from(bytes),
    }
  })

  const before = await readLiveSessions(right)
  await right.evaluate(async (file) => {
    const transport = (window as { __cubeLabMockDrive?: import('../src/lib/driveTransport').DriveTransport }).__cubeLabMockDrive
    if (!transport?.uploadImmutableFile) throw new Error('Mock Drive cannot upload')
    await transport.connect()
    const good = { ...file, bytes: new Uint8Array(file.bytes), mimeType: 'application/gzip' }
    await transport.uploadImmutableFile(good)
    const corruptId = crypto.randomUUID()
    await transport.uploadImmutableFile({
      ...good,
      name: `cubelab-full-backup-${corruptId}.json.gz`,
      bytes: new Uint8Array([1, 2, 3]),
      appProperties: { ...good.appProperties, backupId: corruptId, deviceLabel: 'Corrupt' },
    })
    transport.disconnect()
  }, transferred)
  await right.getByTestId('onboarding-returning').click()
  await right.getByTestId('onboarding-returning-connect').click()
  const rows = right.getByRole('listitem').filter({ has: right.getByRole('button', { name: 'Restore' }) })
  await expect(rows).toHaveCount(2)
  await rows.filter({ hasText: 'Corrupt' }).getByText(/Corrupt/).click()
  expect(await readLiveSessions(right)).toEqual(before)
  await rows.filter({ hasText: 'Corrupt' }).getByRole('button').click()
  await expect(right.getByRole('alert')).toContainText('integrity')
  expect(await readLiveSessions(right)).toEqual(before)
  await rows.filter({ hasNotText: 'Corrupt' }).getByRole('button').click()
  await right.getByTestId('onboarding-device-finish').click()
  await expect(right.getByTestId('solve-count')).toHaveText('1', { timeout: 20_000 })
  await right.reload()
  await waitForApp(right)
  expect(await readLiveSessions(right)).toEqual(await readLiveSessions(left))
  await first.close()
  await second.close()
})

test('automatic backup stays off until 25 solves and then uploads once', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/')
  await waitForApp(page)
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await chooseTestOption(page, 'settings-automatic-backup', '25')
  await settings.getByTestId('settings-drive-button').click()
  const drive = page.getByRole('dialog', { name: 'Google Drive backup' })
  await drive.getByTestId('drive-connect').click()
  await drive.getByRole('button', { name: 'Close' }).click()
  await expect(drive).toBeHidden()

  for (let index = 0; index < 24; index += 1) await recordSolve(page)
  await expect(page.getByTestId('solve-count')).toHaveText('24')
  await page.waitForTimeout(1_000)
  const early = await page.evaluate(async () => {
    const transport = (window as {
      __cubeLabMockDrive?: { listAppData?: () => Promise<Array<{ name: string }>> }
    }).__cubeLabMockDrive
    return (await transport?.listAppData?.()) ?? []
  })
  expect(early.filter((file) => file.name.startsWith('cubelab-full-backup-'))).toHaveLength(0)

  await recordSolve(page)
  await expect(page.getByTestId('solve-count')).toHaveText('25')
  await expect.poll(async () => {
    return page.evaluate(async () => {
      const transport = (window as {
        __cubeLabMockDrive?: { listAppData?: () => Promise<Array<{ name: string }>> }
      }).__cubeLabMockDrive
      const files = (await transport?.listAppData?.()) ?? []
      return files.filter((file) => file.name.startsWith('cubelab-full-backup-')).length
    })
  }, { timeout: 20_000 }).toBe(1)

  await recordSolve(page)
  await page.waitForTimeout(1_000)
  const after = await page.evaluate(async () => {
    const transport = (window as {
      __cubeLabMockDrive?: { listAppData?: () => Promise<Array<{ name: string }>> }
    }).__cubeLabMockDrive
    const files = (await transport?.listAppData?.()) ?? []
    return files.filter((file) => file.name.startsWith('cubelab-full-backup-')).length
  })
  expect(after).toBe(1)
})
