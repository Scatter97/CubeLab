import { memo } from 'react'
import { useHistoryList } from '../../hooks/useHistoryList'
import { useHistoryMenu } from '../../hooks/useHistoryMenu'
import { copyText } from '../../lib/clipboard'
import { formatRelativeTime, formatSolveTime } from '../../lib/format'
import { dateTimeAttribute } from '../../lib/dates'
import { INSPECTION_PENALTY_LOCKED_REASON } from '../../lib/sessions'
import { trainingCase } from '../../lib/training/catalog/trainingCases'
import { trainingTime } from '../../lib/training/format'
import { isTrainingInspectionPenaltyLocked, trainingAttemptMs, trainingPenalty } from '../../lib/training/results'
import { storedTrainingEstimate } from '../../lib/training/stats'
import type { TrainingAttempt } from '../../lib/training/types'
import type { Penalty } from '../../types'
import { HistoryPanel, HistoryRow } from '../HistoryPanel'
import { HistoryActionMenu, HistoryMenuAction } from '../HistoryActionMenu'
import { CopyIcon, ListIcon, TrashIcon } from '../Icons'
import { PenaltyActions } from '../PenaltyActions'

interface Props {
  attempts: readonly TrainingAttempt[]
  selectedId: string | null
  locked: boolean
  showEstimated: boolean
  onOpen: (id: string) => void
  onSetPenalty: (id: string, penalty: Penalty) => void
  onDelete: (id: string) => boolean
  onNotify: (message: string) => void
}

/** What a +2 or DNF hides: the time that counts, or the measured one. */
function countedTime(attempt: TrainingAttempt): string | null {
  const penalty = trainingPenalty(attempt)
  return penalty === '+2' ? `Effective ${trainingTime(trainingAttemptMs(attempt))}`
    : penalty === 'dnf' ? `Raw ${trainingTime(attempt.rawMs)}` : null
}

