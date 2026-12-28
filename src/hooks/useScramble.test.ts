import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  SCRAMBLE_GENERATION_TIMEOUT_MS,
  useScramble,
} from './useScramble'
import { generateScramble } from '../lib/scramble'

const TIMEOUT_MESSAGE = 'Scramble generation timed out.'

const mocks = vi.hoisted(() => ({ TIMEOUT_MESSAGE: 'Scramble generation timed out.' }))

vi.mock('../lib/scramble', () => ({
  generateScramble: vi.fn(),
  SCRAMBLE_TIMEOUT_MESSAGE: mocks.TIMEOUT_MESSAGE,
  DEFAULT_SCRAMBLE_TIMEOUT_MS: 20_000,
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function timeoutAfter(
  options: { timeoutMs?: number; signal?: AbortSignal } | undefined,
  stale?: Promise<string>,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error(TIMEOUT_MESSAGE)),
      options?.timeoutMs,
    )
    const abort = () => {
      window.clearTimeout(timer)
      reject(new Error('Scramble generation was cancelled.'))
    }
    options?.signal?.addEventListener('abort', abort, { once: true })
    stale?.then(resolve)
  })
}

async function flushPromises() {
  for (let index = 0; index < 10; index += 1) await Promise.resolve()
}

it('suspends ordinary event generation outside Timer and resumes its existing queue', async () => {
  vi.mocked(generateScramble).mockResolvedValue("R U R' U'")
  const { result, rerender } = renderHook(({enabled}) => useScramble('333',enabled), {initialProps:{enabled:false}})
  expect(generateScramble).not.toHaveBeenCalled()
  act(() => rerender({enabled:true}))
  await waitFor(() => expect(result.current.scramble).not.toBeNull())
  expect(generateScramble).toHaveBeenCalledTimes(2)
  act(() => rerender({enabled:false}))
  act(() => rerender({enabled:true}))
  await waitFor(() => expect(result.current.isLoading).toBe(false))
  expect(generateScramble).toHaveBeenCalledTimes(2)
})

it('times out a stalled initial request, retries successfully, and ignores the stale result', async () => {
  vi.useFakeTimers()
  const stalled = deferred<string>()
  vi.mocked(generateScramble)
    .mockImplementationOnce((_event, options) =>
      timeoutAfter(options, stalled.promise),
    )
    .mockResolvedValue("F R U' R' U' R U R' F'")

  const { result } = renderHook(() => useScramble('333', true))
  expect(result.current.isLoading).toBe(true)
  expect(result.current.scramble).toBeNull()

  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCRAMBLE_GENERATION_TIMEOUT_MS)
  })
  expect(result.current.error).toContain('Could not generate a scramble')
  expect(result.current.isLoading).toBe(false)

  act(() => result.current.retry())
  await act(async () => {
    await flushPromises()
  })
  expect(result.current.scramble).toBe("F R U' R' U' R U R' F'")
  expect(result.current.error).toBeNull()
  expect(generateScramble).toHaveBeenLastCalledWith(
    '333',
    expect.objectContaining({
      freshWorker: true,
      timeoutMs: SCRAMBLE_GENERATION_TIMEOUT_MS,
    }),
  )

  await act(async () => {
    stalled.resolve('STALE SCRAMBLE')
    await Promise.resolve()
  })
  expect(result.current.scramble).toBe("F R U' R' U' R U R' F'")
  expect(result.current.nextScramble).toBe("F R U' R' U' R U R' F'")
})

it('offers reload recovery after repeated generation failures', async () => {
  vi.useFakeTimers()
  vi.mocked(generateScramble).mockImplementation((_event, options) =>
    timeoutAfter(options),
  )

  const { result } = renderHook(() => useScramble('333', true))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCRAMBLE_GENERATION_TIMEOUT_MS)
  })
  expect(result.current.error).toContain('Could not generate a scramble')
  expect(result.current.recoveryRequired).toBe(false)

  act(() => result.current.retry())
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCRAMBLE_GENERATION_TIMEOUT_MS)
  })
  expect(result.current.recoveryRequired).toBe(true)
  expect(result.current.error).toContain('Could not generate a scramble')
})

it('aborts a switched event request and does not let its late result replace the new queue', async () => {
  const stalled = deferred<string>()
  let stalledSignal: AbortSignal | undefined
  vi.mocked(generateScramble)
    .mockImplementationOnce((_event, options) => {
      stalledSignal = options?.signal
      return stalled.promise
    })
    .mockResolvedValue("R U R' U' F2 D L2 B' R2 U2")

  const { result, rerender } = renderHook(
    ({ event }: { event: '333' | '222' }) => useScramble(event, true),
    { initialProps: { event: '333' } as { event: '333' | '222' } },
  )
  act(() => rerender({ event: '222' }))
  await waitFor(() =>
    expect(result.current.scramble).toBe("R U R' U' F2 D L2 B' R2 U2"),
  )
  expect(stalledSignal?.aborted).toBe(true)

  await act(async () => {
    stalled.resolve('STALE 333 SCRAMBLE')
    await Promise.resolve()
  })
  expect(result.current.scramble).toBe("R U R' U' F2 D L2 B' R2 U2")
})

