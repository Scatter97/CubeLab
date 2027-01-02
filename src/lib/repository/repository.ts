import { changeScheduleRecord, readScheduleRecord, scheduleWrite } from './schedule'
import { noteSelectionSaved } from '../currentBackup'
import { beginBackupSeal, projectSchedule, type BackupScheduleState } from '../backupSchedule'
import { fields, matchChanges, sessionChanges, trainingChanges } from './tabChanges'
import { announceRevision, STORED_DATA_CHANGED, TAB_REFRESH, withWriter } from './tabLocks'
import type { Session, SessionsData, Settings, Solve } from '../../types'
import { isSiteResetInProgress } from '../siteReset'
import {
  loadSessions,
  loadSessionsChecked,
  loadSettingsChecked,
  parseSessionsData,
  parseSettingsData,
  parseSolve,
  SESSIONS_STORAGE_KEY,
  SESSIONS_VERSION,
  serializeSessionsData,
  serializeSettingsData,
  SETTINGS_STORAGE_KEY,
  SETTINGS_STORAGE_VERSION,
  SOLVES_STORAGE_KEY,
  type CheckedSettingsResult,
  type SessionsSnapshot,
  type StorageLike,
} from '../storage'
import {
  PENDING_COMPLETION_ENTRY_PREFIX,
  PENDING_COMPLETION_STORAGE_KEY,
} from '../pendingCompletion'
import {
  loadTraining,
  saveTraining,
  serializeTrainingData,
  TRAINING_STORAGE_KEY,
  type TrainingLoadResult,
} from '../training/storage'
import { assertTrainingData } from '../training/schema'
import type { TrainingAttempt, TrainingData } from '../training/types'
import { archiveChecksum } from '../upgradeArchive'
import {
  closeApplicationRepository,
  installApplicationRepository,
  projectThemePreference,
} from './authority'
import {
  attemptsFromBlocks,
  sameJson,
  planAttemptBlocks,
  planSolveBlocks,
  solveBlockKey,
  solvesFromBlocks,
  type AttemptBlock,
  type SolveBlock,
} from './blocks'
import {
  isNewerDatabaseError,
  deleteRepositoryRecords,
  openRepositoryDatabase,
  readRepositoryRecords,
  readStoreValue,
  StoredDataChangedError,
  storedRecordsMatch,
  writeRepositoryRecords,
  type RepositoryWrite,
  type StoredExpectation,
} from './idb'
import {
  COLLECTION_KEY,
  GENERATION_FORMAT,
  GENERATION_KEY,
  GENERATION_VERSION,
  generationRecordKey,
  MATCHES_KEY,
  MIGRATION_FORMAT,
  MIGRATION_KEY,
  MIGRATION_VERSION,
  REPOSITORY_DB_NAME,
  RESTORE_STAGING_FORMAT,
  RESTORE_STAGING_KEY,
  RESTORE_STAGING_VERSION,
  SETTINGS_KEY,
  SOURCE_ARCHIVE_FORMAT,
  SOURCE_ARCHIVE_KEY,
  SOURCE_ARCHIVE_VERSION,
  TRAINING_META_KEY,
} from './schema'
import { createTrainingBackupSection, parseTrainingBackupSection } from '../training/backupSection'
import {
  createEmptyMatchesData,
  createMatchesBackupSection,
  MATCHES_STORAGE_KEY,
  parseMatchesBackupSection,
  parseMatchesData,
  serializeMatchesData,
} from '../multiplayer/storage'
import type { MatchesData } from '../multiplayer/types'
import { loadReplacementJournal } from '../replacement'

interface SessionMeta extends Omit<Session, 'solves'> {
  solveCount: number
}

interface CollectionRecord {
  activeSessionId: string
  sessions: SessionMeta[]
  customEvents?: SessionsData['customEvents']
  sessionOrder?: SessionsData['sessionOrder']
  sessionTransfers?: SessionsData['sessionTransfers']
}

interface MigrationRecord {
  format: typeof MIGRATION_FORMAT
  version: number
  status: 'staged' | 'active'
  sourceFingerprint: string
  archivedAt: number
}

interface SourceArchiveRecord {
  format: typeof SOURCE_ARCHIVE_FORMAT
  version: typeof SOURCE_ARCHIVE_VERSION
  createdAt: number
  entries: Record<string, { present: boolean; raw: string | null }>
}

export interface LoadedRepository {
  sessions: SessionsData
  sessionsRaw: string
  settings: Settings
  settingsRaw: string
  training: TrainingData
  trainingRaw: string | null
  matches: MatchesData
  matchesRaw: string
  solveBlocks: Map<string, SolveBlock[]>
  attemptBlocks: AttemptBlock[]
  activeGeneration: string | null
  /** The records exactly as stored, before migration fills in defaults. */
  storedCollection: unknown
  storedSettings: unknown
  storedTraining: unknown
  storedMatches: unknown
}

export interface PortableRepositoryData {
  sessions: SessionsData
  settings: Settings
  training: TrainingData
  matches: MatchesData
}

/** A part left out keeps the data this browser already has, byte for byte. */
export type ReplacementData = Pick<PortableRepositoryData, 'sessions'> & Partial<PortableRepositoryData>

export interface ReplacePortableOptions {
  /** Keeps the count of solves waiting for an automatic Drive backup. A file import is not one. */
  keepSchedule?: boolean
  /** Aborting before the pointer flips keeps the previous generation. */
  signal?: AbortSignal
  /** Share of the new copy written so far, from 0 to 1. */
  onProgress?: (fraction: number) => void
  /** Runs after the inactive generation validates and before the pointer flips. */
  beforeActivate?: () => void | Promise<void>
  /** Test hook. Writes every chunk before this index, then keeps the previous generation. */
  interruptAtChunk?: number
  /** Test hook. Damages the staged generation so read-back must fail closed. */
  corruptBeforeReadback?: boolean
  /** Test hook. Flips the pointer and updates memory, then throws before cleanup. */
  crashAfterPointer?: boolean
  chunkSize?: number
}

export type ReplacePortableResult =
  | {
      ok: true
      sessions: SessionsData
      settings: Settings
      training: TrainingData
      trainingRaw: string
      matches: MatchesData
      matchesRaw: string
      /** The saved revision that holds exactly this data. */
      revision: number
      cleanupWarning: string | null
    }
  | { ok: false; error: string }

export type OpenRepositoryResult =
  | { status: 'active' }
  | { status: 'needs-migration'; database: IDBDatabase }
  | { status: 'blocked'; message: string }

export const CANCELLED_REPLACEMENT = 'Cancelled. Local data was not changed.'
const CHANGED_REPLACEMENT =
  'The saved data changed outside this page, so nothing was replaced. Reload CubeLab, then try again.'

const UNAVAILABLE =
  'CubeLab could not open its local database. Saved history was not replaced with an empty copy. Retry after the browser allows IndexedDB.'

const CORRUPT =
  'Saved history in the local database could not be validated. The original data has been kept. Editing stays closed until it can be opened safely.'

const NEWER =
  'This browser’s CubeLab database was written by a newer version. Editing stays closed so that data is not rewritten.'

/**
 * An append that keeps every previously saved solve object and changes only
 * the newest prefix plus `updatedAt`. Those saves validate the new solves
 * instead of parsing the whole collection again.
 */
function referenceStableAppend(previous: SessionsData, next: SessionsData): Solve[] | null {
  if (previous === next) return []
  if (previous.sessions.length !== next.sessions.length) return null
  if (previous.customEvents !== next.customEvents) return null
  if (previous.sessionOrder !== next.sessionOrder) return null
  if (previous.sessionTransfers !== next.sessionTransfers) return null
  const previousById = new Map(previous.sessions.map((session) => [session.id, session]))
  if (previousById.size !== previous.sessions.length) return null
  const added: Solve[] = []
  for (const session of next.sessions) {
    const before = previousById.get(session.id)
    if (!before) return null
    if (session === before) continue
    if (session.solves.length < before.solves.length) return null
    const delta = session.solves.length - before.solves.length
    for (let index = 0; index < before.solves.length; index += 1) {
      if (before.solves[index] !== session.solves[index + delta]) return null
    }
    if (!sameAppendMeta(before, session)) return null
    const existingIds = delta > 8 ? new Set(before.solves.map((solve) => solve.id)) : null
    for (let index = 0; index < delta; index += 1) {
      const solve = session.solves[index]
      if (!solve) return null
      const duplicate = existingIds
        ? existingIds.has(solve.id)
        : before.solves.some((existing) => existing.id === solve.id)
      if (duplicate) return null
      added.push(solve)
    }
  }
  return added
}

