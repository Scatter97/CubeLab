import { useCallback, useEffect, useRef, useState } from 'react'
import type { DriveTransport } from '../lib/driveTransport'
import { isFullBackupBusy } from '../lib/fullBackupDrive'
import { closeApplicationRepository } from '../lib/repository/authority'
import { BUSY_MESSAGE, exclusiveActivity } from '../lib/repository/tabLocks'
import {
  beginSiteResetGate,
  createFailedSiteResetResult,
  createSiteResetRunId,
  publishSiteResetSignal,
  resetSiteStorage,
  subscribeToSiteReset,
  waitForSyncIdle,
  type SiteResetSignal,
  type SiteResetStorageResult,
} from '../lib/siteReset'
import type { UseToastResult } from './useToast'

/** Resets all site data from this tab, and locks this tab while another resets. */
export function useSiteReset(driveTransport: DriveTransport | null, showToast: UseToastResult['showToast']) {
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'resetting' | 'failed'>('idle')
  const [result, setResult] = useState<SiteResetStorageResult | null>(null)
  /** Another tab is resetting, so this one is locked. */
  const [remotePhase, setRemotePhase] = useState<'begin' | 'failed' | null>(null)
  const runIdRef = useRef<string | null>(null)
  const runningRef = useRef(false)

  useEffect(() => {
    return subscribeToSiteReset((signal) => {
      // Ignore our own broadcast; the initiating tab handles its phases
      // directly and must be able to show retry/failure UI.
      if (signal.runId === runIdRef.current) return
      if (signal.phase === 'begin') {
        // Another tab owns the reset. Stop this tab's writes and Drive access
        // before that tab clears shared storage. Gate first: persisting the
        // disabled preference must not recreate a CubeLab key after the owner
        // has already cleared storage.
        beginSiteResetGate()
        closeApplicationRepository()
        driveTransport?.blockForReset?.()
        setRemotePhase('begin')
        return
      }
      if (signal.phase === 'failed') {
        // Keep this tab gated and hold its stale in-memory collections. The
        // initiating tab retains the retry UI; reloading here would clear the
        // gate and risk writing a partial state back over the reset.
        setRemotePhase('failed')
        return
      }
      // Complete or explicitly abandoned: reload so this document cannot
      // retain stale in-memory collections and write them back over the
      // reset storage.
      window.location.reload()
    })
  }, [driveTransport])

  const run = useCallback(async () => {
    if (runningRef.current) return
    runningRef.current = true
    setOpen(false)
    setResult(null)
    setPhase('resetting')

    const runId = createSiteResetRunId()
    runIdRef.current = runId
    const signal = (
      phase: SiteResetSignal['phase'],
    ): SiteResetSignal => ({
      type: 'cubelab-site-reset',
      phase,
      runId,
      at: Date.now(),
    })

    beginSiteResetGate()
    publishSiteResetSignal(signal('begin'))
    driveTransport?.blockForReset?.()

    // Give other tabs a turn to receive the begin signal, gate their writes,
    // and block Drive access before shared storage is cleared. Other tabs must not
    // write stale data between the clear and reload.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 100))

    // Let any run that was already in flight abort and settle before local
    // storage is cleared. If it cannot stop, keep the data and fail closed.
    const backupStopped = await waitForSyncIdle(() => isFullBackupBusy())
    if (!backupStopped) {
      runningRef.current = false
      publishSiteResetSignal(signal('failed'))
      setResult(
        createFailedSiteResetResult(
          'A Google Drive backup did not stop. Nothing was cleared. Wait for it to finish, then retry.',
        ),
      )
      setPhase('failed')
      return
    }

    const result = await resetSiteStorage()
    if (!result.ok) {
      runningRef.current = false
      publishSiteResetSignal(signal('failed'))
      setResult(result)
      setPhase('failed')
      return
    }

    publishSiteResetSignal(signal('complete'))
    // Give BroadcastChannel a turn to notify other tabs before this document
    // reloads. The write gate remains active for every intervening task.
    window.setTimeout(() => window.location.reload(), 50)
  }, [driveTransport])

  const confirm = useCallback(() => {
    void exclusiveActivity(run, () => { showToast({ message: BUSY_MESSAGE }) })
  }, [run, showToast])

  const abandon = useCallback(() => {
    // The user explicitly chose to leave a partial reset. Tell gated tabs to
    // reload too, otherwise they would stay locked with no retry UI.
    publishSiteResetSignal({
      type: 'cubelab-site-reset',
      phase: 'abandoned',
      runId: runIdRef.current ?? createSiteResetRunId(),
      at: Date.now(),
    })
    window.setTimeout(() => window.location.reload(), 50)
  }, [])

  return {
    open,
    setOpen,
    phase,
    result,
    remotePhase,
    /** The confirmation, a running reset or a failed one is showing. */
    blocking: open || phase !== 'idle' || remotePhase !== null,
    /** Starts a reset, or tries a failed one again. */
    confirm,
    abandon,
  }
}

export type SiteReset = ReturnType<typeof useSiteReset>
