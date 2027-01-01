import { useState } from 'react'
import { TrainingDialog } from '../training/TrainingDialog'
import { TodayCard, type TodayProps } from './TodayCard'

/** The Today card in a window, on the pinned goal at first. Whatever is started from it closes the window. */
export default function GoalsDialog({ today, onClose }: { today: TodayProps; onClose: () => void }) {
  const [shownGoal, setShownGoal] = useState<string | null>(null)
  return (
    <TrainingDialog title="Goals" onClose={onClose}>
      <div className="today-panel">
        <TodayCard today={{
          ...today,
          shownGoal,
          onShowGoal: setShownGoal,
          onEditGoal: (goal) => { onClose(); today.onEditGoal(goal) },
          onStartSolves: (goal) => { onClose(); today.onStartSolves(goal) },
          onStartTraining: (block, dayStart) => { onClose(); today.onStartTraining(block, dayStart) },
        }} />
      </div>
    </TrainingDialog>
  )
}