function sameAppendMeta(before: Session, after: Session): boolean {
  if (!Number.isFinite(after.updatedAt) || after.updatedAt <= 0) return false
  const beforeMeta = sessionMetaFields(before)
  const afterMeta = sessionMetaFields(after)
  const keys = Object.keys(beforeMeta)
  if (keys.length !== Object.keys(afterMeta).length) return false
  for (const key of keys) {
    if (!Object.is(beforeMeta[key], afterMeta[key])) return false
  }
  return true
}

function sessionMetaFields(session: Session): Record<string, unknown> {
  const { solves: _solves, updatedAt: _updatedAt, ...meta } = session
  return meta
}

async function storedRevision(db: IDBDatabase): Promise<number> {
  const value = await readStoreValue(db, 'meta', 'tabRevision')
  if (value === undefined) return 0
  const record = value as { version: number; revision: number }
  if (record?.version !== 1 || !Number.isSafeInteger(record.revision) || record.revision < 0) {
    throw Error('Unsupported CubeLab database revision. Update or reload CubeLab.')
  }
  return record.revision
}

export class ApplicationRepository {
  private chain: Promise<void> = Promise.resolve()

  private constructor(
    private readonly database: IDBDatabase,
    private sessions: SessionsData,
    private sessionsRaw: string,
    private settings: Settings,
    private settingsRaw: string,
    private training: TrainingData,
    private trainingRaw: string | null,
    private matches: MatchesData,
    private matchesRaw: string,
    private solveBlocks: Map<string, SolveBlock[]>,
    private attemptBlocks: AttemptBlock[],
    private activeGeneration: string | null,
    private storedCollection: unknown,
    private storedSettings: unknown,
    private storedTraining: unknown,
    private storedMatchesRecord: unknown,
    private dataRevision = 0,
  ) {}

  /** True when the latest session save was refused to protect changed records. */
  private sessionsRefused = false

  /** The committed JSON cache is stale after a validated append. */
  private sessionsRawDirty = false

  static fromLoaded(database: IDBDatabase, loaded: LoadedRepository, revision = 0): ApplicationRepository {
    return new ApplicationRepository(
      database,
      loaded.sessions,
      loaded.sessionsRaw,
      loaded.settings,
      loaded.settingsRaw,
      loaded.training,
      loaded.trainingRaw,
      loaded.matches,
      loaded.matchesRaw,
      loaded.solveBlocks,
      loaded.attemptBlocks,
      loaded.activeGeneration,
      loaded.storedCollection,
      loaded.storedSettings,
      loaded.storedTraining,
      loaded.storedMatches,
      revision,
    )
  }

  /** Releases this tab's database connection so a site reset can delete it. */
  close(): void {
    this.database.close()
  }

  contentRevision(): number {
    return this.dataRevision
  }

  /** Changes when a restore or import replaces all data. */
  dataGeneration(): string | null {
    return this.activeGeneration
  }

  noteRevision(): Promise<number> {
    return this.enqueue(async () => this.dataRevision)
  }

  /** Reads the committed generation after queued writes. Fails if memory and IndexedDB differ. */
  readSchedule(): Promise<BackupScheduleState> {
    return this.enqueue(() => readScheduleRecord(this.database))
  }

  changeSchedule<T>(change: (store: StorageLike) => T): Promise<T> {
    return this.enqueue(() => changeScheduleRecord(this.database, change))
  }

