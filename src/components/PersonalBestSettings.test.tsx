import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../lib/settingsDefinitions'
import type { Settings } from '../types'
import { PersonalBestSettings } from './PersonalBestSettings'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Renders the section with settings that really change. */
function open(initial: Partial<Settings> = {}) {
  const onChange = vi.fn()
  function Host() {
    const [settings, setSettings] = useState({ ...DEFAULT_SETTINGS, ...initial })
    return <PersonalBestSettings pbCard={settings.pbCard} pbCelebration={settings.pbCelebration}
      onChange={next => { onChange(next); setSettings(current => ({ ...current, ...next })) }} />
  }
  render(<Host />)
  return onChange
}

const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name })
const checked = (label: string) =>
  [label, `${label}: single`, `${label}: ao5`, `${label}: ao12`].map(name => box(name).checked)

it('starts with both on for every kind, and changes one kind of one of them', () => {
  const onChange = open()
  expect(checked('PB card message')).toEqual([true, true, true, true])
  expect(checked('PB celebration')).toEqual([true, true, true, true])
  fireEvent.click(box('PB celebration: ao5'))
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ pbCelebration: { enabled: true, single: true, ao5: false, ao12: true } })
  expect(checked('PB celebration')).toEqual([true, true, false, true])
  expect(checked('PB card message')).toEqual([true, true, true, true])
})

it('remembers the kinds while it is off', () => {
  const onChange = open({ pbCard: { enabled: true, single: true, ao5: false, ao12: true } })
  fireEvent.click(box('PB card message'))
  expect(onChange).toHaveBeenLastCalledWith({ pbCard: { enabled: false, single: true, ao5: false, ao12: true } })
  expect(checked('PB card message')).toEqual([false, false, false, false])
  fireEvent.click(box('PB card message'))
  expect(checked('PB card message')).toEqual([true, true, false, true])
})

it('is switched on by one kind, with only that kind', () => {
  open({ pbCelebration: { enabled: false, single: true, ao5: true, ao12: true } })
  fireEvent.click(box('PB celebration: ao12'))
  expect(checked('PB celebration')).toEqual([true, false, false, true])
})

it('is switched off by its last kind, which the switch brings back', () => {
  open({ pbCelebration: { enabled: true, single: false, ao5: true, ao12: false } })
  fireEvent.click(box('PB celebration: ao5'))
  expect(checked('PB celebration')).toEqual([false, false, false, false])
  fireEvent.click(box('PB celebration'))
  expect(checked('PB celebration')).toEqual([true, false, true, false])
})

it('has no preview where the device asks for less motion, and says why', () => {
  open()
  expect(screen.getByRole('button', { name: 'Preview' })).toBeVisible()
  cleanup()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
  open()
  expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull()
  expect(screen.getByText(/asks for less motion/)).toBeVisible()
})
