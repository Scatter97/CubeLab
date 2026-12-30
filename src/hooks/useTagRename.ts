import { useCallback, useState } from 'react'
import { BUSY_MESSAGE, exclusiveActivity } from '../lib/repository/tabLocks'
import type { TagChange } from '../lib/sessions'
import type { TagRenamePlan } from '../lib/solveTags'
import { formatSolveCount } from '../lib/format'
import type { UndoStack } from '../lib/shortcuts'
import type { TimerPhase } from '../timer/machine'
import type { UseSessionsResult } from './useSessions'

interface TagRenameOptions extends Pick<UseSessionsResult, 'renameTag' | 'undoTagRename'> {
  storageHealthy: boolean
  timerStatus: TimerPhase
  settingsOpen: boolean
  undoStack: UndoStack
  notify: (message: string) => void
}

/** The result shown in Settings, where a toast would be behind the window. */
export interface TagRenameStatus {
  message: string
  undo?: () => void
}

/** Renaming a tag from Settings: the question before two tags become one, the save and its Undo. */
export function useTagRename({
  renameTag, undoTagRename, storageHealthy, timerStatus, settingsOpen, undoStack, notify,
}: TagRenameOptions) {
  const [asking, setAsking] = useState<TagRenamePlan | null>(null)
  const [status, setStatus] = useState<TagRenameStatus | null>(null)
  /** The last change of names, for views that hold a tag themselves. */
  const [renamed, setRenamed] = useState<{ from: string; to: string } | null>(null)
  // A result belongs to the visit to Settings that made it.
  const [wasOpen, setWasOpen] = useState(settingsOpen)
  if (wasOpen !== settingsOpen) {
    setWasOpen(settingsOpen)
    setStatus(null)
  }

  const save = useCallback(async ({ from, to, joins }: TagRenamePlan) => {
    setAsking(null)
    const blocked = !storageHealthy ? 'Browser storage is unavailable. No tags were changed.'
      : timerStatus !== 'idle' ? 'Finish timing first. No tags were changed.' : null
    if (blocked) {
      setStatus({ message: blocked })
      return
    }
    setStatus({ message: 'Renaming…' })
    const changes = await exclusiveActivity<TagChange[] | null | 'busy'>(async () => renameTag(from, to), () => 'busy')
    if (changes === 'busy') {
      setStatus({ message: BUSY_MESSAGE })
      return
    }
    if (!changes) {
      setStatus({ message: 'The tag could not be renamed. No solves were changed.' })
      return
    }
    setRenamed({ from, to })
    const undo = undoStack.push(() => {
      const report = (message: string) => {
        setStatus({ message })
        notify(message)
      }
      void exclusiveActivity<boolean | 'busy'>(async () => undoTagRename(changes), () => 'busy').then((undone) => {
        if (undone !== true) {
          report(undone === 'busy' ? BUSY_MESSAGE : 'The tag change was not undone. No solves were changed.')
          return
        }
        // Two joined tags are apart again, so a filter on the joined one still fits.
        if (!joins) setRenamed({ from: to, to: from })
        report(joins ? `“${from}” and “${to}” are separate tags again` : `Tag changed back to “${from}”`)
      })
    })
    setStatus({
      message: joins
        ? `“${from}” is now part of “${to}”. Changed ${formatSolveCount(changes.length)}.`
        : `“${from}” is now “${to}” on ${formatSolveCount(changes.length)}.`,
      undo,
    })
  }, [notify, renameTag, storageHealthy, timerStatus, undoStack, undoTagRename])

  const request = useCallback((plan: TagRenamePlan) => {
    if (plan.joins) setAsking(plan)
    else void save(plan)
  }, [save])

  return { asking, cancel: useCallback(() => setAsking(null), []), save, request, status, renamed }
}
