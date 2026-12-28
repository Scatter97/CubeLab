import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useDismissablePopover } from '../hooks/useDismissablePopover'
import { useExperimentalUi } from '../hooks/useExperimentalUi'
import { ShadcnEventCombobox, ShadcnSelect } from './ShadcnSelectAdapter'

export interface CubeSelectOption {
  value: string
  label: ReactNode
  /** Plain text used for type-ahead; defaults from a string label. */
  text?: string
  disabled?: boolean
}

interface SelectProps {
  value: string
  options: readonly CubeSelectOption[]
  onChange: (value: string) => void
  id?: string
  ariaLabel?: string
  ariaDescribedBy?: string
  className?: string
  menuClassName?: string
  groups?: readonly { first: string; label: string }[]
  disabled?: boolean
  placeholder?: string
  testId?: string
}

const VIEWPORT_GAP = 8
const TRIGGER_GAP = 4

/** Short on room for a grouped list, counting the zoom the menu will inherit. */
function needsPages(target: HTMLElement): boolean {
  const zoom = target.getBoundingClientRect().width / target.offsetWidth || 1
  return window.innerWidth / zoom <= 960 || window.innerHeight / zoom < 540
}

function optionText(option: CubeSelectOption): string {
  if (option.text) return option.text
  return typeof option.label === 'string' ? option.label : option.value
}

/**
 * Sizes and places the open menu so every option shows without scrolling.
 * One column at the trigger's width is preferred. A longer list gets as many
 * columns as it needs beside the trigger, then may cover the trigger. Only a
 * list too long for the whole window still scrolls. Returns options per column.
 */
function layoutMenu(trigger: HTMLElement, menu: HTMLElement, count: number): number {
  const list = menu.firstElementChild as HTMLElement
  const scrollTop = menu.scrollTop
  /** Applies a column length (or one column at a fixed width) and measures it. */
  const apply = (rows: number) => {
    const columns = rows < count
    list.style.gridAutoFlow = columns ? 'column' : ''
    list.style.gridTemplateRows = columns ? `repeat(${rows}, auto)` : ''
    menu.style.width = columns ? 'max-content' : `${singleWidth}px`
    return { rows, width: menu.offsetWidth, height: menu.offsetHeight }
  }

  // Menus inside dialogs inherit the interface zoom, and so do their styles.
  menu.style.minWidth = '0'
  menu.style.width = '200px'
  const zoom = menu.getBoundingClientRect().width / 200 || 1
  const rect = trigger.getBoundingClientRect()
  const triggerTop = rect.top / zoom
  const triggerBottom = rect.bottom / zoom
  const viewportWidth = (window.innerWidth || 1024) / zoom
  const viewportHeight = (window.innerHeight || 768) / zoom
  const maxWidth = viewportWidth - VIEWPORT_GAP * 2
  const maxHeight = viewportHeight - VIEWPORT_GAP * 2
  const below = viewportHeight - triggerBottom - TRIGGER_GAP - VIEWPORT_GAP
  const above = triggerTop - TRIGGER_GAP - VIEWPORT_GAP

  const singleWidth = Math.max(140, Math.min(Math.max(rect.width / zoom, 160), maxWidth))
  menu.style.maxHeight = 'none'
  menu.style.minWidth = `${singleWidth}px`
  const layouts = [apply(count)]
  for (let columns = 2; columns <= count; columns += 1) {
    const next = apply(Math.ceil(count / columns))
    if (next.width > maxWidth) break
    layouts.push(next)
  }
  const layout =
    layouts.find(({ height }) => height <= Math.max(below, above)) ??
    layouts.find(({ height }) => height <= maxHeight) ??
    layouts[layouts.length - 1]!
  const height = Math.min(layout.height, maxHeight)
  const top =
    height <= below
      ? triggerBottom + TRIGGER_GAP
      : height <= above
        ? triggerTop - TRIGGER_GAP - height
        : viewportHeight - VIEWPORT_GAP - height
  const left = Math.min(
    Math.max(VIEWPORT_GAP, rect.left / zoom),
    viewportWidth - layout.width - VIEWPORT_GAP,
  )

  apply(layout.rows)
  menu.style.maxHeight = `${maxHeight}px`
  menu.style.left = `${left}px`
  menu.style.top = `${top}px`
  menu.scrollTop = scrollTop
  return layout.rows
}

/**
 * A CubeLab-themed replacement for native selects. The trigger keeps the
 * combobox/listbox keyboard model (arrows, Home/End, Enter, Escape and
 * type-ahead) while the option list is portalled into the nearest dialog (or
 * the document) so it can escape scroll containers without breaking modal
 * focus containment.
 */
