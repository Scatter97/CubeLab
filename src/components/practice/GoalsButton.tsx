import { useMemo } from 'react'
import { useLocalDayRefresh } from '../../hooks/useLocalDayRefresh'
import { usePostPaintValue } from '../../hooks/usePostPaintValue'
import { buildDailyMix, mixParts, mixRecordsFrom } from '../../lib/dailyMix'
import { goalLabel, goalSolves, type PracticeGoal } from '../../lib/practiceGoal'
import type { TrainingData } from '../../lib/training/types'
import type { Session } from '../../types'
import { GoalBars } from './GoalBars'

interface Props {
  goal: PracticeGoal
  sessions: readonly Session[]
  training: TrainingData | null
  /** Its place: the app header or the csTimer button square. */
  dock: boolean
  locked: boolean
  onOpen: () => void
}

/** Today's part of the pinned goal beside Weekly recap. It opens the full card. */
export function GoalsButton({ goal, sessions: liveSessions, training: liveTraining, dock, locked, onOpen }: Props) {
  const dayStart = useLocalDayRefresh()
  // The result of the last solve is on screen first.
  const sessions = usePostPaintValue(liveSessions)
  const training = usePostPaintValue(liveTraining)
  const parts = useMemo(
    () => mixParts(buildDailyMix(goal, goalSolves(sessions, goal.event, mixRecordsFrom(dayStart)), training, dayStart)),
    [goal, sessions, training, dayStart],
  )
  const progress = parts.map((part) => `${part.name} ${part.done} of ${part.target}`).join(', ')
  return (
    <button type="button" className={dock ? 'cstimer-dock-button goals-shortcut' : 'settings-button goals-shortcut'}
      aria-haspopup="dialog" disabled={locked} data-testid="goals-button"
      title={locked ? "Finish or reset the current timer before opening today's goals" : `${goalLabel(goal)}\nToday: ${progress}`}
      onClick={onOpen}>
      <span className="sr-only">{`Today's goals. ${goalLabel(goal)}. ${progress}`}</span>
      <GoalBars parts={parts} />
    </button>
  )
}
