/**
 * Recovery copies of settings, session and Training preference edits.
 *
 * These edits are on screen before IndexedDB commits them, so a reload or closed
 * tab in between would lose them. Each tab keeps the fields it changed, with the
 * values they had before. Startup applies a field only while the saved value is
 * still one of those, so a newer change from another tab always wins.
 */
import type { Session, SessionsData, Settings } from '../types'
import { createId } from './id'
import { isActiveTombstone, loadLocalDeletionsChecked } from './localDeletions'
import { getApplicationRepository } from './repository/authority'
import type { ApplicationRepository } from './repository/repository'
import { same } from './repository/tabChanges'
import { sortSessionsByOrder } from './sessions'
import { isSiteResetInProgress } from './siteReset'
import { parseSessionsData, parseSettingsData, SESSIONS_VERSION, SETTINGS_STORAGE_VERSION } from './storage'
import { saveTraining, TRAINING_STORAGE_KEY } from './training/storage'
import type { TrainingData, TrainingPreferences } from './training/types'

export const PENDING_EDITS_PREFIX = 'cubelab:pending-edits:v1:'
export const PENDING_EDITS_VERSION = 1

const DATA_VERSIONS = { sessions: SESSIONS_VERSION, settings: SETTINGS_STORAGE_VERSION, training: 1 } as const
type Kind = keyof typeof DATA_VERSIONS
interface KindData { sessions: SessionsData; settings: Settings; training: TrainingPreferences }

/** One value, or nothing when the field was absent. JSON has no `undefined`. */
type Slot = readonly [] | readonly [unknown]
interface FieldEdit { from: Slot[]; to: Slot }
type RecordEdits = Record<string, FieldEdit>
type Fields = Record<string, unknown>

interface PendingEdits {
  version: typeof PENDING_EDITS_VERSION
  kind: Kind
  /** Schema of the edited data. Edits never cross a schema change. */
  dataVersion: number
  at: number
  /** The saved data the first edit started from. A later restore or import voids the edits. */
  generation: string | null
  revision: number
  created: Session[]
  /** Field edits by session ID or Training set ID; '' holds the top level. */
  records: Record<string, RecordEdits>
}

// Solves have their own recovery copies, and an event change also rewrites solves.
const NOT_KEPT = new Set(['id', 'solves', 'event', 'sessions', 'sessionTransfers', 'customEvents', 'sets'])

function recordsOf<K extends Kind>(kind: K, data: KindData[K]): Map<string, object> {
  const records = new Map<string, object>([['', data]])
  if (kind === 'sessions') for (const session of (data as SessionsData).sessions) records.set(session.id, session)
  if (kind === 'training') for (const [id, set] of Object.entries((data as TrainingPreferences).sets)) records.set(id, set)
  return records
}

const slot = (record: object, field: string): Slot => {
  const value = (record as Fields)[field]
  return value === undefined ? [] : [value]
}

function browserStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

/** One tab's unsaved edits of one kind. Nothing is stored until the first edit. */
export function createPendingEditLog<K extends Kind>(kind: K) {
  const key = `${PENDING_EDITS_PREFIX}${kind}:${createId()}`
  let edits: PendingEdits | null = null
  let count = 0

  const clear = () => {
    if (!edits) return
    edits = null
    try { browserStorage()?.removeItem(key) } catch { /* Startup finds the values saved. */ }
  }
  return {
    /** Call when the edit is shown, before its save starts. */
    record(before: KindData[K], after: KindData[K]): void {
      const repository = getApplicationRepository()
      if (!repository || isSiteResetInProgress()) return
      count++
      const next: PendingEdits = edits ?? {
        version: PENDING_EDITS_VERSION, kind, dataVersion: DATA_VERSIONS[kind], at: Date.now(),
        generation: repository.dataGeneration(), revision: repository.contentRevision(), created: [], records: {},
      }
      const old = recordsOf(kind, before)
      for (const [id, record] of recordsOf(kind, after)) {
        const previous = old.get(id)
        if (!previous) {
          next.created.push({ ...record as Session, solves: [] })
          continue
        }
        const known = next.records[id]
        if (previous === record && !known) continue
        const changes: RecordEdits = { ...known }
        for (const field of new Set([...Object.keys(previous), ...Object.keys(record), ...Object.keys(changes)])) {
          if (NOT_KEPT.has(field)) continue
          const edit = changes[field]
          const last = edit?.to ?? slot(previous, field)
          const to = slot(record, field)
          if (!same(last, to)) changes[field] = { from: [...edit?.from ?? [], last], to }
        }
        if (Object.keys(changes).length) next.records[id] = changes
      }
      if (!next.created.length && !Object.keys(next.records).length) return
      edits = next
      try { browserStorage()?.setItem(key, JSON.stringify(next)) } catch {
        // Storage is full or blocked: the edit is only as safe as its normal save.
      }
    },
    /** Names the edits a save starting now includes. */
    mark: () => count,
    /** Drops the copy once a save that included every edit has committed. */
    release(mark: number): void { if (mark === count) clear() },
    /** A restore or import replaced the data these edits belonged to. */
    clear,
  }
}