  captureCommitted(seal = false): Promise<
    { ok: true; data: PortableRepositoryData; revision: number; sealToken?: number } | { ok: false; error: string }
  > {
    return this.enqueue(async () => {
      try {
        const loaded = await this.readGeneration(this.activeGeneration)
        if (!sameContent(this.sessions, this.settings, this.training, this.matches, loaded)) {
          return {
            ok: false,
            error:
              'Local data did not match the saved database. Reload CubeLab before backing up. No backup was uploaded.',
          }
        }
        return {
          ok: true,
          ...(seal ? { sealToken: await changeScheduleRecord(this.database, beginBackupSeal) } : {}),
          revision: this.dataRevision,
          data: {
            sessions: loaded.sessions,
            settings: loaded.settings,
            training: loaded.training,
            matches: loaded.matches,
          },
        }
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? `${error.message} No backup was uploaded.`
              : 'Saved history could not be read for backup. No backup was uploaded.',
        }
      }
    })
  }

  /**
   * Reads for a Drive backup outside this object, normally in a worker. The
   * stored records are first proven equal to the ones on screen, and the writer
   * lock is held until `read` has its copy, so it cannot see anything else.
   */
  captureStored<T>(
    read: (generation: string | null) => Promise<T>,
    seal = false,
  ): Promise<{ ok: true; value: T; revision: number; sealToken?: number } | { ok: false; error: string }> {
    return this.enqueue(async () => {
      if (!(await this.storedMatches())) {
        return {
          ok: false as const,
          error:
            'Local data did not match the saved database. Reload CubeLab before backing up. No backup was uploaded.',
        }
      }
      const value = await read(this.activeGeneration)
      return {
        ok: true as const,
        value,
        revision: this.dataRevision,
        ...(seal ? { sealToken: await changeScheduleRecord(this.database, beginBackupSeal) } : {}),
      }
    })
  }

  /** False when something other than CubeLab's own saves changed the stored data. */
  storedDataIntact(): Promise<boolean> {
    return this.enqueue(() => this.storedMatches())
  }

  private storedMatches(): Promise<boolean> {
    const generation = this.activeGeneration
    return storedRecordsMatch(this.database, this.currentRecords(), (key) => generation === null
      ? !(typeof key === 'string' && key.startsWith('g:'))
      : typeof key === 'string' && key.startsWith(`${generationRecordKey(generation)}:`))
  }

  /** Every record of the active data, as this object last read or wrote it. */
  private currentRecords(): StoredExpectation[] {
    const key = this.recordKey()
    const records: StoredExpectation[] = [
      { store: 'collection', key, value: this.storedCollection },
      { store: 'settings', key, value: this.storedSettings },
      { store: 'trainingMeta', key, value: this.storedTraining },
      { store: 'matches', key, value: this.storedMatchesRecord },
    ]
    for (const [sessionId, blocks] of this.solveBlocks) {
      for (const block of blocks) {
        records.push({ store: 'solveBlocks', key: this.solveStorageKey(sessionId, block.blockIndex), value: this.stampSolve(block) })
      }
    }
    for (const block of this.attemptBlocks) {
      records.push({ store: 'trainingBlocks', key: this.attemptStorageKey(block.blockIndex), value: this.stampAttempt(block) })
    }
    return records
  }

  sessionsChangedOutside(): boolean {
    return this.sessionsRefused
  }

  /** True when a writer that skipped the revision changed the stored Training bytes. */
  trainingChangedOutside(): Promise<boolean> {
    return this.enqueue(async () => !(await this.storedTrainingMatches())).catch(() => false)
  }

  /**
   * Compares the stored Training bytes with the ones this object committed or
   * caught up to. Peer tabs advance the revision, so catchUp() has already
   * adopted their writes. Any difference left here is unknown data.
   */
  private async storedTrainingMatches(): Promise<boolean> {
    const meta = (await readStoreValue(this.database, 'trainingMeta', this.recordKey())) as
      | { canonicalRaw?: string | null }
      | undefined
    if (!meta) return false
    const raw = meta.canonicalRaw === undefined
      ? (await this.readGeneration(this.activeGeneration)).trainingRaw
      : meta.canonicalRaw
    return raw === this.trainingRaw
  }

  readMeta(key: string): Promise<unknown> {
    return this.enqueue(() => readStoreValue(this.database, 'meta', key))
  }

  writeMeta(key: string, value: unknown): Promise<boolean> {
    return this.enqueue(async () => {
      try {
        await writeRepositoryRecords(this.database, [
          value === null
            ? { store: 'meta', type: 'delete', key }
            : { store: 'meta', type: 'put', key, value },
        ])
        return true
      } catch {
        return false
      }
    })
  }

  /**
   * Stages a complete sessions/settings/Training copy, validates it, then
   * points the database at that generation in one transaction. A failure
   * before the pointer leaves the previous data in place. The same transaction
   * refuses if any record of the previous data is not the one on screen.
   */
  replacePortableData(
    incoming: ReplacementData,
    expectedRevision: number,
    options: ReplacePortableOptions = {},
  ): Promise<ReplacePortableResult> {
    return this.enqueue(() => this.replacePortableNow(incoming, expectedRevision, options))
  }

  sessionsSnapshot(): SessionsSnapshot {
    return {
      data: this.sessions,
      raw: this.getCommittedSessionsRaw(),
      sourceVersion: SESSIONS_VERSION,
      legacyRaw: null,
    }
  }

  settingsSnapshot(): CheckedSettingsResult {
    return {
      ok: true,
      settings: this.settings,
      raw: this.settingsRaw,
      sourceVersion: SETTINGS_STORAGE_VERSION,
      memoryOnly: false,
    }
  }

  readTrainingLoad(): TrainingLoadResult {
    return { ok: true, data: this.training, raw: this.trainingRaw }
  }

  getSessionsData(): SessionsData {
    return this.sessions
  }

  getCommittedSessionsRaw(): string {
    if (this.sessionsRawDirty) {
      this.sessionsRaw = serializeSessionsData(this.sessions)
      this.sessionsRawDirty = false
    }
    return this.sessionsRaw
  }

  getCommittedSettingsRaw(): string {
    return this.settingsRaw
  }

  getCommittedTrainingRaw(): string | null {
    return this.trainingRaw
  }

  getMatchesData(): MatchesData {
    return this.matches
  }

  getCommittedMatchesRaw(): string {
    return this.matchesRaw
  }

  /** Test and diagnostics access to the planned blocks for one session. */
  sessionBlockCount(sessionId: string): number {
    return this.solveBlocks.get(sessionId)?.length ?? 0
  }

  /** Staged imports invalidate any outstanding edits based on the prior collection. */
  stageSessions(next: SessionsData): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(() => this.writeSessions(next, undefined, true)).catch(() => false)
  }

  saveSessions(next: SessionsData, base = this.sessions, timerIds?: ReadonlySet<string>): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(async () => {
      const merged = sessionChanges(base, next, this.sessions)
      return merged !== null && this.writeSessions(merged, timerIds)
    }).catch(() => false)
  }

  /**
   * Writes only when no other committed edit landed after `revision`.
   * A backup merge uses this so a stale snapshot cannot replace a later solve.
   */
  saveSessionsIfRevision(next: SessionsData, revision: number, timerIds?: ReadonlySet<string>): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(async () => {
      if (this.dataRevision !== revision) return false
      return this.writeSessions(next, timerIds)
    }).catch(() => false)
  }

  saveSettings(next: Settings, base = this.settings): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(() => this.writeSettings(fields(base, next, this.settings))).catch(() => false)
  }

  persistTraining(next: TrainingData, raw: string | null, base = this.training, restored?: TrainingAttempt, archiveId?: string, continueId?: string): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(async () => {
      if (!(await this.storedTrainingMatches())) return false
      const merged = trainingChanges(base, next, this.training, restored?.id)
      if (continueId === undefined && merged === next) return this.writeTraining(next, raw)
      // A starting tab may already have restored this attempt from its recovery copy.
      const missing = this.training.attempts.some(attempt => attempt.id === restored?.id) ? undefined : restored
      const checked = saveTraining(merged, this.trainingRaw, scratchStorage(this.trainingRaw), missing, archiveId, continueId)
      return checked.ok && this.writeTraining(merged, checked.raw)
    }).catch(() => false)
  }

  /** Commits only when no other tab has saved since `revision` was read. */
  saveSettingsIfRevision(next: Settings, revision: number): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(async () => this.dataRevision === revision && this.writeSettings(next)).catch(() => false)
  }

  /** Commits only when no other tab has saved since `revision` was read. */
  saveTrainingIfRevision(next: TrainingData, raw: string, revision: number): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(async () => {
      if (this.dataRevision !== revision || !(await this.storedTrainingMatches())) return false
      return this.writeTraining(next, raw)
    }).catch(() => false)
  }

  saveMatches(next: MatchesData, base = this.matches, scheduleCount = 0): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(async () => {
      const merged = matchChanges(base, next, this.matches)
      return merged !== null && this.writeMatches(merged, scheduleCount)
    }).catch(() => false)
  }

  saveMatchesIfRevision(next: MatchesData, revision: number, scheduleCount = 0): Promise<boolean> {
    if (isSiteResetInProgress()) return Promise.resolve(false)
    return this.enqueue(async () => {
      if (this.dataRevision !== revision) return false
      return this.writeMatches(next, scheduleCount)
    }).catch(() => false)
  }

  async restoreCanonical(
    key: 'sessions' | 'settings' | 'training' | 'matches',
    raw: string | null,
  ): Promise<boolean> {
    try {
      if (key === 'sessions') {
        if (raw === null) return this.saveSessions(loadSessions(emptyStorage()))
        const parsed = parseSessionsData(JSON.parse(raw))
        if (!parsed) return false
        return this.saveSessions(parsed)
      }
      if (key === 'settings') {
        if (raw === null) {
          const defaults = loadSettingsChecked(emptyStorage())
          if (!defaults.ok) return false
          return this.saveSettings(defaults.settings)
        }
        const parsed = JSON.parse(raw) as { settings?: unknown }
        const settings = parseSettingsData(parsed.settings)
        if (!settings) return false
        return this.saveSettings(settings)
      }
      if (key === 'matches') {
        if (raw === null) return this.saveMatches(createEmptyMatchesData())
        const parsed = parseMatchesData(JSON.parse(raw))
        if (!parsed.ok) return false
        return this.saveMatches(parsed.data)
      }
      if (raw === null) {
        const empty = loadTraining(emptyStorage())
        if (!empty.ok) return false
        return this.persistTraining(empty.data, null)
      }
      const training = loadTraining(scratchStorage(raw))
      if (!training.ok || training.raw === null) return false
      return this.persistTraining(training.data, training.raw)
    } catch {
      return false
    }
  }

  refresh(): Promise<void> {
    return this.enqueue(async () => undefined)
  }

  private nextRevision(): RepositoryWrite {
    return { store: 'meta', type: 'put', key: 'tabRevision',
      value: { version: 1, revision: this.dataRevision + 1 } }
  }

  private async catchUp(): Promise<boolean> {
    const latest = await storedRevision(this.database)
    if (latest === this.dataRevision) return false
    const generation = generationPointer(await readStoreValue(this.database, 'meta', GENERATION_KEY))
    const barrier = await readStoreValue(this.database, 'meta', 'tabReplacement')
    if (generation !== this.activeGeneration || latest < this.dataRevision ||
      (barrier !== undefined && (typeof barrier !== 'number' || barrier > this.dataRevision))) {
      window.dispatchEvent(new Event('cubelab:replaced'))
      throw Error('Data was replaced in another tab. Reload before continuing.')
    }
    const loaded = await this.readGeneration(this.activeGeneration)
    this.sessions = loaded.sessions
    this.sessionsRaw = loaded.sessionsRaw
    this.sessionsRawDirty = false
    this.settings = loaded.settings
    this.settingsRaw = loaded.settingsRaw
    this.training = loaded.training
    this.trainingRaw = loaded.trainingRaw
    this.matches = loaded.matches
    this.matchesRaw = loaded.matchesRaw
    this.solveBlocks = loaded.solveBlocks
    this.attemptBlocks = loaded.attemptBlocks
    this.storedCollection = loaded.storedCollection
    this.storedSettings = loaded.storedSettings
    this.storedTraining = loaded.storedTraining
    this.storedMatchesRecord = loaded.storedMatches
    this.dataRevision = latest
    return true
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(() => withWriter(async () => {
      const changed = await this.catchUp()
      const before = this.dataRevision
      try {
        return await work()
      } finally {
        if (before !== this.dataRevision) announceRevision(this.dataRevision)
        if (changed && typeof window !== 'undefined') {
          window.setTimeout(() => window.dispatchEvent(new Event(TAB_REFRESH)), 0)
        }
      }
    }))
    this.chain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async writeSessions(next: SessionsData, timerIds?: ReadonlySet<string>, replacing = false): Promise<boolean> {
    const added = referenceStableAppend(this.sessions, next)
    let raw: string | null = null
    if (added) {
      for (const solve of added) {
        try {
          if (!parseSolve(JSON.parse(JSON.stringify(solve)))) return false
        } catch {
          return false
        }
      }
    } else {
      try {
        raw = serializeSessionsData(next)
        if (!parseSessionsData(JSON.parse(raw))) return false
      } catch {
        return false
      }
    }
    const collection = collectionFrom(next)
    const writes: RepositoryWrite[] = [
      { store: 'collection', type: 'put', key: this.recordKey(), value: collection },
    ]
    const nextIds = new Set(next.sessions.map((session) => session.id))
    for (const [sessionId, blocks] of this.solveBlocks) {
      if (nextIds.has(sessionId)) continue
      for (const block of blocks) {
        writes.push({
          store: 'solveBlocks',
          type: 'delete',
          key: this.solveStorageKey(sessionId, block.blockIndex),
        })
      }
    }
    const nextBlocks = new Map<string, SolveBlock[]>()
    for (const session of next.sessions) {
      const previous = this.solveBlocks.get(session.id) ?? []
      const plan = planSolveBlocks(session.id, previous, session.solves)
      for (const blockIndex of plan.deleteIndexes) {
        writes.push({
          store: 'solveBlocks',
          type: 'delete',
          key: this.solveStorageKey(session.id, blockIndex),
        })
      }
      for (const block of plan.puts) {
        writes.push({
          store: 'solveBlocks',
          type: 'put',
          key: this.solveStorageKey(session.id, block.blockIndex),
          value: this.stampSolve(block),
        })
      }
      nextBlocks.set(session.id, applySolvePlan(previous, plan))
    }
    const onlySelection = writes.length === 1 && !replacing &&
      sameJson({ ...(this.storedCollection as CollectionRecord), activeSessionId: '' }, { ...collection, activeSessionId: '' })
    const expected = this.expectedSessionRecords(writes)
    if (replacing) writes.push({ store: 'meta', type: 'put', key: 'tabReplacement', value: this.dataRevision + 1 })
    let schedule: BackupScheduleState | undefined
    if (timerIds?.size) {
      const fresh = added ?? next.sessions.flatMap(session => session.solves.filter(s =>
        timerIds.has(s.id) && !this.sessions.sessions.some(old => old.solves.some(item => item.id === s.id))))
      const count = fresh.filter(s => timerIds.has(s.id)).length
      if (count) {
        schedule = await readScheduleRecord(this.database)
        if (schedule.mode !== 'off') {
          if (schedule.sealing) schedule.duringSeal += count
          else schedule.pending += count
          writes.push(scheduleWrite(schedule))
        }
      }
    }
    try {
      await writeRepositoryRecords(this.database, [...writes, this.nextRevision()], expected)
    } catch (error) {
      this.sessionsRefused = noteRefusal(error)
      return false
    }
    this.sessionsRefused = false
    this.sessions = next
    this.storedCollection = collection
    if (raw === null) this.sessionsRawDirty = true
    else {
      this.sessionsRaw = raw
      this.sessionsRawDirty = false
    }
    if (schedule && schedule.mode !== 'off') projectSchedule(schedule)
    this.solveBlocks = nextBlocks
    this.dataRevision += 1
    if (onlySelection) noteSelectionSaved(this.dataRevision - 1, this.dataRevision)
    return true
  }

  /**
   * The records a session save replaces, as this object last read or wrote
   * them. Peer tabs advance the revision, so catchUp() has already adopted
   * their writes. Only touched solve blocks are compared, so an append to a
   * long history still reads one block.
   */
  private expectedSessionRecords(writes: readonly RepositoryWrite[]): StoredExpectation[] {
    const blocks = new Map<IDBValidKey, SolveBlock>()
    for (const [sessionId, list] of this.solveBlocks) {
      for (const block of list) blocks.set(this.solveStorageKey(sessionId, block.blockIndex), block)
    }
    return writes.map(({ store, key }) => {
      if (store === 'collection') return { store, key, value: this.storedCollection }
      const block = blocks.get(key)
      return { store, key, value: block && this.stampSolve(block) }
    })
  }

  private async writeSettings(next: Settings): Promise<boolean> {
    let settings: Settings
    let raw: string
    try {
      raw = serializeSettingsData(next)
      const parsed = parseSettingsData(
        (JSON.parse(raw) as { settings?: unknown }).settings,
      )
      if (!parsed) return false
      settings = parsed
      raw = serializeSettingsData(settings)
    } catch {
      return false
    }
    try {
      await writeRepositoryRecords(this.database, [
        this.nextRevision(),
        { store: 'settings', type: 'put', key: this.recordKey(), value: settings },
      ], [{ store: 'settings', key: this.recordKey(), value: this.storedSettings }])
    } catch (error) {
      noteRefusal(error)
      return false
    }
    this.settings = settings
    this.storedSettings = settings
    this.settingsRaw = raw
    this.dataRevision += 1
    projectThemePreference(settings.theme)
    return true
  }

  private async writeTraining(next: TrainingData, raw: string | null): Promise<boolean> {
    let attempts: TrainingAttempt[]
    try {
      assertTrainingData(next)
      attempts = [...next.attempts]
    } catch {
      return false
    }
    const plan = planAttemptBlocks(this.attemptBlocks, attempts)
    const meta = trainingMeta(next, raw)
    const writes: RepositoryWrite[] = [
      {
        store: 'trainingMeta',
        type: 'put',
        key: this.recordKey(),
        value: meta,
      },
    ]
    for (const blockIndex of plan.deleteIndexes) {
      writes.push({
        store: 'trainingBlocks',
        type: 'delete',
        key: this.attemptStorageKey(blockIndex),
      })
    }
    for (const block of plan.puts) {
      writes.push({
        store: 'trainingBlocks',
        type: 'put',
        key: this.attemptStorageKey(block.blockIndex),
        value: this.stampAttempt(block),
      })
    }
    try {
      await writeRepositoryRecords(this.database, [...writes, this.nextRevision()])
    } catch {
      return false
    }
    this.training = next
    this.trainingRaw = raw
    this.storedTraining = meta
    this.attemptBlocks = applyAttemptPlan(this.attemptBlocks, plan)
    this.dataRevision += 1
    return true
  }

  private async writeMatches(next: MatchesData, scheduleCount = 0): Promise<boolean> {
    let matches: MatchesData
    let raw: string
    try {
      raw = serializeMatchesData(next)
      const parsed = parseMatchesData(JSON.parse(raw))
      if (!parsed.ok) return false
      matches = parsed.data
      raw = serializeMatchesData(matches)
    } catch {
      return false
    }
    const writes: RepositoryWrite[] = [
      { store: 'matches', type: 'put', key: this.recordKey(), value: matches },
    ]
    let schedule: BackupScheduleState | undefined
    if (scheduleCount > 0) {
      schedule = await readScheduleRecord(this.database)
      if (schedule.mode !== 'off') {
        if (schedule.sealing) schedule.duringSeal += scheduleCount
        else schedule.pending += scheduleCount
        writes.push(scheduleWrite(schedule))
      }
    }
    try {
      await writeRepositoryRecords(
        this.database,
        [...writes, this.nextRevision()],
        [{ store: 'matches', key: this.recordKey(), value: this.storedMatchesRecord }],
      )
    } catch (error) {
      noteRefusal(error)
      return false
    }
    if (schedule && schedule.mode !== 'off') projectSchedule(schedule)
    this.matches = matches
    this.storedMatchesRecord = matches
    this.matchesRaw = raw
    this.dataRevision += 1
    return true
  }

  private recordKey(): string {
    return this.activeGeneration ? generationRecordKey(this.activeGeneration) : 'current'
  }

  private solveStorageKey(sessionId: string, blockIndex: number): string {
    const base = solveBlockKey(sessionId, blockIndex)
    return this.activeGeneration ? `g:${this.activeGeneration}:${base}` : base
  }

  private attemptStorageKey(blockIndex: number): IDBValidKey {
    return this.activeGeneration ? `g:${this.activeGeneration}:${blockIndex}` : blockIndex
  }

  private stampSolve(block: SolveBlock): SolveBlock {
    if (!this.activeGeneration) return block
    return { ...block, generation: this.activeGeneration }
  }

  private stampAttempt(block: AttemptBlock): AttemptBlock {
    if (!this.activeGeneration) return block
    return { ...block, generation: this.activeGeneration }
  }

  private async readGeneration(generation: string | null): Promise<LoadedRepository> {
    return readStoredGeneration(this.database, generation)
  }

  private async discardInactive(): Promise<void> {
    await discardInactiveGenerations(this.database, this.activeGeneration)
  }

  private async replacePortableNow(
    incoming: ReplacementData,
    expectedRevision: number,
    options: ReplacePortableOptions,
  ): Promise<ReplacePortableResult> {
    if (expectedRevision !== this.dataRevision) {
      return {
        ok: false,
        error:
          'Local edits were saved after the restore began. Your edits were kept. Click Restore again to replace them.',
      }
    }
    const journal = loadReplacementJournal()
    if (journal.status === 'invalid' || (journal.status === 'ok' && journal.journal.phase === 'prepared')) {
      return {
        ok: false,
        error:
          journal.status === 'invalid'
            ? `${journal.message} Local data was not changed.`
            : 'Another replacement is still being committed. Local data was not changed.',
      }
    }
    const normalized = normalizePortable({
      sessions: incoming.sessions,
      settings: incoming.settings ?? this.settings,
      ...(incoming.training ? { training: incoming.training } : {}),
      ...(incoming.matches ? { matches: incoming.matches } : {}),
    }, this.training, this.matches)
    if (!normalized.ok) return normalized
    const trainingRaw = incoming.training ? serializeTrainingData(normalized.data.training) : this.trainingRaw
    const { signal, onProgress } = options
    const generation = crypto.randomUUID().toLowerCase()
    const keptGeneration = this.activeGeneration
    const fail = async (error: string): Promise<ReplacePortableResult> => {
      try {
        await discardInactiveGenerations(this.database, keptGeneration)
      } catch {
        return {
          ok: false,
          error: `${error} The previous data is still active. Reload CubeLab if a later backup restore is refused.`,
        }
      }
      return { ok: false, error }
    }
    try {
      await writeRepositoryRecords(this.database, [
        {
          store: 'meta',
          type: 'put',
          key: RESTORE_STAGING_KEY,
          value: {
            format: RESTORE_STAGING_FORMAT,
            version: RESTORE_STAGING_VERSION,
            generation,
          },
        },
      ])
      const writes = generationWrites(generation, normalized.data, trainingRaw)
      const chunkSize = Math.max(1, options.chunkSize ?? 32)
      for (let index = 0; index < writes.length; index += chunkSize) {
        if (options.interruptAtChunk === Math.floor(index / chunkSize)) {
          throw new Error('interrupted')
        }
        signal?.throwIfAborted()
        await writeRepositoryRecords(this.database, writes.slice(index, index + chunkSize))
        onProgress?.(Math.min(1, (index + chunkSize) / writes.length))
      }
      if (options.corruptBeforeReadback) {
        await writeRepositoryRecords(this.database, [
          {
            store: 'collection',
            type: 'put',
            key: generationRecordKey(generation),
            value: { activeSessionId: 'damaged', sessions: [] },
          },
        ])
      }
      const stored = await readRepositoryRecords(this.database, generation)
      if (!storedCopyMatches(stored, generation, normalized.data)) {
        return fail(
          'The restored copy did not match the backup. Local data was not changed.',
        )
      }
      const schedule = await readScheduleRecord(this.database)
      const reset = options.keepSchedule ? schedule : { ...schedule, pending: 0, duringSeal: 0, awaiting: [], sealing: false,
        sealToken: schedule.sealToken + 1 }
      try {
        await options.beforeActivate?.()
      } catch (error) {
        return fail(`${error instanceof Error ? error.message : 'CubeLab was busy.'} Local data was not changed.`)
      }
      signal?.throwIfAborted()
      await writeRepositoryRecords(this.database, [
        this.nextRevision(),
        scheduleWrite(reset),
        {
          store: 'meta',
          type: 'put',
          key: GENERATION_KEY,
          value: {
            format: GENERATION_FORMAT,
            version: GENERATION_VERSION,
            active: generation,
          },
        },
        { store: 'meta', type: 'delete', key: RESTORE_STAGING_KEY },
      ], this.currentRecords())
      projectSchedule(reset)
    } catch (error) {
      if (signal?.aborted) return fail(CANCELLED_REPLACEMENT)
      if (noteRefusal(error)) return fail(CHANGED_REPLACEMENT)
      const message =
        error instanceof Error && error.message === 'interrupted'
          ? 'Restoring the backup was interrupted. Local data was not changed.'
          : error instanceof Error && /match|validated|Training|session/i.test(error.message)
            ? `${error.message} Local data was not changed.`
            : 'The new copy could not be saved. Local data was not changed.'
      return fail(message)
    }
    this.activeGeneration = generation
    this.sessions = normalized.data.sessions
    this.sessionsRawDirty = true
    this.settings = normalized.data.settings
    this.settingsRaw = serializeSettingsData(normalized.data.settings)
    this.training = normalized.data.training
    this.trainingRaw = trainingRaw
    this.storedTraining = trainingMeta(normalized.data.training, trainingRaw)
    this.matches = normalized.data.matches
    this.matchesRaw = serializeMatchesData(normalized.data.matches)
    this.storedMatchesRecord = normalized.data.matches
    this.solveBlocks = solveBlocksFor(generation, normalized.data.sessions)
    this.attemptBlocks = attemptBlocksFor(normalized.data.training, generation)
    this.storedCollection = collectionFrom(normalized.data.sessions)
    this.storedSettings = normalized.data.settings
    this.dataRevision += 1
    projectThemePreference(normalized.data.settings.theme)
    if (options.crashAfterPointer) {
      throw new Error('crash after activation')
    }
    let cleanupWarning: string | null = null
    try {
      await this.discardInactive()
    } catch {
      cleanupWarning =
        'The backup was restored. An older local copy is still stored and can be removed the next time CubeLab opens.'
    }
    return {
      ok: true,
      sessions: this.sessions,
      settings: this.settings,
      training: this.training,
      trainingRaw: this.trainingRaw ?? serializeTrainingData(this.training),
      matches: this.matches,
      matchesRaw: this.matchesRaw,
      revision: this.dataRevision,
      cleanupWarning,
    }
  }
}

