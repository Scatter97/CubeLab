import { Textarea } from '@/components/ui/elements'
import { useEffect, useRef, type CSSProperties } from 'react'
import { useCommentAutosave } from '../hooks/useCommentAutosave'
import { MAX_ALG_HELPER_LENGTH } from '../lib/sessions'

interface AlgHelperToolProps {
  /** Key the tool by it: each session has its own text. */
  sessionId: string
  text: string
  /** Off while the timer is active. */
  disabled?: boolean
  onSave?: (sessionId: string, text: string) => void
}

/**
 * A text box for the algorithms the person needs. It saves by itself. While the
 * timer fills the screen, tools.css shows the sheet above the time instead.
 */
export function AlgHelperTool({ sessionId, text, disabled = false, onSave }: AlgHelperToolProps) {
  const { draft, setDraft, flush } = useCommentAutosave(
    { id: sessionId, comment: text },
    onSave && ((id, value) => {
      onSave(id, value)
      return true
    }),
    undefined,
    MAX_ALG_HELPER_LENGTH,
  )
  const boxRef = useRef<HTMLTextAreaElement>(null)
  // A solve can start without the keyboard, and must not leave the box holding it.
  useEffect(() => { if (disabled) boxRef.current?.blur() }, [disabled])
  const sheet = draft.trim()
  const lines = sheet.split('\n')
  return (
    <div className="comment-tool alg-helper" data-testid="alg-helper" data-timer-space-ignore>
      <Textarea
        ref={boxRef}
        aria-label="Algorithms for this session"
        placeholder="Type the algs you need"
        value={draft}
        maxLength={MAX_ALG_HELPER_LENGTH}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        disabled={disabled}
        onChange={event => setDraft(event.target.value)}
        onBlur={flush}
        onKeyDown={event => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
          // Leaving the box gives Space back to the timer. Enter starts a new line.
          event.preventDefault()
          event.currentTarget.blur()
        }}
      />
      {sheet ? (
        <p className="alg-helper-sheet" data-testid="alg-helper-sheet" aria-hidden="true" style={{
          '--lines': lines.length,
          '--longest': Math.max(...lines.map(line => line.length)),
        } as CSSProperties}>{sheet}</p>
      ) : null}
    </div>
  )
}
