import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_BEEP_TIMES,
  MAX_BEEP_TIMES,
  METRONOME_MAX_GAIN,
  METRONOME_MAX_INTERVAL_MS,
  METRONOME_MIN_INTERVAL_MS,
  METRONOME_SLIDER_MAX,
  METRONOME_STORAGE_KEY,
  MetronomeEngine,
  clampIntervalMs,
  defaultMetronomePrefs,
  describeInterval,
  getMetronomePrefs,
  intervalFromSlider,
  loadMetronomePrefs,
  mergeBeepTimes,
  metronomeGain,
  parseBeepTimes,
  resetMetronomePrefsCache,
  sanitizeMetronomePrefs,
  scheduleSolveBeeps,
  setMetronomePrefs,
  sliderFromInterval,
  subscribeMetronomePrefs,
  tapTempoIntervalMs,
} from './metronome'

interface FakeOscillator {
  frequency: { value: number }
  type: string
  startedAt: number | null
  stopCalls: number[]
  connect: ReturnType<typeof vi.fn>
  start(at: number): void
  stop(at?: number): void
}

function fakeContext(state: AudioContextState = 'running') {
  const oscillators: FakeOscillator[] = []
  const gains: Array<{ disconnect: ReturnType<typeof vi.fn>; peak: number }> = []
  const context = {
    currentTime: 0,
    state,
    destination: {},
    resume: vi.fn(() => {
      context.state = 'running'
      return Promise.resolve()
    }),
    createOscillator() {
      const oscillator: FakeOscillator = {
        frequency: { value: 0 },
        type: 'sine',
        startedAt: null,
        stopCalls: [],
        connect: vi.fn(),
        start(at) {
          this.startedAt = at
        },
        stop(at) {
          this.stopCalls.push(at ?? -1)
        },
      }
      oscillators.push(oscillator)
      return oscillator
    },
    createGain() {
      const node = {
        peak: 0,
        disconnect: vi.fn(),
        connect: vi.fn(),
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn((value: number) => {
            node.peak = Math.max(node.peak, value)
          }),
        },
      }
      gains.push(node)
      return node
    },
  }
  return {
    context,
    audio: context as unknown as AudioContext,
    oscillators,
    gains,
    starts: () => oscillators.map((oscillator) => oscillator.startedAt),
  }
}

describe('interval helpers', () => {
  it('clamps to the supported range and rounds to whole milliseconds', () => {
    expect(clampIntervalMs(5)).toBe(METRONOME_MIN_INTERVAL_MS)
    expect(clampIntervalMs(99_999)).toBe(METRONOME_MAX_INTERVAL_MS)
    expect(clampIntervalMs(333.4)).toBe(333)
    expect(clampIntervalMs(Number.NaN)).toBe(1_000)
  })

  it('maps the slider logarithmically across the whole range', () => {
    expect(intervalFromSlider(0)).toBe(METRONOME_MIN_INTERVAL_MS)
    expect(intervalFromSlider(METRONOME_SLIDER_MAX)).toBe(METRONOME_MAX_INTERVAL_MS)
    expect(intervalFromSlider(METRONOME_SLIDER_MAX / 2)).toBe(1_000)
    expect(sliderFromInterval(1_000)).toBe(METRONOME_SLIDER_MAX / 2)
    for (const interval of [100, 250, 500, 1_000, 2_000, 6_000, 10_000]) {
      expect(intervalFromSlider(sliderFromInterval(interval))).toBe(interval)
    }
  })

  it('describes the interval in seconds and clicks per minute', () => {
    expect(describeInterval(1_000)).toBe('1.00 s · 60 per minute')
    expect(describeInterval(250)).toBe('0.25 s · 240 per minute')
    expect(describeInterval(8_000)).toBe('8.00 s · 7.5 per minute')
  })

  it('keeps the volume curve silent at zero and bounded at full', () => {
    expect(metronomeGain(0)).toBe(0)
    expect(metronomeGain(100)).toBeCloseTo(METRONOME_MAX_GAIN)
    expect(metronomeGain(50)).toBeCloseTo(METRONOME_MAX_GAIN / 4)
    expect(metronomeGain(400)).toBeCloseTo(METRONOME_MAX_GAIN)
  })
})

