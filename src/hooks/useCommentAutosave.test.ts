import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Solve } from '../types'
import { COMMENT_AUTOSAVE_DELAY_MS, useCommentAutosave } from './useCommentAutosave'

const solve: Solve = {
  id: 'a', event: '333', rawMs: 12_340, penalty: 'none', scramble: 'R U', comment: '', createdAt: 100,
}

function setup(save: (id: string, comment: string) => boolean | Promise<boolean>) {
  const notify = vi.fn()
  const view = renderHook(
    ({ comment }) => useCommentAutosave({ ...solve, comment }, save, notify),
    { initialProps: { comment: '' } },
  )
  return { ...view, notify, type: (value: string) => act(() => view.result.current.setDraft(value)) }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('writes once after a pause in typing and keeps the typed spacing', () => {
  const save = vi.fn().mockReturnValue(true)
  const { result, rerender, type } = setup(save)
  type('Good')
  act(() => vi.advanceTimersByTime(COMMENT_AUTOSAVE_DELAY_MS - 1))
  type('Good ')
  act(() => vi.advanceTimersByTime(COMMENT_AUTOSAVE_DELAY_MS))
  expect(save).toHaveBeenCalledExactlyOnceWith('a', 'Good')
  rerender({ comment: 'Good' })
  expect(result.current.draft).toBe('Good ')
  act(() => { void result.current.flush() })
  expect(save).toHaveBeenCalledOnce()
})

it('keeps newer typing while an earlier save is still running', async () => {
  const finish: ((ok: boolean) => void)[] = []
  const save = vi.fn(() => new Promise<boolean>((resolve) => { finish.push(resolve) }))
  const { result, rerender, type } = setup(save)
  type('a')
  act(() => vi.advanceTimersByTime(COMMENT_AUTOSAVE_DELAY_MS))
  type('')
  rerender({ comment: 'a' })
  await act(async () => finish[0]!(true))
  expect(result.current.draft).toBe('')
  act(() => vi.advanceTimersByTime(COMMENT_AUTOSAVE_DELAY_MS))
  expect(save).toHaveBeenLastCalledWith('a', '')
})

it('adopts an outside edit only when there is no draft', () => {
  const { result, rerender, type } = setup(vi.fn().mockReturnValue(true))
  rerender({ comment: 'Other tab' })
  expect(result.current.draft).toBe('Other tab')
  type('Mine')
  rerender({ comment: 'Other tab again' })
  expect(result.current.draft).toBe('Mine')
})

it('saves when the page is hidden or unmounted and reports a late failure', async () => {
  const save = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false)
  const { unmount, notify, type } = setup(save)
  type('Hidden')
  await act(async () => { window.dispatchEvent(new Event('pagehide')) })
  expect(save).toHaveBeenLastCalledWith('a', 'Hidden')
  type('Closed')
  unmount()
  await act(async () => {})
  expect(save).toHaveBeenLastCalledWith('a', 'Closed')
  expect(notify).toHaveBeenCalledExactlyOnceWith('Could not save solve comment')
})