/** Reads and validates one complete stored copy. Also runs in the backup worker. */
export async function readStoredGeneration(
  database: IDBDatabase,
  generation: string | null,
): Promise<LoadedRepository> {
  return assembleLoaded(await readRepositoryRecords(database, generation), generation)
}

export function openLocalRepository(factory?: IDBFactory): Promise<OpenRepositoryResult> {
  return withWriter(() => openUnderLock(factory))
}

async function openUnderLock(
  factory?: IDBFactory,
): Promise<OpenRepositoryResult> {
  if (factory === undefined && typeof indexedDB === 'undefined') {
    return { status: 'blocked', message: UNAVAILABLE }
  }
  let database: IDBDatabase
  try {
    database = await openRepositoryDatabase(factory)
  } catch (error) {
    if (isNewerDatabaseError(error)) return { status: 'blocked', message: NEWER }
    return { status: 'blocked', message: UNAVAILABLE }
  }
  let records: Awaited<ReturnType<typeof readRepositoryRecords>>
  try {
    records = await readRepositoryRecords(database)
  } catch {
    database.close()
    return { status: 'blocked', message: CORRUPT }
  }
  const migration = migrationRecord(records.migration)
  if (migration && migration.version !== MIGRATION_VERSION) {
    database.close()
    return { status: 'blocked', message: NEWER }
  }
  if (migration?.format !== undefined && migration.format !== MIGRATION_FORMAT) {
    database.close()
    return { status: 'blocked', message: NEWER }
  }
  const generationState = generationPointer(records.generation)
  if (generationState === 'newer') {
    database.close()
    return { status: 'blocked', message: NEWER }
  }
  if (generationState === 'corrupt') {
    database.close()
    return { status: 'blocked', message: CORRUPT }
  }
  if (!migration || migration.status !== 'active') {
    if (typeof generationState === 'string') {
      database.close()
      return { status: 'blocked', message: CORRUPT }
    }
    return { status: 'needs-migration', database }
  }
  try {
    const activeId = typeof generationState === 'string' ? generationState : null
    if (activeId) {
      const key = generationRecordKey(activeId)
      records.collection = await readStoreValue(database, 'collection', key)
      records.settings = await readStoreValue(database, 'settings', key)
      records.trainingMeta = await readStoreValue(database, 'trainingMeta', key)
      records.matches = await readStoreValue(database, 'matches', key)
    }
    const loaded = assembleLoaded(records, activeId)
    try {
      await discardInactiveGenerations(database, activeId)
    } catch {
      // The active generation is already valid. Leftover copies can be removed later.
    }
    installApplicationRepository(ApplicationRepository.fromLoaded(database, loaded, await storedRevision(database)))
    return { status: 'active' }
  } catch {
    database.close()
    return { status: 'blocked', message: CORRUPT }
  }
}

