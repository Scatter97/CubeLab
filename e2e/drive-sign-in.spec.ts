import { expect, test, type Page } from '@playwright/test'
import { DRIVE_CONNECTION_KEY, DRIVE_SESSION_TOKEN_KEY } from '../src/lib/driveTransport'

/**
 * The real sign-in code against a stand-in for Google. No request leaves the
 * browser. The stand-in reports "blocked" itself: Playwright allows pop-ups.
 */
test.use({ serviceWorkers: 'block' })

const TIMER = '[data-testid="timer-surface"]'
const NOTICE = '[data-testid="drive-sign-in-notice"]'

const GOOGLE_SCRIPT = `
  window.__windows = 0
  window.google = { accounts: { oauth2: {
    revoke() {},
    initTokenClient: config => ({ requestAccessToken() {
      window.__windows += 1
      const blocked = window.__googleBlocksFirst && window.__windows === 1
      setTimeout(() => blocked
        ? config.error_callback({ type: 'popup_failed_to_open', message: 'Failed to open popup window' })
        : config.callback({ access_token: 'renewed-token', expires_in: 3599 }), 50)
    } }),
  } } }`

async function prepare(page: Page, options: { token?: boolean; blocked?: boolean } = {}) {
  const google = { scripts: 0, checks: 0, holdFirstCheck: false }
  await page.route('https://accounts.google.com/**', route => {
    google.scripts += 1
    return route.fulfill({ contentType: 'text/javascript', body: GOOGLE_SCRIPT })
  })
  await page.route('https://www.googleapis.com/**', route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (!route.request().url().includes('/about')) {
      return route.fulfill({ headers, json: { incompleteSearch: false, files: [] } })
    }
    google.checks += 1
    // Left unanswered, as when the page is reloaded during the check.
    if (google.holdFirstCheck && google.checks === 1) return
    return route.fulfill({ headers, json: { user: { permissionId: 'test-account' } } })
  })
  await page.addInitScript(({ connectionKey, tokenKey, token, blocked }) => {
    const flags = window as { __cubeLabTestGoogleClient?: string; __googleBlocksFirst?: boolean }
    flags.__cubeLabTestGoogleClient = 'test-client'
    flags.__googleBlocksFirst = blocked
    if (sessionStorage.getItem('test-prepared')) return
    sessionStorage.setItem('test-prepared', 'yes')
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 13, settings: { inspectionEnabled: false, holdDurationMs: 0 },
    }))
    localStorage.setItem(connectionKey, JSON.stringify({ clientId: 'test-client', accountId: 'test-account' }))
    if (token) {
      sessionStorage.setItem(tokenKey, JSON.stringify({
        clientId: 'test-client', accountId: 'test-account', accessToken: 'saved-token', expiresAt: Date.now() + 3_000_000,
      }))
    }
  }, {
    connectionKey: DRIVE_CONNECTION_KEY, tokenKey: DRIVE_SESSION_TOKEN_KEY,
    token: options.token ?? false, blocked: options.blocked ?? false,
  })
  return google
}

const windows = (page: Page) => page.evaluate(() => (window as { __windows?: number }).__windows ?? 0)
const savedToken = (page: Page) => page.evaluate(key => sessionStorage.getItem(key), DRIVE_SESSION_TOKEN_KEY)

async function expectConnected(page: Page) {
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-data').click()
  await expect(page.getByTestId('drive-disconnect')).toBeVisible()
  await expect(page.getByText('No complete backups yet.')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Restore your CubeLab data?' })).toHaveCount(0)
}

test('a valid sign-in survives reloads without asking Google, even one during the check', async ({ page }) => {
  const google = await prepare(page, { token: true })
  google.holdFirstCheck = true
  await page.goto('/')
  await expect.poll(() => google.checks).toBe(1)
  await page.reload()
  await expectConnected(page)
  expect(await savedToken(page)).toContain('saved-token')
  expect(google.scripts).toBe(0)
})

test('an expired sign-in opens one Google window at load', async ({ page }) => {
  const google = await prepare(page)
  await page.goto('/')
  await expect.poll(() => savedToken(page), { timeout: 30_000 }).toContain('renewed-token')
  await expectConnected(page)
  expect(await windows(page)).toBe(1)
  expect(google.scripts).toBe(1)
  await expect(page.locator(NOTICE)).toHaveCount(0)
})

test('a blocked window shows a row that leaves Space to the timer and needs one click', async ({ page }) => {
  await prepare(page, { blocked: true })
  await page.goto('/')
  await expect(page.locator(NOTICE)).toContainText('Allow pop-ups for this site', { timeout: 30_000 })
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await expect(page.locator(NOTICE)).toBeHidden()
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  expect(await windows(page)).toBe(1)
  await page.locator(NOTICE).getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator(NOTICE)).toHaveCount(0)
  expect(await windows(page)).toBe(2)
  expect(await savedToken(page)).toContain('renewed-token')
})

