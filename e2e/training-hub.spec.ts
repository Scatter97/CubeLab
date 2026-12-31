import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_VERSION } from '../src/lib/storage'
import { algorithmSnapshotFor } from '../src/lib/training/algorithmSelection'
import { builtInAlgorithmForCase } from '../src/lib/training/catalog/defaultAlgorithms'
import { setup as trainingFixtureSetup } from '../src/lib/training/persistenceFixtures.test-support'
import { appendTrainingAttempt, createTrainingAttempt, finishTrainingVisit } from '../src/lib/training/records'
import { createEmptyTrainingData } from '../src/lib/training/storage'
import { acknowledgeTrainingReport, beginTrainingSession } from '../src/lib/training/visits'

test('Training Hub opens without writing Training storage on a fresh visit', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('training-nav').click()
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('timer-surface')).toHaveCount(0)
  await expect(page.getByTestId('training-scramble')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('cubelab:training:v1'))).toBeNull()
})

for (const width of [1440, 320]) {
  test(`Training Hub restores and edits a local draft at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const at = 1_700_000_000_000
    const session = beginTrainingSession(createEmptyTrainingData(), {
      id: 'prior-training-session', at, categoryId: 'pll:recognition',
      session: {
        version: 1, name: 'pll recognition',
        cases: (['pll:ua', 'pll:ub'] as const).map(caseId => ({
          caseId, algorithm: algorithmSnapshotFor(builtInAlgorithmForCase(caseId)!),
        })),
      },
    })
    const data = finishTrainingVisit(session, 'prior-training-session', at, 'manual')
    const raw = JSON.stringify({
      ...data,
      preferences: {
        ...data.preferences,
        selectedSetId: 'pll',
        sets: {
          ...data.preferences.sets,
          pll: {
            ...data.preferences.sets.pll,
            includeSetupMoves: true,
            enabledCaseIds: ['pll:ua', 'pll:ub'],
          },
        },
      },
    })
    await page.addInitScript(value => localStorage.setItem('cubelab:training:v1', value), raw)
    await page.goto('/')
    await page.getByTestId('training-nav').click()

    const hub = page.getByRole('main', { name: 'Training Hub' })
    await expect(hub).toBeVisible()
    const set = hub.getByRole('group', { name: 'Training set' })
    const mode = hub.getByRole('group', { name: 'Practice type' })
    const name = hub.getByRole('textbox', { name: 'Session name' })
    await expect(set.getByRole('button', { name: 'PLL', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(mode.getByRole('button', { name: 'Recognition', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(name).toHaveValue('')
    await expect(name).toHaveAttribute('placeholder', 'PLL Recognition (2)')
    await expect(hub.getByText('2 cases selected')).toBeVisible()

    await name.fill('PLL Recognition')
    await set.getByRole('button', { name: 'OLL', exact: true }).click()
    await expect(name).toHaveValue('PLL Recognition')
    await mode.getByRole('button', { name: 'Recognition', exact: true }).click()
    await expect(name).toHaveAttribute('placeholder', 'OLL Recognition')
    await name.fill('   ')
    await expect(name).toHaveValue('')
    await set.getByRole('button', { name: 'PLL', exact: true }).click()
    await expect(mode.getByRole('button', { name: 'Recognition', exact: true })).toHaveAttribute('aria-pressed', 'true')

    const edit = hub.getByRole('button', { name: 'Edit cases' })
    await edit.click()
    const cases = page.getByRole('dialog', { name: 'Edit PLL cases' })
    await expect(cases.getByRole('checkbox', { name: 'Ua', exact: true })).toBeChecked()
    await cases.getByRole('button', { name: 'Clear selection' }).click()
    await cases.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(cases).toBeHidden()
    await expect(edit).toBeFocused()
    await expect(hub.getByText('2 cases selected')).toBeVisible()

    await edit.click()
    await cases.getByRole('checkbox', { name: 'Ub', exact: true }).uncheck()
    await cases.getByRole('button', { name: 'Apply selection' }).click()
    await expect(hub.getByText('1 case selected')).toBeVisible()
    await expect(hub.getByText('Select at least two cases for recognition.')).toBeVisible()
    await set.getByRole('button', { name: 'OLL', exact: true }).click()
    await set.getByRole('button', { name: 'PLL', exact: true }).click()
    await expect(hub.getByText('1 case selected')).toBeVisible()
    await edit.click()
    await expect(cases.getByRole('checkbox', { name: 'Ub', exact: true })).not.toBeChecked()
    expect(await cases.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')

    await expect(page.getByTestId('timer-surface')).toHaveCount(0)
    await expect(page.getByTestId('training-scramble')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Last Result' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(await page.evaluate(() => localStorage.getItem('cubelab:training:v1'))).toBe(raw)

    await page.reload()
    await expect(hub.getByText('2 cases selected')).toBeVisible()
    await expect(page.getByTestId('training-scramble')).toHaveCount(0)
  })
}

test('Training Hub Practice activity tracks all categories, tooltips, and csTimer rail alignment', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const now = new Date()
  const dayOffsetMs = (daysAgo: number, hour = 14) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, 0, 0).getTime()
  const localKey = (daysAgo: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  const ollSnap = algorithmSnapshotFor(builtInAlgorithmForCase('oll:27')!)
  const pllSnap = algorithmSnapshotFor(builtInAlgorithmForCase('pll:ua')!)
  const buildSetup = (setId: 'oll' | 'pll', snap: typeof ollSnap) => {
    const base = trainingFixtureSetup(setId, 'execution')
    return {
      ...base,
      generatorAlgorithm: snap,
      generated: { ...base.generated, targetAlgorithmId: snap.id, targetAlgorithmNotation: snap.notation! },
    }
  }
  const ollSetup = buildSetup('oll', ollSnap)
  const pllSetup = buildSetup('pll', pllSnap)

  let data = createEmptyTrainingData()
  const seedVisit = (id: string, daysAgo: number, setId: 'oll' | 'pll', count: number) => {
    const at = dayOffsetMs(daysAgo)
    const snap = setId === 'oll' ? ollSnap : pllSnap
    const caseId = setId === 'oll' ? 'oll:27' : 'pll:ua'
    const baseSetup = setId === 'oll' ? ollSetup : pllSetup
    data = beginTrainingSession(data, {
      id, at, categoryId: `${setId}:execution`,
      session: { version: 1, name: `${setId.toUpperCase()} ${id}`, cases: [{ caseId, algorithm: snap }] },
    })
    for (let index = 0; index < count; index += 1) {
      data = appendTrainingAttempt(data, createTrainingAttempt({
        id: `${id}-a${index}`,
        visitId: id,
        rawMs: 1800 + index * 100,
        createdAt: at + index * 1000,
        setup: { ...baseSetup, generatedAt: at + index * 1000 },
      }))
    }
    data = finishTrainingVisit(data, id, at + count * 1000, 'manual')
    data = acknowledgeTrainingReport(data, id, 'session')
  }

  seedVisit('v-day-2', 2, 'oll', 10)
  seedVisit('v-day-1', 1, 'pll', 4)
  seedVisit('v-day-0-a', 0, 'oll', 2)
  seedVisit('v-day-0-b', 0, 'pll', 3)

  const rawTraining = JSON.stringify(data)
  const rawSettings = JSON.stringify({
    version: SETTINGS_STORAGE_VERSION,
    settings: { ...DEFAULT_SETTINGS, theme: 'dark', accentColor: 'blue', timerLayout: 'cstimer' },
  })
  await page.addInitScript(({ training, settings }) => {
    localStorage.setItem('cubelab:training:v1', training)
    localStorage.setItem('cubelab:settings:v1', settings)
  }, { training: rawTraining, settings: rawSettings })

  await page.goto('/')
  await page.getByTestId('training-nav').click()

  const activityPanel = page.locator('.training-hub-activity-panel')
  await expect(activityPanel).toBeVisible()
  await expect(activityPanel.getByRole('heading', { name: 'Practice activity' })).toBeVisible()
  await expect(activityPanel.getByText(/all training/i)).toHaveCount(0)
  await expect(activityPanel.getByText('3 of the last 7 days')).toBeVisible()
  await expect(activityPanel.getByText('3-day streak')).toBeVisible()
  await expect(activityPanel.getByText('Attempts (7 days)')).toBeVisible()
  await expect(activityPanel.locator('dd').nth(0)).toHaveText('3 days')
  await expect(activityPanel.locator('dd').nth(1)).toHaveText('3 days')
  await expect(activityPanel.locator('dd').nth(2)).toHaveText('19')
  await expect(activityPanel.locator('dd').nth(3)).toHaveText('Today')

  // Tooltip appears on hover and stays inside panel bounds
  const todayCell = activityPanel.locator(`[data-activity-date="${localKey(0)}"]`)
  await expect(todayCell).toHaveClass(/is-today/)
  await todayCell.hover()
  const tip = activityPanel.getByRole('tooltip')
  await expect(tip).toBeVisible()
  await expect(tip).toContainText('5 attempts · 2 sessions')
  const [panelBox, tipBox] = await Promise.all([activityPanel.boundingBox(), tip.boundingBox()])
  expect(tipBox!.x).toBeGreaterThanOrEqual(panelBox!.x)
  expect(tipBox!.x + tipBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width + 1)

  // Keyboard navigation moves between cells and Escape closes the tooltip
  await todayCell.focus()
  await page.keyboard.press('ArrowUp')
  await expect(activityPanel.locator(`[data-activity-date="${localKey(1)}"]`)).toBeFocused()
  await expect(tip).toContainText('4 attempts · 1 session')
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)

  // Accessibility check on Training Hub
  const axe = await new AxeBuilder({ page }).include('.training-hub').analyze()
  expect(axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')).toEqual([])

  // No horizontal overflow at desktop, compact desktop, and narrow mobile widths
  for (const [w, h] of [[1440, 900], [1280, 720], [320, 720]] as const) {
    await page.setViewportSize({ width: w, height: h })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(w)
    expect(await activityPanel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }

  expect(await page.evaluate(() => localStorage.getItem('cubelab:training:v1'))).toBe(rawTraining)
})

/** Many finished sessions, one a day, newest today. */
function manySessions(count: number) {
  const snap = algorithmSnapshotFor(builtInAlgorithmForCase('oll:27')!)
  const base = trainingFixtureSetup('oll', 'execution')
  const setup = {
    ...base, generatorAlgorithm: snap,
    generated: { ...base.generated, targetAlgorithmId: snap.id, targetAlgorithmNotation: snap.notation! },
  }
  let data = createEmptyTrainingData()
  for (let index = count - 1; index >= 0; index -= 1) {
    const id = `drill-${index}`
    const at = Date.now() - index * 86_400_000 - 60_000
    data = beginTrainingSession(data, {
      id, at, categoryId: 'oll:execution',
      session: { version: 1, name: `Drill ${index}`, cases: [{ caseId: 'oll:27', algorithm: snap }] },
    })
    for (let n = 0; n < 6; n += 1) data = appendTrainingAttempt(data, createTrainingAttempt({
      id: `${id}-${n}`, visitId: id, rawMs: 1500 + ((index * 37 + n * 91) % 700), createdAt: at + n * 1000,
      setup: { ...setup, generatedAt: at + n * 1000 },
    }))
    data = acknowledgeTrainingReport(finishTrainingVisit(data, id, at + 7000, 'manual'), id, 'session')
  }
  return JSON.stringify(data)
}

test('Desktop Training Hub fits one page and only Recent sessions scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(value => localStorage.setItem('cubelab:training:v1', value), manySessions(27))
  await page.goto('/')
  await page.getByTestId('training-nav').click()
  const hub = page.getByRole('main', { name: 'Training Hub' })
  const recent = hub.getByRole('region', { name: 'Recent sessions' })
  const list = recent.locator('.training-recent-scroll')
  await expect(recent.getByRole('listitem')).toHaveCount(20)

  for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [960, 720]] as const) {
    await page.setViewportSize({ width, height })
    const size = `${width}x${height}`
    expect(await hub.evaluate(el => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]), size).toEqual([0, 0])
    expect(await list.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth), size).toBe(true)
    // Nothing in the left column is cut off, and Recent sessions is beside it to the bottom.
    expect(await hub.locator('.training-hub-panel').evaluateAll(panels =>
      panels.filter(el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1).map(el => el.className)), size).toEqual([])
    const [setup, activity, sessions, today] = await Promise.all([
      hub.locator('.training-hub-setup').boundingBox(),
      hub.locator('.training-hub-activity-panel').boundingBox(),
      hub.locator('.training-hub-recent').boundingBox(),
      hub.locator('.today-panel').boundingBox(),
    ])
    expect(sessions!.x, size).toBeGreaterThan(setup!.x + setup!.width)
    expect(today!.y, size).toBeCloseTo(setup!.y, 0)
    expect(sessions!.y, size).toBeGreaterThan(today!.y + today!.height)
    expect(sessions!.y + sessions!.height, size).toBeCloseTo(activity!.y + activity!.height, 0)
    expect((await hub.locator('.training-activity-cell').first().boundingBox())!.height, size).toBeGreaterThan(8)
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  const setupBefore = await hub.locator('.training-hub-setup').boundingBox()
  await list.hover()
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(100)
  expect(await hub.locator('.training-hub-setup').boundingBox()).toEqual(setupBefore)
  await recent.getByRole('button', { name: 'Show more' }).click()
  await expect(recent.getByRole('listitem')).toHaveCount(27)
  await expect(recent.getByRole('button', { name: 'Show more' })).toHaveCount(0)
  await expect(recent.getByRole('button', { name: 'Continue' })).toHaveCount(1)
  await expect(recent.getByRole('listitem').first().getByRole('button', { name: 'Continue' })).toBeVisible()

  const axe = await new AxeBuilder({ page }).include('.training-hub').analyze()
  expect(axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')).toEqual([])

  // A window too short for the left column scrolls instead of cutting it off.
  await page.setViewportSize({ width: 1100, height: 520 })
  expect(await hub.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)

  // Phones keep the short list and scroll the page.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(recent.getByRole('listitem')).toHaveCount(5)
  await expect(list).toHaveCount(0)
})
