import { expect, test } from '@playwright/test'
import fixture from '../tests/fixtures/storage/cstimer-misc-v7.json' with { type: 'json' }
import ftoFixture from '../tests/fixtures/storage/cstimer-fto-misc-v7.json' with { type: 'json' }
import { isPlausibleScramble } from '../src/lib/scramble'
import { readLiveRepository } from './liveRepository'

test('startup upgrades an eligible csTimer MISC session once before editing', async ({ page }) => {
  await page.addInitScript(data => localStorage.setItem('cubelab:sessions:v1', JSON.stringify(data)), fixture)
  await page.goto('/')
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  const first = (await readLiveRepository(page)).sessions
  expect(first?.sessions[0]).toMatchObject({
    ...fixture.sessions[0],
    event: '222',
    updatedAt: expect.any(Number),
    solves: fixture.sessions[0]!.solves.map(solve => ({ ...solve, event: '222' })),
  })
  await page.reload()
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  expect((await readLiveRepository(page)).sessions).toEqual(first)
})

test('a saved MISC session with both FTO types starts with FTO scrambles and Draw Scramble', async ({ page }) => {
  await page.addInitScript(data => localStorage.setItem('cubelab:sessions:v1', JSON.stringify(data)), ftoFixture)
  await page.goto('/')
  await expect(page.locator('.scramble-badge')).toHaveText('FTO')
  const text = page.locator('.scramble-text')
  await expect(text).toBeVisible({ timeout: 30_000 })
  expect(isPlausibleScramble(await text.innerText(), 'fto')).toBe(true)
  await page.getByTestId('current-tool-button').click()
  const net = page.getByTestId('scramble-net')
  await expect(net).toHaveAttribute('data-puzzle', 'fto')
  await expect(net.locator('[data-sticker]')).toHaveCount(72)

  const first = (await readLiveRepository(page)).sessions
  const original = ftoFixture.sessions[0]!
  expect(first?.activeSessionId).toBe(original.id)
  expect(first?.sessions[0]).toMatchObject({
    ...original,
    event: 'fto',
    updatedAt: expect.any(Number),
    solves: original.solves.map(solve => ({ ...solve, event: 'fto' })),
  })
  await page.reload()
  await expect(page.locator('.scramble-badge')).toHaveText('FTO')
  expect((await readLiveRepository(page)).sessions).toEqual(first)
})
