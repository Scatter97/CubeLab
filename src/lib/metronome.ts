/**
 * Metronome and solve-beep domain logic.
 *
 * The click track and the timed solve beeps are device-local practice aids.
 * Their preferences live in one localStorage key and are not part of a
 * backup. Sound is scheduled on the Web Audio clock; nothing here reads or
 * influences the timer's recorded duration.
 */
import { sharedAudioContext } from './alerts'
import { isSiteResetInProgress } from './siteReset'
import type { StorageLike } from './storage'

export const METRONOME_STORAGE_KEY = 'cubelab:metronome:v1'

export const METRONOME_MIN_INTERVAL_MS = 100
export const METRONOME_MAX_INTERVAL_MS = 10_000
export const METRONOME_DEFAULT_INTERVAL_MS = 1_000
export const METRONOME_DEFAULT_VOLUME = 50
export const METRONOME_SLIDER_MAX = 1_000

export const DEFAULT_BEEP_TIMES: readonly number[] = [5, 10, 15, 20]
export const MAX_BEEP_TIMES = 20
export const MAX_BEEP_SECONDS = 3_600

/** Peak gain at 100% volume, kept below clipping for the short tones. */
export const METRONOME_MAX_GAIN = 0.8

export interface MetronomePrefs {
  /** Time between clicks. */
  intervalMs: number
  /** 0–100; shared by the click track and the solve beeps. */
  volume: number
  beepEnabled: boolean
  /** Ascending, unique seconds into the solve. */
  beepTimes: readonly number[]
}

export function defaultMetronomePrefs(): MetronomePrefs {
  return {
    intervalMs: METRONOME_DEFAULT_INTERVAL_MS,
    volume: METRONOME_DEFAULT_VOLUME,
    beepEnabled: false,
    beepTimes: DEFAULT_BEEP_TIMES,
  }
}

export function clampIntervalMs(value: number): number {
  if (!Number.isFinite(value)) return METRONOME_DEFAULT_INTERVAL_MS
  return Math.min(
    METRONOME_MAX_INTERVAL_MS,
    Math.max(METRONOME_MIN_INTERVAL_MS, Math.round(value)),
  )
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return METRONOME_DEFAULT_VOLUME
  return Math.min(100, Math.max(0, Math.round(value)))
}

/** A squared curve so the lower half of the slider is usefully quiet. */
export function metronomeGain(volume: number): number {
  const normalized = clampVolume(volume) / 100
  return normalized * normalized * METRONOME_MAX_GAIN
}

const SLIDER_RATIO = METRONOME_MAX_INTERVAL_MS / METRONOME_MIN_INTERVAL_MS

/**
 * The slider is logarithmic so short intervals get as much travel as long
 * ones. Positions snap to 10 ms below one second and 50 ms above.
 */
export function intervalFromSlider(position: number): number {
  const clamped = Math.min(METRONOME_SLIDER_MAX, Math.max(0, position))
  const raw =
    METRONOME_MIN_INTERVAL_MS *
    Math.pow(SLIDER_RATIO, clamped / METRONOME_SLIDER_MAX)
  const step = raw < 1_000 ? 10 : 50
  return clampIntervalMs(Math.round(raw / step) * step)
}

export function sliderFromInterval(intervalMs: number): number {
  const clamped = clampIntervalMs(intervalMs)
  return Math.round(
    (METRONOME_SLIDER_MAX * Math.log(clamped / METRONOME_MIN_INTERVAL_MS)) /
      Math.log(SLIDER_RATIO),
  )
}

/** "1.00 s · 60 per minute" style description of an interval. */
export function describeInterval(intervalMs: number): string {
  const perMinute = 60_000 / intervalMs
  const rate =
    perMinute >= 10 ? String(Math.round(perMinute)) : perMinute.toFixed(1)
  return `${(intervalMs / 1_000).toFixed(2)} s · ${rate} per minute`
}

const TAP_WINDOW = 5

/**
 * Derives an interval from tap timestamps (ascending milliseconds). Uses the
 * mean of the last four gaps; a gap longer than the maximum interval starts a
 * new run. Returns null until two taps belong to the same run.
 */
export function tapTempoIntervalMs(taps: readonly number[]): number | null {
  let start = taps.length - 1
  while (
    start > 0 &&
    taps[start]! - taps[start - 1]! <= METRONOME_MAX_INTERVAL_MS &&
    taps.length - start < TAP_WINDOW
  ) {
    start -= 1
  }
  const run = taps.slice(start)
  if (run.length < 2) return null
  const mean = (run[run.length - 1]! - run[0]!) / (run.length - 1)
  if (!(mean > 0)) return null
  return clampIntervalMs(Math.round(mean / 10) * 10)
}

export interface ParsedBeepTimes {
  times: number[]
  /** Entries that were not a time between 0 and the maximum, or over the cap. */
  rejected: number
}

