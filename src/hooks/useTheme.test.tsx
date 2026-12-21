import { afterEach, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { useTheme } from './useTheme'
import type { AppearanceColors } from '../types'

const DEFAULT_COLORS: AppearanceColors = {
  accent: null,
  background: null,
  timerBackground: null,
  timerText: null,
}

afterEach(() => {
  cleanup()
  const root = document.documentElement
  delete root.dataset.theme
  delete root.dataset.accent
  root.removeAttribute('style')
})

// Menus and dialogs portalled to document.body sit outside the app shell, so
// the chosen accent must be on the document root for them to inherit it.
it('applies the preset accent to the document root', () => {
  const { rerender } = renderHook(
    ({ accent }) => useTheme('dark', DEFAULT_COLORS, accent),
    { initialProps: { accent: 'blue' as const } as { accent: 'blue' | 'amber' } },
  )
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(document.documentElement.dataset.accent).toBe('blue')

  rerender({ accent: 'amber' })
  expect(document.documentElement.dataset.accent).toBe('amber')
})

it('marks a custom accent so preset rules yield to the custom color', () => {
  renderHook(() => useTheme('light', { ...DEFAULT_COLORS, accent: '#cc3366' }, 'violet'))
  const root = document.documentElement
  expect(root.dataset.accent).toBe('custom')
  expect(root.style.getPropertyValue('--accent')).toBe('#cc3366')
})
