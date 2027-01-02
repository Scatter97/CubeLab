/**
 * A clicked control keeps the keyboard focus, so the next Space would press it
 * again instead of starting the timer. This remembers which controls got the
 * focus from the mouse or a finger. A control reached with Tab is never one of
 * them and keeps its own keys.
 */
const CONTROL = 'button, a[href], select, summary, input, [role="combobox"], [tabindex]:not([tabindex="-1"])'
const POPUP = '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], dialog, [popover], [data-slot="popover-content"]'
const OWNS_SPACE = '[aria-haspopup], [role="combobox"], [data-timer-space-ignore] *'
const TYPED_INPUT = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="button"], [type="submit"], [type="reset"])'

export interface PointerFocus {
  /** The clicked control that still has the focus and may give it up. */
  current: () => HTMLElement | null
  dispose: () => void
}

function hasOpenPopup(control: Element): boolean {
  if (control.getAttribute('aria-expanded') === 'true' && control.matches('[aria-haspopup], [role="combobox"]')) return true
  const popover = control.getAttribute('popovertarget')
  return popover !== null && Boolean(document.getElementById(popover)?.matches(':popover-open'))
}

export function trackPointerFocus(): PointerFocus {
  let clicked = new WeakSet<Element>()
  let usingPointer = false

  const onPointer = (event: Event) => {
    if (!(event.target instanceof Element)) return
    usingPointer = true
    const control = event.target.closest(CONTROL) ?? event.target.closest('label')?.control
    if (control) clicked.add(control)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // Resizing a clicked divider with the arrow keys is keyboard use as well.
    if (event.key.startsWith('Arrow') && event.target instanceof Element && event.target.matches('[role="separator"]')) {
      clicked.delete(event.target)
    }
    if (event.key !== 'Tab') return
    // Moving between the fields of a window says nothing about the page behind it.
    if (event.target instanceof Element && event.target.closest(POPUP)) return
    usingPointer = false
    clicked = new WeakSet()
  }

  window.addEventListener('pointerdown', onPointer, true)
  // Firefox can deliver mouse events without pointerdown.
  window.addEventListener('mousedown', onPointer, true)
  window.addEventListener('keydown', onKeyDown, true)
  return {
    current: () => {
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || active === document.body) return null
      // A window that closes or a button that goes away can hand the focus to a
      // list or a tool control that was not clicked itself.
      if (!clicked.has(active) && !(usingPointer && active.matches(OWNS_SPACE))) return null
      if (active.matches(`${TYPED_INPUT}, textarea, [contenteditable="true"]`)) return null
      // Some controls ask a question that Space must be able to answer.
      if (active.closest(`${POPUP}, [data-timer-space-ignore="always"]`) || hasOpenPopup(active)) return null
      return active
    },
    dispose: () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('mousedown', onPointer, true)
      window.removeEventListener('keydown', onKeyDown, true)
    },
  }
}
