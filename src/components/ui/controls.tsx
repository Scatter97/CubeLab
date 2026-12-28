// Adapted from shadcn/ui new-york-v4. Keep CubeLab's compact sizing, including
// the larger hit area around switch tracks and single-value slider thumbs.
import type { ComponentProps, ReactNode } from 'react'
import { RadioGroup, Checkbox as Check, Switch as SwitchPrimitive, Slider as Range, Toggle as TogglePrimitive } from 'radix-ui'
import { CheckIcon, MinusIcon } from 'lucide-react'
import { useExperimentalUi } from '../../hooks/useExperimentalUi'
import { cn } from '@/lib/utils'

type ChoiceProps = Pick<ComponentProps<'button'>,
  'id' | 'className' | 'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'disabled' | 'title'> & {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

function SwitchControl({ checked, onCheckedChange, children, ...props }: ChoiceProps & {
  children?: ReactNode
  ref?: ComponentProps<'button'>['ref']
}) {
  if (!useExperimentalUi()) {
    return (
      <button type="button" role="switch" aria-checked={checked} onClick={() => onCheckedChange(!checked)} {...props}>
        <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
        {children}
      </button>
    )
  }
  return (
    <SwitchPrimitive.Root data-slot="switch" checked={checked} onCheckedChange={onCheckedChange} {...props}>
      <span className="switch-track" aria-hidden="true">
        <SwitchPrimitive.Thumb data-slot="switch-thumb" className="switch-thumb" />
      </span>
      {children}
    </SwitchPrimitive.Root>
  )
}

function Checkbox({ checked, onCheckedChange, mixed, switchStyle, ...props }: ChoiceProps & {
  mixed?: boolean
  switchStyle?: boolean
}) {
  if (!useExperimentalUi()) {
    return <input type="checkbox" checked={checked} {...props}
      aria-checked={mixed === undefined ? undefined : mixed ? 'mixed' : checked}
      ref={mixed === undefined ? undefined : node => { if (node) node.indeterminate = mixed }}
      onChange={event => onCheckedChange(event.target.checked)} />
  }
  if (switchStyle) {
    return <SwitchControl {...props} className="settings-switch" checked={checked} onCheckedChange={onCheckedChange} />
  }
  return (
    <Check.Root {...props} data-slot="checkbox" checked={mixed ? 'indeterminate' : checked}
      className={cn('peer shrink-0 rounded-[4px] shadow-xs transition-shadow disabled:opacity-50', props.className)}
      onCheckedChange={value => onCheckedChange(value === true)}>
      <Check.Indicator data-slot="checkbox-indicator" className="grid place-content-center">
        {mixed ? <MinusIcon size={13} /> : <CheckIcon size={13} />}
      </Check.Indicator>
    </Check.Root>
  )
}

function Slider({ value, onValueChange, className, min, max, step, ...thumb }: {
  value: number
  onValueChange: (value: number) => void
  min: number
  max: number
  step: number
  className?: string
  id?: string
  'aria-label': string
  'aria-valuetext'?: string
}) {
  if (!useExperimentalUi()) {
    return <input {...thumb} type="range" className={className} value={value} min={min} max={max}
      step={step} onChange={event => onValueChange(Number(event.target.value))} />
  }
  return (
    <Range.Root data-slot="slider" min={min} max={max} step={step} value={[value]}
      onValueChange={values => onValueChange(values[0]!)}
      className={cn('relative flex w-full touch-none items-center select-none', className)}>
      <Range.Track data-slot="slider-track" className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-input">
        <Range.Range data-slot="slider-range" className="absolute h-full bg-primary" />
      </Range.Track>
      <Range.Thumb {...thumb} data-slot="slider-thumb"
        className="block size-3.5 rounded-full bg-primary shadow-xs ring-ring/40 hover:ring-4 focus-visible:ring-4" />
    </Range.Root>
  )
}

function Toggle({ 'aria-pressed': pressed, className, ...props }: ComponentProps<'button'>) {
  if (!useExperimentalUi()) return <button aria-pressed={pressed} className={className} {...props} />
  return <TogglePrimitive.Root data-slot="toggle" pressed={pressed === true || pressed === 'true'}
    className={cn('transition-colors hover:bg-muted data-[state=on]:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50', className)}
    {...props} />
}

export { Checkbox, Slider, SwitchControl, Toggle }

// The segment itself is the radio hit target, including on narrow screens.
export function Segments<T extends number | string>({ options, name, value, onChange, label, disabled, testPrefix, className }: {
  options: readonly { value: T; label: string }[]
  name: string
  value: T
  onChange: (value: T) => void
  label: string
  disabled?: boolean
  testPrefix?: string
  className?: string
}) {
  const classes = cn('onboarding-segments', className)
  const testId = (id: T) => testPrefix ? testPrefix + id : undefined
  if (!useExperimentalUi()) {
    return <div className={classes}>
      {options.map(option => (
        <label key={option.value} className="onboarding-segment" data-testid={testId(option.value)}>
          <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  }
  return (
    <RadioGroup.Root data-slot="radio-group" aria-label={label} name={name} className={classes}
      disabled={disabled} value={String(value)} onValueChange={next => {
        const option = options.find(item => String(item.value) === next)
        if (option) onChange(option.value)
      }}>
      {options.map(option => (
        <RadioGroup.Item data-slot="radio-group-item" key={option.value} className="onboarding-segment"
          data-testid={testId(option.value)} value={String(option.value)}>
          <span>{option.label}</span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
