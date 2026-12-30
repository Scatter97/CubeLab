import { Input, Label, Textarea } from '@/components/ui/elements'
import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ImageIcon } from 'lucide-react'
import type { AverageTrimming, CompetitionFormat, Penalty, Solve, SolvesView, StatPrecision } from '../types'
import {
  competitionFormatLabel,
  competitionRoundResultLabel,
  type CompetitionRound,
} from '../lib/competition'
import {
  formatEffectiveSolveTime,
  formatRelativeTime,
  formatTimeWithPrecision,
  formatSolveTime,
  formatTime,
} from '../lib/format'
import { copyText, SCRAMBLE_COPIED } from '../lib/clipboard'
import { dateTimeAttribute, isDateTimestamp } from '../lib/dates'
import { useCommentAutosave } from '../hooks/useCommentAutosave'
import { useSolveTags } from '../hooks/useSolveTags'
import { useHistoryList } from '../hooks/useHistoryList'
import { useHistoryMenu } from '../hooks/useHistoryMenu'
import { HistoryActionMenu, HistoryMenuAction } from './HistoryActionMenu'
import { PhaseTimes } from './PhaseTimes'
import { TagEditor, TagList } from './SolveTags'
import { ScrambleMoves } from './ScrambleMoves'
import { HistoryPanel, HistoryRow } from './HistoryPanel'
import { ConfirmDialog } from './ConfirmDialog'
import { solvePace, solveTableData, type SolveColumn, type SolveSort } from '../lib/solveTable'
import { roundAggregateMs } from '../lib/stats'
import type { StatWindow } from '../lib/statWindows'
import { MAX_SOLVE_COMMENT_LENGTH, type SessionSummary } from '../lib/sessions'
import {
  CloseIcon,
  CopyIcon,
  PencilIcon,
  TagIcon,
  TrashIcon,
} from './Icons'

interface SolveHistoryProps {
  /** Ignored while `compact` selects the csTimer table. */
  view?: SolvesView
  compact?: boolean
  csTimerSolveMenu?: boolean
  showAo5?: boolean
  showAo12?: boolean
  precision?: StatPrecision
  trimming?: AverageTrimming
  summary?: SessionSummary
  sessionName?: string
  showProgress?: boolean
  onOpenDetails?: (id: string, size: 1 | 5 | 12) => void
  /** The personal bests this solve set. Asked only for an open solve. */
  findBests?: (id: string) => readonly StatWindow[]
  onOpenPbCard?: (bests: readonly StatWindow[]) => void
  solves: readonly Solve[]
  /** The session's phases, when it is phased. */
  phases?: readonly string[]
  timerActive?: boolean
  competition?: {
    format: CompetitionFormat
    rounds: readonly CompetitionRound[]
  }
  onSetPenalty: (id: string, penalty: Penalty) => void
  onDelete: (id: string) => void
  onDeleteMany?: (ids: readonly string[]) => void
  onSelectingChange?: (selecting: boolean) => void
  /** Returns whether the comment write reached durable storage. */
  onSetComment: (id: string, comment: string) => boolean | Promise<boolean>
  onNotify: (message: string) => void
}

type HistoryItem =
  | {
      id: string
      type: 'solve'
      solve: Solve
      number: number
    }
  | {
      id: string
      type: 'round'
      round: CompetitionRound | null
      label: string
      result: string
      incomplete: boolean
      count: number
      size: number
    }

interface SolveRowProps {
  solve: Solve
  number: number
  setSize: number
  dialog: boolean
  menuOpen: boolean
  onOpenMenu: (solve: Solve, trigger: HTMLElement) => void
  onSetPenalty: (id: string, penalty: Penalty) => void
}

function fullTimestamp(timestamp: number): string {
  if (!isDateTimestamp(timestamp)) return 'Unknown date'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(timestamp)
}

function solveTimeText(solve: Solve): string {
  const time = formatSolveTime(solve.rawMs, solve.penalty)
  return `${time.display}${time.suffix ?? ''}`
}

/** Read out after the time. */
function taggedLabel(solve: Solve): string {
  return solve.tags ? `, tagged ${solve.tags.join(', ')}` : ''
}

/** The comment and tags, for rows that have no room to show them. */
function noteTitle(solve: Solve): string | undefined {
  return [solve.comment, solve.tags && `Tags: ${solve.tags.join(', ')}`].filter(Boolean).join('\n') || undefined
}

