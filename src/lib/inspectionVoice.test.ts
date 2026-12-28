// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { withoutSound } from './alerts'

const playAlertSound = vi.hoisted(() => vi.fn())
const context = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('./alerts', async (load) => ({
  ...await load<typeof import('./alerts')>(), playAlertSound, sharedAudioContext: () => context.current,
}))

const sources: { buffer: unknown; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = []
const gains: { gain: { value: number } }[] = []
const fetchRecording = vi.fn()

/** A fresh copy, so no recording stays decoded from an earlier test. */
async function load() {
  vi.resetModules()
  return import('./inspectionVoice')
}

beforeEach(() => {
  sources.length = 0
  gains.length = 0
  playAlertSound.mockClear()
  fetchRecording.mockReset().mockImplementation(async (url: string) => ({
    ok: true, arrayBuffer: async () => url,
  }))
  vi.stubGlobal('fetch', fetchRecording)
  context.current = {
    state: 'running', destination: {}, resume: vi.fn(),
    decodeAudioData: vi.fn(async (data: string) => ({ from: data })),
    createBufferSource: () => {
      const source = { buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      sources.push(source)
      return source
    },
    createGain: () => {
      const gain = { gain: { value: 1 }, connect: vi.fn() }
      gains.push(gain)
      return gain
    },
  }
})

it('plays the recording for each call at the alert volume', async () => {
  const voice = await load()
  await voice.loadInspectionCalls()
  const stop = voice.playInspectionCall(8, 70)
  voice.playInspectionCall(12, 150)
  expect(sources.map((source) => source.buffer)).toEqual([
    { from: expect.stringContaining('eight-seconds') }, { from: expect.stringContaining('twelve-seconds') },
  ])
  expect(gains.map((gain) => gain.gain.value)).toEqual([0.7, 1.5])
  expect(sources[0]!.start).toHaveBeenCalledOnce()
  expect(playAlertSound).not.toHaveBeenCalled()
  stop()
  expect(sources[0]!.stop).toHaveBeenCalledOnce()
  expect(sources[1]!.stop).not.toHaveBeenCalled()
})

it('fetches each recording once', async () => {
  const voice = await load()
  await Promise.all([voice.loadInspectionCalls(), voice.loadInspectionCalls()])
  await voice.loadInspectionCalls()
  expect(fetchRecording).toHaveBeenCalledTimes(2)
})

it('plays the warning tone until the recordings are ready, and loads them again after a failure', async () => {
  const voice = await load()
  fetchRecording.mockRejectedValue(new Error('offline'))
  await voice.loadInspectionCalls()
  voice.playInspectionCall(12, 80)()
  expect(playAlertSound).toHaveBeenCalledExactlyOnceWith('warning', 80)
  expect(sources).toHaveLength(0)
  fetchRecording.mockImplementation(async (url: string) => ({ ok: true, arrayBuffer: async () => url }))
  await voice.loadInspectionCalls()
  voice.playInspectionCall(12, 80)
  expect(sources).toHaveLength(1)
  expect(playAlertSound).toHaveBeenCalledOnce()
})

it('does nothing risky where the browser has no audio', async () => {
  context.current = null
  const voice = await load()
  await voice.loadInspectionCalls()
  expect(() => voice.playInspectionCall(8, 70)()).not.toThrow()
  expect(fetchRecording).not.toHaveBeenCalled()
})

it('removes only the tone from solve feedback', () => {
  expect((['off', 'visual', 'sound', 'sound-visual', 'haptic', 'sound-haptic'] as const).map(withoutSound))
    .toEqual(['off', 'visual', 'off', 'visual', 'haptic', 'haptic'])
})
