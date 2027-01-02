import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  SESSIONS_STORAGE_KEY,
  SESSIONS_VERSION,
  SETTINGS_STORAGE_KEY,
  SETTINGS_STORAGE_VERSION,
  SOLVES_STORAGE_KEY,
  loadSessionsChecked,
  loadSettingsChecked,
  loadSolves,
  serializeSessionsData,
  type StorageLike,
} from './storage'
import { parseBackup, createBackup } from './backup'
import {
  LEGACY_SYNC_STORAGE_KEY,
  loadLocalDeletionsChecked,
  saveLocalDeletions,
} from './localDeletions'
import {
  TRAINING_STORAGE_KEY,
  deserializeTrainingData,
  loadTraining,
  serializeTrainingData,
} from './training/storage'
import {
  REPLACEMENT_STORAGE_KEY,
  loadReplacementJournal,
  recoverPendingReplacement,
} from './replacement'
import {
  MATCHES_STORAGE_KEY,
  parseMatchesData,
  serializeMatchesData,
} from './multiplayer/storage'

const FIXTURES = join(process.cwd(), 'tests/fixtures/storage')

function readText(name: string): string {
  return readFileSync(join(FIXTURES, name), 'utf8')
}

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  writes = 0
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.writes += 1
    this.values.set(key, value)
  }
  removeItem(key: string): void {
    this.writes += 1
    this.values.delete(key)
  }
  seed(key: string, value: string): void {
    this.values.set(key, value)
  }
}

describe('frozen sessions fixtures v1–v12', () => {
  for (let version = 1; version <= SESSIONS_VERSION; version += 1) {
    it(`round-trips v${version} without losing identities or solve fields`, () => {
      const raw = readText(`sessions-v${version}.json`)
      const fixture = JSON.parse(raw) as {
        activeSessionId: string
        sessions: Array<{
          id: string
          solves: Array<Record<string, unknown>>
          competitionFormat?: unknown
          unofficial?: boolean
          algHelper?: string
          kind?: unknown
          phases?: unknown
          fieldUpdates?: unknown
          preferences?: unknown
        }>
        sessionOrder?: { ids: string[] }
        sessionTransfers?: unknown[]
      }
      const storage = new MemoryStorage()
      storage.seed(SESSIONS_STORAGE_KEY, raw)
      const first = loadSessionsChecked(storage)
      expect(first.ok, `v${version}`).toBe(true)
      if (!first.ok) throw new Error(`sessions v${version} was rejected`)
      expect(first.sourceVersion).toBe(version)
      expect(first.raw).toBe(raw)
      expect(first.data.activeSessionId).toBe(fixture.activeSessionId)
      expect(first.data.sessions.map((session) => session.id)).toEqual(
        fixture.sessions.map((session) => session.id),
      )
      for (const [index, fixtureSession] of fixture.sessions.entries()) {
        const session = first.data.sessions[index]!
        expect(session.id).toBe(fixtureSession.id)
        expect(session.unofficial).toBe(fixtureSession.unofficial)
        expect(session.algHelper).toBe(fixtureSession.algHelper)
        expect(session.kind).toBe(fixtureSession.kind)
        expect(session.phases).toEqual(fixtureSession.phases)
        expect(session.solves.map((solve) => solve.id)).toEqual(
          fixtureSession.solves.map((solve) => solve.id),
        )
        for (const [solveIndex, fixtureSolve] of fixtureSession.solves.entries()) {
          const solve = session.solves[solveIndex]!
          expect(solve.id).toBe(fixtureSolve.id)
          expect(solve.rawMs).toBe(fixtureSolve.rawMs)
          expect(solve.penalty).toBe(fixtureSolve.penalty)
          expect(solve.inspectionPenalty).toBe(fixtureSolve.inspectionPenalty)
          expect(solve.scramble).toBe(fixtureSolve.scramble)
          expect(solve.comment).toBe(fixtureSolve.comment)
          expect(solve.createdAt).toBe(fixtureSolve.createdAt)
          expect(solve.event).toBe(fixtureSolve.event)
          expect(solve.roundId).toBe(fixtureSolve.roundId)
          expect(solve.roundIndex).toBe(fixtureSolve.roundIndex)
          expect(solve.phaseSplitsMs).toEqual(fixtureSolve.phaseSplitsMs)
          expect(solve.tags).toEqual(fixtureSolve.tags)
        }
      }
      if (fixture.sessionOrder) {
        expect(first.data.sessionOrder?.ids).toEqual(fixture.sessionOrder.ids)
      }
      if (fixture.sessionTransfers) {
        expect(first.data.sessionTransfers).toHaveLength(fixture.sessionTransfers.length)
      }

      // Migrate in memory, serialize and reload. Semantically significant
      // fields must survive the current-schema round trip.
      const candidate = serializeSessionsData(first.data)
      const reloadStorage = new MemoryStorage()
      reloadStorage.seed(SESSIONS_STORAGE_KEY, candidate)
      const second = loadSessionsChecked(reloadStorage)
      expect(second.ok).toBe(true)
      if (!second.ok) throw new Error(`sessions v${version} did not reload`)
      expect(second.data).toEqual(first.data)
      expect(serializeSessionsData(second.data)).toBe(candidate)
    })
  }
})

