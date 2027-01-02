import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { createBackup } from '../src/lib/backup'
import { MATCHES_STORAGE_KEY, parseMatchesData } from '../src/lib/multiplayer/storage'
import type { MatchesData } from '../src/lib/multiplayer/types'
import {
  DEFAULT_SETTINGS,
  SESSIONS_STORAGE_KEY,
  SESSIONS_VERSION,
  SETTINGS_STORAGE_KEY,
  SETTINGS_STORAGE_VERSION,
} from '../src/lib/storage'
import { algorithmSnapshotFor } from '../src/lib/training/algorithmSelection'
import { builtInAlgorithmOf } from '../src/lib/training/catalog/trainingAlgorithms'
import {
  closedTrainingHistory,
  FIXTURE_CASE,
  NOW,
  setup as fixtureSetup,
} from '../src/lib/training/persistenceFixtures.test-support'
import {
  appendTrainingAttempt,
  createTrainingAttempt,
  finishTrainingVisit,
} from '../src/lib/training/records'
import { createEmptyTrainingData, TRAINING_STORAGE_KEY } from '../src/lib/training/storage'
import type { TrainingData } from '../src/lib/training/types'
import { acknowledgeTrainingReport, beginTrainingSession } from '../src/lib/training/visits'
import { readLiveRepository } from './liveRepository'

async function waitForApp(page: Page) {
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function openBackupPanel(page: Page, options: { enableMerge?: boolean } = {}) {
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await page.getByTestId('settings-category-data').click()
  if (options.enableMerge) {
    const toggle = settings.getByTestId('experimental-backup-merge')
    if (!(await toggle.isChecked())) await toggle.click()
    await expect(toggle).toBeChecked()
    await expect(settings.getByTestId('merge-backup')).toBeVisible()
  }
  return settings
}

async function readLiveMatches(page: Page): Promise<MatchesData | null> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('cubelab')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be opened.'))
    })
    const transaction = database.transaction(['meta', 'matches'], 'readonly')
    const read = <T>(store: string, key: IDBValidKey) =>
      new Promise<T>((resolve, reject) => {
        const request = transaction.objectStore(store).get(key)
        request.onsuccess = () => resolve(request.result as T)
        request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed.'))
      })
    try {
      const pointer = await read<{ format?: string; version?: number; active?: string } | undefined>(
        'meta',
        'generation',
      )
      const active =
        pointer &&
        pointer.format === 'cubelab-idb-generation' &&
        pointer.version === 1 &&
        typeof pointer.active === 'string'
          ? pointer.active
          : null
      const recordKey = active ? `g:${active}` : 'current'
      const record = await read<{ raw?: string } | MatchesData | undefined>('matches', recordKey)
      if (!record) return null
      if ('raw' in record && typeof record.raw === 'string') {
        return JSON.parse(record.raw) as MatchesData
      }
      return record as MatchesData
    } finally {
      database.close()
    }
  })
}

function makeExtraTraining(): TrainingData {
  const caseId = FIXTURE_CASE.oll
  const algorithm = algorithmSnapshotFor(builtInAlgorithmOf(caseId)!)
  const baseSetup = fixtureSetup('oll', 'execution')
  const attemptSetup = {
    ...baseSetup,
    generatedAt: NOW + 10_000,
    generatorAlgorithm: algorithm,
    generated: {
      ...baseSetup.generated,
      targetAlgorithmId: algorithm.id,
      targetAlgorithmNotation: algorithm.notation!,
    },
  }
  let data = beginTrainingSession(createEmptyTrainingData(), {
    id: 'merge-visit-extra',
    at: NOW + 10_000,
    categoryId: 'oll:execution',
    session: {
      version: 1,
      name: 'Merged Training Session',
      cases: [{ caseId, algorithm }],
    },
  })
  data = appendTrainingAttempt(
    data,
    createTrainingAttempt({
      id: 'merge-attempt-extra',
      setup: attemptSetup,
      visitId: 'merge-visit-extra',
      rawMs: 2_345,
      createdAt: NOW + 12_000,
    }),
  )
  data = finishTrainingVisit(data, 'merge-visit-extra', NOW + 13_000, 'manual')
  return acknowledgeTrainingReport(data, 'merge-visit-extra', 'session')
}

