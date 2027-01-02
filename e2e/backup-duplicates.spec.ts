import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { DRIVE_CONNECTION_KEY, DRIVE_SESSION_TOKEN_KEY } from '../src/lib/driveTransport'
import { fullBackupFileName, publicationProperties, sealFullBackup, type FullBackupCounts } from '../src/lib/fullBackup'
import { emptyPresentation } from '../src/lib/presentationBackup'
import { DEFAULT_SETTINGS, serializeSessionsData, SESSIONS_STORAGE_KEY } from '../src/lib/storage'
import { createEmptyTrainingData } from '../src/lib/training/storage'
import type { SessionsData, Solve } from '../src/types'
import { readLiveSessions } from './liveRepository'

test.use({ serviceWorkers: 'block' })

const NOW = Date.parse('2026-12-20T17:00:00.000Z')
const solve = (index: number, id = `solve-${index}`): Solve => ({
  id, event: '333', rawMs: 9_000 + index, penalty: 'none', scramble: "R U R' U'", comment: '', createdAt: NOW + index * 1000,
})
const history = (solves: Solve[]): SessionsData => ({
  activeSessionId: 'main',
  sessions: [{ id: 'main', name: 'Main', event: '333', createdAt: NOW, updatedAt: NOW, solves }],
})
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => solve(from + index))

test('the backup list counts the solves this browser already has, reading each backup once', async ({ page }) => {
  // Made by an older CubeLab, before backups held matches. Its first solve is here under another ID.
  const old = JSON.parse(readFileSync('tests/fixtures/storage/full-backup-v1-complete.json', 'utf8')) as {
    id: string; deviceLabel: string; counts: FullBackupCounts; data: { sessions: SessionsData }
  }
  const twin = { ...old.data.sessions.sessions[0]!.solves[0]!, id: 'same-solve-other-id' }
  const sealed = await sealFullBackup({
    sessions: history(range(0, 3_000)), settings: DEFAULT_SETTINGS, training: createEmptyTrainingData(),
    presentation: emptyPresentation(), deviceLabel: 'Browser 4f2a',
  })
  if (!sealed.ok) throw new Error(sealed.error)
  const file = (fileId: string, createdTime: string, bytes: Buffer, backup: { id: string; deviceLabel: string; counts: FullBackupCounts }) => {
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    return {
      bytes,
      listed: {
        id: fileId, name: fullBackupFileName(backup.id), size: String(bytes.byteLength), createdTime, modifiedTime: createdTime, sha256Checksum: sha256,
        appProperties: publicationProperties({ ...backup, counts: { ...backup.counts, matches: 0 }, createdAt: createdTime, sha256, status: 'complete' }),
      },
    }
  }
  const files = [
    file('old', '2026-12-30T17:00:00.000Z', gzipSync(JSON.stringify(old)), old),
    file('large', '2026-12-25T17:00:00.000Z', Buffer.from(sealed.bytes), sealed.opened),
  ]
  const downloads: string[] = []
  let fail = true
  await page.addInitScript(({ connectionKey, tokenKey, sessionsKey, sessions }) => {
    ;(window as { __cubeLabTestGoogleClient?: string }).__cubeLabTestGoogleClient = 'test-client'
    localStorage.setItem(connectionKey, JSON.stringify({ clientId: 'test-client', accountId: 'test-account' }))
    sessionStorage.setItem(tokenKey, JSON.stringify({
      clientId: 'test-client', accountId: 'test-account', accessToken: 'saved-token', expiresAt: Date.now() + 3_000_000,
    }))
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', 'yes')
    localStorage.setItem(sessionsKey, sessions)
  }, {
    connectionKey: DRIVE_CONNECTION_KEY, tokenKey: DRIVE_SESSION_TOKEN_KEY, sessionsKey: SESSIONS_STORAGE_KEY,
    sessions: serializeSessionsData(history([twin, ...range(0, 2_976), ...range(5_000, 5_010)])),
  })
  await page.route('https://www.googleapis.com/**', async route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' }
    const url = new URL(route.request().url())
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    expect(route.request().method()).toBe('GET')
    if (url.pathname.endsWith('/about')) return route.fulfill({ headers, json: { user: { permissionId: 'test-account' } } })
    if (url.searchParams.get('alt') !== 'media') {
      return route.fulfill({ headers, json: { incompleteSearch: false, files: files.map(entry => entry.listed) } })
    }
    const id = url.pathname.split('/').at(-1)!
    downloads.push(id)
    if (id === 'large' && fail) {
      fail = false
      return route.fulfill({ status: 500, headers })
    }
    return route.fulfill({ headers, body: files.find(entry => entry.listed.id === id)!.bytes })
  })

  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  const before = await readLiveSessions(page)
  expect(downloads).toEqual([])
  const dialog = page.getByRole('dialog', { name: 'Backup & restore' })
  const latest = dialog.getByTestId('drive-latest').getByTestId('drive-backup-duplicates')
  const older = dialog.getByTestId('drive-backup-list').getByTestId('drive-backup-duplicates')
  const open = async () => {
    await page.getByTestId('home-backups-button').click()
    await expect(latest).toHaveText('1 duplicate solve · 1 new to this browser')
  }
  await open()
  expect(downloads).toEqual(['old'])

  await dialog.getByTestId('drive-show-restore').click()
  await expect(older).toHaveText('Duplicate solves could not be counted')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await open()
  await dialog.getByTestId('drive-show-restore').click()
  await expect(older).toHaveText('2,976 duplicate solves · 24 new to this browser')
  expect(downloads).toEqual(['old', 'large', 'large'])
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT })

  await dialog.getByTestId('drive-backup-list').getByRole('button', { name: 'Restore' }).click()
  const confirm = page.getByRole('dialog', { name: 'Restore backup?' })
  await expect(confirm.getByTestId('drive-backup-duplicates')).toHaveText('2,976 duplicate solves · 24 new to this browser')
  await confirm.getByRole('button', { name: 'Cancel' }).click()

  // The counts are kept, and counting changed nothing.
  await page.reload()
  await open()
  await dialog.getByTestId('drive-show-restore').click()
  await expect(older).toHaveText('2,976 duplicate solves · 24 new to this browser')
  expect(downloads).toEqual(['old', 'large', 'large'])
  expect(await readLiveSessions(page)).toEqual(before)
})
