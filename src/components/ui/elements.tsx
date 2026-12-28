// Compact adaptations of shadcn/ui new-york-v4. Preserve DOM identity across
// live preference changes, especially for text drafts, focus and table scroll.
import { ChevronRightIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { Collapsible, Label as LabelPrimitive, Progress as ProgressPrimitive, Separator as SeparatorPrimitive } from 'radix-ui'
import { useExperimentalUi } from '../../hooks/useExperimentalUi'
import { cn } from '@/lib/utils'

const focus = 'transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-50'
const field = 'min-w-0 rounded-md border-input shadow-xs placeholder:text-muted-foreground focus-visible:border-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  if (!useExperimentalUi()) return <input className={className} {...props} />
  return <input data-slot="input" className={cn(field, focus, 'selection:bg-primary selection:text-primary-foreground', className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  if (!useExperimentalUi()) return <textarea className={className} {...props} />
  return <textarea data-slot="textarea" className={cn(field, focus, 'w-full', className)} {...props} />
}

export function Button({ className, ...props }: ComponentProps<'button'>) {
  if (!useExperimentalUi()) return <button className={className} {...props} />
  const variant = className?.includes('button-primary') ? 'default'
    : className?.includes('button-danger') ? 'destructive'
    : className?.includes('button-secondary') ? 'secondary' : 'ghost'
  return <button data-slot="button" data-variant={variant}
    className={cn(focus, 'rounded-md disabled:cursor-not-allowed [&_svg]:pointer-events-none',
      variant === 'ghost' && 'hover:bg-accent',
      variant === 'destructive' && 'focus-visible:ring-destructive/30', className)} {...props} />
}

export function ButtonGroup({ className, ...props }: ComponentProps<'div'>) {
  if (!useExperimentalUi()) return <div className={className} {...props} />
  return <div role="group" data-slot="button-group" data-orientation="horizontal"
    className={cn('flex items-stretch [&>button:focus-visible]:relative [&>button:focus-visible]:z-10', className)} {...props} />
}

export function Label({ className, ...props }: ComponentProps<'label'>) {
  if (!useExperimentalUi()) return <label className={className} {...props} />
  return <LabelPrimitive.Root data-slot="label" className={cn('select-none peer-disabled:opacity-50', className)} {...props} />
}

// Tables already have scroll containers for sticky headers and virtual rows.
export function Table({ className, ...props }: ComponentProps<'table'>) {
  if (!useExperimentalUi()) return <table className={className} {...props} />
  return <table data-slot="table"
    className={cn('w-full [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted/50 [&_tbody_tr[data-state=selected]]:bg-muted', className)}
    {...props} />
}

export function Alert({ className, ...props }: ComponentProps<'p'>) {
  if (!useExperimentalUi()) return <p role="alert" className={className} {...props} />
  return <p role="alert" data-slot="alert" className={cn('relative rounded-md border border-destructive/30 px-2 py-1 text-destructive', className)} {...props} />
}

export function Skeleton({ className, ...props }: ComponentProps<'span'>) {
  if (!useExperimentalUi()) return <span className={className} {...props} />
  return <span data-slot="skeleton" className={cn('motion-safe:animate-pulse rounded-md bg-muted', className)} {...props} />
}

export function Badge({ className, ...props }: ComponentProps<'span'>) {
  if (!useExperimentalUi()) return <span className={className} {...props} />
  return <span data-slot="badge" className={cn('inline-flex w-fit shrink-0 items-center rounded-full border whitespace-nowrap', className)} {...props} />
}

export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  if (!useExperimentalUi()) return <kbd className={className} {...props} />
  return <kbd data-slot="kbd" className={cn('pointer-events-none inline-flex items-center justify-center rounded-sm bg-muted font-sans select-none', className)} {...props} />
}

export function Progress({ value, max, ...props }: { value: number; max: number; 'aria-label': string }) {
  if (!useExperimentalUi()) return <progress value={value} max={max} {...props} />
  const current = Math.min(value, max)
  return (
    <ProgressPrimitive.Root {...props} data-slot="progress" value={current} max={max}
      className="relative overflow-hidden rounded-full bg-primary/20">
      <ProgressPrimitive.Indicator data-slot="progress-indicator" className="h-full w-full bg-primary transition-transform"
        style={{ transform: `translateX(-${100 - current / max * 100}%)` }} />
    </ProgressPrimitive.Root>
  )
}

export function Separator() {
  return <SeparatorPrimitive.Root decorative data-slot="separator" className="my-1 h-px w-full shrink-0 bg-border" />
}

export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  if (!useExperimentalUi()) return <details><summary>{title}</summary>{children}</details>
  return (
    <Collapsible.Root data-slot="collapsible">
      <Collapsible.Trigger type="button" data-slot="collapsible-trigger" data-timer-space-ignore=""
        className="group inline-flex items-center gap-1 border-0 bg-transparent p-0 text-current">
        <ChevronRightIcon size={14} className="group-data-[state=open]:rotate-90" />
        {title}
      </Collapsible.Trigger>
      <Collapsible.Content data-slot="collapsible-content">{children}</Collapsible.Content>
    </Collapsible.Root>
  )
}

// Retain section landmarks and panel-specific grid/flex rules.
export function Card({ className, ...props }: ComponentProps<'section'>) {
  if (!useExperimentalUi()) return <section className={className} {...props} />
  return <section data-slot="card" className={cn('rounded-lg border bg-card text-card-foreground shadow-sm', className)} {...props} />
}
