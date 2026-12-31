import { expect, test, type Page } from '@playwright/test'

async function openAppearance(page: Page) {
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
}

/** A striped PNG drawn in the page, so the repository holds no picture. */
async function makePicture(page: Page, width: number, height: number) {
  const data = await page.evaluate(([width, height]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const context = canvas.getContext('2d')!
    for (let x = 0; x < width!; x += 40) {
      context.fillStyle = `hsl(${x % 360} 90% 50%)`
      context.fillRect(x, 0, 40, height!)
    }
    return canvas.toDataURL('image/png').split(',')[1]!
  }, [width, height])
  return { name: 'stripes.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
})

test('cube colors change the drawing and survive a reload', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
    localStorage.setItem('cubelab:drawScrambleMode:v1', 'net')
    localStorage.setItem('cubelab:drawScrambleModeChosen:v1', '1')
  })
  await page.reload()
  const stickers = () => page.locator('.scramble-draw-stage svg').evaluate((svg) =>
    [...svg.querySelectorAll('*')].filter((node) => getComputedStyle(node).fill === 'rgb(34, 34, 34)').length)
  await expect(page.locator('.scramble-draw-stage svg')).toBeVisible({ timeout: 30_000 })
  expect(await stickers()).toBe(0)
  await openAppearance(page)
  await page.getByTestId('cube-color-U').fill('#222222')
  await page.getByTestId('settings-done').click()
  await expect.poll(stickers).toBe(9)
  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.locator('.scramble-draw-stage svg')).toBeVisible({ timeout: 30_000 })
  await expect.poll(stickers).toBe(9)
  await openAppearance(page)
  await page.getByRole('button', { name: 'Reset cube colors' }).click()
  await page.getByTestId('settings-done').click()
  await expect.poll(stickers).toBe(0)
})

test('a background picture is kept small, on this device only, until it is removed', async ({ page }) => {
  await openAppearance(page)
  await page.getByTestId('background-picture-file').setInputFiles(await makePicture(page, 4000, 2500))
  await expect(page.getByRole('img', { name: 'Current background' })).toBeVisible({ timeout: 15_000 })
  const strength = page.getByRole('slider', { name: 'Picture strength' })
  await strength.focus()
  const step = Number(await strength.getAttribute('aria-valuenow')) < 60 ? 'ArrowRight' : 'ArrowLeft'
  for (let press = 0; press < 100 && await strength.getAttribute('aria-valuenow') !== '60'; press++) await page.keyboard.press(step)
  await expect(strength).toHaveAttribute('aria-valuenow', '60')
  await page.getByTestId('settings-done').click()
  const shell = () => page.locator('.app-shell').evaluate((element) => getComputedStyle(element).backgroundImage)
  expect(await shell()).toContain('blob:')
  await page.waitForTimeout(500)
  await page.reload()
  await expect.poll(shell, { timeout: 15_000 }).toContain('blob:')
  const size = await page.evaluate(async () => {
    const image = new Image()
    image.src = getComputedStyle(document.documentElement).getPropertyValue('--picture').slice(5, -2)
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  })
  expect(size).toEqual([2560, 1600])

  // Nothing of it reaches the records that settings, solves and backups use.
  const records = await page.evaluate(() => new Promise<string>((resolve) => {
    const open = indexedDB.open('cubelab')
    open.onsuccess = () => {
      const database = open.result
      const names = [...database.objectStoreNames]
      const found: unknown[] = []
      const transaction = database.transaction(names)
      for (const name of names) transaction.objectStore(name).getAll().onsuccess = (event) => found.push((event.target as IDBRequest).result)
      transaction.oncomplete = () => { database.close(); resolve(JSON.stringify(found) + JSON.stringify({ ...localStorage })) }
    }
  }))
  expect(records).toContain('cubeColors')
  expect(records).not.toMatch(/picture|image\/jpeg/i)

  await openAppearance(page)
  await expect(page.getByRole('slider', { name: 'Picture strength' })).toHaveAttribute('aria-valuenow', '60')
  await page.getByRole('button', { name: 'Remove background picture' }).click()
  await expect(page.getByRole('button', { name: 'Choose picture' })).toBeVisible()
  await page.getByTestId('settings-done').click()
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  expect(await shell()).toBe('none')
})

test('refuses a file that is not a picture', async ({ page }) => {
  await openAppearance(page)
  await page.getByTestId('background-picture-file')
    .setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') })
  await expect(page.getByText('This file could not be opened as a picture.')).toBeVisible()
  expect(await page.evaluate(() => 'picture' in document.documentElement.dataset)).toBe(false)
})
