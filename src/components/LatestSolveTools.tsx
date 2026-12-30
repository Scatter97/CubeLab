import { Button, Textarea } from '@/components/ui/elements'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useCommentAutosave } from '../hooks/useCommentAutosave'
import { MAX_SOLVE_COMMENT_LENGTH } from '../lib/sessions'
import type { Solve } from '../types'
import { TagEditor } from './SolveTags'

/** What fits in the smallest panel beside a tag. Typing finds the rest. */
const TAG_SUGGESTIONS = 4

interface CommentToolProps {
  /** Newest solve in the active session, or null when the session is empty. */
  solve: Solve | null
  /** Off while the timer or a pending save is active. */
  disabled?: boolean
  onSetComment?: (id: string, comment: string) => boolean | Promise<boolean>
  onNotify?: (message: string) => void
  /** The text box, which takes what is typed while nothing else has the keyboard. */
  boxRef?: RefObject<HTMLTextAreaElement | null>
}

function CommentBox({ solve, disabled, onSetComment, onNotify, boxRef }: CommentToolProps & { solve: Solve }) {
  const { draft, setDraft, flush, failed } = useCommentAutosave(solve, onSetComment, onNotify)
  const ownRef = useRef<HTMLTextAreaElement>(null)
  const ref = boxRef ?? ownRef
  // A solve can start without the keyboard, and must not leave the box holding it.
  useEffect(() => { if (disabled) ref.current?.blur() }, [disabled, ref])
  return (
    <>
      <Textarea
        ref={ref}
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
        <div className="comment-tool-error" role="alert">
          Comment not saved.{' '}
          <Button type="button" className="text-button" onClick={flush}>Try again</Button>
        </div>
      ) : null}
    </>
  )
}

/** One box for the comment of the latest solve. It saves by itself. */
export function CommentTool(props: CommentToolProps) {
  const { solve } = props
  return (
    <div className="comment-tool" data-testid="comment-tool" data-timer-space-ignore>
      {solve ? <CommentBox key={solve.id} {...props} solve={solve} /> : (
        <Textarea aria-label="Comment on the latest solve" placeholder="No solves yet" disabled />
      )}
    </div>
  )
}

/** The tags of the latest solve, with the solve menu's own editor. */
export function TagTool({ solve, disabled = false, onNotify }: Pick<CommentToolProps, 'solve' | 'disabled'> & {
  onNotify: (message: string) => void
}) {
  // A new editor starts with its text box closed and keeps a half-typed tag, so
  // this is also how Enter, Escape and a new solve give the keyboard back.
  const [round, setRound] = useState(0)
  const finish = () => setRound(count => count + 1)
  return (
    <div className="tag-tool" data-testid="tag-tool" data-timer-space-ignore
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
        if (!(event.target instanceof HTMLInputElement)) return
        event.preventDefault()
        finish()
      }}>
      {solve ? (
        <TagEditor key={`${solve.id}:${round}:${disabled}`} solve={solve} disabled={disabled}
          suggestionLimit={TAG_SUGGESTIONS} onNotify={onNotify} onDone={finish} />
      ) : <p className="tag-editor-note">No solves yet</p>}
    </div>
  )
}
