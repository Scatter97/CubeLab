import { Button, Input } from '@/components/ui/elements'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { useSolveTags } from '../hooks/useSolveTags'
import { hasTag, MAX_SOLVE_TAGS, MAX_TAG_LENGTH, normalizeTag, suggestTags } from '../lib/solveTags'
import type { Solve } from '../types'
import { CloseIcon } from './Icons'

/** With the + pill, about two rows in the solve menu. Typing finds the rest. */
const SUGGESTION_LIMIT = 5

/** For buttons beside the text box. It stays focused, so leaving it does not add the draft and typing can go on. */
const keepsTextBoxFocused = {
  onPointerDown: (event: PointerEvent) => event.preventDefault(),
  onMouseDown: (event: MouseEvent) => event.preventDefault(),
}

/** The tags of a solve, for reading only. */
export function TagList({ tags, className = '' }: { tags?: readonly string[]; className?: string }) {
  if (!tags?.length) return null
  return (
    <span className={`solve-tags ${className}`} title={`Tags: ${tags.join(', ')}`}>
      {tags.map((tag) => <span key={tag} className="solve-tag"><span>{tag}</span></span>)}
    </span>
  )
}

interface TagEditorProps {
  solve: Solve
  disabled?: boolean
  onNotify: (message: string) => void
  /** Enter, after adding what was typed or the focused suggestion. Closes the menu around the editor. */
  onDone: () => void
  /** How many tags to suggest. */
  suggestionLimit?: number
  /** Called when the editor takes more room, so a floating menu can stay on screen. */
  onGrow?: () => void
}

/**
 * Tags that save as they are added or removed. Key it by solve ID; a half-typed
 * tag belongs to one solve.
 */
export function TagEditor({
  solve, disabled = false, suggestionLimit = SUGGESTION_LIMIT, onNotify, onDone, onGrow,
}: TagEditorProps) {
  const tagging = useSolveTags()
  const [open, setOpen] = useState(false)
  const [draft, setDraftState] = useState('')
  const [failed, setFailed] = useState<{ tag: string; present: boolean } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const draftRef = useRef('')
  const mounted = useRef(false)
  const tags = solve.tags ?? []
  const full = tags.length >= MAX_SOLVE_TAGS

  // The tags in use when the editor appeared, so the pills keep their order while it is open.
  const known = useMemo(() => tagging?.getTags() ?? [], [tagging])

  const setDraft = (value: string) => {
    draftRef.current = value
    setDraftState(value)
  }

  const save = (tag: string, present: boolean) => {
    if (!tagging) return
    setFailed(null)
    const finish = (saved: boolean) => {
      if (saved) return
      if (mounted.current) setFailed({ tag, present })
      else onNotify(`Could not save the tag “${tag}”`)
    }
    const saved = tagging.setTag(solve.id, tag, present)
    if (typeof saved === 'boolean') finish(saved)
    else void saved.catch(() => false).then(finish)
  }

  /** Adds what has been typed. */
  const addDraft = () => {
    const typed = draftRef.current.split(',').map(normalizeTag).filter(Boolean)
    setDraft('')
    for (const tag of typed.slice(0, MAX_SOLVE_TAGS - tags.length)) {
      if (!hasTag(solve, tag)) save(tag, true)
    }
  }

  // Closing the editor keeps a typed tag, as it does for a comment.
  const latestAddDraft = useRef(addDraft)
  useLayoutEffect(() => { latestAddDraft.current = addDraft })
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (draftRef.current) latestAddDraft.current()
    }
  }, [])

  const hasFailed = failed !== null
  useLayoutEffect(() => {
    if (open || hasFailed) onGrow?.()
  }, [open, hasFailed, onGrow])
  useEffect(() => {
    if (open || hasFailed) root.current?.scrollIntoView?.({ block: 'nearest' })
  }, [open, hasFailed])

  // A touch keyboard would cover the suggestions, so it waits for a tap.
  const focusInput = useCallback((input: HTMLInputElement | null) => {
    if (input && !window.matchMedia?.('(pointer: coarse)').matches) input.focus({ preventScroll: true })
  }, [])

  if (!tagging) return <TagList tags={tags} />

  // The pressed button goes away or turns off. Keyboard focus must not go with it.
  const keepFocus = (event: MouseEvent) => {
    if (event.detail === 0) root.current?.querySelector<HTMLElement>('input, .tag-editor-open')?.focus()
  }
  const suggestions = full ? [] : suggestTags(solve, known, draft, suggestionLimit)

  return (
    <div ref={root} className="tag-editor" role="group" aria-label="Tags">
      {tags.length > 0 ? (
        <div className="solve-tags">
          {tags.map((tag) => (
            <span key={tag} className="solve-tag" title={tag}>
              <span>{tag}</span>
              <button type="button" className="solve-tag-remove" aria-label={`Remove tag ${tag}`} title="Remove tag"
                disabled={disabled} onClick={(event) => { keepFocus(event); save(tag, false) }}>
                <CloseIcon size={10} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {full ? (
        <p className="tag-editor-note">A solve can have {MAX_SOLVE_TAGS} tags.</p>
      ) : open ? (
        <div className="tag-editor-entry">
          <Input
            ref={focusInput}
            type="text"
            aria-label="New tag"
            placeholder="Type a tag"
            value={draft}
            maxLength={MAX_TAG_LENGTH}
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="done"
            disabled={disabled}
            onChange={(event) => {
              setDraft(event.target.value)
              if (event.target.value.includes(',')) addDraft()
            }}
            onBlur={(event) => {
              // Focus stays on the element when only the window loses focus.
              if (document.activeElement === event.currentTarget) return
              if (!root.current?.contains(event.relatedTarget)) addDraft()
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              addDraft()
              onDone()
            }}
          />
          <Button type="button" className="button button-secondary" disabled={disabled || !normalizeTag(draft)}
            {...keepsTextBoxFocused} onClick={(event) => { keepFocus(event); addDraft() }}>Add</Button>
        </div>
      ) : null}
      {!full && (!open || suggestions.length > 0) ? (
        <div className="solve-tags" role="group" aria-label="Suggested tags">
          {suggestions.map((tag) => (
            <button key={tag} type="button" className="solve-tag is-action" aria-label={`Add tag ${tag}`} disabled={disabled}
              {...keepsTextBoxFocused} onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                if (event.repeat) return
                setDraft('')
                save(tag, true)
                onDone()
              }} onClick={(event) => {
                keepFocus(event)
                setDraft('')
                save(tag, true)
              }}><span>+ {tag}</span></button>
          ))}
          {open ? null : (
            <button type="button" className="solve-tag is-action tag-editor-open" aria-label="New tag" title="New tag"
              disabled={disabled} onClick={() => setOpen(true)}>+</button>
          )}
        </div>
      ) : null}
      {failed ? (
        <p className="tag-editor-note is-error" role="alert">
          The tag “{failed.tag}” was not {failed.present ? 'added' : 'removed'}.{' '}
          <button type="button" className="text-button" onClick={() => save(failed.tag, failed.present)}>Try again</button>
        </p>
      ) : null}
    </div>
  )
}
