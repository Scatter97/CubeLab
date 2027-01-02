import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { DRIVE_CONNECTION_KEY, DRIVE_SESSION_TOKEN_KEY } from '../src/lib/driveTransport'
import { fullBackupFileName, publicationProperties } from '../src/lib/fullBackup'

test.use({ serviceWorkers: 'block' })

interface File { id: string; name: string; createdTime: string; appProperties: Record<string, string>; [key: string]: unknown }

// The stand-in answers like Google: merged properties, an empty 204, and real HTTP.
test('a backup renamed in Google Drive keeps its place and replaces the original', async ({ page }) => {
  const contents = Buffer.from('the bytes of an older backup')
  const sha256 = createHash('sha256').update(contents).digest('hex')
  const file = (day: number): File => {
    const id = `00000000-0000-4000-8000-0000000000${day}`
    const createdTime = `2026-12-${day}T17:00:00.000Z`
    return {
      id: `file-${day}`, name: fullBackupFileName(id), size: String(contents.byteLength), createdTime, modifiedTime: createdTime,
      sha256Checksum: sha256,
      appProperties: publicationProperties({
        id, createdAt: createdTime, deviceLabel: 'Browser 4f2a', sha256, status: 'complete',
        counts: { sessions: 3, solves: 1200 + day, trainingAttempts: 40, matches: 2 },
      }),
    }
  }
  let files = [file(30), file(20)]
  const log: string[] = []
  const sent: Buffer[] = []
  let fail = true
  let finish!: () => void
  const held = new Promise<void>(resolve => { finish = resolve })
  // WebKit does not give a route the bytes of a Blob, so the page passes them on.
  await page.exposeFunction('__uploadSent', (base64: string) => { sent.push(Buffer.from(base64, 'base64')) })
  await page.addInitScript(({ connectionKey, tokenKey }) => {
    const send = XMLHttpRequest.prototype.send
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof Blob) {
        const reader = new FileReader()
        reader.onload = () => {
          void (window as unknown as { __uploadSent: (base64: string) => void }).__uploadSent((reader.result as string).split(',')[1]!)
        }
        reader.readAsDataURL(body)
      }
      send.call(this, body)
    }
    ;(window as { __cubeLabTestGoogleClient?: string }).__cubeLabTestGoogleClient = 'test-client'
    localStorage.setItem(connectionKey, JSON.stringify({ clientId: 'test-client', accountId: 'test-account' }))
    sessionStorage.setItem(tokenKey, JSON.stringify({
      clientId: 'test-client', accountId: 'test-account', accessToken: 'saved-token', expiresAt: Date.now() + 3_000_000,
    }))
  }, { connectionKey: DRIVE_CONNECTION_KEY, tokenKey: DRIVE_SESSION_TOKEN_KEY })
  await page.route('https://www.googleapis.com/**', async route => {
    const request = route.request()
    const headers = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE',
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (request.url().includes('/about')) return route.fulfill({ headers, json: { user: { permissionId: 'test-account' } } })
    if (request.method() === 'POST') {
      await expect.poll(() => sent.length).toBe(1)
      const body = sent.pop()!
      if (fail) {
        fail = false
        return route.fulfill({ status: 500, headers, body: 'Google had a problem.' })
      }
      const metadata = JSON.parse(body.subarray(body.indexOf('{'), body.indexOf('\r\n--', body.indexOf('{'))).toString()) as File
      const start = body.indexOf('\r\n\r\n', body.indexOf('application/gzip')) + 4
      const bytes = body.subarray(start, body.lastIndexOf('\r\n--'))
      log.push(`upload ${metadata.appProperties.status}`)
      const created = {
        ...metadata, id: 'file-named', size: String(bytes.byteLength), modifiedTime: new Date().toISOString(),
        sha256Checksum: createHash('sha256').update(bytes).digest('hex'),
      }
      files.push(created)
      await held
      return route.fulfill({ headers, json: created })
    }
    const url = new URL(request.url())
    const id = /\/files\/([^/]+)$/.exec(url.pathname)?.[1]
    if (!id) return route.fulfill({ headers, json: { incompleteSearch: false, files } })
    const found = files.find(entry => entry.id === id)
    if (!found) return route.fulfill({ status: 404, headers })
    if (request.method() === 'DELETE') {
      log.push(`delete ${id}`)
      files = files.filter(entry => entry !== found)
      return route.fulfill({ status: 204, headers })
    }
    if (request.method() === 'PATCH') {
      Object.assign(found.appProperties, (request.postDataJSON() as File).appProperties)
      log.push(`mark ${found.appProperties.status}`)
    }
    if (url.searchParams.get('alt') === 'media') return route.fulfill({ headers, body: contents })
    return route.fulfill({ headers, json: found })
  })

  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('home-backups-button').click()
  const dialog = page.getByRole('dialog', { name: 'Backup & restore' })
  await dialog.getByTestId('drive-show-restore').click()
  const row = dialog.getByTestId('drive-backup-list').getByRole('listitem')
  const rename = row.getByRole('button', { name: /^Rename backup/ })
  await expect(rename).toContainText('2026')

  const input = dialog.getByTestId('drive-backup-name-input')
  await rename.click()
  await page.keyboard.type('Nope')
  await page.keyboard.press('Escape')
  await expect(input).toHaveCount(0)
  await expect(rename).toBeFocused()
  await expect(dialog).toBeVisible()

  await rename.click()
  await page.keyboard.type('Before Toronto comp')
  await page.keyboard.press('Enter')
  await expect(dialog.getByTestId('drive-backup-error')).toContainText('the original backup was kept')
  await expect(input).toHaveValue('Before Toronto comp')
  await expect(input).toBeFocused()
  expect(files.map(entry => entry.id)).toEqual(['file-30', 'file-20'])

  await dialog.getByTestId('drive-backup-name-save').click()
  await expect(dialog.getByTestId('drive-backup-saving')).toBeVisible()
  await expect(dialog.getByTestId('drive-restore-latest')).toBeDisabled()
  finish()
  await expect(dialog.getByTestId('drive-backup-status')).toHaveText('Backup renamed.')
  await expect(row.getByRole('button', { name: 'Rename backup Before Toronto comp' })).toBeFocused()
  await expect(row).toContainText('1,220 solves')
  expect(log).toEqual(['upload pending', 'mark complete', 'delete file-20'])
  expect(files.map(entry => [entry.id, entry.createdTime])).toEqual([
    ['file-30', '2026-12-30T17:00:00.000Z'], ['file-named', '2026-12-20T17:00:00.000Z'],
  ])

  await page.reload()
  await page.getByTestId('home-backups-button').click()
  await dialog.getByTestId('drive-show-restore').click()
  await expect(row).toContainText('Before Toronto comp')
  await expect(dialog.getByTestId('drive-latest')).toContainText('1,230 solves')
})
