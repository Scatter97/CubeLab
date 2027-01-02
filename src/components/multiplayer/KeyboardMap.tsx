import { buildKeyboardMapRows, formatKeyCodeLabel } from '../../lib/multiplayer/keyboard'
import type { MultiplayerStartKeys } from '../../lib/multiplayer/types'

interface KeyboardMapProps {
  startKeys: MultiplayerStartKeys
  stopWithAnyKey: boolean
  heldCodes: readonly string[]
  leftName: string
  rightName: string
}

export function KeyboardMap({
  startKeys,
  stopWithAnyKey,
  heldCodes,
  leftName,
  rightName,
}: KeyboardMapProps) {
  const rows = buildKeyboardMapRows(startKeys)
  const heldSet = new Set(heldCodes)

  return (
    <div className="mp-keyboard-map" data-testid="mp-keyboard-map" aria-label="Multiplayer keyboard key ownership map">
      <div className="mp-keyboard-legend">
        <span className="mp-legend-item is-left">
          <span className="mp-legend-swatch" aria-hidden="true" />
          <strong>P1 ({leftName}):</strong> {formatKeyCodeLabel(startKeys.left)} start
          {stopWithAnyKey ? ' · left half stops' : ' · own key stops'}
        </span>
        <span className="mp-legend-item is-right">
          <span className="mp-legend-swatch" aria-hidden="true" />
          <strong>P2 ({rightName}):</strong> {formatKeyCodeLabel(startKeys.right)} start
          {stopWithAnyKey ? ' · right half stops' : ' · own key stops'}
        </span>
        <span className="mp-legend-item is-excluded">
          <span className="mp-legend-swatch" aria-hidden="true" />
          Space & Esc excluded
        </span>
      </div>

      <div className="mp-keyboard-rows" role="group" aria-label="Keyboard physical key layout">
        {rows.map((row) => (
          <div key={row.id} className="mp-keyboard-row" aria-label={row.label}>
            {row.keys.map((key) => {
              const isStart = key.code === startKeys.left || key.code === startKeys.right
              const isHeld = heldSet.has(key.code)
              const ownerClass = key.seat === 'left'
                ? 'is-left'
                : key.seat === 'right'
                  ? 'is-right'
                  : 'is-excluded'
              const roleText = key.seat === 'left'
                ? isStart ? 'P1 start key' : stopWithAnyKey ? 'P1 stop key' : 'P1 side'
                : key.seat === 'right'
                  ? isStart ? 'P2 start key' : stopWithAnyKey ? 'P2 stop key' : 'P2 side'
                  : 'Excluded'
              return (
                <span
                  key={key.code}
                  className={`mp-keycap ${ownerClass}${isStart ? ' is-start' : ''}${isHeld ? ' is-held' : ''}${!stopWithAnyKey && !isStart && key.seat ? ' is-inactive' : ''}`}
                  style={{ flexGrow: key.width ?? 1 }}
                  title={`${key.defaultLabel} — ${roleText}`}
                  data-code={key.code}
                  data-owner={key.seat ?? 'none'}
                  data-held={isHeld ? 'true' : 'false'}
                >
                  <span className="mp-keycap-label">{key.defaultLabel}</span>
                  {isStart ? (
                    <span className="mp-keycap-badge">{key.seat === 'left' ? 'P1' : 'P2'}</span>
                  ) : null}
                </span>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
