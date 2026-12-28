import { useCallback, useMemo, useRef, useState } from 'react'
import {
  clampSeedNumber,
  formatSeedCode,
  loadStoredSeed,
  parseSeedCode,
  saveStoredSeed,
  SEED_VERSION,
  type StoredSeed,
} from '../lib/scrambleSeed'

export interface ActiveScrambleSeed {
  seed: string
  /** Changes on every start, so starting the same seed again resets the queue. */
  run: number
  position: (key: string) => number
  setPosition: (key: string, number: number) => void
}

export interface ScrambleSeedController {
  active: ActiveScrambleSeed | null
  /** The full code to share, or null while scrambles are random. */
  code: string | null
  /** A code that an update to CubeLab ended, until it is dismissed or replaced. */
  endedCode: string | null
  /** Returns a message when the code cannot be used. */
  start: (code: string, positionKey: string, number: number) => string | null
  stop: () => void
}

export function useScrambleSeed(): ScrambleSeedController {
  const [initial] = useState(loadStoredSeed)
  const current = initial?.version === SEED_VERSION ? initial : null
  const [session, setSession] = useState<{ seed: string; run: number } | null>(
    current && { seed: current.seed, run: 0 },
  )
  const [endedCode, setEndedCode] = useState(
    initial && !current ? formatSeedCode(initial.seed, initial.version) : null,
  )
  const stored = useRef<StoredSeed | null>(current)

  const setPosition = useCallback((key: string, number: number) => {
    if (!stored.current) return
    stored.current = {
      ...stored.current,
      positions: { ...stored.current.positions, [key]: number },
    }
    saveStoredSeed(stored.current)
  }, [])

  const active = useMemo<ActiveScrambleSeed | null>(() => session && {
    ...session,
    position: (key) => stored.current?.positions[key] ?? 1,
    setPosition,
  }, [session, setPosition])

  const start = useCallback((code: string, positionKey: string, number: number) => {
    const parsed = parseSeedCode(code)
    if (!parsed.ok) return parsed.message
    // The same seed keeps its place in the other events.
    const positions = stored.current?.seed === parsed.seed ? stored.current.positions : {}
    stored.current = {
      version: SEED_VERSION,
      seed: parsed.seed,
      positions: { ...positions, [positionKey]: clampSeedNumber(number) },
    }
    saveStoredSeed(stored.current)
    setEndedCode(null)
    setSession((previous) => ({ seed: parsed.seed, run: (previous?.run ?? 0) + 1 }))
    return null
  }, [])

  const stop = useCallback(() => {
    stored.current = null
    saveStoredSeed(null)
    setEndedCode(null)
    setSession(null)
  }, [])

  return { active, code: session && formatSeedCode(session.seed), endedCode, start, stop }
}