describe('frozen fixtures for events added within v7 and v8', () => {
  it.each([
    ['sessions-v8-practice.json', ['cubennn', 'r234', 'dmdso']],
    ['sessions-v7-fto.json', ['fto']],
    ['sessions-v7-bld-fm.json', ['333bf', '333fm', '444bf', '555bf', '333mbf']],
  ])('keeps events, scrambles and import sources of %s through storage and native backup', (file, events) => {
    const raw = readText(file)
    const fixture = JSON.parse(raw) as { sessions: Array<{ solves: unknown[] }> }
    const storage = new MemoryStorage()
    storage.seed(SESSIONS_STORAGE_KEY, raw)
    const loaded = loadSessionsChecked(storage)
    if (!loaded.ok) throw new Error(`${file} was rejected`)
    expect(loaded.data.sessions.map((session) => session.event)).toEqual(events)
    expect(loaded.data.sessions.map((session) => session.solves)).toEqual(
      fixture.sessions.map((session) => session.solves),
    )

    storage.seed(SESSIONS_STORAGE_KEY, serializeSessionsData(loaded.data))
    const reloaded = loadSessionsChecked(storage)
    expect(reloaded.ok && reloaded.data).toEqual(loaded.data)

    const settings = loadSettingsChecked(new MemoryStorage())
    if (!settings.ok) throw new Error('default settings were rejected')
    const backup = parseBackup(JSON.stringify(createBackup(loaded.data, settings.settings)))
    expect(backup.ok && backup.backup.sessions).toEqual(loaded.data)
  })
})

