import { Toggle } from '@/components/ui/controls'
import { Button, ButtonGroup, Textarea } from '@/components/ui/elements'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCommentAutosave } from '../hooks/useCommentAutosave'
import type { DrawScrambleMode } from '../hooks/useDrawScrambleMode'
import { useModalDialog } from '../hooks/useModalDialog'
import { useSolveTags } from '../hooks/useSolveTags'
import { getAverageTrimCounts } from '../lib/averageTrimming'
import { copyText, SCRAMBLE_COPIED } from '../lib/clipboard'
import { isDateTimestamp } from '../lib/dates'
import { isUnscrambledEvent } from '../lib/events'
import { formatEffectiveSolveTime, formatStatValue, formatTime } from '../lib/format'
import { canDrawSolveScramble, solveScrambleButtonLabel } from '../lib/scrambleDiagram'
import {
  INSPECTION_PENALTY_LOCKED_REASON,
  isInspectionPenaltyLocked,
  MAX_SOLVE_COMMENT_LENGTH,
} from '../lib/sessions'
import { calculateAverage, calculateMeanOf3, effectiveTimeMs } from '../lib/stats'
import type { AverageTrimming, Penalty, PuzzleEvent, Solve, StatPrecision } from '../types'
import { CloseIcon, CopyIcon, CubeIcon, TrashIcon } from './Icons'
import { PhaseTimes } from './PhaseTimes'
import { ScrambleDiagram } from './ScrambleDiagram'
import { ScrambleMoves } from './ScrambleMoves'
import { TagEditor } from './SolveTags'

const SAVE_FAILED = 'Could not save. Your draft is still here. Try again.'

interface Props {
  solves: readonly Solve[]
  index: number
  size: number
  /** An untrimmed mean, such as mo3, instead of an average. */
  mean?: boolean
  /** Opens a single solve on its text report. */
  startWithReport?: boolean
  event: PuzzleEvent
  /** Set for a solve in a phased session. */
  phases?: readonly string[]
  trimming: AverageTrimming
  precision: StatPrecision
  drawScrambleMode?: DrawScrambleMode
  drawScrambleRotate?: boolean
  onSetPenalty: (id: string, penalty: Penalty) => boolean | Promise<boolean>
  onSetComment: (id: string, comment: string) => boolean | Promise<boolean>
  onDelete: (id: string) => void
  onReplay: (text: string) => void
  /** Saves the reported solves, given newest first, as a CSV file. */
  onExportCsv?: (solves: Solve[]) => void
  /** Set when this result is a personal best. */
  onOpenPbCard?: () => void
  onNotify: (message: string) => void
  notification?: ReactNode
  onClose: () => void
}

function resultText(solve: Solve) {
  if (solve.penalty === 'dnf') return `DNF (${formatTime(solve.rawMs)})`
  return formatEffectiveSolveTime(solve) + (solve.penalty === '+2' ? '+' : '')
}

function windowName({ size, mean }: Pick<Props, 'size' | 'mean'>) {
  return `${mean ? 'mo' : 'ao'}${size}`
}

function reportText({ solves, index, size, mean, trimming, precision }: Props) {
  const entries = solves.slice(index, index + size).reverse()
  const excluded = new Set<Solve>()
  let heading = 'Single'
  if (mean) {
    heading = `${windowName({ size, mean })}  ${formatStatValue(calculateMeanOf3(entries), precision)}`
  } else if (size > 1) {
    const { better, worse } = getAverageTrimCounts(size, trimming)
    const sorted = [...entries].sort((a, b) => (effectiveTimeMs(a) ?? Infinity) - (effectiveTimeMs(b) ?? Infinity))
    for (const entry of [...sorted.slice(0, better), ...sorted.slice(size - worse)]) excluded.add(entry)
    heading = `${windowName({ size })}  ${formatStatValue(calculateAverage(entries, size, trimming), precision)}`
  }
  const rows = entries.map((item, i) => {
    const time = resultText(item)
    const label = excluded.has(item) ? '(' + time + ')' : time
    return `#${solves.length - index - size + 1 + i}  ${label}  ${item.scramble}${item.comment ? '  [' + item.comment + ']' : ''}`
  })
  return [heading, '', ...rows].join('\n')
}

