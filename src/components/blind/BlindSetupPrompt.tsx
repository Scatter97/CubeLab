import { Button } from '@/components/ui/elements'
import { BLIND_METHODS, blindSetupFor } from '../../lib/blind/setup'
import type { BlindSetup } from '../../types'
import './blind.css'

/** Asked once, before anything that depends on where the person's memo starts. */
export function BlindSetupPrompt({ disabled = false, onChoose }: {
  disabled?: boolean
  onChoose: (setup: BlindSetup) => void
}) {
  return (
    <div className="blind-prompt" role="group" aria-label="Blindfolded method" data-testid="blind-setup-prompt">
      <p>Which method do you use?</p>
      {BLIND_METHODS.map((method) => (
        <Button key={method.id} type="button" className="button button-secondary button-small" disabled={disabled}
          onClick={() => onChoose(blindSetupFor(method))}>
          <strong>{method.label}</strong>
          <small>{method.description}</small>
        </Button>
      ))}
      <p className="tool-note">Speffz, white on top, green in front.</p>
    </div>
  )
}