it('switches puzzles while a recovery request is pending and abandons its result', async () => {
  vi.useFakeTimers()
  const recovery = deferred<string>()
  let recoverySignal: AbortSignal | undefined
  vi.mocked(generateScramble)
    .mockImplementationOnce((_event, options) => timeoutAfter(options))
    .mockImplementationOnce((_event, options) => {
      recoverySignal = options?.signal
      return recovery.promise
    })
    .mockResolvedValue("R U R' U' F2 D L2 B' R2 U2")

  const { result, rerender } = renderHook(
    ({ event }: { event: '333' | '222' }) => useScramble(event, true),
    { initialProps: { event: '333' } as { event: '333' | '222' } },
  )
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCRAMBLE_GENERATION_TIMEOUT_MS)
  })
  expect(result.current.error).toContain('Could not generate a scramble')

  act(() => result.current.retry())
  await act(async () => {
    await flushPromises()
  })
  expect(generateScramble).toHaveBeenCalledTimes(2)
  expect(recoverySignal?.aborted).toBe(false)

  act(() => rerender({ event: '222' }))
  await act(async () => {
    await flushPromises()
  })
  expect(recoverySignal?.aborted).toBe(true)
  expect(result.current.scramble).toBe("R U R' U' F2 D L2 B' R2 U2")

  await act(async () => {
    recovery.resolve('STALE 333 RECOVERY SCRAMBLE')
    await Promise.resolve()
  })
  expect(result.current.scramble).toBe("R U R' U' F2 D L2 B' R2 U2")
  expect(result.current.nextScramble).toBe("R U R' U' F2 D L2 B' R2 U2")
})

it('walks back and forward without losing the queue and resets on event change', async () => {
  vi.mocked(generateScramble).mockResolvedValueOnce('A').mockResolvedValueOnce('B')
    .mockResolvedValueOnce('C').mockResolvedValueOnce('D').mockResolvedValue('E')
  const { result, rerender } = renderHook(
    (event: '333' | '222') => useScramble(event), { initialProps: '333' as '333' | '222' },
  )
  await waitFor(() => expect(result.current.nextScramble).toBe('B'))
  expect(result.current.hasPrevious).toBe(false)
  await act(async () => result.current.advance())
  await act(async () => result.current.advance())
  act(() => result.current.previous())
  act(() => result.current.previous())
  expect(result.current.scramble).toBe('A')
  expect(result.current.nextScramble).toBe('B')
  act(() => result.current.advance())
  expect(result.current.scramble).toBe('B')
  act(() => result.current.advance())
  expect(result.current.scramble).toBe('C')
  expect(result.current.nextScramble).toBe('D')
  expect(generateScramble).toHaveBeenCalledTimes(4)
  rerender('222')
  await waitFor(() => expect(result.current.scramble).toBe('E'))
  expect(result.current.hasPrevious).toBe(false)
})

it('retries an earlier solve without consuming the live scramble or its prefetch', async () => {
  vi.mocked(generateScramble).mockResolvedValueOnce('R').mockResolvedValueOnce('U')
  const { result } = renderHook(() => useScramble('333'))
  await waitFor(() => expect(result.current.nextScramble).toBe('U'))
  act(() => result.current.replay('F'))
  expect(result.current.scramble).toBe('F')
  expect(result.current.nextScramble).toBe('R')
  act(() => result.current.advance())
  expect(result.current.scramble).toBe('R')
  expect(result.current.nextScramble).toBe('U')
})

it('shows an entered scramble while the first one is still generating', async () => {
  let finish: (scramble: string) => void = () => {}
  vi.mocked(generateScramble)
    .mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve }))
    .mockResolvedValueOnce('U')
  const { result } = renderHook(() => useScramble('333'))
  expect(result.current.scramble).toBeNull()
  act(() => result.current.replay("R U R' U'"))
  expect(result.current.scramble).toBe("R U R' U'")
  await act(async () => finish('R'))
  await waitFor(() => expect(result.current.nextScramble).toBe('R'))
  // The entered scramble stays until the user moves on to the generated queue.
  expect(result.current.scramble).toBe("R U R' U'")
  act(() => result.current.advance())
  expect(result.current.scramble).toBe('R')
})