export function SolveDetailsDialog(props: Props) {
  const [busy, setBusy] = useState(false)
  const skipFocusRestore = useRef(false)
  const solve = props.solves[props.index]
  const open = !!solve
  const { dialogRef, handleKeyDown } = useModalDialog(open)

  useEffect(() => {
    if (open) {
      skipFocusRestore.current = false
      // A report opens calm: the title takes focus, which shows no outline.
      dialogRef.current?.querySelector<HTMLElement>('h2[tabindex]')?.focus({ preventScroll: true })
    } else if (skipFocusRestore.current) {
      skipFocusRestore.current = false
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        document.activeElement.blur()
      }
    }
  }, [dialogRef, open])

  const closeFromComment = () => {
    skipFocusRestore.current = true
    props.onClose()
  }

  return (
    <dialog ref={dialogRef} className="confirm-dialog solve-details" aria-labelledby="solve-details-title"
      onKeyDown={handleKeyDown}
      onCancel={event => {
        event.preventDefault()
        if (!busy) props.onClose()
      }}
      onClick={event => {
        if (event.target === event.currentTarget && !busy) props.onClose()
      }}>
      {solve && (
        <SolveDetails
          key={solve.id}
          {...props}
          solve={solve}
          busy={busy}
          setBusy={setBusy}
          onCloseFromComment={closeFromComment}
        />
      )}
      {props.notification}
    </dialog>
  )
}