interface StoredEdits { readonly key: string; readonly raw: string; readonly edits: PendingEdits }

const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)
const isSlot = (value: unknown): value is Slot => Array.isArray(value) && value.length <= 1

/** Damaged entries and newer versions are left where they are. */
function parseEdits(raw: string): PendingEdits | null {
  let value: unknown
  try { value = JSON.parse(raw) } catch { return null }
  if (!isRecord(value) || value.version !== PENDING_EDITS_VERSION || !Object.hasOwn(DATA_VERSIONS, String(value.kind)) ||
    typeof value.dataVersion !== 'number' || value.dataVersion > DATA_VERSIONS[value.kind as Kind] ||
    typeof value.at !== 'number' || typeof value.revision !== 'number' ||
    (value.generation !== null && typeof value.generation !== 'string') ||
    !Array.isArray(value.created) || !value.created.every(item => isRecord(item) && typeof item.id === 'string') ||
    !isRecord(value.records) || !Object.values(value.records).every(record => isRecord(record) &&
      Object.values(record).every(edit => isRecord(edit) && isSlot(edit.to) && Array.isArray(edit.from) && edit.from.every(isSlot)))) return null
  return value as unknown as PendingEdits
}

function storedEdits(storage: Storage, kind: Kind): StoredEdits[] {
  const found: StoredEdits[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (!key?.startsWith(`${PENDING_EDITS_PREFIX}${kind}:`)) continue
    const raw = storage.getItem(key)
    const edits = raw === null ? null : parseEdits(raw)
    if (edits?.kind === kind) found.push({ key, raw: raw!, edits })
  }
  return found.sort((a, b) => a.edits.at - b.edits.at)
}

/** Sets each edited field whose saved value is still one the edit started from. */
function applyFields<T extends object>(record: T, edits: RecordEdits | undefined): T {
  let next: Fields | null = null
  for (const [field, { from, to }] of Object.entries(edits ?? {})) {
    if (NOT_KEPT.has(field)) continue
    const saved = slot(record, field)
    if (same(saved, to) || !from.some(value => same(value, saved))) continue
    next ??= { ...record } as Fields
    if (to.length) next[field] = to[0]
    else delete next[field]
  }
  return (next as T | null) ?? record
}

function applySettings(settings: Settings, edits: PendingEdits): Settings {
  const next = applyFields(settings, edits.records[''])
  if (next === settings) return settings
  // The parser replaces an invalid value with a default. Keep the saved one instead.
  const parsed = parseSettingsData(next)
  return parsed && same(parsed, next) ? next : settings
}

function applyTraining(preferences: TrainingPreferences, edits: PendingEdits): TrainingPreferences {
  const next = applyFields(preferences, edits.records[''])
  const oll = applyFields(next.sets.oll, edits.records.oll)
  const pll = applyFields(next.sets.pll, edits.records.pll)
  return oll === next.sets.oll && pll === next.sets.pll ? next : { ...next, sets: { ...next.sets, oll, pll } }
}

