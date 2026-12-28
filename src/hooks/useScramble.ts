import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_SCRAMBLE_TIMEOUT_MS,
  generateScramble,
  SCRAMBLE_TIMEOUT_MESSAGE,
} from '../lib/scramble'
import {
  DEFAULT_CUSTOM_EVENT_PLACEHOLDER,
  getCustomEventDefinition,
  isUnscrambledEvent,
} from '../lib/events'
import { seedPositionKey } from '../lib/scrambleSeed'
import type { ActiveScrambleSeed } from './useScrambleSeed'

type Slots = [string | null, string | null]

/** Where the displayed scramble is in a list the user entered. */
export interface ScrambleListPosition {
  position: number
  total: number
}

interface HistoryEntry {
  text: string
  /** Its place in the seed. Entered and random scrambles have none. */
  number: number | null
  list?: ScrambleListPosition
}

export interface ScrambleController {
  scramble: string | null
  nextScramble: string | null
  /** The displayed scramble's place in the seed, or null when it has none. */
  seedNumber: number | null
  isLoading: boolean
  error: string | null
  hasPrevious: boolean
  previous: () => void
  /** Shows these scrambles in order, then returns to the one displayed now. */
  replay: (scrambles: string | readonly string[]) => void
  list: ScrambleListPosition | null
  /** Skips the rest of the list. Its scrambles stay available through `previous`. */
  leaveList: () => void
  /** Promotes the queued scramble and starts generating another. */
  advance: () => void
  retry: () => void
  /** Repeated retries still could not generate a scramble. */
  recoveryRequired: boolean
}

const EMPTY_SLOTS: Slots = [null, null]

/** A stalled worker request must not leave the timer disabled forever. */
export const SCRAMBLE_GENERATION_TIMEOUT_MS = DEFAULT_SCRAMBLE_TIMEOUT_MS
const FAILURES_BEFORE_RELOAD = 2
const HISTORY_LIMIT = 100

/**
 * Keeps one scramble visible and one queued so a new scramble is almost always
 * ready when a solve ends. Generation is cancelled/restarted atomically when
 * the queue advances, including under React StrictMode.
 */
