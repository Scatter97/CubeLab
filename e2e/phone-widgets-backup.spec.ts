import { expect, test, type Browser, type Page } from '@playwright/test'

// Synthetic data and the in-memory Drive only. A backup is handed from one
// browser to the next, the way Google Drive carries it between devices.
interface BackupFile { name: string; bytes: number[]; appProperties: Record<string, string> }
interface MockDrive {
  connect(): Promise<void>
  disconnect(): void
  listAppData(): Promise<Array<{ id: string; name: string; appProperties: Record<string, string> }>>
  downloadFileBytes(id: string, limit: number): Promise<Uint8Array>
  uploadImmutableFile(file: { name: string; bytes: Uint8Array; mimeType: string; appProperties: Record<string, string> }): Promise<unknown>
}

const PHONE = {
  viewport: { width: 412, height: 891 },
  screen: { width: 412, height: 891 },
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
}
const COMPUTER = { viewport: { width: 1440, height: 900 } }
const LAYOUT = { x: 60, y: 50, width: 260, height: 280 }

async function openDevice(browser: Browser, device: object, panel?: { tool: string; layout: typeof LAYOUT }) {
  const context = await browser.newContext({ storageState: 'e2e/storage-state.json', ...device })
  await context.addInitScript((panel) => {
    if (localStorage.getItem('test:seeded')) return
    localStorage.setItem('test:seeded', '1')
    if (!panel) return
    localStorage.setItem('cubelab:currentTool:v1', panel.tool)
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
    localStorage.setItem('cubelab:toolPanelLayout:v1', JSON.stringify(panel.layout))
  }, panel)
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  return page
}

async function openBackups(page: Page) {
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-data').click()
  return page.getByRole('dialog', { name: 'Settings' })
}

/** Saves a backup and returns the newest file on the mock Drive. */
async function backUp(page: Page): Promise<BackupFile> {
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByTestId('drive-backup-now').click()
  await expect(settings.getByTestId('drive-backup-status')).toContainText('Backup saved', { timeout: 20_000 })
  return page.evaluate(async () => {
    const drive = (window as unknown as { __cubeLabMockDrive: MockDrive }).__cubeLabMockDrive
    const file = (await drive.listAppData())[0]!
    return {
      name: file.name, appProperties: file.appProperties,
      bytes: [...await drive.downloadFileBytes(file.id, 20_000_000)],
    }
  })
}

async function restore(page: Page, file: BackupFile) {
  await page.evaluate(async (file) => {
    const drive = (window as unknown as { __cubeLabMockDrive: MockDrive }).__cubeLabMockDrive
    await drive.connect()
    await drive.uploadImmutableFile({ ...file, bytes: new Uint8Array(file.bytes), mimeType: 'application/gzip' })
    drive.disconnect()
  }, file)
  const settings = await openBackups(page)
  await settings.getByTestId('drive-connect').click()
  const offer = page.getByRole('dialog', { name: 'Restore your CubeLab data?' })
  await offer.getByRole('button', { name: 'Restore backup' }).click()
  await expect(settings.getByTestId('drive-backup-status')).toHaveText('Backup restored.', { timeout: 20_000 })
}

const closeSettings = (page: Page) => page.getByTestId('settings-done').click()
const panels = (page: Page) => page.getByTestId('tool-panel')
const savedLayout = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('cubelab:toolPanelLayout:v1') ?? 'null') as unknown)

test('a phone shows no computer panel after a restore, and its own backup brings the panel to another computer', async ({ browser }) => {
  test.setTimeout(120_000)
  const computer = await openDevice(browser, COMPUTER, { tool: 'metronome', layout: LAYOUT })
  await expect(panels(computer)).toHaveCount(1)
  await (await openBackups(computer)).getByTestId('drive-connect').click()
  const fromComputer = await backUp(computer)
  await computer.context().close()

  const phone = await openDevice(browser, PHONE)
  await restore(phone, fromComputer)
  await expect(panels(phone)).toHaveCount(0)
  const fromPhone = await backUp(phone)
  await phone.reload()
  await expect(phone.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(panels(phone)).toHaveCount(0)
  await phone.context().close()

  const other = await openDevice(browser, COMPUTER)
  await expect(panels(other)).toHaveCount(0)
  await restore(other, fromPhone)
  await closeSettings(other)
  await expect(panels(other)).toHaveCount(1)
  await expect(panels(other).getByTestId('tool-select-button')).toContainText('Metronome')
  expect(await savedLayout(other)).toEqual(LAYOUT)
  await other.context().close()
})

test('a phone keeps its own open panel where it is, and never closes a panel on a computer', async ({ browser }) => {
  test.setTimeout(120_000)
  const own = { tool: 'statistics', layout: { x: 10, y: 20, width: 200, height: 220 } }
  const phone = await openDevice(browser, PHONE, own)
  await expect(panels(phone)).toHaveCount(1)
  const before = await panels(phone).boundingBox()
  await (await openBackups(phone)).getByTestId('drive-connect').click()
  const phoneOnly = await backUp(phone)
  await phone.reload()
  await expect(panels(phone)).toHaveCount(1, { timeout: 30_000 })

  const computer = await openDevice(browser, COMPUTER, { tool: 'metronome', layout: LAYOUT })
  await restore(computer, phoneOnly)
  await closeSettings(computer)
  await expect(panels(computer)).toHaveCount(1)
  await expect(panels(computer).getByTestId('tool-select-button')).toContainText('Metronome')
  expect(await savedLayout(computer)).toEqual(LAYOUT)
  await openBackups(computer)
  const fromComputer = await backUp(computer)
  await computer.context().close()

  await restore(phone, fromComputer)
  await closeSettings(phone)
  await expect(panels(phone)).toHaveCount(1)
  await expect(panels(phone).getByTestId('tool-select-button')).toContainText('Statistics')
  expect(await panels(phone).boundingBox()).toEqual(before)
  expect(await savedLayout(phone)).toEqual(own.layout)
  await phone.context().close()
})
