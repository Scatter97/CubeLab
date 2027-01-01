import { Button, Input } from '@/components/ui/elements'
import { useId, useMemo, useState, type FormEvent } from 'react'
import { EVENT_MENU_GROUPS } from '../../lib/events'
import { formatStatValue, formatTime } from '../../lib/format'
import { DEFAULT_GOAL_MINUTES, GOAL_AVERAGES, GOAL_MINUTES, goalEvents, goalKey, goalName, goalResult, goalSolves, type PracticeGoal } from '../../lib/practiceGoal'
import { parseStatTarget } from '../../lib/statTargets'
import type { AverageTrimming, PuzzleEvent, Session } from '../../types'
import { Select } from '../Select'
import { TrainingDialog } from '../training/TrainingDialog'

interface Props {
  /** The goal to edit, or null to add one. */
  goal: PracticeGoal | null
  goals: readonly PracticeGoal[]
  defaultEvent: PuzzleEvent
  sessions: readonly Session[]
  trimming: AverageTrimming
  onSave: (goal: Omit<PracticeGoal, 'pinned'>) => void
  onRemove: () => void
  onClose: () => void
}

const AVERAGE_LABELS = { single: 'Single', ao5: 'ao5', ao12: 'ao12', ao100: 'ao100' }
const option = (value: string, label: string) => ({ value, label, text: label })

export default function GoalDialog({ goal, goals, defaultEvent, sessions, trimming, onSave, onRemove, onClose }: Props) {
  const [event, setEvent] = useState(goal?.event ?? defaultEvent)
  const [average, setAverage] = useState(goal?.average ?? 'ao100')
  const [target, setTarget] = useState(goal ? formatTime(goal.targetMs) : '')
  const [minutes, setMinutes] = useState(goal?.minutes ?? DEFAULT_GOAL_MINUTES)
  const [error, setError] = useState<string | null>(null)
  const errorId = useId()
  const solves = useMemo(() => goalSolves(sessions, event), [sessions, event])
  const current = useMemo(() => goalResult(solves, average, trimming), [solves, average, trimming])

  function save(submitted: FormEvent) {
    submitted.preventDefault()
    const parsed = parseStatTarget(target)
    if (!parsed.ok) { setError(parsed.error); return }
    const taken = goals.some((other) => goalKey(other) === goalKey({ event, average }) && (!goal || goalKey(other) !== goalKey(goal)))
    if (taken) { setError(`You already have a goal for ${goalName({ event, average })}. Edit that one instead.`); return }
    const same = goal?.event === event && goal.average === average && goal.targetMs === parsed.ms
    if (!same && current?.status === 'value' && current.ms < parsed.ms) {
      setError(`Your ${average === 'single' ? 'best single' : average} is already ${formatStatValue(current)}. Choose a faster time.`)
      return
    }
    // Only a changed goal starts again.
    onSave({ event, average, targetMs: parsed.ms, minutes, setAt: same ? goal.setAt : Date.now() })
  }

  return (
    <TrainingDialog title={goal ? 'Edit goal' : 'Set a goal'} onClose={onClose}>
      <form className="goal-fields" onSubmit={save} noValidate>
        <div className="settings-field">
          <span>Event</span>
          <Select ariaLabel="Event" testId="goal-event" value={event} groups={EVENT_MENU_GROUPS}
            options={goalEvents().map((item) => option(item.id, item.label))}
            onChange={(value) => { setEvent(value as PuzzleEvent); setError(null) }} />
        </div>
        <div className="settings-field">
          <span>Average</span>
          <Select ariaLabel="Average" testId="goal-average" value={average}
            options={GOAL_AVERAGES.map((id) => option(id, AVERAGE_LABELS[id]))}
            onChange={(value) => { setAverage(GOAL_AVERAGES.find((id) => id === value)!); setError(null) }} />
        </div>
        <label className="settings-field">
          <span>Under{current?.status === 'value' ? ` (now ${formatStatValue(current)})` : ''}</span>
          <Input type="text" inputMode="decimal" autoComplete="off" value={target} placeholder="15.00" aria-label="Target time"
            aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
            onChange={(change) => { setTarget(change.target.value); setError(null) }} />
        </label>
        {error ? <p id={errorId} role="alert">{error}</p> : null}
        <div className="settings-field">
          <span>Practice each day</span>
          <Select ariaLabel="Practice each day" testId="goal-minutes" value={String(minutes)}
            options={GOAL_MINUTES.map((value) => option(String(value), `${value} minutes`))}
            onChange={(value) => setMinutes(GOAL_MINUTES.find((item) => String(item) === value)!)} />
        </div>
        <div className="goal-actions">
          {goal ? <Button type="button" className="button button-secondary goal-remove" onClick={onRemove}>Remove goal</Button> : null}
          <Button type="submit" className="button button-primary">Save goal</Button>
        </div>
      </form>
    </TrainingDialog>
  )
}
