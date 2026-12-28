import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  Select as UiSelect,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { useExperimentalUi } from '@/hooks/useExperimentalUi'

export interface SelectOption {
  value: string
  label: ReactNode
  /** Plain text used for type-ahead and search; defaults from a string label. */
  text?: string
  disabled?: boolean
}

export interface SelectOptionGroup {
  label: string
  options: readonly SelectOption[]
}

export interface SelectGroupMarker {
  first: string
  label: string
}

// Radix Select forbids empty string item values; translate transparently.
const EMPTY_SENTINEL = '__cubelab_empty_option__'

function encodeValue(value: string): string {
  return value === '' ? EMPTY_SENTINEL : value
}

function decodeValue(value: string): string {
  return value === EMPTY_SENTINEL ? '' : value
}

function selectOptionText(option: SelectOption): string {
  if (option.text) return option.text
  return typeof option.label === 'string' ? option.label : option.value
}

/**
 * Portals inside native `<dialog>` and `[popover]` top-layer ancestors so
 * dropdown menus stay above the dialog/popover and inside its light-dismiss tree.
 */
function findOverlayContainer(
  element: HTMLElement | null,
): HTMLElement | undefined {
  return element?.closest<HTMLElement>('dialog, [popover]') ?? undefined
}

function partitionByGroups(
  options: readonly SelectOption[],
  groups: readonly SelectGroupMarker[],
): SelectOptionGroup[] {
  const sections: SelectOptionGroup[] = []
  for (let i = 0; i < groups.length; i += 1) {
    const start =
      i === 0 ? 0 : options.findIndex((option) => option.value === groups[i]!.first)
    if (start < 0) continue
    const nextStart =
      i + 1 < groups.length
        ? options.findIndex((option) => option.value === groups[i + 1]!.first)
        : options.length
    const end = nextStart >= 0 ? nextStart : options.length
    const slice = options.slice(start, end)
    if (slice.length > 0) {
      sections.push({ label: groups[i]!.label, options: slice })
    }
  }
  return sections.length > 0 ? sections : [{ label: '', options }]
}

export interface ShadcnSelectProps {
  value: string
  options?: readonly SelectOption[]
  optionGroups?: readonly SelectOptionGroup[]
  onChange: (value: string) => void
  id?: string
  ariaLabel?: string
  ariaDescribedBy?: string
  className?: string
  menuClassName?: string
  disabled?: boolean
  placeholder?: string
  testId?: string
  size?: 'sm' | 'default'
}

