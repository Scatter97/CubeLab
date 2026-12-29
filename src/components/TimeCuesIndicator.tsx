import { useSyncExternalStore } from 'react'
import { getMetronomePrefs, subscribeMetronomePrefs } from '../lib/metronome'
import { AlarmClockIcon } from './Icons'
import './time-cues-indicator.css'

interface Props {
  className: string
  /** The Metronome panel is open, so its own switch shows that cues are on. */
  panelOpen: boolean
  disabled: boolean
  onOpen: () => void
}

/**
 * Shows that time cues will beep during solves while the Metronome panel is
 * closed, and opens it. The click track needs no sign: it stops on closing.
 */
export function TimeCuesIndicator({ className, panelOpen, disabled, onOpen }: Props) {
  const { beepEnabled, beepTimes } = useSyncExternalStore(subscribeMetronomePrefs, getMetronomePrefs)
  if (panelOpen || !beepEnabled || beepTimes.length === 0) return null
  return (
    <button
      type="button"
      className={`time-cues-indicator ${className}`}
      aria-label="Time cues are on. Open Metronome"
      title={`Time cues are on: ${beepTimes.join(', ')} s`}
      disabled={disabled}
      data-testid="time-cues-indicator"
      onClick={onOpen}
    >
      <AlarmClockIcon size={17} />
    </button>
  )
}
