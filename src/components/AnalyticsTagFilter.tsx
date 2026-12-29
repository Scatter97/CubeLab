import { ChevronDownIcon } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Checkbox, Segments } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useDismissablePopover } from '../hooks/useDismissablePopover'
import { useExperimentalUi } from '../hooks/useExperimentalUi'
import type { AnalyticsFilters } from '../lib/analytics'
import { countTags, tagKey } from '../lib/solveTags'
import type { Session } from '../types'

type TagFilter = Pick<AnalyticsFilters, 'tags' | 'tagMode'>

interface Props extends TagFilter {
  sessions: readonly Session[]
  /** Counts cover the solves of this event. */
  event: AnalyticsFilters['event']
  onChange: (filter: Partial<TagFilter>) => void
}

const MENU_ID = 'analytics-tag-filter-menu'

function filterLabel({ tags, tagMode }: TagFilter): string {
  if (tags.length === 0) return 'All solves'
  const chosen = tags.length === 1 ? tags[0]! : `${tags.length} tags`
  return tagMode === 'with' ? chosen : `Without ${chosen}`
}

/** Shown once a solve has a tag, so it takes no room for anyone who does not use them. */
export function AnalyticsTagFilter({ sessions, event, tags, tagMode, onChange }: Props) {
  const experimentalUi = useExperimentalUi()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useDismissablePopover({
    open: open && !experimentalUi,
    onClose: () => setOpen(false),
    triggerRef: trigger,
    panelRef: panel,
    rootRef: root,
  })

  const tagged = useMemo(() => sessions.flatMap((session) => session.solves.filter((solve) => solve.tags)), [sessions])
  const choices = useMemo(() => {
    const counts = countTags(tagged.filter((solve) => event === 'all' || solve.event === event))
    const listed = new Set(counts.map(({ tag }) => tagKey(tag)))
    // A chosen tag stays in the list, so it can always be cleared.
    return [...counts, ...tags.filter((tag) => !listed.has(tagKey(tag))).map((tag) => ({ tag, count: 0 }))]
  }, [tagged, event, tags])
  if (tagged.length === 0 && tags.length === 0) return null

  const label = filterLabel({ tags, tagMode })
  const chosen = new Set(tags.map(tagKey))
  const rows = (
    <>
      <div className="analytics-tag-mode">
        <Segments name="analytics-tag-mode" label="Solves to show" value={tagMode} testPrefix="analytics-tags-"
          options={[{ value: 'with', label: 'With' }, { value: 'without', label: 'Without' }]}
          onChange={(mode) => onChange({ tagMode: mode })} />
        <span>any of these tags</span>
      </div>
      {choices.map(({ tag, count }) => {
        const checked = chosen.has(tagKey(tag))
        return (
          <label key={tagKey(tag)} className="analytics-multiselect-row">
            <Checkbox checked={checked} onCheckedChange={() => onChange({
              tags: checked ? tags.filter((entry) => tagKey(entry) !== tagKey(tag)) : [...tags, tag],
            })} />
            <span className="analytics-multiselect-name" title={tag}>{tag}</span>
            <span className="analytics-multiselect-meta">
              {count.toLocaleString()} {count === 1 ? 'solve' : 'solves'}
            </span>
          </label>
        )
      })}
      {choices.length === 0 ? <p className="analytics-note">No solves of this event have tags.</p> : null}
    </>
  )

  return (
    <div className="analytics-filter-field analytics-multiselect is-tags" ref={root}>
      <span>Tags</span>
      {experimentalUi ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" className="analytics-multiselect-trigger shadcn-sessions-trigger"
              aria-label={`Tags: ${label}`} data-testid="analytics-tags-trigger">
              <span className="analytics-multiselect-value">{label}</span>
              <ChevronDownIcon aria-hidden="true"
                className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform duration-150', open && 'rotate-180')} />
            </Button>
          </PopoverTrigger>
          <PopoverContent role="group" aria-label="Tag filter" sideOffset={5}
            className="shadcn-sessions-popover w-[min(270px,calc(100vw-28px))] max-h-[min(340px,var(--radix-popover-content-available-height))] overflow-y-auto p-1.5"
            onEscapeKeyDown={(event) => event.stopPropagation()}>
            {rows}
          </PopoverContent>
        </Popover>
      ) : (
        <>
          <button ref={trigger} type="button" className="analytics-multiselect-trigger" aria-label={`Tags: ${label}`}
            aria-expanded={open} aria-controls={open ? MENU_ID : undefined} data-testid="analytics-tags-trigger"
            onClick={() => setOpen((value) => !value)}>
            <span className="analytics-multiselect-value">{label}</span>
            <span className="analytics-multiselect-chevron" aria-hidden="true" />
          </button>
          {open ? (
            <div ref={panel} id={MENU_ID} className="analytics-multiselect-menu" role="group" aria-label="Tag filter"
              data-timer-space-ignore="true">{rows}</div>
          ) : null}
        </>
      )}
    </div>
  )
}
