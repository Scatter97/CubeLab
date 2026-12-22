/**
 * Device-local "back up after a PB" switches: one each for single, ao5 and
 * ao12. All are on until switched off, upload only while Google Drive is
 * connected, and are not part of a backup, so a restore cannot change them.
 *
 * They have their own record because older builds reject an unknown field or
 * mode in the schedule record, and that check also guards timer saves.
 *
 * A personal best is a faster single, ao5 or ao12 than every earlier one for
 * that event, across all sessions. The first mark only sets a baseline.
 */
import type { AverageTrimming, Session, Solve } from '../types'
import type { ApplicationRepository } from './repository/repository'
import { BACKUP_SCHEDULE_EVENT } from './backupSchedule'
import { isSiteResetInProgress } from './siteReset'
import { calculateAverageFromTimes, effectiveTimeMs } from './stats'

/** The key keeps its suffix; the payload is v2. */
export const PERSONAL_BEST_BACKUP_KEY = 'cubelab:backup-after-pb:v1'

export const PERSONAL_BEST_KINDS = ['single', 'ao5', 'ao12'] as const
export type PersonalBestKind = (typeof PERSONAL_BEST_KINDS)[number]
const SIZES: Record<PersonalBestKind, number> = { single: 1, ao5: 5, ao12: 12 }

export interface PersonalBestBackupState {
  version: 2
  enabled: Record<PersonalBestKind, boolean>
  /** Timer solves saved while any switch is on. The other fields are positions in it. */
  solves: number
  /** Position of the newest personal best of each kind, or 0. */
  latest: Record<PersonalBestKind, number>
  /** Position when the newest snapshot was taken. */
  sealed: number
  /** Position covered by the newest verified upload or by a restore. */
  covered: number
}

function each<T>(value: (kind: PersonalBestKind) => T): Record<PersonalBestKind, T> {
  return { single: value('single'), ao5: value('ao5'), ao12: value('ao12') }
}

const DEFAULT: PersonalBestBackupState = {
  version: 2, enabled: each(() => true), solves: 0, latest: each(() => 0), sealed: 0, covered: 0,
}
/** An unreadable record may have been an opt-out, so it never uploads. */
const UNREADABLE: PersonalBestBackupState = { ...DEFAULT, enabled: each(() => false) }

export function loadPersonalBestBackup(): PersonalBestBackupState {
  try {
    const raw = localStorage.getItem(PERSONAL_BEST_BACKUP_KEY)
    if (raw === null) return DEFAULT
    const value = JSON.parse(raw)
    if (value?.version !== 1 && value?.version !== 2) return UNREADABLE
    // v1 had one switch and one position for all three kinds.
    const v1 = value.version === 1
    const enabled = each<unknown>(kind => v1 ? value.enabled : value.enabled?.[kind])
    const latest = each<unknown>(kind => v1 ? value.latest : value.latest?.[kind])
    const { solves, sealed, covered } = value
    if (!Object.values(enabled).every(item => typeof item === 'boolean')) return UNREADABLE
    if (![solves, sealed, covered, ...Object.values(latest)].every(n => Number.isSafeInteger(n) && n >= 0 && n <= solves)) return UNREADABLE
    return {
      version: 2,
      enabled: enabled as PersonalBestBackupState['enabled'],
      solves,
      latest: latest as PersonalBestBackupState['latest'],
      sealed,
      covered,
    }
  } catch {
    return UNREADABLE
  }
}

function change(patch: (state: PersonalBestBackupState) => Partial<PersonalBestBackupState>): void {
  if (isSiteResetInProgress()) return
  const state = loadPersonalBestBackup()
  try {
    localStorage.setItem(PERSONAL_BEST_BACKUP_KEY, JSON.stringify({ ...state, ...patch(state) }))
  } catch {
    // Device-local, like the schedule. A failed write leaves the last good copy.
    return
  }
  window.dispatchEvent(new Event(BACKUP_SCHEDULE_EVENT))
}