test('Dismiss hides the row without opening another window', async ({ page }) => {
  await prepare(page, { blocked: true })
  await page.goto('/')
  await page.locator(NOTICE).getByRole('button', { name: 'Dismiss' }).click({ timeout: 30_000 })
  await expect(page.locator(NOTICE)).toHaveCount(0)
  expect(await windows(page)).toBe(1)
})

test('How? shows and hides the pop-up steps, and Space still starts the timer', async ({ page, browserName }) => {
  await prepare(page, { blocked: true })
  await page.goto('/')
  const how = page.locator(NOTICE).getByRole('button', { name: 'How to allow pop-ups' })
  await how.click({ timeout: 30_000 })
  await expect(how).toHaveAttribute('aria-expanded', 'true')
  const help = page.locator('.drive-sign-in-help')
  if (browserName === 'chromium') await expect(help).toContainText('Always allow pop-ups and redirects from 127.0.0.1')
  if (browserName === 'firefox') await expect(help).toContainText('Allow pop-ups for 127.0.0.1')
  expect(await windows(page)).toBe(1)
  await how.click()
  await expect(help).toHaveCount(0)
  await how.click()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(help).toBeVisible()
})

async function emulateFirefoxAndroidPwa(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0',
    })
    const originalMatchMedia = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => {
      if (query === '(display-mode: standalone)') {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent: () => false,
        } as MediaQueryList
      }
      return originalMatchMedia(query)
    }
  })
}

test('Firefox Android installed PWA auto-redirects on launch and completes full-page OAuth sign-in', async ({ page }) => {
  const google = await prepare(page)
  let authRedirects = 0
  await page.route('https://accounts.google.com/o/oauth2/v2/auth**', route => {
    authRedirects += 1
    const requestUrl = new URL(route.request().url())
    const redirectUri = requestUrl.searchParams.get('redirect_uri')!
    const state = requestUrl.searchParams.get('state')!
    const scope = requestUrl.searchParams.get('scope')!
    const location = `${redirectUri}#access_token=redirect-token&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state)}`
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><script>window.location.replace(${JSON.stringify(location)})</script>`,
    })
  })
  await emulateFirefoxAndroidPwa(page)

  await page.goto('/')
  await expect.poll(() => authRedirects, { timeout: 30_000 }).toBe(1)
  await page.waitForURL(url => url.origin === 'http://127.0.0.1:4173', { timeout: 30_000 })
  await expect(page.getByTestId('settings-button')).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => savedToken(page), { timeout: 30_000 }).toContain('redirect-token')
  expect(await page.evaluate(() => window.location.hash)).toBe('')
  await expect(page.locator(NOTICE)).toHaveCount(0)
  await expectConnected(page)
  expect(google.scripts).toBe(0)
  expect(await windows(page)).toBe(0)
})

test('Firefox Android installed PWA does not loop after a cancelled auto-redirect and lets Sign in finish manually', async ({ page }) => {
  const google = await prepare(page)
  let authRedirects = 0
  await page.route('https://accounts.google.com/o/oauth2/v2/auth**', route => {
    authRedirects += 1
    const requestUrl = new URL(route.request().url())
    const redirectUri = requestUrl.searchParams.get('redirect_uri')!
    const state = requestUrl.searchParams.get('state')!
    const scope = requestUrl.searchParams.get('scope')!
    const location = authRedirects === 1
      ? `${redirectUri}#error=access_denied&state=${encodeURIComponent(state)}`
      : `${redirectUri}#access_token=manual-redirect-token&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state)}`
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><script>window.location.replace(${JSON.stringify(location)})</script>`,
    })
  })
  await emulateFirefoxAndroidPwa(page)

  // First load auto-redirects once; Google returns access_denied (user cancelled).
  await page.goto('/')
  await expect.poll(() => authRedirects, { timeout: 30_000 }).toBe(1)
  await page.waitForURL(url => url.origin === 'http://127.0.0.1:4173', { timeout: 30_000 })
  await expect(page.getByTestId('settings-button')).toBeVisible({ timeout: 30_000 })
  expect(await page.evaluate(() => window.location.hash)).toBe('')
  expect(await savedToken(page)).toBeNull()

  // Reloading in the same tab session must not auto-redirect again; it shows the manual Sign in banner.
  await page.reload()
  await expect(page.locator(NOTICE)).toContainText('Sign in to resume automatic backups', { timeout: 30_000 })
  await expect(page.locator(NOTICE).getByRole('button', { name: 'How to allow pop-ups' })).toHaveCount(0)
  expect(authRedirects).toBe(1)

  // Clicking Sign in manually completes sign-in.
  await page.locator(NOTICE).getByRole('button', { name: 'Sign in' }).click()
  await expect.poll(() => authRedirects, { timeout: 30_000 }).toBe(2)
  await page.waitForURL(url => url.origin === 'http://127.0.0.1:4173', { timeout: 30_000 })
  await expect(page.getByTestId('settings-button')).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => savedToken(page), { timeout: 30_000 }).toContain('manual-redirect-token')
  await expect(page.locator(NOTICE)).toHaveCount(0)
  await expectConnected(page)
  expect(google.scripts).toBe(0)
  expect(await windows(page)).toBe(0)
})
