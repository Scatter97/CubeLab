import { Toggle } from '@/components/ui/controls'
import { Button, Textarea } from '@/components/ui/elements'
import type { Ref } from 'react'
import { useCommentAutosave } from '../hooks/useCommentAutosave'
import type { Penalty, Solve } from '../types'
import { formatSolveTime } from '../lib/format'
import { MAX_SOLVE_COMMENT_LENGTH } from '../lib/sessions'

const PENALTIES = [
  { value: 'none', label: 'OK', testId: 'confirm-time-ok' },
  { value: '+2', label: '+2', testId: 'confirm-time-plus-two' },
  { value: 'dnf', label: 'DNF', testId: 'confirm-time-dnf' },
] as const

interface Props {
  /** Newest solve in the active session, or null when the session is empty. */
  solve: Solve | null
  /** Mutations are locked while the timer or a pending save is active. */
  disabled?: boolean
  /** Show the latest-solve comment box. Defaults to on. */
  showComment?: boolean
  onSetPenalty?: (id: string, penalty: Penalty) => void
  onSetComment?: (id: string, comment: string) => boolean | Promise<boolean>
  onNotify?: (message: string) => void
  commentRef?: Ref<HTMLTextAreaElement>
}

function LatestComment({ solve, disabled, onSetComment, onNotify, commentRef }: Props & { solve: Solve }) {
  const { draft, setDraft, flush, failed } = useCommentAutosave(solve, onSetComment, onNotify)
  return (
    <>
      <Textarea
        ref={commentRef}
        className="confirm-time-comment"
        aria-label="Comment on the latest solve"
        placeholder="Add a comment"
        value={draft}
        maxLength={MAX_SOLVE_COMMENT_LENGTH}
        disabled={disabled}
        onChange={event => setDraft(event.target.value)}
        onBlur={flush}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return
          // Leaving the box saves it and gives Space back to the timer.
          event.preventDefault()
          event.currentTarget.blur()
        }}
      />
      {failed ? (
        <div className="confirm-time-comment-error" role="alert">
          Comment not saved.{' '}
          <Button type="button" className="text-button" onClick={flush}>Try again</Button>
        </div>
      ) : null}
    </>
  )
}

function groupLabel(solve: Solve | null): string {
  if (!solve) return 'No solves to confirm yet'
  const time = formatSolveTime(solve.rawMs, solve.penalty)
  return `Result of the latest solve, ${time.display}${time.suffix ?? ''}`
}

/**
 * Confirms or corrects the solve that was just recorded: three buttons that
 * fill the panel, optionally above its comment. Copying and deletion live in
 * the solve menu.
 */
export function ConfirmTimeTool(props: Props) {
  const { solve, disabled = false, showComment = true, onSetPenalty } = props
  return (
    <div
      className="confirm-time-tool"
      data-testid="confirm-time-tool"
      data-timer-space-ignore
    >
      <div className="confirm-time-results">
        <div
          className="confirm-time-buttons"
          role="group"
          aria-label={groupLabel(solve)}
        >
          {PENALTIES.map(({ value, label, testId }) => (
            <Toggle
              key={value}
              type="button"
              aria-pressed={solve?.penalty === value}
              disabled={disabled || !solve || !onSetPenalty}
              data-penalty={value}
              data-testid={testId}
              onClick={() => solve && onSetPenalty?.(solve.id, value)}
            >
              {label}
            </Toggle>
          ))}
        </div>
      </div>
      {showComment ? (
        solve ? <LatestComment key={solve.id} {...props} solve={solve} /> : (
          <Textarea className="confirm-time-comment" aria-label="Comment on the latest solve"
            placeholder="Add a comment" disabled />
        )
      ) : null}
    </div>
  )
}