function PenaltyActions({ solve, number, onSetPenalty }: Pick<SolveRowProps, 'solve' | 'number' | 'onSetPenalty'>) {
  return (
    <div className="history-actions">
      <button
        type="button"
        className={`history-action${solve.penalty === '+2' ? ' is-active is-warning' : ''}`}
        data-testid="solve-plus-two"
        aria-pressed={solve.penalty === '+2'}
        aria-label={
          solve.penalty === '+2'
            ? `Remove +2 penalty from solve ${number}`
            : `Add +2 penalty to solve ${number}`
        }
        onClick={() =>
          onSetPenalty(
            solve.id,
            solve.penalty === '+2' ? 'none' : '+2',
          )
        }
      >
        +2
      </button>
      <button
        type="button"
        className={`history-action${solve.penalty === 'dnf' ? ' is-active is-danger' : ''}`}
        data-testid="solve-dnf"
        aria-pressed={solve.penalty === 'dnf'}
        aria-label={
          solve.penalty === 'dnf'
            ? `Remove DNF from solve ${number}`
            : `Mark solve ${number} as DNF`
        }
        onClick={() =>
          onSetPenalty(
            solve.id,
            solve.penalty === 'dnf' ? 'none' : 'dnf',
          )
        }
      >
        DNF
      </button>
    </div>
  )
}

const SolveRow = memo(function SolveRow({
  solve,
  number,
  setSize,
  dialog,
  menuOpen,
  onOpenMenu,
  onSetPenalty,
}: SolveRowProps) {
  const time = formatSolveTime(solve.rawMs, solve.penalty)
  const effective =
    solve.penalty === '+2'
      ? `Effective ${formatEffectiveSolveTime(solve)}`
      : null
  const raw = solve.penalty === 'dnf' ? `Raw ${formatTime(solve.rawMs)}` : null

  return (
    <HistoryRow
      rowId={solve.id}
      selected={menuOpen}
      data-testid="history-row"
      data-solve-id={solve.id}
      aria-posinset={number}
      aria-setsize={setSize}
      time={<>{time.display}{time.suffix ? <span className="time-suffix">{time.suffix}</span> : null}</>}
      timeClassName={solve.penalty === 'dnf' ? 'is-dnf' : solve.penalty === '+2' ? 'is-penalty' : ''}
      timeTestId="history-time"
      main={{
        'aria-haspopup': dialog ? 'dialog' : 'menu',
        'aria-expanded': dialog ? undefined : menuOpen,
        'aria-label': `Solve ${number}, ${time.display}${time.suffix ?? ''}${taggedLabel(solve)}. Open solve actions.`,
        'data-testid': 'history-main',
        onClick: event => onOpenMenu(solve, event.currentTarget),
      }}
      actions={<PenaltyActions solve={solve} number={number} onSetPenalty={onSetPenalty} />}
    >
      <span className="history-meta">
        <span>#{number}</span>
        <span aria-hidden="true">·</span>
        <time
          dateTime={dateTimeAttribute(solve.createdAt)}
          title={fullTimestamp(solve.createdAt)}
        >
          {formatRelativeTime(solve.createdAt)}
        </time>
        {effective ? (
          <span className="effective-time">{effective}</span>
        ) : raw ? (
          <span className="effective-time">{raw}</span>
        ) : null}
      </span>
      <span className="history-scramble" title={solve.scramble}>
        {solve.scramble}
      </span>
      {solve.comment ? (
        <span className="history-comment" title={solve.comment}>
          {solve.comment}
        </span>
      ) : null}
      <TagList tags={solve.tags} />
    </HistoryRow>
  )
})

function SolveCommentEditor({
  solve,
  autoFocus = true,
  onSetComment,
  onNotify,
  onClose,
}: Pick<SolveHistoryProps, 'onSetComment' | 'onNotify'> & {
  solve: Solve
  autoFocus?: boolean
  onClose?: () => void
}) {
  const { draft, setDraft, flush, failed } = useCommentAutosave(solve, onSetComment, onNotify)
  const mounted = useRef(true)
  const closeOnSave = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  return (
    <div className="solve-menu-comment">
      <Label className="sr-only" htmlFor="solve-comment-input">Solve comment</Label>
      <Textarea
        id="solve-comment-input"
        value={draft}
        maxLength={MAX_SOLVE_COMMENT_LENGTH}
        autoFocus={autoFocus}
        placeholder="Add a comment about this solve"
        onChange={event => {
          closeOnSave.current = false
          setDraft(event.target.value)
        }}
        onBlur={flush}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (
            event.key !== 'Enter' ||
            event.shiftKey ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey
          ) return
          event.preventDefault()
          closeOnSave.current = true
          const saved = flush()
          if (saved === true) {
            closeOnSave.current = false
            onClose?.()
          } else if (saved === false) {
            closeOnSave.current = false
          } else {
            void saved.then(ok => {
              const shouldClose = ok && mounted.current && closeOnSave.current
              closeOnSave.current = false
              if (shouldClose) onClose?.()
            })
          }
        }}
      />
      {/* Comments save themselves; this only follows a failed write. */}
      {failed ? (
        <div className="solve-menu-comment-error" role="alert">
          The comment was not saved. Your draft is still here.
          <button type="button" className="text-button" onClick={flush}>Try again</button>
        </div>
      ) : null}
    </div>
  )
}