function anyEnabled(state = loadPersonalBestBackup()): boolean {
  return PERSONAL_BEST_KINDS.some(kind => state.enabled[kind])
}

export function personalBestBackupDue(state = loadPersonalBestBackup()): boolean {
  return PERSONAL_BEST_KINDS.some(kind => state.enabled[kind] && state.latest[kind] > state.covered)
}

/** Forgets a waiting best of this kind only; the others stay due. */
export function setPersonalBestBackup(kind: PersonalBestKind, enabled: boolean): void {
  change(state => ({
    enabled: { ...state.enabled, [kind]: enabled },
    latest: { ...state.latest, [kind]: 0 },
  }))
}

/** Call before reading the snapshot: any best noted by then is already saved. */
export function sealPersonalBests(): void {
  if (anyEnabled()) change(state => ({ sealed: state.solves }))
}

/** A verified upload covers only what its snapshot contained. */
export function coverSealedPersonalBests(): void {
  if (anyEnabled()) change(state => ({ covered: Math.max(state.covered, state.sealed) }))
}

/** A restore replaces the history, so nothing is waiting any more. */
export function resetPersonalBests(): void {
  if (anyEnabled()) change(state => ({ covered: state.solves }))
}

type Times = readonly (number | null)[]

function resultAt(times: Times, start: number, size: number, trimming: AverageTrimming): number | null {
  if (size === 1) return times[start] ?? null
  const result = calculateAverageFromTimes(times.slice(start, start + size), size, trimming)
  return result?.status === 'value' ? result.ms : null
}

/** Which of these kinds this saved solve set a new best in, for its event. */
export function personalBestKinds(
  sessions: readonly Session[],
  solveId: string,
  trimming: AverageTrimming,
  kinds: readonly PersonalBestKind[] = PERSONAL_BEST_KINDS,
): PersonalBestKind[] {
  let home: Session | undefined
  let solve: Solve | undefined
  for (const session of sessions) {
    solve = session.solves.find(item => item.id === solveId)
    if (solve) {
      home = session
      break
    }
  }
  if (!home || !solve) return []
  const event = solve.event
  const timesOf = (solves: readonly Solve[]) => solves.filter(item => item.event === event).map(effectiveTimeMs)
  const own = timesOf(home.solves.slice(home.solves.indexOf(solve)))
  let others: Times[] | undefined

  return kinds.filter(kind => {
    const size = SIZES[kind]
    const latest = resultAt(own, 0, size, trimming)
    if (latest === null) return false
    others ??= sessions.filter(session => session !== home).map(session => timesOf(session.solves))
    let previous = false
    for (const times of [own, ...others]) {
      for (let start = times === own ? 1 : 0; start + size <= times.length; start += 1) {
        const earlier = resultAt(times, start, size, trimming)
        if (earlier === null) continue
        // Usually a recent window already ties or beats it, so this stops early.
        if (earlier <= latest) return false
        previous = true
      }
    }
    return previous
  })
}

/** Run after the save commits, outside the stop-to-save path. */
export function notePersonalBests(repository: ApplicationRepository, solveIds: ReadonlySet<string>): void {
  if (solveIds.size === 0 || !anyEnabled()) return
  window.setTimeout(() => {
    const { sessions } = repository.getSessionsData()
    const loaded = repository.settingsSnapshot()
    if (!loaded.ok) return
    const { averageTrimBetter: better, averageTrimWorse: worse } = loaded.settings
    const { enabled } = loadPersonalBestBackup()
    const kinds = PERSONAL_BEST_KINDS.filter(kind => enabled[kind])
    const best = new Set([...solveIds].flatMap(id => personalBestKinds(sessions, id, { better, worse }, kinds)))
    change(state => {
      const solves = state.solves + solveIds.size
      return { solves, latest: each(kind => best.has(kind) ? solves : state.latest[kind]) }
    })
  }, 0)
}
