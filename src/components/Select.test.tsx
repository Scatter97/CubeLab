import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { chooseOption, openSelect, pressOutside } from '../test/select'
import { Select } from './Select'

const options = [
  { value: 'alpha', label: 'Alpha' },
  { value: 'beta', label: 'Beta' },
  { value: 'gamma', label: 'Gamma' },
]

function Harness({ disabled = false, grouped = false }: { disabled?: boolean; grouped?: boolean }) {
  const [value, setValue] = useState('alpha')
  return (
    <Select
      value={value}
      options={options}
      groups={grouped ? [{ first: 'alpha', label: 'First' }, { first: 'gamma', label: 'Last' }] : undefined}
      onChange={setValue}
      ariaLabel="Test selection"
      testId="test-select"
      disabled={disabled}
    />
  )
}

afterEach(cleanup)

describe('Select', () => {
  it('opens with the keyboard and selects with arrows and Enter', async () => {
    render(<Harness />)
    const trigger = screen.getByTestId('test-select')
    expect(trigger).toHaveTextContent('Alpha')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const alpha = screen.getByTestId('test-select-option-alpha')
    await waitFor(() => expect(alpha).toHaveFocus())
    fireEvent.keyDown(alpha, { key: 'ArrowDown' })
    const beta = screen.getByTestId('test-select-option-beta')
    await waitFor(() => expect(beta).toHaveFocus())
    fireEvent.keyDown(beta, { key: 'Enter' })
    expect(trigger).toHaveTextContent('Beta')
    expect(screen.queryByRole('listbox')).toBeNull()
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('supports type-ahead, Escape and pointer selection', async () => {
    render(<Harness />)
    const trigger = screen.getByTestId('test-select')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'g' })
    expect(trigger).toHaveTextContent('Gamma')

    openSelect(trigger)
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    await waitFor(() => expect(trigger).toHaveFocus())

    chooseOption(trigger, 'Alpha')
    expect(trigger).toHaveTextContent('Alpha')
  })

  it('does not open while disabled', () => {
    render(<Harness disabled />)
    const trigger = screen.getByTestId('test-select')
    openSelect(trigger)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(trigger).toBeDisabled()
  })
})

describe('Select with groups', () => {
  it('shows every group with a search box and restores focus after a choice', () => {
    render(<Harness grouped />)
    const trigger = screen.getByTestId('test-select')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.getByText('First')).toBeVisible()
    expect(screen.getByText('Last')).toBeVisible()
    expect(screen.getAllByRole('option')).toHaveLength(3)

    fireEvent.change(screen.getByPlaceholderText('Search events…'), { target: { value: 'gam' } })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.click(screen.getByTestId('test-select-option-gamma'))
    expect(trigger).toHaveTextContent('Gamma')
    expect(trigger).toHaveFocus()
  })

  it('closes on Escape and outside presses, and stays closed while disabled', async () => {
    const view = render(<Harness grouped />)
    const trigger = screen.getByTestId('test-select')
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByPlaceholderText('Search events…'), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()

    fireEvent.click(trigger)
    await pressOutside()
    expect(screen.queryByRole('listbox')).toBeNull()

    view.rerender(<Harness grouped disabled />)
    fireEvent.click(trigger)
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
