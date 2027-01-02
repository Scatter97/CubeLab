import { Toggle } from '@/components/ui/controls'
import { Button, ButtonGroup } from '@/components/ui/elements'
import { useId, useMemo } from 'react'
import { useLocalDayRefresh } from '../../hooks/useLocalDayRefresh'
import { usePostPaintValue } from '../../hooks/usePostPaintValue'
import { buildDailyMix, mixParts, type MixTrainingBlock } from '../../lib/dailyMix'
import { getEventLabel } from '../../lib/events'
import { formatOptionalTime, formatSolveCount, formatStatValue, formatTime } from '../../lib/format'
import { goalKey, goalLabel, goalName, goalProgress, goalSolves, pinnedFirst, type GoalProgress, type PracticeGoal } from '../../lib/practiceGoal'
import type { TrainingData } from '../../lib/training/types'
import type { AverageTrimming, Session } from '../../types'
import { PinIcon } from '../Icons'
import { Select } from '../Select'
import { TrainingActions } from '../training/TrainingActions'
import './today-card.css'

export interface TodayProps {
  goals: readonly PracticeGoal[]
  /** The key of the goal to show. Without one, or once it is gone, the pinned or first goal shows. */
  shownGoal: string | null
  onShowGoal: (key: string) => void
  sessions: readonly Session[]
  training: TrainingData | null
  trimming: AverageTrimming
  /** Practice can't start now, for example while timing. */
  disabled: boolean
  /** The Timer is already set up for the goal's solves. */
  solvesReady: (goal: PracticeGoal) => boolean
  /** Null adds a goal. */
  onEditGoal: (goal: PracticeGoal | null) => void
  /** The key of the goal for the top bar, or null for none. */
  onPinGoal: (key: string | null) => void
  onStartSolves: (goal: PracticeGoal) => void
  onStartTraining: (block: MixTrainingBlock, dayStart: number) => void
}

function progressNote({ current, solvesNeeded, toGoMs, changeMs }: GoalProgress, goal: PracticeGoal): string {
  if (solvesNeeded) return goal.average === 'single' ? 'No solves yet' : `${formatSolveCount(solvesNeeded)} until your first ${goal.average}`
  if (current?.status !== 'value') return `${formatTime(goal.targetMs)} to beat`
  const notes = toGoMs ? [`${formatTime(toGoMs)} to go`] : []
  if (changeMs !== null) {
    notes.push(changeMs ? `${formatOptionalTime(Math.abs(changeMs))} ${changeMs < 0 ? 'faster' : 'slower'} in 30 days` : 'Same as 30 days ago')
  }
  return notes.join(' · ')
}

/** One goal with today's practice and the way to the others, or the way to set a goal. `small` is for a tool panel. */
export function TodayCard({ today, small = false }: { today: TodayProps; small?: boolean }) {
  const goals = pinnedFirst(today.goals)
  const goal = goals.find((item) => goalKey(item) === today.shownGoal) ?? goals[0]
  return goal ? <Today today={today} goals={goals} goal={goal} small={small} /> : <TodayEmpty today={today} />
}

function TodayEmpty({ today }: { today: TodayProps }) {
  const titleId = useId()
  return (
    <section className="today-card is-empty" aria-labelledby={titleId} data-testid="today-card">
      <div className="today-goal">
        <header className="today-header">
          <h2 id={titleId}>Today</h2>
        </header>
        <p className="today-note">Set a time to beat, and today's practice will show here.</p>
        <Button type="button" className="button button-secondary today-set-goal" disabled={today.disabled} onClick={() => today.onEditGoal(null)}>
          Set a goal
        </Button>
      </div>
    </section>
  )
}