export function useScramble(event: import('../types').PuzzleEvent = '333', enabled = true, cubeSize?: number, seed: ActiveScrambleSeed | null = null): ScrambleController {
  const [slots, setSlots] = useState<Slots>(EMPTY_SLOTS)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  // Zero follows the live queue. Browsing earlier entries leaves prefetch intact.
  const [offset, setOffset] = useState(0)
  const slotsRef = useRef<Slots>(EMPTY_SLOTS)
  // The seeded number of the first slot. The second slot is always the next one.
  const [liveNumber, setLiveNumber] = useState(() => seed?.position(seedPositionKey(event, cubeSize)) ?? 1)
  const liveNumberRef = useRef(liveNumber)
  const seedRef = useRef(seed)
  const [isGenerating, setIsGenerating] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [failureCount, setFailureCount] = useState(0)
  const [fillVersion, setFillVersion] = useState(0)
  const freshWorkerRef = useRef(false)
  const eventRef = useRef(event)
  const sizeRef = useRef(cubeSize)
  const customEvent = getCustomEventDefinition(event)
  const placeholder = isUnscrambledEvent(event)
    ? customEvent?.placeholder.trim() || DEFAULT_CUSTOM_EVENT_PLACEHOLDER
    : null

  const commitSlots = useCallback((next: Slots) => {
    slotsRef.current = next
    setSlots(next)
  }, [])

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => {
    let cancelled = false
    if (!enabled) return
    if (eventRef.current !== event || sizeRef.current !== cubeSize || seedRef.current !== seed) {
      sizeRef.current = cubeSize
      eventRef.current = event
      seedRef.current = seed
      liveNumberRef.current = seed?.position(seedPositionKey(event, cubeSize)) ?? 1
      // oxlint-disable-next-line react/set-state-in-effect
      setLiveNumber(liveNumberRef.current)
      setHistory([])
      setOffset(0)
      commitSlots(EMPTY_SLOTS)
      // oxlint-disable-next-line react/set-state-in-effect
      setFailureCount(0)
    }

    if (placeholder !== null) {
      // oxlint-disable-next-line react/set-state-in-effect
      setError(null)
      // oxlint-disable-next-line react/set-state-in-effect
      setIsGenerating(false)
      // oxlint-disable-next-line react/set-state-in-effect
      setFailureCount(0)
      // oxlint-disable-next-line react/set-state-in-effect
      commitSlots([placeholder, placeholder])
      return () => {
        cancelled = true
      }
    }

    const controller = new AbortController()
    const generateWithTimeout = (slot: number) =>
      // The shared boundary serializes generation and owns the timeout, so a
      // queued request does not start its clock before it can use a worker.
      // Cleanup aborts only this request; other callers keep their own work.
      generateScramble(event, {
        cubeSize,
        freshWorker: freshWorkerRef.current,
        signal: controller.signal,
        timeoutMs: SCRAMBLE_GENERATION_TIMEOUT_MS,
        seeded: seed ? { seed: seed.seed, number: liveNumberRef.current + slot } : undefined,
      })

    async function fillQueue() {
      setError(null)
      setIsGenerating(true)

      try {
        while (slotsRef.current.includes(null)) {
          const scramble = await generateWithTimeout(slotsRef.current.indexOf(null))
          // A timed-out, retried or event-switched request is abandoned. Its
          // late result must never replace the current scramble queue.
          if (cancelled) return
          setFailureCount(0)

          const next: Slots = [...slotsRef.current]
          const emptyIndex = next.indexOf(null)
          if (emptyIndex === -1) return
          next[emptyIndex] = scramble
          commitSlots(next)
        }
      } catch (error) {
        if (!cancelled) {
          // cubing.js reuses its cached worker. A timed-out request can leave
          // that worker permanently stuck, so only a fresh worker can recover
          // on Retry.
          if (
            error instanceof Error &&
            error.message === SCRAMBLE_TIMEOUT_MESSAGE
          ) {
            freshWorkerRef.current = true
          }
          setFailureCount((count) => count + 1)
          setError('Could not generate a scramble. Retry when ready.')
        }
      } finally {
        if (!cancelled) setIsGenerating(false)
      }
    }

    void fillQueue()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [commitSlots, enabled, event, cubeSize, fillVersion, placeholder, seed])

  const advance = useCallback(() => {
    if (offset > 0) {
      setOffset(offset - 1)
      return
    }
    const current = slotsRef.current[0]
    // Read the number now. React may run the update after it has moved on.
    const number = seed ? liveNumberRef.current : null
    if (current && !placeholder) setHistory((past) => [...past.slice(1 - HISTORY_LIMIT), { text: current, number }])
    if (seed && !placeholder) {
      liveNumberRef.current += 1
      setLiveNumber(liveNumberRef.current)
      seed.setPosition(seedPositionKey(event, cubeSize), liveNumberRef.current)
    }
    const next: Slots = [slotsRef.current[1], null]
    slotsRef.current = next
    setSlots(next)
    setFillVersion((version) => version + 1)
  }, [offset, placeholder, seed, event, cubeSize])

  const retry = useCallback(() => {
    setError(null)
    setFillVersion((version) => version + 1)
  }, [])

  const list = (offset && history.at(-offset)?.list) || null

  return {
    scramble: offset ? history.at(-offset)?.text ?? null : slots[0],
    seedNumber: offset ? history.at(-offset)?.number ?? null : seed && !placeholder ? liveNumber : null,
    nextScramble: offset > 1 ? history.at(1 - offset)?.text ?? null : offset ? slots[0] : slots[1],
    replay: (scrambles) => {
      const texts = (typeof scrambles === 'string' ? [scrambles] : scrambles).filter((text) => text.trim())
      if (placeholder || !texts.length) return
      const entries = texts.map((text, index): HistoryEntry =>
        texts.length > 1 ? { text, number: null, list: { position: index + 1, total: texts.length } } : { text, number: null })
      // Insert immediately before the displayed scramble. Next resumes the existing queue.
      setHistory(past => {
        const index = past.length - offset
        const next = [...past.slice(0, index), ...entries, ...past.slice(index)]
        // Only scrambles already passed make room, never ones still to come.
        return next.slice(Math.max(0, Math.min(index, next.length - HISTORY_LIMIT)))
      })
      setOffset(offset + entries.length)
    },
    list,
    leaveList: () => {
      if (list) setOffset(Math.max(0, offset - (list.total - list.position + 1)))
    },
    hasPrevious: offset < history.length,
    previous: () => setOffset((value) => Math.min(value + 1, history.length)),
    isLoading: isGenerating || (slots[0] === null && error === null),
    error,
    advance,
    retry,
    recoveryRequired: failureCount >= FAILURES_BEFORE_RELOAD,
  }
}
