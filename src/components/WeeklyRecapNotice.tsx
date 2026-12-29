import { Button } from '@/components/ui/elements'
import { getEventLabel } from '../lib/events'
import { formatSolveCount } from '../lib/format'
import { formatGain, type WeeklyRecap } from '../lib/weeklyRecap'
import type { StatPrecision } from '../types'

/** Last week in one line. It takes no focus and no keys, so Space still times a solve. */
export function WeeklyRecapNotice({ recap, precision, disabled, onOpen, onDismiss }: {
  recap: WeeklyRecap
  precision: StatPrecision
  disabled: boolean
  onOpen: () => void
  onDismiss: () => void
}) {
  const { solves, bests, improvement } = recap
  const facts = [
    formatSolveCount(solves),
    ...(bests.length ? [`${bests.length} personal ${bests.length === 1 ? 'best' : 'bests'}`] : []),
    ...(improvement ? [`${getEventLabel(improvement.event)} average ${formatGain(improvement, precision)} faster`] : []),
  ]
  return (
    <div className="training-notice weekly-recap-notice" role="status" data-testid="weekly-recap-notice">
      <span><strong>Last week:</strong> {facts.join(' · ')}</span>
      <Button type="button" disabled={disabled} onClick={onOpen}>See recap</Button>
      <Button type="button" onClick={onDismiss}>Dismiss</Button>
    </div>
  )
}
