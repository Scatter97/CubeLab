import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MAX_SOLVE_COMMENT_LENGTH } from '../lib/sessions'
import type { Solve } from '../types'

/** Long enough to skip a write per keystroke in a large history. */
export const COMMENT_AUTOSAVE_DELAY_MS = 500

type SaveResult = boolean | Promise<boolean>

/**
 * Comment draft that saves itself: after a pause in typing, and at once on
 * `flush` (blur), when the page is hidden and when the editor goes away.
 * Key the calling component by solve ID; a draft belongs to one solve.
 * Alg Helper uses it for a session's text, with the session's ID.
 */
export function useCommentAutosave(
  solve: Pick<Solve, 'id' | 'comment'>,
  onSave: ((id: string, comment: string) => SaveResult) | undefined,
  onNotify?: (message: string) => void,
  maxLength = MAX_SOLVE_COMMENT_LENGTH,
) {
  const { id, comment } = solve
  const normalize = useCallback((value: string) => value.trim().slice(0, maxLength), [maxLength])
  const [draft, setDraftState] = useState(comment)
  const [failed, setFailed] = useState(false)
  const draftRef = useRef(comment)
  /** The last value handed to storage, or the stored value after a failure. */
  const requested = useRef(comment)
  const pending = useRef<Promise<boolean> | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const mounted = useRef(false)
  const latest = useRef({ comment, onSave, onNotify })

  useLayoutEffect(() => {
    latest.current = { comment, onSave, onNotify }
  })

  // Adopt an edit from elsewhere (another tab or tool), never over a draft.
  useEffect(() => {
    if (pending.current || comment === requested.current) return
    const clean = normalize(draftRef.current) === requested.current
    requested.current = comment
    if (!clean) return
    draftRef.current = comment
    // oxlint-disable-next-line react/set-state-in-effect
    setDraftState(comment)
  }, [comment, normalize])

  const flush = useCallback((): SaveResult => {
    window.clearTimeout(timer.current)
    const value = normalize(draftRef.current)
    const { onSave: save } = latest.current
    if (value === requested.current || !save) return pending.current ?? true

    const finish = (ok: boolean) => {
      if (!ok && requested.current === value) {
        requested.current = latest.current.comment
      }
      if (mounted.current) setFailed(!ok)
      else if (!ok) latest.current.onNotify?.('Could not save solve comment')
      return ok
    }
    requested.current = value
    const saved = save(id, value)
    if (typeof saved === 'boolean') return finish(saved)
    const result = saved.catch(() => false).then((ok) => {
      if (pending.current === result) pending.current = null
      return finish(ok)
    })
    pending.current = result
    return result
  }, [id, normalize])

  const setDraft = useCallback((value: string) => {
    draftRef.current = value
    setDraftState(value)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, COMMENT_AUTOSAVE_DELAY_MS)
  }, [flush])

  useEffect(() => {
    mounted.current = true
    const handleHidden = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', handleHidden)
    return () => {
      mounted.current = false
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', handleHidden)
      void flush()
    }
  }, [flush])

  return { draft, setDraft, flush, failed }
}