function CommentMark() {
  return (
    <svg className="solve-line-comment" width="11" height="11" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5h16v11H11l-5 4v-4H4z" />
    </svg>
  )
}

export const SolveHistory = memo(function SolveHistory({
  view = 'list',
  compact = false,
  csTimerSolveMenu = false,
  showAo5 = true,
  showAo12 = true,
  precision,
  trimming,
  summary,
  sessionName,
  showProgress = false,
  onOpenDetails,
  findBests,
  onOpenPbCard,
  solves,
  phases,
  timerActive = false,
  competition,
  onSetPenalty,
  onDelete,
  onDeleteMany,
  onSelectingChange,
  onSetComment,
  onNotify,
}: SolveHistoryProps) {
  const numberById = useMemo(
    () =>
      new Map(
        solves.map((solve, index) => [solve.id, solves.length - index]),
      ),
    [solves],
  )
  const [collapsedRounds, setCollapsedRounds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const originalItems = useMemo<HistoryItem[]>(() => {
    if (!competition) {
      return solves.map((solve, index) => ({
        id: solve.id,
        type: 'solve' as const,
        solve,
        number: solves.length - index,
      }))
    }

    const roundsNewestFirst = [...competition.rounds].reverse()
    const items: HistoryItem[] = []
    const groupedIds = new Set<string>()
    for (const round of roundsNewestFirst) {
      const collapsed = collapsedRounds.has(round.id)
      const result = competitionRoundResultLabel(
        round,
        competition.format,
        'centiseconds',
      )
      items.push({
        id: `round:${round.id}`,
        type: 'round',
        round,
        label: `Round ${round.number}`,
        result,
        incomplete: !round.complete,
        count: round.attemptCount,
        size: competition.format.size,
      })
      if (collapsed) {
        for (const solve of round.solves) groupedIds.add(solve.id)
        continue
      }
      for (const solve of [...round.solves].reverse()) {
        groupedIds.add(solve.id)
        items.push({
          id: solve.id,
          type: 'solve',
          solve,
          number: numberById.get(solve.id) ?? 0,
        })
      }
    }

    const ungrouped = solves.filter((solve) => !groupedIds.has(solve.id))
    if (ungrouped.length > 0) {
      items.push({
        id: 'round:ungrouped',
        type: 'round',
        round: null,
        label: 'Unassigned',
        result: `${ungrouped.length} ${ungrouped.length === 1 ? 'solve' : 'solves'}`,
        incomplete: true,
        count: ungrouped.length,
        size: competition.format.size,
      })
      for (const solve of ungrouped) {
        items.push({
          id: solve.id,
          type: 'solve',
          solve,
          number: numberById.get(solve.id) ?? 0,
        })
      }
    }
    return items
  }, [collapsedRounds, competition, numberById, solves])

  const [sort, setSort] = useState<SolveSort | null>(null)
  const [search, setSearch] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const lastSelectedId = useRef<string | null>(null)
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  const canSelect = Boolean(onDeleteMany) && !timerActive
  const findButton = useRef<HTMLButtonElement>(null)
  const lineView = !compact && view !== 'list' ? view : undefined
  const sizes = useMemo(() => ([5, 12] as const).filter(size => lineView !== 'pace' && (size === 5 ? showAo5 : showAo12)), [lineView, showAo5, showAo12])
  const table = useMemo(() => compact || lineView ? solveTableData(solves, sizes, trimming) : null, [compact, lineView, solves, sizes, trimming])
  const pace = useMemo(() => lineView ? solvePace(solves) : null, [lineView, solves])
  const activeSort = sort && (sort.column === 1 || sizes.includes(sort.column)) ? sort : null
  const query = search?.trim().toLowerCase()
  const historyItems = useMemo(() => {
    if (!table || (!query && !activeSort)) {
      // The latest solve is pinned above the one-line views. Rounds stay whole.
      return lineView && !competition ? originalItems.slice(1) : originalItems
    }
    // Keep round headers attached to their attempts. Only change presentation.
    const result: HistoryItem[] = []
    let header: HistoryItem | undefined
    let rows: Extract<HistoryItem, { type: 'solve' }>[] = []
    const flush = () => {
      if (header && (!query || rows.length)) result.push(header)
      if (activeSort) rows.sort((a, b) => table.compare(a.number, b.number, activeSort))
      for (const row of rows) result.push(row)
      rows = []
    }
    for (const item of originalItems) {
      if (item.type === 'round') {
        flush()
        header = item
      } else if (!query || table.matches(item.number, query, precision)) {
        rows.push(item)
      }
    }
    flush()
    return result
  }, [originalItems, activeSort, query, table, precision, lineView, competition])

  const history = useHistoryList(historyItems, solves[0]?.id)
  const { scrollRef, captureAnchor } = history
  const [editing, setEditing] = useState<'comment' | 'tags' | null>(null)
  const closeEditor = useCallback(() => setEditing(null), [])
  // The menu finds its place on every render.
  const [, placeMenu] = useReducer((renders: number) => renders + 1, 0)
  const canTag = useSolveTags() !== null
  const useDialog = csTimerSolveMenu && !!onOpenDetails
  // No menu, or its comment box, may open or stay open over a solve being timed.
  const { openMenu, menuRef, toggleMenu, closeMenu } =
    useHistoryMenu(solves, scrollRef, captureAnchor, useDialog || timerActive, closeEditor)
  // Pressing Enter in the comment box returns to the timer without leaving a focus ring on the row.
  const handleCloseMenu = useCallback(() => closeMenu(false), [closeMenu])
  const openMenuId = openMenu?.id

  useEffect(() => {
    if (!openMenuId) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.repeat) return
      if (event.key.length !== 1 || event.key === ' ') return
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return
      if (document.querySelector('dialog[open]')) return
      const menu = menuRef.current
      let input: HTMLTextAreaElement | HTMLInputElement | null | undefined =
        menu?.querySelector('textarea') ?? menu?.querySelector('input')
      if (!input) {
        flushSync(() => setEditing('comment'))
        input = menuRef.current?.querySelector('textarea')
      }
      if (!input || input.disabled) return
      input.focus({ preventScroll: true })
      input.setSelectionRange(input.value.length, input.value.length)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [menuRef, openMenuId])

  const openDetails = useCallback((solve: Solve, trigger: HTMLElement) => {
    captureAnchor()
    trigger.focus({ preventScroll: true })
    onOpenDetails?.(solve.id, 1)
  }, [captureAnchor, onOpenDetails])
  const openActions = useDialog ? openDetails : toggleMenu
  const grid = { gridTemplateColumns: 'minmax(2.5em, 16%) repeat(' + (sizes.length + 1) + ', minmax(0, 1fr))' }

  const closeSearch = () => {
    setSearch(null)
    requestAnimationFrame(() => findButton.current?.focus({ preventScroll: true }))
  }
  const columnHeader = (column: SolveColumn) => {
    const label = column === 1 ? 'time' : 'ao' + column
    const direction = activeSort?.column === column ? (activeSort.descending ? 'descending' : 'ascending') : undefined
    return (
      <button key={column} type="button" aria-label={'Sort by ' + label}
        aria-pressed={!!direction} data-direction={direction}
        title={direction ? label + ' ' + direction : 'Sort by ' + label}
        onClick={() => {
          setSort(direction === 'descending' ? null : { column, descending: direction === 'ascending' })
          scrollRef.current?.scrollTo?.({ top: 0 })
        }}>{lineView && column === 1 ? 'Time' : label}</button>
    )
  }

  const handleRowPenalty = useCallback(
    (id: string, penalty: Penalty) => {
      captureAnchor()
      onSetPenalty(id, penalty)
    },
    [captureAnchor, onSetPenalty],
  )

  const handleCopy = async (text: string, successMessage: string) => {
    closeMenu()
    const copied = await copyText(text)
    onNotify(copied ? successMessage : 'Could not copy to the clipboard')
  }

  const handlePenalty = (penalty: Penalty) => {
    if (!openMenu) return
    captureAnchor()
    onSetPenalty(openMenu.item.id, penalty)
    closeMenu()
  }

  const handleDelete = () => {
    if (!openMenu) return
    captureAnchor()
    onDelete(openMenu.item.id)
    closeMenu(false)
  }

  const handleSetComment = (id: string, comment: string) => {
    captureAnchor()
    return onSetComment(id, comment)
  }

  const solve = openMenu?.item
  const time = solve ? formatSolveTime(solve.rawMs, solve.penalty) : null
  const secondary = solve?.penalty === '+2'
    ? `Effective ${formatEffectiveSolveTime(solve)}`
    : solve?.penalty === 'dnf' ? `Raw ${formatTime(solve.rawMs)}` : null

  const bests = useMemo(() => openMenuId && findBests ? findBests(openMenuId) : [], [findBests, openMenuId])
  const pbCardAction = bests.length > 0 && onOpenPbCard ? (
    <HistoryMenuAction icon={<ImageIcon size={14} aria-hidden="true" />} onClick={() => {
      closeMenu()
      onOpenPbCard(bests)
    }}>
      PB card
    </HistoryMenuAction>
  ) : null

  const details = lineView && openMenu && solve ? (
    <HistoryActionMenu
      menuRef={menuRef} rect={openMenu.rect} className="solve-card"
      label={`Solve ${openMenu.number} actions`} title={`Solve #${openMenu.number}`}
      time={<>{formatEffectiveSolveTime(solve)}{solve.penalty === '+2' ? <span className="time-suffix">+2</span> : null}</>}
      secondary={(
        <>
          <time dateTime={dateTimeAttribute(solve.createdAt)} title={fullTimestamp(solve.createdAt)}>
            {formatRelativeTime(solve.createdAt)}
          </time>
          {solve.penalty === 'none' ? null : ` · Raw ${formatTime(solve.rawMs)}`}
        </>
      )}
      preview={<PhaseTimes solve={solve} phases={phases} />}
      editor={(
        <>
          <SolveCommentEditor key={solve.id} solve={solve} autoFocus={false}
            onSetComment={handleSetComment} onNotify={onNotify} onClose={handleCloseMenu} />
          {canTag ? <TagEditor key={`tags:${solve.id}`} solve={solve} onNotify={onNotify} onGrow={placeMenu} /> : null}
        </>
      )}
    >
      <div className="solve-card-penalties" role="none">
        <HistoryMenuAction active={solve.penalty === '+2'} dataPenalty="+2"
          title={solve.penalty === '+2' ? 'Remove +2 penalty' : 'Add +2 penalty'}
          onClick={() => handlePenalty(solve.penalty === '+2' ? 'none' : '+2')}>
          +2
        </HistoryMenuAction>
        <HistoryMenuAction active={solve.penalty === 'dnf'} dataPenalty="dnf"
          title={solve.penalty === 'dnf' ? 'Remove DNF' : 'Mark as DNF'}
          onClick={() => handlePenalty(solve.penalty === 'dnf' ? 'none' : 'dnf')}>
          DNF
        </HistoryMenuAction>
        <HistoryMenuAction danger onClick={handleDelete}>Delete</HistoryMenuAction>
      </div>
      <p className="solve-card-scramble"><ScrambleMoves text={solve.scramble} /></p>
      <div className="solve-card-copy" role="none">
        <HistoryMenuAction icon={<CopyIcon size={14} />}
          onClick={() => void handleCopy(solve.scramble, SCRAMBLE_COPIED)}>
          Copy scramble
        </HistoryMenuAction>
        <HistoryMenuAction icon={<CopyIcon size={14} />}
          onClick={() => void handleCopy(`${solveTimeText(solve)} — ${solve.scramble}`, 'Solve copied to clipboard')}>
          Copy solve
        </HistoryMenuAction>
        {pbCardAction}
      </div>
    </HistoryActionMenu>
  ) : null

  const menu = details ?? (openMenu && solve && time ? (
    <HistoryActionMenu
      menuRef={menuRef} rect={openMenu.rect}
      label={`Solve ${openMenu.number} actions`} title={`Solve #${openMenu.number}`}
      time={<>{time.display}{time.suffix ? <span className="time-suffix">{time.suffix}</span> : null}</>}
      secondary={secondary}
      preview={(
        <>
          <PhaseTimes solve={solve} phases={phases} />
          {solve.comment && editing !== 'comment' ? <p className="solve-menu-comment-preview">{solve.comment}</p> : null}
          {editing === 'tags' ? null : <TagList tags={solve.tags} />}
        </>
      )}
      editor={editing === 'comment' ? (
        <SolveCommentEditor key={solve.id} solve={solve}
          onSetComment={handleSetComment} onNotify={onNotify} onClose={handleCloseMenu} />
      ) : editing === 'tags' ? (
        <TagEditor key={solve.id} solve={solve} startOpen onNotify={onNotify} onDone={handleCloseMenu} onGrow={placeMenu} />
      ) : null}
      footer={<HistoryMenuAction icon={<TrashIcon size={14} />} danger onClick={handleDelete}>Delete solve</HistoryMenuAction>}
    >
      <HistoryMenuAction icon={<span className="solve-menu-action-icon" aria-hidden="true">+2</span>}
        onClick={() => handlePenalty(solve.penalty === '+2' ? 'none' : '+2')}>
        {solve.penalty === '+2' ? 'Remove +2 penalty' : 'Add +2 penalty'}
      </HistoryMenuAction>
      <HistoryMenuAction icon={<span className="solve-menu-action-icon" aria-hidden="true">DNF</span>}
        onClick={() => handlePenalty(solve.penalty === 'dnf' ? 'none' : 'dnf')}>
        {solve.penalty === 'dnf' ? 'Remove DNF' : 'Mark as DNF'}
      </HistoryMenuAction>
      <HistoryMenuAction icon={<CopyIcon size={14} />}
        onClick={() => void handleCopy(solve.scramble, SCRAMBLE_COPIED)}>
        Copy scramble
      </HistoryMenuAction>
      <HistoryMenuAction icon={<CopyIcon size={14} />}
        onClick={() => void handleCopy(solveTimeText(solve), 'Solve time copied')}>
        Copy solve time
      </HistoryMenuAction>
      <HistoryMenuAction icon={<CopyIcon size={14} />}
        onClick={() => void handleCopy(`${solveTimeText(solve)} — ${solve.scramble}`, 'Solve copied to clipboard')}>
        Copy solve text
      </HistoryMenuAction>
      {pbCardAction}
      <HistoryMenuAction icon={<PencilIcon size={14} />} onClick={() => setEditing(open => open === 'comment' ? null : 'comment')}>
        {solve.comment ? 'Edit comment' : 'Add comment'}
      </HistoryMenuAction>
      {canTag ? (
        <HistoryMenuAction icon={<TagIcon size={14} />} onClick={() => setEditing(open => open === 'tags' ? null : 'tags')}>
          {solve.tags ? 'Edit tags' : 'Add tags'}
        </HistoryMenuAction>
      ) : null}
    </HistoryActionMenu>
  ) : null)

  // One-line views share a number column sized for the longest solve number.
  const numberWidth = Math.max(2, String(solves.length).length) * 7.5
  const lineGrid = {
    gridTemplateColumns: `${21 + numberWidth}px ` + (lineView === 'pace'
      // Every row is its own grid, so both text columns fit the longest value.
      ? `${formatTime(pace?.slowestMs ?? 0).length * 8.4 + 32}px minmax(0, 1fr) ${Math.max(50, formatTime(pace?.maxDeltaMs ?? 0).length * 7.4 + 10)}px`
      : `minmax(0, 1.25fr) repeat(${sizes.length}, minmax(0, 1fr))`),
  }
  /** Number and time, opening the solve. Shared by the pinned solve and its rows. */
  const lineTrigger = (solve: Solve, number: number, testId: string) => {
    const time = formatEffectiveSolveTime(solve)
    const record = table?.records.get(1)?.has(solves.length - number)
    return (
      <button type="button" className="solve-line-main" data-testid={testId}
        aria-label={`Solve ${number}, ${time}${solve.penalty === '+2' ? ' with +2' : ''}${solve.comment ? ', has a comment' : ''}${taggedLabel(solve)}. Open solve actions.`}
        aria-haspopup={useDialog ? 'dialog' : 'menu'}
        aria-expanded={useDialog ? undefined : openMenu?.id === solve.id}
        onClick={event => openActions(solve, event.currentTarget)}>
        <span className="solve-line-number" style={{ minWidth: numberWidth }}>{number}</span>
        <span className="solve-line-time" title={noteTitle(solve)}>
          <strong data-testid={testId === 'history-main' ? 'history-time' : 'latest-time'}
            data-penalty={solve.penalty} data-record={record}
            title={record ? 'Session best at this solve' : undefined}>
            {time}{solve.penalty === '+2' ? <span className="time-suffix">+2</span> : null}
          </strong>
          {solve.comment ? <CommentMark /> : null}
          {solve.tags ? <TagIcon className="solve-line-comment" size={11} strokeWidth="2.4" /> : null}
        </span>
      </button>
    )
  }
  const latest = lineView ? solves[0] : undefined
  const paceCells = (index: number) => {
    const delta = pace?.deltas[index] ?? null
    if (!pace || delta === null) return <><span className="solve-pace-track" /><span className="solve-pace-delta">—</span></>
    const side = delta < 0 ? 'faster' : delta > 0 ? 'slower' : 'even'
    const width = `${pace.share(delta) * 50}%`
    return (
      <>
        <span className="solve-pace-track" aria-hidden="true">
          <span className="solve-pace-bar" data-pace={side}
            style={delta < 0 ? { right: '50%', width } : { left: '50%', width }} />
        </span>
        <span className="solve-pace-delta" data-pace={side}>
          {delta < 0 ? '−' : delta > 0 ? '+' : ''}{formatTimeWithPrecision(roundAggregateMs(Math.abs(delta)), precision)}
        </span>
      </>
    )
  }

  const toggleSelected = (id: string, shiftKey: boolean) => {
    setSelectedIds((current) => {
      if (shiftKey && lastSelectedId.current) {
        const ids = solves.map((solve) => solve.id)
        const from = ids.indexOf(lastSelectedId.current)
        const to = ids.indexOf(id)
        if (from >= 0 && to >= 0) {
          const [start, end] = from < to ? [from, to] : [to, from]
          return [...new Set([...current, ...ids.slice(start, end + 1)])]
        }
      }
      lastSelectedId.current = id
      return current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    })
  }

  const stopSelecting = () => {
    setSelecting(false)
    setSelectedIds([])
    setConfirmDelete(false)
    lastSelectedId.current = null
    onSelectingChange?.(false)
  }

  const inSession = sessionName ? ` in ${sessionName}` : ''
  const progress = summary && showProgress ? (
    <span
      className="session-summary-item"
      data-testid="session-solve-progress"
      aria-label={`${summary.completed.toLocaleString()} of ${summary.total.toLocaleString()} solves completed${inSession}`}
      title="Completed (non-DNF) / total solves in this session"
    >
      {summary.completed.toLocaleString()} / <span data-testid="solve-count" aria-live="polite">{summary.total.toLocaleString()}</span>
    </span>
  ) : null

  return (
    <HistoryPanel
      view={lineView}
      aside={pace ? (
        <span className="solve-line-mean" data-testid="solves-mean">
          Mean <strong>{pace.meanMs === null ? '—' : formatTimeWithPrecision(pace.meanMs, precision)}</strong>
        </span>
      ) : null}
      latest={latest ? (
        <div className="solve-latest" data-history-id={latest.id} data-testid="latest-solve">
          {lineTrigger(latest, solves.length, 'latest-main')}
          <PenaltyActions solve={latest} number={solves.length} onSetPenalty={handleRowPenalty} />
        </div>
      ) : null}
      title={competition ? 'Attempts' : 'Solves'}
      actions={canSelect ? (
        selecting ? (
          <span className="solve-select-bar" data-testid="solve-select-bar">
            <button type="button" className="text-button" onClick={() => setSelectedIds(solves.map((solve) => solve.id))}>
              Select all
            </button>
            <button type="button" className="text-button" disabled={selectedIds.length === 0}
              onClick={() => { setConfirmDelete(true); onSelectingChange?.(true) }}>
              Delete {selectedIds.length || ''}
            </button>
            <button type="button" className="text-button" onClick={stopSelecting}>Cancel</button>
          </span>
        ) : (
          <button type="button" className="text-button" data-testid="solve-select"
            onClick={() => { setSelecting(true); onSelectingChange?.(true) }}>
            Select
          </button>
        )
      ) : null}
      summary={compact && summary && (
        <span className="solve-table-summary">
          <span>{competition ? 'attempt' : 'solve'}: {summary.completed}/{summary.total}</span>
          <span>mean: {summary.completed
            ? formatTimeWithPrecision(roundAggregateMs(summary.totalTimeMs / summary.completed), precision) : '—'}</span>
        </span>
      )}
      totals={!compact && progress ? (
        <span className="solve-totals" role="group" aria-label="Current session summary" data-testid="session-totals">
          {progress}
        </span>
      ) : null}
      columns={lineView ? solves.length > 0 && (lineView === 'pace' ? (
        <div className="solve-line-head" style={lineGrid} aria-hidden="true">
          <span>#</span><span>Time</span>
          <span className="solve-pace-legend"><span>Faster</span><span>Slower</span></span>
          <span className="solve-pace-delta">vs mean</span>
        </div>
      ) : (
        <div className="solve-line-head" style={lineGrid}>
          <span aria-hidden="true">#</span>{columnHeader(1)}{sizes.map(columnHeader)}
        </div>
      )) : compact && (search === null ? (
        <div className="solve-table-head" style={grid}>
          <button ref={findButton} type="button" aria-label="Find a solve" title="Find a solve" onClick={() => setSearch('')}>
            <svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2" aria-hidden="true">
              <circle cx="14" cy="10" r="6.5" /><path d="m9 15-6 6" />
            </svg>
          </button>
          {columnHeader(1)}{sizes.map(columnHeader)}
        </div>
      ) : (
        <div className="solve-table-search">
          <Input type="search" aria-label="Find a solve" placeholder="Find a time, #, comment or tag" autoFocus
            value={search} onChange={event => {
              setSearch(event.target.value)
              scrollRef.current?.scrollTo?.({ top: 0 })
            }}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                closeSearch()
              }
            }} />
          <button type="button" aria-label="Close solve search" onClick={closeSearch}><CloseIcon size={15} /></button>
        </div>
      ))}
      noMatches={!!query && !historyItems.length}
      count={solves.length}
      empty={competition ? 'No attempts yet.' : 'No solves yet.'}
      listLabel={competition ? 'Attempt history' : 'Solve history'}
      listTestId="history-list"
      countTestId="solve-count"
      history={history}
      renderRows={(start, end) => historyItems.slice(start, end).map((item) => {
        if (item.type === 'round') {
          const key = item.round?.id ?? 'ungrouped'
          const collapsed = collapsedRounds.has(key)
          return (
            <li
              key={item.id}
              className={`competition-round-header${collapsed ? ' is-collapsed' : ''}${item.incomplete ? ' is-incomplete' : ''}`}
              data-history-id={item.id}
              data-testid={`competition-round-header-${item.round?.number ?? 'ungrouped'}`}
            >
              <button
                type="button"
                className="competition-round-header-button"
                aria-expanded={!collapsed}
                onClick={() =>
                  setCollapsedRounds((current) => {
                    const next = new Set(current)
                    if (next.has(key)) next.delete(key)
                    else next.add(key)
                    return next
                  })
                }
              >
                <span className="competition-round-header-name">
                  {item.label}
                  {item.round && competition ? (
                    <span className="competition-round-header-format">
                      {competitionFormatLabel(competition.format)}
                    </span>
                  ) : null}
                </span>
                <span className="competition-round-header-result">
                  {item.result}
                </span>
                <span className="competition-round-header-state">
                  {item.round
                    ? `${item.count}/${item.size}`
                    : `${item.count}`}
                </span>
              </button>
            </li>
          )
        }
        if (selecting) {
          const { solve, number } = item
          const checked = selected.has(solve.id)
          return (
            <li key={solve.id} className={`solve-select-row${checked ? ' is-selected' : ''}`}
              data-history-id={solve.id} data-solve-id={solve.id} data-testid="history-row">
              <label>
                <input type="checkbox" checked={checked}
                  aria-label={`Select solve ${number}`}
                  onChange={(event) => toggleSelected(solve.id, event.nativeEvent instanceof MouseEvent && event.nativeEvent.shiftKey)}
                  onClick={(event) => {
                    if (event.shiftKey) {
                      event.preventDefault()
                      toggleSelected(solve.id, true)
                    }
                  }} />
                <span>#{number}</span>
                <strong>{formatSolveTime(solve.rawMs, solve.penalty).display}</strong>
              </label>
            </li>
          )
        }
        if (table && lineView) {
          const { solve, number } = item
          const index = solves.length - number
          return (
            <li key={solve.id} className="solve-line" style={lineGrid}
              data-history-id={solve.id} data-solve-id={solve.id} data-testid="history-row"
              aria-posinset={number} aria-setsize={solves.length}>
              {lineTrigger(solve, number, 'history-main')}
              {lineView === 'pace' ? paceCells(index) : sizes.map(size => {
                if (number < size) return <span key={size} className="solve-line-average">–</span>
                const value = table.display(index, size, precision)
                const best = table.records.get(size)?.has(index)
                return (
                  <button key={size} type="button" className="solve-line-average" aria-haspopup="dialog" data-record={best}
                    title={best ? 'Session best at this solve' : undefined}
                    aria-label={`Solve ${number}, ao${size} ${value}`}
                    onClick={event => {
                      captureAnchor()
                      event.currentTarget.focus({ preventScroll: true })
                      onOpenDetails?.(solve.id, size)
                    }}>{value}</button>
                )
              })}
            </li>
          )
        }
        if (table && onOpenDetails) {
          const { solve, number } = item
          // History is newest-first. Round headings and collapsed rows never shift a window.
          const index = solves.length - number
          const time = table.display(index, 1)
          const record = table.records.get(1)?.has(index)
          return (
            <li key={solve.id} className="solve-table-row" style={grid}
              data-history-id={solve.id} data-solve-id={solve.id} data-testid="history-row"
              aria-posinset={number} aria-setsize={solves.length}>
              <button type="button" className="solve-table-single" data-testid="history-main"
                aria-label={`Solve ${number}, ${time}${taggedLabel(solve)}. Open solve actions.`}
                aria-haspopup={useDialog ? 'dialog' : 'menu'}
                aria-expanded={useDialog ? undefined : openMenu?.id === solve.id}
                onClick={event => openActions(solve, event.currentTarget)}>
                <span className="solve-table-number" title={noteTitle(solve)}>
                  {number}{(solve.comment || solve.tags) && '*'}
                </span>
                <strong data-testid="history-time" data-penalty={solve.penalty} data-record={record}
                  title={record ? 'Session best at this solve' : undefined}>{time}</strong>
              </button>
              {sizes.map(size => {
                if (number < size) return <span key={size}>-</span>
                const value = table.display(index, size, precision)
                const best = table.records.get(size)?.has(index)
                return (
                  <button key={size} type="button" aria-haspopup="dialog" data-record={best}
                    title={best ? 'Session best at this solve' : undefined}
                    aria-label={`Solve ${number}, ao${size} ${value}`}
                    onClick={event => {
                      captureAnchor()
                      event.currentTarget.focus({ preventScroll: true })
                      onOpenDetails(solve.id, size)
                    }}>{value}</button>
                )
              })}
            </li>
          )
        }
        return (
          <SolveRow
            key={item.solve.id}
            solve={item.solve}
            number={item.number}
            setSize={solves.length}
            menuOpen={openMenu?.id === item.solve.id}
            dialog={useDialog}
            onOpenMenu={openActions}
            onSetPenalty={handleRowPenalty}
          />
        )
      })}
    >
      {menu}
      <ConfirmDialog
        open={confirmDelete}
        eyebrow="Solves"
        title={selectedIds.length === 1 ? 'Delete this solve?' : `Delete ${selectedIds.length} solves?`}
        description="The selected solves leave this session. Undo can bring them back."
        cancelLabel="Keep solves"
        confirmLabel="Delete solves"
        holdToConfirm
        onCancel={() => { setConfirmDelete(false); onSelectingChange?.(selecting) }}
        onConfirm={() => {
          onDeleteMany?.(selectedIds)
          stopSelecting()
        }}
      />
    </HistoryPanel>
  )
})
