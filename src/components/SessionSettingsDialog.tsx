import { Checkbox, SwitchControl } from '@/components/ui/controls'
import { Alert, Button, Input } from '@/components/ui/elements'
import { useState } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { formatSolveCount } from '../lib/format'
import { getSessionNameError } from '../lib/sessions'
import {
  formatEventOptionLabel,
  getEventLabel,
  EVENT_MENU_GROUPS,
  getEventOptions,
} from '../lib/events'
import type { PuzzleEvent, Session } from '../types'
import {
  competitionFormatLabel,
  isCompetitionSession,
} from '../lib/competition'
import { sessionPhases } from '../lib/phases'
import { CloseIcon } from './Icons'
import { Select } from './Select'

interface SessionSettingsDialogProps {
  open: boolean
  sessions: Session[]
  session: Session
  effectiveInspectionEnabled: boolean
  /** Settings turn inspection off for this event, whatever the session says. */
  inspectionSkipped?: boolean
  canDelete: boolean
  onRenameSession: (id: string, name: string) => boolean
  onSetSessionEvent: (id: string, event: PuzzleEvent) => boolean
  onSetInspection: (enabled: boolean | undefined) => void
  onSetUnofficial: (unofficial: boolean) => void
  onRequestClear: () => void
  onRequestDelete: () => void
  onRequestMerge: () => void
  onRequestSplit: () => void
  onExportCsv: () => void
  onRequestConvertToPractice: () => void
  onClose: () => void
}

type SessionSettingsContentProps = Omit<SessionSettingsDialogProps, 'open'>

/**
 * The dialog shell owns the native modal lifecycle. The body is remounted per
 * session while open, so its draft name and selected event always start from
 * the current session without synchronizing state inside an effect.
 */
export function SessionSettingsDialog({
  open,
  session,
  onClose,
  ...contentProps
}: SessionSettingsDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog session-settings-dialog"
      aria-labelledby="session-settings-title"
      aria-describedby="session-settings-description"
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose()
      }}
    >
      {open ? (
        <SessionSettingsContent
          key={session.id}
          session={session}
          onClose={onClose}
          {...contentProps}
        />
      ) : null}
    </dialog>
  )
}

