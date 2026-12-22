/**
 * Device-local "back up after a personal best" switch. It is on until switched
 * off, uploads only while Google Drive is connected, and is not part of a
 * backup, so a restore cannot change it.
 *
 * It has its own record because older builds reject an unknown field or mode in
 * the schedule record, and that check also guards timer saves.
 *
 * A personal best is a faster single, ao5 or ao12 than every earlier one for
 * that event, across all sessions. The first mark only sets a baseline.
 */
import type { AverageTrimming, Session, Solve } from '../types'
import type { ApplicationRepository } from './repository/repository'
import { BACKUP_SCHEDULE_EVENT } from './backupSchedule'
import { isSiteResetInProgress } from './siteReset'
import { calculateAverageFromTimes, effectiveTimeMs } from './stats'

export const PERSONAL_BEST_BACKUP_KEY = 'cubelab:backup-after-pb:v1'
const AVERAGE_SIZES = [5, 12] as const

export interface PersonalBestBackupState {
  version: 1
  enabled: boolean
  /** Timer solves saved while enabled. The other fields are positions in it. */
  solves: number
  /** Position of the newest personal best. */
  latest: number
  /** Position when the newest snapshot was taken. */
  sealed: number
  /** Position covered by the newest verified upload or by a restore. */
  covered: number
}

const DEFAULT: PersonalBestBackupState = { version: 1, enabled: true, solves: 0, latest: 0, sealed: 0, covered: 0 }
/** An unreadable record may have been an opt-out, so it never uploads. */
const UNREADABLE: PersonalBestBackupState = { ...DEFAULT, enabled: false }

export function loadPersonalBestBackup(): PersonalBestBackupState {
  try {
    const raw = localStorage.getItem(PERSONAL_BEST_BACKUP_KEY)
    if (raw === null) return DEFAULT
    const value = JSON.parse(raw) as PersonalBestBackupState | null
    if (value?.version !== 1 || typeof value.enabled !== 'boolean') return UNREADABLE
    const { enabled, solves, latest, sealed, covered } = value
    if (![solves, latest, sealed, covered].every(n => Number.isSafeInteger(n) && n >= 0 && n <= solves)) return UNREADABLE
    return { version: 1, enabled, solves, latest, sealed, covered }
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

export function personalBestBackupDue(state = loadPersonalBestBackup()): boolean {
  return state.enabled && state.latest > state.covered
}

export function setPersonalBestBackup(enabled: boolean): void {
  change(state => ({ enabled, covered: state.solves }))
}

/** Call before reading the snapshot: any best noted by then is already saved. */
export function sealPersonalBests(): void {
  if (loadPersonalBestBackup().enabled) change(state => ({ sealed: state.solves }))
}

/** A verified upload covers only what its snapshot contained. */
export function coverSealedPersonalBests(): void {
  if (loadPersonalBestBackup().enabled) change(state => ({ covered: Math.max(state.covered, state.sealed) }))
}

/** A restore replaces the history, so nothing is waiting any more. */
export function resetPersonalBests(): void {
  if (loadPersonalBestBackup().enabled) change(state => ({ covered: state.solves }))
}

type Times = readonly (number | null)[]

function resultAt(times: Times, start: number, size: number, trimming: AverageTrimming): number | null {
  if (size === 1) return times[start] ?? null
  const result = calculateAverageFromTimes(times.slice(start, start + size), size, trimming)
  return result?.status === 'value' ? result.ms : null
}

/** Whether this saved solve set a new single, ao5 or ao12 for its event. */
export function isPersonalBest(sessions: readonly Session[], solveId: string, trimming: AverageTrimming): boolean {
  let home: Session | undefined
  let solve: Solve | undefined
  for (const session of sessions) {
    solve = session.solves.find(item => item.id === solveId)
    if (solve) {
      home = session
      break
    }
  }
  if (!home || !solve) return false
  const event = solve.event
  const timesOf = (solves: readonly Solve[]) => solves.filter(item => item.event === event).map(effectiveTimeMs)
  const own = timesOf(home.solves.slice(home.solves.indexOf(solve)))
  let others: Times[] | undefined

  return [1, ...AVERAGE_SIZES].some(size => {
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
  if (solveIds.size === 0 || !loadPersonalBestBackup().enabled) return
  window.setTimeout(() => {
    const { sessions } = repository.getSessionsData()
    const loaded = repository.settingsSnapshot()
    if (!loaded.ok) return
    const { averageTrimBetter: better, averageTrimWorse: worse } = loaded.settings
    const best = [...solveIds].some(id => isPersonalBest(sessions, id, { better, worse }))
    change(state => {
      const solves = state.solves + solveIds.size
      return best ? { solves, latest: solves } : { solves }
    })
  }, 0)
}
