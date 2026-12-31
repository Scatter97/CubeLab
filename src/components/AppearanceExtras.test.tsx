import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../lib/storage'
import { BackgroundPictureSettings } from './BackgroundPictureSettings'
import { CubeColorSettings } from './CubeColorSettings'

const lib = vi.hoisted(() => ({
  shown: null as { url: string; strength: number } | null, listeners: new Set<() => void>(),
  set: vi.fn(), remove: vi.fn(), strength: vi.fn(),
}))
vi.mock('../lib/backgroundPicture', async (load) => ({
  ...await load<typeof import('../lib/backgroundPicture')>(),
  shownPicture: () => lib.shown,
  subscribePicture: (listener: () => void) => { lib.listeners.add(listener); return () => lib.listeners.delete(listener) },
  setBackgroundPicture: lib.set, removeBackgroundPicture: lib.remove, setPictureStrength: lib.strength,
}))
afterEach(cleanup)

it('changes one cube color at a time and resets them together', () => {
  const onChange = vi.fn()
  const standard = DEFAULT_SETTINGS.cubeColors
  const { rerender } = render(<CubeColorSettings colors={standard} onChange={onChange} />)
  expect(screen.getByLabelText('Up')).toHaveValue('#ffffff')
  expect(screen.queryByRole('button', { name: 'Reset cube colors' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Up'), { target: { value: '#222222' } })
  expect(onChange).toHaveBeenLastCalledWith({ ...standard, U: '#222222' })
  rerender(<CubeColorSettings colors={{ ...standard, U: '#222222' }} onChange={onChange} />)
  expect(screen.getByLabelText('Up')).toHaveValue('#222222')
  fireEvent.click(screen.getByRole('button', { name: 'Reset cube colors' }))
  expect(onChange).toHaveBeenLastCalledWith(standard)
})

it('chooses, fades and removes the background picture, and says when a file cannot be used', async () => {
  const { PictureError } = await import('../lib/backgroundPicture')
  render(<BackgroundPictureSettings />)
  const file = new File(['x'], 'cube.png', { type: 'image/png' })
  lib.set.mockRejectedValueOnce(new PictureError('This file could not be opened as a picture.'))
  await act(async () => { fireEvent.change(screen.getByTestId('background-picture-file'), { target: { files: [file] } }) })
  expect(screen.getByRole('alert')).toHaveTextContent('could not be opened')
  await act(async () => { fireEvent.change(screen.getByTestId('background-picture-file'), { target: { files: [file] } }) })
  expect(lib.set).toHaveBeenLastCalledWith(file)
  expect(screen.queryByRole('alert')).toBeNull()

  act(() => { lib.shown = { url: 'blob:x', strength: 40 }; lib.listeners.forEach((listener) => listener()) })
  expect(screen.getByRole('img', { name: 'Current background' })).toHaveAttribute('src', 'blob:x')
  const strength = screen.getByRole('slider', { name: 'Picture strength' })
  fireEvent.keyDown(strength, { key: 'End' })
  expect(lib.strength).toHaveBeenCalledWith(Number(strength.getAttribute('aria-valuemax')))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove background picture' })) })
  expect(lib.remove).toHaveBeenCalledOnce()
})