function normalizeBeepTimes(values: readonly number[]): ParsedBeepTimes {
  const accepted = new Set<number>()
  let rejected = 0
  for (const value of values) {
    const seconds = Math.trunc(value * 1_000) / 1_000
    if (Number.isFinite(seconds) && seconds > 0 && seconds <= MAX_BEEP_SECONDS) {
      accepted.add(seconds)
    } else {
      rejected += 1
    }
  }
  const sorted = [...accepted].sort((a, b) => a - b)
  const times = sorted.slice(0, MAX_BEEP_TIMES)
  return { times, rejected: rejected + (sorted.length - times.length) }
}

/** Parses "5, 10 15;20" into ascending unique seconds with millisecond precision. */
export function parseBeepTimes(text: string): ParsedBeepTimes {
  const tokens = text.split(/[\s,;]+/).filter((token) => token !== '')
  return normalizeBeepTimes(tokens.map((token) => Number(token)))
}

/** Adds times to an existing list, keeping it sorted, unique and capped. */
export function mergeBeepTimes(
  current: readonly number[],
  added: readonly number[],
): ParsedBeepTimes {
  return normalizeBeepTimes([...current, ...added])
}

export function formatBeepTime(seconds: number): string {
  return `${seconds} s`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Unknown or damaged fields fall back to their defaults one by one. */
export function sanitizeMetronomePrefs(value: unknown): MetronomePrefs {
  const defaults = defaultMetronomePrefs()
  if (!isRecord(value)) return defaults
  return {
    intervalMs:
      typeof value.intervalMs === 'number' && Number.isFinite(value.intervalMs)
        ? clampIntervalMs(value.intervalMs)
        : defaults.intervalMs,
    volume:
      typeof value.volume === 'number' && Number.isFinite(value.volume)
        ? clampVolume(value.volume)
        : defaults.volume,
    beepEnabled:
      typeof value.beepEnabled === 'boolean'
        ? value.beepEnabled
        : defaults.beepEnabled,
    beepTimes: Array.isArray(value.beepTimes)
      ? normalizeBeepTimes(
          value.beepTimes.filter(
            (entry): entry is number => typeof entry === 'number',
          ),
        ).times
      : defaults.beepTimes,
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function loadMetronomePrefs(
  storage: StorageLike | null = defaultStorage(),
): MetronomePrefs {
  try {
    const raw = storage?.getItem(METRONOME_STORAGE_KEY)
    if (raw) return sanitizeMetronomePrefs(JSON.parse(raw))
  } catch {
    // Unreadable preferences fall back to the defaults.
  }
  return defaultMetronomePrefs()
}

let cachedPrefs: MetronomePrefs | null = null
const prefListeners = new Set<() => void>()

export function getMetronomePrefs(): MetronomePrefs {
  cachedPrefs ??= loadMetronomePrefs()
  return cachedPrefs
}

export function setMetronomePrefs(patch: Partial<MetronomePrefs>): void {
  cachedPrefs = sanitizeMetronomePrefs({ ...getMetronomePrefs(), ...patch })
  try {
    if (!isSiteResetInProgress()) {
      defaultStorage()?.setItem(
        METRONOME_STORAGE_KEY,
        JSON.stringify(cachedPrefs),
      )
    }
  } catch {
    // The preference still applies for this page load.
  }
  for (const listener of prefListeners) listener()
}

export function subscribeMetronomePrefs(listener: () => void): () => void {
  prefListeners.add(listener)
  return () => {
    prefListeners.delete(listener)
  }
}

// Another tab changed (or a reset cleared) the stored preferences.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== METRONOME_STORAGE_KEY) return
    cachedPrefs = null
    for (const listener of prefListeners) listener()
  })
}

/** Drops the in-memory copy so the next read comes from storage. Tests only. */
export function resetMetronomePrefsCache(): void {
  cachedPrefs = null
}

export type MetronomeTone = 'click' | 'beep'

const TONES: Record<MetronomeTone, { frequency: number; duration: number }> = {
  click: { frequency: 880, duration: 0.05 },
  beep: { frequency: 1_320, duration: 0.16 },
}

interface ScheduledTone {
  at: number
  cancel(): void
}

/** Schedules one enveloped sine burst at an audio-clock time. */
export function scheduleTone(
  context: AudioContext,
  at: number,
  tone: MetronomeTone,
  volume: number,
): ScheduledTone | null {
  const peak = metronomeGain(volume)
  if (peak <= 0) return null
  const { frequency, duration } = TONES[tone]
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start(at)
  oscillator.stop(at + duration + 0.02)
  return {
    at,
    cancel() {
      try {
        gain.disconnect()
        oscillator.stop()
      } catch {
        // Already finished.
      }
    },
  }
}

