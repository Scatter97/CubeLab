export const OPEN_POPUP_SELECTOR =
  '[role="menu"], [role="listbox"], [role="dialog"], [data-slot="popover-content"]'

export function isTextEntryTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, textarea, [contenteditable="true"]') !== null
  )
}

/**
 * Disclosure summaries and custom combobox/listbox controls use Space to
 * activate their own UI, so they must not start or stop the timer. Native
 * selects, buttons and switches keep the established Space-for-timing boundary
 * because Enter/arrows still operate them and existing timer flows rely on a
 * focused session select not blocking timing. A control that was clicked rather
 * than reached with Tab gives Space back first; see `pointerFocus.ts`.
 */
export function isSpaceControlTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      'summary, [role="combobox"], [role="listbox"], [role="option"], [data-timer-space-ignore]',
    ) !== null
  )
}

export function isModifierKey(key: string): boolean {
  return (
    key === 'Shift' ||
    key === 'Control' ||
    key === 'Alt' ||
    key === 'Meta' ||
    key === 'CapsLock' ||
    key === 'NumLock' ||
    key === 'ScrollLock'
  )
}