/** Drops the active database so the next load rebuilds it from localStorage. */
export function retireIndexedRepository(): Promise<boolean> {
  closeApplicationRepository()
  if (typeof indexedDB === 'undefined') return Promise.resolve(true)
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(REPOSITORY_DB_NAME)
    request.onsuccess = () => resolve(true)
    request.onerror = () => resolve(false)
    request.onblocked = () => resolve(false)
  })
}

export async function migrateLocalStorageInto(
  database: IDBDatabase,
  storage: StorageLike | null,
  options: {
    onPhase?: (phase: 'staged' | 'before-activate') => void | Promise<void>
    now?: number
  } = {},
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!storage) return { ok: false, message: UNAVAILABLE }
  const archived = readSourceArchive(storage)
  if (!archived.ok) {
    return {
      ok: false,
      message:
        'Saved history could not be read safely. The original data has been kept. Retry after browser storage recovers.',
    }
  }
  const sessionsChecked = loadSessionsChecked(storage)
  if (!sessionsChecked.ok && sessionsChecked.reason !== 'absent') {
    return { ok: false, message: sessionsChecked.message }
  }
  const settingsChecked = loadSettingsChecked(storage)
  if (!settingsChecked.ok) return { ok: false, message: settingsChecked.message }
  const trainingChecked = loadTraining(storage)
  if (!trainingChecked.ok) return { ok: false, message: trainingChecked.error }
  let matches: MatchesData = createEmptyMatchesData()
  let matchesRawText: string | null = null
  try {
    matchesRawText = storage.getItem(MATCHES_STORAGE_KEY)
  } catch {
    return { ok: false, message: UNAVAILABLE }
  }
  if (matchesRawText !== null) {
    try {
      const parsedMatches = parseMatchesData(JSON.parse(matchesRawText))
      if (!parsedMatches.ok) return { ok: false, message: parsedMatches.error }
      matches = parsedMatches.data
    } catch {
      return { ok: false, message: 'Saved match history could not be read safely.' }
    }
  }

  const sessions = sessionsChecked.ok ? sessionsChecked.data : loadSessions(storage)
  const settings = settingsChecked.settings
  const training = trainingChecked.data
  const trainingWasAbsent = trainingChecked.raw === null
  const now = options.now ?? Date.now()
  const fingerprint = sourceFingerprint(archived.entries)
  const archive: SourceArchiveRecord = {
    format: SOURCE_ARCHIVE_FORMAT,
    version: SOURCE_ARCHIVE_VERSION,
    createdAt: now,
    entries: archived.entries,
  }
  const staged: MigrationRecord = {
    format: MIGRATION_FORMAT,
    version: MIGRATION_VERSION,
    status: 'staged',
    sourceFingerprint: fingerprint,
    archivedAt: now,
  }
  try {
    const existing = await readRepositoryRecords(database)
    await writeRepositoryRecords(
      database,
      recordsFor(
        sessions,
        settings,
        training,
        trainingWasAbsent ? null : serializeTrainingData(training),
        matches,
        archive,
        staged,
        existing,
      ),
    )
    await options.onPhase?.('staged')
    const readBack = await readRepositoryRecords(database)
    const loaded = assembleLoaded(readBack)
    if (!sameContent(sessions, settings, training, matches, loaded)) {
      return {
        ok: false,
        message:
          'The local database did not match the saved history. The original data has been kept.',
      }
    }
    await options.onPhase?.('before-activate')
    const active: MigrationRecord = { ...staged, status: 'active' }
    await writeRepositoryRecords(database, [
      { store: 'meta', type: 'put', key: MIGRATION_KEY, value: active },
    ])
  } catch (error) {
    const message =
      error instanceof Error && /kept|match|validated/i.test(error.message)
        ? error.message
        : 'CubeLab could not finish moving saved history into its local database. The original data has been kept.'
    return { ok: false, message }
  }
  const readBack = await readRepositoryRecords(database)
  const migration = migrationRecord(readBack.migration)
  if (!migration || migration.status !== 'active') {
    return {
      ok: false,
      message:
        'CubeLab could not activate the local database. The original data has been kept.',
    }
  }
  const loaded = assembleLoaded(readBack)
  installApplicationRepository(ApplicationRepository.fromLoaded(database, loaded, await storedRevision(database)))
  projectThemePreference(loaded.settings.theme)
  return { ok: true }
}

