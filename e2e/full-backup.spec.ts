import { RESTART_GUARD_MS } from '../src/timer/machine'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { chooseTestOption } from './interactions'
import { readLiveRepository, readLiveSessions } from './liveRepository'

/** Longer than the pause an automatic backup waits for. */
const PAST_IDLE_MS = 4_500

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
  await page.waitForTimeout(RESTART_GUARD_MS)
}

async function openDrive(page: Page) {
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await page.getByTestId('settings-category-data').click()
  const drive = settings
  await expect(drive).toBeVisible()
  return drive
}

async function switchOffPersonalBestBackups(settings: Locator) {
  for (const kind of ['single', 'ao5', 'ao12']) {
    const toggle = settings.getByTestId(`settings-backup-after-pb-${kind}`)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
  }
}

test('Settings offers restore on explicit login, confirms manual restore and keeps it after reload', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await waitForApp(page)
  await recordSolve(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  const drive = await openDrive(page)
  // Random solve times could otherwise be a PB and add a backup.
  await switchOffPersonalBestBackups(drive)
  await drive.getByTestId('drive-connect').click()
  await expect(drive.getByTestId('drive-account')).toContainText('mock')
  await expect(drive.getByText('No complete backups yet.')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Restore your CubeLab data?' })).toHaveCount(0)
  await drive.getByTestId('drive-backup-now').click()
  await expect(drive.getByTestId('drive-backup-status')).toContainText('Backup saved', {
    timeout: 20_000,
  })
  await expect(drive.getByTestId('drive-latest')).toContainText('1 solve')
  await expect(drive.getByTestId('drive-latest').getByText('Current', { exact: true })).toBeVisible()
  await expect(drive.getByTestId('drive-current-backup')).toContainText('No changes since this backup.')
  const backedUp = await readLiveRepository(page)
  await drive.getByTestId('settings-done').click()
  await recordSolve(page)
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  const again = await openDrive(page)
  await expect(again.getByTestId('drive-latest')).toBeVisible()
  await expect(again.getByTestId('drive-current-backup')).toContainText('You have made changes since this backup.')
  await expect(page.getByRole('dialog', { name: 'Restore your CubeLab data?' })).toHaveCount(0)
  await again.getByTestId('drive-disconnect').click()
  await again.getByTestId('drive-connect').click()
  const offered = page.getByRole('dialog', { name: 'Restore your CubeLab data?' })
  await expect(offered).toBeVisible()
  await expect(offered.getByRole('radio')).toBeChecked()
  await expect(offered.getByText('Latest', { exact: true })).toBeVisible()
  expect((await readLiveSessions(page))?.sessions[0]?.solves).toHaveLength(2)
  await offered.getByRole('button', { name: 'Restore later' }).click()
  await expect(offered).toBeHidden()
  await expect(again.getByTestId('drive-account')).toContainText('mock')
  expect((await readLiveSessions(page))?.sessions[0]?.solves).toHaveLength(2)
  await expect(again.getByText('Restoring a backup replaces this browser’s sessions, solves, settings, Training history, and match history.')).toBeVisible()
  const row = again.getByTestId('drive-latest')
  await row.getByText(/1 solve/).click()
  expect((await readLiveSessions(page))?.sessions[0]?.solves).toHaveLength(2)
  const restore = again.getByRole('button', { name: 'Restore latest' })
  await restore.click()
  const confirm = page.getByRole('dialog', { name: 'Restore backup?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByRole('textbox')).toHaveCount(0)
  await expect(confirm.getByRole('row', { name: /Solves/ }).getByRole('cell')).toHaveText(['2', '1'])
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(confirm).toBeHidden()
  await expect(restore).toBeFocused()
  expect((await readLiveSessions(page))?.sessions[0]?.solves).toHaveLength(2)
  await restore.click()
  await confirm.getByRole('button', { name: 'Restore backup' }).click()
  await expect(again.getByTestId('drive-backup-status')).toHaveText('Backup restored.')
  await expect(again.getByTestId('drive-latest')).toHaveCount(1)
  await page.reload()
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  const restored = await readLiveRepository(page)
  expect(restored.sessions).toEqual(backedUp.sessions)
  expect(restored.settings).toEqual(backedUp.settings)
  const reopened = await openDrive(page)
  await expect(reopened.getByTestId('drive-current-backup')).toContainText('No changes since this backup.')
})

test('a corrupt backup and an old snapshot family do not replace local solves', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  await recordSolve(page)
  const drive = await openDrive(page)
  await drive.getByTestId('drive-connect').click()
  await expect(drive.getByText('No complete backups yet.')).toBeVisible()
  await page.evaluate(async () => {
    const transport = (window as {
      __cubeLabMockDrive?: {
        uploadImmutableFile: (request: {
          name: string
          bytes: Uint8Array
          mimeType: string
          appProperties: Record<string, string>
        }) => Promise<{ id: string }>
      }
    }).__cubeLabMockDrive
    if (!transport) throw new Error('Mock Drive is not installed')
    await transport.uploadImmutableFile({
      name: 'cubelab-backup-legacy-device.json',
      bytes: new TextEncoder().encode('{"app":"CubeLab","format":"cubelab-backup"}'),
      mimeType: 'application/json',
      appProperties: { app: 'CubeLab', format: 'cubelab-backup' },
    })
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
  await drive.getByTestId('settings-done').click()
  const again = await openDrive(page)
  await expect(again.getByTestId('drive-latest')).toContainText('Corrupt')
  await again.getByRole('button', { name: 'Restore latest' }).click()
  const confirmation = page.getByRole('dialog', { name: 'Restore backup?' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Restore backup' }).click()
  await expect(again.getByTestId('drive-backup-error')).toContainText(/not changed|does not match|could not/i, {
    timeout: 15_000,
  })
  await expect(confirmation).toBeHidden()
  expect((await readLiveSessions(page))?.sessions.reduce((count, session) => count + session.solves.length, 0)).toBe(1)
})

test('first-run onboarding offers a restore, rejects corrupt bytes, then confirms a specific backup', async ({
  browser,
}) => {
  test.setTimeout(90_000)
  const first = await browser.newContext({ storageState: 'e2e/storage-state.json' })
  const second = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const left = await first.newPage()
  const right = await second.newPage()
  await left.addInitScript(() => {
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 14, settings: { inspectionEnabled: false, holdDurationMs: 0, fullscreenTimer: false },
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
  const offer = right.getByRole('dialog', { name: 'Restore your CubeLab data?' })
  await expect(offer).toBeVisible()
  await expect(offer.getByRole('radio')).toHaveCount(2)
  const corrupt = offer.getByRole('radio', { name: /Corrupt/ })
  await expect(corrupt).toBeChecked()
  const valid = offer.getByTestId(`drive-restore-option-${transferred.appProperties.backupId}`)
  await valid.check()
  await expect(valid).toBeChecked()
  expect(await readLiveSessions(right)).toEqual(before)
  await corrupt.check()
  await offer.getByRole('button', { name: 'Restore backup' }).click()
  await expect(offer).toBeHidden()
  await expect(right.getByRole('alert')).toContainText('integrity')
  expect(await readLiveSessions(right)).toEqual(before)
  const rows = right.getByRole('listitem').filter({ has: right.getByRole('button', { name: 'Restore' }) })
  await expect(rows).toHaveCount(2)
  await rows.filter({ hasNotText: 'Corrupt' }).getByText(/1 solve/).click()
  expect(await readLiveSessions(right)).toEqual(before)
  await rows.filter({ hasNotText: 'Corrupt' }).getByRole('button').click()
  await right.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore backup' }).click()
  await right.getByTestId('onboarding-device-finish').click()
  await expect(right.getByTestId('solve-count')).toHaveText('1', { timeout: 20_000 })
  await right.reload()
  await waitForApp(right)
  expect(await readLiveSessions(right)).toEqual(await readLiveSessions(left))
  expect((await readLiveRepository(right)).settings?.settings.fullscreenTimer).toBe(false)

  const openWithBackup = async () => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const page = await context.newPage()
    await page.goto('/')
    await expect(page.getByTestId('onboarding-returning')).toBeVisible()
    await page.evaluate(async file => {
      const transport = (window as { __cubeLabMockDrive?: import('../src/lib/driveTransport').DriveTransport }).__cubeLabMockDrive
      if (!transport?.uploadImmutableFile) throw new Error('Mock Drive cannot upload')
      await transport.connect()
      await transport.uploadImmutableFile({ ...file, bytes: new Uint8Array(file.bytes), mimeType: 'application/gzip' })
      transport.disconnect()
    }, transferred)
    return { context, page }
  }
  const { context: importContext, page: importPage } = await openWithBackup()
  // Link this same populated account after an import without prompting to replace it.
  await importPage.getByTestId('onboarding-import-cstimer').click()
  await importPage.getByTestId('onboarding-import-file').setInputFiles({
    name: 'local.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(JSON.stringify({
      session1: [[12345, 'R U', '', 1700000000]],
      properties: { sessionData: JSON.stringify({ 1: { name: 'Imported', opt: { scrType: '222' } } }) },
    })),
  })
  await importPage.getByTestId('onboarding-import-confirm').click()
  await importPage.getByTestId('onboarding-settings-continue').click()
  await importPage.getByTestId('onboarding-appearance-continue').click()
  await importPage.getByTestId('onboarding-backup-connect').click()
  await expect(importPage.getByTestId('onboarding-backup-list-toggle')).toBeEnabled()
  await expect(importPage.getByRole('dialog')).toHaveCount(0)
  await importPage.getByTestId('onboarding-maybe-later').click()
  await waitForApp(importPage)
  expect((await readLiveSessions(importPage))?.sessions[0]?.name).toBe('Imported')
  await importContext.close()

  const { context: third, page: skipped } = await openWithBackup()
  const untouched = await readLiveSessions(skipped)
  await skipped.getByTestId('onboarding-returning').click()
  await skipped.getByTestId('onboarding-returning-connect').click()
  await skipped.getByRole('dialog', { name: 'Restore your CubeLab data?' })
    .getByRole('button', { name: 'Restore later' }).click()
  await waitForApp(skipped)
  expect(await readLiveSessions(skipped)).toEqual(untouched)
  const kept = await openDrive(skipped)
  await expect(kept.getByTestId('drive-account')).toContainText('mock')
  await expect(kept.getByTestId('drive-latest')).toHaveCount(1)
  await expect(skipped.getByRole('dialog', { name: 'Restore your CubeLab data?' })).toHaveCount(0)
  await third.close()
  await first.close()
  await second.close()
})

test('automatic backup stays off until 25 solves and then uploads once', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/')
  await waitForApp(page)
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await page.getByTestId('settings-category-data').click()
  const drive = settings
  await chooseTestOption(page, 'settings-automatic-backup', '25')
  // Count solves only; personal bests have their own trigger and test.
  await switchOffPersonalBestBackups(drive)
  await drive.getByTestId('drive-connect').click()
  await drive.getByTestId('settings-done').click()
  await expect(drive).toBeHidden()
  await expect(page.getByTestId('home-backups-button')).toHaveAttribute('data-backup-state', 'connected')

  for (let index = 0; index < 24; index += 1) await recordSolve(page)
  await expect(page.getByTestId('solve-count')).toHaveText('24')
  await page.waitForTimeout(PAST_IDLE_MS)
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
  await page.waitForTimeout(PAST_IDLE_MS)
  const after = await page.evaluate(async () => {
    const transport = (window as {
      __cubeLabMockDrive?: { listAppData?: () => Promise<Array<{ name: string }>> }
    }).__cubeLabMockDrive
    const files = (await transport?.listAppData?.()) ?? []
    return files.filter((file) => file.name.startsWith('cubelab-full-backup-')).length
  })
  expect(after).toBe(1)
})

test('Settings offers only earlier snapshots in Older backups', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('/')
  await waitForApp(page)
  const settings = await openDrive(page)
  // Random solve times could otherwise be a PB and add a backup.
  await switchOffPersonalBestBackups(settings)
  await settings.getByTestId('drive-connect').click()
  await settings.getByTestId('drive-backup-now').click()
  await expect(settings.getByTestId('drive-latest')).toContainText('0 solves')
  await expect(settings.getByTestId('drive-show-restore')).toHaveCount(0)
  await settings.getByTestId('settings-done').click()
  await recordSolve(page)
  await openDrive(page)
  await settings.getByTestId('drive-backup-now').click()
  await expect(settings.getByTestId('drive-latest')).toContainText('1 solve')
  await expect(settings.getByTestId('drive-backup-list')).toHaveCount(0)
  await settings.getByRole('button', { name: /Older backups/ }).click()
  const older = settings.getByTestId('drive-backup-list')
  await expect(older.getByRole('listitem')).toHaveCount(1)
  await expect(older).toContainText('0 solves')
  await expect(older.getByText('Current', { exact: true })).toHaveCount(0)
  await older.getByRole('button', { name: 'Restore' }).click()
  const review = page.getByRole('dialog', { name: 'Restore backup?' })
  await expect(review.getByRole('row', { name: /Solves/ }).getByRole('cell')).toHaveText(['1', '0'])
  await review.getByRole('button', { name: 'Cancel' }).click()
  await expect(older.getByRole('button', { name: 'Restore' })).toBeFocused()
  expect(await settings.locator('.settings-body').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
})

test('a personal best uploads one backup by default', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await waitForApp(page)
  const drive = await openDrive(page)
  for (const kind of ['single', 'ao5', 'ao12']) {
    await expect(drive.getByRole('switch', { name: `Back up after a PB ${kind}` })).toHaveAttribute('aria-checked', 'true')
  }
  await drive.getByTestId('drive-connect').click()
  await drive.getByTestId('settings-done').click()
  await expect(page.getByTestId('home-backups-button')).toHaveAttribute('data-backup-state', 'connected')
  const uploads = () => page.evaluate(async () => {
    const transport = (window as {
      __cubeLabMockDrive?: { listAppData?: () => Promise<Array<{ name: string }>> }
    }).__cubeLabMockDrive
    const files = (await transport?.listAppData?.()) ?? []
    return files.filter((file) => file.name.startsWith('cubelab-full-backup-')).length
  })
  const solve = async (ms: number) => {
    await page.keyboard.down('Space')
    await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready', { timeout: 3_000 })
    await page.keyboard.up('Space')
    await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
    await page.waitForTimeout(ms)
    await page.keyboard.press('Space')
    await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
    await page.waitForTimeout(RESTART_GUARD_MS)
  }

  // The first solve sets the baseline; the slower second one is not a best.
  await solve(1_500)
  await solve(2_500)
  await page.waitForTimeout(PAST_IDLE_MS)
  expect(await uploads()).toBe(0)
  await solve(100)
  await expect(page.getByTestId('solve-count')).toHaveText('3')
  await expect.poll(uploads, { timeout: 20_000 }).toBe(1)
  await solve(2_500)
  await page.waitForTimeout(PAST_IDLE_MS)
  expect(await uploads()).toBe(1)
})
