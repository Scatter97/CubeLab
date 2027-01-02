import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
import { DRIVE_CONNECTION_KEY, DRIVE_SESSION_TOKEN_KEY } from '../src/lib/driveTransport'
import { fullBackupFileName, publicationProperties } from '../src/lib/fullBackup'
import { readLiveRepository } from './liveRepository'

/** More solves than the replaced localStorage recovery copy could hold. */
const LARGE = 24_000

async function open(page: Page) {
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function openBackups(page: Page) {
  await page.getByTestId('home-backups-button').click()
  const dialog = page.getByRole('dialog', { name: 'Backup & restore' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** A synthetic native backup file. */
async function largeBackup(page: Page, name: string, count: number, holdDurationMs: number) {
  const live = await readLiveRepository(page)
  const createdAt = 1_700_000_000_000
  return gzipSync(JSON.stringify({
    app: 'CubeLab', format: 'cubelab-backup', version: 1, exportedAt: new Date(createdAt).toISOString(),
    sessions: {
      version: live.sessions!.version, activeSessionId: 'large',
      sessions: [{
        id: 'large', name, event: '333', createdAt, updatedAt: createdAt,
        solves: Array.from({ length: count }, (_, index) => ({
          id: `solve-${count - index}`, event: '333', rawMs: 9_000 + (index * 7_919) % 9_000, penalty: 'none',
          scramble: "R U R' U' F2 L2 D B2 U' R2 F' D2 L U2 B R' F2 D' L2 U", comment: '', createdAt: createdAt + count - index,
        })),
      }],
    },
    settings: { ...live.settings!.settings, holdDurationMs },
  }))
}

async function importFile(page: Page, buffer: Buffer, name = 'backup.json.gz') {
  await openBackups(page)
  await page.getByTestId('backup-file-input').first().setInputFiles({ name, mimeType: 'application/gzip', buffer })
}

test('a file replaces a large history, and a csTimer import adds to it', async ({ page }) => {
  test.setTimeout(120_000)
  await open(page)
  await importFile(page, await largeBackup(page, 'First', LARGE, 0))
  const confirm = page.getByRole('button', { name: 'Import backup', exact: true }).last()
  await confirm.click()
  await expect(page.getByTestId('solve-count')).toHaveText(/24,?000/, { timeout: 30_000 })

  await importFile(page, await largeBackup(page, 'Second', LARGE + 1, 550))
  await confirm.click()
  await expect(page.getByTestId('solve-count')).toHaveText(/24,?001/, { timeout: 30_000 })
  await page.reload()
  await expect(page.getByTestId('solve-count')).toHaveText(/24,?001/, { timeout: 30_000 })
  expect((await readLiveRepository(page)).sessions!.sessions.map(session => session.name)).toEqual(['Second'])

  await importFile(page, Buffer.from(JSON.stringify({
    session1: [[[0, 12345], 'R U', '', 1700000000]],
    properties: { sessionData: JSON.stringify({ 1: { name: 'From csTimer', opt: {} } }) },
  })), 'cstimer.txt')
  await page.getByTestId('cs-preview-import').click()
  await page.getByRole('button', { name: 'Import sessions', exact: true }).click()
  await expect.poll(async () => (await readLiveRepository(page)).sessions!.sessions.map(session => session.name).sort(), { timeout: 30_000 })
    .toEqual(['From csTimer', 'Second'])
  const live = await readLiveRepository(page)
  expect(live.sessions!.sessions.find(session => session.name === 'Second')!.solves).toHaveLength(LARGE + 1)
  expect(live.settings!.settings.holdDurationMs).toBe(550)
})

test('a backup, a restore and an export run in the worker while offline', async ({ page, context }) => {
  test.setTimeout(90_000)
  await open(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await context.setOffline(true)
  const workers: string[] = []
  page.on('worker', worker => { if (worker.url().includes('backupWorker')) workers.push(worker.url()) })
  const before = await readLiveRepository(page)

  const dialog = await openBackups(page)
  await dialog.getByTestId('drive-connect').click()
  await dialog.getByTestId('drive-backup-now').click()
  await expect(dialog.getByTestId('drive-backup-status')).toHaveText('Backup saved.')
  expect(workers).toHaveLength(1)
  await dialog.getByTestId('drive-restore-latest').click()
  await page.getByTestId('drive-restore-confirm').click()
  await expect(dialog.getByTestId('drive-backup-status')).toHaveText('Backup restored.')
  expect(workers).toHaveLength(2)
  const download = page.waitForEvent('download')
  await dialog.getByTestId('export-backup').click()
  expect((await download).suggestedFilename()).toMatch(/^cubelab-backup-.*\.json$/)
  expect(workers).toHaveLength(3)
  const after = await readLiveRepository(page)
  expect(after.sessions).toEqual(before.sessions)
  expect(after.settings).toEqual(before.settings)
})

test.describe('a frozen connection', () => {
  test.use({ serviceWorkers: 'block' })

  test('ends by itself, then Retry sends the prepared copy and replaces the oldest backup', async ({ page }) => {
    test.setTimeout(90_000)
    const uploads: Buffer[] = []
    let answer = false
    let stored: Record<string, unknown> | null = null
    // Ten kept backups, so the next one makes the oldest go.
    let older = Array.from({ length: 10 }, (_, index) => {
      const id = `00000000-0000-4000-8000-00000000000${index}`
      const createdAt = `2025-01-${10 + index}T00:00:00.000Z`
      return {
        id: `older-${index}`, name: fullBackupFileName(id), size: '1000', createdTime: createdAt, modifiedTime: createdAt,
        sha256Checksum: 'ab'.repeat(32),
        appProperties: publicationProperties({
          id, createdAt, deviceLabel: 'Test', counts: { sessions: 1, solves: 1, trainingAttempts: 0, matches: 0 },
          sha256: 'ab'.repeat(32), status: 'complete',
        }),
      }
    })
    const deleted: string[] = []
    // WebKit does not give a route the bytes of a Blob, so the page passes them on.
    const sent: Buffer[] = []
    await page.exposeFunction('__uploadSent', (base64: string) => { sent.push(Buffer.from(base64, 'base64')) })
    await page.addInitScript(() => {
      const send = XMLHttpRequest.prototype.send
      XMLHttpRequest.prototype.send = function (body) {
        if (body instanceof Blob) {
          const reader = new FileReader()
          reader.onload = () => {
            void (window as unknown as { __uploadSent: (base64: string) => void })
              .__uploadSent((reader.result as string).split(',')[1]!)
          }
          reader.readAsDataURL(body)
        }
        send.call(this, body)
      }
    })
    await page.route('https://www.googleapis.com/**', async route => {
      const request = route.request()
      const headers = {
        'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PATCH, DELETE',
      }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (request.url().includes('/about')) return route.fulfill({ headers, json: { user: { permissionId: 'test-account' } } })
      if (request.method() === 'POST') {
        await expect.poll(() => sent.length).toBe(uploads.length + 1)
        const body = sent[uploads.length]!
        const start = body.indexOf('\r\n\r\n', body.indexOf('application/gzip')) + 4
        const bytes = body.subarray(start, body.lastIndexOf('\r\n--'))
        uploads.push(bytes)
        if (!answer) return
        const metadata = JSON.parse(body.subarray(body.indexOf('{'), body.indexOf('\r\n--', body.indexOf('{'))).toString()) as Record<string, unknown>
        stored = {
          id: 'file-1', name: metadata.name, appProperties: metadata.appProperties, size: String(bytes.byteLength),
          createdTime: '2026-01-01T00:00:00Z', modifiedTime: '2026-01-01T00:00:00Z',
          sha256Checksum: createHash('sha256').update(bytes).digest('hex'),
        }
        return route.fulfill({ headers, json: stored })
      }
      if (request.method() === 'PATCH') {
        stored = { ...stored, ...(request.postDataJSON() as object) }
        return route.fulfill({ headers, json: stored })
      }
      const id = /\/files\/([^?]+)/.exec(request.url())?.[1]
      if (request.method() === 'DELETE') {
        deleted.push(id!)
        older = older.filter(file => file.id !== id)
        return route.fulfill({ status: 204, headers })
      }
      if (id) return route.fulfill({ headers, json: older.find(file => file.id === id) ?? stored })
      return route.fulfill({ headers, json: { incompleteSearch: false, files: [...(stored ? [stored] : []), ...older] } })
    })
    await page.addInitScript(({ connectionKey, tokenKey }) => {
      ;(window as { __cubeLabTestGoogleClient?: string }).__cubeLabTestGoogleClient = 'test-client'
      localStorage.setItem(connectionKey, JSON.stringify({ clientId: 'test-client', accountId: 'test-account' }))
      sessionStorage.setItem(tokenKey, JSON.stringify({
        clientId: 'test-client', accountId: 'test-account', accessToken: 'saved-token', expiresAt: Date.now() + 3_000_000,
      }))
    }, { connectionKey: DRIVE_CONNECTION_KEY, tokenKey: DRIVE_SESSION_TOKEN_KEY })
    await open(page)
    const dialog = await openBackups(page)
    const start = dialog.getByTestId('drive-backup-now')
    await start.click()
    await expect.poll(() => uploads.length).toBe(1)
    await expect(dialog.getByTestId('drive-backup-status')).toHaveText('Uploading the backup…')
    // The window can close. The header keeps showing the backup.
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByTestId('home-backups-button')).toHaveAttribute('data-backup-state', 'backing')
    await expect(page.getByTestId('home-backups-button')).toHaveAttribute('data-backup-state', 'error', { timeout: 40_000 })
    await openBackups(page)
    await expect(dialog.getByTestId('drive-backup-status')).toContainText('Retry sends that prepared backup')
    answer = true
    await expect(start).toHaveText(/Retry backup/)
    await start.click()
    await expect(dialog.getByTestId('drive-backup-status')).toHaveText('Backup saved.')
    expect(uploads).toHaveLength(2)
    expect(uploads[1]!.equals(uploads[0]!)).toBe(true)
    await expect(dialog.getByTestId('drive-latest')).toContainText('0 solves')
    await expect.poll(() => deleted).toEqual(['older-0'])
    await page.waitForTimeout(500)
    await expect(dialog.getByTestId('drive-backup-status')).toHaveText('Backup saved.')
    await expect(page.getByTestId('home-backups-button')).not.toHaveAttribute('data-backup-state', 'error')
  })
})
