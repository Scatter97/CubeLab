import { useEffect, useState, type CSSProperties } from 'react'
import type { Penalty, Solve } from '../types'
import { copyText, SCRAMBLE_COPIED } from '../lib/clipboard'
import { dateTimeAttribute, isDateTimestamp } from '../lib/dates'
import {
  formatEffectiveSolveTime,
  formatSolveTime,
  formatTime,
} from '../lib/format'
import { MAX_SOLVE_COMMENT_LENGTH } from '../lib/sessions'
import { CopyIcon, PencilIcon, TrashIcon } from './Icons'

const PENALTIES = [
  { value: 'none', label: 'OK', testId: 'confirm-time-ok' },
  { value: '+2', label: '+2', testId: 'confirm-time-plus-two' },
  { value: 'dnf', label: 'DNF', testId: 'confirm-time-dnf' },
] as const

interface Props {
  /** Newest solve in the active session, or null when the session is empty. */
  solve: Solve | null
  /** Session-relative solve number. */
  number: number
  /** Competition round and attempt context, when available. */
  roundLabel?: string | null
  /** Mutations are locked while the timer or a pending save is active. */
  disabled?: boolean
  onSetPenalty?: (id: string, penalty: Penalty) => void
  /** Returns whether the comment write reached durable storage. */
  onSetComment?: (id: string, comment: string) => boolean | Promise<boolean>
  onDeleteSolve?: (id: string) => void
  onNotify?: (message: string) => void
}

const timestampFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatSolveDate(timestamp: number): string {
  return isDateTimestamp(timestamp)
    ? timestampFormatter.format(timestamp)
    : 'Unknown date'
}

function solveTimeText(solve: Solve): string {
  const time = formatSolveTime(solve.rawMs, solve.penalty)
  return `${time.display}${time.suffix ?? ''}`
}

function solveClipboardText(solve: Solve): string {
  const parts = [solveTimeText(solve)]
  if (solve.penalty === '+2') {
    parts.push(`Effective ${formatEffectiveSolveTime(solve)}`)
  } else if (solve.penalty === 'dnf') {
    parts.push(`Raw ${formatTime(solve.rawMs)}`)
  }
  if (solve.comment) parts.push(`[${solve.comment}]`)
  parts.push(solve.scramble || 'No scramble')
  parts.push(`@${formatSolveDate(solve.createdAt)}`)
  return parts.join('   ')
}

/**
 * Confirms the solve that was just recorded. Mirrors csTimer's Confirm time
 * tool: result corrections, comment editing, copy and delete for the latest
 * solve, without a separate manual time-entry path.
 */