function Today({ today, goals, goal, small }: { today: TodayProps; goals: readonly PracticeGoal[]; goal: PracticeGoal; small: boolean }) {
  const titleId = useId()
  const dayStart = useLocalDayRefresh()
  // Working through every solve waits until the result of the last one is on screen.
  const sessions = usePostPaintValue(today.sessions)
  const training = usePostPaintValue(today.training)
  const { trimming, disabled } = today
  const onEditGoal = () => today.onEditGoal(goal)
  const solves = useMemo(() => goalSolves(sessions, goal.event), [sessions, goal.event])
  const progress = useMemo(() => goalProgress(solves, goal, trimming, dayStart), [solves, goal, trimming, dayStart])
  const mix = useMemo(() => buildDailyMix(goal, solves, training, dayStart), [goal, solves, training, dayStart])
  const reached = progress.reachedAt !== null || progress.toGoMs === 0

  return (
    <section className="today-card" aria-labelledby={titleId} data-testid="today-card">
      <header className="today-header">
        <h2 id={titleId}>Today</h2>
        <TrainingActions label="How Today works" symbol="?">{() => <div className="training-practice-help">
          <p>Your goal counts every official {getEventLabel(goal.event)} solve, across sessions. The Timer averages one session, so its numbers can differ.</p>
          <p>The amounts follow your usual pace. Practice you start yourself counts too, and a new mix appears at midnight.</p>
          <p>Practice counts toward every goal it fits. The pinned goal comes first, and it is in the top bar on the pages where its practice counts.</p>
        </div>}</TrainingActions>
        {goals.length > 1 && !small ? <ButtonGroup className="competition-kind-toggle today-goals" aria-label="Goals">
          {goals.map((item) => {
            const key = goalKey(item)
            return (
              <Toggle key={key} type="button" className="button button-secondary button-small" aria-pressed={item === goal}
                aria-label={item.pinned ? `${goalName(item)}, pinned` : undefined}
                onClick={() => today.onShowGoal(key)}>
                {goalName(item)}{item.pinned ? <PinIcon size={12} /> : null}
              </Toggle>
            )
          })}
        </ButtonGroup> : null}
        <Button type="button" className="text-button today-add" aria-label="Add goal" disabled={disabled} onClick={() => today.onEditGoal(null)}>Add<span className="today-word"> goal</span></Button>
      </header>
      <div className="today-goal">
        <div className="today-title">
          {goals.length > 1 && small
            ? <Select className="today-target" ariaLabel="Goal" value={goalKey(goal)} onChange={today.onShowGoal}
              options={goals.map((item) => ({ value: goalKey(item), label: `${goalName(item)} < ${formatTime(item.targetMs)}` }))} />
            : <p className="today-target">{goalLabel(goal)}</p>}
          <Toggle type="button" className="button button-secondary button-small today-pin" aria-pressed={goal.pinned} disabled={disabled}
            aria-label="Pin to the top bar" title={goal.pinned ? 'Remove from the top bar' : 'Pin to the top bar'}
            onClick={() => today.onPinGoal(goal.pinned ? null : goalKey(goal))}>
            <PinIcon size={14} /><span className="today-pin-label">Pin</span>
          </Toggle>
          <Button type="button" className="text-button today-edit" aria-label="Edit goal" disabled={disabled} onClick={onEditGoal}>Edit<span className="today-word"> goal</span></Button>
        </div>
        <p className="today-current">
          <strong data-testid="today-current">{formatStatValue(progress.current)}</strong>
          <span>{goal.average === 'single' && progress.current ? 'best' : ''}</span>
        </p>
        {reached ? <p className="today-note" role="status">
          Goal reached{progress.reachedAt === null ? '' : ` ${new Date(progress.reachedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}.{' '}
          <Button type="button" className="text-button" disabled={disabled} onClick={onEditGoal}>Set a faster goal</Button>
        </p> : <p className="today-note">{progressNote(progress, goal)}</p>}
      </div>
      <ul className="today-blocks">
        {mixParts(mix).map((block) => {
          const finished = block.done >= block.target
          return (
            <li key={block.id} data-block={block.id}>
              <span className="today-block-name">{block.name}</span>
              <span className="today-block-count">{block.done} of {block.target}</span>
              <span className="today-bar" aria-hidden="true"><span style={{ width: `${Math.min(1, block.done / block.target) * 100}%` }} /></span>
              <span className="today-block-action">
                {finished ? <strong>Done</strong> : block.id === 'solves' && today.solvesReady(goal) ? null : (
                  <Button type="button" className="button button-secondary button-small" disabled={disabled}
                    aria-label={`${block.done ? 'Continue' : 'Start'} ${block.name}`}
                    onClick={() => block.training ? today.onStartTraining(block.training, dayStart) : today.onStartSolves(goal)}>
                    {block.done ? 'Continue' : 'Start'}
                  </Button>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