function recordsFor(
  sessions: SessionsData,
  settings: Settings,
  training: TrainingData,
  trainingRaw: string | null,
  matches: MatchesData,
  archive: SourceArchiveRecord,
  migration: MigrationRecord,
  existing: Awaited<ReturnType<typeof readRepositoryRecords>>,
): RepositoryWrite[] {
  const writes: RepositoryWrite[] = []
  for (const candidate of existing.solveBlocks) {
    const block = candidate as SolveBlock
    if (!block || typeof block.sessionId !== 'string') continue
    writes.push({
      store: 'solveBlocks',
      type: 'delete',
      key: solveBlockKey(block.sessionId, block.blockIndex),
    })
  }
  for (const candidate of existing.trainingBlocks) {
    const block = candidate as AttemptBlock
    if (!block || !Number.isInteger(block.blockIndex)) continue
    writes.push({ store: 'trainingBlocks', type: 'delete', key: block.blockIndex })
  }
  writes.push(
    { store: 'archive', type: 'put', key: SOURCE_ARCHIVE_KEY, value: archive },
    { store: 'meta', type: 'put', key: MIGRATION_KEY, value: migration },
    { store: 'collection', type: 'put', key: COLLECTION_KEY, value: collectionFrom(sessions) },
    { store: 'settings', type: 'put', key: SETTINGS_KEY, value: settings },
    {
      store: 'trainingMeta',
      type: 'put',
      key: TRAINING_META_KEY,
      value: trainingMeta(training, trainingRaw),
    },
    {
      store: 'matches',
      type: 'put',
      key: MATCHES_KEY,
      value: matches,
    },
  )
  for (const session of sessions.sessions) {
    const plan = planSolveBlocks(session.id, [], session.solves)
    for (const block of plan.puts) {
      writes.push({
        store: 'solveBlocks',
        type: 'put',
        key: solveBlockKey(session.id, block.blockIndex),
        value: block,
      })
    }
  }
  const attempts = planAttemptBlocks([], training.attempts)
  for (const block of attempts.puts) {
    writes.push({
      store: 'trainingBlocks',
      type: 'put',
      key: block.blockIndex,
      value: block,
    })
  }
  return writes
}

