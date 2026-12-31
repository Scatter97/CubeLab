import { ShadcnEventCombobox, ShadcnSelect, type SelectGroupMarker, type SelectOption } from './ShadcnSelectAdapter'

export type CubeSelectOption = SelectOption

interface SelectProps {
  value: string
  options: readonly CubeSelectOption[]
  onChange: (value: string) => void
  id?: string
  ariaLabel?: string
  ariaDescribedBy?: string
  className?: string
  menuClassName?: string
  groups?: readonly SelectGroupMarker[]
  disabled?: boolean
  placeholder?: string
  testId?: string
}

/** A themed select. A grouped list opens as a searchable picker. */
export function Select({ groups, ...props }: SelectProps) {
  return groups ? <ShadcnEventCombobox {...props} groups={groups} /> : <ShadcnSelect {...props} />
}
