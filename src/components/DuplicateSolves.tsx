import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { knownBackupSolveKeys, loadBackupSolveKeys } from '../lib/backupSolveKeys'
import type { DriveTransport } from '../lib/driveTransport'
import type { ListedFullBackup } from '../lib/fullBackup'
import { getApplicationRepository } from '../lib/repository/authority'
import { subscribeToSaves } from '../lib/repository/tabLocks'
import { countDuplicateSolves, solveKeys, type SolveKeys } from '../lib/solveKeys'
import type { SessionsData } from '../types'

/** Without it a row cannot tell that it is on screen, so it reads nothing. */
const canSeeRows = () => typeof IntersectionObserver !== 'undefined'

let local: { sessions: SessionsData; revision: number; keys: SolveKeys } | null = null

/** Every row compares with the same local solves, so they are read once per saved change. */
function localSolveKeys(): SolveKeys | null {
  const repository = getApplicationRepository()
  if (!repository) return null
  const sessions = repository.getSessionsData()
  const revision = repository.contentRevision()
  if (local?.sessions !== sessions || local.revision !== revision) {
    local = { sessions, revision, keys: solveKeys(sessions.sessions) }
  }
  return local.keys
}

/**
 * How many solves of a listed backup this browser already has. The backup is
 * read only while its row is on screen, and only the first time.
 */
export function DuplicateSolves({ backup, transport, paused = false }: {
  backup: ListedFullBackup
  transport: DriveTransport
  /** Another Drive operation is running. */
  paused?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const revision = useSyncExternalStore(subscribeToSaves, () => getApplicationRepository()?.contentRevision() ?? null)
  const [, setReads] = useState(0)
  const [failed, setFailed] = useState(false)
  const keys = knownBackupSolveKeys(backup.sha256)
  const duplicates = useMemo(() => {
    const here = revision === null ? null : localSolveKeys()
    if (!here) return null
    if (here.ids.length === 0 || backup.solves === 0) return 0
    return keys ? countDuplicateSolves(here, keys) : null
  }, [backup.solves, keys, revision])
  const needed = duplicates === null && keys === undefined && revision !== null

  useEffect(() => {
    const row = ref.current
    if (!needed || paused || !row || !canSeeRows()) return
    const reading = new AbortController()
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      setFailed(false)
      loadBackupSolveKeys(transport, backup, reading.signal).then(
        () => { if (!reading.signal.aborted) setReads((count) => count + 1) },
        () => { if (!reading.signal.aborted) setFailed(true) },
      )
    })
    observer.observe(row)
    return () => {
      observer.disconnect()
      reading.abort()
    }
  }, [backup, needed, paused, transport])

  if (revision === null || backup.solves === 0 || (duplicates === null && !canSeeRows())) return null
  const added = backup.solves - (duplicates ?? 0)
  return (
    <span ref={ref} className="drive-backup-duplicates" data-testid="drive-backup-duplicates"
      title="Duplicates are solves in this backup that are already in this browser.">
      {duplicates !== null
        ? `${duplicates.toLocaleString()} duplicate ${duplicates === 1 ? 'solve' : 'solves'} · ${added.toLocaleString()} new to this browser`
        : failed || keys === null ? 'Duplicate solves could not be counted' : 'Counting duplicate solves…'}
    </span>
  )
}