export function ShadcnSelect({
  value,
  options = [],
  optionGroups,
  onChange,
  id,
  ariaLabel,
  ariaDescribedBy,
  className,
  menuClassName,
  disabled = false,
  placeholder = 'Select…',
  testId,
  size = 'default',
}: ShadcnSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [container, setContainer] = useState<HTMLElement | undefined>(undefined)

  useLayoutEffect(() => {
    setContainer(findOverlayContainer(triggerRef.current))
  }, [])

  const renderItem = (option: SelectOption) => (
    <SelectItem
      key={option.value}
      value={encodeValue(option.value)}
      disabled={option.disabled}
      textValue={selectOptionText(option)}
      data-testid={testId ? `${testId}-option-${option.value}` : undefined}
    >
      {option.label}
    </SelectItem>
  )

  return (
    <UiSelect
      value={encodeValue(value)}
      disabled={disabled}
      onOpenChange={(open) => {
        if (open) setContainer(findOverlayContainer(triggerRef.current))
      }}
      onValueChange={(next) => {
        onChange(decodeValue(next))
      }}
    >
      <SelectTrigger
        ref={triggerRef}
        id={id}
        size={size}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        data-testid={testId}
        className={cn('shadcn-select-trigger', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        container={container}
        className={cn('shadcn-select-content', menuClassName)}
        onEscapeKeyDown={(event) => {
          event.stopPropagation()
        }}
      >
        {options.length > 0 ? options.map(renderItem) : null}
        {optionGroups?.map((group) => (
          <SelectGroup key={group.label}>
            {group.label ? <SelectLabel>{group.label}</SelectLabel> : null}
            {group.options.map(renderItem)}
          </SelectGroup>
        ))}
      </SelectContent>
    </UiSelect>
  )
}

export interface ShadcnEventComboboxProps {
  value: string
  options: readonly SelectOption[]
  groups: readonly SelectGroupMarker[]
  onChange: (value: string) => void
  id?: string
  ariaLabel?: string
  ariaDescribedBy?: string
  className?: string
  menuClassName?: string
  disabled?: boolean
  placeholder?: string
  searchPlaceholder?: string
  testId?: string
}

export function ShadcnEventCombobox({
  value,
  options,
  groups,
  onChange,
  id,
  ariaLabel,
  ariaDescribedBy,
  className,
  menuClassName,
  disabled = false,
  placeholder = 'Select…',
  searchPlaceholder = 'Search events…',
  testId,
}: ShadcnEventComboboxProps) {
  const generatedId = useId()
  const triggerId = id ?? `shadcn-combobox-${generatedId}`
  const listId = `${triggerId}-listbox`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [container, setContainer] = useState<HTMLElement | undefined>(undefined)

  useLayoutEffect(() => {
    setContainer(findOverlayContainer(triggerRef.current))
  }, [])

  const selected = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  )
  const selectedItemValue = useMemo(
    () => (selected ? `${selected.value} ${selectOptionText(selected)}`.trim() : ''),
    [selected],
  )
  const [highlighted, setHighlighted] = useState(selectedItemValue)
  const sections = useMemo(
    () => partitionByGroups(options, groups),
    [groups, options],
  )

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled && nextOpen) return
    if (nextOpen) {
      setContainer(findOverlayContainer(triggerRef.current))
      setHighlighted(selectedItemValue)
    } else {
      setSearch('')
      setHighlighted(selectedItemValue)
    }
    setOpen(nextOpen)
  }

  const handleTriggerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    if (disabled) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!open) {
        event.preventDefault()
        event.stopPropagation()
        handleOpenChange(true)
      }
    }
  }

  const choose = (nextValue: string) => {
    onChange(nextValue)
    setOpen(false)
    setSearch('')
    triggerRef.current?.focus()
  }

  return (
    <Popover open={open && !disabled} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open && !disabled}
          aria-controls={open && !disabled ? listId : undefined}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          disabled={disabled}
          data-slot="select-trigger"
          data-size="default"
          data-state={open && !disabled ? 'open' : 'closed'}
          data-testid={testId}
          onKeyDown={handleTriggerKeyDown}
          className={cn(
            'shadcn-select-trigger flex w-fit items-center justify-between gap-2 whitespace-nowrap rounded-md border border-input bg-muted px-3 py-1.5 text-sm font-medium text-foreground shadow-xs outline-none transition-[color,border-color,background-color,box-shadow] hover:border-[var(--accent-line)] hover:bg-popover focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60 data-[state=open]:border-[var(--accent-line)] data-[state=open]:bg-popover min-h-[30px]',
            className,
          )}
        >
          <span className="min-w-0 flex-1 truncate text-left">
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDownIcon
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
              open && !disabled && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        container={container}
        align="start"
        sideOffset={4}
        className={cn(
          'shadcn-combobox-content w-[max(var(--radix-popover-trigger-width),14rem)] max-w-[calc(100vw-1rem)] p-0 overflow-hidden',
          menuClassName,
        )}
        onEscapeKeyDown={(event) => {
          event.stopPropagation()
        }}
      >
        <Command
          className="rounded-lg"
          value={highlighted}
          onValueChange={setHighlighted}
          filter={(_itemValue, query, keywords) => {
            const needle = query.trim().toLocaleLowerCase()
            if (!needle) return 1
            const haystack = (keywords ?? []).join(' ').toLocaleLowerCase()
            return haystack.includes(needle) ? 1 : 0
          }}
        >
          <CommandInput
            data-slot="combobox-search-input"
            className="h-9 py-2 text-xs"
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            value={search}
            onValueChange={(nextSearch) => {
              setSearch(nextSearch)
              if (!nextSearch.trim()) setHighlighted(selectedItemValue)
            }}
          />
          <CommandList
            id={listId}
            role="listbox"
            label={ariaLabel}
            aria-label={ariaLabel}
            className="max-h-[min(320px,55vh)] p-1"
            onPointerLeave={() => {
              setHighlighted('')
            }}
          >
            <CommandEmpty className="py-5 text-center text-xs text-muted-foreground">
              No matching events.
            </CommandEmpty>
            {sections.map((section) => (
              <CommandGroup key={section.label || 'default'} heading={section.label || undefined}>
                {section.options.map((option) => {
                  const text = selectOptionText(option)
                  const isSelected = option.value === value
                  return (
                    <CommandItem
                      key={option.value}
                      value={`${option.value} ${text}`.trim()}
                      keywords={[option.value, text]}
                      disabled={option.disabled}
                      data-checked={isSelected || undefined}
                      data-testid={
                        testId ? `${testId}-option-${option.value}` : undefined
                      }
                      onSelect={() => {
                        if (!option.disabled) choose(option.value)
                      }}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs data-[selected=true]:bg-secondary data-[selected=true]:text-foreground',
                        isSelected &&
                          'bg-accent text-[var(--accent-strong)] data-[selected=true]:bg-accent data-[selected=true]:text-[var(--accent-strong)]',
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                      <CheckIcon
                        className={cn(
                          'size-3.5 shrink-0 text-[var(--accent-strong)]',
                          isSelected ? 'opacity-100' : 'opacity-0',
                        )}
                        aria-hidden="true"
                      />
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export interface AdaptiveSelectProps {
  value: string
  options?: readonly SelectOption[]
  optionGroups?: readonly SelectOptionGroup[]
  onChange: (value: string) => void
  id?: string
  ariaLabel?: string
  className?: string
  shadcnClassName?: string
  menuClassName?: string
  disabled?: boolean
  testId?: string
  size?: 'sm' | 'default'
}

/**
 * Replaces a native `<select>` with shadcn/ui Select when Experimental UI
 * components is enabled, while preserving the exact native `<select>` otherwise.
 */
export function AdaptiveSelect({
  value,
  options = [],
  optionGroups,
  onChange,
  id,
  ariaLabel,
  className,
  shadcnClassName,
  menuClassName,
  disabled = false,
  testId,
  size = 'default',
}: AdaptiveSelectProps) {
  const experimentalUi = useExperimentalUi()
  if (experimentalUi) {
    return (
      <ShadcnSelect
        id={id}
        value={value}
        options={options}
        optionGroups={optionGroups}
        onChange={onChange}
        ariaLabel={ariaLabel}
        className={cn(className, shadcnClassName)}
        menuClassName={menuClassName}
        disabled={disabled}
        testId={testId}
        size={size}
      />
    )
  }

  return (
    <select
      id={id}
      className={className}
      aria-label={ariaLabel}
      data-testid={testId}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option
          key={option.value}
          value={option.value}
          disabled={option.disabled}
        >
          {selectOptionText(option)}
        </option>
      ))}
      {optionGroups?.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {selectOptionText(option)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