function SessionSettingsContent({
  sessions: allSessions,
  session,
  effectiveInspectionEnabled,
  inspectionSkipped = false,
  canDelete,
  onRenameSession,
  onSetSessionEvent,
  onSetInspection,
  onSetUnofficial,
  onRequestClear,
  onRequestDelete,
  onRequestMerge,
  onRequestSplit,
  onExportCsv,
  onRequestConvertToPractice,
  onClose,
}: SessionSettingsContentProps) {
  const [name, setName] = useState(session.name)
  const [nameError, setNameError] = useState<string | null>(null)
  const [eventError, setEventError] = useState<string | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<PuzzleEvent>(
    session.event ?? '333',
  )
  const [pendingEvent, setPendingEvent] = useState<PuzzleEvent | null>(null)
  const phases = sessionPhases(session)
  const hasOverride =
    session.inspectionEnabled !== undefined ||
    session.preferences?.inspectionEnabled !== undefined

  const renameAfterEventChange = (
    previousEvent: PuzzleEvent,
    nextEvent: PuzzleEvent,
  ) => {
    const trimmedName = name.trim()
    const defaultish =
      trimmedName === '' ||
      trimmedName === getEventLabel(previousEvent) ||
      /^Session \d+$/.test(trimmedName)
    if (!defaultish) return
    const nextName = getEventLabel(nextEvent)
    setName(nextName)
    if (!onRenameSession(session.id, nextName)) {
      setNameError('Could not rename the session. Choose a unique name.')
      setName(session.name)
    } else {
      setNameError(null)
    }
  }

  const applyEventChange = (next: PuzzleEvent): boolean => {
    const previous = selectedEvent
    if (!onSetSessionEvent(session.id, next)) {
      setEventError('Could not change this session event.')
      return false
    }
    setSelectedEvent(next)
    setPendingEvent(null)
    setEventError(null)
    renameAfterEventChange(previous, next)
    return true
  }

  const requestEventChange = (next: PuzzleEvent) => {
    if (next === selectedEvent) return
    setEventError(null)
    if (session.solves.length > 0) {
      setPendingEvent(next)
      return
    }
    applyEventChange(next)
  }

  const cancelEventChange = () => {
    setPendingEvent(null)
    setEventError(null)
  }

  return (
    <div className="dialog-content session-settings-content">
      <header className="settings-header">
        <div>
          <h2 id="session-settings-title">Session settings</h2>
          <p id="session-settings-description" className="session-settings-meta">
            {session.name} · {formatSolveCount(session.solves.length)}
          </p>
        </div>
        <Button
          type="button"
          className="icon-button settings-close"
          aria-label="Close session settings"
          title="Close session settings"
          onClick={onClose}
        >
          <CloseIcon size={16} />
        </Button>
      </header>

      <div className="session-settings-body">
        <div className="settings-field">
          <span>Session name</span>
          <Input
            id="session-name-setting"
            type="text"
            className="session-name-input"
            aria-label="Session name"
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? 'session-settings-name-error' : undefined}
            value={name}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setName(event.target.value)
              setNameError(null)
            }}
            onBlur={() => {
              const trimmed = name.trim()
              if (!trimmed) {
                setNameError('Enter a session name.')
                setName(session.name)
                return
              }
              const validationError = getSessionNameError(
                trimmed,
                allSessions,
                session.id,
              )
              if (validationError) {
                setNameError(validationError)
                return
              }
              const ok = onRenameSession(session.id, trimmed)
              if (!ok) setNameError('Could not rename the session.')
            }}
          />
          {nameError ? (
            <Alert
              id="session-settings-name-error"
              role="alert"
              className="settings-error"
            >
              {nameError}
            </Alert>
          ) : null}
        </div>

        <div className="settings-field">
          <span>Puzzle event</span>
          <Select
            id="session-event-select"
            className="compact-select"
            value={pendingEvent ?? selectedEvent}
            ariaDescribedBy={
              pendingEvent ? 'session-event-confirmation' : undefined
            }
            testId="session-event-select"
            groups={EVENT_MENU_GROUPS}
            options={getEventOptions().map((item) => ({
              value: item.id,
              label: formatEventOptionLabel(item),
              text: item.label,
            }))}
            onChange={(value) => requestEventChange(value as PuzzleEvent)}
          />
          {eventError ? (
            <Alert role="alert" className="settings-error">
              {eventError}
            </Alert>
          ) : null}
          {pendingEvent ? (
            <div
              className="session-event-confirmation"
              id="session-event-confirmation"
              role="group"
              aria-label="Confirm session event change"
            >
              <p>
                Change <strong>{session.name}</strong> from{' '}
                <strong>{getEventLabel(selectedEvent)}</strong> to{' '}
                <strong>{getEventLabel(pendingEvent)}</strong>?
              </p>
              <p className="settings-note">
                This reassigns {formatSolveCount(session.solves.length)} in
                this session. Solve IDs, raw times, penalties, scrambles,
                comments, dates, and import provenance are preserved.
              </p>
              <div className="session-event-confirmation-actions">
                <Button
                  type="button"
                  className="button button-primary button-small"
                  data-testid="confirm-session-event"
                  autoFocus
                  onClick={() => applyEventChange(pendingEvent)}
                >
                  Confirm event change
                </Button>
                <Button
                  type="button"
                  className="button button-secondary button-small"
                  data-testid="cancel-session-event"
                  onClick={cancelEventChange}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="settings-field">
          <span>Session type</span>
          <p className="session-settings-readonly">
            {isCompetitionSession(session)
              ? `Competition · ${competitionFormatLabel(session.competitionFormat)} rounds`
              : phases ? `Phased · ${phases.join(', ')}` : 'Practice'}
          </p>
          {isCompetitionSession(session) ? (
            <p className="settings-row-description">
              Rounds are fixed to this format. Converting to practice is
              one-way and cannot be recreated.
            </p>
          ) : null}
        </div>

        <label className="settings-row session-unofficial-row">
          <span className="settings-row-copy">
            <span className="settings-row-label">Unofficial</span>
            <span className="settings-row-description">
              Keep this session’s solves out of Analytics.
            </span>
          </span>
          <Checkbox
            data-testid="session-unofficial-setting"
            checked={session.unofficial === true}
            onCheckedChange={next => onSetUnofficial(next)}
          />
        </label>

        <div className="settings-row">
          <div className="settings-row-copy">
            <span className="settings-row-label">Inspection</span>
            <span className="settings-row-description">
              {inspectionSkipped
                ? 'Off for blindfolded events in Settings → Timer.'
                : `${hasOverride ? 'Session override' : 'Global default'} · ${effectiveInspectionEnabled ? 'On' : 'Off'}`}
            </span>
            {hasOverride && !inspectionSkipped ? (
              <Button
                type="button"
                className="text-button"
                data-testid="session-inspection-use-global"
                onClick={() => onSetInspection(undefined)}
              >
                Use global setting
              </Button>
            ) : null}
          </div>
          <SwitchControl
            checked={effectiveInspectionEnabled}
            disabled={inspectionSkipped}
            aria-label="Inspection for this session"
            className="settings-switch"
            data-testid="session-inspection-setting"
            onCheckedChange={() => onSetInspection(!effectiveInspectionEnabled)} />
        </div>

        {isCompetitionSession(session) ? (
          <div className="session-settings-transfer">
            <div className="settings-row-copy">
              <span className="settings-row-label">
                Competition · {competitionFormatLabel(session.competitionFormat)}
              </span>
              <span className="settings-row-description">
                Rounds are fixed to this format. Converting to practice is
                one-way: every round is flattened and cannot be recreated.
              </span>
            </div>
            <div className="session-settings-actions">
              <Button
                type="button"
                className="button button-secondary"
                data-testid="session-convert-practice"
                onClick={onRequestConvertToPractice}
              >
                Convert to practice…
              </Button>
            </div>
          </div>
        ) : null}

        <div className="session-settings-transfer">
          <div
            className="session-settings-actions"
            role="group"
            aria-label="Merge or split solves"
          >
            <Button
              type="button"
              className="button button-secondary"
              data-testid="session-merge"
              disabled={allSessions.length <= 1}
              title={
                allSessions.length <= 1
                  ? 'Create another session before merging'
                  : 'Merge same-event sessions into a destination'
              }
              onClick={onRequestMerge}
            >
              Merge sessions…
            </Button>
            <Button
              type="button"
              className="button button-secondary"
              data-testid="session-split"
              disabled={session.solves.length === 0}
              title={
                session.solves.length === 0
                  ? 'Add solves before splitting this session'
                  : 'Move selected solves into a new session'
              }
              onClick={onRequestSplit}
            >
              Split selected solves…
            </Button>
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-row-copy">
            <span className="settings-row-label">Spreadsheet</span>
            <span className="settings-row-description">
              Save times, scrambles, dates and comments as a CSV file.
            </span>
          </div>
          <Button
            type="button"
            className="button button-secondary"
            data-testid="session-export-csv"
            disabled={session.solves.length === 0}
            title={session.solves.length === 0 ? 'Add solves before exporting this session' : undefined}
            onClick={onExportCsv}
          >
            Export CSV
          </Button>
        </div>

        <div
          className="session-settings-danger"
          role="group"
          aria-label="Clear or delete session"
        >
          <div className="session-settings-actions">
            <Button
              type="button"
              className="button button-secondary"
              data-testid="session-clear"
              disabled={session.solves.length === 0}
              onClick={onRequestClear}
            >
              Clear session
            </Button>
            <Button
              type="button"
              className="button button-danger"
              data-testid="session-delete"
              disabled={!canDelete}
              title={canDelete ? undefined : 'Keep at least one session'}
              onClick={onRequestDelete}
            >
              Delete session
            </Button>
          </div>
        </div>
      </div>

      <footer className="session-settings-footer">
        <Button
          type="button"
          className="button button-primary"
          data-testid="session-settings-done"
          onClick={onClose}
        >
          Done
        </Button>
      </footer>
    </div>
  )
}
