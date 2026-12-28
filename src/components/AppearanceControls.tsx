import { Button, Input, Label } from '@/components/ui/elements'
import { useEffect, useRef, useState } from 'react'
import type { AppearanceColors, Settings } from '../types'
import { Select } from './Select'

const THEME_OPTIONS = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
] as const

const ACCENT_OPTIONS = [
  { value: 'green', label: 'Green' },
  { value: 'blue', label: 'Blue' },
  { value: 'violet', label: 'Violet' },
  { value: 'amber', label: 'Amber' },
] as const

const COLOR_FIELDS: readonly {
  key: keyof AppearanceColors
  label: string
  fallback: string
  description: string
}[] = [
  {
    key: 'accent',
    label: 'Custom accent',
    fallback: '#377632',
    description: 'Overrides the preset accent across buttons, links and highlights.',
  },
  {
    key: 'background',
    label: 'Page background',
    fallback: '#e9edf1',
    description: 'The page surface behind every panel.',
  },
  {
    key: 'timerBackground',
    label: 'Timer surface',
    fallback: '#f5faf2',
    description: 'The timer panel background in light and dark themes.',
  },
  {
    key: 'timerText',
    label: 'Timer digits',
    fallback: '#111820',
    description: 'The numerals shown on the timer.',
  },
]

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/

interface AppearanceControlsProps {
  settings: Settings
  onChange: (next: Partial<Settings>) => void
  /** Prefix for test IDs so onboarding and Settings can be tested separately. */
  testIdPrefix?: string
  inSettings?: boolean
  themeTestId?: string
  accentTestId?: string
}

/**
 * Shared appearance editor for onboarding and Settings. Preset theme/accent
 * choices remain available; custom hex colors layer over the resolved theme.
 */
export function AppearanceControls({
  settings,
  onChange,
  testIdPrefix = 'appearance',
  inSettings = false,
  themeTestId = `${testIdPrefix}-theme`,
  accentTestId = `${testIdPrefix}-accent`,
}: AppearanceControlsProps) {
  const updateColor = (key: keyof AppearanceColors, value: string | null) => {
    onChange({
      appearance: {
        ...settings.appearance,
        [key]: value,
      },
    })
  }

  const customColors = (
      <div className="appearance-color-list">

        {COLOR_FIELDS.map((field) => {
          const value = settings.appearance[field.key]
          return (
            <div className="appearance-color-row" key={field.key}>
              <div className="appearance-color-copy">
                <Label
                  className="settings-field-label"
                  htmlFor={`${testIdPrefix}-color-${field.key}`}
                >
                  {field.label}
                </Label>
                <span className="settings-row-description">
                  {field.description}
                </span>
              </div>
              <div className="appearance-color-inputs">
                <input
                  id={`${testIdPrefix}-color-${field.key}`}
                  type="color"
                  className="appearance-color-swatch"
                  aria-label={field.label}
                  value={value ?? field.fallback}
                  data-testid={`${testIdPrefix}-color-input-${field.key}`}
                  onChange={(event) => updateColor(field.key, event.target.value)}
                />
                <HexColorInput
                  label={field.label}
                  value={value}
                  testId={`${testIdPrefix}-color-hex-${field.key}`}
                  onCommit={(next) => updateColor(field.key, next)}
                />
                {value ? (
                  <Button
                    type="button"
                    className="text-button"
                    data-testid={`${testIdPrefix}-color-reset-${field.key}`}
                    onClick={() => updateColor(field.key, null)}
                  >
                    Reset
                  </Button>
                ) : (
                  <span className="appearance-color-default">Default</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
  )
  return (
    <div className="appearance-controls">
      <div className="appearance-presets">
        <label className="settings-field">
          <span className="settings-field-label" data-keywords={THEME_OPTIONS.map(option => option.label).join(' ')}>Theme</span>
          <Select
            testId={themeTestId}
            value={settings.theme}
            options={inSettings ? THEME_OPTIONS.map(option => ({ ...option, text: option.label, label: <span className="theme-option"><span className={`theme-sample theme-sample-${option.value}`} aria-hidden="true">12.34</span>{option.label}</span> })) : THEME_OPTIONS}
            onChange={(value) =>
              onChange({ theme: value as Settings['theme'] })
            }
          />
        </label>

        <label className="settings-field">
          <span className="settings-field-label" data-keywords={ACCENT_OPTIONS.map(option => option.label).join(' ')}>Accent preset</span>
          <Select
            testId={accentTestId}
            value={settings.accentColor}
            options={inSettings ? ACCENT_OPTIONS.map(option => ({ ...option, text: option.label, label: <span className="theme-option"><span className={`accent-sample accent-sample-${option.value}`} aria-hidden="true"/>{option.label}</span> })) : ACCENT_OPTIONS}
            onChange={(value) =>
              onChange({ accentColor: value as Settings['accentColor'] })
            }
          />
        </label>
      </div>

      {inSettings && (
        <div className="settings-section-heading">
          <h4 className="settings-subheading">Customize colors</h4>
          <Button
            type="button"
            className="text-button"
            aria-label="Reset all custom colors"
            onClick={() => onChange({ appearance: { accent: null, background: null, timerBackground: null, timerText: null } })}
          >
            Reset all
          </Button>
        </div>
      )}
      {customColors}
    </div>
  )
}

/**
 * Keep the text field editable while a hex value is incomplete. Committing only
 * validated values directly from the controlled prop would reject each
 * intermediate keystroke and make the field impossible to type into.
 */
function HexColorInput({
  label,
  value,
  testId,
  onCommit,
}: {
  label: string
  value: string | null
  testId: string
  onCommit: (value: string | null) => void
}) {
  const [draft, setDraft] = useState(value ?? '')
  const committedRef = useRef(value)

  useEffect(() => {
    if (committedRef.current === value) return
    committedRef.current = value
    setDraft(value ?? '')
  }, [value])

  const commit = (next: string | null) => {
    committedRef.current = next
    onCommit(next)
  }

  return (
    <Input
      type="text"
      className="appearance-color-hex"
      aria-label={`${label} hex value`}
      value={draft}
      placeholder="Theme default"
      pattern="^#[0-9a-fA-F]{6}$"
      maxLength={7}
      spellCheck={false}
      data-testid={testId}
      onChange={(event) => {
        const raw = event.target.value
        setDraft(raw)
        const trimmed = raw.trim()
        if (!trimmed) {
          if (value !== null) commit(null)
          return
        }
        if (HEX_PATTERN.test(trimmed)) {
          const normalized = trimmed.toLocaleLowerCase()
          if (normalized !== value) commit(normalized)
        }
      }}
      onBlur={() => {
        const trimmed = draft.trim()
        if (!trimmed) {
          setDraft('')
          if (value !== null) commit(null)
          return
        }
        const normalized = trimmed.toLocaleLowerCase()
        if (!HEX_PATTERN.test(normalized)) {
          // An incomplete value is not a color choice. Restore the last
          // committed value instead of leaving invalid text in the field.
          setDraft(value ?? '')
          return
        }
        setDraft(normalized)
        if (normalized !== value) commit(normalized)
      }}
    />
  )
}