describe('tap tempo', () => {
  it('needs two taps and averages the most recent gaps', () => {
    expect(tapTempoIntervalMs([])).toBeNull()
    expect(tapTempoIntervalMs([1_000])).toBeNull()
    expect(tapTempoIntervalMs([1_000, 1_500])).toBe(500)
    expect(tapTempoIntervalMs([0, 400, 800, 1_210])).toBe(400)
  })

  it('uses only the last four gaps', () => {
    expect(tapTempoIntervalMs([0, 2_000, 2_500, 3_000, 3_500, 4_000])).toBe(500)
  })

  it('starts a new run after a long pause and clamps fast taps', () => {
    expect(tapTempoIntervalMs([0, 500, 30_000])).toBeNull()
    expect(tapTempoIntervalMs([0, 500, 30_000, 30_700])).toBe(700)
    expect(tapTempoIntervalMs([0, 20])).toBe(METRONOME_MIN_INTERVAL_MS)
  })
})

describe('beep times', () => {
  it('parses separators, sorts, removes duplicates and truncates to milliseconds', () => {
    expect(parseBeepTimes('20, 5;10  15,5')).toEqual({
      times: [5, 10, 15, 20],
      rejected: 0,
    })
    expect(parseBeepTimes('1.23456')).toEqual({ times: [1.234], rejected: 0 })
  })

  it('rejects zero, negatives, text and times past an hour', () => {
    expect(parseBeepTimes('0, -3, abc, 3601, 7')).toEqual({
      times: [7],
      rejected: 4,
    })
    expect(parseBeepTimes('   ')).toEqual({ times: [], rejected: 0 })
  })

  it('caps the list and reports the overflow', () => {
    const many = Array.from({ length: MAX_BEEP_TIMES + 3 }, (_, index) => index + 1)
    const parsed = parseBeepTimes(many.join(','))
    expect(parsed.times).toHaveLength(MAX_BEEP_TIMES)
    expect(parsed.rejected).toBe(3)
  })

  it('merges additions into the existing list', () => {
    expect(mergeBeepTimes([5, 10], [7.5, 10])).toEqual({
      times: [5, 7.5, 10],
      rejected: 0,
    })
  })
})

describe('preferences', () => {
  beforeEach(() => {
    localStorage.clear()
    resetMetronomePrefsCache()
  })

  it('starts from the csTimer beep defaults with beeps off', () => {
    expect(loadMetronomePrefs()).toEqual({
      intervalMs: 1_000,
      volume: 50,
      beepEnabled: false,
      beepTimes: DEFAULT_BEEP_TIMES,
    })
  })

  it('repairs damaged fields one by one', () => {
    expect(
      sanitizeMetronomePrefs({
        intervalMs: 5,
        volume: 'loud',
        beepEnabled: true,
        beepTimes: [30, 'x', -1, 4],
      }),
    ).toEqual({
      intervalMs: METRONOME_MIN_INTERVAL_MS,
      volume: 50,
      beepEnabled: true,
      beepTimes: [4, 30],
    })
    expect(sanitizeMetronomePrefs(null)).toEqual(defaultMetronomePrefs())
  })

  it('falls back to the defaults for unreadable storage', () => {
    localStorage.setItem(METRONOME_STORAGE_KEY, '{not json')
    expect(loadMetronomePrefs()).toEqual(defaultMetronomePrefs())
  })

  it('persists a change and notifies subscribers', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeMetronomePrefs(listener)
    setMetronomePrefs({ intervalMs: 420, beepEnabled: true })
    unsubscribe()
    setMetronomePrefs({ volume: 10 })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(getMetronomePrefs()).toMatchObject({
      intervalMs: 420,
      volume: 10,
      beepEnabled: true,
    })
    resetMetronomePrefsCache()
    expect(getMetronomePrefs()).toMatchObject({ intervalMs: 420, volume: 10 })
  })
})

