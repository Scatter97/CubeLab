import { useEffect, useState } from 'react'
import { Alert, Button } from '@/components/ui/elements'
import { Checkbox } from '@/components/ui/controls'
import {
  DEFAULT_MULTIPLAYER_START_KEYS,
  formatKeyCodeLabel,
  swapMultiplayerStartKeys,
  validateCapturedStartKey,
} from '../lib/multiplayer/keyboard'
import type { MultiplayerStartKeys, Seat } from '../lib/multiplayer/types'
import type { Settings } from '../types'

interface MultiplayerSettingsProps {
  settings: Settings
  onChange: (next: Partial<Settings>) => void
}

export function MultiplayerSettings({ settings, onChange }: MultiplayerSettingsProps) {
  const [capturing, setCapturing] = useState<Seat | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const startKeys = settings.multiplayerStartKeys

  useEffect(() => {
    if (!capturing) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.code === 'Escape') {
        setCapturing(null)
        setFeedback('Binding cancelled.')
        return
      }
      const checked = validateCapturedStartKey(capturing, event, startKeys)
      if (!checked.ok) {
        setFeedback(checked.reason)
        return
      }
      onChange({ multiplayerStartKeys: checked.next })
      setCapturing(null)
      setFeedback(
        `${capturing === 'left' ? 'Player 1' : 'Player 2'} start key set to ${formatKeyCodeLabel(event.code)}.`,
      )
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [capturing, onChange, startKeys])

  const swapKeys = () => {
    const swapped: MultiplayerStartKeys = swapMultiplayerStartKeys(startKeys)
    onChange({ multiplayerStartKeys: swapped })
    setCapturing(null)
    setFeedback(
      `Swapped keys: Player 1 uses ${formatKeyCodeLabel(swapped.left)}, Player 2 uses ${formatKeyCodeLabel(swapped.right)}.`,
    )
  }

  const restoreDefaults = () => {
    onChange({ multiplayerStartKeys: { ...DEFAULT_MULTIPLAYER_START_KEYS } })
    setCapturing(null)
    setFeedback('Restored default keys: Left Ctrl and Right Ctrl.')
  }

  const isDefault =
    startKeys.left === DEFAULT_MULTIPLAYER_START_KEYS.left &&
    startKeys.right === DEFAULT_MULTIPLAYER_START_KEYS.right

  return (
    <section
      className="settings-section"
      id="settings-local-multiplayer"
      aria-labelledby="settings-multiplayer-title"
      data-testid="multiplayer-settings-section"
    >
      <h4 className="settings-subheading" id="settings-multiplayer-title">
        Local multiplayer
      </h4>
      <p className="settings-note">
        Each player holds and releases their own physical start key. Space never starts or stops either player in a local match.
      </p>

      <div className="settings-row">
        <div className="settings-row-copy">
          <span
            className="settings-row-label"
            data-keywords="multiplayer local match player 1 left start key binding ctrl keyboard"
          >
            Player 1 start key
          </span>
          <span className="settings-row-description">
            Currently {formatKeyCodeLabel(startKeys.left)} ({startKeys.left}).
          </span>
        </div>
        <div className="multiplayer-binding-controls">
          <Button
            type="button"
            className="button button-secondary button-small"
            data-testid="mp-bind-left"
            aria-pressed={capturing === 'left'}
            onClick={() => {
              setFeedback(null)
              setCapturing(capturing === 'left' ? null : 'left')
            }}
          >
            {capturing === 'left' ? 'Press a key… (Esc cancels)' : formatKeyCodeLabel(startKeys.left)}
          </Button>
          {capturing === 'left' ? (
            <Button
              type="button"
              className="button button-secondary button-small"
              onClick={() => {
                setCapturing(null)
                setFeedback('Binding cancelled.')
              }}
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </div>

      <div className="settings-row">
        <div className="settings-row-copy">
          <span
            className="settings-row-label"
            data-keywords="multiplayer local match player 2 right start key binding ctrl keyboard"
          >
            Player 2 start key
          </span>
          <span className="settings-row-description">
            Currently {formatKeyCodeLabel(startKeys.right)} ({startKeys.right}).
          </span>
        </div>
        <div className="multiplayer-binding-controls">
          <Button
            type="button"
            className="button button-secondary button-small"
            data-testid="mp-bind-right"
            aria-pressed={capturing === 'right'}
            onClick={() => {
              setFeedback(null)
              setCapturing(capturing === 'right' ? null : 'right')
            }}
          >
            {capturing === 'right' ? 'Press a key… (Esc cancels)' : formatKeyCodeLabel(startKeys.right)}
          </Button>
          {capturing === 'right' ? (
            <Button
              type="button"
              className="button button-secondary button-small"
              onClick={() => {
                setCapturing(null)
                setFeedback('Binding cancelled.')
              }}
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </div>

      <div className="settings-row">
        <div className="settings-row-copy">
          <span className="settings-row-label" data-keywords="multiplayer swap restore defaults start keys">
            Binding actions
          </span>
          <span className="settings-row-description">
            Swap Player 1 and Player 2 keys atomically, or reset both to Left Ctrl and Right Ctrl.
          </span>
        </div>
        <div className="multiplayer-binding-controls">
          <Button
            type="button"
            className="button button-secondary button-small"
            data-testid="mp-swap-keys"
            onClick={swapKeys}
          >
            Swap keys
          </Button>
          <Button
            type="button"
            className="button button-secondary button-small"
            data-testid="mp-restore-keys"
            disabled={isDefault}
            onClick={restoreDefaults}
          >
            Restore defaults
          </Button>
        </div>
      </div>

      <label className="settings-checkbox" data-keywords="multiplayer stop any key mouse">
        <Checkbox
          id="mp-stop-with-any-key"
          data-testid="mp-stop-with-any-key"
          checked={settings.stopWithAnyKey}
          onCheckedChange={(checked) => onChange({ stopWithAnyKey: checked })}
        />
        <span>
          Stop with any key (shared with solo timing
          {settings.timerInputMode === 'mouse' ? ' — editable here while solo input is Mouse' : ''})
        </span>
      </label>

      {feedback ? (
        <Alert className="settings-note" role="status" data-testid="mp-bind-feedback">
          {feedback}
        </Alert>
      ) : null}
    </section>
  )
}
