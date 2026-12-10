/**
 * One-off Chromium measurement of the integrated IndexedDB repository.
 * Requires the Vite dev server so the page can import the repository module.
 *
 *   BASE_URL=http://127.0.0.1:5173 node scripts/measure-repository-capacity.mjs
 */
import { chromium } from '@playwright/test'

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5173'
const sizes = (process.env.SIZES ?? '10000,100000,1000000')
  .split(',')
  .map((value) => Number(value))

const browser = await chromium.launch({
  args: ['--enable-precise-memory-info'],
})

const results = []
for (const solveCount of sizes) {
  const context = await browser.newContext()
  await context.addInitScript(() => {
    localStorage.setItem(
      'cubelab:onboarding:v1',
      JSON.stringify({ version: 1, decision: { status: 'completed', at: 1 } }),
    )
  })
  const page = await context.newPage()
  const startedNavigation = Date.now()
  await page.goto(base)
  await page.waitForSelector('.scramble-text', { timeout: 60_000 })
  const coldStartupMs = Date.now() - startedNavigation
  const measured = await page.evaluate(async (count) => {
    const authority = await import('/src/lib/repository/authority.ts')
    const backupApi = await import('/src/lib/fullBackup.ts')
    const training = await import('/src/lib/training/storage.ts')
    const repository = authority.getApplicationRepository()
    if (!repository) return { error: 'IndexedDB repository was not open' }
    const current = repository.getSessionsData()
    const session = current.sessions[0]
    if (!session) return { error: 'No session' }
    const template = session.solves[0] ?? {
      id: 'seed',
      event: '333',
      rawMs: 10_000,
      penalty: 'none',
      scramble: 'R U',
      comment: '',
      createdAt: 1_700_000_000_000,
    }
    const solves = new Array(count)
    for (let index = 0; index < count; index += 1) {
      solves[index] = {
        ...template,
        id: `bench-${index}`,
        rawMs: 8_000 + (index % 5_000),
        penalty: index % 50 === 0 ? 'dnf' : index % 17 === 0 ? '+2' : 'none',
        comment: index % 25 === 0 ? `note ${index}` : '',
        createdAt: 1_700_000_000_000 + index,
      }
    }
    const saveStarted = performance.now()
    let saved = false
    let saveError = null
    try {
      saved = await repository.saveSessions({
        ...current,
        sessions: current.sessions.map((item) =>
          item.id === session.id ? { ...item, solves } : item,
        ),
      })
    } catch (error) {
      saveError = error instanceof Error ? error.message : String(error)
    }
    const bulkSaveMs = performance.now() - saveStarted
    let phases = null
    if (saved) {
      const storage = await import('/src/lib/storage.ts')
      const currentNow = repository.getSessionsData()
      const activeNow = currentNow.sessions.find((item) => item.id === session.id)
      const appended = {
        ...currentNow,
        sessions: currentNow.sessions.map((item) =>
          item.id === session.id
            ? {
                ...item,
                updatedAt: Date.now(),
                solves: [
                  {
                    ...template,
                    id: 'phase-probe',
                    rawMs: 9000,
                    createdAt: Date.now(),
                  },
                  ...item.solves,
                ],
              }
            : item,
        ),
      }
      const serializeStarted = performance.now()
      const serialized = storage.serializeSessionsData(appended)
      const serializeMs = performance.now() - serializeStarted
      const parseStarted = performance.now()
      storage.parseSessionsData(JSON.parse(serialized))
      const parseMs = performance.now() - parseStarted
      phases = {
        serializeMs,
        parseMs,
        jsonBytes: serialized.length,
        unchangedSolveCount: activeNow?.solves.length ?? 0,
      }
    }
    const singleSamples = []
    if (saved) {
      for (let sample = 0; sample < 11; sample += 1) {
        const next = repository.getSessionsData()
        const active = next.sessions.find((item) => item.id === session.id)
        const started = performance.now()
        const ok = await repository.saveSessions({
          ...next,
          sessions: next.sessions.map((item) =>
            item.id === session.id
              ? {
                  ...item,
                  solves: [
                    {
                      ...template,
                      id: `tail-${sample}`,
                      rawMs: 9_000 + sample,
                      createdAt: Date.now(),
                    },
                    ...item.solves,
                  ],
                }
              : item,
          ),
        })
        singleSamples.push({ ok, ms: performance.now() - started, solves: active?.solves.length ?? 0 })
      }
    }
    let backup = null
    if (saved) {
      const committed = await repository.captureCommitted()
      if (!committed.ok) backup = { ok: false, error: committed.error }
      else {
        const started = performance.now()
        const sealed = await backupApi.sealFullBackup({
          ...committed.data,
          training: committed.data.training ?? training.createEmptyTrainingData(),
          deviceLabel: 'Benchmark',
        })
        if (!sealed.ok) {
          backup = { ok: false, error: sealed.error, ms: performance.now() - started }
        } else {
          const restoreStarted = performance.now()
          const restored = await repository.replacePortableData(
            {
              sessions: sealed.opened.sessions,
              settings: sealed.opened.settings,
              training: sealed.opened.training,
            },
            committed.revision,
          )
          backup = {
            ok: true,
            ms: performance.now() - started,
            encodedBytes: sealed.bytes.byteLength,
            solves: sealed.opened.counts.solves,
            restoreMs: performance.now() - restoreStarted,
            restoreOk: restored.ok,
            restoreError: restored.ok ? null : restored.error,
          }
        }
      }
    }
    const estimate = await navigator.storage?.estimate?.()
    const memory = performance.memory
    return {
      saved,
      saveError,
      bulkSaveMs,
      phases,
      singleSamples: singleSamples.slice(1),
      backup,
      storage: estimate
        ? { usage: estimate.usage ?? null, quota: estimate.quota ?? null }
        : null,
      heap: memory
        ? { used: memory.usedJSHeapSize, total: memory.totalJSHeapSize }
        : null,
    }
  }, solveCount)
  const reloadStarted = Date.now()
  await page.reload()
  await page.waitForSelector('.scramble-text', { timeout: 120_000 })
  const populatedStartupMs = Date.now() - reloadStarted
  results.push({ solveCount, coldStartupMs, populatedStartupMs, ...measured })
  console.log(JSON.stringify({ solveCount, coldStartupMs, populatedStartupMs, ...measured }))
  await context.close()
}

await browser.close()
console.log(JSON.stringify({ results }, null, 2))
