import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useCommentAutosave } from '../hooks/useCommentAutosave'
import { useModalDialog } from '../hooks/useModalDialog'
import { formatEffectiveSolveTime, formatTime } from '../lib/format'
import { MAX_SOLVE_COMMENT_LENGTH } from '../lib/sessions'
import type { Solve } from '../types'
import { CloseIcon } from './Icons'

const SAVE_FAILED = 'Could not save. Your draft is still here. Try again.'

interface Props {
  solve: Solve | null
  solveNumber: number
  onSetComment: (id: string, comment: string) => boolean | Promise<boolean>
  onNotify: (message: string) => void
  onClose: () => void
}

function resultText(solve: Solve) {
  if (solve.penalty === 'dnf') return `DNF (${formatTime(solve.rawMs)})`
  return formatEffectiveSolveTime(solve) + (solve.penalty === '+2' ? '+' : '')
}

/**
 * Floating comment modal opened by typing on the Timer page when the
 * Type to comment option is enabled. Uses useLayoutEffect to open and focus
 * synchronously during the triggering keydown so the first character lands
 * directly in the comment box.
 */
export function QuickCommentDialog(props: Props) {
  const { solve, solveNumber, onClose } = props
  const open = solve !== null
  const [busy, setBusy] = useState(false)
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const skipFocusRestore = useRef(false)
  const pointerDownInside = useRef(false)
  const dismissRef = useRef<((allowAbandonOnFailure: boolean) => void) | null>(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      skipFocusRestore.current = false
      if (!dialog.open) {
        dialog.showModal()
      }
      const input = textareaRef.current
      if (input && !input.disabled) {
        input.focus({ preventScroll: true })
        input.setSelectionRange(input.value.length, input.value.length)
      }
    } else {
      if (dialog.open) {
        dialog.close()
      }
      if (skipFocusRestore.current) {
        skipFocusRestore.current = false
        if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
          document.activeElement.blur()
        }
      }
    }
  }, [dialogRef, open])

  const closeWithoutFocusRestore = () => {
    skipFocusRestore.current = true
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog quick-comment-dialog"
      data-testid="quick-comment-dialog"
      aria-labelledby="quick-comment-title"
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        pointerDownInside.current = event.target !== event.currentTarget
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) dismissRef.current?.(true)
      }}
      onClick={(event) => {
        const startedInside = pointerDownInside.current
        pointerDownInside.current = false
        if (event.target === event.currentTarget && !startedInside && !busy) {
          dismissRef.current?.(false)
        }
      }}
    >
      {solve ? (
        <QuickCommentBody
          key={solve.id}
          solve={solve}
          solveNumber={solveNumber}
          busy={busy}
          setBusy={setBusy}
          textareaRef={textareaRef}
          dismissRef={dismissRef}
          onSetComment={props.onSetComment}
          onNotify={props.onNotify}
          onClose={onClose}
          onCloseWithoutFocusRestore={closeWithoutFocusRestore}
        />
      ) : null}
    </dialog>
  )
}

function QuickCommentBody({
  solve,
  solveNumber,
  busy,
  setBusy,
  textareaRef,
  dismissRef,
  onSetComment,
  onNotify,
  onClose,
  onCloseWithoutFocusRestore,
}: {
  solve: Solve
  solveNumber: number
  busy: boolean
  setBusy: (value: boolean) => void
  textareaRef: RefObject<HTMLTextAreaElement | null>
  dismissRef: RefObject<((allowAbandonOnFailure: boolean) => void) | null>
  onSetComment: (id: string, comment: string) => boolean | Promise<boolean>
  onNotify: (message: string) => void
  onClose: () => void
  onCloseWithoutFocusRestore: () => void
}) {
  const { draft, setDraft, flush, failed } = useCommentAutosave(solve, onSetComment, onNotify)
  const [message, setMessage] = useState('')
  const mounted = useRef(true)
  const time = resultText(solve)

  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const save = async (write: () => boolean | Promise<boolean>, done?: () => void) => {
    setBusy(true)
    setMessage('')
    let saved = false
    try {
      saved = await write()
    } catch {
      // Treat a rejected storage operation the same as a failed commit.
    } finally {
      if (mounted.current) setBusy(false)
    }
    if (!mounted.current) return
    if (saved) done?.()
    else setMessage(SAVE_FAILED)
  }

  const finish = (done: () => void) => {
    const saved = flush()
    if (saved === true) {
      done()
    } else if (saved === false) {
      setMessage(SAVE_FAILED)
    } else {
      void save(() => saved, done)
    }
  }

  useLayoutEffect(() => {
    dismissRef.current = (allowAbandonOnFailure: boolean) => {
      if (busy) return
      if (allowAbandonOnFailure && (failed || message)) {
        onClose()
        return
      }
      finish(onCloseWithoutFocusRestore)
    }
    return () => {
      dismissRef.current = null
    }
  })

  return (
    <div className="dialog-content quick-comment-content" aria-busy={busy}>
      <div className="quick-comment-header">
        <div className="quick-comment-heading">
          <h2 id="quick-comment-title">Comment · Solve #{solveNumber}</h2>
          <span className="quick-comment-time">{time}</span>
        </div>
        <button
          type="button"
          className="text-button"
          aria-label="Close"
          disabled={busy}
          onClick={() => dismissRef.current?.(true)}
        >
          <CloseIcon />
        </button>
      </div>
      <label className="sr-only" htmlFor="quick-comment-input">
        Solve comment
      </label>
      <textarea
        ref={textareaRef}
        id="quick-comment-input"
        className="quick-comment-input"
        rows={3}
        value={draft}
        placeholder="Add a comment"
        disabled={busy}
        maxLength={MAX_SOLVE_COMMENT_LENGTH}
        onBlur={flush}
        onChange={(event) => {
          setMessage('')
          setDraft(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (
            event.key !== 'Enter' ||
            event.shiftKey ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey
          ) {
            return
          }
          event.preventDefault()
          if (!busy) finish(onCloseWithoutFocusRestore)
        }}
      />
      <p className="quick-comment-hint">
        Press Enter to save and close · Shift+Enter for a new line
      </p>
      {message || failed ? (
        <div className="quick-comment-error" role="status">
          <span>{message || SAVE_FAILED}</span>{' '}
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => void save(() => flush())}
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  )
}
