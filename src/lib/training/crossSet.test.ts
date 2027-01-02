import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyOwnCubeColors } from '../cubeColors'
import { trainingChanges } from '../repository/tabChanges'
import { generateScramble } from '../scramble'
import { createTrainingBackupSection, parseTrainingBackupSection } from './backupSection'
import { crossBottom, crossCaseId, crossFaces } from './catalog/crossCases'
import { trainingCase, trainingCasesOf } from './catalog/trainingCases'
import { TrainingController } from './controller'
import { trainingCategoryLabel, trainingCategoryName, trainingSessionDetail } from './names'
import { NOW } from './persistenceFixtures.test-support'
import { correctTrainingResult } from './records'
import { calculateTrainingReport } from './reports'
import { trainingAttemptMs } from './results'
import { trainingSetPreferences, withSetPreferences } from './setPreferences'
import { createEmptyTrainingData, deserializeTrainingData, loadTraining, serializeTrainingData, TRAINING_STORAGE_KEY } from './storage'

vi.mock('../scramble', async (original) => ({ ...await original<typeof import('../scramble')>(), generateScramble: vi.fn() }))
const scramble = vi.mocked(generateScramble)

const PATH = 'tests/fixtures/storage/training-v1-cross.json'
/** Recorded since a single color is held on the bottom to scramble. */
const HOLD_PATH = 'tests/fixtures/storage/training-v1-cross-hold.json'
const SCRAMBLES = [
  "D' R2 F2 U' L2 D2 B2 U' R2 U2 F' L D' B U2 R' F D2 L'",
  "R2 B2 U L2 U' F2 D' L2 U B2 R U' F' L' D2 B R2 U' F",
  "F2 L2 D B2 D' R2 U2 F2 U L2 B' D R' U2 F L' B2 D' R",
]
const NO_COLORS = { U: null, D: null, F: null, B: null, R: null, L: null }

function memory(raw?: string) {
  const values = new Map(raw === undefined ? [] : [[TRAINING_STORAGE_KEY, raw]])
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: vi.fn((key: string, value: string) => { values.set(key, value) }) }
}