function loadFixtureMatches(): MatchesData {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), 'tests/fixtures/storage/matches-v1.json'), 'utf8'),
  )
  const parsed = parseMatchesData(raw)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.data
}

test('default restore replaces local data without merge UI or Drive auto-merge', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const sharedSolve = {
    id: 'default-shared',
    event: '333' as const,
    rawMs: 11_000,
    penalty: 'none' as const,
    scramble: "R U R'",
    comment: '',
    createdAt: NOW + 1_000,
  }
  const driveExtra = {
    id: 'default-drive-extra',
    event: '333' as const,
    rawMs: 12_500,
    penalty: 'none' as const,
    scramble: "F U F'",
    comment: '',
    createdAt: NOW + 2_000,
  }
  const localExtra = {
    id: 'default-local-extra',
    event: '333' as const,
    rawMs: 13_500,
    penalty: 'none' as const,
    scramble: "L U L'",
    comment: '',
    createdAt: NOW + 3_000,
  }

  await page.addInitScript(
    ({ sKey, sVal }) => {
      if (sessionStorage.getItem('default-replace-seeded')) return
      localStorage.setItem(sKey, sVal)
      sessionStorage.setItem('default-replace-seeded', 'true')
    },
    {
      sKey: SESSIONS_STORAGE_KEY,
      sVal: JSON.stringify({
        version: SESSIONS_VERSION,
        activeSessionId: 'main',
        sessions: [
          {
            id: 'main',
            name: 'Main',
            event: '333',
            createdAt: NOW,
            updatedAt: NOW + 2_000,
            solves: [driveExtra, sharedSolve],
          },
        ],
      }),
    },
  )

  await page.goto('/')
  await waitForApp(page)
  const settings = await openBackupPanel(page)
  await expect(settings.getByTestId('experimental-backup-merge')).not.toBeChecked()
  await expect(settings.getByTestId('merge-backup')).toHaveCount(0)

  await settings.getByTestId('drive-connect').click()
  await settings.getByTestId('drive-backup-now').click()
  await expect(settings.getByTestId('drive-backup-status')).toContainText('Backup saved', {
    timeout: 20_000,
  })

  // Replace local data with sharedSolve + localExtra and a custom holdDurationMs.
  const replacement = createBackup(
    {
      activeSessionId: 'main',
      sessions: [
        {
          id: 'main',
          name: 'Main',
          event: '333',
          createdAt: NOW,
          updatedAt: NOW + 3_000,
          solves: [localExtra, sharedSolve],
        },
      ],
    },
    { ...DEFAULT_SETTINGS, holdDurationMs: 650 },
    new Date(NOW + 10_000),
  )
  const picker = page.waitForEvent('filechooser')
  await settings.getByTestId('import-backup').click()
  await (await picker).setFiles({
    name: 'diverged-local-replace.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(replacement)),
  })
  const replaceConfirm = page.getByRole('dialog', { name: 'Replace local sessions?' })
  await expect(replaceConfirm).toBeVisible()
  await expect(replaceConfirm.getByTestId('import-mode-choices')).toHaveCount(0)
  await replaceConfirm.getByRole('button', { name: 'Import backup' }).click()
  await expect(page.getByRole('status')).toContainText('Backup imported')

  // Restoring the overlapping Drive backup replaces local-only solves and settings without merging.
  const again = await openBackupPanel(page)
  await again.getByTestId('drive-restore-latest').click()
  const restoreDialog = page.getByRole('dialog', { name: 'Restore backup?' })
  await expect(restoreDialog).not.toContainText('merges them without duplicating solves')
  await restoreDialog.getByRole('button', { name: 'Restore backup' }).click()
  await expect(again.getByTestId('drive-backup-status')).toContainText('Backup restored.')

  await page.reload()
  await waitForApp(page)
  const repo = await readLiveRepository(page)
  const ids = (repo.sessions!.sessions[0]!.solves as Array<{ id: string }>).map((s) => s.id).sort()
  expect(ids).toEqual(['default-drive-extra', 'default-shared'])
  expect(repo.settings!.settings.holdDurationMs).toBe(DEFAULT_SETTINGS.holdDurationMs)
  expect(repo.settings!.settings.experimentalBackupMerge).toBe(false)
})

