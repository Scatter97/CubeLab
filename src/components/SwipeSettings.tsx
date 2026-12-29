import { SWIPE_HELP } from '../lib/timerSwipes'
import { SettingToggle } from './SettingRow'
import './ShortcutSettings.css'

/** Phones show this where the other layouts show the keyboard shortcuts. */
export function SwipeSettings({ enabled, onChange }: {
  enabled: boolean
  onChange: (enabled: boolean) => void
}) {
  return (
    <section className="settings-section" aria-labelledby="settings-swipes-title">
      <h4 className="settings-subheading" id="settings-swipes-title">Swipes</h4>
      <SettingToggle id="timer-swipes" testId="timer-swipes" label="Swipes on the timer" spaced={false}
        keywords="gesture touch left up down delete +2 penalty next new scramble phone"
        description="Work with one finger while the timer is stopped. Slide back before you let go to cancel. Saved on this device."
        checked={enabled} onChange={onChange} />
      <dl className={enabled ? 'shortcut-list' : 'shortcut-list is-off'} data-testid="swipe-list">
        {SWIPE_HELP.map(({ swipe, label }) => (
          <div key={swipe} style={{ display: 'contents' }}>
            <dt>{swipe}</dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