function applySessions(data: SessionsData, edits: PendingEdits, deleted: ReadonlySet<string>): SessionsData {
  const saved = new Set(data.sessions.map(session => session.id))
  const sessions = [...data.sessions, ...edits.created.filter(session => !saved.has(session.id) && !deleted.has(session.id))]
    .flatMap(session => {
      const next = applyFields(session, edits.records[session.id])
      if (next === session && saved.has(session.id)) return session
      // The parser drops or replaces invalid details. Solves are not involved.
      const parsed = parseSessionsData({ activeSessionId: next.id, sessions: [{ ...next, solves: [] }] })?.sessions[0]
      const valid = parsed && Object.keys(edits.records[session.id] ?? {}).every(field => same(slot(parsed, field), slot(next, field)))
      if (saved.has(session.id)) return valid ? next : session
      return valid ? parsed : []
    })
  const top = applyFields(data, edits.records[''])
  if (top === data && sessions.length === data.sessions.length && sessions.every((session, index) => session === data.sessions[index])) return data
  const next = { ...top, sessions }
  if (!sessions.some(session => session.id === next.activeSessionId)) next.activeSessionId = data.activeSessionId
  if (next.sessionOrder !== data.sessionOrder) {
    const parsed = parseSessionsData({ ...next, sessions: sessions.map(session => ({ ...session, solves: [] })) })
    if (same(parsed?.sessionOrder, next.sessionOrder)) next.sessions = sortSessionsByOrder(sessions, next.sessionOrder)
    else next.sessionOrder = data.sessionOrder
  }
  return next
}

async function replay(repository: ApplicationRepository, storage: Storage, kind: Kind): Promise<void> {
  // Another tab's save changes the revision; read everything again then.
  for (let tries = 0; tries < 5; tries++) {
    const stored = storedEdits(storage, kind)
    if (!stored.length) return
    const replaced = await repository.readMeta('tabReplacement')
    const generation = repository.dataGeneration()
    const revision = repository.contentRevision()
    const current = stored.map(entry => entry.edits).filter(edits => edits.generation === generation &&
      edits.dataVersion === DATA_VERSIONS[kind] && !(typeof replaced === 'number' && edits.revision < replaced))

    let saved: boolean | null = null
    if (kind === 'settings') {
      const settings = repository.settingsSnapshot()
      if (!settings.ok) return
      const next = current.reduce(applySettings, settings.settings)
      if (next !== settings.settings) saved = await repository.saveSettingsIfRevision(next, revision)
    } else if (kind === 'sessions') {
      const deletions = loadLocalDeletionsChecked(storage)
      if (!deletions.ok) return
      const deleted = new Set(deletions.data.tombstones
        .filter(item => item.kind === 'session' && isActiveTombstone(item)).map(item => item.id))
      const data = repository.getSessionsData()
      const next = current.reduce((value, edits) => applySessions(value, edits, deleted), data)
      if (next !== data) saved = await repository.saveSessionsIfRevision(next, revision)
    } else {
      const loaded = repository.readTrainingLoad()
      if (!loaded.ok) return
      const preferences = current.reduce(applyTraining, loaded.data.preferences)
      if (preferences !== loaded.data.preferences) {
        const next: TrainingData = { ...loaded.data, preferences }
        const checked = saveTraining(next, loaded.raw, {
          getItem: key => key === TRAINING_STORAGE_KEY ? loaded.raw : null, setItem: () => undefined,
        })
        if (!checked.ok) return
        saved = await repository.saveTrainingIfRevision(next, checked.raw, revision)
      }
    }
    if (saved === false) {
      if (repository.contentRevision() === revision) return
      continue
    }
    // A tab that is still open may have added an edit since; keep its entry.
    for (const { key, raw } of stored) if (storage.getItem(key) === raw) storage.removeItem(key)
    return
  }
}

/**
 * Applies edits a closed or reloaded tab could not save. Never blocks startup:
 * after a failure the copies stay for the next start.
 */
export async function applyPendingEdits(): Promise<void> {
  const repository = getApplicationRepository()
  const storage = browserStorage()
  if (!repository || !storage || isSiteResetInProgress()) return
  for (const kind of ['settings', 'sessions', 'training'] as const) {
    try { await replay(repository, storage, kind) } catch { /* Kept for the next start. */ }
  }
}