test('Merge from file combines solves, Training, and matches without duplicates and keeps local settings', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const localTraining = closedTrainingHistory('oll')
  const matchesFixture = loadFixtureMatches()
  const baseMatch = matchesFixture.matches[0]!
  const extraMatch = {
    ...baseMatch,
    id: 'match-merge-extra',
    createdAt: baseMatch.createdAt + 10_000,
    updatedAt: baseMatch.updatedAt + 10_000,
  }

  const localSessions = {
    activeSessionId: 'main',
    sessions: [
      {
        id: 'main',
        name: 'Main',
        event: '333' as const,
        createdAt: NOW,
        updatedAt: NOW + 5_000,
        solves: [
          {
            id: 'shared-id',
            event: '333' as const,
            rawMs: 11_111,
            penalty: 'none' as const,
            scramble: "R U R' U'",
            comment: 'shared solve',
            createdAt: NOW + 1_000,
          },
          {
            id: 'content-local',
            event: '333' as const,
            rawMs: 12_222,
            penalty: 'none' as const,
            scramble: "F U R U' R' F'",
            comment: '',
            createdAt: NOW + 2_000,
          },
          {
            id: 'local-only',
            event: '333' as const,
            rawMs: 13_333,
            penalty: 'none' as const,
            scramble: "L U' L'",
            comment: 'local only',
            createdAt: NOW + 3_000,
          },
        ],
      },
    ],
  }

  const localSettings = { ...DEFAULT_SETTINGS, holdDurationMs: 420 }
  await page.addInitScript(
    ({ sKey, sVal, stKey, stVal, tKey, tVal, mKey, mVal }) => {
      if (sessionStorage.getItem('merge-seeded')) return
      localStorage.setItem(sKey, sVal)
      localStorage.setItem(stKey, stVal)
      localStorage.setItem(tKey, tVal)
      localStorage.setItem(mKey, mVal)
      sessionStorage.setItem('merge-seeded', 'true')
    },
    {
      sKey: SESSIONS_STORAGE_KEY,
      sVal: JSON.stringify({ version: SESSIONS_VERSION, ...localSessions }),
      stKey: SETTINGS_STORAGE_KEY,
      stVal: JSON.stringify({ version: SETTINGS_STORAGE_VERSION, settings: localSettings }),
      tKey: TRAINING_STORAGE_KEY,
      tVal: JSON.stringify(localTraining),
      mKey: MATCHES_STORAGE_KEY,
      mVal: JSON.stringify(matchesFixture),
    },
  )

  await page.goto('/')
  await waitForApp(page)

  const extraTraining = makeExtraTraining()
  const incomingBackup = createBackup(
    {
      activeSessionId: 'main',
      sessions: [
        {
          id: 'main',
          name: 'Main',
          event: '333',
          createdAt: NOW,
          updatedAt: NOW + 9_000,
          solves: [
            {
              id: 'shared-id',
              event: '333',
              rawMs: 11_111,
              penalty: 'none',
              scramble: "R U R' U'",
              comment: 'shared solve',
              createdAt: NOW + 1_000,
            },
            {
              // Different ID, identical content key -> deduplicated!
              id: 'content-remote-dup',
              event: '333',
              rawMs: 12_222,
              penalty: 'none',
              scramble: "F U R U' R' F'",
              comment: '',
              createdAt: NOW + 2_000,
            },
            {
              id: 'incoming-only',
              event: '333',
              rawMs: 14_444,
              penalty: 'none',
              scramble: "U R U' R'",
              comment: 'incoming only',
              createdAt: NOW + 4_000,
            },
          ],
        },
      ],
    },
    { ...DEFAULT_SETTINGS, holdDurationMs: 999 },
    new Date(NOW + 20_000),
    {
      ...localTraining,
      attempts: [...localTraining.attempts, ...extraTraining.attempts],
      visits: [...localTraining.visits, ...extraTraining.visits],
    },
    {
      version: 1,
      matches: [baseMatch, extraMatch],
      draft: null,
    },
  )

  const settings = await openBackupPanel(page, { enableMerge: true })
  const picker = page.waitForEvent('filechooser')
  await settings.getByTestId('merge-backup').click()
  await (await picker).setFiles({
    name: 'merge-incoming.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incomingBackup)),
  })

  const confirm = page.getByRole('dialog', { name: 'Merge backup into your data?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByTestId('import-mode-merge')).toBeChecked()
  const summary = confirm.getByTestId('merge-preview-summary')
  await expect(summary).toContainText('1 solve added')
  await expect(summary).toContainText('2 duplicate solves skipped')
  await expect(summary).toContainText('Training: 1 attempt, 1 visit')
  await expect(summary).toContainText('Matches: 1 added')

  await confirm.getByRole('button', { name: 'Merge backup' }).click()
  await expect(page.getByRole('status')).toContainText('Backup merged: 1 solve added')

  await page.reload()
  await waitForApp(page)
  const repo = await readLiveRepository(page)
  const solveIds = (repo.sessions!.sessions[0]!.solves as Array<{ id: string }>).map((s) => s.id)
  expect(solveIds.sort()).toEqual(['content-local', 'incoming-only', 'local-only', 'shared-id'])
  expect(repo.settings!.settings.holdDurationMs).toBe(420)
  expect(repo.settings!.settings.experimentalBackupMerge).toBe(true)
  const training = repo.trainingRaw ? (JSON.parse(repo.trainingRaw) as TrainingData) : null
  expect(training?.attempts.map((a) => a.id).sort()).toEqual(['fixture-attempt', 'merge-attempt-extra'])
  const matches = await readLiveMatches(page)
  expect(matches?.matches.map((m) => m.id).sort()).toEqual([baseMatch.id, extraMatch.id].sort())
})

test('Merge from file skips locally deleted solves by default and includes them when opted in', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const localSessions = {
    activeSessionId: 'main',
    sessions: [
      {
        id: 'main',
        name: 'Main',
        event: '333' as const,
        createdAt: NOW,
        updatedAt: NOW + 1_000,
        solves: [
          {
            id: 'kept-solve',
            event: '333' as const,
            rawMs: 10_000,
            penalty: 'none' as const,
            scramble: 'R U',
            comment: '',
            createdAt: NOW + 1_000,
          },
        ],
      },
    ],
  }
  const tombstones = {
    version: 1,
    deviceId: 'dev-e2e',
    tombstones: [
      {
        kind: 'solve',
        id: 'deleted-solve',
        sessionId: 'main',
        deletedAt: NOW + 5_000,
        deletedByDeviceId: 'dev-e2e',
      },
    ],
  }
  await page.addInitScript(
    ({ sKey, sVal, dKey, dVal }) => {
      if (sessionStorage.getItem('merge-del-seeded')) return
      localStorage.setItem(sKey, sVal)
      localStorage.setItem(dKey, dVal)
      sessionStorage.setItem('merge-del-seeded', 'true')
    },
    {
      sKey: SESSIONS_STORAGE_KEY,
      sVal: JSON.stringify({ version: SESSIONS_VERSION, ...localSessions }),
      dKey: 'cubelab:local-deletions:v1',
      dVal: JSON.stringify(tombstones),
    },
  )

  await page.goto('/')
  await waitForApp(page)

  const incoming = createBackup(
    {
      activeSessionId: 'main',
      sessions: [
        {
          id: 'main',
          name: 'Main',
          event: '333',
          createdAt: NOW,
          updatedAt: NOW + 2_000,
          solves: [
            ...localSessions.sessions[0]!.solves,
            {
              id: 'deleted-solve',
              event: '333',
              rawMs: 15_000,
              penalty: 'none',
              scramble: "F R'",
              comment: '',
              createdAt: NOW + 2_000,
            },
          ],
        },
      ],
    },
    DEFAULT_SETTINGS,
    new Date(NOW + 10_000),
  )

  const settings = await openBackupPanel(page, { enableMerge: true })
  const picker = page.waitForEvent('filechooser')
  await settings.getByTestId('merge-backup').click()
  await (await picker).setFiles({
    name: 'with-deleted.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incoming)),
  })

  const confirm = page.getByRole('dialog', { name: 'Merge backup into your data?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByTestId('merge-preview-summary')).toContainText('0 solves added')
  const includeDeleted = confirm.getByTestId('merge-include-deleted')
  await expect(includeDeleted).toBeVisible()
  await expect(includeDeleted).not.toBeChecked()

  await includeDeleted.check()
  await expect(confirm.getByTestId('merge-preview-summary')).toContainText('1 solve added')
  await confirm.getByRole('button', { name: 'Merge backup' }).click()
  await expect(page.getByRole('status')).toContainText('Backup merged: 1 solve added')

  const repo = await readLiveRepository(page)
  const ids = (repo.sessions!.sessions[0]!.solves as Array<{ id: string }>).map((s) => s.id).sort()
  expect(ids).toEqual(['deleted-solve', 'kept-solve'])
})

test('mock Drive restore merges overlapping backup with additional solves and keeps local-only solves', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const sharedSolve = {
    id: 'drive-shared',
    event: '333' as const,
    rawMs: 11_000,
    penalty: 'none' as const,
    scramble: "R U R'",
    comment: '',
    createdAt: NOW + 1_000,
  }
  const driveExtra = {
    id: 'drive-extra',
    event: '333' as const,
    rawMs: 12_500,
    penalty: 'none' as const,
    scramble: "F U F'",
    comment: '',
    createdAt: NOW + 2_000,
  }
  const localExtra = {
    id: 'local-extra',
    event: '333' as const,
    rawMs: 13_500,
    penalty: 'none' as const,
    scramble: "L U L'",
    comment: '',
    createdAt: NOW + 3_000,
  }

  await page.addInitScript(
    ({ sKey, sVal }) => {
      if (sessionStorage.getItem('drive-merge-seeded')) return
      localStorage.setItem(sKey, sVal)
      sessionStorage.setItem('drive-merge-seeded', 'true')
    },
    {
      sKey: SESSIONS_STORAGE_KEY,
      sVal: JSON.stringify({
        version: SESSIONS_VERSION,
        activeSessionId: 'main',
        sessions: [
          {
            id: 'main',
            name: 'Main',
            event: '333',
            createdAt: NOW,
            updatedAt: NOW + 2_000,
            solves: [driveExtra, sharedSolve],
          },
        ],
      }),
    },
  )

  await page.goto('/')
  await waitForApp(page)
  const drive = await openBackupPanel(page, { enableMerge: true })
  await drive.getByTestId('drive-connect').click()
  await drive.getByTestId('drive-backup-now').click()
  await expect(drive.getByTestId('drive-backup-status')).toContainText('Backup saved', {
    timeout: 20_000,
  })
  await expect(drive.getByTestId('drive-latest')).toContainText('2 solves')

  // Replace local data with sharedSolve + localExtra and a custom holdDurationMs.
  const replacement = createBackup(
    {
      activeSessionId: 'main',
      sessions: [
        {
          id: 'main',
          name: 'Main',
          event: '333',
          createdAt: NOW,
          updatedAt: NOW + 3_000,
          solves: [localExtra, sharedSolve],
        },
      ],
    },
    { ...DEFAULT_SETTINGS, holdDurationMs: 650, experimentalBackupMerge: true },
    new Date(NOW + 10_000),
  )
  const picker = page.waitForEvent('filechooser')
  await drive.getByTestId('import-backup').click()
  await (await picker).setFiles({
    name: 'diverged-local.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(replacement)),
  })
  const replaceConfirm = page.getByRole('dialog', { name: 'Replace local sessions?' })
  await expect(replaceConfirm).toBeVisible()
  await replaceConfirm.getByRole('button', { name: 'Import backup' }).click()
  await expect(page.getByRole('status')).toContainText('Backup imported')

  // Now reopen Data panel and restore the Drive backup (shared + driveExtra).
  const again = await openBackupPanel(page)
  await expect(again.getByTestId('experimental-backup-merge')).toBeChecked()
  await again.getByTestId('drive-restore-latest').click()
  const restoreDialog = page.getByRole('dialog', { name: 'Restore backup?' })
  await expect(restoreDialog).toContainText('merges them without duplicating solves')
  await restoreDialog.getByRole('button', { name: 'Restore backup' }).click()
  await expect(again.getByTestId('drive-backup-status')).toContainText('Backup merged: 1 solve added')

  await page.reload()
  await waitForApp(page)
  const repo = await readLiveRepository(page)
  const ids = (repo.sessions!.sessions[0]!.solves as Array<{ id: string }>).map((s) => s.id).sort()
  expect(ids).toEqual(['drive-extra', 'drive-shared', 'local-extra'])
  expect(repo.settings!.settings.holdDurationMs).toBe(650)
})
