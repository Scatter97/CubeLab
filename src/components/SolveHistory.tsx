import { memo, useCallback, useMemo, useRef, useState } from 'react'
import type { AverageTrimming, CompetitionFormat, Penalty, Solve, StatPrecision } from '../types'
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
import { useHistoryList } from '../hooks/useHistoryList'
import { useHistoryMenu } from '../hooks/useHistoryMenu'
import { HistoryActionMenu, HistoryMenuAction } from './HistoryActionMenu'
import { HistoryPanel, HistoryRow } from './HistoryPanel'
import { solveTableData, type SolveColumn, type SolveSort } from '../lib/solveTable'
import { roundAggregateMs } from '../lib/stats'
import { MAX_SOLVE_COMMENT_LENGTH, type SessionSummary } from '../lib/sessions'
import {
  CloseIcon,
  CopyIcon,
  PencilIcon,
  TrashIcon,
} from './Icons'

interface SolveHistoryProps {
  compact?: boolean
  csTimerSolveMenu?: boolean
  showAo5?: boolean
  showAo12?: boolean
  precision?: StatPrecision
  trimming?: AverageTrimming
  summary?: SessionSummary
  onOpenDetails?: (id: string, size: 1 | 5 | 12) => void
  solves: readonly Solve[]
  competition?: {
    format: CompetitionFormat
    rounds: readonly CompetitionRound[]
  }
  onSetPenalty: (id: string, penalty: Penalty) => void
  onDelete: (id: string) => void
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
  onHoverMenu: (solve: Solve, trigger: HTMLElement) => void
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

const SolveRow = memo(function SolveRow({
  solve,
  number,
  setSize,
  dialog,
  menuOpen,
  onOpenMenu,
  onHoverMenu,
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
        'aria-label': `Solve ${number}, ${time.display}${time.suffix ?? ''}. Open solve actions.`,
        'data-testid': 'history-main',
        onClick: event => onOpenMenu(solve, event.currentTarget),
        // While a row menu is open, hovering another solve promotes it.
        onMouseEnter: event => onHoverMenu(solve, event.currentTarget),
      }}
      actions={(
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
      )}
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
    </HistoryRow>
  )
})

export const SolveHistory = memo(function SolveHistory({
  compact = false,
  csTimerSolveMenu = false,
  showAo5 = true,
  showAo12 = true,
  precision,
  trimming,
  summary,
  onOpenDetails,
  solves,
  competition,
  onSetPenalty,
  onDelete,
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
  const findButton = useRef<HTMLButtonElement>(null)
  const sizes = useMemo(() => ([5, 12] as const).filter(size => size === 5 ? showAo5 : showAo12), [showAo5, showAo12])
  const table = useMemo(() => compact ? solveTableData(solves, sizes, trimming) : null, [compact, solves, sizes, trimming])
  const activeSort = sort && (sort.column === 1 || sizes.includes(sort.column)) ? sort : null
  const query = search?.trim().toLowerCase()
  const historyItems = useMemo(() => {
    if (!table || (!query && !activeSort)) return originalItems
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
  }, [originalItems, activeSort, query, table, precision])

  const history = useHistoryList(historyItems, solves[0]?.id)
  const { scrollRef, captureAnchor } = history
  const [commentEditing, setCommentEditing] = useState(false)
  const [commentDraft, setCommentDraft] = useState('')
  const [commentError, setCommentError] = useState<string | null>(null)
  const resetEditor = useCallback((solve: Solve) => {
    setCommentDraft(solve.comment)
    setCommentEditing(false)
    setCommentError(null)
  }, [])
  const useDialog = csTimerSolveMenu && !!onOpenDetails
  const { openMenu, menuRef, toggleMenu, hoverMenu, closeMenu } =
    useHistoryMenu(solves, scrollRef, captureAnchor, useDialog, resetEditor)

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
        }}>{label}</button>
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

  const handleSaveComment = () => {
    if (!openMenu) return
    captureAnchor()
    const saved = onSetComment(openMenu.item.id, commentDraft.trim())
    const finish = (ok: boolean) => {
      if (ok === false) {
        setCommentError(
          'The comment was not saved. Your draft is still here; retry when browser storage is available.',
        )
        onNotify('Could not save solve comment')
        return
      }
      setCommentError(null)
      onNotify('Solve comment saved')
      closeMenu()
    }
    if (typeof saved !== 'boolean') {
      void saved.then(finish)
      return
    }
    finish(saved)
  }

  const solve = openMenu?.item
  const time = solve ? formatSolveTime(solve.rawMs, solve.penalty) : null
  const secondary = solve?.penalty === '+2'
    ? `Effective ${formatEffectiveSolveTime(solve)}`
    : solve?.penalty === 'dnf' ? `Raw ${formatTime(solve.rawMs)}` : null

  const menu = openMenu && solve && time ? (
    <HistoryActionMenu
      menuRef={menuRef} rect={openMenu.rect}
      label={`Solve ${openMenu.number} actions`} title={`Solve #${openMenu.number}`}
      time={<>{time.display}{time.suffix ? <span className="time-suffix">{time.suffix}</span> : null}</>}
      secondary={secondary}
      preview={solve.comment ? <p className="solve-menu-comment-preview">{solve.comment}</p> : null}
      editor={commentEditing ? (
        <div className="solve-menu-comment">
          <label className="sr-only" htmlFor="solve-comment-input">Solve comment</label>
          <textarea
            id="solve-comment-input"
            value={commentDraft}
            maxLength={MAX_SOLVE_COMMENT_LENGTH}
            autoFocus
            placeholder="Add a comment about this solve"
            onChange={event => setCommentDraft(event.target.value)}
          />
          <div className="solve-menu-comment-actions">
            <button type="button" className="text-button" onClick={() => {
              setCommentEditing(false)
              setCommentError(null)
            }}>
              Cancel
            </button>
            <button type="button" className="button button-primary button-small" onClick={handleSaveComment}>
              Save comment
            </button>
          </div>
          {commentError ? (
            <p className="solve-menu-comment-error" role="alert">
              {commentError}
            </p>
          ) : null}
        </div>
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
      <HistoryMenuAction icon={<PencilIcon size={14} />} onClick={() => {
        setCommentEditing(editing => !editing)
        setCommentError(null)
      }}>
        {solve.comment ? 'Edit comment' : 'Add comment'}
      </HistoryMenuAction>
    </HistoryActionMenu>
  ) : null

  return (
    <HistoryPanel
      title={competition ? 'Attempts' : 'Solves'}
      summary={compact && summary && (
        <span className="solve-table-summary">
          <span>{competition ? 'attempt' : 'solve'}: {summary.completed}/{summary.total}</span>
          <span>mean: {summary.completed
            ? formatTimeWithPrecision(roundAggregateMs(summary.totalTimeMs / summary.completed), precision) : '—'}</span>
        </span>
      )}
      columns={compact && (search === null ? (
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
          <input type="search" aria-label="Find a solve" placeholder="Find a time, # or comment" autoFocus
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
                aria-label={`Solve ${number}, ${time}. Open solve actions.`}
                aria-haspopup={useDialog ? 'dialog' : 'menu'}
                aria-expanded={useDialog ? undefined : openMenu?.id === solve.id}
                onMouseEnter={event => hoverMenu(solve, event.currentTarget)}
                onClick={event => openActions(solve, event.currentTarget)}>
                <span className="solve-table-number" title={solve.comment || undefined}>
                  {number}{solve.comment && '*'}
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
            onHoverMenu={hoverMenu}
            onSetPenalty={handleRowPenalty}
          />
        )
      })}
    >
      {menu}
    </HistoryPanel>
  )
})
