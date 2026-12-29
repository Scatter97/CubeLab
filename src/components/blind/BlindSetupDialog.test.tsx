import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { BLIND_METHODS, blindSetupFor, parseBlindSetup, STANDARD_LETTERS } from '../../lib/blind/setup'
import type { BlindSetup } from '../../types'
import BlindSetupDialog from './BlindSetupDialog'

// The first render of a whole screen can take over five seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value(this: HTMLDialogElement) {
      // Safari never focuses the button that opened the dialog, so the focus has nowhere to go back to.
      this.removeAttribute('open')
    },
  })
})

let saved: BlindSetup | null
const onClose = vi.fn()

function Harness({ start = blindSetupFor(BLIND_METHODS[0]!) }: { start?: BlindSetup | null }) {
  const [setup, setSetup] = useState(start)
  return <BlindSetupDialog setup={setup} onClose={onClose} onChange={(next) => {
    // Everything the window saves has to survive a reload as it is.
    expect(parseBlindSetup(JSON.parse(JSON.stringify(next)))).toEqual(next)
    saved = next
    setSetup(next)
  }} />
}

// By test id: looking up roles among the window's 60 fields is slow.
const choose = (testId: string, option: string) => {
  fireEvent.click(screen.getByTestId(testId))
  fireEvent.click(screen.getByTestId(`${testId}-option-${option}`))
}
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })

beforeEach(() => {
  saved = null
  onClose.mockClear()
})
afterEach(cleanup)

it('sets the buffers by method or one at a time', () => {
  render(<Harness />)
  choose('blind-method', 'threeStyle')
  expect(saved!.buffers).toEqual(BLIND_METHODS[2]!.buffers)
  choose('blind-buffer-edges', '20')
  expect(saved!.buffers.edges).toBe(20)
  expect(screen.getByTestId('blind-method')).toHaveTextContent('Own buffers')
  expect(screen.getByTestId('blind-buffer-edges')).toHaveTextContent('DF (U)')
})

it('offers only the fronts a cube can have', () => {
  render(<Harness />)
  choose('blind-top', 'F')
  expect(saved).toMatchObject({ top: 'F' })
  expect(['U', 'D', 'L', 'R']).toContain(saved!.front)
  fireEvent.click(screen.getByTestId('blind-front'))
  expect(screen.getAllByTestId(/^blind-front-option-/).map((option) => option.textContent!.replace('✓', '')).sort())
    .toEqual(['Orange', 'Red', 'White', 'Yellow'])
})

it('saves letters only when all 24 are different', () => {
  render(<Harness />)
  type('UBL', 'z')
  expect(saved!.letters.corners).toBe(`Z${STANDARD_LETTERS.slice(1)}`)
  expect(saved!.letters.edges).toBe(STANDARD_LETTERS)
  type('UBR', 'c')
  expect(screen.getByText(/C is used twice\. Not saved yet\./)).toBeInTheDocument()
  expect(saved!.letters.corners[1]).toBe('B')
  type('UFR', 'b')
  expect(saved!.letters.corners).toBe(`ZCB${STANDARD_LETTERS.slice(3)}`)
  fireEvent.click(screen.getByText('Use for every piece'))
  expect(new Set(Object.values(saved!.letters))).toEqual(new Set([`ZCB${STANDARD_LETTERS.slice(3)}`]))
  fireEvent.click(screen.getByText('Reset to Speffz'))
  expect(saved!.letters.corners).toBe(STANDARD_LETTERS)
})

it('takes a letter typed on either side of the old one', () => {
  render(<Harness />)
  type('UBL', 'zA')
  expect(saved!.letters.corners[0]).toBe('Z')
  type('UBL', 'Za')
  expect(saved!.letters.corners[0]).toBe('A')
  saved = null
  type('UBL', 'aA')
  expect(saved).toMatchObject({ letters: { corners: STANDARD_LETTERS } })
})

it('keeps letters that cannot be saved yet when another piece type is shown, and asks before closing', () => {
  render(<Harness />)
  type('UBR', 'q')
  choose('blind-letter-piece', 'edges')
  expect(screen.queryByText(/Not saved yet/)).toBeNull()
  fireEvent.click(screen.getByTitle('Close'))
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByText('Q is used twice. Not saved yet. Close again to keep your old letters.')).toBeInTheDocument()
  expect(screen.getByLabelText('UBR')).toHaveFocus()
  expect(screen.getByLabelText('UBR')).toHaveValue('Q')
  // Changing a letter asks again.
  type('UBR', 'r')
  fireEvent.click(screen.getByTitle('Close'))
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTitle('Close'))
  expect(onClose).toHaveBeenCalled()
  expect(saved).toBeNull()
})

it('saves the word being typed when Escape closes the window', () => {
  render(<Harness />)
  const word = screen.getByLabelText('Word for AB')
  word.focus()
  fireEvent.change(word, { target: { value: 'Mine' } })
  fireEvent(screen.getByTestId('blind-setup-dialog'), new Event('cancel', { cancelable: true }))
  expect(onClose).toHaveBeenCalled()
  expect(saved!.words).toEqual({ AB: 'Mine' })
})

it('keeps an own word until it is cleared', () => {
  render(<Harness />)
  choose('blind-word-letter', 'C')
  const word = screen.getByLabelText('Word for CT')
  expect(word).toHaveAttribute('placeholder', 'Cat')
  fireEvent.change(word, { target: { value: ' Cart ' } })
  expect(saved).toBeNull()
  fireEvent.blur(word)
  expect(saved!.words).toEqual({ CT: 'Cart' })
  fireEvent.change(word, { target: { value: '' } })
  fireEvent.keyDown(word, { key: 'Enter' })
  expect(saved!.words).toEqual({})
})
