import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  FULL_BACKUP_FORMAT,
  FULL_BACKUP_KEEP,
  FULL_BACKUP_VERSION,
  backupIdFromFileName,
  fullBackupFileName,
  isFullBackupFileName,
  parseFullBackup,
  sealFullBackup,
  sha256Hex,
  selectFullBackupDeletions,
  sortFullBackups,
  type ListedFullBackup,
  MAX_BACKUP_NAME_LENGTH,
  sanitizeBackupName,
} from './fullBackup'
import { gunzipBytes } from './portableBackup'
import { canonicalJson } from './repository/blocks'
import { createMemoryIdb } from './repository/memoryIdb'
import {
  getApplicationRepository,
  installApplicationRepository,
} from './repository/authority'
import { migrateLocalStorageInto, openLocalRepository } from './repository/repository'
import { SESSIONS_STORAGE_KEY, SETTINGS_STORAGE_KEY, type StorageLike } from './storage'
import { TRAINING_STORAGE_KEY } from './training/storage'
import { emptyPresentation } from './presentationBackup'

const FIXTURES = join(process.cwd(), 'tests/fixtures/storage')

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  constructor(seed: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(seed)) this.values.set(key, value)
  }
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
  removeItem(key: string): void {
    this.values.delete(key)
  }
}

async function sealedFixture(sessionFile = 'sessions-v12.json') {
  const idb = createMemoryIdb()
  const storage = new MemoryStorage({
    [SESSIONS_STORAGE_KEY]: readFileSync(join(FIXTURES, sessionFile), 'utf8'),
    [SETTINGS_STORAGE_KEY]: readFileSync(join(FIXTURES, 'settings-v38.json'), 'utf8'),
    [TRAINING_STORAGE_KEY]: readFileSync(join(FIXTURES, 'training-v1.json'), 'utf8'),
  })
  const opened = await openLocalRepository(idb)
  if (opened.status !== 'needs-migration') throw new Error('expected migration')
  const migrated = await migrateLocalStorageInto(opened.database, storage)
  if (!migrated.ok) throw new Error(migrated.message)
  const repository = getApplicationRepository()
  if (!repository) throw new Error('missing repository')
  const captured = await repository.captureCommitted()
  if (!captured.ok) throw new Error(captured.error)
  installApplicationRepository(null)
  return sealFullBackup({ ...captured.data, deviceLabel: 'Browser abcd', id: crypto.randomUUID() })
}

function listed(id: string, createdTime: string, fileId = id): ListedFullBackup {
  return {
    fileId,
    name: fullBackupFileName(id),
    createdTime,
    byteSize: 10,
    backupId: id,
    deviceLabel: 'Browser abcd',
    sessions: 1,
    solves: 1,
    trainingAttempts: 0,
    matches: 0,
    sha256: 'a'.repeat(64),
  }
}