function collectionFrom(data: SessionsData): CollectionRecord {
  return {
    activeSessionId: data.activeSessionId,
    sessions: data.sessions.map(sessionMeta),
    ...(data.customEvents && data.customEvents.length > 0
      ? { customEvents: data.customEvents }
      : {}),
    ...(data.sessionOrder ? { sessionOrder: data.sessionOrder } : {}),
    ...(data.sessionTransfers && data.sessionTransfers.length > 0
      ? { sessionTransfers: data.sessionTransfers }
      : {}),
  }
}

/** Tells the page when a save was refused, as opposed to a storage failure. */
function noteRefusal(error: unknown): boolean {
  if (!(error instanceof StoredDataChangedError)) return false
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(STORED_DATA_CHANGED))
  return true
}

function sessionMeta(session: Session): SessionMeta {
  const { solves, ...meta } = session
  return { ...meta, solveCount: solves.length }
}

function trainingMeta(
  data: TrainingData,
  canonicalRaw: string | null,
): Omit<TrainingData, 'attempts'> & { attemptCount: number; canonicalRaw: string | null } {
  const { attempts, ...meta } = data
  return { ...meta, attemptCount: attempts.length, canonicalRaw }
}

type StoredRecords = Awaited<ReturnType<typeof readRepositoryRecords>>

function assembleSessions(
  records: StoredRecords,
  generation: string | null,
): { sessions: SessionsData; solveBlocks: Map<string, SolveBlock[]> } {
  const collection = records.collection as CollectionRecord | undefined
  if (!collection || !Array.isArray(collection.sessions)) {
    throw new Error('Saved history could not be validated.')
  }
  const solveBlocks = new Map<string, SolveBlock[]>()
  for (const candidate of records.solveBlocks) {
    if (storedGeneration(candidate) !== generation) continue
    const block = candidate as SolveBlock
    if (
      !block ||
      typeof block.sessionId !== 'string' ||
      !Number.isInteger(block.blockIndex) ||
      !Array.isArray(block.solves)
    ) {
      throw new Error('Saved history could not be validated.')
    }
    const list = solveBlocks.get(block.sessionId) ?? []
    list.push(block)
    solveBlocks.set(block.sessionId, list)
  }
  const sessions: Session[] = collection.sessions.map((meta) => {
    const { solveCount, ...session } = meta
    const solves = solvesFromBlocks(solveBlocks.get(session.id) ?? [])
    if (solves.length !== solveCount) {
      throw new Error('Saved history could not be validated.')
    }
    return { ...session, solves }
  })
  const data: SessionsData = {
    activeSessionId: collection.activeSessionId,
    sessions,
    ...(collection.customEvents && collection.customEvents.length > 0
      ? { customEvents: collection.customEvents }
      : {}),
    ...(collection.sessionOrder ? { sessionOrder: collection.sessionOrder } : {}),
    ...(collection.sessionTransfers && collection.sessionTransfers.length > 0
      ? { sessionTransfers: collection.sessionTransfers }
      : {}),
  }
  return { sessions: data, solveBlocks }
}

function assembleSettings(records: StoredRecords): Settings {
  const settings = parseSettingsData(records.settings)
  if (!settings) throw new Error('Saved settings could not be validated.')
  return settings
}

function assembleTraining(
  records: StoredRecords,
  generation: string | null,
): { training: TrainingData; attemptBlocks: AttemptBlock[]; canonicalRaw: unknown } {
  const attemptBlocks: AttemptBlock[] = []
  for (const candidate of records.trainingBlocks) {
    if (storedGeneration(candidate) !== generation) continue
    const block = candidate as AttemptBlock
    if (!block || !Number.isInteger(block.blockIndex) || !Array.isArray(block.attempts)) {
      throw new Error('Training data could not be validated.')
    }
    attemptBlocks.push(block)
  }
  const meta = records.trainingMeta as
    | (Omit<TrainingData, 'attempts'> & {
        attemptCount?: number
        canonicalRaw?: string | null
      })
    | undefined
  if (!meta) throw new Error('Training data could not be validated.')
  const { attemptCount, canonicalRaw, ...trainingFields } = meta
  const attempts = attemptsFromBlocks(attemptBlocks)
  if (attemptCount !== undefined && attempts.length !== attemptCount) {
    throw new Error('Training data could not be validated.')
  }
  const training = { ...trainingFields, attempts } as TrainingData
  assertTrainingData(training)
  return { training, attemptBlocks, canonicalRaw }
}

function assembleMatches(records: StoredRecords): MatchesData {
  if (records.matches === undefined) return createEmptyMatchesData()
  const parsed = parseMatchesData(records.matches)
  if (!parsed.ok) throw new Error('Saved match history could not be validated.')
  return parsed.data
}

function assembleLoaded(records: StoredRecords, generation: string | null = null): LoadedRepository {
  const { sessions, solveBlocks } = assembleSessions(records, generation)
  // Validate the exact bytes this repository will treat as committed, and keep
  // them: serializing the whole history twice doubles a startup cost.
  const sessionsRaw = serializeSessionsData(sessions)
  if (!parseSessionsData(JSON.parse(sessionsRaw))) {
    throw new Error('Saved history could not be validated.')
  }
  const settings = assembleSettings(records)
  const { training, attemptBlocks, canonicalRaw } = assembleTraining(records, generation)
  const matches = assembleMatches(records)
  const trainingRaw =
    canonicalRaw === null
      ? null
      : typeof canonicalRaw === 'string'
        ? canonicalRaw
        : serializeTrainingData(training)
  return {
    sessions,
    sessionsRaw,
    settings,
    settingsRaw: serializeSettingsData(settings),
    training,
    trainingRaw,
    matches,
    matchesRaw: serializeMatchesData(matches),
    solveBlocks,
    attemptBlocks,
    activeGeneration: generation,
    storedCollection: records.collection,
    storedSettings: records.settings,
    storedTraining: records.trainingMeta,
    storedMatches: records.matches,
  }
}

function storedGeneration(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const generation = (value as { generation?: unknown }).generation
  return typeof generation === 'string' ? generation : null
}

function generationPointer(value: unknown): string | null | 'newer' | 'corrupt' {
  if (value == null) return null
  if (typeof value !== 'object') return 'corrupt'
  const record = value as { format?: unknown; version?: unknown; active?: unknown }
  if (record.format !== GENERATION_FORMAT) return 'newer'
  if (record.version !== GENERATION_VERSION) return 'newer'
  if (
    typeof record.active !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      record.active,
    )
  ) {
    return 'corrupt'
  }
  return record.active.toLowerCase()
}