/**
 * Schedules every beep still ahead of `elapsedMs` at its exact offset from
 * the solve start. The returned function cancels the beeps that have not
 * started; one that is already sounding finishes.
 */
export function scheduleSolveBeeps(
  context: AudioContext,
  times: readonly number[],
  elapsedMs: number,
  volume: number,
): () => void {
  const base = context.currentTime
  const scheduled: ScheduledTone[] = []
  for (const seconds of times) {
    const delayMs = seconds * 1_000 - elapsedMs
    if (delayMs < 0) continue
    const tone = scheduleTone(context, base + delayMs / 1_000, 'beep', volume)
    if (tone) scheduled.push(tone)
  }
  return () => {
    const now = context.currentTime
    for (const tone of scheduled) {
      if (tone.at > now) tone.cancel()
    }
  }
}

export interface MetronomeSnapshot {
  running: boolean
  /** Clicks sounded since the last start. */
  beats: number
}

const SCHEDULER_TICK_MS = 25
const LOOKAHEAD_SECONDS = 0.12
const START_DELAY_SECONDS = 0.02
const STOPPED: MetronomeSnapshot = { running: false, beats: 0 }

/**
 * Lookahead scheduler: a coarse timer queues clicks a little ahead on the
 * audio clock, so the spacing between clicks does not depend on timer jitter.
 * A late tick (for example in a background tab) skips the missed clicks
 * instead of playing them in a burst.
 */
export class MetronomeEngine {
  private snapshot: MetronomeSnapshot = STOPPED
  private readonly listeners = new Set<() => void>()
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly beatTimers = new Set<ReturnType<typeof setTimeout>>()
  private pending: ScheduledTone[] = []
  private nextBeatAt: number | null = null
  private intervalMs = METRONOME_DEFAULT_INTERVAL_MS
  private volume = METRONOME_DEFAULT_VOLUME
  private readonly getContext: () => AudioContext | null

  constructor(getContext: () => AudioContext | null) {
    this.getContext = getContext
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): MetronomeSnapshot => this.snapshot

  /** Returns false when the browser offers no audio output. */
  start(intervalMs: number, volume: number): boolean {
    const context = this.getContext()
    if (!context) return false
    this.clearSchedule()
    this.intervalMs = clampIntervalMs(intervalMs)
    this.volume = clampVolume(volume)
    this.nextBeatAt = null
    if (context.state === 'suspended') void context.resume()
    this.update({ running: true, beats: 0 })
    this.timer = setInterval(() => this.tick(), SCHEDULER_TICK_MS)
    this.tick()
    return true
  }

  stop(): void {
    if (!this.snapshot.running) return
    this.clearSchedule()
    this.update({ running: false, beats: this.snapshot.beats })
  }

  /** Applies from the next click; the click already queued keeps its time. */
  setIntervalMs(intervalMs: number): void {
    const next = clampIntervalMs(intervalMs)
    if (this.nextBeatAt !== null) {
      this.nextBeatAt += (next - this.intervalMs) / 1_000
    }
    this.intervalMs = next
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume)
  }

  /** One immediate click, for tap tempo and volume feedback while stopped. */
  preview(volume: number): void {
    const context = this.getContext()
    if (!context) return
    if (context.state === 'suspended') void context.resume()
    scheduleTone(context, context.currentTime, 'click', volume)
  }

  private tick(): void {
    const context = this.getContext()
    // A suspended context's clock is frozen; wait for resume() to settle.
    if (!context || context.state !== 'running') return
    const now = context.currentTime
    this.pending = this.pending.filter((tone) => tone.at > now)
    let at =
      this.nextBeatAt === null || this.nextBeatAt < now
        ? now + START_DELAY_SECONDS
        : this.nextBeatAt
    while (at < now + LOOKAHEAD_SECONDS) {
      const beatAt = at
      const tone = scheduleTone(context, beatAt, 'click', this.volume)
      if (tone) this.pending.push(tone)
      const beatTimer = setTimeout(
        () => {
          this.beatTimers.delete(beatTimer)
          if (!this.snapshot.running) return
          this.update({ running: true, beats: this.snapshot.beats + 1 })
        },
        Math.max(0, (beatAt - now) * 1_000),
      )
      this.beatTimers.add(beatTimer)
      at = beatAt + this.intervalMs / 1_000
    }
    this.nextBeatAt = at
  }

  private clearSchedule(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    for (const beatTimer of this.beatTimers) clearTimeout(beatTimer)
    this.beatTimers.clear()
    for (const tone of this.pending) tone.cancel()
    this.pending = []
    this.nextBeatAt = null
  }

  private update(next: MetronomeSnapshot): void {
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }
}

/** The page's single click track; it shares the alert audio context. */
export const metronome = new MetronomeEngine(sharedAudioContext)