describe('frozen settings fixtures v1–v44', () => {
  for (let version = 1; version <= SETTINGS_STORAGE_VERSION; version += 1) {
    it(`round-trips v${version} with documented defaults`, () => {
      const raw = readText(`settings-v${version}.json`)
      const storage = new MemoryStorage()
      storage.seed(SETTINGS_STORAGE_KEY, raw)
      const first = loadSettingsChecked(storage)
      expect(first.ok, `v${version}`).toBe(true)
      if (!first.ok) throw new Error(`sessions v${version} was rejected`)
      expect(first.sourceVersion).toBe(version)
      expect(first.raw).toBe(raw)
      const fixture = JSON.parse(raw) as { settings: Record<string, unknown> }
      for (const [key, value] of Object.entries(fixture.settings)) {
        if (key === 'mergedWorkspace' || key === 'showTimerProgressBars' || key === 'practiceGoal') continue
        expect(first.settings).toHaveProperty(key)
        if (typeof value !== 'object' || value === null) {
          expect((first.settings as unknown as Record<string, unknown>)[key]).toEqual(value)
        }
      }
      expect(first.settings.fullscreenTimer).toBe(version < 14)
      expect(first.settings.showInspectionProgressBar).toBe(version < 15 || version >= 23)
      expect(first.settings.csTimerInspectionColors).toBe(version >= 23)
      expect(first.settings.csTimerInspectionCues).toBe(version >= 23)
      expect(first.settings.timerFont).toBe(version >= 23 ? 'segmented' : 'cubelab')
      expect(first.settings.showSolveDelta).toBe(version < 24)
      expect(first.settings.showTimerAo5).toBe(version < 25)
      expect(first.settings.showTimerAo12).toBe(true)
      expect(first.settings.timerAverageStyle).toBe(version >= 29 ? 'inline' : 'stacked')
      expect(first.settings.showTimerFooter).toBe(version < 30)
      expect(first.settings.timerTypeToComment).toBe(version >= 31)
      expect(first.settings.showConfirmTimeComment).toBe(version < 33)
      expect(first.settings.keyboardShortcuts).toBe(version < 34)
      expect(first.settings.inspectionVoice).toBe(version >= 34)
      expect(first.settings.skipBlindInspection).toBe(version >= 34)
      expect(first.settings.cubeColors).toEqual({
        U: version >= 35 ? '#222222' : null, D: null, F: null, B: null, R: null, L: version >= 35 ? '#ff66cc' : null,
      })
      expect(first.settings.blind).toEqual(version >= 36 ? fixture.settings.blind : null)
      expect(first.settings.blindTraining).toBe(version < 39)
      expect(first.settings.experimentalUiComponents).toBe(version >= 32)
      expect(first.settings.pbCard).toEqual({ enabled: version < 38, single: true, ao5: version < 38, ao12: true })
      expect(first.settings.pbCelebration).toEqual({ enabled: true, single: version < 38, ao5: true, ao12: true })
      expect(first.settings.showHoldProgressBar).toBe(version < 15)
      expect(first.settings.timerInputMode).toBe(version >= 16 ? 'both' : 'keyboard')
      expect(first.settings.solveEntryMode).toBe(version >= 26 ? 'typing' : 'timer')
      expect(first.settings.uiLanguage).toBe(version >= 40 ? 'fr-fr' : 'system')
      expect(first.settings.toolPanelOverlap).toBe(version >= 41)
      expect(first.settings.multiplayerStartKeys).toEqual(
        version >= 43 ? { left: 'KeyF', right: 'KeyJ' } : { left: 'ControlLeft', right: 'ControlRight' },
      )
      expect(first.settings.experimentalBackupMerge).toBe(version >= 44)
      expect(first.settings.practiceGoals).toEqual(version >= 42 ? fixture.settings.practiceGoals
        : version >= 37 ? [{ ...fixture.settings.practiceGoal as object, pinned: true }] : [])
      expect(first.settings.timerUpdateMode === 'none').toBe(version >= 28)
      expect(first.settings.useMilliseconds).toBe(version >= 17)
      expect(first.settings.csTimerStats).toBe(version >= 18)
      expect(first.settings.csTimerSolves).toBe(version >= 22 && version < 27)
      expect(first.settings.solvesView).toBe(version >= 27 ? 'averages' : 'list')
      expect(first.settings.csTimerSolveMenu).toBe(version >= 22)
      expect(first.settings.solvesAo5).toBe(version < 22)
      expect(first.settings.solvesAo12).toBe(version < 22)
      expect(first.settings.logoSessionSingle).toBe(version < 21)
      expect(first.settings.logoSinglePB).toBe(version < 21)
      expect(first.settings.logoSessionAverage).toBe(version < 21)
      expect(first.settings.logoAveragePB).toBe(version < 21)
      expect(first.settings.logoScrambleCopied).toBe(version < 21)
      expect(first.settings.timerLayout).toBe(
        version >= 20 ? 'cstimer' : version === 19 ? 'merged' : 'separate',
      )
      const candidate = JSON.stringify({
        version: SETTINGS_STORAGE_VERSION,
        settings: first.settings,
      })
      const reload = new MemoryStorage()
      reload.seed(SETTINGS_STORAGE_KEY, candidate)
      const second = loadSettingsChecked(reload)
      expect(second.ok).toBe(true)
      if (!second.ok) throw new Error(`settings v${version} did not reload`)
      expect(second.settings).toEqual(first.settings)
    })
  }
})

