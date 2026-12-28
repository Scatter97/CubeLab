import { Segments } from './ui/controls'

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
  return <Segments className="hold-presets" label="Hold to start" options={HOLD_OPTIONS}
    name={name} value={value} onChange={onChange} />
}
