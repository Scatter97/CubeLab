import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CrashBoundary } from './CrashBoundary'

function Broken({ error }: { error: unknown }): never {
  throw error
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear() })

it('renders its children while nothing fails', () => {
  render(<CrashBoundary><div>Editable app</div></CrashBoundary>)
  expect(screen.getByText('Editable app')).toBeInTheDocument()
  expect(screen.queryByTestId('crash-screen')).toBeNull()
})

it('replaces a failed view with an explanation and a reload action', () => {
  const onReload = vi.fn()
  render(
    <CrashBoundary onReload={onReload}>
      <div>Editable app</div>
      <Broken error={new TypeError('bad chart')} />
    </CrashBoundary>,
  )
  expect(screen.queryByText('Editable app')).toBeNull()
  expect(screen.getByRole('heading', { name: 'CubeLab stopped working' })).toHaveFocus()
  expect(screen.getByText(/Your saved solves are kept in this browser/)).toBeInTheDocument()
  expect(screen.getByText('TypeError: bad chart')).toBeInTheDocument()
  expect(onReload).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Reload CubeLab' }))
  expect(onReload).toHaveBeenCalledOnce()
})

it.each([null, undefined, Object.create(null)])('handles a thrown value that is not an error', (error) => {
  render(<CrashBoundary><Broken error={error} /></CrashBoundary>)
  expect(screen.getByTestId('crash-screen')).toBeInTheDocument()
  expect(screen.getByText('Unknown error')).toBeInTheDocument()
})

it('never writes to or clears stored data', () => {
  localStorage.setItem('cubelab:sessions:v1', 'saved bytes')
  const writes = (['setItem', 'removeItem', 'clear'] as const)
    .map((method) => vi.spyOn(Storage.prototype, method))
  const open = vi.fn()
  const deleteDatabase = vi.fn()
  vi.stubGlobal('indexedDB', { open, deleteDatabase })
  try {
    render(
      <CrashBoundary onReload={() => {}}><Broken error={new Error('failed')} /></CrashBoundary>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reload CubeLab' }))
    for (const write of writes) expect(write).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
    expect(deleteDatabase).not.toHaveBeenCalled()
    expect(localStorage.getItem('cubelab:sessions:v1')).toBe('saved bytes')
  } finally {
    vi.unstubAllGlobals()
  }
})
