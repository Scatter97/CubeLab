import type { ReactNode } from 'react'
import { Checkbox } from '@/components/ui/controls'
import { Label } from '@/components/ui/elements'
import { Select } from './Select'

/** Settings search matches these extra words as well as the visible text. */
interface SettingCopy {
  label: string
  description?: ReactNode
  keywords?: string
}

interface SettingRowProps extends SettingCopy {
  /** The control's ID. The description gets the same ID with `-help` added. */
  id?: string
  /** Adds the gap used between rows that follow another control. */
  spaced?: boolean
  children: ReactNode
}

/** One line of the settings window: a label and description beside a control. */
export function SettingRow({ id, label, description, keywords, spaced = true, children }: SettingRowProps) {
  return (
    <div className={spaced ? 'settings-row settings-row-spaced' : 'settings-row'}>
      <div className="settings-row-copy">
        {id
          ? <Label className="settings-row-label" htmlFor={id} data-keywords={keywords}>{label}</Label>
          : <span className="settings-row-label" data-keywords={keywords}>{label}</span>}
        <span className="settings-row-description" id={id && `${id}-help`}>{description}</span>
      </div>
      {children}
    </div>
  )
}

interface SettingToggleProps extends Omit<SettingRowProps, 'id' | 'children'> {
  id: string
  testId?: string
  disabled?: boolean
  checked: boolean
  onChange: (checked: boolean) => void
}

export function SettingToggle({ id, testId, disabled, checked, onChange, ...row }: SettingToggleProps) {
  return (
    <SettingRow id={id} {...row}>
      <Checkbox
        id={id}
        data-testid={testId}
        switchStyle
        aria-describedby={`${id}-help`}
        disabled={disabled}
        checked={checked}
        onCheckedChange={onChange}
      />
    </SettingRow>
  )
}

interface SettingSelectProps<Value extends string> extends SettingCopy {
  testId: string
  ariaLabel?: string
  descriptionId?: string
  disabled?: boolean
  value: Value
  options: readonly { value: NoInfer<Value>; label: string }[]
  onChange: (value: Value) => void
}

export function SettingSelect<Value extends string>({
  label, description, descriptionId, keywords, onChange, ...select
}: SettingSelectProps<Value>) {
  const name = <span className="settings-field-label" data-keywords={keywords}>{label}</span>
  return (
    <label className="settings-field">
      {description ? (
        <span className="settings-row-copy">
          {name}
          <span className="settings-row-description" id={descriptionId}>{description}</span>
        </span>
      ) : name}
      {/* The menu offers only the values listed in `options`. */}
      <Select {...select} ariaDescribedBy={descriptionId} onChange={next => onChange(next as Value)} />
    </label>
  )
}