it('numbers seeded scrambles, remembers the place and keeps typed ones unnumbered', async () => {
  vi.mocked(generateScramble).mockImplementation(async (_event, options) =>
    `scramble ${options?.seeded?.number ?? 'random'}`)
  const positions: Record<string, number> = { 333: 5 }
  const seed = {
    seed: 'friday',
    run: 1,
    position: (key: string) => positions[key] ?? 1,
    setPosition: (key: string, number: number) => { positions[key] = number },
  }
  const { result, rerender } = renderHook(
    ({ event, active }: { event: '333' | '222'; active: typeof seed | null }) =>
      useScramble(event, true, undefined, active),
    { initialProps: { event: '333', active: seed } as { event: '333' | '222'; active: typeof seed | null } },
  )
  await waitFor(() => expect(result.current.nextScramble).toBe('scramble 6'))
  expect(result.current).toMatchObject({ scramble: 'scramble 5', seedNumber: 5 })

  act(() => result.current.advance())
  await waitFor(() => expect(result.current.nextScramble).toBe('scramble 7'))
  expect(result.current).toMatchObject({ scramble: 'scramble 6', seedNumber: 6 })
  expect(positions).toEqual({ 333: 6 })

  act(() => result.current.previous())
  expect(result.current).toMatchObject({ scramble: 'scramble 5', seedNumber: 5 })
  act(() => result.current.advance())
  act(() => result.current.replay("R U R'"))
  expect(result.current).toMatchObject({ scramble: "R U R'", seedNumber: null })

  rerender({ event: '222', active: seed })
  await waitFor(() => expect(result.current).toMatchObject({ scramble: 'scramble 1', seedNumber: 1 }))
  rerender({ event: '333', active: seed })
  await waitFor(() => expect(result.current).toMatchObject({ scramble: 'scramble 6', seedNumber: 6 }))
  rerender({ event: '333', active: null })
  await waitFor(() => expect(result.current).toMatchObject({ scramble: 'scramble random', seedNumber: null }))
})

it('uses an entered list in order, then returns to the generated scrambles', async () => {
  vi.mocked(generateScramble).mockResolvedValueOnce('R').mockResolvedValueOnce('U').mockResolvedValue('L')
  const { result } = renderHook(() => useScramble('333'))
  await waitFor(() => expect(result.current.nextScramble).toBe('U'))
  act(() => result.current.replay(['one', ' ', 'two', 'three']))
  const seen: unknown[] = []
  for (let step = 0; step < 4; step += 1) {
    seen.push([result.current.scramble, result.current.nextScramble, result.current.list])
    act(() => result.current.advance())
  }
  expect(seen).toEqual([
    ['one', 'two', { position: 1, total: 3 }],
    ['two', 'three', { position: 2, total: 3 }],
    ['three', 'R', { position: 3, total: 3 }],
    ['R', 'U', null],
  ])
})

it('skips the rest of a list and keeps it for Last', async () => {
  vi.mocked(generateScramble).mockResolvedValueOnce('R').mockResolvedValueOnce('U').mockResolvedValue('L')
  const { result } = renderHook(() => useScramble('333'))
  await waitFor(() => expect(result.current.nextScramble).toBe('U'))
  act(() => result.current.replay(['one', 'two', 'three']))
  act(() => result.current.advance())
  // A single scramble entered mid-list goes first and the list then carries on.
  act(() => result.current.replay('again'))
  expect(result.current.list).toBeNull()
  act(() => result.current.advance())
  expect(result.current.scramble).toBe('two')
  act(() => result.current.leaveList())
  expect([result.current.scramble, result.current.list]).toEqual(['R', null])
  act(() => result.current.previous())
  expect([result.current.scramble, result.current.list]).toEqual(['three', { position: 3, total: 3 }])
})

it('never drops the scrambles still to come from a list longer than the history', async () => {
  vi.mocked(generateScramble).mockResolvedValueOnce('R').mockResolvedValue('U')
  const { result } = renderHook(() => useScramble('333'))
  await waitFor(() => expect(result.current.nextScramble).toBe('U'))
  act(() => result.current.replay(Array.from({ length: 250 }, (_, index) => `s${index + 1}`)))
  for (let index = 0; index < 249; index += 1) act(() => result.current.advance())
  expect(result.current.scramble).toBe('s250')
  act(() => result.current.advance())
  expect(result.current.scramble).toBe('R')
})

it('leaves the place in a seed alone while a list is used', async () => {
  vi.mocked(generateScramble).mockImplementation(async (_event, options) =>
    `scramble ${options?.seeded?.number ?? 'random'}`)
  const setPosition = vi.fn()
  const seed = { seed: 'friday', run: 1, position: () => 5, setPosition }
  const { result } = renderHook(() => useScramble('333', true, undefined, seed))
  await waitFor(() => expect(result.current.nextScramble).toBe('scramble 6'))
  act(() => result.current.replay(['one', 'two']))
  expect(result.current).toMatchObject({ scramble: 'one', seedNumber: null, list: { position: 1, total: 2 } })
  act(() => result.current.advance())
  act(() => result.current.advance())
  expect(result.current).toMatchObject({ scramble: 'scramble 5', seedNumber: 5, list: null })
  expect(setPosition).not.toHaveBeenCalled()
})
