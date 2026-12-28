import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StartupShell } from './StartupShell'
import { DEFAULT_SETTINGS } from '../lib/storage'
import type { StartupShellHint } from '../lib/startupShell'

const hint = (overrides: Partial<StartupShellHint['settings']> = {}): StartupShellHint => ({
  settings: { ...DEFAULT_SETTINGS, ...overrides },
  sessionName: 'Main practice',
  event: '333',
  inspectionEnabled: false,
  showTimerDecimalSmall: false,
  scrambleAlignment: 'center',
})

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-theme')
})

it.each(['separate', 'merged', 'cstimer'] as const)('draws the %s timer layout inert, with no test hooks or ids', (timerLayout) => {
  const { container } = render(<StartupShell hint={hint({ timerLayout })} />)
  const root = screen.getByTestId('startup-shell')
  expect(root).toHaveAttribute('inert')
  expect(root).toHaveAttribute('aria-hidden', 'true')
  expect(root.querySelectorAll('[data-testid], [id]')).toHaveLength(0)
  // The cached session name and a locked clock are visible; no scramble or solves are.
  expect(root).toHaveTextContent('Main practice')
  expect(root).toHaveTextContent('0.00')
  expect(root.querySelector('.scramble-text')).toBeNull()
  expect(root.querySelector('.session-picker-panel')).toBeNull()
  // Only the status message outside the inert copy is announced.
  expect(screen.getByRole('status')).toHaveTextContent('Loading your solves…')
  const outside = [...container.querySelectorAll('[role="status"]')].filter(node => !root.contains(node))
  expect(outside).toHaveLength(1)
})

it('draws the phases of a phased session in place of the typed entry', () => {
  const base = hint({})
  const draw = (phases?: string[]) => render(<StartupShell
    hint={{ ...base, settings: { ...base.settings, solveEntryMode: 'typing' }, phases }} />)
  draw(['Memo', 'Execution'])
  const root = screen.getByTestId('startup-shell')
  expect(root.querySelector('.phase-strip')).toHaveTextContent('Memo–')
  expect(root.querySelector('.timer-surface')).not.toBeNull()
  expect(root.querySelectorAll('[data-testid], [id]')).toHaveLength(0)
  cleanup()
  draw()
  expect(screen.getByTestId('startup-shell').querySelector('.phase-strip')).toBeNull()
})
