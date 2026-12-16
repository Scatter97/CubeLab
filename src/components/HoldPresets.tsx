const HOLD_OPTIONS = [
  { value: 150, label: 'Quick · 0.15 s' },
  { value: 300, label: 'Standard · 0.30 s' },
  { value: 500, label: 'Deliberate · 0.50 s' },
] as const

interface HoldPresetsProps {
  name: string
  value: number
  onChange: (milliseconds: number) => void
}

export function HoldPresets({ name, value, onChange }: HoldPresetsProps) {
  return (
    <div className="onboarding-segments hold-presets">
      {HOLD_OPTIONS.map(option => (
        <label key={option.value} className="onboarding-segment">
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  )
}
