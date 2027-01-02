import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AlgHelperTool } from './AlgHelperTool'

const box = () => screen.getByRole('textbox', { name: 'Algorithms for this session' })
afterEach(cleanup)

it('keeps Enter for new lines, and saves and leaves the box on Escape', () => {
  const onSave = vi.fn()
  render(<AlgHelperTool sessionId="a" text="" onSave={onSave} />)
  box().focus()
  fireEvent.change(box(), { target: { value: "T: R U R'\nSune" } })
  expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(true)
  expect(box()).toHaveFocus()
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.keyDown(box(), { key: 'Escape' })
  expect(box()).not.toHaveFocus()
  expect(onSave.mock.calls).toEqual([['a', "T: R U R'\nSune"]])
})

it('saves half-typed text to its own session when another one opens', () => {
  const onSave = vi.fn()
  const { rerender } = render(<AlgHelperTool key="a" sessionId="a" text="" onSave={onSave} />)
  fireEvent.change(box(), { target: { value: 'mine' } })
  rerender(<AlgHelperTool key="b" sessionId="b" text="theirs" onSave={onSave} />)
  expect(onSave.mock.calls).toEqual([['a', 'mine']])
  expect(box()).toHaveValue('theirs')
})

it('gives up the keyboard during a solve and keeps the text readable', () => {
  const { rerender } = render(<AlgHelperTool sessionId="a" text="R U" />)
  box().focus()
  rerender(<AlgHelperTool sessionId="a" text="R U" disabled />)
  expect(box()).toBeDisabled()
  expect(screen.getByTestId('alg-helper-sheet')).toHaveTextContent('R U')
  rerender(<AlgHelperTool sessionId="a" text="" />)
  expect(screen.queryByTestId('alg-helper-sheet')).toBeNull()
})
