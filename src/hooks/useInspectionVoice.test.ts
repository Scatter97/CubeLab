// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useInspectionVoice } from './useInspectionVoice'

const stop = vi.hoisted(() => vi.fn())
const speakInspectionCall = vi.hoisted(() => vi.fn(() => stop))
vi.mock('../lib/inspectionVoice', async (load) => ({
  ...await load<typeof import('../lib/inspectionVoice')>(), speakInspectionCall,
}))

type Props = { enabled?: boolean; startedAt: number | null; elapsedMs: number | null }
const render = (initialProps: Props) => renderHook(
  ({ enabled = true, startedAt, elapsedMs }: Props) => useInspectionVoice(enabled, startedAt, elapsedMs, 70),
  { initialProps },
)

beforeEach(() => { stop.mockClear(); speakInspectionCall.mockClear() })

it('makes each call once, and again for the next inspection', () => {
  const { rerender } = render({ startedAt: 1, elapsedMs: 7_990 })
  expect(speakInspectionCall).not.toHaveBeenCalled()
  for (const elapsedMs of [8_001, 8_017, 11_999, 12_002, 12_018, 15_500]) rerender({ startedAt: 1, elapsedMs })
  expect(speakInspectionCall.mock.calls).toEqual([[8, 70], [12, 70]])
  rerender({ startedAt: null, elapsedMs: null })
  expect(stop).toHaveBeenCalledOnce()
  rerender({ startedAt: 2, elapsedMs: 8_000 })
  expect(speakInspectionCall).toHaveBeenCalledTimes(3)
})

it('says only the later call after the page was asleep', () => {
  render({ startedAt: 1, elapsedMs: 13_000 })
  expect(speakInspectionCall.mock.calls).toEqual([[12, 70]])
})

it('says nothing while it is off', () => {
  render({ enabled: false, startedAt: 1, elapsedMs: 12_500 })
  expect(speakInspectionCall).not.toHaveBeenCalled()
})
