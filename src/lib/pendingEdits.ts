/**
 * Recovery copies of settings, session and Training edits.
 *
 * These edits are on screen before IndexedDB commits them, so a reload or closed
 * tab in between would lose them. Each tab keeps the fields it changed, with the
 * values they had before. Startup applies a field only while the saved value is
 * still one of those, so a newer change from another tab always wins. New solves
 * and new Training attempts have recovery copies of their own.
 */
import type { PuzzleEvent, Session, SessionsData, Settings } from '../types'
import { createId } from './id'
import { isActiveTombstone, loadLocalDeletionsChecked } from './localDeletions'
import { getApplicationRepository } from './repository/authority'
import type { ApplicationRepository } from './repository/repository'
import { same } from './repository/tabChanges'
import { reassignSessionsEvent } from './customEvents'
import { sortSessionsByOrder } from './sessions'
import { isSiteResetInProgress } from './siteReset'
import { parseSessionsData, parseSettingsData, SESSIONS_VERSION, SETTINGS_STORAGE_VERSION } from './storage'
import { recognitionCounts } from './training/calibration'
import { trainingSetPreferences, withSetPreferences } from './training/setPreferences'
import { saveTraining, TRAINING_STORAGE_KEY } from './training/storage'
import { TRAINING_SETS, type TrainingAttempt, type TrainingData } from './training/types'
import { isTrainingRecordDeleted, loadTrainingDeletions, type TrainingDeletionState } from './trainingDeletion'

export const PENDING_EDITS_PREFIX = 'cubelab:pending-edits:v1:'
export const PENDING_EDITS_VERSION = 1

const DATA_VERSIONS = { sessions: SESSIONS_VERSION, settings: SETTINGS_STORAGE_VERSION, training: 1 } as const
type Kind = keyof typeof DATA_VERSIONS
interface KindData { sessions: SessionsData; settings: Settings; training: TrainingData }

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
  /** New sessions without solves, or new and restored Training records by the IDs below. */
  created: (Session | { id: string; value: unknown })[]
  /**
   * Field edits by session ID, Training set ID, or `preset:`, `calibration:` or
   * `attempt:` and the record's ID; '' holds the top level.
   */
  records: Record<string, RecordEdits>
}

// Solves have their own recovery copies. An event change also rewrites solves, so it is replayed as a whole.
const NOT_KEPT = new Set(['id', 'solves', 'sessions', 'sessionTransfers', 'customEvents', 'sets'])
const NOT_A_FIELD = new Set([...NOT_KEPT, 'event'])

/** What a result correction changes. It is kept and applied as one value. */
const CORRECTION_FIELDS = ['result', 'resultCorrectedAt', 'attribution', 'estimatedRecognitionExecutionMs',
  'estimateUnavailableReason'] as const
const correctionOf = (attempt: TrainingAttempt) => ({ correction: Object.fromEntries(CORRECTION_FIELDS
  .filter(field => attempt[field] !== undefined).map(field => [field, attempt[field]])) })

interface Change { readonly id: string; readonly before: object | undefined; readonly after: object }

function changesById(prefix: string, before: readonly { id: string }[], after: readonly { id: string }[]): Change[] {
  if (before === after) return []
  const old = new Map(before.map(item => [item.id, item]))
  return after.map(item => ({ id: prefix + item.id, before: old.get(item.id), after: item }))
}

function trainingRecordChanges(before: TrainingData, after: TrainingData, restored?: TrainingAttempt): Change[] {
  const old = before.preferences, next = after.preferences
  return [
    { id: '', before: old, after: next },
    ...TRAINING_SETS.map(id => ({ id, before: trainingSetPreferences(old, id), after: trainingSetPreferences(next, id) })),
    ...changesById('preset:', before.presets, after.presets),
    ...changesById('calibration:', before.calibrations, after.calibrations),
    // A new attempt has its own recovery copy. An attempt brought back by Undo is kept here.
    ...changesById('attempt:', before.attempts, after.attempts).flatMap(({ id, before: was, after: now }) =>
      was && was !== now ? [{ id, before: correctionOf(was as TrainingAttempt), after: correctionOf(now as TrainingAttempt) }] : []),
    ...(restored ? [{ id: `attempt:${restored.id}`, before: undefined, after: restored }] : []),
  ]
}

