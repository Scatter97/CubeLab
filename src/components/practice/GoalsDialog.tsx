import { TrainingDialog } from '../training/TrainingDialog'
import { TodayCard, type TodayProps } from './TodayCard'

/** The Today card in a window. Whatever is started from it closes the window. */
export default function GoalsDialog({ today, onClose }: { today: TodayProps; onClose: () => void }) {
  return (
    <TrainingDialog title="Goals" onClose={onClose}>
      <div className="today-panel">
        <TodayCard today={{
          ...today,
          onEditGoal: () => { onClose(); today.onEditGoal() },
          onStartSolves: () => { onClose(); today.onStartSolves() },
          onStartTraining: (block, dayStart) => { onClose(); today.onStartTraining(block, dayStart) },
        }} />
      </div>
    </TrainingDialog>
  )
}
