import { Checkbox } from '@/components/ui/controls'
import { Label } from '@/components/ui/elements'
import { SHORTCUT_HELP } from '../lib/shortcuts'
import './ShortcutSettings.css'

export function ShortcutSettings({ enabled, onChange }: {
  enabled: boolean
  onChange: (enabled: boolean) => void
}) {
  return (
    <section className="settings-section" aria-labelledby="settings-shortcuts-title">
      <h4 className="settings-subheading" id="settings-shortcuts-title">Keyboard shortcuts</h4>
      <div className="settings-row">
        <div className="settings-row-copy">
          <Label
            className="settings-row-label"
            htmlFor="keyboard-shortcuts"
            data-keywords="hotkeys keys ctrl shift ok +2 dnf penalty delete undo last previous next scramble"
          >
            Shortcuts for the last solve and scramble
          </Label>
          <span className="settings-row-description" id="keyboard-shortcuts-help">
            Work on the Timer page while the timer is stopped. In Training, the OK, +2 and DNF keys change the last attempt.
          </span>
        </div>
        <Checkbox
          id="keyboard-shortcuts"
          data-testid="keyboard-shortcuts" switchStyle
          aria-describedby="keyboard-shortcuts-help"
          checked={enabled}
          onCheckedChange={onChange}
        />
      </div>
      <dl className={enabled ? 'shortcut-list' : 'shortcut-list is-off'} data-testid="shortcut-list">
        {SHORTCUT_HELP.map(({ keys, label }) => (
          <div key={keys} style={{ display: 'contents' }}>
            <dt>
              {keys.split('+').map((key, index) => (
                <span key={key}>{index > 0 ? '+' : ''}<kbd>{key}</kbd></span>
              ))}
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