export const TrainingAttempts = memo(function TrainingAttempts({
  attempts, selectedId, locked, showEstimated, onOpen, onSetPenalty, onDelete, onNotify,
}: Props) {
  const history = useHistoryList(attempts)
  const { openMenu, menuRef, toggleMenu, closeMenu } =
    useHistoryMenu(attempts, history.scrollRef, history.captureAnchor, locked)
  const attempt = openMenu?.item
  const penalty = attempt ? trainingPenalty(attempt) : null
  const attemptPenaltyLocked = isTrainingInspectionPenaltyLocked(attempt)
  const shown = attempt ? formatSolveTime(attempt.rawMs, penalty ?? 'none') : null
  const time = shown ? `${shown.display}${shown.suffix ?? ''}` : ''
  const counted = attempt ? countedTime(attempt) : null
  const name = attempt ? trainingCase(attempt.caseId)?.name ?? attempt.caseId : ''
  const setup = attempt?.setup.generated.scramble ?? ''

  const setPenalty = (id: string, next: Penalty) => {
    history.captureAnchor()
    onSetPenalty(id, next)
  }
  const copy = async (text: string, message: string) => {
    closeMenu()
    const copied = await copyText(text)
    onNotify(copied ? message : 'Could not copy to the clipboard')
  }
  return (
    <HistoryPanel
      title="Attempts" count={attempts.length} empty="No attempts yet."
      listLabel="Training attempt history" listTestId="attempt-history-list" countTestId="attempt-count"
      windowToggleTestId="attempt-history-window-toggle" history={history} locked={locked}
      renderRows={(start, end) => attempts.slice(start, end).map((attempt, offset) => {
        const number = attempts.length - start - offset
        const menuOpen = openMenu?.id === attempt.id
        const selected = menuOpen || selectedId === attempt.id
        const penalty = trainingPenalty(attempt)
        const time = formatSolveTime(attempt.rawMs, penalty ?? 'none')
        const counted = countedTime(attempt)
        const name = trainingCase(attempt.caseId)?.name ?? attempt.caseId
        const estimate = showEstimated ? storedTrainingEstimate(attempt) : null
        return (
          <HistoryRow key={attempt.id} rowId={attempt.id} selected={selected}
            time={<>{time.display}{time.suffix ? <span className="time-suffix">{time.suffix}</span> : null}</>}
            timeClassName={penalty === 'dnf' ? 'is-dnf' : penalty === '+2' ? 'is-penalty' : undefined}
            data-testid="attempt-history-row" aria-posinset={start + offset + 1} aria-setsize={attempts.length}
            main={{
              'aria-haspopup': 'menu', 'aria-expanded': menuOpen, disabled: locked,
              onClick: event => toggleMenu(attempt, event.currentTarget),
            }}
            actions={<PenaltyActions id={attempt.id} penalty={penalty} label={`attempt ${number}`}
              disabled={locked || penalty === null}
              lockedReason={isTrainingInspectionPenaltyLocked(attempt) ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
              onSetPenalty={setPenalty} />}>
            <span className="history-meta">
              <span>#{number}</span><span aria-hidden="true">·</span>
              <time dateTime={dateTimeAttribute(attempt.createdAt)} title={new Date(attempt.createdAt).toLocaleString()}>{formatRelativeTime(attempt.createdAt)}</time>
              {counted ? <span className="effective-time">{counted}</span> : null}
            </span>
            <span className="history-scramble">{name}
              {estimate !== null ? ` · Est. ${trainingTime(estimate)}` : penalty === null ? ' · Legacy result' : ''}
            </span>
          </HistoryRow>
        )
      })}
    >
      {openMenu && attempt ? (
        <HistoryActionMenu
          menuRef={menuRef} rect={openMenu.rect}
          label={`Attempt ${openMenu.number} actions`} title={`Attempt #${openMenu.number}`}
          time={time} secondary={counted ? `${name} · ${counted}` : name}
          footer={<HistoryMenuAction icon={<TrashIcon size={14} />} danger onClick={() => {
            history.captureAnchor()
            closeMenu()
            if (onDelete(attempt.id)) openMenu.trigger.closest<HTMLElement>('.history-panel')?.focus({ preventScroll: true })
          }}>Delete attempt</HistoryMenuAction>}
        >
          <HistoryMenuAction icon={<span className="solve-menu-action-icon" aria-hidden="true">+2</span>}
            disabled={penalty === null || attemptPenaltyLocked}
            title={attemptPenaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
            onClick={() => {
              closeMenu()
              setPenalty(attempt.id, penalty === '+2' ? 'none' : '+2')
            }}>
            {penalty === '+2' ? 'Remove +2 penalty' : 'Add +2 penalty'}
          </HistoryMenuAction>
          <HistoryMenuAction icon={<span className="solve-menu-action-icon" aria-hidden="true">DNF</span>}
            disabled={penalty === null || attemptPenaltyLocked}
            title={attemptPenaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
            onClick={() => {
              closeMenu()
              setPenalty(attempt.id, penalty === 'dnf' ? 'none' : 'dnf')
            }}>
            {penalty === 'dnf' ? 'Remove DNF' : 'Mark as DNF'}
          </HistoryMenuAction>
          <HistoryMenuAction icon={<CopyIcon size={14} />} onClick={() => void copy(setup, 'Setup copied to clipboard')}>
            Copy setup
          </HistoryMenuAction>
          <HistoryMenuAction icon={<CopyIcon size={14} />} onClick={() => void copy(time, 'Attempt time copied')}>
            Copy attempt time
          </HistoryMenuAction>
          <HistoryMenuAction icon={<CopyIcon size={14} />} onClick={() => void copy(`${time} — ${name} — ${setup}`, 'Attempt copied to clipboard')}>
            Copy attempt text
          </HistoryMenuAction>
          <HistoryMenuAction icon={<ListIcon size={14} />} onClick={() => { closeMenu(); onOpen(attempt.id) }}>
            Attempt details
          </HistoryMenuAction>
        </HistoryActionMenu>
      ) : null}
    </HistoryPanel>
  )
})
