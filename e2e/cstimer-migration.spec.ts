import { expect, test } from '@playwright/test'
import fixture from '../tests/fixtures/storage/cstimer-misc-v7.json' with { type: 'json' }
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
