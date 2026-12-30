import { useMemo, useState } from 'react'
import { Button, Input } from '@/components/ui/elements'
import type { TagRenameStatus } from '../hooks/useTagRename'
import { formatSolveCount } from '../lib/format'
import { countSessionTags, MAX_TAG_LENGTH, planTagRename, type TagRenamePlan } from '../lib/solveTags'
import type { Session } from '../types'

export interface TagSettingsProps {
  sessions: readonly Session[]
  status: TagRenameStatus | null
  onRename: (plan: TagRenamePlan) => void
}

/** Every tag in use, each with a way to rename it on all of its solves. */
export function TagSettings({ sessions, status, onRename }: TagSettingsProps) {
  const tags = useMemo(() => countSessionTags(sessions), [sessions])
  const [editing, setEditing] = useState<{ tag: string; name: string } | null>(null)
  const plan = editing && planTagRename(sessions, editing.tag, editing.name)

  const close = (row: Element | null) => {
    setEditing(null)
    // The button that opened the box comes back in its place.
    window.requestAnimationFrame(() => row?.querySelector('button')?.focus())
  }

  return (
    <section className="settings-section" aria-labelledby="settings-tags-title">
      <h4 className="settings-subheading" id="settings-tags-title"
        data-keywords="rename tag name label solves merge join">Tags</h4>
      <p className="settings-note">
        {tags.length > 0
          ? 'A new name changes the tag on every solve that has it, in all sessions.'
          : 'Tags you add to solves appear here, where you can rename them.'}
      </p>
      {status ? (
        <p className="settings-note tag-rename-status" role="status">
          <span>{status.message}</span>
          {status.undo ? <Button type="button" className="settings-action" onClick={status.undo}>Undo</Button> : null}
        </p>
      ) : null}
      {tags.length > 0 ? (
        <ul className="tag-rename-list" aria-label="Tags in use">
          {tags.map(({ tag, count }) => editing?.tag === tag ? (
            <li key={tag} className="settings-row">
              <form className="tag-rename-form" onSubmit={(event) => {
                event.preventDefault()
                const row = event.currentTarget.parentElement
                if (plan) onRename(plan)
                close(row)
              }}>
                <Input autoFocus aria-label={`New name for ${tag}`} value={editing.name} maxLength={MAX_TAG_LENGTH * 2}
                  autoComplete="off" onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => setEditing({ tag, name: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key !== 'Escape') return
                    // Escape leaves the box, not Settings.
                    event.preventDefault()
                    event.stopPropagation()
                    close(event.currentTarget.closest('li'))
                  }} />
                <Button type="submit" className="settings-action" disabled={!plan}>
                  {plan?.joins ? 'Merge…' : 'Save'}
                </Button>
                <Button type="button" className="settings-action"
                  onClick={(event) => close(event.currentTarget.closest('li'))}>Cancel</Button>
              </form>
              {plan?.joins ? (
                <span className="settings-row-description">
                  “{plan.to}” already exists on {formatSolveCount(plan.joins.count)}.
                </span>
              ) : null}
            </li>
          ) : (
            <li key={tag} className="settings-row">
              <span className="solve-tag" title={tag}><span>{tag}</span></span>
              <span className="settings-row-description">{formatSolveCount(count)}</span>
              <Button type="button" className="settings-action" aria-label={`Rename ${tag}`}
                onClick={() => setEditing({ tag, name: tag })}>Rename</Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