function SolveDetails(
  props: Props & {
    solve: Solve
    busy: boolean
    setBusy: (value: boolean) => void
    onCloseFromComment: () => void
  },
) {
  const { busy, setBusy } = props
  const content = useRef<HTMLDivElement>(null)
  const commentRef = useRef<HTMLTextAreaElement>(null)
  const { solves, solve, size, mean, startWithReport, drawScrambleMode = 'net', drawScrambleRotate = false, onExportCsv, onOpenPbCard, index, onSetPenalty, onSetComment, onDelete, onClose, onCloseFromComment, onReplay, phases } = props
  const { draft, setDraft, flush, failed } = useCommentAutosave(solve, onSetComment, props.onNotify)
  const canTag = useSolveTags() !== null
  const [report, setReport] = useState(size > 1 || !!startWithReport)
  const [deleting, setDeleting] = useState(false)
  const [showDiagram, setShowDiagram] = useState(false)
  const [message, setMessage] = useState('')
  const number = solves.length - index
  const penaltyLocked = isInspectionPenaltyLocked(solve)
  const time = resultText(solve)
  const date = isDateTimestamp(solve.createdAt) ? new Date(solve.createdAt).toLocaleString() : 'Unknown date'
  const text = report ? reportText(props) : ''

  useEffect(() => {
    if (report || deleting || busy) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.repeat) return
      if (event.key.length !== 1 || event.key === ' ') return
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return
      const input = commentRef.current
      if (!input || input.disabled) return
      input.focus({ preventScroll: true })
      input.setSelectionRange(input.value.length, input.value.length)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [busy, deleting, report])

  const save = async (write: () => boolean | Promise<boolean>, done?: () => void) => {
    setBusy(true)
    setMessage('')
    let saved = false
    try {
      saved = await write()
    } catch {
      // Treat a rejected storage operation the same as a failed commit.
    } finally {
      setBusy(false)
    }
    if (saved) done?.()
    else setMessage(SAVE_FAILED)
  }
  const finish = (done: () => void) => {
    // Leave the dialog open when a comment cannot be saved.
    const saved = flush()
    if (saved === true) done()
    else void save(() => saved, done)
  }
  const copy = async (value: string, success: string) => {
    const copied = await copyText(value, content.current ?? document.body)
    props.onNotify(copied ? success : 'Could not copy to the clipboard')
  }

  return (
    <div ref={content} className="dialog-content" aria-busy={busy}>
      <div className="solve-details-header">
        <h2 id="solve-details-title" tabIndex={report ? -1 : undefined}>{size === 1 ? 'Solve #' + number : `${windowName({ size, mean })} · Solves #${number - size + 1}–${number}`}</h2>
        <Button type="button" className="text-button" aria-label="Close" disabled={busy} onClick={onClose}><CloseIcon /></Button>
      </div>
      {report ? (
        <>
          <Textarea className="solve-report" aria-label="Solve statistics" readOnly value={text} />
          {size > 1 && !mean && <p>Parentheses mark results excluded from the average.</p>}
          <ButtonGroup className="dialog-actions">
            {size === 1 && !startWithReport && <Button type="button" className="button button-secondary" onClick={() => setReport(false)}>Back</Button>}
            {onOpenPbCard && (size > 1 || startWithReport) && (
              <Button type="button" className="button button-secondary" onClick={onOpenPbCard}>PB card</Button>
            )}
            {onExportCsv && <Button type="button" className="button button-secondary"
              onClick={() => onExportCsv(solves.slice(index, index + size))}>Export CSV</Button>}
            <Button type="button" className="button button-secondary" onClick={() => void copy(text,
              size === 1 ? 'Solve copied to clipboard' : `${windowName({ size, mean })} copied to clipboard`)}>Copy</Button>
            <Button type="button" className="button button-primary" onClick={onClose}>OK</Button>
          </ButtonGroup>
        </>
      ) : deleting ? (
        <>
          <p>Delete solve #{number} ({time})?</p>
          <ButtonGroup className="dialog-actions">
            <Button type="button" className="button button-secondary" onClick={() => setDeleting(false)}>Cancel</Button>
            <Button type="button" className="button button-danger" onClick={() => { onClose(); onDelete(solve.id) }}>Delete solve</Button>
          </ButtonGroup>
        </>
      ) : (
        <>
          <div className="solve-details-result">
            <Button type="button" className="text-button" title="Copy solve time" aria-label="Copy solve time"
              onClick={() => void copy(time, 'Solve time copied')}>{time}</Button>
          </div>
          <div className="solve-details-controls">
            {(['none', '+2', 'dnf'] as const).map(penalty => (
              <Toggle type="button" key={penalty} aria-pressed={solve.penalty === penalty}
                disabled={busy || penaltyLocked}
                title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
                aria-label={penalty === 'none' ? 'No penalty' : penalty.toUpperCase()}
                onClick={() => void save(() => onSetPenalty(solve.id, penalty))}>
                {penalty === 'none' ? 'OK' : penalty.toUpperCase()}
              </Toggle>
            ))}
            <Button type="button" title="Delete solve" aria-label="Delete solve" disabled={busy}
              onClick={() => { setShowDiagram(false); setDeleting(true) }}><TrashIcon size={16} /></Button>
          </div>
          {penaltyLocked ? (
            <p className="settings-note">{INSPECTION_PENALTY_LOCKED_REASON}.</p>
          ) : null}
          <label className="solve-details-field">Comment
            <Textarea ref={commentRef} rows={2} value={draft} placeholder="Add a comment" disabled={busy}
              maxLength={MAX_SOLVE_COMMENT_LENGTH} onBlur={flush}
              onChange={event => { setMessage(''); setDraft(event.target.value) }}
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
                if (!busy) finish(onCloseFromComment)
              }} />
          </label>
          {canTag ? (
            <div className="solve-details-field">Tags
              <TagEditor solve={solve} disabled={busy} onNotify={props.onNotify}
                onDone={() => finish(onCloseFromComment)} />
            </div>
          ) : null}
          <div className="solve-details-field">Scramble
            <div className="solve-details-scramble-wrap">
              <Button type="button" className="solve-details-scramble" title="Copy scramble" aria-label="Copy scramble"
                disabled={!solve.scramble} onClick={() => void copy(solve.scramble, SCRAMBLE_COPIED)}>
                {solve.scramble ? <ScrambleMoves text={solve.scramble} /> : '—'} <CopyIcon size={14} />
              </Button>
              {canDrawSolveScramble(solve.event, solve.scramble) ? (
                <Button type="button" className="button button-secondary solve-details-diagram-toggle" disabled={busy}
                  aria-expanded={showDiagram} onClick={() => setShowDiagram(open => !open)}>
                  <CubeIcon size={14} />
                  {solveScrambleButtonLabel(drawScrambleMode, showDiagram)}
                </Button>
              ) : null}
              {showDiagram ? (
                <ScrambleDiagram event={solve.event} scramble={solve.scramble} mode={drawScrambleMode} rotate3d={drawScrambleRotate} />
              ) : null}
            </div>
          </div>
          {solve.phaseSplitsMs && phases ? (
            <div className="solve-details-field">Phases <PhaseTimes solve={solve} phases={phases} /></div>
          ) : null}
          <div className="solve-details-field">Date <span>{date}</span></div>
          <ButtonGroup className="dialog-actions">
            <Button type="button" className="button button-secondary" disabled={busy}
              onClick={() => finish(() => { setShowDiagram(false); setReport(true) })}>1-solve stat.</Button>
            {onOpenPbCard && (
              <Button type="button" className="button button-secondary" disabled={busy} onClick={onOpenPbCard}>PB card</Button>
            )}
            {solve.event === props.event && !isUnscrambledEvent(props.event) && solve.scramble.trim() && (
              <Button type="button" className="button button-secondary" disabled={busy}
                onClick={() => finish(() => { onReplay(solve.scramble); onClose() })}>Retry</Button>
            )}
            <Button type="button" className="button button-primary" disabled={busy}
              onClick={() => finish(onClose)}>OK</Button>
          </ButtonGroup>
        </>
      )}
      {(message || failed) && <p role="status">{message || SAVE_FAILED}</p>}
    </div>
  )
}
