import { RESTART_GUARD_MS } from '../src/timer/machine'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { chooseTestOption, holdToConfirm, settleColors, chooseOption } from './interactions'
import { createEmptyTrainingData } from '../src/lib/training/storage'
import { createTrainingAttempt, createTrainingVisit, finishTrainingVisit } from '../src/lib/training/records'
import { calibration as calibrationFixture, NOW, setup } from '../src/lib/training/persistenceFixtures.test-support'
import { prepareTrainingSetup, verifyCustomAlgorithm } from '../src/lib/training/runtime'
import { acknowledgeTrainingReport, beginTrainingSession } from '../src/lib/training/visits'
import type { TrainingData } from '../src/lib/training/types'
import { readLiveRepository, readLiveSettings } from './liveRepository'

let base: TrainingData
const TIMER = '[data-testid="timer-surface"]'
test.beforeAll(async () => {
  const algorithms = await Promise.all([
    verifyCustomAlgorithm('oll:27', "R U R' U R U2 R'"), verifyCustomAlgorithm('oll:26', "R U2 R' U' R U' R'"),
    verifyCustomAlgorithm('pll:ua', "M2 U M U2 M' U M2"), verifyCustomAlgorithm('pll:ub', "M2 U' M U2 M' U' M2"),
  ])
  const empty = createEmptyTrainingData()
  base = { ...empty, customAlgorithms: algorithms, preferences: { ...empty.preferences, sets: {
    oll: { ...empty.preferences.sets.oll, enabledCaseIds: ['oll:26','oll:27'] },
    pll: { ...empty.preferences.sets.pll, enabledCaseIds: ['pll:ua','pll:ub'] },
  } } }
})
async function seed(page: Page, data: TrainingData | string = base) {
  await page.addInitScript(raw => {
    if (!sessionStorage.getItem('training-test-seeded')) {
      localStorage.setItem('cubelab:training:v1', raw)
      sessionStorage.setItem('training-test-seeded','true')
    }
  }, typeof data === 'string' ? data : JSON.stringify(data))
  await page.goto('/')
  if (typeof data === 'string') {
    await expect(page.getByTestId('startup-recovery')).toBeVisible()
    return
  }
  await page.getByTestId('training-nav').click()
  await expect(page.getByRole('heading', { name: 'Training Hub', exact: true })).toBeVisible()
}
async function resumeSession(page: Page) {
  await page.getByRole('button', { name: 'Resume session', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Current session' })).toBeVisible()
  await expect(page.locator(TIMER)).toBeEnabled()
}
async function clickEnd(page: Page) {
  await page.getByRole('region', { name: 'Current session' }).getByRole('button', { name: 'End session', exact: true }).click()
}
async function endSession(page: Page) {
  const data = await read(page)
  const visit = data.visits.find(item => item.id === data.activeVisitId)!
  await clickEnd(page)
  if (visit.attemptIds.length) {
    await page.getByRole('dialog', { name: visit.session!.name, exact: true }).getByRole('button', { name: 'Done' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
}
async function activeHistory(visitId: string, durations: readonly number[], prefix: string): Promise<TrainingData> {
  const prepared = { ...await prepareTrainingSetup(base, 'oll:execution', null, 'oll:27'), generatedAt: NOW - 1 }
  const data = beginTrainingSession(base, {
    id: visitId, at: NOW, categoryId: 'oll:execution',
    session: { version: 1, name: 'Seeded OLL', cases: [{ caseId: 'oll:27', algorithm: prepared.generatorAlgorithm }] },
  })
  const attempts = durations.map((rawMs, index) => createTrainingAttempt({
    id: `${prefix}${index}`, visitId, setup: prepared, createdAt: NOW + index, rawMs,
  }))
  const visit = data.visits[0]!
  return { ...data, attempts, visits: [{
    ...visit, attemptIds: attempts.map(a => a.id),
    lifecycle: { ...visit.lifecycle!, lastActivityAt: NOW + attempts.length },
  }] }
}
async function read(page: Page): Promise<TrainingData> {
  const raw = (await readLiveRepository(page)).trainingRaw
  if (!raw) throw new Error('Training history was not saved')
  return JSON.parse(raw) as TrainingData
}
async function rejectTrainingWrites(page: Page) {
  await page.evaluate(() => {
    const proto = IDBObjectStore.prototype
    const originalPut = proto.put
    const originalDelete = proto.delete
    const trainingStores = new Set(['trainingMeta', 'trainingBlocks'])
    const fail = function (this: IDBObjectStore) {
      if (trainingStores.has(this.name)) {
        throw new DOMException('Synthetic quota failure', 'QuotaExceededError')
      }
    }
    proto.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      fail.call(this)
      return originalPut.apply(this, args)
    }
    proto.delete = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['delete']>) {
      fail.call(this)
      return originalDelete.apply(this, args)
    }
    window.addEventListener('restore-training-writes', () => {
      proto.put = originalPut
      proto.delete = originalDelete
    }, { once: true })
  })
}
async function restoreTrainingWrites(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('restore-training-writes')))
}
async function start(page: Page) {
  await expect(page.locator(TIMER)).toBeEnabled()
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase','ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase','running')
}
async function stop(page: Page) {
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase','idle')
  await page.waitForTimeout(RESTART_GUARD_MS)
}
async function attempt(page: Page) { await start(page); await page.waitForTimeout(80); await stop(page) }
async function begin(page: Page) { await page.getByRole('button',{name:'Begin training',exact:true}).click(); await expect(page.getByTestId('training-scramble')).toBeVisible() }
async function openTrainingSettings(page: Page) {
  await page.getByTestId('settings-button').click()
  return page.getByRole('dialog', { name: 'Settings' })
}
async function openStatisticsOptions(page: Page) {
  await page.getByRole('button', { name: 'Statistics options', exact: true }).click()
}
async function calibrate(page: Page) {
  for (let i = 0; i < 7; i++) { await attempt(page); await page.getByRole('button',{name:'Keep sample',exact:true}).click() }
  await expect(page.locator(TIMER)).toBeEnabled()
}

test('keyboard and touch use the shared timer, save exactly once, lock navigation and leave regular solves intact', async ({ page }) => {
  await seed(page)
  const normal = await page.evaluate(() => localStorage.getItem('cubelab:sessions:v1'))
  await begin(page)
  await start(page)
  await expect(page.getByTestId('training-nav')).toBeDisabled()
  await expect(page.getByRole('button',{name:'Timer',exact:true})).toBeDisabled()
  await page.keyboard.down('Space'); await page.keyboard.down('Space'); await page.keyboard.up('Space')
  await expect(page.getByRole('region',{name:'Last Result',exact:true})).toBeVisible()
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  await expect(page.getByRole('region',{name:'Last Result',exact:true})).not.toHaveClass(/is-minimized/)
  await expect(page.locator(TIMER)).toBeEnabled()
  await page.waitForTimeout(RESTART_GUARD_MS)
  await page.locator(TIMER).dispatchEvent('pointerdown',{pointerId:50,pointerType:'touch',button:0,isPrimary:true})
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase','ready')
  await page.locator(TIMER).dispatchEvent('pointerup',{pointerId:50,pointerType:'touch',button:0,isPrimary:true})
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase','running')
  await expect(page.getByRole('region',{name:'Last Result',exact:true})).toHaveClass(/is-minimized/)
  await page.locator(TIMER).dispatchEvent('pointerdown',{pointerId:51,pointerType:'touch',button:0,isPrimary:true})
  await page.locator(TIMER).dispatchEvent('pointerup',{pointerId:51,pointerType:'touch',button:0,isPrimary:true})
  await expect.poll(async () => (await read(page)).attempts.length).toBe(2)
  const data = await read(page)
  expect(data.attempts[0]!.caseId).not.toBe(data.attempts[1]!.caseId)
  expect(data.attempts.every(a => a.result.status === 'valid' && a.result.penalty === 'none')).toBe(true)
  expect(await page.evaluate(() => localStorage.getItem('cubelab:sessions:v1'))).toBe(normal)
})

test('Training keeps the timer when the Timer view adds solves by typing', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 26, settings: { inspectionEnabled: false, solveEntryMode: 'typing' } }))
  })
  await seed(page)
  await begin(page)
  await expect(page.getByTestId('time-entry')).toHaveCount(0)
  await expect(page.locator(TIMER)).toBeEnabled()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
})