export function Select(props: SelectProps) {
  const experimentalUi = useExperimentalUi()
  if (experimentalUi) {
    if (props.groups) {
      return (
        <ShadcnEventCombobox
          value={props.value}
          options={props.options}
          groups={props.groups}
          onChange={props.onChange}
          id={props.id}
          ariaLabel={props.ariaLabel}
          ariaDescribedBy={props.ariaDescribedBy}
          className={props.className}
          menuClassName={props.menuClassName}
          disabled={props.disabled}
          placeholder={props.placeholder}
          testId={props.testId}
        />
      )
    }
    return (
      <ShadcnSelect
        value={props.value}
        options={props.options}
        onChange={props.onChange}
        id={props.id}
        ariaLabel={props.ariaLabel}
        ariaDescribedBy={props.ariaDescribedBy}
        className={props.className}
        menuClassName={props.menuClassName}
        disabled={props.disabled}
        placeholder={props.placeholder}
        testId={props.testId}
      />
    )
  }
  return <LegacySelect {...props} />
}

function LegacySelect({
  value,
  options,
  onChange,
  id,
  ariaLabel,
  ariaDescribedBy,
  className,
  menuClassName,
  groups,
  disabled = false,
  placeholder = 'Select…',
  testId,
}: SelectProps) {
  const generatedId = useId()
  const selectId = id ?? `cube-select-${generatedId}`
  const listboxId = `${selectId}-listbox`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // Hovering an option must not scroll the list under the pointer.
  const hoveredRef = useRef(false)
  const typeaheadRef = useRef({ text: '', at: 0 })
  const [compact, setCompact] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  /** Visible group while no option is active. */
  const [restingGroup, setRestingGroup] = useState(0)
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
  const rowsRef = useRef(options.length)

  // Keep the original option indices for arrows, type-ahead and aria IDs.
  // The active option determines the visible group, including on reopen.
  const starts = compact && groups ? groups.map(({ first }, i) =>
    i === 0 ? 0 : options.findIndex(option => option.value === first)) : []
  const group = activeIndex < 0
    ? Math.min(restingGroup, Math.max(0, starts.length - 1))
    : Math.max(0, starts.findLastIndex(start => start <= activeIndex))
  const begin = starts[group] ?? 0
  const end = starts[group + 1] ?? options.length
  const changeGroup = (direction: number) => {
    const next = (group + direction + starts.length) % starts.length
    setActiveIndex(starts[next]!)
    triggerRef.current?.focus()
  }

  const selectedIndex = options.findIndex((option) => option.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined

  const close = useCallback(() => {
    setOpen(false)
    setActiveIndex(-1)
    setPortalTarget(null)
  }, [])

  useDismissablePopover({
    open,
    onClose: close,
    triggerRef,
    panelRef: menuRef,
  })

  useEffect(() => {
    if (!disabled) return
    // oxlint-disable-next-line react/set-state-in-effect
    close()
  }, [close, disabled])

  const firstEnabled = (direction: -1 | 1): number => {
    if (options.length === 0) return -1
    if (direction === 1) {
      return options.findIndex((option) => !option.disabled)
    }
    for (let index = options.length - 1; index >= 0; index -= 1) {
      if (!options[index]?.disabled) return index
    }
    return -1
  }

  const openWithIndex = (index: number) => {
    const target = triggerRef.current?.closest('dialog') ?? document.body
    setPortalTarget(target)
    setCompact(!!groups && needsPages(target))
    setActiveIndex(index)
    setOpen(true)
  }

  const openMenu = (direction: -1 | 1 = 1) => {
    if (disabled || options.length === 0) return
    const start =
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : firstEnabled(direction)
    openWithIndex(start)
  }

  const moveActive = (direction: -1 | 1) => {
    if (options.length === 0) return
    let index = activeIndex
    for (let step = 0; step < options.length; step += 1) {
      index = (index + direction + options.length) % options.length
      if (!options[index]?.disabled) {
        setActiveIndex(index)
        return
      }
    }
  }

  const choose = (index: number) => {
    const option = options[index]
    if (!option || option.disabled) return
    onChange(option.value)
    close()
    triggerRef.current?.focus()
  }

  const findTypeahead = (key: string, from: number): number => {
    const lower = key.toLocaleLowerCase()
    for (let step = 1; step <= options.length; step += 1) {
      const index = (Math.max(-1, from) + step) % options.length
      const option = options[index]
      if (
        option &&
        !option.disabled &&
        optionText(option).toLocaleLowerCase().startsWith(lower)
      ) {
        return index
      }
    }
    return -1
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close()
      triggerRef.current?.focus()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      if (!open) {
        openMenu(event.key === 'ArrowDown' ? 1 : -1)
      } else {
        moveActive(event.key === 'ArrowDown' ? 1 : -1)
      }
      return
    }
    if (open && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      event.stopPropagation()
      const index =
        activeIndex + (event.key === 'ArrowRight' ? rowsRef.current : -rowsRef.current)
      if (options[index] && !options[index].disabled) setActiveIndex(index)
      return
    }
    if (open && starts.length && (event.key === 'PageUp' || event.key === 'PageDown')) {
      event.preventDefault()
      event.stopPropagation()
      changeGroup(event.key === 'PageDown' ? 1 : -1)
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      event.stopPropagation()
      const index = event.key === 'Home' ? firstEnabled(1) : firstEnabled(-1)
      if (!open) openWithIndex(index)
      else setActiveIndex(index)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      if (!open) openMenu(1)
      else choose(activeIndex)
      return
    }
    if (event.key === 'Tab') {
      close()
      return
    }
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault()
      event.stopPropagation()
      const now = event.timeStamp
      const previous = typeaheadRef.current
      const text =
        now - previous.at > 700 ? event.key : `${previous.text}${event.key}`
      typeaheadRef.current = { text, at: now }
      let index = findTypeahead(text, activeIndex)
      if (index < 0 && text.length > 1) {
        index = findTypeahead(event.key, activeIndex)
        typeaheadRef.current = { text: event.key, at: now }
      }
      if (index >= 0) {
        if (!open) openWithIndex(index)
        else setActiveIndex(index)
      }
    }
  }

  useLayoutEffect(() => {
    if (!open) return
    const update = (event?: Event) => {
      const trigger = triggerRef.current
      const menu = menuRef.current
      if (!trigger || !menu) return
      // Scrolling an overlong menu itself moves nothing else.
      if (event?.target instanceof Node && menu.contains(event.target)) return
      if (event?.type === 'resize' && groups) {
        setCompact(needsPages(menu.parentElement ?? document.body))
      }
      rowsRef.current = layoutMenu(trigger, menu, end - begin)
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, begin, end, groups])

  // An overlong menu keeps the selected option in view on open and the active
  // one while using the keyboard. Only the menu scrolls, never the page behind it.
  useLayoutEffect(() => {
    if (hoveredRef.current) {
      hoveredRef.current = false
      return
    }
    const menu = menuRef.current
    const option = menu?.querySelector<HTMLElement>('.cube-select-option.is-active')
    if (!open || !menu || !option) return
    const top = option.offsetTop
    const bottom = top + option.offsetHeight
    if (top < menu.scrollTop) menu.scrollTop = top
    else if (bottom > menu.scrollTop + menu.clientHeight) {
      menu.scrollTop = bottom - menu.clientHeight
    }
  }, [open, activeIndex])

  const menu =
    open && portalTarget
      ? createPortal(
          <div
            ref={menuRef}
            // Firefox can deliver mouse events without pointerdown. Moving
            // focus to the dialog would dismiss the menu before the click.
            onMouseDown={event => event.preventDefault()}
            className={`cube-select-menu${menuClassName ? ` ${menuClassName}` : ''}`}
          >
            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              aria-activedescendant={
                activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
              }
              className="cube-select-list"
              onPointerLeave={() => {
                // Leaving for the group buttons must not change the group.
                setRestingGroup(group)
                setActiveIndex(-1)
              }}
            >
              {options.map((option, index) => index >= begin && index < end && (
                <div
                  key={option.value}
                  id={`${listboxId}-option-${index}`}
                  role="option"
                  aria-selected={option.value === value}
                  aria-disabled={option.disabled || undefined}
                  className={[
                    'cube-select-option',
                    option.value === value ? 'is-selected' : '',
                    index === activeIndex ? 'is-active' : '',
                    option.disabled ? 'is-disabled' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-testid={
                    testId ? `${testId}-option-${option.value}` : undefined
                  }
                  onPointerDown={(event) => {
                    // Keep focus on the trigger so the menu owns the interaction
                    // and Escape can always restore the same place.
                    event.preventDefault()
                  }}
                  onPointerMove={() => {
                    // Not pointerenter: that also fires when the keyboard
                    // scrolls the list under a resting pointer.
                    if (option.disabled || index === activeIndex) return
                    hoveredRef.current = true
                    setActiveIndex(index)
                  }}
                  onClick={() => choose(index)}
                >
                  <span className="cube-select-option-label">{option.label}</span>
                  <span className="cube-select-check" aria-hidden="true">
                    {option.value === value ? '✓' : ''}
                  </span>
                </div>
              ))}
            </div>
            {groups && compact && (
              <div className="cube-select-pages">
                <button type="button" aria-label="Previous group" tabIndex={-1}
                  onPointerDown={e => e.preventDefault()} onClick={() => changeGroup(-1)}>‹</button>
                <span aria-live="polite">{groups[group]?.label} · {group + 1}/{groups.length}</span>
                <button type="button" aria-label="Next group" tabIndex={-1}
                  onPointerDown={e => e.preventDefault()} onClick={() => changeGroup(1)}>›</button>
              </div>
            )}
          </div>,
          portalTarget,
        )
      : null

  return (
    <>
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        disabled={disabled}
        className={`cube-select${className ? ` ${className}` : ''}`}
        data-testid={testId}
        onClick={() => {
          if (open) close()
          else openMenu(1)
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="cube-select-value">
          {selected ? selected.label : placeholder}
        </span>
        <span className="cube-select-chevron" aria-hidden="true" />
      </button>
      {menu}
    </>
  )
}
