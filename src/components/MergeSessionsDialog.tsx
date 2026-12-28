import { Checkbox } from '@/components/ui/controls'
import { Alert, Button, Label } from '@/components/ui/elements'
import { useMemo, useState } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import type { Session, SessionsData } from '../types'
import {
  getPhaseMergeError,
  getSessionDisplayNames,
  normalizeSessionName,
} from '../lib/sessions'
import { getEventLabel } from '../lib/events'
import { sessionPhases } from '../lib/phases'
import { formatSolveCount } from '../lib/format'
import { HoldToConfirmButton } from './HoldToConfirmButton'
import { CloseIcon } from './Icons'
import { Select } from './Select'

interface MergeSessionsDialogProps {
  open: boolean
  sessions: SessionsData
  initialTargetId?: string
  onClose: () => void
  onMerge: (
    sourceIds: readonly string[],
    targetId: string,
  ) => boolean | Promise<boolean>
}

type MergeSessionsContentProps = Omit<MergeSessionsDialogProps, 'open'>

function sessionKey(session: Session): string {
  return normalizeSessionName(session.name).toLowerCase()
}

function duplicateGroups(sessions: SessionsData) {
  const groups = new Map<string, Session[]>()
  for (const session of sessions.sessions) {
    const key = sessionKey(session)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)?.push(session)
  }
  return [...groups.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([name, group]) => ({ name, sessions: group }))
}

function eventOf(session: Session): string {
  return session.event ?? '333'
}

function compatibleSource(source: Session, target: Session): boolean {
  const targetEvent = eventOf(target)
  return (
    eventOf(source) === targetEvent &&
    !getPhaseMergeError(source, target) &&
    [...source.solves, ...target.solves].every(
      (solve) => solve.event === targetEvent,
    )
  )
}

/**
 * The dialog shell owns the native modal lifecycle. Its body is mounted only
 * while open, so no confirmation state can survive a close and silently
 * authorise a later destructive merge. The merge runs only from a completed
 * hold on its confirm button.
 */
export function MergeSessionsDialog({
  open,
  sessions,
  initialTargetId,
  onClose,
  onMerge,
}: MergeSessionsDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  // Close the native dialog while it is still connected. Removing a modal
  // <dialog> without close() leaves WebKit's top layer in place, so the
  // session button stays inert and a later focus() call does not take.
  const requestClose = () => {
    if (dialogRef.current?.open) dialogRef.current.close()
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog settings-dialog merge-sessions-dialog"
      aria-labelledby="merge-sessions-title"
      aria-describedby="merge-sessions-description"
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) requestClose()
      }}
    >
      {open ? (
        <MergeSessionsContent
          sessions={sessions}
          initialTargetId={initialTargetId}
          onClose={requestClose}
          onMerge={onMerge}
        />
      ) : null}
    </dialog>
  )
}

