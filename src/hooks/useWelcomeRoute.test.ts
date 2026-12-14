import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { useWelcomeRoute } from './useWelcomeRoute'

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/')
})

it('shows first-run setup at /welcome and leaves no extra Back entry', () => {
  history.replaceState({ key: 1 }, '', '/?source=club#setup')
  const length = history.length
  const { rerender } = renderHook((active: boolean) => useWelcomeRoute(active), {
    initialProps: true,
  })
  expect(location.pathname).toBe('/welcome')
  rerender(false)
  expect(location.pathname).toBe('/')
  expect(location.search + location.hash).toBe('?source=club#setup')
  expect(history.state).toEqual({ key: 1 })
  expect(history.length).toBe(length)
})

it.each(['/welcome', '/welcome/'])('returns existing users from %s to the timer', path => {
  history.replaceState(null, '', path)
  renderHook(() => useWelcomeRoute(false))
  expect(location.pathname).toBe('/')
})

it('leaves unrelated paths alone', () => {
  history.replaceState(null, '', '/other')
  renderHook(() => useWelcomeRoute(true))
  expect(location.pathname).toBe('/other')
})