test('Escape during a running Training attempt does not discard the attempt', async ({ page }) => {
  await seed(page)
  await begin(page)
  await start(page)
  await page.keyboard.press('Escape')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(80)
  await stop(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  expect((await read(page)).attempts[0]!.result.status).toBe('valid')
})

test('failed Begin leaves the draft recoverable and prepares only after the checked save', async ({ page }) => {
  await seed(page)
  await page.getByLabel('Session name').fill('After work')
  await rejectTrainingWrites(page)
  await page.getByRole('button', { name: 'Begin training', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible()
  await expect(page.getByTestId('training-scramble')).toHaveCount(0)
  expect((await read(page)).activeVisitId).toBeNull()
  await restoreTrainingWrites(page)
  await page.getByRole('button', { name: 'Retry save' }).click()
  await expect(page.getByRole('region', { name: 'Current session' })).toContainText('After work')
  await expect(page.locator(TIMER)).toBeEnabled()
  expect((await read(page)).visits).toHaveLength(1)
  await rejectTrainingWrites(page)
  await clickEnd(page)
  await expect(page.getByRole('region', { name: 'Current session' })).toBeVisible()
  expect((await read(page)).activeVisitId).not.toBeNull()
  await restoreTrainingWrites(page)
  await page.getByRole('button', { name: 'Retry save' }).click()
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
  expect((await read(page)).activeVisitId).toBeNull()
})

test('initial calibration is explicit, seven samples exclude invalid repetitions, and recognition hides all target metadata', async ({ page }) => {
  await seed(page)
  expect((await read(page)).calibrations).toHaveLength(0)
  await page.getByRole('button', { name: 'Recognition', exact: true }).click()
  await expect(page.locator(TIMER)).toHaveCount(0)
  await begin(page)
  await expect(page.getByTestId('training-scramble')).toHaveText("R U R' U'")
  await attempt(page)
  await page.getByRole('button',{name:'Retry sample',exact:true}).click()
  await expect(page.getByText('Invalid samples: 1',{exact:false})).toBeVisible()
  await calibrate(page)
  const before = await read(page)
  expect(before.attempts).toHaveLength(0)
  expect(before.calibrations).toHaveLength(1)
  expect(before.calibrations[0]!.samplesMs).toHaveLength(7)
  expect(before.calibrations[0]!.invalidSampleCount).toBe(1)
  await expect(page.locator('.training-current-case')).toHaveCount(0)
  await expect(page.locator('img')).toHaveCount(0)
  await expect(page.locator('.training-workspace')).not.toContainText(/OLL 2[67]/)
  expect(await page.locator('.training-workspace').innerHTML()).not.toMatch(/oll:2[67]/)
  await attempt(page)
  await expect(page.getByRole('region',{name:'Last Result',exact:true}).locator('img')).toBeVisible()
  const after = await read(page)
  expect(after.attempts[0]!.mode).toBe('recognition')
  expect(after.attempts[0]!.calibration!.id).toBe(after.calibrations[0]!.id)
  await endSession(page)
  await page.getByRole('button', { name: 'PLL', exact: true }).click()
  await page.getByRole('button', { name: 'Recognition', exact: true }).click()
  await page.getByLabel('Session name').fill('PLL draft')
  await begin(page)
  await expect(page.getByTestId('training-scramble')).toHaveText("R U2 R' U' R U' R'")
  await page.getByRole('button',{name:'Cancel calibration',exact:true}).click()
  await expect(page.locator(TIMER)).toHaveCount(0)
  await expect(page.getByLabel('Session name')).toHaveValue('PLL draft')
  expect((await read(page)).calibrations).toHaveLength(1)
})

test('refresh resumes, reports update after DNF correction, and Training deletion can be undone', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await seed(page); await begin(page); await attempt(page)
  const first = await read(page), id = first.activeVisitId
  await page.reload()
  expect((await read(page)).activeVisitId).toBe(id)
  await resumeSession(page)
  const row = page.getByTestId('attempt-history-row').locator('.history-main')
  const menu = page.getByRole('menu', { name: 'Attempt 1 actions' })
  await row.press('Enter')
  await expect(menu).toContainText('Attempt #1')
  await expect(page.getByRole('dialog', { name: 'Attempt details' })).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(row).toBeFocused()

  await row.click({ button: 'right' })
  await expect(menu).toBeHidden()
  await row.press('Enter')
  const dnfAction = menu.getByRole('menuitem', { name: 'Mark as DNF' })
  await expect(menu.getByRole('menuitem', { name: 'Add +2 penalty' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(dnfAction).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const copySetup = menu.getByRole('menuitem', { name: 'Copy setup' })
  await expect(copySetup).toBeFocused()
  if (browserName === 'chromium') {
    await copySetup.press('Enter')
    await expect(page.getByText('Setup copied to clipboard', { exact: true })).toBeVisible()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(first.attempts[0]!.setup.generated.scramble)
    await row.press('Enter')
  }
  await dnfAction.click()
  await expect(menu).toBeHidden()
  await expect(row).toContainText('DNF')
  await expect.poll(async () => (await read(page)).attempts[0]!.result).toEqual({status:'valid',penalty:'dnf'})

  await row.click()
  await menu.getByRole('menuitem', { name: 'Remove DNF' }).click()
  await expect(row).not.toContainText('DNF')
  await expect.poll(async () => (await read(page)).attempts[0]!.result).toEqual({status:'valid',penalty:'none'})

  const beforeDelete = await read(page)
  const toast = page.locator('.toast')
  await row.click()
  await menu.getByRole('menuitem', { name: 'Delete attempt' }).click()
  await expect(page.getByRole('dialog', { name: 'Delete Training attempt?' })).toBeHidden()
  await expect(row).toHaveCount(0)
  await expect(toast).toContainText('Attempt deleted')
  expect((await read(page)).attempts).toHaveLength(0)
  expect((await read(page)).visits[0]!.attemptIds).toHaveLength(0)
  await toast.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(row).toBeVisible()
  await expect.poll(async () => (await read(page)).attempts).toEqual(beforeDelete.attempts)
  expect((await read(page)).visits[0]!.attemptIds).toEqual(beforeDelete.visits[0]!.attemptIds)

  await endSession(page)
  await page.getByRole('button', { name: 'View all practice history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Practice history' })
  await history.getByRole('button', { name: 'Review OLL Execution' }).click()
  const review = page.getByRole('dialog', { name: 'OLL Execution' })
  const report = review.getByRole('region', { name: 'Practice report' })
  await expect(report).toContainText('Duration:')
  await report.getByText('Visit attempts').click()
  await report.getByRole('button', { name: /OLL 2[67]/ }).press('Enter')
  const detail = page.getByRole('dialog', { name: 'Attempt details' })
  await expect(detail.getByRole('button', { name: 'Delete attempt' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await review.getByRole('button', { name: 'Close', exact: true }).click()
  await history.getByRole('button', { name: 'Close', exact: true }).click()
  await begin(page)
  await expect(page.getByTestId('attempt-count')).toHaveText('0')
  await expect(page.getByTestId('timer-display')).toHaveText('0.00')
  await expect(page.getByRole('region', { name: 'Last Result', exact: true })).toHaveCount(0)
  expect((await read(page)).activeVisitId).not.toBe(id)
})

test('a corrected result and an Undo survive a reload before their database saves finish', async ({ page }) => {
  await seed(page); await begin(page); await attempt(page)
  const recorded = (await read(page)).attempts
  const row = page.getByTestId('attempt-history-row').locator('.history-main')
  const menu = page.getByRole('menu', { name: 'Attempt 1 actions' })
  // Holds the database writer until the page is left, so no save can finish.
  const holdWriter = () => page.evaluate(() => new Promise<void>((held) => {
    void navigator.locks.request('cubelab-db-writer', () => {
      held()
      return new Promise(() => {})
    })
  }))

  await holdWriter()
  await row.click()
  await menu.getByRole('menuitem', { name: 'Mark as DNF' }).click()
  await expect(row).toContainText('DNF')
  expect((await read(page)).attempts).toEqual(recorded)
  await page.reload()
  await resumeSession(page)
  await expect(row).toContainText('DNF')
  const corrected = (await read(page)).attempts
  expect(corrected).toEqual([expect.objectContaining({ id: recorded[0]!.id, rawMs: recorded[0]!.rawMs, result: { status: 'valid', penalty: 'dnf' } })])

  await row.click()
  await menu.getByRole('menuitem', { name: 'Delete attempt' }).click()
  await expect(page.locator('.toast')).toContainText('Attempt deleted')
  expect((await read(page)).attempts).toEqual([])
  await holdWriter()
  await page.locator('.toast').getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(row).toBeVisible()
  expect((await read(page)).attempts).toEqual([])
  await page.reload()
  await resumeSession(page)
  await expect(row).toContainText('DNF')
  const restored = await read(page)
  expect(restored.attempts).toEqual(corrected)
  expect(restored.visits[0]!.attemptIds).toEqual([recorded[0]!.id])
  expect(await page.evaluate(() => Object.keys(localStorage)
    .filter((key) => key.startsWith('cubelab:pending-edits')))).toEqual([])
})

for (const ending of ['reload', 'closed tab'] as const) {
  test(`an attempt survives a ${ending} before its database save finishes`, async ({ page, context }) => {
    await seed(page)
    await begin(page)
    await start(page)
    // Hold the database writer so the save cannot finish. Leaving the page releases it.
    await page.evaluate(() => new Promise<void>((held) => {
      void navigator.locks.request('cubelab-db-writer', () => {
        held()
        return new Promise(() => {})
      })
    }))
    await page.keyboard.press('Space')
    await expect(page.getByTestId('attempt-history-row')).toHaveCount(1)
    expect((await read(page)).attempts).toHaveLength(0)

    let next = page
    if (ending === 'reload') await page.reload()
    else {
      await page.close()
      next = await context.newPage()
      await next.goto('/')
      await next.getByTestId('training-nav').click()
    }
    await resumeSession(next)
    await expect(next.getByTestId('attempt-history-row')).toHaveCount(1)
    const saved = (await read(next)).attempts
    expect(saved).toHaveLength(1)

    // The recovered copy is used once.
    await next.reload()
    await resumeSession(next)
    await expect(next.getByTestId('attempt-history-row')).toHaveCount(1)
    expect((await read(next)).attempts).toEqual(saved)
    expect(await next.evaluate(() => Object.keys(localStorage)
      .filter((key) => key.startsWith('cubelab:training-pending-attempt')))).toEqual([])
  })
}

test('storage conflicts preserve external bytes and retain unsaved completions for recovery', async ({ page }) => {
  await seed(page); await begin(page); await start(page)
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('cubelab')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = database.transaction('trainingMeta', 'readwrite')
    const store = transaction.objectStore('trainingMeta')
    const current = await new Promise<{ canonicalRaw: string }>((resolve, reject) => {
      const request = store.get('current')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const data = JSON.parse(current.canonicalRaw)
    data.preferences.reportSettings.external = 'retained'
    current.canonicalRaw = JSON.stringify(data)
    store.put(current, 'current')
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
  })
  await stop(page)
  await expect(page.getByText('Training changes weren’t saved. Keep this page open.',{exact:true})).toBeVisible()
  await expect(page.locator(TIMER)).toBeDisabled()
  const stored = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('cubelab')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = database.transaction('trainingMeta', 'readonly')
    const current = await new Promise<{ canonicalRaw: string }>((resolve, reject) => {
      const request = transaction.objectStore('trainingMeta').get('current')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    database.close()
    return JSON.parse(current.canonicalRaw) as { preferences: { reportSettings: { external: string } } }
  })
  expect(stored.preferences.reportSettings.external).toBe('retained')
  expect((await read(page)).attempts).toHaveLength(0)
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'Download recovery copy',exact:true}).click()
  expect((await download).suggestedFilename()).toBe('cubelab-training-recovery.json')
})

for (const raw of ['{broken-history', '{"version":99,"history":"keep"}']) test(`invalid Training store preserves bytes: ${raw}`, async ({ page }) => {
  await seed(page,raw)
  await expect(page.getByTestId('startup-recovery')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('cubelab:training:v1'))).toBe(raw)
  await expect(page.getByRole('button',{name:'Timer',exact:true})).toHaveCount(0)
})

test('case selection, family presets and difficult selections persist', async ({ page }) => {
  await seed(page,createEmptyTrainingData())
  await page.getByRole('button',{name:'Edit cases',exact:true}).first().click()
  await page.getByLabel('Search cases',{exact:true}).fill('OLL 27')
  await page.getByRole('button',{name:'Use filtered cases',exact:true}).click()
  const practiceDifficult = page.getByRole('button',{name:'Practice difficult cases',exact:true})
  await expect(practiceDifficult).toBeDisabled()
  await page.getByRole('button',{name:'Mark OLL 27 difficult',exact:true}).click()
  await expect(practiceDifficult).toBeEnabled()
  await page.getByRole('button',{name:'Select all',exact:true}).click()
  await practiceDifficult.click()
  await expect(page.getByText('1 selected',{exact:true})).toBeVisible()
  await page.getByLabel('Preset name',{exact:true}).fill('Sune practice')
  await page.getByRole('button',{name:'Save current selection',exact:true}).click()
  await page.getByRole('button',{name:'Apply selection',exact:true}).click()
  await begin(page); await attempt(page)
  const data = await read(page)
  expect(data.attempts[0]!.caseId).toBe('oll:27')
  expect(data.attempts[0]!.attribution.kind).toBe('unknown')
  expect(data.preferences.sets.oll.difficultCaseIds).toEqual(['oll:27'])
  expect(data.presets[0]!.name).toBe('Sune practice')
  await endSession(page)
  await page.getByRole('button', { name: 'Recognition', exact: true }).click()
  await expect(page.getByText('Select at least two cases for recognition.',{exact:true})).toBeVisible()
  await expect(page.getByRole('button', { name: 'Begin training' })).toBeDisabled()
  const saved = await read(page)
  await page.reload()
  await expect(page.getByRole('heading',{name:'Training Hub',exact:true})).toBeVisible()
  const afterReload = await read(page)
  expect(afterReload.customAlgorithms).toEqual([])
  expect(afterReload.preferences.preferredAlgorithms).toEqual([])
  expect(afterReload.attempts.map(a => a.id)).toEqual(saved.attempts.map(a => a.id))
})

test('built-in defaults work immediately for a new user and survive refresh without copying them into storage', async ({ page }) => {
  await seed(page,createEmptyTrainingData())
  await expect(page.getByText('57 cases selected', { exact: true })).toBeVisible()
  await begin(page); await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  let data = await read(page)
  expect(data.customAlgorithms).toEqual([])
  expect(data.preferences.preferredAlgorithms).toEqual([])
  expect(data.attempts).toHaveLength(1)
  expect(data.attempts[0]).toMatchObject({ algorithmTracking: false, attribution: { kind: 'unknown' } })
  expect(data.attempts[0]!.setup.generatorAlgorithm.id).toMatch(/:alg:default-v1$/)
  const caseId = data.attempts[0]!.caseId
  await page.reload()
  await expect(page.getByRole('heading',{name:'Training Hub',exact:true})).toBeVisible()
  await expect(page.getByText('57 cases selected', { exact: true })).toBeVisible()
  data = await read(page)
  expect(data.attempts).toHaveLength(1)
  expect(data.attempts[0]!.caseId).toBe(caseId)
  await resumeSession(page)
  await endSession(page)
  await page.getByRole('button', { name: 'PLL', exact: true }).click()
  await expect(page.getByText('21 cases selected', { exact: true })).toBeVisible()
  await begin(page)
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(2)
  data = await read(page)
  expect(data.customAlgorithms).toEqual([])
  expect(data.preferences.preferredAlgorithms).toEqual([])
  expect(data.attempts).toHaveLength(2)
  expect(data.attempts[1]!.setId).toBe('pll')
  expect(data.attempts[1]).toMatchObject({ algorithmTracking: false, attribution: { kind: 'unknown' } })
  expect(data.attempts[1]!.setup.generatorAlgorithm.id).toMatch(/:alg:default-v1$/)
  await endSession(page)
})

test('desktop/mobile light/dark Training and dialogs expose accessible controls without horizontal overflow', async ({ page }) => {
  // Nine full audits take about 30 seconds in Firefox.
  test.slow()
  await seed(page); await begin(page); await attempt(page)
  await page.getByTestId('settings-button').click()
  await chooseTestOption(page,'theme-setting','system')
  await page.getByTestId('settings-done').click()
  for (const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:740}]) {
    await page.setViewportSize(viewport)
    for (const theme of ['light','dark']) {
      await page.emulateMedia({colorScheme:theme as 'light' | 'dark',reducedMotion:'reduce'})
      await expect(page.locator('html')).toHaveAttribute('data-theme',theme)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await settleColors(page)
      const audit = await new AxeBuilder({page}).analyze()
      expect(audit.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
      await page.screenshot({path:`/tmp/cubelab-training-${viewport.width}-${theme}.png`,fullPage:true})
    }
  }
  await page.getByRole('heading',{name:'Current session',exact:true}).scrollIntoViewIfNeeded()
  await page.screenshot({path:'/tmp/cubelab-training-mobile-controls.png'})
  await openTrainingSettings(page)
  const audit = await new AxeBuilder({page}).analyze()
  expect(audit.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  await page.getByTestId('settings-done').click()
  await openStatisticsOptions(page)
  await page.getByRole('button', { name: 'Detailed statistics', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Detailed statistics' })).toBeVisible()
  const breakdown = await new AxeBuilder({page}).analyze()
  expect(breakdown.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  await page.getByRole('dialog', { name: 'Detailed statistics' }).getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByTestId('attempt-history-row').locator('.history-main').click()
  await page.getByRole('menuitem', { name: 'Attempt details' }).click()
  const detail = page.getByRole('dialog', { name: 'Attempt details' })
  await expect(detail.getByRole('heading', { name: 'Setup', exact: true })).toBeVisible()
  expect(await detail.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  const detailsAudit = await new AxeBuilder({page}).analyze()
  expect(detailsAudit.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
})

test('idle waits while timing, Keep practicing resets it, and End delivers the report', async ({ page }) => {
  await page.clock.install()
  await seed(page)
  await begin(page)
  await openTrainingSettings(page)
  await page.getByTestId('settings-category-training').click()
  await page.getByLabel('Inactivity timeout (minutes)').fill('1')
  await page.getByTestId('settings-done').click()
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  const id = (await read(page)).activeVisitId
  const idle = page.getByRole('dialog', { name: 'Are you still there?' })
  await page.clock.fastForward(120000)
  await expect(idle).toHaveCount(0)
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.clock.fastForward(120000)
  await expect(idle).toHaveCount(0)
  expect((await read(page)).activeVisitId).toBe(id)
  await stop(page)
  await page.clock.fastForward(70000)
  await expect(idle).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(idle).toBeVisible()
  await page.clock.fastForward(60000)
  expect((await read(page)).activeVisitId).toBe(id)
  await idle.getByRole('button', { name: 'Keep practicing' }).click()
  await expect(idle).toBeHidden()
  expect((await read(page)).visits[0]!.lifecycle!.pausedMs).toBeGreaterThan(0)
  await page.clock.fastForward(45000)
  await expect(idle).toHaveCount(0)
  await page.clock.fastForward(25000)
  await idle.getByRole('button', { name: 'End session' }).click()
  await expect(page.getByRole('dialog', { name: 'OLL Execution' })).toBeVisible()
  expect((await read(page)).visits[0]!.lifecycle).toMatchObject({ endReason: 'inactivity', reportPending: true })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
})

test('a new tab on Timer can continue or end an unfinished session and returns after the report', async ({ page, context }) => {
  await seed(page); await begin(page); await attempt(page)
  const original = await read(page)
  await page.close()
  const next = await context.newPage()
  await next.goto('/')
  const continueSession = next.getByRole('button', { name: 'Continue session', exact: true })
  await expect(continueSession).toBeVisible()
  expect((await read(next)).activeVisitId).toBe(original.activeVisitId)
  await continueSession.click()
  await expect(next.getByRole('heading', { name: 'Current session' })).toBeVisible()
  await expect(next.getByTestId('attempt-count')).toHaveText('1')
  await next.close()
  const reopened = await context.newPage()
  await reopened.goto('/')
  await reopened.getByRole('button', { name: 'End session', exact: true }).click()
  const report = reopened.getByRole('dialog', { name: 'OLL Execution' })
  await expect(report).toBeVisible()
  expect((await read(reopened)).visits[0]!.lifecycle).toMatchObject({ endReason: 'manual', reportPending: true, reportDestination: 'timer' })
  await report.getByRole('button', { name: 'Done' }).click()
  await expect(reopened.getByRole('button', { name: 'Timer', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect.poll(async () => (await read(reopened)).visits[0]!.lifecycle!.reportPending).toBe(false)
  await reopened.close()
})

test('Continue reopens the latest session and removes the time away after reload', async ({ page }) => {
  await page.clock.install()
  await seed(page)
  await begin(page)
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  await endSession(page)
  const ended = (await read(page)).visits[0]!
  await page.clock.fastForward(90000)
  await page.reload()
  const resume = page.getByRole('button', { name: 'Continue', exact: true })
  await resume.click()
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  const active = await read(page)
  expect(active.activeVisitId).toBe(ended.id)
  const lifecycle = active.visits[0]!.lifecycle!
  expect(lifecycle.pausedMs).toBe(lifecycle.lastActivityAt - ended.endedAt!)
  expect(lifecycle.pausedMs).toBeGreaterThanOrEqual(90000)
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(2)
  await endSession(page)
  const completed = await read(page)
  expect(completed.visits).toHaveLength(1)
  expect(completed.visits[0]!.attemptIds).toHaveLength(2)
  await begin(page)
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(3)
  await endSession(page)
  await expect(resume).toHaveCount(1)
  await resume.click()
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  expect((await read(page)).activeVisitId).not.toBe(ended.id)
})

test('End session immediately returns empty practice to the Hub', async ({ page }) => {
  await seed(page)
  await begin(page)
  await clickEnd(page)
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
  await expect(page.locator('.training-end-confirmation')).toHaveCount(0)
  expect((await read(page)).activeVisitId).toBeNull()
})

test('leaving an empty session for another page does not ask and saves no report', async ({ page }) => {
  await seed(page)
  const leave = page.locator('.training-end-confirmation')
  for (const name of ['Timer', 'Analytics']) {
    await begin(page)
    const tab = page.getByRole('button', { name, exact: true })
    // A second press while the end is being saved must not ask either.
    await tab.dblclick()
    await expect(tab).toHaveAttribute('aria-current', 'page')
    await expect(leave).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const data = await read(page)
    expect(data.activeVisitId).toBeNull()
    expect(data.visits.at(-1)!.lifecycle).toMatchObject({ endReason: 'navigation', reportPending: false })
    await page.getByTestId('training-nav').click()
  }
  // Deleting the only solve makes the session empty again.
  await begin(page); await attempt(page)
  await page.getByRole('button', { name: 'Timer', exact: true }).click()
  await expect(leave).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('attempt-history-row').locator('.history-main').click()
  await page.getByRole('menuitem', { name: /^Delete/ }).click()
  await expect.poll(async () => (await read(page)).attempts.length).toBe(0)
  await page.getByRole('button', { name: 'Timer', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Timer', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(leave).toHaveCount(0)
  await page.getByTestId('training-nav').click()
  await page.getByRole('button', { name: 'View all practice history' }).click()
  await expect(page.getByText('Completed practice sessions appear here.')).toBeVisible()
})

test('an anchored confirmation can cancel or leave a session with solves', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await seed(page); await begin(page); await attempt(page)
  const id = (await read(page)).activeVisitId
  const timer = page.getByRole('button', { name: 'Timer', exact: true })
  await timer.click()
  const leave = page.getByRole('group', { name: 'Leave Training session' })
  await expect(leave).toBeVisible()
  const bounds = (await leave.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
  await expect(leave.getByRole('button')).toHaveCount(1)
  await expect(leave.getByRole('button', { name: 'Confirm to end session' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(timer).toBeFocused()
  expect((await read(page)).activeVisitId).toBe(id)
  await expect(leave).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Current session' })).toBeVisible()
  await timer.click()
  await leave.getByRole('button', { name: 'Confirm to end session' }).click()
  await page.getByRole('dialog', { name: 'OLL Execution' }).getByRole('button', { name: 'Done' }).click()
  await expect(timer).toHaveAttribute('aria-current', 'page')
  await expect.poll(async () => (await read(page)).visits[0]!.lifecycle).toMatchObject({ endReason: 'navigation', reportPending: false })
})

test('recovery returns to Analytics when it was the previous view', async ({ page, context }) => {
  await seed(page); await begin(page); await attempt(page)
  await page.close()
  const reopened = await context.newPage()
  await reopened.goto('/')
  const analytics = reopened.getByRole('button', { name: 'Analytics', exact: true })
  await analytics.click()
  await expect(analytics).toHaveAttribute('aria-current', 'page')
  await reopened.reload()
  await expect(analytics).toHaveAttribute('aria-current', 'page')
  await reopened.getByRole('button', { name: 'End session', exact: true }).click()
  await reopened.getByRole('dialog', { name: 'OLL Execution' }).getByRole('button', { name: 'Done' }).click()
  await expect(analytics).toHaveAttribute('aria-current', 'page')
  // Done returns to Analytics before its save commits.
  await expect.poll(async () => (await read(reopened)).visits[0]!.lifecycle)
    .toMatchObject({ reportDestination: 'analytics', reportPending: false })
  await reopened.close()
})

test('the all-DNF report waits for the checked end, survives reload, and gates the queued destination', async ({ page }) => {
  await seed(page)
  await page.getByLabel('Session name').fill('Exact report')
  await begin(page); await attempt(page)
  await page.getByTestId('attempt-history-row').locator('.history-main').click()
  await page.getByRole('menuitem', { name: 'Mark as DNF' }).click()
  const analytics = page.getByRole('button', { name: 'Analytics', exact: true })
  await analytics.click()
  const leave = page.getByRole('group', { name: 'Leave Training session' })
  await expect(leave.getByRole('button')).toHaveCount(1)
  await page.getByRole('heading', { name: 'Current session' }).click()
  await expect(leave).toHaveCount(0)
  await analytics.click()
  await rejectTrainingWrites(page)
  await leave.getByRole('button', { name: 'Confirm to end session' }).click()
  const report = page.getByRole('dialog', { name: 'Exact report' })
  await expect(report).toHaveCount(0)
  expect((await read(page)).activeVisitId).not.toBeNull()
  await restoreTrainingWrites(page)
  await page.getByRole('button', { name: 'Retry save' }).click()
  await expect(report).toBeVisible()
  expect((await read(page)).visits[0]!.lifecycle).toMatchObject({ reportPending: true, reportDestination: 'analytics' })
  await page.reload()
  await expect(report).toBeVisible()
  await report.getByText('Visit attempts').click()
  await expect(report.getByRole('button', { name: /DNF/ })).toBeVisible()
  await rejectTrainingWrites(page)
  await page.keyboard.press('Escape')
  await expect(report.getByRole('button', { name: 'Retry save' })).toBeVisible()
  expect((await read(page)).visits[0]!.lifecycle!.reportPending).toBe(true)
  await restoreTrainingWrites(page)
  await report.getByRole('button', { name: 'Retry save' }).click()
  await expect(analytics).toHaveAttribute('aria-current', 'page')
  expect((await read(page)).visits[0]!.lifecycle!.reportPending).toBe(false)
})

test('expired calibration requires seven samples only at Begin and keeps the old snapshot', async ({ page }) => {
  const calibration = { ...calibrationFixture(), measuredAt: Date.now() - 8 * 86400000 }
  await seed(page, { ...base, calibrations: [calibration] })
  await page.getByRole('button', { name: 'Recognition', exact: true }).click()
  await expect(page.locator(TIMER)).toHaveCount(0)
  await begin(page)
  await expect(page.getByRole('heading', { name: 'OLL calibration', exact: true })).toBeVisible()
  await expect(page.getByText('0 of 7 samples', { exact: true })).toBeVisible()
  expect((await read(page)).activeVisitId).toBeNull()
  expect((await read(page)).calibrations).toEqual([calibration])
})

test('failed writes retain the completion and Retry saves the same attempt once', async ({ page }) => {
  await seed(page); await begin(page); await start(page)
  await page.evaluate(() => {
    const proto = IDBObjectStore.prototype
    const originalPut = proto.put
    const originalDelete = proto.delete
    const trainingStores = new Set(['trainingMeta', 'trainingBlocks'])
    const fail = function (this: IDBObjectStore) {
      if (trainingStores.has(this.name)) throw new DOMException('Synthetic quota failure', 'QuotaExceededError')
    }
    proto.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      fail.call(this)
      return originalPut.apply(this, args)
    }
    proto.delete = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['delete']>) {
      fail.call(this)
      return originalDelete.apply(this, args)
    }
    ;(window as unknown as { restoreTrainingWrites: () => void }).restoreTrainingWrites = () => {
      proto.put = originalPut
      proto.delete = originalDelete
    }
  })
  await stop(page)
  await expect(page.getByText('Training changes weren’t saved. Keep this page open.',{exact:true})).toBeVisible()
  expect((await read(page)).attempts).toHaveLength(0)
  await page.evaluate(() => (window as unknown as { restoreTrainingWrites: () => void }).restoreTrainingWrites())
  await page.getByRole('button',{name:'Retry save',exact:true}).click()
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  expect((await read(page)).activeVisitId).toBe((await read(page)).attempts[0]!.visitId)
  const id = (await read(page)).attempts[0]!.id
  await page.reload()
  expect((await read(page)).attempts.map(a => a.id)).toEqual([id])
})

test('Last Result drag and resize persist without moving the readout, and only Last Result docks', async ({ page }) => {
  await page.setViewportSize({width:1440,height:900})
  await seed(page); await begin(page); await attempt(page)
  const display = page.getByTestId('timer-display'), result = page.getByTestId('training-last-result')
  await expect(page.getByTestId('training-tools')).toHaveCount(0)
  const before = await display.boundingBox()
  const controlsFit = () => result.locator('.scramble-draw-stage').evaluate(stage => stage.scrollHeight <= stage.clientHeight + 1)
  expect(await controlsFit()).toBe(true)
  const drag = async (selector: string, dx: number, dy: number) => {
    const handle = (await result.getByTestId(selector).boundingBox())!
    await page.mouse.move(handle.x + 3, handle.y + 4); await page.mouse.down()
    await page.mouse.move(handle.x + 3 + dx, handle.y + 4 + dy, {steps:4}); await page.mouse.up()
    expect(await display.boundingBox()).toEqual(before)
  }
  await drag('tool-panel-drag-handle', -20, -20)
  await drag('tool-panel-resize-handle', -12, -12)
  const readLayout = () => page.evaluate(() => localStorage.getItem('cubelab:training-last-result:layout:v1'))
  const saved = await readLayout()
  expect(saved).toBeTruthy()
  const preferred = await result.boundingBox()
  const handle = result.getByTestId('tool-panel-drag-handle')
  await handle.dispatchEvent('pointerdown', { pointerId: 81, pointerType: 'touch', button: 0, clientX: 700, clientY: 650 })
  await handle.dispatchEvent('pointermove', { pointerId: 81, pointerType: 'touch', clientX: 650, clientY: 610 })
  await expect.poll(() => result.boundingBox()).not.toEqual(preferred)
  await handle.dispatchEvent('pointercancel', { pointerId: 81, pointerType: 'touch' })
  await expect.poll(() => result.boundingBox()).toEqual(preferred)
  expect(await readLayout()).toBe(saved)
  await page.reload()
  await resumeSession(page)
  await expect(result).toBeVisible()
  expect(await readLayout()).toBe(saved)
  await page.setViewportSize({width:390,height:844})
  await expect(result).toHaveCSS('position','relative')
  expect(await controlsFit()).toBe(true)
  expect((await result.boundingBox())!.y).toBeGreaterThan((await display.boundingBox())!.y)
  await expect(page.getByTestId('stats-attempts-divider')).toHaveCount(0)
  await page.setViewportSize({width:1440,height:900})
  await expect.poll(() => result.boundingBox()).toEqual(preferred)
  expect(await readLayout()).toBe(saved)
})

test('Training split has keyboard and pointer bounds, persists independently, and keeps long Attempts usable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page, await activeHistory('long-history', Array.from({ length: 251 }, (_, index) => 2500 + index), 'attempt-'))
  const list = page.getByTestId('attempt-history-list')
  const divider = page.getByTestId('stats-attempts-divider')
  const scroll = page.locator('.training-sidebar .history-scroll')
  const percent = () => divider.getAttribute('aria-valuenow').then(Number)
  const preference = () => page.evaluate(() => localStorage.getItem('cubelab:training-sidebar-split:v1'))
  const timerPreference = () =>
    readLiveSettings(page).then((stored) => stored?.settings.statsPanelHeightPercent ?? 36)
  await page.getByRole('button', { name: 'Timer', exact: true }).click()
  await page.getByTestId('stats-solves-divider').press('ArrowDown')
  await expect.poll(timerPreference).toBeGreaterThan(36)
  const timerBefore = await timerPreference()
  await page.getByTestId('training-nav').click()
  await resumeSession(page)
  await expect(list).toHaveAttribute('data-virtualized', 'true')
  await expect(page.getByTestId('attempt-count')).toHaveText('251')
  expect(await page.getByTestId('attempt-history-row').count()).toBeLessThan(40)
  await divider.press('End')
  expect(await percent()).toBe(Number(await divider.getAttribute('aria-valuemax')))
  await divider.press('Home')
  expect(await percent()).toBe(Number(await divider.getAttribute('aria-valuemin')))
  const drag = async (dy: number) => {
    const box = (await divider.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + dy, { steps: 5 })
    await page.mouse.up()
  }
  const minimum = await percent()
  await drag(100)
  expect(await percent()).toBeGreaterThan(minimum)
  await drag(-40)
  const beforeTouch = await percent()
  const pointer = { pointerId: 99, pointerType: 'touch', button: 0, isPrimary: true }
  await divider.dispatchEvent('pointerdown', { ...pointer, clientY: 100 })
  await divider.dispatchEvent('pointermove', { ...pointer, clientY: 135 })
  await divider.dispatchEvent('pointerup', { ...pointer, clientY: 135 })
  expect(await percent()).toBeGreaterThan(beforeTouch)
  const saved = await preference()
  expect(saved).toBeTruthy()
  expect(await timerPreference()).toBe(timerBefore)
  await scroll.evaluate(element => { element.scrollTop = element.scrollHeight })
  const oldest = page.getByRole('button', { name: /#1\s.*OLL 27/ })
  await expect(oldest).toBeVisible()
  await oldest.click()
  await page.getByRole('menuitem', { name: 'Attempt details' }).click()
  const details = page.getByRole('dialog', { name: 'Attempt details' })
  await details.getByRole('button', { name: 'DNF', exact: true }).click()
  await details.getByRole('button', { name: 'Close' }).click()
  await expect(oldest).toBeFocused()
  await expect(oldest).toContainText('DNF')
  const windowToggle = page.getByTestId('attempt-history-window-toggle')
  await windowToggle.click()
  await expect(page.getByTestId('attempt-history-row')).toHaveCount(251)
  await scroll.evaluate(element => { element.scrollTop = 0 })
  await windowToggle.click()
  await expect(list).toHaveAttribute('data-virtualized', 'true')
  await expect(list.locator('[data-history-id="attempt-250"]')).toBeInViewport()
  await page.setViewportSize({ width: 1366, height: 480 })
  await expect(list).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(divider).toHaveCount(0)
  await expect(page.getByTestId('attempt-count')).toHaveText('251')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.reload()
  await resumeSession(page)
  await expect(divider).toBeVisible()
  expect(await preference()).toBe(saved)
  await endSession(page)
  await page.getByRole('button', { name: 'PLL', exact: true }).click()
  await begin(page)
  await expect(page.getByTestId('attempt-count')).toHaveText('0')
  expect(await preference()).toBe(saved)
  await endSession(page)
  await page.getByRole('button', { name: 'Timer', exact: true }).click()
  await expect(page.getByTestId('stats-solves-divider')).toBeVisible()
  expect(await timerPreference()).toBe(timerBefore)
})

test('Detailed statistics supports case browsing, search focus and category filtering', async ({ page }) => {
  await seed(page); await begin(page); await attempt(page)
  const customize = page.getByRole('button', { name: 'Customize' })
  await openStatisticsOptions(page)
  await customize.click()
  const options = page.getByRole('dialog', { name: 'Customize Training statistics' })
  const move = options.getByRole('button', { name: 'Move mo3 up' })
  await move.press('Enter')
  await expect(options.getByRole('button', { name: 'Move mo3 down' })).toBeFocused()
  await options.getByRole('checkbox', { name: 'Single', exact: true }).uncheck()
  await options.getByRole('checkbox', { name: 'Total attempts', exact: true }).check()
  await options.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Statistics options' })).toBeFocused()
  await expect(page.getByTestId('training-stat-row-single')).toHaveCount(0)
  await expect(page.getByTestId('training-stat-row-attempts')).toContainText('1')
  const trigger = page.getByRole('button', { name: 'Detailed statistics' })
  await openStatisticsOptions(page)
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Detailed statistics' })
  const search = dialog.getByRole('searchbox')
  await search.pressSequentially('OLL 26')
  await expect(search).toHaveValue('OLL 26')
  await expect(dialog.getByRole('rowheader')).toHaveText('OLL 26')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await search.clear()
  await chooseOption(dialog.getByLabel('Filter'), 'Practiced')
  await expect(dialog.getByRole('rowheader')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Statistics options' })).toBeFocused()
  await endSession(page)
  await page.getByRole('button', { name: 'PLL', exact: true }).click()
  await begin(page)
  await openStatisticsOptions(page)
  await trigger.click()
  await expect(dialog.getByRole('rowheader')).toHaveCount(21)
})

test('production Training code, verified setups and all 78 approved diagrams work offline after reload', async ({ page, context }) => {
  await seed(page); await begin(page); await attempt(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true)
  await context.setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await resumeSession(page); await attempt(page)
  expect((await read(page)).attempts).toHaveLength(2)
  await endSession(page)
  await page.getByRole('button',{name:'Edit cases',exact:true}).first().click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(57)
  await page.getByRole('dialog').evaluate(async dialog => { await Promise.all(Array.from(dialog.querySelectorAll('img'),img => img.decode())) })
  await page.getByRole('button',{name:'Close',exact:true}).click()
  await page.getByRole('button', { name: 'PLL', exact: true }).click()
  await page.getByRole('button',{name:'Edit cases',exact:true}).first().click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(21)
  await page.getByRole('dialog').evaluate(async dialog => { await Promise.all(Array.from(dialog.querySelectorAll('img'),img => img.decode())) })
  await context.setOffline(false)
})

test('keeps the timing surface anchored across setup and preview changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page, { ...base, calibrations: [
    { ...calibrationFixture('oll'), measuredAt: Date.now() },
    { ...calibrationFixture('pll'), measuredAt: Date.now() },
  ] })
  await begin(page)
  const setupRegion = page.getByRole('region', { name: 'Practice setup' })
  const frames = await page.evaluateHandle(() => {
    const read = () => ['.timer-surface', '.readout-zone', '.timer-display'].map(selector => {
      const r = document.querySelector(selector)!.getBoundingClientRect()
      return [r.x + r.width / 2, r.y + r.height / 2]
    })
    const baseline = read()
    const changes: number[][][] = []
    let frame = 0
    function sample() {
      const rects = read()
      if (rects.some((rect, index) => rect.some((value, axis) => value !== baseline[index]![axis]))) changes.push(rects)
      frame = requestAnimationFrame(sample)
    }
    frame = requestAnimationFrame(sample)
    return { stop: () => { cancelAnimationFrame(frame); return changes } }
  })
  await expect(setupRegion.locator('.training-current-case')).toBeVisible()
  const raw = await page.evaluate(() => localStorage.getItem('cubelab:training:v1'))
  const settings = await openTrainingSettings(page)
  await settings.getByLabel('Show upcoming case').uncheck()
  await settings.getByTestId('settings-done').click()
  await expect(setupRegion.locator('img, .training-current-case')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('cubelab:training:v1'))).toBe(raw)
  await page.getByRole('button', { name: 'Next setup' }).click()
  await expect(page.locator(TIMER)).toBeEnabled()
  await expect(setupRegion.locator('img, .training-current-case')).toHaveCount(0)
  expect(await frames.evaluate(value => value.stop())).toEqual([])
  await page.reload()
  await resumeSession(page)
  await expect((await openTrainingSettings(page)).getByLabel('Show upcoming case')).not.toBeChecked()
})

test('marks a +2 or DNF like a Timer solve and counts it after a reload', async ({ page }) => {
  await seed(page); await begin(page); await attempt(page)
  const row = page.getByTestId('attempt-history-row')
  const last = page.getByRole('region', { name: 'Last Result' })
  const single = page.getByTestId('training-current-single')
  const { rawMs } = (await read(page)).attempts[0]!
  const time = (ms: number) => `${Math.floor(ms / 1000)}.${String(Math.floor(ms) % 1000).padStart(3, '0').slice(0, 2)}`
  const saved = () => expect.poll(async () => (await read(page)).attempts[0])
  await expect(single).toHaveText(time(rawMs))

  await row.getByRole('button', { name: 'Add +2 penalty to attempt 1' }).click()
  await saved().toMatchObject({ rawMs, result: { status: 'valid', penalty: '+2' } })
  await expect(single).toHaveText(time(rawMs + 2000))
  await expect(last.getByRole('button', { name: '+2', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await resumeSession(page)
  await expect(row).toContainText(`Effective ${time(rawMs + 2000)}`)
  await expect(single).toHaveText(time(rawMs + 2000))

  await last.getByRole('button', { name: 'DNF', exact: true }).click()
  await saved().toMatchObject({ rawMs, result: { status: 'valid', penalty: 'dnf' } })
  await expect(single).toHaveText('DNF')
  await page.keyboard.press('Control+Shift+Digit2')
  await expect(page.locator('.toast')).toContainText('Last attempt: +2')
  await saved().toMatchObject({ rawMs, result: { status: 'valid', penalty: '+2' } })
  await page.keyboard.press('Control+Shift+Digit1')
  await saved().toMatchObject({ rawMs, result: { status: 'valid', penalty: 'none' } })
  await expect(single).toHaveText(time(rawMs))
})

test('opens Attempt details with the saved outcome when a menu correction fails', async ({ page }) => {
  await seed(page); await begin(page); await attempt(page)
  await page.getByTestId('attempt-history-row').locator('.history-main').click()
  const detail = page.getByRole('dialog', { name: 'Attempt details' })
  await rejectTrainingWrites(page)
  await page.getByRole('menuitem', { name: 'Mark as DNF' }).click()
  await expect(detail.getByRole('alert')).toContainText('Training changes weren’t saved')
  await expect(detail.getByText('Successful', { exact: true })).toBeVisible()
  await expect(detail.getByRole('button', { name: 'DNF', exact: true })).toBeDisabled()
  expect((await read(page)).attempts[0]!.result).toMatchObject({ penalty: 'none' })
  await restoreTrainingWrites(page)
  await detail.getByRole('button', { name: 'Retry save' }).click()
  await expect(detail.getByLabel('Attempt result')).toContainText('DNF')
  expect((await read(page)).attempts[0]!.result).toMatchObject({ penalty: 'dnf' })
})

test('failed Training deletion and Undo retain saved data until Retry save succeeds', async ({ page }) => {
  await seed(page); await begin(page); await attempt(page)
  const before = await read(page)
  const row = page.getByTestId('attempt-history-row').locator('.history-main')
  const detail = page.getByRole('dialog', { name: 'Attempt details' })
  const toast = page.locator('.toast')
  await rejectTrainingWrites(page)
  await row.click()
  await page.getByRole('menuitem', { name: 'Delete attempt' }).click()
  await expect(detail.getByRole('alert')).toContainText('Training changes weren’t saved')
  await expect(detail.getByRole('button', { name: 'Delete attempt' })).toBeDisabled()
  await expect(toast.getByText('Attempt deleted', { exact: true })).toHaveCount(0)
  expect((await read(page)).attempts).toEqual(before.attempts)
  expect((await read(page)).visits[0]!.attemptIds).toEqual(before.visits[0]!.attemptIds)

  await restoreTrainingWrites(page)
  await detail.getByRole('button', { name: 'Retry save' }).click()
  await expect(detail).toBeHidden()
  await expect(row).toHaveCount(0)
  await expect(toast).toContainText('Attempt deleted')
  expect((await read(page)).attempts).toHaveLength(0)
  expect((await read(page)).visits[0]!.attemptIds).toHaveLength(0)

  await rejectTrainingWrites(page)
  await toast.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByText('Training changes weren’t saved. Keep this page open.', { exact: true })).toBeVisible()
  await expect(row).toHaveCount(0)
  expect((await read(page)).attempts).toHaveLength(0)
  expect((await read(page)).visits[0]!.attemptIds).toHaveLength(0)
  await restoreTrainingWrites(page)
  await page.getByRole('button', { name: 'Retry save' }).click()
  await expect(row).toBeVisible()
  expect((await read(page)).attempts).toEqual(before.attempts)
  expect((await read(page)).visits[0]!.attemptIds).toEqual(before.visits[0]!.attemptIds)
})

test('keeps Last Result below the clock at 150% interface zoom', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page)
  await page.getByTestId('settings-button').click()
  await chooseTestOption(page, 'ui-zoom', '150')
  await page.getByTestId('settings-done').click()
  await begin(page)
  const surface = page.locator(TIMER)
  const before = await surface.boundingBox()
  await attempt(page)
  const result = page.getByTestId('training-last-result')
  await expect(result).toHaveCSS('position', 'relative')
  await expect.poll(() => surface.boundingBox()).toEqual(before)
  expect((await result.boundingBox())!.y).toBeGreaterThanOrEqual(before!.y + before!.height)
})

test('docks Last Result when a wide zoomed viewport has little vertical room', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await seed(page, await activeHistory('long-time', [612345], 'long-time-'))
  await resumeSession(page)
  const result = page.getByTestId('training-last-result')
  const digits = page.getByTestId('timer-display')
  for (const [width, height, zoom] of [[1440, 800, '125'], [1920, 900, '150']] as const) {
    await page.setViewportSize({ width, height })
    await page.getByTestId('settings-button').click()
    await chooseTestOption(page, 'ui-zoom', zoom)
    await page.getByTestId('settings-done').click()
    await expect(digits).toHaveText('10:12.34')
    await expect(result).toHaveCSS('position', 'relative')
    const clock = (await digits.boundingBox())!
    expect((await result.boundingBox())!.y).toBeGreaterThanOrEqual(clock.y + clock.height)
  }
})

test('reports a rejected preview write and leaves the checkbox and setup unchanged', async ({ page }) => {
  await seed(page); await begin(page)
  const preview = page.locator('.training-current-case')
  await expect(preview).toBeVisible()
  const settings = await openTrainingSettings(page)
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'cubelab:training-show-upcoming-case:v1') throw new DOMException('Synthetic quota failure', 'QuotaExceededError')
      original.call(this, key, value)
    }
  })
  const toggle = settings.getByLabel('Show upcoming case')
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(settings.getByRole('alert')).toContainText('Could not save the display preference.')
  await settings.getByTestId('settings-done').click()
  await expect(preview).toBeVisible()
})

for (const count of [200, 201]) {
  test(`keeps attempt order and access at the ${count}-row window boundary`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await seed(page, await activeHistory('threshold', Array.from({ length: count }, (_, index) => 2500 + index), 'threshold-'))
    await resumeSession(page)
    const list = page.getByTestId('attempt-history-list')
    await expect(list).toHaveAttribute('data-virtualized', String(count > 200))
    const newest = list.locator(`[data-history-id="threshold-${count - 1}"]`)
    await expect(newest).toHaveAttribute('aria-posinset', '1')
    await expect(newest).toContainText(`#${count}`)
    if (count > 200) await page.getByTestId('attempt-history-window-toggle').press('Enter')
    await expect(list.getByRole('listitem')).toHaveCount(count)
    const oldest = list.locator('[data-history-id="threshold-0"] .history-main')
    await oldest.press('Enter')
    await page.getByRole('menuitem', { name: 'Attempt details' }).press('Enter')
    const detail = page.getByRole('dialog', { name: 'Attempt details' })
    await expect(detail).toBeVisible()
    await detail.getByRole('button', { name: 'Close' }).click()
    await expect(oldest).toBeFocused()
  })
}

test('session report supports keyboard chart inspection at narrow widths', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await seed(page)
  await begin(page); await attempt(page); await attempt(page)
  await clickEnd(page)
  const report = page.getByRole('dialog', { name: 'OLL Execution' })
  const plot = report.getByRole('group', { name: /^Attempt order chart/ })
  await expect(report.getByText('Mean measured')).toBeVisible()
  await plot.focus()
  await plot.press('ArrowRight')
  await expect(report.getByTestId('analytics-chart-tooltip')).toContainText('Measured time')
  await plot.press('Enter')
  const detail = page.getByRole('dialog', { name: 'Attempt details' })
  await expect(detail.getByRole('button', { name: 'Delete attempt' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(plot).toBeFocused()
  expect(await report.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
  await report.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
})

test('archive filters survive read-only review and held deletion retries the exact session', async ({ page }) => {
  await seed(page)
  await page.getByLabel('Session name').fill('First OLL drill')
  await begin(page); await attempt(page); await endSession(page)
  await page.getByRole('button', { name: 'PLL', exact: true }).click()
  await page.getByLabel('Session name').fill('Keep PLL')
  await begin(page); await attempt(page); await endSession(page)
  const recent = page.getByRole('region', { name: 'Recent sessions' })
  await expect(recent.getByRole('listitem').first()).toContainText('Keep PLL')
  const hubReview = recent.getByRole('button', { name: 'Review Keep PLL' })
  await hubReview.click()
  await expect(page.getByRole('dialog', { name: 'Keep PLL' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(hubReview).toBeFocused()
  await page.getByRole('button', { name: 'View all practice history' }).click()
  const archive = page.getByRole('dialog', { name: 'Practice history' })
  await chooseOption(archive.getByLabel('Set'), 'OLL')
  await expect(archive.getByText('Keep PLL')).toHaveCount(0)
  const review = archive.getByRole('button', { name: 'Review First OLL drill' })
  await review.click()
  const report = page.getByRole('dialog', { name: 'First OLL drill' })
  await report.getByText('Visit attempts').click()
  await report.getByRole('button', { name: /OLL 2[67]/ }).click()
  await expect(page.getByRole('dialog', { name: 'Attempt details' }).getByRole('button', { name: 'Delete attempt' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(review).toBeFocused()
  await expect(archive.getByLabel('Set')).toHaveText('OLL')

  const before = await read(page)
  await archive.getByRole('button', { name: 'Delete First OLL drill' }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete First OLL drill?' })
  const submit = confirm.getByRole('button', { name: 'Delete session' })
  // A click alone never deletes: only a completed hold does.
  await submit.click()
  await expect(confirm).toBeVisible()
  await rejectTrainingWrites(page)
  await holdToConfirm(submit)
  await expect(archive.getByRole('button', { name: 'Retry save' })).toBeVisible()
  expect(await read(page)).toEqual(before)
  await restoreTrainingWrites(page)
  await archive.getByRole('button', { name: 'Retry save' }).click()
  await expect(archive.getByText('No sessions match these filters.')).toBeVisible()
  expect((await read(page)).visits).toEqual(before.visits.slice(1))
  expect((await read(page)).attempts).toEqual(before.attempts.slice(1))
  await chooseOption(archive.getByLabel('Set'), 'All sets')
  await expect(archive.getByText('Keep PLL')).toBeVisible()
})

test('Algorithms analytics keeps four categories separate and reflects archive deletion', async ({ page }) => {
  const active = await activeHistory('analytics-oll', [1200, 1800], 'analytics-oll-')
  const recorded = acknowledgeTrainingReport(finishTrainingVisit(active, 'analytics-oll', NOW + 10, 'manual'), 'analytics-oll', 'session')
  const archived = { ...recorded, visits: [...recorded.visits], attempts: [...recorded.attempts], recognitionCounts: { oll: 1, pll: 1 } }
  const now = Date.now()
  for (const [set, mode, raw] of [['pll', 'execution', 3500], ['oll', 'recognition', 4800], ['pll', 'recognition', 6200]] as const) {
    const category = `${set}:${mode}` as const
    const source = { ...setup(set, mode), generatedAt: now - 1000 }
    const attempt = createTrainingAttempt({
      id: category, visitId: category, setup: source, createdAt: now - 1000, rawMs: raw,
      calibration: mode === 'recognition' ? { ...calibrationFixture(set), measuredAt: now - 2000 } : null,
    })
    archived.attempts.push(attempt)
    archived.visits.push({ ...createTrainingVisit(category, now - 2000, category), endedAt: now,
      lifecycle: undefined, attemptIds: [attempt.id] })
  }
  await seed(page, archived)
  await page.getByRole('button', { name: 'Algorithms', exact: true }).click()
  const analytics = page.getByRole('main', { name: 'Algorithms' })
  await expect(analytics).toBeVisible()
  await chooseOption(analytics.getByLabel('Date range'), 'All dates')
  const count = analytics.getByTestId('algorithms-attempt-count')
  const set = analytics.getByTestId('training-set-select')
  const summary = analytics.getByRole('region', { name: 'Practice summary' })
  await expect(count).toHaveText('2')
  await expect(analytics.getByTestId('algorithms-progression').locator('svg')).toBeVisible()
  await expect(analytics.getByTestId('algorithms-volume').locator('svg')).toBeVisible()
  await set.click()
  await page.getByTestId('training-set-select-option-pll').click()
  await expect(summary).toContainText('3.50')
  await analytics.getByRole('button', { name: 'Recognition', exact: true }).click()
  await expect(summary).toContainText('6.20')
  await set.click()
  await page.getByTestId('training-set-select-option-oll').click()
  await expect(summary).toContainText('4.80')
  await analytics.getByRole('button', { name: 'Execution', exact: true }).click()
  await expect(summary).toContainText('1.50')

  const modes = page.getByRole('navigation', { name: 'Analytics views' })
  await modes.getByRole('button', { name: 'Solves', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
  await expect(page.getByText('0 matching solves')).toBeVisible()
  await chooseTestOption(page, 'analytics-event', '222')
  await modes.getByRole('button', { name: 'Algorithms', exact: true }).click()
  await expect(count).toHaveText('2')
  await modes.getByRole('button', { name: 'Solves', exact: true }).click()
  await expect(page.getByTestId('analytics-event')).toContainText('2×2')
  await modes.getByRole('button', { name: 'Algorithms', exact: true }).click()

  await analytics.getByRole('button', { name: 'Practice history' }).click()
  const archive = page.getByRole('dialog', { name: 'Practice history' })
  await expect(archive.getByLabel('Set')).toHaveText('OLL')
  await expect(archive.getByLabel('Practice type')).toHaveText('Execution')
  await expect(archive.getByLabel('Date range')).toHaveText('All dates')
  await archive.getByRole('button', { name: 'Delete Seeded OLL' }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete Seeded OLL?' })
  await holdToConfirm(confirm.getByRole('button', { name: 'Delete session' }))
  await expect(archive.getByRole('button', { name: 'Review Seeded OLL' })).toHaveCount(0)
  await archive.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(count).toHaveText('0')
  await set.click()
  await page.getByTestId('training-set-select-option-pll').click()
  await expect(count).toHaveText('1')
  await page.setViewportSize({ width: 320, height: 740 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await analytics.getByRole('button', { name: 'Start new session' }).click()
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
  expect((await read(page)).activeVisitId).toBeNull()
})