function MergeSessionsContent({
  sessions,
  initialTargetId,
  onClose,
  onMerge,
}: MergeSessionsContentProps) {
  const groups = useMemo(() => duplicateGroups(sessions), [sessions])
  const displayNames = useMemo(
    () => getSessionDisplayNames(sessions.sessions),
    [sessions.sessions],
  )
  const displayNameById = useMemo(
    () =>
      new Map(
        sessions.sessions.map((session, index) => [
          session.id,
          displayNames[index] ?? session.name,
        ]),
      ),
    [displayNames, sessions.sessions],
  )

  const firstPair = groups[0]
  const requestedTarget =
    initialTargetId &&
    sessions.sessions.some((session) => session.id === initialTargetId)
      ? initialTargetId
      : null
  const fallbackTarget =
    firstPair?.sessions[0]?.id ??
    (sessions.sessions.some(
      (session) => session.id === sessions.activeSessionId,
    )
      ? sessions.activeSessionId
      : sessions.sessions[0]?.id) ??
    ''
  const [targetId, setTargetId] = useState(requestedTarget ?? fallbackTarget)
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(() => {
    if (requestedTarget || !firstPair) return []
    return firstPair.sessions
      .filter((session) => session.id !== (firstPair.sessions[0]?.id ?? ''))
      .map((session) => session.id)
  })
  const [error, setError] = useState<string | null>(null)

  const target =
    sessions.sessions.find((session) => session.id === targetId) ?? null
  const targetPhases = target && sessionPhases(target)
  const selectedSources = sessions.sessions.filter((session) =>
    selectedSourceIds.includes(session.id),
  )
  const compatibleSessions = target
    ? sessions.sessions.filter(
        (session) =>
          session.id !== target.id && compatibleSource(session, target),
      )
    : []
  const canPreview =
    target !== null &&
    selectedSources.length > 0 &&
    selectedSources.every((source) => compatibleSource(source, target))
  const mergedSolveIds = new Set([
    ...(target?.solves ?? []).map((solve) => solve.id),
    ...selectedSources.flatMap((session) =>
      session.solves.map((solve) => solve.id),
    ),
  ])
  const selectedSolveCount = selectedSources.reduce(
    (total, session) => total + session.solves.length,
    0,
  )
  const clearError = () => {
    setError(null)
  }

  const changeTarget = (value: string) => {
    const nextTarget = sessions.sessions.find(
      (session) => session.id === value,
    )
    setTargetId(value)
    setSelectedSourceIds((current) =>
      current.filter((id) => {
        const source = sessions.sessions.find((session) => session.id === id)
        return (
          source !== undefined &&
          nextTarget !== undefined &&
          source.id !== nextTarget.id &&
          compatibleSource(source, nextTarget)
        )
      }),
    )
    clearError()
  }

  const toggleSource = (id: string, checked: boolean) => {
    setSelectedSourceIds((current) =>
      checked
        ? [...new Set([...current, id])]
        : current.filter((sourceId) => sourceId !== id),
    )
    clearError()
  }

  const labelFor = (session: Session) =>
    displayNameById.get(session.id) ?? session.name

  return (
    <div className="dialog-content settings-content">
      <header className="settings-header">
        <div>
          <h2 id="merge-sessions-title">Merge sessions</h2>
        </div>
        <Button
          type="button"
          className="icon-button settings-close"
          aria-label="Close merge sessions"
          onClick={onClose}
        >
          <CloseIcon size={16} />
        </Button>
      </header>

      <p id="merge-sessions-description" className="settings-intro">
        Choose one destination and one or more source sessions. The destination
        keeps its name, event, settings, and active selection. Every source solve
        moves into it, then the source sessions are removed. Name matching alone
        never merges sessions automatically.
      </p>

      <div className="settings-body merge-sessions-body">
        {groups.map((group) => (
          <p key={group.name} className="settings-note">
            Found {group.sessions.length} separate sessions named &ldquo;
            {normalizeSessionName(group.sessions[0]!.name)}&rdquo;.
          </p>
        ))}

        {sessions.sessions.length <= 1 ? (
          <p className="settings-note">
            Create another session before merging. At least one destination and
            one source are required.
          </p>
        ) : null}

        {target ? (
          <>
            <div className="settings-field">
              <Label htmlFor="merge-destination-select">Destination session</Label>
              <Select
                id="merge-destination-select"
                ariaLabel="Destination session"
                className="compact-select"
                value={target.id}
                testId="merge-destination"
                options={sessions.sessions.map((session) => ({
                  value: session.id,
                  label: `${labelFor(session)} · ${getEventLabel(eventOf(session))} · ${formatSolveCount(session.solves.length)}`,
                  text: labelFor(session),
                }))}
                onChange={changeTarget}
              />
            </div>

            <fieldset className="settings-fieldset merge-source-fieldset">
              <legend>Source sessions</legend>
              <p className="settings-row-description">
                Only sessions using {getEventLabel(eventOf(target))} can be
                selected. Different events are disabled because merging them
                would mix statistics, personal bests, and scramble histories.
              </p>
              <div className="merge-source-actions">
                <Button
                  type="button"
                  className="button button-secondary button-small"
                  data-testid="merge-select-all"
                  disabled={compatibleSessions.length === 0}
                  onClick={() => {
                    setSelectedSourceIds(
                      compatibleSessions.map((session) => session.id),
                    )
                    clearError()
                  }}
                >
                  Select all compatible
                </Button>
                <Button
                  type="button"
                  className="button button-secondary button-small"
                  data-testid="merge-select-none"
                  disabled={selectedSourceIds.length === 0}
                  onClick={() => {
                    setSelectedSourceIds([])
                    clearError()
                  }}
                >
                  Select none
                </Button>
              </div>
              <div
                className="merge-source-list"
                data-testid="merge-source-list"
              >
                {sessions.sessions
                  .filter((session) => session.id !== target.id)
                  .map((session) => {
                    const compatible = compatibleSource(session, target)
                    const selected = selectedSourceIds.includes(session.id)
                    return (
                      <label
                        key={session.id}
                        className={`merge-source-row${compatible ? '' : ' is-disabled'}${selected ? ' is-selected' : ''}`}
                      >
                        <Checkbox
                          checked={selected}
                          disabled={!compatible}
                          data-testid={`merge-source-${session.id}`}
                          onCheckedChange={next =>
                            toggleSource(session.id, next)
                          }
                        />
                        <span className="merge-source-copy">
                          <span className="merge-source-name">
                            {labelFor(session)}
                          </span>
                          <span className="merge-source-meta">
                            {getEventLabel(eventOf(session))} ·{' '}
                            {formatSolveCount(session.solves.length)}
                          </span>
                          {!compatible ? (
                            <span className="merge-source-reason">
                              {(eventOf(session) === eventOf(target) && getPhaseMergeError(session, target)) ||
                                'Uses a different event, so it cannot be merged.'}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    )
                  })}
              </div>
            </fieldset>

            {canPreview ? (
              <section
                className="merge-preview"
                data-testid="merge-preview"
                aria-label="Merge preview"
              >
                <h3>Preview</h3>
                <div className="merge-preview-destination">
                  <span>Destination</span>
                  <strong>{labelFor(target)}</strong>
                  <span>
                    {getEventLabel(eventOf(target))} ·{' '}
                    {formatSolveCount(target.solves.length)}
                  </span>
                </div>
                <div className="settings-facts">
                  <div>
                    <span>Destination solves</span>
                    <strong>{target.solves.length}</strong>
                  </div>
                  <div>
                    <span>Sources removed</span>
                    <strong>{selectedSources.length}</strong>
                  </div>
                  <div>
                    <span>Source solves moved</span>
                    <strong>{selectedSolveCount}</strong>
                  </div>
                  <div>
                    <span>After merge</span>
                    <strong>{mergedSolveIds.size}</strong>
                  </div>
                  <div>
                    <span>Event</span>
                    <strong>{getEventLabel(eventOf(target))}</strong>
                  </div>
                </div>
                <p className="settings-note">
                  Moving:{' '}
                  {selectedSources
                    .map(
                      (session) =>
                        `${labelFor(session)} (${formatSolveCount(session.solves.length)})`,
                    )
                    .join(', ')}
                  . Source sessions and their empty containers are removed only
                  after all solves are placed in the destination. The
                  destination becomes active.
                </p>
                {targetPhases && selectedSources.some(
                  (source) => sessionPhases(source)?.join() !== targetPhases.join(),
                ) ? (
                  <p className="settings-note" data-testid="merge-phase-names">
                    The phase names differ. Every solve keeps its phase times and
                    uses the destination’s names: {targetPhases.join(', ')}.
                  </p>
                ) : null}
              </section>
            ) : null}

            {selectedSources.some(
              (session) => session.solves.length === 0,
            ) ? (
              <p className="settings-note">
                Empty source sessions contain no solves and will be removed by
                the merge.
              </p>
            ) : null}

            <p className="settings-note">
              Press and hold <strong>Merge sessions</strong> to confirm. This
              cannot be undone without a previous backup.
            </p>
          </>
        ) : (
          <p className="settings-note">No sessions are available to merge.</p>
        )}

        {error ? (
          <Alert className="settings-error" role="alert" data-testid="merge-error">
            {error}
          </Alert>
        ) : null}
      </div>

      <footer className="settings-footer">
        <span className="settings-footer-note">
          Cancel leaves every session unchanged.
        </span>
        <Button
          type="button"
          className="button button-secondary"
          aria-label="Cancel merge"
          onClick={onClose}
        >
          Cancel
        </Button>
        <HoldToConfirmButton
          className="button button-primary"
          aria-label="Confirm merge"
          disabled={!canPreview}
          onConfirm={() => {
            if (!canPreview) return
            setError(null)
            void Promise.resolve(
              onMerge(
                selectedSources.map((session) => session.id),
                targetId,
              ),
            ).then((merged) => {
              if (merged) {
                onClose()
                return
              }
              setError(
                'Could not merge these sessions. Nothing was removed; check storage and try again.',
              )
            })
          }}
        >
          Merge sessions
        </HoldToConfirmButton>
      </footer>
    </div>
  )
}
