import type { MixPart } from '../../lib/dailyMix'
import { goalUsesTraining, type PracticeGoal } from '../../lib/practiceGoal'
import { TargetIcon } from '../Icons'

type Bar = Pick<MixPart, 'id' | 'shortName' | 'target' | 'done'>

/** The goals icon and a bar for each part of today's practice. */
export function GoalBars({ parts }: { parts: readonly Bar[] }) {
  return (
    <>
      <TargetIcon size={17} />
      <span className="goals-shortcut-bars" aria-hidden="true">
        {parts.map(({ id, shortName, target, done }) => (
          <span key={id} className="goals-shortcut-part" data-part={id} data-done={target > 0 && done >= target}>
            <span className="goals-shortcut-name">{shortName}</span>
            <span className="goals-shortcut-count">{target ? `${done}/${target}` : ''}</span>
            <span className="goals-shortcut-bar"><span style={{ width: `${target ? Math.min(1, done / target) * 100 : 0}%` }} /></span>
          </span>
        ))}
      </span>
    </>
  )
}

const EMPTY = { shortName: '\u00a0', target: 0, done: 0 }

/** Keeps the button's place while saved data loads. */
export function GoalsPlaceholder({ goal, dock }: { goal: PracticeGoal; dock: boolean }) {
  const ids = goalUsesTraining(goal) ? ['cross', 'cases', 'solves'] as const : ['solves'] as const
  return (
    <button type="button" className={dock ? 'cstimer-dock-button goals-shortcut' : 'settings-button goals-shortcut'} tabIndex={-1}>
      <GoalBars parts={ids.map((id) => ({ id, ...EMPTY }))} />
    </button>
  )
}
