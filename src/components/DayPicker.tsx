import { useMemo, useRef, useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { Button } from '@/components/ui/elements'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { dateValue, monthCells, parseDateValue, WEEKDAYS } from '../lib/calendar'
import type { ComparisonChoice } from '../lib/comparison'
import { formatSolveCount } from '../lib/format'
import { Select } from './Select'

interface DayPickerProps {
  /** `YYYY-MM-DD` of the picked day, always one of `days`. */
  value: string
  /** Days that can be picked, newest first. Those without solves are disabled. */
  days: readonly ComparisonChoice[]
  onChange: (id: string) => void
  ariaLabel: string
  className?: string
  testId?: string
}

/** A menu button with a month calendar, in which only days with solves can be picked. */
export function DayPicker({ value, days, onChange, ariaLabel, className, testId }: DayPickerProps) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => value.slice(0, 7))
  const gridRef = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(days.map((day) => [day.id, day])), [days])
  // Newest first. The picked day's month stays listed when filters empty it.
  const months = useMemo(() => {
    const counts = new Map<string, number>()
    for (const day of days) {
      if (day.solves.length === 0 && day.id !== value) continue
      const id = day.id.slice(0, 7)
      counts.set(id, (counts.get(id) ?? 0) + day.solves.length)
    }
    return [...counts].map(([id, count]) => {
      const text = parseDateValue(`${id}-01`)!
        .toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      return { value: id, text, label: `${text} (${count.toLocaleString()})` }
    })
  }, [days, value])
  const picked = byId.get(value)
  const listed = months.findIndex((entry) => entry.value === month)
  const index = listed >= 0 ? listed : months.findIndex((entry) => entry.value === value.slice(0, 7))
  const shown = months[index]?.value ?? value.slice(0, 7)
  const step = (label: string, symbol: string, target: string | undefined) => (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      disabled={target === undefined}
      onClick={() => target !== undefined && setMonth(target)}
    >
      {symbol}
    </button>
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(value.slice(0, 7))
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          className={cn('analytics-multiselect-trigger shadcn-sessions-trigger', className)}
          aria-label={`${ariaLabel}: ${picked?.label ?? value}`}
          data-testid={testId}
        >
          <span className="analytics-multiselect-value">
            {/* The weekday is in the table below; the count makes way on a narrow screen. */}
            {parseDateValue(value)!.toLocaleDateString(undefined, {
              year: 'numeric', month: 'short', day: 'numeric',
            })}
            <span className="day-picker-count"> ({(picked?.solves.length ?? 0).toLocaleString()})</span>
          </span>
          <ChevronDownIcon
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={ariaLabel}
        className="day-picker"
        data-testid="analytics-day-calendar"
        onEscapeKeyDown={(event) => event.stopPropagation()}
        onOpenAutoFocus={(event) => {
          const day = gridRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]:enabled')
          if (!day) return
          event.preventDefault()
          day.focus()
        }}
      >
        <div className="range-calendar-heading">
          {step('Earlier month with solves', '‹', months[index + 1]?.value)}
          <Select
            className="day-picker-month"
            value={shown}
            options={months}
            ariaLabel="Month"
            testId="analytics-day-month"
            onChange={setMonth}
          />
          {step('Later month with solves', '›', months[index - 1]?.value)}
        </div>
        <div className="range-calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
        </div>
        <div className="range-calendar-grid" ref={gridRef}>
          {monthCells(parseDateValue(`${shown}-01`)!).map(({ date, key }) => {
            if (!date) return <span key={key} aria-hidden="true" />
            const id = dateValue(date)
            const count = byId.get(id)?.solves.length ?? 0
            const title = `${date.toLocaleDateString(undefined, {
              weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
            })}, ${formatSolveCount(count)}`
            return (
              <button
                type="button"
                key={key}
                className={cn('range-calendar-day', id === value && 'is-edge')}
                aria-pressed={id === value}
                aria-label={title}
                title={title}
                disabled={count === 0}
                onClick={() => {
                  if (id !== value) onChange(id)
                  setOpen(false)
                }}
              >
                {date.getDate()}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
