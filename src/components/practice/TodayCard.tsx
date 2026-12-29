import { Button } from '@/components/ui/elements'
import { useId, useMemo } from 'react'
import { useLocalDayRefresh } from '../../hooks/useLocalDayRefresh'
import { usePostPaintValue } from '../../hooks/usePostPaintValue'
import { buildDailyMix, type DailyMix, type MixBlockId, type MixTrainingBlock } from '../../lib/dailyMix'
import { getEventLabel } from '../../lib/events'
import { formatOptionalTime, formatSolveCount, formatStatValue, formatTime } from '../../lib/format'
import { goalLabel, goalProgress, goalSolves, type GoalProgress, type PracticeGoal } from '../../lib/practiceGoal'
import type { TrainingData } from '../../lib/training/types'
import type { AverageTrimming, Session } from '../../types'
import { TrainingActions } from '../training/TrainingActions'
import './today-card.css'

export interface TodayProps {
  goal: PracticeGoal | null
  sessions: readonly Session[]
  training: TrainingData | null
  trimming: AverageTrimming
  /** Practice can't start now, for example while timing. */
  disabled: boolean
  /** The Timer is already set up for the goal's solves. */
  solvesReady: boolean
  onEditGoal: () => void
  onStartSolves: () => void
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

function blocksOf(mix: DailyMix): { id: MixBlockId; name: string; target: number; done: number; training?: MixTrainingBlock }[] {
  const caseSet = mix.cases?.categoryId.split(':')[0]!.toUpperCase()
  return [
    ...(mix.cross ? [{ id: 'cross' as const, name: 'Cross', ...counts(mix.cross), training: mix.cross }] : []),
    ...(mix.cases ? [{ id: 'cases' as const, name: `Weak ${caseSet} cases`, ...counts(mix.cases), training: mix.cases }] : []),
    { id: 'solves', name: 'Solves', ...mix.solves },
  ]
}
const counts = ({ target, done }: MixTrainingBlock) => ({ target, done })

/** The goal and today's practice, or the way to set a goal. */
export function TodayCard({ today }: { today: TodayProps }) {
  return today.goal ? <Today today={today} goal={today.goal} /> : <TodayEmpty today={today} />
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
        <Button type="button" className="button button-secondary today-set-goal" disabled={today.disabled} onClick={today.onEditGoal}>
          Set a goal
        </Button>
      </div>
    </section>
  )
}

function Today({ today, goal }: { today: TodayProps; goal: PracticeGoal }) {
  const titleId = useId()
  const dayStart = useLocalDayRefresh()
  // Working through every solve waits until the result of the last one is on screen.
  const sessions = usePostPaintValue(today.sessions)
  const training = usePostPaintValue(today.training)
  const { trimming, disabled } = today
  const solves = useMemo(() => goalSolves(sessions, goal.event), [sessions, goal.event])
  const progress = useMemo(() => goalProgress(solves, goal, trimming, dayStart), [solves, goal, trimming, dayStart])
  const mix = useMemo(() => buildDailyMix(goal, solves, training, dayStart), [goal, solves, training, dayStart])
  const reached = progress.reachedAt !== null || progress.toGoMs === 0

  return (
    <section className="today-card" aria-labelledby={titleId} data-testid="today-card">
      <div className="today-goal">
        <header className="today-header">
          <h2 id={titleId}>Today</h2>
          <TrainingActions label="How Today works" symbol="?">{() => <div className="training-practice-help">
            <p>Your goal counts every official {getEventLabel(goal.event)} solve, across sessions. The Timer averages one session, so its numbers can differ.</p>
            <p>The amounts follow your usual pace. Practice you start yourself counts too, and a new mix appears at midnight.</p>
          </div>}</TrainingActions>
          <Button type="button" className="text-button" disabled={disabled} onClick={today.onEditGoal}>Edit goal</Button>
        </header>
        <p className="today-target">{goalLabel(goal)}</p>
        <p className="today-current">
          <strong data-testid="today-current">{formatStatValue(progress.current)}</strong>
          <span>{goal.average === 'single' && progress.current ? 'best' : ''}</span>
        </p>
        {reached ? <p className="today-note" role="status">
          Goal reached{progress.reachedAt === null ? '' : ` ${new Date(progress.reachedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}.{' '}
          <Button type="button" className="text-button" disabled={disabled} onClick={today.onEditGoal}>Set a faster goal</Button>
        </p> : <p className="today-note">{progressNote(progress, goal)}</p>}
      </div>
      <ul className="today-blocks">
        {blocksOf(mix).map((block) => {
          const finished = block.done >= block.target
          return (
            <li key={block.id} data-block={block.id}>
              <span className="today-block-name">{block.name}</span>
              <span className="today-block-count">{block.done} of {block.target}</span>
              <span className="today-bar" aria-hidden="true"><span style={{ width: `${Math.min(1, block.done / block.target) * 100}%` }} /></span>
              <span className="today-block-action">
                {finished ? <strong>Done</strong> : block.id === 'solves' && today.solvesReady ? null : (
                  <Button type="button" className="button button-secondary button-small" disabled={disabled}
                    aria-label={`${block.done ? 'Continue' : 'Start'} ${block.name}`}
                    onClick={() => block.training ? today.onStartTraining(block.training, dayStart) : today.onStartSolves()}>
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
