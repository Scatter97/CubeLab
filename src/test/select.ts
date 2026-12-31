import { act, fireEvent, screen } from '@testing-library/react'

/** Opens a themed select, event picker or Function menu. */
export function openSelect(trigger: HTMLElement) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
  fireEvent.click(trigger)
}

/** Picks an option of a themed select by its visible name. jsdom hides native popovers, so hidden ones count. */
export function chooseOption(trigger: HTMLElement, name: string | RegExp) {
  openSelect(trigger)
  fireEvent.click(screen.getByRole('option', { name, hidden: true }))
}

/** Presses outside an open popover. Radix starts to watch for that on the next task. */
export async function pressOutside() {
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  await settle()
  fireEvent.pointerDown(document.body, { button: 0, pointerType: 'mouse' })
  fireEvent.pointerUp(document.body, { button: 0, pointerType: 'mouse' })
  fireEvent.click(document.body)
  await settle()
}
