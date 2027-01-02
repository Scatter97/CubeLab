import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isInspectionPenaltyLocked } from '../lib/sessions'
import { createUndoStack, resultLabel, type UndoStack } from '../lib/shortcuts'
import type { Penalty, Solve } from '../types'

type SetPenalty = (id: string, penalty: Penalty) => boolean | Promise<boolean>

/**
 * Remembers result changes and deletions so Ctrl+Z can take them back. Nothing
 * here is saved: a reload or another session starts with nothing to undo.
 */
export function useSolveUndo(
  sessionId: string,
  solves: readonly Solve[],
  setPenalty: SetPenalty,
  notify: (message: string) => void,
): { undoStack: UndoStack; setPenaltyWithUndo: SetPenalty } {
  const [undoStack] = useState(() => createUndoStack())
  const solvesRef = useRef(solves)
  useLayoutEffect(() => {
    solvesRef.current = solves
  }, [solves])
  // An undo must not reach into a session that is no longer on screen.
  useEffect(() => () => undoStack.clear(), [sessionId, undoStack])

  const setPenaltyWithUndo = useCallback<SetPenalty>((id, penalty) => {
    const solveNow = () => solvesRef.current.find((solve) => solve.id === id)
    const target = solveNow()
    if (isInspectionPenaltyLocked(target)) return false
    const penaltyNow = () => solveNow()?.penalty
    const previous = penaltyNow()
    const remember = (saved: boolean): boolean => {
      if (!saved || previous === undefined || previous === penalty) return saved
      undoStack.push(() => {
        if (penaltyNow() === undefined) return
        const report = (restored: boolean) => notify(restored
          ? `Result changed back to ${resultLabel(previous)}`
          : 'The result change was not undone. Try again when browser storage is available.')
        const restoring = setPenalty(id, previous)
        if (typeof restoring === 'boolean') report(restoring)
        else void restoring.then(report)
      })
      return saved
    }
    const saving = setPenalty(id, penalty)
    return typeof saving === 'boolean' ? remember(saving) : saving.then(remember)
  }, [notify, setPenalty, undoStack])

  return { undoStack, setPenaltyWithUndo }
}