describe('solve beeps', () => {
  it('schedules each remaining beep at its exact offset from the solve start', () => {
    const fake = fakeContext()
    fake.context.currentTime = 100
    scheduleSolveBeeps(fake.audio, [5, 10, 15], 6_000, 50)
    expect(fake.starts()).toEqual([104, 109])
  })

  it('cancels only the beeps that have not started', () => {
    const fake = fakeContext()
    const cancel = scheduleSolveBeeps(fake.audio, [1, 2, 3], 0, 50)
    fake.context.currentTime = 1.05
    cancel()
    expect(fake.gains.map((gain) => gain.disconnect.mock.calls.length)).toEqual([
      0, 1, 1,
    ])
  })

  it('schedules nothing at zero volume', () => {
    const fake = fakeContext()
    scheduleSolveBeeps(fake.audio, [1, 2], 0, 0)
    expect(fake.oscillators).toHaveLength(0)
  })
})

describe('MetronomeEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /** Advances the fake timers and the audio clock together. */
  function advance(fake: ReturnType<typeof fakeContext>, ms: number) {
    for (let elapsed = 0; elapsed < ms; elapsed += 5) {
      fake.context.currentTime += 0.005
      vi.advanceTimersByTime(5)
    }
  }

  it('clicks immediately and then at exact interval spacing on the audio clock', () => {
    const fake = fakeContext()
    const engine = new MetronomeEngine(() => fake.audio)
    expect(engine.start(500, 50)).toBe(true)
    advance(fake, 1_600)

    const starts = fake.starts() as number[]
    expect(starts[0]).toBeCloseTo(0.02)
    expect(starts.length).toBe(4)
    for (let index = 1; index < starts.length; index += 1) {
      expect(starts[index]! - starts[index - 1]!).toBeCloseTo(0.5)
    }
    expect(engine.getSnapshot()).toEqual({ running: true, beats: 4 })
  })

  it('applies an interval change from the next click without restarting', () => {
    const fake = fakeContext()
    const engine = new MetronomeEngine(() => fake.audio)
    engine.start(1_000, 50)
    advance(fake, 300)
    engine.setIntervalMs(400)
    advance(fake, 900)

    const starts = fake.starts() as number[]
    expect(starts[1]! - starts[0]!).toBeCloseTo(0.4)
    expect(starts[2]! - starts[1]!).toBeCloseTo(0.4)
  })

  it('stops, cancels the queued click and keeps the final count', () => {
    const fake = fakeContext()
    const engine = new MetronomeEngine(() => fake.audio)
    const listener = vi.fn()
    engine.subscribe(listener)
    engine.start(200, 50)
    advance(fake, 450)
    const beats = engine.getSnapshot().beats
    engine.stop()
    const scheduled = fake.oscillators.length
    advance(fake, 1_000)

    expect(beats).toBeGreaterThanOrEqual(2)
    expect(engine.getSnapshot()).toEqual({ running: false, beats })
    expect(fake.oscillators).toHaveLength(scheduled)
    expect(listener).toHaveBeenCalled()
  })

  it('skips missed clicks after a stalled timer instead of bursting', () => {
    const fake = fakeContext()
    const engine = new MetronomeEngine(() => fake.audio)
    engine.start(200, 50)
    advance(fake, 100)
    const before = fake.oscillators.length
    fake.context.currentTime += 5
    vi.advanceTimersByTime(25)

    expect(fake.oscillators.length - before).toBe(1)
  })

  it('counts beats silently at zero volume', () => {
    const fake = fakeContext()
    const engine = new MetronomeEngine(() => fake.audio)
    engine.start(200, 0)
    advance(fake, 450)

    expect(fake.oscillators).toHaveLength(0)
    expect(engine.getSnapshot().beats).toBeGreaterThanOrEqual(2)
  })

  it('resumes a suspended context and waits for it before scheduling', () => {
    const fake = fakeContext('suspended')
    fake.context.resume.mockImplementation(() => Promise.resolve())
    const engine = new MetronomeEngine(() => fake.audio)
    engine.start(200, 50)
    vi.advanceTimersByTime(100)
    expect(fake.context.resume).toHaveBeenCalledTimes(1)
    expect(fake.oscillators).toHaveLength(0)

    fake.context.state = 'running'
    vi.advanceTimersByTime(25)
    expect(fake.oscillators).toHaveLength(1)
  })

  it('reports unavailable audio without entering the running state', () => {
    const engine = new MetronomeEngine(() => null)
    expect(engine.start(500, 50)).toBe(false)
    expect(engine.getSnapshot().running).toBe(false)
  })
})
