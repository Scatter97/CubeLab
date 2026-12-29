import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useScrambleSeed } from '../hooks/useScrambleSeed'
import { loadStoredSeed, SEED_STORAGE_KEY, SEED_VERSION } from '../lib/scrambleSeed'
import type { PuzzleEvent } from '../types'
import { SeededScramblesTool } from './SeededScramblesTool'

function Tool(props: { event?: PuzzleEvent; cubeSize?: number; number?: number | null; disabled?: boolean }) {
  return <SeededScramblesTool seed={useScrambleSeed()} event="333" number={null} disabled={false} {...props} />
}

const seed = () => screen.getByRole('textbox', { name: 'Seed' })
const start = () => screen.getByRole('spinbutton', { name: /^Start at/ })
const button = (name: string) => screen.getByRole('button', { name })
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })

beforeEach(() => localStorage.clear())
afterEach(cleanup)

it('starts and stops in place, and moves focus off the fields', () => {
  render(<Tool />)
  type(seed(), 'Friday')
  type(start(), '5')
  seed().focus()
  fireEvent.click(button('Start'))
  expect(loadStoredSeed()).toEqual({ version: SEED_VERSION, seed: 'friday', positions: { '333': 5 } })
  expect(seed()).toHaveValue(`friday.${SEED_VERSION}`)
  expect(start()).toHaveValue(5)
  expect(button('Restart')).toHaveFocus()
  button('Stop').focus()
  fireEvent.click(button('Stop'))
  expect(loadStoredSeed()).toBeNull()
  expect(seed()).toHaveValue('')
  expect(start()).toHaveValue(1)
  expect(button('Start')).toHaveFocus()
  expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
})

it('follows the scramble number, event and cube size without replacing typed text', () => {
  const { rerender } = render(<Tool number={3} />)
  expect(start()).toHaveValue(3)
  rerender(<Tool number={4} />)
  expect(start()).toHaveValue(4)
  type(start(), '20')
  type(seed(), 'fri')
  rerender(<Tool number={5} />)
  expect(start()).toHaveValue(20)
  expect(seed()).toHaveValue('fri')

  rerender(<Tool event="cubennn" cubeSize={12} number={7} />)
  expect(start()).toHaveValue(7)
  expect(seed()).toHaveValue('fri')
  type(start(), '30')
  rerender(<Tool event="cubennn" cubeSize={13} number={2} />)
  expect(start()).toHaveValue(2)

  type(start(), '')
  expect(start()).toHaveValue(null)
  fireEvent.blur(start())
  expect(start()).toHaveValue(2)
})

it('offers the saved place while an entered scramble has no number', () => {
  localStorage.setItem(SEED_STORAGE_KEY, JSON.stringify({ version: SEED_VERSION, seed: 'friday', positions: { '333': 9 } }))
  render(<Tool />)
  expect(start()).toHaveValue(9)
})

it('keeps the text and explains a code it cannot use', () => {
  render(<Tool />)
  type(seed(), `friday.${SEED_VERSION + 1}`)
  fireEvent.click(button('Start'))
  expect(screen.getByRole('alert')).toHaveTextContent('newer CubeLab')
  expect(seed()).toHaveValue(`friday.${SEED_VERSION + 1}`)
  type(seed(), 'friday')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('cannot start or stop during a solve or for an event without scrambles', () => {
  localStorage.setItem(SEED_STORAGE_KEY, JSON.stringify({ version: SEED_VERSION, seed: 'friday', positions: {} }))
  const { rerender } = render(<Tool disabled />)
  const locked = () => [seed(), start(), button('Stop'), button('Copy'), button('Restart')]
  for (const control of locked()) expect(control).toBeDisabled()
  rerender(<Tool event="misc" />)
  for (const control of locked()) expect(control).toBeDisabled()
  expect(screen.getByText('MISC has no scrambles.')).toBeVisible()
  rerender(<Tool />)
  for (const control of locked()) expect(control).toBeEnabled()
})