function normalizePortable(
  incoming: Pick<PortableRepositoryData, 'sessions' | 'settings'> & Partial<PortableRepositoryData>,
  currentTraining: TrainingData,
  currentMatches: MatchesData,
): { ok: true; data: PortableRepositoryData } | { ok: false; error: string } {
  try {
    const sessions = parseSessionsData(JSON.parse(serializeSessionsData(incoming.sessions)))
    if (!sessions) {
      return { ok: false, error: 'The backup sessions could not be validated. Local data was not changed.' }
    }
    const settings = parseSettingsData(
      (JSON.parse(serializeSettingsData(incoming.settings)) as { settings?: unknown }).settings,
    )
    if (!settings) {
      return { ok: false, error: 'The backup settings could not be validated. Local data was not changed.' }
    }
    let trainingData = currentTraining
    if (incoming.training) {
      const training = parseTrainingBackupSection(createTrainingBackupSection(incoming.training))
      if (!training.ok) {
        return { ok: false, error: `${training.error} Local data was not changed.` }
      }
      trainingData = training.section.data
    }
    let matchesData = currentMatches
    if (incoming.matches) {
      const matches = parseMatchesBackupSection(createMatchesBackupSection(incoming.matches))
      if (!matches.ok) {
        return { ok: false, error: `${matches.error} Local data was not changed.` }
      }
      matchesData = matches.section.data
    }
    return {
      ok: true,
      data: { sessions, settings, training: trainingData, matches: matchesData },
    }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `${error.message} Local data was not changed.`
          : 'The backup could not be validated. Local data was not changed.',
    }
  }
}

function generationWrites(generation: string, data: PortableRepositoryData, trainingRaw: string | null): RepositoryWrite[] {
  const key = generationRecordKey(generation)
  const writes: RepositoryWrite[] = [
    { store: 'collection', type: 'put', key, value: collectionFrom(data.sessions) },
    { store: 'settings', type: 'put', key, value: data.settings },
    {
      store: 'trainingMeta',
      type: 'put',
      key,
      value: trainingMeta(data.training, trainingRaw),
    },
    { store: 'matches', type: 'put', key, value: data.matches },
  ]
  for (const session of data.sessions.sessions) {
    const plan = planSolveBlocks(session.id, [], session.solves)
    for (const block of plan.puts) {
      writes.push({
        store: 'solveBlocks',
        type: 'put',
        key: `g:${generation}:${solveBlockKey(session.id, block.blockIndex)}`,
        value: { ...block, generation },
      })
    }
  }
  for (const block of planAttemptBlocks([], data.training.attempts).puts) {
    writes.push({
      store: 'trainingBlocks',
      type: 'put',
      key: `g:${generation}:${block.blockIndex}`,
      value: { ...block, generation },
    })
  }
  return writes
}

function solveBlocksFor(generation: string, sessions: SessionsData): Map<string, SolveBlock[]> {
  const blocks = new Map<string, SolveBlock[]>()
  for (const session of sessions.sessions) {
    blocks.set(
      session.id,
      planSolveBlocks(session.id, [], session.solves).puts.map((block) => ({
        ...block,
        generation,
      })),
    )
  }
  return blocks
}

function attemptBlocksFor(training: TrainingData, generation: string): AttemptBlock[] {
  return planAttemptBlocks([], training.attempts).puts.map((block) => ({
    ...block,
    generation,
  }))
}

function isInactiveGenerationKey(key: IDBValidKey, active: string | null): boolean {
  const text = typeof key === 'string' ? key : null
  if (active === null) return text !== null && text.startsWith('g:')
  if (text === generationRecordKey(active)) return false
  if (text !== null && text.startsWith(`g:${active}:`)) return false
  return true
}

async function discardInactiveGenerations(
  database: IDBDatabase,
  active: string | null,
): Promise<void> {
  await deleteRepositoryRecords(
    database,
    ['collection', 'solveBlocks', 'settings', 'trainingMeta', 'trainingBlocks', 'matches'],
    (key) => isInactiveGenerationKey(key, active),
  )
  const staging = await readStoreValue(database, 'meta', RESTORE_STAGING_KEY)
  if (staging !== undefined) {
    await writeRepositoryRecords(database, [
      { store: 'meta', type: 'delete', key: RESTORE_STAGING_KEY },
    ])
  }
}

/**
 * True when the stored copy equals data that was already validated. Equal data
 * needs no second validation, so the history is not serialized again.
 */
function storedCopyMatches(records: StoredRecords, generation: string, expected: PortableRepositoryData): boolean {
  return (
    sameJson(expected.sessions, assembleSessions(records, generation).sessions) &&
    sameJson(expected.settings, assembleSettings(records)) &&
    sameJson(expected.training, assembleTraining(records, generation).training) &&
    sameJson(expected.matches, assembleMatches(records))
  )
}

function sameContent(
  sessions: SessionsData,
  settings: Settings,
  training: TrainingData,
  matches: MatchesData,
  loaded: LoadedRepository,
): boolean {
  return (
    sameJson(sessions, loaded.sessions) &&
    sameJson(settings, loaded.settings) &&
    sameJson(training, loaded.training) &&
    sameJson(matches, loaded.matches)
  )
}

function migrationRecord(value: unknown): MigrationRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Partial<MigrationRecord>
  if (record.format !== MIGRATION_FORMAT && record.format !== undefined) {
    return {
      format: MIGRATION_FORMAT,
      version: -1,
      status: 'staged',
      sourceFingerprint: '',
      archivedAt: 0,
    }
  }
  if (record.version !== MIGRATION_VERSION) {
    return {
      format: MIGRATION_FORMAT,
      version: typeof record.version === 'number' ? record.version : -1,
      status: 'staged',
      sourceFingerprint: '',
      archivedAt: 0,
    }
  }
  if (record.status !== 'staged' && record.status !== 'active') return null
  return record as MigrationRecord
}

function readSourceArchive(
  storage: StorageLike,
): { ok: true; entries: SourceArchiveRecord['entries'] } | { ok: false } {
  const keys = [
    SESSIONS_STORAGE_KEY,
    SOLVES_STORAGE_KEY,
    SETTINGS_STORAGE_KEY,
    TRAINING_STORAGE_KEY,
    MATCHES_STORAGE_KEY,
    PENDING_COMPLETION_STORAGE_KEY,
    ...pendingEntryKeys(storage),
  ]
  const entries: SourceArchiveRecord['entries'] = {}
  for (const key of keys) {
    try {
      const raw = storage.getItem(key)
      entries[key] = { present: raw !== null, raw }
    } catch {
      return { ok: false }
    }
  }
  return { ok: true, entries }
}

function pendingEntryKeys(storage: StorageLike): string[] {
  const listed = storage as StorageLike & {
    length?: number
    key?: (index: number) => string | null
  }
  if (typeof listed.length !== 'number' || typeof listed.key !== 'function') return []
  const keys: string[] = []
  for (let index = 0; index < listed.length; index += 1) {
    const key = listed.key(index)
    if (key?.startsWith(PENDING_COMPLETION_ENTRY_PREFIX)) keys.push(key)
  }
  return keys
}

function sourceFingerprint(entries: SourceArchiveRecord['entries']): string {
  const parts = Object.keys(entries)
    .sort()
    .map((key) => {
      const entry = entries[key]
      return `${key}:${entry?.present ? archiveChecksum(entry.raw ?? '') : 'absent'}`
    })
  return archiveChecksum(parts.join('\n'))
}

function applySolvePlan(
  previous: readonly SolveBlock[],
  plan: { puts: readonly SolveBlock[]; deleteIndexes: readonly number[] },
): SolveBlock[] {
  const deleted = new Set(plan.deleteIndexes)
  const next = previous.filter((block) => !deleted.has(block.blockIndex))
  for (const block of plan.puts) {
    const index = next.findIndex((candidate) => candidate.blockIndex === block.blockIndex)
    if (index === -1) next.push(block)
    else next[index] = block
  }
  return next
}

function applyAttemptPlan(
  previous: readonly AttemptBlock[],
  plan: { puts: readonly AttemptBlock[]; deleteIndexes: readonly number[] },
): AttemptBlock[] {
  const deleted = new Set(plan.deleteIndexes)
  const next = previous.filter((block) => !deleted.has(block.blockIndex))
  for (const block of plan.puts) {
    const index = next.findIndex((candidate) => candidate.blockIndex === block.blockIndex)
    if (index === -1) next.push(block)
    else next[index] = block
  }
  return next
}

function emptyStorage(): StorageLike {
  return {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  }
}

function scratchStorage(raw: string | null): StorageLike {
  const values = new Map<string, string>()
  if (raw !== null) values.set(TRAINING_STORAGE_KEY, raw)
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
    removeItem: (key) => {
      values.delete(key)
    },
  }
}