describe('Training, native backup, sync and journal fixtures', () => {
  it.each(['training-v1.json', 'training-v1-more-sets.json', 'training-v1-cross.json', 'training-v1-cross-hold.json', 'training-v1-vls.json', 'training-v1-1lll.json', 'training-v1-plus-two.json'])('round-trips %s and preserves permitted unknown additive fields', (name) => {
    const raw = readText(name)
    const data = deserializeTrainingData(raw)
    const serialized = serializeTrainingData(data)
    expect(deserializeTrainingData(serialized)).toEqual(data)

    const withExtension = {
      ...data,
      futureAdditiveField: { retained: true },
    }
    const extensionRaw = JSON.stringify(withExtension)
    const extended = deserializeTrainingData(extensionRaw)
    expect(serializeTrainingData(extended)).toContain('"futureAdditiveField"')
  })

  it('reloads a native backup v1 through its checked parser', () => {
    const result = parseBackup(readText('native-backup-v1.json'))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const backup = result.backup
    expect(backup.version).toBe(1)
    expect(backup.sessions.sessions[0]?.solves[0]).toMatchObject({
      id: 'solve-fixture',
      rawMs: 12_340,
    })
    const second = parseBackup(
      JSON.stringify(
        createBackup(
          backup.sessions,
          backup.settings,
          new Date(backup.exportedAt),
        ),
      ),
    )
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.backup.sessions).toEqual(backup.sessions)
    expect(second.backup.settings).toEqual(backup.settings)
  })

  it('reads device identity from a retired sync ledger without rewriting it', () => {
    const raw = readText('sync-v1.json')
    const storage = new MemoryStorage()
    storage.seed(LEGACY_SYNC_STORAGE_KEY, raw)
    const first = loadLocalDeletionsChecked(storage)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.data.deviceId).toBe('fixture-device')
    expect(saveLocalDeletions(first.data, storage)).toBe(true)
    expect(storage.getItem(LEGACY_SYNC_STORAGE_KEY)).toBe(raw)
    expect(loadLocalDeletionsChecked(storage).ok).toBe(true)
  })

  it('round-trips legacy solves and replacement journals', () => {
    const legacyStorage = new MemoryStorage()
    legacyStorage.seed(SOLVES_STORAGE_KEY, readText('legacy-solves-v1.json'))
    expect(loadSolves(legacyStorage)).toHaveLength(1)
    expect(loadSolves(legacyStorage)[0]?.id).toBe('solve-fixture')

    for (const [file, phase] of [
      ['replacement-prepared-v1.json', 'prepared'],
      ['replacement-committed-v1.json', 'committed'],
    ] as const) {
      const storage = new MemoryStorage()
      storage.seed(REPLACEMENT_STORAGE_KEY, readText(file))
      const loaded = loadReplacementJournal(storage)
      expect(loaded.status).toBe('ok')
      if (loaded.status === 'ok') expect(loaded.journal.phase).toBe(phase)
    }
  })
})

describe('corrupt and future fixtures never authorize destructive writes', () => {
  const cases = [
    ['sessions', SESSIONS_STORAGE_KEY, 'sessions-malformed.json', 'sessions-truncated.json', 'sessions-future.json'],
    ['settings', SETTINGS_STORAGE_KEY, 'settings-malformed.json', null, 'settings-future.json'],
    ['training', TRAINING_STORAGE_KEY, 'training-malformed.json', null, 'training-future.json'],
    ['deletions', LEGACY_SYNC_STORAGE_KEY, 'sync-malformed.json', null, 'sync-future.json'],
  ] as const

  for (const [name, key, malformed, truncated, future] of cases) {
    it(`${name} rejects malformed, truncated and future bytes with zero writes`, () => {
      for (const file of [malformed, truncated, future]) {
        if (!file) continue
        const raw = readText(file)
        const storage = new MemoryStorage()
        storage.seed(key, raw)
        if (name === 'sessions') expect(loadSessionsChecked(storage).ok).toBe(false)
        if (name === 'settings') expect(loadSettingsChecked(storage).ok).toBe(false)
        if (name === 'training') expect(loadTraining(storage).ok).toBe(false)
        if (name === 'deletions') {
          expect(loadLocalDeletionsChecked(storage).ok).toBe(false)
          expect(saveLocalDeletions({
            version: 1,
            deviceId: 'fixture-device',
            tombstones: [],
          }, storage)).toBe(false)
        }
        expect(storage.writes).toBe(0)
        expect(storage.getItem(key)).toBe(raw)
      }
    })
  }

  it('rejects malformed and future native backups before any data change', () => {
    for (const file of ['native-backup-malformed.json', 'native-backup-future.json']) {
      expect(parseBackup(readText(file)).ok).toBe(false)
    }
  })

  it('retains malformed replacement records and reports them', () => {
    for (const file of ['replacement-malformed.json', 'replacement-future.json']) {
      const raw = readText(file)
      const storage = new MemoryStorage()
      storage.seed(REPLACEMENT_STORAGE_KEY, raw)
      expect(loadReplacementJournal(storage).status).toBe('invalid')
      expect(recoverPendingReplacement(storage).status).toBe('invalid')
      expect(storage.writes).toBe(0)
      expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBe(raw)
    }
  })

  it('round-trips matches-v1 and rejects malformed and future match history fixtures', () => {
    const validRaw = readText('matches-v1.json')
    const parsed = parseMatchesData(JSON.parse(validRaw))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const serialized = serializeMatchesData(parsed.data)
    const reloaded = parseMatchesData(JSON.parse(serialized))
    expect(reloaded).toEqual(parsed)

    for (const file of ['matches-malformed.json', 'matches-future.json']) {
      const raw = readText(file)
      const storage = new MemoryStorage()
      storage.seed(MATCHES_STORAGE_KEY, raw)
      expect(parseMatchesData(JSON.parse(raw)).ok).toBe(false)
      expect(storage.writes).toBe(0)
      expect(storage.getItem(MATCHES_STORAGE_KEY)).toBe(raw)
    }
  })
})
