import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useSolveUndo } from './useSolveUndo'
import type { Penalty, Solve } from '../types'

const solve = (penalty: Penalty): Solve => ({
  id: 'a', event: '333', rawMs: 10_000, penalty, scramble: 'R', comment: '', createdAt: 1,
})

function setup(setPenalty: (id: string, penalty: Penalty) => boolean | Promise<boolean>) {
  const notify = vi.fn()
  const hook = renderHook(
    ({ sessionId, solves }) => useSolveUndo(sessionId, solves, setPenalty, notify),
    { initialProps: { sessionId: 's1', solves: [solve('none')] } },
  )
  return { hook, notify }
}

it('restores the result a saved change replaced', async () => {
  const setPenalty = vi.fn(async () => true)
  const { hook, notify } = setup(setPenalty)
  await act(async () => { await hook.result.current.setPenaltyWithUndo('a', 'dnf') })
  hook.rerender({ sessionId: 's1', solves: [solve('dnf')] })
  await act(async () => { expect(hook.result.current.undoStack.undo()).toBe(true) })
  expect(setPenalty).toHaveBeenLastCalledWith('a', 'none')
  expect(notify).toHaveBeenCalledWith('Result changed back to OK')
})

it('remembers nothing for a failed, unchanged or unknown result', () => {
  const setPenalty = vi.fn(() => false)
  const { hook } = setup(setPenalty)
  hook.result.current.setPenaltyWithUndo('a', 'dnf')
  setPenalty.mockReturnValue(true)
  hook.result.current.setPenaltyWithUndo('a', 'none')
  hook.result.current.setPenaltyWithUndo('missing', 'dnf')
  expect(hook.result.current.undoStack.undo()).toBe(false)
})

it('leaves a deleted solve alone and starts over in another session', () => {
  const setPenalty = vi.fn(() => true)
  const { hook } = setup(setPenalty)
  hook.result.current.setPenaltyWithUndo('a', 'dnf')
  hook.rerender({ sessionId: 's1', solves: [] })
  hook.result.current.undoStack.undo()
  expect(setPenalty).toHaveBeenCalledOnce()

  hook.rerender({ sessionId: 's1', solves: [solve('none')] })
  hook.result.current.setPenaltyWithUndo('a', '+2')
  hook.rerender({ sessionId: 's2', solves: [] })
  expect(hook.result.current.undoStack.undo()).toBe(false)
})
