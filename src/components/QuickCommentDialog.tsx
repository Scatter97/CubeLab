import { Button, Kbd, Label, Textarea } from '@/components/ui/elements'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { CornerDownLeftIcon, MessageSquareTextIcon, XIcon } from 'lucide-react'
import { Command } from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useCommentAutosave } from '../hooks/useCommentAutosave'
import { formatEffectiveSolveTime, formatTime } from '../lib/format'
import { MAX_SOLVE_COMMENT_LENGTH } from '../lib/sessions'
import type { Solve } from '../types'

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
 * Spotlight-style shadcn/ui Command Dialog opened by typing on the Timer page
 * when the Type to comment option is enabled. Uses useLayoutEffect to focus
 * synchronously during the triggering keydown so the first character lands
 * directly in the comment box.
 */
export function QuickCommentDialog(props: Props) {
  const { solve, solveNumber, onClose } = props
  const open = solve !== null
  const [busy, setBusy] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const skipFocusRestore = useRef(false)
  const pointerDownInside = useRef(false)
  const dismissRef = useRef<((allowAbandonOnFailure: boolean) => void) | null>(null)

  useLayoutEffect(() => {
    if (!open) return
    skipFocusRestore.current = false
    const input = textareaRef.current
    if (input && !input.disabled) {
      input.focus({ preventScroll: true })
      input.setSelectionRange(input.value.length, input.value.length)
    }
  }, [open, solve?.id])

  const closeWithoutFocusRestore = () => {
    skipFocusRestore.current = true
    onClose()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) {
          dismissRef.current?.(true)
        }
      }}
    >
      <DialogContent
        data-testid="quick-comment-dialog"
        aria-labelledby="quick-comment-title"
        aria-describedby="quick-comment-description"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          // Focus and caret-at-end are set synchronously in useLayoutEffect so
          // the triggering keydown character lands at the end of the draft.
          event.preventDefault()
          const input = textareaRef.current
          if (input && !input.disabled && document.activeElement !== input) {
            input.focus({ preventScroll: true })
            input.setSelectionRange(input.value.length, input.value.length)
          }
        }}
        onCloseAutoFocus={(event) => {
          if (skipFocusRestore.current) {
            skipFocusRestore.current = false
            event.preventDefault()
            if (
              document.activeElement instanceof HTMLElement &&
              document.activeElement !== document.body
            ) {
              document.activeElement.blur()
            }
          }
        }}
        onPointerDown={() => {
          pointerDownInside.current = true
        }}
        onOverlayPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            pointerDownInside.current = false
          }
        }}
        onOverlayClick={(event) => {
          const startedInside = pointerDownInside.current
          pointerDownInside.current = false
          if (event.target === event.currentTarget && !startedInside && !busy) {
            dismissRef.current?.(false)
          }
        }}
        onInteractOutside={(event) => {
          event.preventDefault()
        }}
        onEscapeKeyDown={(event) => {
          event.preventDefault()
          if (!busy) dismissRef.current?.(true)
        }}
        className="top-[18vh] w-[min(560px,calc(100vw-24px))] max-w-none translate-y-0 gap-0 overflow-hidden rounded-2xl border border-border/90 bg-popover/95 p-0 shadow-[0_24px_72px_rgba(15,23,32,0.28),0_2px_10px_rgba(15,23,32,0.12)] backdrop-blur-xl dark:shadow-[0_28px_80px_rgba(0,0,0,0.62),0_0_0_1px_rgba(255,255,255,0.06)]"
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
      </DialogContent>
    </Dialog>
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
    <Command
      shouldFilter={false}
      className="bg-transparent"
      aria-busy={busy}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <MessageSquareTextIcon
            className="size-4 shrink-0 text-[var(--accent)]"
            aria-hidden="true"
          />
          <DialogTitle
            id="quick-comment-title"
            className="text-[0.8125rem] font-semibold leading-none tracking-[-0.01em] text-foreground"
          >
            Comment · Solve #{solveNumber}
          </DialogTitle>
          <span className="inline-flex items-center rounded-md border border-border/80 bg-secondary/80 px-1.5 py-0.5 font-mono text-[0.75rem] font-semibold leading-none text-foreground">
            {time}
          </span>
        </div>
        <Button
          type="button"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent p-0 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50"
          aria-label="Close"
          disabled={busy}
          onClick={() => dismissRef.current?.(true)}
        >
          <XIcon className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <DialogDescription id="quick-comment-description" className="sr-only">
        Type a comment for solve #{solveNumber}. Press Enter to save and close, Shift+Enter for a new line, or Escape to dismiss.
      </DialogDescription>

      <div className="px-4 py-3">
        <Label className="sr-only" htmlFor="quick-comment-input">
          Solve comment
        </Label>
        <Textarea
          ref={textareaRef}
          id="quick-comment-input"
          rows={2}
          value={draft}
          placeholder="Add a comment about this solve..."
          disabled={busy}
          maxLength={MAX_SOLVE_COMMENT_LENGTH}
          onBlur={flush}
          onChange={(event) => {
            setMessage('')
            setDraft(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key !== 'Enter') return
            if (
              event.shiftKey ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey
            ) {
              // Keep Shift+Enter from reaching cmdk's root Enter handler so
              // the textarea inserts a newline normally.
              event.stopPropagation()
              return
            }
            event.preventDefault()
            event.stopPropagation()
            if (!busy) finish(onCloseWithoutFocusRestore)
          }}
          className="block max-h-[220px] min-h-[60px] w-full resize-none border-0 bg-transparent p-0 text-[1.0625rem] leading-[1.45] text-foreground outline-none placeholder:text-muted-foreground/75 focus:outline-none focus-visible:outline-none disabled:opacity-60"
        />

        {message || failed ? (
          <div
            className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-[var(--danger-line)] bg-[var(--danger-soft)] px-3 py-1.5 text-[0.75rem] text-destructive"
            role="status"
          >
            <span>{message || SAVE_FAILED}</span>
            <Button
              type="button"
              className="shrink-0 border-0 bg-transparent p-0 font-semibold text-primary underline underline-offset-2 disabled:opacity-50"
              disabled={busy}
              onClick={() => void save(() => flush())}
            >
              Try again
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-border/70 bg-muted/60 px-4 py-2 text-[0.6875rem] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <Kbd className="inline-flex h-[18px] items-center justify-center rounded border border-border bg-card px-1.5 font-sans text-[0.625rem] font-medium leading-none text-foreground shadow-[0_1px_0_rgba(0,0,0,0.06)]">
              <CornerDownLeftIcon className="size-2.5" aria-hidden="true" />
            </Kbd>
            <span>Save</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd className="inline-flex h-[18px] items-center justify-center rounded border border-border bg-card px-1.5 font-sans text-[0.625rem] font-medium leading-none text-foreground shadow-[0_1px_0_rgba(0,0,0,0.06)]">
              Shift+Enter
            </Kbd>
            <span>New line</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd className="inline-flex h-[18px] items-center justify-center rounded border border-border bg-card px-1.5 font-sans text-[0.625rem] font-medium leading-none text-foreground shadow-[0_1px_0_rgba(0,0,0,0.06)]">
              Esc
            </Kbd>
            <span>Close</span>
          </span>
        </div>
        {draft.length > 0 ? (
          <span className="font-mono text-[0.625rem] tabular-nums text-muted-foreground/80">
            {draft.length}/{MAX_SOLVE_COMMENT_LENGTH}
          </span>
        ) : null}
      </div>
    </Command>
  )
}