const slot = (record: object, field: string): Slot => {
  const value = (record as Fields)[field]
  return value === undefined ? [] : [value]
}

function browserStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

/** One tab's unsaved edits of one kind. Nothing is stored until the first edit. */
let leaving = false
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { leaving = true })
  window.addEventListener('pageshow', () => { leaving = false })
}
/**
 * WebKit rejects the saves that are still waiting when the page is left, and the
 * page can still run code then. Those edits are not refused: startup applies them.
 */
export const isLeavingPage = () => leaving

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
    record(before: KindData[K], after: KindData[K], restored?: TrainingAttempt): void {
      const repository = getApplicationRepository()
      if (!repository || isSiteResetInProgress()) return
      count++
      const next: PendingEdits = edits ?? {
        version: PENDING_EDITS_VERSION, kind, dataVersion: DATA_VERSIONS[kind], at: Date.now(),
        generation: repository.dataGeneration(), revision: repository.contentRevision(), created: [], records: {},
      }
      const changed = kind === 'training'
        ? trainingRecordChanges(before as TrainingData, after as TrainingData, restored)
        : [{ id: '', before, after }, ...(kind === 'sessions'
          ? changesById('', (before as SessionsData).sessions, (after as SessionsData).sessions) : [])]
      for (const { id, before: previous, after: record } of changed) {
        if (!previous) {
          if (next.created.some(known => known.id === id)) continue
          next.created.push(kind === 'sessions' ? { ...record as Session, solves: [] } : { id, value: record })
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
    if (NOT_A_FIELD.has(field)) continue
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

type FitsTraining = (next: TrainingData, restored?: TrainingAttempt) => boolean

/** Applies each edit on its own, so one that no longer fits cannot hold back the others. */
function applyTraining(data: TrainingData, edits: PendingEdits, deletions: TrainingDeletionState, fits: FitsTraining): TrainingData {
  let next = data
  const apply = (candidate: TrainingData) => { if (candidate !== next && fits(candidate)) next = candidate }
  const created = new Map((edits.created as { id: string; value: unknown }[]).map(item => [item.id, item.value]))
  const missing = <T extends { id: string }>(prefix: string, saved: readonly T[]) => [...created]
    .filter(([id]) => id.startsWith(prefix) && !saved.some(item => prefix + item.id === id)).map(([, value]) => value as T)

  for (const calibration of missing('calibration:', next.calibrations)) {
    // The renewal rules count from the attempts recorded when it was measured.
    apply({ ...next, recognitionCounts: recognitionCounts(next), calibrations: [...next.calibrations, calibration] })
  }
  for (const preset of missing('preset:', next.presets)) {
    if (!isTrainingRecordDeleted(deletions, 'preset', preset.id)) apply({ ...next, presets: [...next.presets, preset] })
  }
  for (const preset of next.presets) {
    const edited = applyFields(preset, edits.records[`preset:${preset.id}`])
    if (edited !== preset) apply({ ...next, presets: next.presets.map(item => item.id === preset.id ? edited : item) })
  }
  for (const attempt of next.attempts) {
    const corrected = applyCorrection(attempt, edits)
    if (corrected !== attempt) apply({ ...next, attempts: next.attempts.map(item => item === attempt ? corrected : item) })
  }
  for (const setId of TRAINING_SETS) {
    const saved = trainingSetPreferences(next.preferences, setId)
    const edited = applyFields(saved, edits.records[setId])
    if (edited !== saved) apply({ ...next, preferences: withSetPreferences(next.preferences, setId, edited) })
  }
  const preferences = applyFields(next.preferences, edits.records[''])
  if (preferences !== next.preferences) apply({ ...next, preferences })
  return next
}

function applyCorrection(attempt: TrainingAttempt, edits: PendingEdits): TrainingAttempt {
  const records = edits.records[`attempt:${attempt.id}`]
  const saved = correctionOf(attempt)
  const next = records ? applyFields(saved, records) : saved
  if (next === saved) return attempt
  const kept = Object.fromEntries(Object.entries(attempt).filter(([field]) => !(CORRECTION_FIELDS as readonly string[]).includes(field)))
  return { ...kept, ...next.correction } as unknown as TrainingAttempt
}

/** Puts one attempt back where Undo showed it. Each needs a save of its own. */
function restoreAttempt(data: TrainingData, current: readonly PendingEdits[], deletions: TrainingDeletionState, fits: FitsTraining) {
  for (const edits of current) for (const item of edits.created as { id: string; value: TrainingAttempt }[]) {
    if (!item.id.startsWith('attempt:')) continue
    if (data.attempts.some(attempt => attempt.id === item.value.id) || isTrainingRecordDeleted(deletions, 'attempt', item.value.id)) continue
    const restored = applyCorrection(item.value, edits)
    const index = data.attempts.findIndex(attempt => attempt.createdAt > restored.createdAt)
    const attempts = data.attempts.toSpliced(index < 0 ? data.attempts.length : index, 0, restored)
    const next = { ...data, attempts, visits: data.visits.map(visit => visit.id === restored.visitId && !(visit.session && visit.endedAt !== null)
      ? { ...visit, attemptIds: attempts.filter(attempt => attempt.visitId === visit.id).map(attempt => attempt.id) } : visit) }
    if (fits(next, restored)) return { next, restored }
  }
  return null
}

/**
 * Changes a session's event and its solves together, only while the session is
 * as this tab saw it: another tab's newer solve must keep its own event.
 */
function applyEvent(saved: Session, next: Session, edits: PendingEdits): Session {
  const { event, updatedAt } = edits.records[saved.id] ?? {}
  if (!event?.to.length) return next
  // An absent event means 3×3.
  if (!event.from.some(([value = '333']) => value === (saved.event ?? '333')) ||
    !updatedAt?.from.some(value => same(value, slot(saved, 'updatedAt')))) {
    // The event stays as saved, and so does the note of who changed it.
    const { event: _unused, ...stamps } = next.fieldUpdates ?? {}
    const stamp = saved.fieldUpdates?.event
    return next.fieldUpdates ? { ...next, fieldUpdates: { ...stamps, ...(stamp ? { event: stamp } : {}) } } : next
  }
  const by = next.fieldUpdates?.event
  const changed = reassignSessionsEvent({ activeSessionId: next.id, sessions: [next] }, [next.id], event.to[0] as PuzzleEvent,
    by?.updatedAt ?? next.updatedAt, by?.editorId)?.sessions[0]
  return changed ? { ...changed, updatedAt: next.updatedAt, ...(next.fieldUpdates ? { fieldUpdates: next.fieldUpdates } : {}) } : next
}

function applySessions(data: SessionsData, edits: PendingEdits, deleted: ReadonlySet<string>): SessionsData {
  const saved = new Set(data.sessions.map(session => session.id))
  const created = (edits.created as Session[]).filter(session => !saved.has(session.id) && !deleted.has(session.id))
  const sessions = [...data.sessions, ...created]
    .flatMap(session => {
      const next = applyEvent(session, applyFields(session, edits.records[session.id]), edits)
      if (next === session && saved.has(session.id)) return session
      // The parser drops or replaces invalid details. Solves are not involved.
      const parsed = parseSessionsData({ activeSessionId: next.id, sessions: [{ ...next, solves: [] }] })?.sessions[0]
      const valid = parsed && Object.keys(edits.records[session.id] ?? {}).every(field =>
        same(slot(session, field), slot(next, field)) || same(slot(parsed, field), slot(next, field)))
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
  // Attempts brought back by Undo follow the other edits, one save each.
  let restoring = false
  for (let refused = 0; refused < 5;) {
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
      const deletions = loadTrainingDeletions(storage)
      if (!deletions) return
      const check = (next: TrainingData, restored?: TrainingAttempt) => saveTraining(next, loaded.raw, {
        getItem: key => key === TRAINING_STORAGE_KEY ? loaded.raw : null, setItem: () => undefined,
      }, restored)
      const fits: FitsTraining = (next, restored) => check(next, restored).ok
      const undone = restoring ? restoreAttempt(loaded.data, current, deletions, fits) : null
      const next = restoring ? undone?.next ?? loaded.data
        : current.reduce((data, edits) => applyTraining(data, edits, deletions, fits), loaded.data)
      if (next !== loaded.data) {
        const checked = check(next, undone?.restored)
        if (!checked.ok) return
        saved = await repository.saveTrainingIfRevision(next, checked.raw, revision)
      }
    }
    if (saved === false) {
      if (repository.contentRevision() === revision) return
      refused++
      continue
    }
    if (kind === 'training' && (saved || !restoring)) {
      restoring = true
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