describe('complete backup format', () => {
  it('matches the frozen v1 and v2 format contracts and rejects future versions', async () => {
    const contractV1 = JSON.parse(readFileSync(join(FIXTURES, 'full-backup-v1.json'), 'utf8')) as {
      format: string
      version: number
      keep: number
    }
    expect(contractV1).toMatchObject({
      format: FULL_BACKUP_FORMAT,
      version: 1,
      keep: FULL_BACKUP_KEEP,
    })
    const contractV2 = JSON.parse(readFileSync(join(FIXTURES, 'full-backup-v2.json'), 'utf8')) as {
      format: string
      version: number
      keep: number
    }
    expect(contractV2).toMatchObject({
      format: FULL_BACKUP_FORMAT,
      version: FULL_BACKUP_VERSION,
      keep: FULL_BACKUP_KEEP,
    })
    for (const file of ['full-backup-v1-future.json', 'full-backup-v2-future.json']) {
      const future = readFileSync(join(FIXTURES, file), 'utf8')
      const parsed = await parseFullBackup(future)
      expect(parsed.ok, file).toBe(false)
    }
  })

  it('opens a complete backup made before 0.08.261223 and seals its data to the same digest', async () => {
    const raw = readFileSync(join(FIXTURES, 'full-backup-v1-complete.json'), 'utf8')
    const file = JSON.parse(raw)
    const parsed = await parseFullBackup(raw)
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.backup.counts).toEqual({ sessions: 2, solves: 2, trainingAttempts: 1, matches: 0 })
    const sealed = await sealFullBackup(parsed.backup)
    if (!sealed.ok) throw new Error(sealed.error)
    const text = new TextDecoder().decode(await gunzipBytes(sealed.bytes))
    // Settings and sections added since then arrive as defaults; everything it held is unchanged.
    const resealed = JSON.parse(text)
    expect(resealed.data.matches).toEqual({ version: 1, data: { version: 1, matches: [], draft: null } })
    delete resealed.data.matches
    expect(resealed.data.settings.multiplayerStartKeys).toEqual({ left: 'ControlLeft', right: 'ControlRight' })
    delete resealed.data.settings.multiplayerStartKeys
    expect(resealed.data.settings.experimentalBackupMerge).toBe(false)
    delete resealed.data.settings.experimentalBackupMerge
    expect(resealed.data.settings.timerAverageStyle).toBe('stacked')
    delete resealed.data.settings.timerAverageStyle
    expect(resealed.data.settings.showTimerFooter).toBe(true)
    delete resealed.data.settings.showTimerFooter
    expect(resealed.data.settings.timerTypeToComment).toBe(false)
    delete resealed.data.settings.timerTypeToComment
    expect(resealed.data.settings.showConfirmTimeComment).toBe(true)
    delete resealed.data.settings.showConfirmTimeComment
    expect(resealed.data.settings.keyboardShortcuts).toBe(true)
    delete resealed.data.settings.keyboardShortcuts
    expect(resealed.data.settings.inspectionVoice).toBe(false)
    delete resealed.data.settings.inspectionVoice
    expect(resealed.data.settings.skipBlindInspection).toBe(false)
    delete resealed.data.settings.skipBlindInspection
    expect(resealed.data.settings.cubeColors).toEqual({ U: null, D: null, F: null, B: null, R: null, L: null })
    delete resealed.data.settings.cubeColors
    expect(resealed.data.settings.blind).toBeNull()
    delete resealed.data.settings.blind
    expect(resealed.data.settings.blindTraining).toBe(true)
    delete resealed.data.settings.blindTraining
    expect(resealed.data.settings.experimentalUiComponents).toBe(false)
    delete resealed.data.settings.experimentalUiComponents
    expect(resealed.data.settings.practiceGoals).toEqual([])
    delete resealed.data.settings.practiceGoals
    for (const key of ['pbCard', 'pbCelebration']) {
      expect(resealed.data.settings[key]).toEqual({ enabled: true, single: true, ao5: true, ao12: true })
      delete resealed.data.settings[key]
    }
    expect(resealed.data.settings.uiLanguage).toBe('system')
    delete resealed.data.settings.uiLanguage
    expect(resealed.data.settings.toolPanelOverlap).toBe(false)
    delete resealed.data.settings.toolPanelOverlap
    expect(resealed.data.settings.analytics.sections.pop()).toEqual({ id: 'breakdown', visible: true, wide: false })
    expect(resealed.data).toEqual(file.data)
    expect(await sha256Hex(new TextEncoder().encode(canonicalJson(resealed.data))))
      .toBe('df001ea220e92661fc6abaf687f74b734f68db2ef0359b7e7703091e9e338c38')
  })

  it('preserves practice events and their source codes in a complete snapshot', async () => {
    const sealed = await sealedFixture('sessions-v8-practice.json')
    if (!sealed.ok) throw new Error(sealed.error)
    const parsed = await parseFullBackup(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    if (!parsed.ok) throw new Error(parsed.error)
    const sessions = parsed.backup.sessions.sessions
    expect(sessions.map(session => session.event)).toEqual(['cubennn', 'r234', 'dmdso'])
    expect(sessions.map(session => session.solves[1]?.importSource?.scrType))
      .toEqual(['cubennn', 'r234w', 'dmdso'])
    expect(sessions[1]?.solves[0]?.scramble.split('\n')).toHaveLength(3)
  })

  it('round-trips sessions, settings and Training and stays outside legacy file names', async () => {
    const sealed = await sealedFixture()
    expect(sealed.ok).toBe(true)
    if (!sealed.ok) return
    const name = fullBackupFileName(sealed.opened.id)
    expect(isFullBackupFileName(name)).toBe(true)
    expect(backupIdFromFileName(name)).toBe(sealed.opened.id)
    expect(isFullBackupFileName('cubelab-backup.json')).toBe(false)
    expect(isFullBackupFileName('cubelab-backup-device.json')).toBe(false)
    expect(isFullBackupFileName(`cubelab-training-device-${sealed.opened.id}.json`)).toBe(false)
    expect(sealed.opened.sessions.sessions.map((session) => session.algHelper)).toEqual([expect.stringMatching(/^T: .+\nSune: /), undefined, undefined])
    expect(sealed.opened.sessions.sessions.map((session) => session.unofficial)).toEqual([true, undefined, undefined])
    expect(sealed.opened.sessions.sessions[2]).toMatchObject({
      kind: 'phased', phases: ['Cross', 'F2L', 'OLL', 'PLL'], solves: [{ phaseSplitsMs: [1500, 8200, 10100], inspectionPenalty: '+2' }],
    })
    expect(sealed.opened.sessions.sessions[0]!.solves[1]).toMatchObject({
      id: 'solve-v12-dnf', penalty: 'dnf', inspectionPenalty: 'dnf',
    })
    expect(sealed.opened.sessions.sessions[0]!.solves[0]!.tags).toEqual(['new cube', 'Lockup'])
    expect(sealed.opened.settings.fullscreenTimer).toBe(false)
    expect(sealed.opened.settings.showInspectionProgressBar).toBe(true)
    expect(sealed.opened.settings.timerInputMode).toBe('both')
    expect(sealed.opened.settings.solveEntryMode).toBe('typing')
    expect(sealed.opened.settings.timerUpdateMode).toBe('none')
    expect(sealed.opened.settings.useMilliseconds).toBe(true)
    expect(sealed.opened.settings.csTimerStats).toBe(true)
    expect(sealed.opened.settings).toMatchObject({
      csTimerInspectionColors: true, csTimerInspectionCues: true,
      timerFont: 'segmented', showHoldProgressBar: false, showSolveDelta: false,
      showTimerAo5: false, showTimerAo12: true, timerAverageStyle: 'inline', showTimerFooter: false,
      timerTypeToComment: true,
      showConfirmTimeComment: false,
      keyboardShortcuts: false,
      inspectionVoice: true,
      skipBlindInspection: true,
      cubeColors: { U: '#222222', D: null, F: null, B: null, R: null, L: '#ff66cc' },
      blind: { top: 'D', front: 'R', edgeSwap: 'UF-UR', words: { AB: 'Abacus', CT: 'Cart' } },
      experimentalUiComponents: true,
      pbCard: { enabled: false, single: true, ao5: false, ao12: true },
      pbCelebration: { enabled: true, single: false, ao5: true, ao12: true },
      solvesView: 'averages', csTimerSolves: false, csTimerSolveMenu: true, solvesAo5: false, solvesAo12: false,
    })
    expect(sealed.opened.counts.solves).toBeGreaterThan(0)
    expect(sealed.opened.training.attempts).toEqual([])
    expect(sealed.opened.counts.trainingAttempts).toBe(0)
  })

  it('restores retired UFO history only after verifying the original snapshot', async () => {
    const sealed = await sealedFixture('sessions-v8-practice.json')
    if (!sealed.ok) throw new Error(sealed.error)
    const file = JSON.parse(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    const legacy = JSON.parse(readFileSync(join(FIXTURES, 'sessions-v8-ufo.json'), 'utf8')).sessions[0]
    file.data.sessions.sessions[0] = { ...legacy, id: file.data.sessions.activeSessionId }
    expect((await parseFullBackup(JSON.stringify(file))).ok).toBe(false)
    const reseal = async () => {
      file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
      return parseFullBackup(JSON.stringify(file))
    }
    const restored = await reseal()
    if (!restored.ok) throw new Error(restored.error)
    expect(restored.backup.sessions.sessions[0]).toEqual({
      ...file.data.sessions.sessions[0], event: 'misc',
      solves: legacy.solves.map((solve: object) => ({ ...solve, event: 'misc' })),
    })
    file.data.sessions.sessions[0].solves[0].event = 'unknown-puzzle'
    expect((await reseal()).ok).toBe(false)
  })

  it.each([
    ['splits', (session: { solves: Array<Record<string, unknown>> }) => { session.solves[0]!.phaseSplitsMs = [9_000, 8_000, 10_000] }],
    ['phases', (session: Record<string, unknown>) => { session.phases = ['Only'] }],
    ['tags', (session: { solves: Array<Record<string, unknown>> }) => { session.solves[0]!.tags = ['pop', 'pop'] }],
    ['inspection penalty', (session: { solves: Array<Record<string, unknown>> }) => { session.solves[0]!.inspectionPenalty = 'dnf' }],
    ['Alg Helper text', (session: Record<string, unknown>) => { session.algHelper = 'x'.repeat(5_001) }],
  ])('refuses a snapshot whose %s it would have to change', async (_, damage) => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const file = JSON.parse(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    damage(file.data.sessions.sessions[2])
    file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
    const parsed = await parseFullBackup(JSON.stringify(file))
    expect(parsed).toMatchObject({ ok: false, error: expect.stringContaining('sessions includes data this version cannot preserve') })
  })

  it('adds only the Solve breakdown section to an older snapshot, and keeps a changed one', async () => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const file = JSON.parse(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    const sections = file.data.settings.analytics.sections
    const reseal = async () => {
      file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
      return parseFullBackup(JSON.stringify(file))
    }
    const breakdown = { id: 'breakdown', visible: true, wide: false }
    file.data.settings.analytics.sections = sections.filter((section: { id: string }) => section.id !== 'breakdown')
    const older = await reseal()
    if (!older.ok) throw new Error(older.error)
    expect(older.backup.settings.analytics.sections).toEqual([...file.data.settings.analytics.sections, breakdown])
    file.data.settings.analytics.sections = [{ ...breakdown, visible: false }, ...file.data.settings.analytics.sections]
    const changed = await reseal()
    if (!changed.ok) throw new Error(changed.error)
    expect(changed.backup.settings.analytics.sections).toEqual(file.data.settings.analytics.sections)
    file.data.settings.analytics.sections = sections.filter((section: { id: string }) => section.id !== 'averages')
    expect((await reseal()).ok).toBe(false)
  })

  it('reads an intact older snapshot that selected the removed Online Battle tool', async () => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const file = JSON.parse(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    file.data.presentation.currentTool = 'battle'
    file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
    expect(await parseFullBackup(JSON.stringify(file))).toMatchObject({ ok: true })
    file.data.presentation.currentTool = 'not-a-tool'
    file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
    expect((await parseFullBackup(JSON.stringify(file))).ok).toBe(false)
  })

  it('carries the goals, and turns the one goal of an older snapshot into a pinned one', async () => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const file = JSON.parse(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    const { settings } = file.data
    const reseal = async () => {
      file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
      return parseFullBackup(JSON.stringify(file))
    }
    const { pinned: _pinned, ...goal } = settings.practiceGoals[0]
    settings.practiceGoals = JSON.parse(readFileSync(join(FIXTURES, 'settings-v42.json'), 'utf8')).settings.practiceGoals
    const carried = await reseal()
    if (!carried.ok) throw new Error(carried.error)
    expect(carried.backup.settings.practiceGoals).toEqual(settings.practiceGoals)
    settings.practiceGoals = [{ ...goal, pinned: true, minutes: 31 }]
    expect((await reseal()).ok).toBe(false)

    delete settings.practiceGoals
    for (const [practiceGoal, practiceGoals] of [[null, []], [goal, [{ ...goal, pinned: true }]]]) {
      settings.practiceGoal = practiceGoal
      const older = await reseal()
      if (!older.ok) throw new Error(older.error)
      expect(older.backup.settings.practiceGoals).toEqual(practiceGoals)
      expect(older.backup.settings).not.toHaveProperty('practiceGoal')
    }
    for (const damaged of ['ao100', { ...goal, minutes: 31 }, { ...goal, extra: 1 }]) {
      settings.practiceGoal = damaged
      expect((await reseal()).ok).toBe(false)
    }
  })

  it('accepts only missing settings defaults in an intact older snapshot', async () => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const file = JSON.parse(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    delete file.data.settings.fullscreenTimer
    expect((await parseFullBackup(JSON.stringify(file))).ok).toBe(false)
    const reseal = async () => {
      file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
      return parseFullBackup(JSON.stringify(file))
    }
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { fullscreenTimer: true } } })
    file.data.settings.csTimerStats = "false"
    expect((await reseal()).ok).toBe(false)
    delete file.data.settings.csTimerStats
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { csTimerStats: false } } })
    for (const [key, fallback] of Object.entries({
      csTimerInspectionColors: false, csTimerInspectionCues: false,
      timerFont: 'cubelab', showHoldProgressBar: true, showInspectionProgressBar: true, showSolveDelta: true,
      showTimerAo5: true, showTimerAo12: true, timerAverageStyle: 'stacked', showTimerFooter: true,
      timerTypeToComment: false,
      showConfirmTimeComment: true,
      keyboardShortcuts: true,
      inspectionVoice: false,
      skipBlindInspection: false,
      cubeColors: { U: null, D: null, F: null, B: null, R: null, L: null },
      blind: null,
      experimentalUiComponents: false,
      pbCard: { enabled: true, single: true, ao5: true, ao12: true },
      pbCelebration: { enabled: true, single: true, ao5: true, ao12: true },
      solvesView: 'list', csTimerSolves: false, csTimerSolveMenu: false, solvesAo5: true, solvesAo12: true,
    })) {
      file.data.settings[key] = 'true'
      expect((await reseal()).ok).toBe(false)
      delete file.data.settings[key]
      expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { [key]: fallback } } })
    }
    // A missing switch below the timer inherits the snapshot's Statistics row.
    file.data.settings.statVisibility.ao12 = false
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { showTimerAo5: true, showTimerAo12: false } } })
    file.data.settings.statVisibility.ao12 = true
    for (const key of ['logoSessionSingle', 'logoSessionAverage', 'logoSinglePB', 'logoAveragePB', 'logoScrambleCopied']) {
      file.data.settings[key] = 'false'
      expect((await reseal()).ok).toBe(false)
      delete file.data.settings[key]
      expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { [key]: true } } })
    }
    file.data.settings.timerLayout = 'sideways'
    expect((await reseal()).ok).toBe(false)
    delete file.data.settings.timerLayout
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { timerLayout: 'separate' } } })
    file.data.settings.mergedWorkspace = 'yes'
    expect((await reseal()).ok).toBe(false)
    file.data.settings.mergedWorkspace = true
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { timerLayout: 'merged' } } })
    delete file.data.settings.mergedWorkspace
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { timerLayout: 'separate' } } })
    file.data.settings.useMilliseconds = 'false'
    expect((await reseal()).ok).toBe(false)
    delete file.data.settings.useMilliseconds
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { useMilliseconds: false } } })
    file.data.settings.timerInputMode = 'true'
    expect((await reseal()).ok).toBe(false)
    delete file.data.settings.timerInputMode
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { timerInputMode: 'keyboard' } } })
    file.data.settings.solveEntryMode = 'true'
    expect((await reseal()).ok).toBe(false)
    delete file.data.settings.solveEntryMode
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { solveEntryMode: 'timer' } } })
    file.data.settings.showTimerProgressBars = "false"
    expect((await reseal()).ok).toBe(false)
    file.data.settings.showTimerProgressBars = false
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: {
      showHoldProgressBar: false, showInspectionProgressBar: false,
    } } })
    delete file.data.settings.showTimerProgressBars
    expect(await reseal()).toMatchObject({ ok: true, backup: { settings: { showHoldProgressBar: true, showInspectionProgressBar: true } } })
    file.data.settings.fullscreenTimer = 'false'
    expect((await reseal()).ok).toBe(false)
    delete file.data.settings.fullscreenTimer
    file.data.settings.unknown = true
    expect((await reseal()).ok).toBe(false)
  })

  it('rejects a backup without a setting that every backup has held', async () => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const text = new TextDecoder().decode(await gunzipBytes(sealed.bytes))
    for (const key of ['holdDurationMs', 'theme', 'statVisibility', 'analytics']) {
      const file = JSON.parse(text)
      delete file.data.settings[key]
      file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
      expect((await parseFullBackup(JSON.stringify(file))).ok, key).toBe(false)
    }
  })

  it('restores a backup made before FTO and the blindfolded events had Sub-X targets', async () => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const file = JSON.parse(new TextDecoder().decode(await gunzipBytes(sealed.bytes)))
    const targets = file.data.settings.analytics.subXTargetsMs
    const reseal = async () => {
      file.integrity.digest = await sha256Hex(new TextEncoder().encode(canonicalJson(file.data)))
      return parseFullBackup(JSON.stringify(file))
    }
    targets['333'] = 12_345
    const added = { fto: 60_000, '333bf': 120_000, '333fm': 3_600_000, '444bf': 600_000, '555bf': 1_200_000, '333mbf': 3_600_000 }
    for (const event of Object.keys(added)) delete targets[event]
    const restored = await reseal()
    expect(restored.ok ? null : restored.error).toBeNull()
    if (!restored.ok) return
    expect(restored.backup.settings.analytics.subXTargetsMs).toEqual({ ...targets, ...added })
    // Values the file does supply are still compared, never replaced.
    for (const invalid of ['60000', null, -1]) {
      targets.fto = invalid
      expect((await reseal()).ok).toBe(false)
    }
    targets.fto = 45_000
    expect(await reseal()).toMatchObject({
      ok: true, backup: { settings: { analytics: { subXTargetsMs: { fto: 45_000 } } } },
    })
  })

  it('rejects a truncated compressed backup', async () => {
    const sealed = await sealedFixture()
    if (!sealed.ok) throw new Error(sealed.error)
    const truncated = sealed.bytes.slice(0, 8)
    const { openSealedFullBackup } = await import('./fullBackup')
    const opened = await openSealedFullBackup(truncated)
    expect(opened.ok).toBe(false)
  })

  it('rejects an oversized JSON payload before upload', async () => {
    const idb = createMemoryIdb()
    const storage = new MemoryStorage({
      [SESSIONS_STORAGE_KEY]: readFileSync(join(FIXTURES, 'sessions-v7.json'), 'utf8'),
      [SETTINGS_STORAGE_KEY]: readFileSync(join(FIXTURES, 'settings-v13.json'), 'utf8'),
      [TRAINING_STORAGE_KEY]: readFileSync(join(FIXTURES, 'training-v1.json'), 'utf8'),
    })
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    const migrated = await migrateLocalStorageInto(opened.database, storage)
    if (!migrated.ok) throw new Error(migrated.message)
    const captured = await getApplicationRepository()?.captureCommitted()
    installApplicationRepository(null)
    if (!captured?.ok) throw new Error('capture failed')
    const tiny = await sealFullBackup(
      { ...captured.data, deviceLabel: 'Browser abcd' },
      { decodedJsonBytes: 32 },
    )
    expect(tiny.ok).toBe(false)
    if (tiny.ok) return
    expect(tiny.error).toContain('too large')
  })

  it('orders backups by creation time and keeps the protected upload', () => {
    const older = crypto.randomUUID()
    const newer = crypto.randomUUID()
    const tiedLeft = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const tiedRight = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const sorted = sortFullBackups([
      listed(older, '2026-01-01T00:00:00.000Z', 'file-old'),
      listed(newer, '2026-02-01T00:00:00.000Z', 'file-new'),
      listed(tiedRight, '2026-02-01T00:00:00.000Z', 'file-b'),
      listed(tiedLeft, '2026-02-01T00:00:00.000Z', 'file-a'),
    ])
    expect(sorted.map((backup) => backup.fileId)).toEqual([
      'file-a',
      'file-b',
      'file-new',
      'file-old',
    ])
    const many = Array.from({ length: 12 }, (_, index) =>
      listed(crypto.randomUUID(), new Date(Date.UTC(2026, 0, index + 1)).toISOString(), `file-${index}`),
    )
    const protectedId = many[0]!.fileId
    const deletions = selectFullBackupDeletions(many, protectedId)
    expect(deletions.some((backup) => backup.fileId === protectedId)).toBe(false)
    expect(deletions.map((backup) => backup.fileId)).toEqual(['file-1'])
  })

  it('seals a migrated default repository', async () => {
    const idb = createMemoryIdb()
    const storage = new MemoryStorage()
    const opened = await openLocalRepository(idb)
    expect(opened.status).toBe('needs-migration')
    if (opened.status !== 'needs-migration') return
    expect((await migrateLocalStorageInto(opened.database, storage)).ok).toBe(true)
    const repository = getApplicationRepository()
    if (!repository) throw new Error('missing repository')
    const captured = await repository.captureCommitted()
    expect(captured.ok).toBe(true)
    if (!captured.ok) return
    const sealed = await sealFullBackup({
      ...captured.data,
      presentation: emptyPresentation(),
      deviceLabel: 'Browser abcd',
    })
    installApplicationRepository(null)
    expect(sealed.ok ? null : sealed.error).toBeNull()
  })

  it('round-trips matches in a v2 backup and rejects tampered matches or mismatched counts', async () => {
    const fixtureMatches = JSON.parse(readFileSync(join(FIXTURES, 'matches-v1.json'), 'utf8'))
    const idb = createMemoryIdb()
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    expect((await migrateLocalStorageInto(opened.database, new MemoryStorage())).ok).toBe(true)
    const repository = getApplicationRepository()!
    expect(await repository.saveMatches(fixtureMatches)).toBe(true)
    const captured = await repository.captureCommitted()
    installApplicationRepository(null)
    if (!captured.ok) throw new Error(captured.error)
    const sealed = await sealFullBackup({
      ...captured.data,
      presentation: emptyPresentation(),
      deviceLabel: 'Browser abcd',
    })
    if (!sealed.ok) throw new Error(sealed.error)
    expect(sealed.opened.counts.matches).toBe(fixtureMatches.matches.length)
    expect(sealed.opened.matches).toEqual(fixtureMatches)

    const text = new TextDecoder().decode(await gunzipBytes(sealed.bytes))
    const tampered = JSON.parse(text)
    tampered.data.matches.data.matches[0].players.left.name = 'Tampered'
    expect((await parseFullBackup(JSON.stringify(tampered))).ok).toBe(false)

    const badCount = JSON.parse(text)
    badCount.counts.matches = 99
    expect((await parseFullBackup(JSON.stringify(badCount))).ok).toBe(false)
  })
})

it('fits any backup name in a Google Drive property', () => {
  for (const text of ['x', 'é', '界', '🧊']) {
    const name = sanitizeBackupName(text.repeat(200))
    expect(new TextEncoder().encode(`name${name}`).byteLength).toBeLessThanOrEqual(124)
    expect(name.length).toBe(MAX_BACKUP_NAME_LENGTH)
  }
  expect(sanitizeBackupName(' \n\t ')).toBe('')
})