export function ConfirmTimeTool({
  solve,
  number,
  roundLabel = null,
  disabled = false,
  onSetPenalty,
  onSetComment,
  onDeleteSolve,
  onNotify,
}: Props) {
  const [commentDraft, setCommentDraft] = useState(solve?.comment ?? '')
  const [commentError, setCommentError] = useState<string | null>(null)

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setCommentDraft(solve?.comment ?? '')
    // oxlint-disable-next-line react/set-state-in-effect
    setCommentError(null)
  }, [solve?.id, solve?.comment])

  if (!solve) {
    return (
      <div className="tool-scroll confirm-time-tool" data-timer-space-ignore>
        <p
          className="tool-note confirm-time-empty"
          data-testid="confirm-time-empty"
        >
          No solves to confirm yet. Finish a solve and it will appear here.
        </p>
      </div>
    )
  }

  const time = formatSolveTime(solve.rawMs, solve.penalty)
  const secondary =
    solve.penalty === '+2'
      ? `Effective ${formatEffectiveSolveTime(solve)}`
      : solve.penalty === 'dnf'
        ? `Raw ${formatTime(solve.rawMs)}`
        : null
  const date = formatSolveDate(solve.createdAt)
  const heading = `Solve #${number}${roundLabel ? ` · ${roundLabel}` : ''}`
  const normalizedComment = commentDraft
    .trim()
    .slice(0, MAX_SOLVE_COMMENT_LENGTH)
  const commentDirty = commentDraft !== solve.comment
  const commentDisabled = disabled || !onSetComment
  const penaltyDisabled = disabled || !onSetPenalty
  const deleteDisabled = disabled || !onDeleteSolve

  const saveComment = () => {
    if (!commentDirty || commentDisabled) return
    const saved = onSetComment?.(solve.id, normalizedComment)
    const finish = (ok: boolean | undefined) => {
      if (ok === false) {
        setCommentError(
          'The comment was not saved. Your draft is still here; retry when browser storage is available.',
        )
        onNotify?.('Could not save solve comment')
        return
      }
      setCommentDraft(normalizedComment)
      setCommentError(null)
      onNotify?.('Solve comment saved')
    }
    if (saved !== undefined && typeof saved !== 'boolean') {
      void saved.then(finish)
      return
    }
    finish(saved)
  }

  const copy = async (text: string, successMessage: string) => {
    const copied = await copyText(text)
    onNotify?.(
      copied ? successMessage : 'Could not copy to the clipboard',
    )
  }

  return (
    <div
      className="tool-scroll confirm-time-tool"
      data-testid="confirm-time-tool"
      data-timer-space-ignore
    >
      <div className="confirm-time-body">
        <div className="confirm-time-result">
          <p
            className="tool-label confirm-time-heading"
            title={heading}
            data-testid="confirm-time-heading"
          >
            {heading}
          </p>
          <div
            className={`confirm-time-value${solve.penalty === 'dnf' ? ' is-dnf' : ''}`}
            data-testid="confirm-time-value"
            style={
              {
                '--confirm-time-chars':
                  time.display.length + (time.suffix ? 1 : 0),
              } as CSSProperties
            }
          >
            {time.display}
            {time.suffix ? (
              <span className="confirm-time-suffix">{time.suffix}</span>
            ) : null}
          </div>
          {disabled ? (
            <p className="tool-note confirm-time-sub">
              Result changes are locked while timing.
            </p>
          ) : (
            <p className="tool-note confirm-time-sub">
              {secondary ? (
                <span
                  className="confirm-time-secondary"
                  data-testid="confirm-time-secondary"
                >
                  {secondary}
                </span>
              ) : null}
              <time
                data-testid="confirm-time-date"
                dateTime={dateTimeAttribute(solve.createdAt)}
                title={date}
              >
                {date}
              </time>
            </p>
          )}
        </div>

        <div className="confirm-time-controls">
          <div
            className="confirm-time-penalties"
            role="group"
            aria-label="Solve result"
            data-penalty={solve.penalty}
          >
            {PENALTIES.map(({ value, label, testId }) => (
              <button
                key={value}
                type="button"
                aria-pressed={solve.penalty === value}
                disabled={penaltyDisabled}
                data-testid={testId}
                onClick={() => onSetPenalty?.(solve.id, value)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="confirm-time-icon"
            aria-label="Copy solve"
            title="Copy solve"
            data-testid="confirm-time-copy-solve"
            onClick={() =>
              void copy(solveClipboardText(solve), 'Solve copied to clipboard')
            }
          >
            <CopyIcon size={14} />
          </button>
          <button
            type="button"
            className="confirm-time-icon is-danger"
            aria-label="Delete solve"
            title="Delete solve"
            disabled={deleteDisabled}
            data-testid="confirm-time-delete"
            onClick={(event) => {
              onDeleteSolve?.(solve.id)
              // The card advances to the next latest solve. Keeping focus here
              // would let a following Space re-activate Delete instead of
              // starting the timer, silently removing another solve.
              event.currentTarget.blur()
            }}
          >
            <TrashIcon size={14} />
          </button>
        </div>

        <div className="confirm-time-details">
          <div className="confirm-time-comment">
            <PencilIcon size={13} />
            <input
              type="text"
              aria-label="Comment"
              maxLength={MAX_SOLVE_COMMENT_LENGTH}
              value={commentDraft}
              disabled={commentDisabled}
              placeholder="Add a comment"
              data-testid="confirm-time-comment"
              onChange={(event) => setCommentDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setCommentDraft(solve.comment)
                  return
                }
                if (event.key === 'Enter') {
                  event.preventDefault()
                  saveComment()
                }
              }}
            />
            {/* Shown only while there is an unsaved draft. */}
            <button
              type="button"
              disabled={!commentDirty || commentDisabled}
              aria-label="Save comment"
              data-testid="confirm-time-save-comment"
              onClick={saveComment}
            >
              Save
            </button>
          </div>
          {commentError ? (
            <p className="tool-note confirm-time-error" role="alert">
              {commentError}
            </p>
          ) : null}

          <div className="confirm-time-scramble-card">
            {solve.scramble ? (
              <p
                className="confirm-time-scramble"
                data-testid="confirm-time-scramble"
              >
                {solve.scramble}
              </p>
            ) : (
              <p className="tool-note">No scramble stored.</p>
            )}
            <button
              type="button"
              className="confirm-time-icon"
              aria-label="Copy scramble"
              title="Copy scramble"
              disabled={!solve.scramble}
              data-testid="confirm-time-copy-scramble"
              onClick={() => void copy(solve.scramble, SCRAMBLE_COPIED)}
            >
              <CopyIcon size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
