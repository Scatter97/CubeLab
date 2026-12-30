import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { generateScramble } from '../lib/scramble'

const copyText = vi.hoisted(() => vi.fn())
vi.mock('../lib/clipboard', () => ({ copyText }))
vi.mock('../lib/scramble', async (load) => ({ ...await load<typeof import('../lib/scramble')>(), generateScramble: vi.fn() }))

const props = { event: '333' as const, disabled: false, onNotify: vi.fn() }
const make = vi.mocked(generateScramble)
let ScrambleSheetTool: typeof import('./ScrambleSheetTool')['ScrambleSheetTool']

/** Each request waits until the test answers it. */
let answers: { resolve: (scramble: string) => void; reject: (error: Error) => void; signal: AbortSignal }[]
const answer = (text: string) => act(async () => answers.at(-1)!.resolve(text))

beforeEach(async () => {
  answers = []
  props.onNotify.mockClear()
  make.mockReset().mockImplementation((_, options) => new Promise((resolve, reject) => {
    answers.push({ resolve, reject, signal: options!.signal! })
  }))
  vi.resetModules()
  ScrambleSheetTool = (await import('./ScrambleSheetTool')).ScrambleSheetTool
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const start = (count: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Number of scrambles' }), { target: { value: count } })
  fireEvent.click(screen.getByRole('button', { name: 'Make' }))
}
const status = () => screen.getByRole('status').textContent

it('makes the scrambles one at a time, then copies them as a numbered list', async () => {
  copyText.mockResolvedValue(true)
  render(<ScrambleSheetTool {...props} />)
  start('2')
  expect(make).toHaveBeenCalledOnce()
  expect(status()).toBe('Made 0 of 2')
  await answer('R U')
  expect(status()).toBe('Made 1 of 2')
  await answer('F D')
  expect(status()).toBe('2 3×3 scrambles')
  expect(make).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
  expect(copyText).toHaveBeenCalledWith('1. R U\n2. F D')
  await waitFor(() => expect(props.onNotify).toHaveBeenCalledWith('2 scrambles copied'))
})

it('pauses during a solve and carries on after it', async () => {
  const { rerender } = render(<ScrambleSheetTool {...props} />)
  start('2')
  await answer('R U')
  rerender(<ScrambleSheetTool {...props} disabled />)
  expect(answers.at(-1)!.signal.aborted).toBe(true)
  expect(status()).toBe('Paused at 1 of 2')
  const asked = make.mock.calls.length
  rerender(<ScrambleSheetTool {...props} />)
  expect(make).toHaveBeenCalledTimes(asked + 1)
  await answer('F D')
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['R U', 'F D'])
})

it('keeps what it made when stopped, when a scramble fails and when the panel closes', async () => {
  const { unmount } = render(<ScrambleSheetTool {...props} />)
  start('5')
  await answer('R U')
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
  expect(status()).toBe('1 3×3 scrambles')
  unmount()
  render(<ScrambleSheetTool {...props} />)
  expect(screen.getByRole('listitem')).toHaveTextContent('R U')
  start('3')
  await answer('L D')
  await act(async () => answers.at(-1)!.reject(new Error('worker')))
  expect(status()).toBe('Could not make more scrambles. 1 of 3 are ready.')
  expect(screen.getByRole('button', { name: 'Copy' })).toBeEnabled()
})

it('refuses a count outside the range and an event without scrambles', () => {
  const { unmount } = render(<ScrambleSheetTool {...props} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'Number of scrambles' }), { target: { value: '1001' } })
  expect(status()).toBe('Enter a number from 1 to 1000.')
  expect(screen.getByRole('button', { name: 'Make' })).toBeDisabled()
  unmount()
  render(<ScrambleSheetTool {...props} event="misc" />)
  expect(screen.queryByRole('option', { name: /MISC/ })).toBeNull()
  expect(screen.getByRole('button', { name: 'Make' })).toBeDisabled()
})

it('marks the page while it prints', async () => {
  const print = vi.fn(() => expect(document.documentElement.dataset.printing).toBe('scramble-sheet'))
  vi.stubGlobal('print', print)
  render(<ScrambleSheetTool {...props} />)
  start('1')
  await answer('R U')
  fireEvent.click(screen.getByRole('button', { name: 'Print' }))
  expect(print).toHaveBeenCalledOnce()
  expect(document.querySelector('.scramble-sheet-print')).toHaveTextContent('3×3 scrambles')
  window.dispatchEvent(new Event('afterprint'))
  expect(document.documentElement.dataset.printing).toBeUndefined()
  vi.unstubAllGlobals()
})
