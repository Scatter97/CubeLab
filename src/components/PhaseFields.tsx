import { Input } from '@/components/ui/elements'
import {
  MAX_PHASE_NAME_LENGTH,
  MAX_PHASES,
  MIN_PHASES,
  PHASE_PRESETS,
  phasePresetId,
  resizePhases,
} from '../lib/phases'
import { Select } from './Select'
import './phases.css'

interface Props {
  phases: readonly string[]
  onChange: (phases: string[]) => void
}

const COUNTS = Array.from({ length: MAX_PHASES - MIN_PHASES + 1 }, (_, index) => {
  const value = String(index + MIN_PHASES)
  return { value, label: value, text: value }
})

/** Method, number of phases and their names for a new phased session. */
export function PhaseFields({ phases, onChange }: Props) {
  return (
    <div className="settings-field" data-testid="session-setup-phases">
      <span>Phases</span>
      <div className="phase-field-selects">
        <Select
          className="compact-select"
          value={phasePresetId(phases) ?? 'custom'}
          ariaLabel="Method"
          testId="session-setup-method"
          options={[
            ...PHASE_PRESETS.map((preset) => ({ value: preset.id, label: preset.label, text: preset.label })),
            { value: 'custom', label: 'Custom', text: 'Custom' },
          ]}
          onChange={(value) => {
            const preset = PHASE_PRESETS.find((item) => item.id === value)
            onChange(preset ? [...preset.phases] : resizePhases([], phases.length))
          }}
        />
        <Select
          className="compact-select"
          value={String(phases.length)}
          ariaLabel="Number of phases"
          testId="session-setup-phase-count"
          options={COUNTS}
          onChange={(value) => onChange(resizePhases(phases, Number(value)))}
        />
      </div>
      <ol className="phase-field-names">
        {phases.map((name, index) => (
          <li key={index}>
            <Input
              type="text"
              className="session-name-input"
              aria-label={`Phase ${index + 1} name`}
              value={name}
              placeholder={`Phase ${index + 1}`}
              maxLength={MAX_PHASE_NAME_LENGTH}
              onChange={(event) => onChange(phases.map((old, item) => item === index ? event.target.value : old))}
            />
          </li>
        ))}
      </ol>
      <p className="settings-row-description">
        Press at the end of each phase. The last press stops the timer. Phases
        can’t be changed after the session is created.
      </p>
    </div>
  )
}
