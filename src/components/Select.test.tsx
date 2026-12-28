import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Select } from './Select'

const options = [
  { value: 'alpha', label: 'Alpha' },
  { value: 'beta', label: 'Beta' },
  { value: 'gamma', label: 'Gamma' },
]

function Harness({ disabled = false }: { disabled?: boolean }) {
  const [value, setValue] = useState('alpha')
  return (
    <Select
      value={value}
      options={options}
      onChange={setValue}
      ariaLabel="Test selection"
      testId="test-select"
      disabled={disabled}
    />
  )
}

afterEach(cleanup)

describe('Select', () => {
  it('opens with the keyboard and selects with arrows and Enter', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('test-select')
    expect(trigger).toHaveTextContent('Alpha')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.getByRole('listbox', { name: 'Test selection' })).toBeVisible()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    fireEvent.keyDown(trigger, { key: 'Enter' })
    expect(trigger).toHaveTextContent('Beta')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('supports type-ahead, Escape and pointer selection', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('test-select')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'g' })
    expect(screen.getByRole('listbox', { name: 'Test selection' })).toBeVisible()
    fireEvent.keyDown(trigger, { key: 'Enter' })
    expect(trigger).toHaveTextContent('Gamma')

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(trigger).toHaveFocus()

    fireEvent.click(trigger)
    fireEvent.click(screen.getByTestId('test-select-option-alpha'))
    expect(trigger).toHaveTextContent('Alpha')
    expect(trigger).toHaveFocus()
  })

  it('closes on outside pointer presses and does not open while disabled', () => {
    const { rerender } = render(<Harness />)
    const trigger = screen.getByTestId('test-select')
    fireEvent.click(trigger)
    expect(screen.getByRole('listbox')).toBeVisible()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()

    rerender(<Harness disabled />)
    const disabled = screen.getByTestId('test-select')
    fireEvent.click(disabled)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(disabled).toBeDisabled()
  })
})

it('pages compact lists and keeps type-ahead and End available across groups', () => {
  const width = window.innerWidth
  window.innerWidth = 390
  try {
    const onChange = (value: string) => expect(value).toBe('gamma')
    render(<Select value="alpha" options={options} onChange={onChange} testId="compact"
      groups={[{ first: 'alpha', label: 'A' }, { first: 'gamma', label: 'G' }]} />)
    const trigger = screen.getByTestId('compact')
    fireEvent.click(trigger)
    expect(screen.getAllByRole('option')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Next group' }))
    expect(screen.getByRole('option')).toHaveTextContent('Gamma')
    fireEvent.keyDown(trigger, { key: 'b' })
    expect(screen.getAllByRole('option')).toHaveLength(2)
    fireEvent.keyDown(trigger, { key: 'End' })
    fireEvent.keyDown(trigger, { key: 'Enter' })
    expect(screen.queryByRole('listbox')).toBeNull()
  } finally {
    window.innerWidth = width
  }
})

it('keeps the visible group when the pointer leaves the options', () => {
  const width = window.innerWidth
  window.innerWidth = 390
  try {
    render(<Select value="alpha" options={options} onChange={() => {}} testId="compact"
      groups={[{ first: 'alpha', label: 'A' }, { first: 'beta', label: 'B' }, { first: 'gamma', label: 'G' }]} />)
    fireEvent.click(screen.getByTestId('compact'))
    fireEvent.click(screen.getByRole('button', { name: 'Next group' }))
    fireEvent.pointerMove(screen.getByRole('option', { name: 'Beta' }))
    fireEvent.pointerLeave(screen.getByRole('listbox'))
    expect(screen.getByRole('option')).toHaveTextContent('Beta')
    fireEvent.click(screen.getByRole('button', { name: 'Next group' }))
    expect(screen.getByRole('option')).toHaveTextContent('Gamma')
  } finally {
    window.innerWidth = width
  }
})

it('keeps the trigger focused on a mouse-only press before the option click', () => {
  render(<Harness />)
  const trigger = screen.getByTestId('test-select')
  trigger.focus()
  fireEvent.click(trigger)
  const option = screen.getByTestId('test-select-option-beta')
  expect(fireEvent.mouseDown(option)).toBe(false)
  fireEvent.click(option)
  expect(trigger).toHaveTextContent('Beta')
})