/** A cross session as the app records it: the real controller and setup code, with known scrambles. */
async function practice(caseId: 'cross:u' | 'cross:ud' = 'cross:ud', storage = memory()) {
  scramble.mockReset()
  for (const text of [...SCRAMBLES, SCRAMBLES[0]!]) scramble.mockResolvedValueOnce(text)
  let now = NOW
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  let id = 0
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`)
  const controller = new TrainingController({ storage, now: () => now })
  await controller.beginSession({ name: '', categoryId: 'cross:execution', caseIds: [caseId] })
  for (const rawMs of [2345.6, 1987.1, 3120.4]) {
    await vi.waitFor(() => expect(controller.getSnapshot().setup).not.toBeNull())
    expect(controller.beginAttempt()).toBe(true)
    now += 5000
    controller.completeAttempt(rawMs)
    now += 1000
  }
  controller.correctResult(controller.getSnapshot().data!.attempts[2]!.id, 'dnf')
  return { controller, storage, end() {
    now += 1000
    controller.endSession()
    const visitId = controller.getSnapshot().data!.visits[0]!.id
    controller.closeSessionReport(visitId)
    return visitId
  } }
}

afterEach(() => { vi.restoreAllMocks(); applyOwnCubeColors(NO_COLORS) })

describe('cross colors', () => {
  it('has one case for every choice of colors', () => {
    expect(trainingCasesOf('cross')).toHaveLength(63)
    expect(crossCaseId(['D', 'U'])).toBe('cross:ud')
    expect(crossFaces(['cross:ud'])).toEqual(['U', 'D'])
    expect(crossFaces(['cross:u', 'cross:rb'])).toEqual(['U', 'R', 'B'])
    for (const unknown of ['cross:', 'cross:du', 'cross:uu', 'cross:x']) expect(trainingCase(unknown)).toBeUndefined()
  })

  it('names the colors, and follows the person\'s own', () => {
    const name = (id: string) => trainingCase(id)!.name
    expect(name('cross:u')).toBe('White cross')
    expect(name('cross:ud')).toBe('White or yellow cross')
    expect(name('cross:ufd')).toBe('White, green or yellow cross')
    expect(name('cross:ulfrbd')).toBe('Any color cross')
    applyOwnCubeColors({ ...NO_COLORS, U: '#123456' })
    expect(name('cross:ud')).toBe('Up or yellow cross')
  })

  it('calls the set Cross everywhere', () => {
    expect(trainingCategoryName('cross:execution')).toBe('Cross')
    expect(trainingCategoryLabel('cross:execution')).toBe('Cross')
    expect(trainingSessionDetail('cross:execution', { cases: [{ caseId: 'cross:u', algorithm: null }] })).toBe('White cross')
  })
})

describe('a cross session', () => {
  it('needs no goal, starts on white and reports its attempts', async () => {
    expect(trainingSetPreferences(createEmptyTrainingData().preferences, 'cross').enabledCaseIds).toEqual(['cross:u'])
    const { controller, end } = await practice()
    expect(scramble).toHaveBeenCalledWith('333')
    const visitId = end()
    const data = controller.getSnapshot().data!
    expect(data.visits[0]!.session).toEqual({ version: 1, name: 'Cross', cases: [{ caseId: 'cross:ud', algorithm: null }] })
    expect(data.attempts.map(attempt => attempt.setup.generated.scramble)).toEqual(SCRAMBLES)
    const report = calculateTrainingReport(data, visitId)
    expect(report.categories![0]!.statistics).toMatchObject({ recordedAttempts: 3, successfulAttempts: 2 })
  })

  it('offers another try when no usable scramble arrives, and saves nothing', async () => {
    for (const bad of [Promise.reject(new Error('offline')), Promise.resolve('Rw U')]) {
      scramble.mockReset().mockReturnValueOnce(bad)
      const controller = new TrainingController({ storage: memory(), now: () => NOW })
      await controller.beginSession({ name: '', categoryId: 'cross:execution', caseIds: ['cross:u'] })
      await vi.waitFor(() => expect(controller.getSnapshot().error).toBe('Could not prepare a setup. Try again.'))
      expect(controller.beginAttempt()).toBe(false)
      expect(controller.getSnapshot().data!.attempts).toEqual([])
    }
  })
})

describe('stored cross data', () => {
  it('is what the app records today, and matches the frozen history', async () => {
    const { storage, end } = await practice('cross:u')
    end()
    const raw = storage.values.get(TRAINING_STORAGE_KEY)!
    // Only ever written once, when the format was new.
    if (!existsSync(HOLD_PATH)) writeFileSync(HOLD_PATH, `${JSON.stringify(JSON.parse(raw), null, 2)}\n`)
    expect(JSON.parse(raw)).toEqual(JSON.parse(readFileSync(HOLD_PATH, 'utf8')))
  })

  it.each([[PATH, null], [HOLD_PATH, 'U']])('reads %s unchanged with its hold, and carries it through a backup', (path, bottom) => {
    const fixture = readFileSync(path, 'utf8')
    const data = deserializeTrainingData(fixture)
    expect(JSON.parse(serializeTrainingData(data))).toEqual(JSON.parse(fixture))
    const parsed = parseTrainingBackupSection(JSON.parse(JSON.stringify(createTrainingBackupSection(data))))
    expect(parsed.ok && parsed.section.data).toEqual(data)
    expect(data.attempts.map(attempt => crossBottom(attempt.setup))).toEqual([bottom, bottom, bottom])
  })

  const algorithm = { id: 'x', revision: 1, notation: 'R U' }
  const broken: [string, (data: ReturnType<typeof JSON.parse>) => void][] = [
    ['an unknown color', data => { data.preferences.sets.cross.enabledCaseIds = ['cross:x'] }],
    ['colors in another order', data => { data.attempts[0].caseId = data.attempts[0].setup.generated.caseId = 'cross:du' }],
    ['an algorithm for the setup', data => { data.attempts[0].setup.generatorAlgorithm = algorithm }],
    ['an algorithm for the session', data => { data.visits[0].session.cases[0].algorithm = algorithm }],
    ['a preferred algorithm', data => { data.preferences.preferredAlgorithms = [{ caseId: 'cross:u', algorithm }] }],
    ['a recognition attempt', data => { data.attempts[0].mode = 'recognition' }],
    ['a precursor', data => { data.attempts[0].setup.generated.precursor = 'R' }],
    ['a scramble with other moves', data => { data.attempts[0].setup.generated.scramble = 'Rw U' }],
    ['an empty scramble', data => { data.attempts[0].setup.generated.scramble = '' }],
    ['algorithm tracking', data => { delete data.attempts[0].algorithmTracking }],
    ['a color the session did not have', data => { data.attempts[0].caseId = data.attempts[0].setup.generated.caseId = 'cross:u' }],
  ]
  it.each(broken)('refuses %s and keeps the bytes', (_name, damage) => {
    const data = JSON.parse(readFileSync(PATH, 'utf8'))
    damage(data)
    const raw = JSON.stringify(data)
    const storage = memory(raw)
    expect(loadTraining(storage)).toMatchObject({ ok: false })
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(storage.values.get(TRAINING_STORAGE_KEY)).toBe(raw)
  })

  it('still refuses a missing algorithm in every other set', () => {
    const data = JSON.parse(readFileSync('tests/fixtures/storage/training-v1-more-sets.json', 'utf8'))
    data.attempts[0].setup.generatorAlgorithm = null
    expect(loadTraining(memory(JSON.stringify(data)))).toMatchObject({ ok: false })
  })

  it('records the +2 or DNF that inspection gave', async () => {
    const { controller, storage, end } = await practice()
    for (const penalty of ['+2', 'dnf'] as const) {
      await vi.waitFor(() => expect(controller.getSnapshot().setup).not.toBeNull())
      scramble.mockResolvedValueOnce(SCRAMBLES[1]!)
      expect(controller.beginAttempt()).toBe(true)
      controller.completeAttempt(1500, penalty, penalty)
    }
    end()
    const saved = deserializeTrainingData(storage.values.get(TRAINING_STORAGE_KEY)!)
    const recorded = saved.attempts.slice(-2)
    expect(recorded.map(({ rawMs, result, inspectionPenalty }) => ({ rawMs, result, inspectionPenalty }))).toEqual([
      { rawMs: 1500, result: { status: 'valid', penalty: '+2' }, inspectionPenalty: '+2' },
      { rawMs: 1500, result: { status: 'valid', penalty: 'dnf' }, inspectionPenalty: 'dnf' },
    ])
    expect(trainingAttemptMs(recorded[0]!)).toBe(3500)
    // Inspection-applied penalties cannot be changed.
    expect(() => correctTrainingResult(recorded[0]!, 'none', recorded[0]!.createdAt)).toThrow('Inspection penalty cannot be changed')
    expect(controller.correctResult(recorded[0]!.id, 'none')).toBe(false)
    const parsed = parseTrainingBackupSection(JSON.parse(JSON.stringify(createTrainingBackupSection(saved))))
    expect(parsed.ok && parsed.section.data).toEqual(saved)
  })

  it('replaces a setup whose inspection was cancelled', async () => {
    const { controller } = await practice()
    await vi.waitFor(() => expect(controller.getSnapshot().setup).not.toBeNull())
    const seen = controller.getSnapshot().setup!.generated.scramble
    scramble.mockResolvedValueOnce(SCRAMBLES[1]!)
    controller.setTimerActive(true)
    controller.cancelInspection()
    await vi.waitFor(() => expect(controller.getSnapshot().setup?.generated.scramble).toBe(SCRAMBLES[1]))
    expect(seen).not.toBe(SCRAMBLES[1])
    expect(controller.getSnapshot().data!.attempts).toHaveLength(3)
  })

  it('merges a color choice with an attempt from another tab', () => {
    const base = deserializeTrainingData(readFileSync(PATH, 'utf8'))
    const mine = { ...base, preferences: withSetPreferences(base.preferences, 'cross', { enabledCaseIds: ['cross:d'] }) }
    const theirs = { ...base, preferences: withSetPreferences(base.preferences, 'oll', { difficultCaseIds: ['oll:27'] }) }
    const merged = trainingChanges(base, mine, theirs)
    expect(merged.preferences.sets.cross!.enabledCaseIds).toEqual(['cross:d'])
    expect(merged.preferences.sets.oll.difficultCaseIds).toEqual(['oll:27'])
    expect(() => deserializeTrainingData(serializeTrainingData(merged))).not.toThrow()
  })
})
