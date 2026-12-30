import { isSiteResetInProgress } from './siteReset'

/**
 * The version every seed code carries, such as the 2 in `friday.2`. Two copies
 * of CubeLab give the same scrambles only when this matches.
 *
 * Raise it whenever a seed starts giving a different scramble for any event:
 * after a cubing.js update that changes `tests/fixtures/seed-scrambles.json`, or after an
 * edit to `seededRandom.ts`, `practiceScramble.ts`, `seededScrambleKey` or the
 * Fewest Moves scrambles in `scramble.ts`. Version 2 changed Fewest Moves.
 */
export const SEED_VERSION = 2

/**
 * The cubing.js release SEED_VERSION was checked against. A unit test fails
 * when another release is installed, so an update cannot skip that check.
 */
export const SEED_CUBING_VERSION = '0.66.1'

export const SEED_MAX_LENGTH = 24
export const SEED_MAX_NUMBER = 9999
export const SEED_STORAGE_KEY = 'cubelab:scrambleSeed:v1'

/** Identifies one seeded scramble. Numbers start at 1 for each event. */
export interface SeededScramble {
  seed: string
  number: number
}

export type SeedCodeResult =
  | { ok: true; seed: string }
  | { ok: false; message: string }

export function formatSeedCode(seed: string, version = SEED_VERSION): string {
  return `${seed}.${version}`
}

/** Reads `friday` or a full code such as `friday.2`. Case and outer spaces are ignored. */
export function parseSeedCode(text: string): SeedCodeResult {
  const match = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.(\d{1,6}))?$/.exec(
    text.trim().toLowerCase().replace(/[\s_]+/g, '-'),
  )
  if (!match || match[1]!.length > SEED_MAX_LENGTH) {
    return {
      ok: false,
      message: `Use up to ${SEED_MAX_LENGTH} letters, numbers and hyphens.`,
    }
  }
  if (match[2] !== undefined && Number(match[2]) !== SEED_VERSION) {
    const newer = Number(match[2]) > SEED_VERSION
    return {
      ok: false,
      message: newer
        ? `This code is from a newer CubeLab. Reload this page to update, then try again.`
        : `This code is from an older CubeLab, which gives different scrambles. Ask for a new code after they reload.`,
    }
  }
  return { ok: true, seed: match[1]! }
}

export function clampSeedNumber(value: number): number {
  return Number.isFinite(value)
    ? Math.min(SEED_MAX_NUMBER, Math.max(1, Math.floor(value)))
    : 1
}

/** N×N keeps one position for each size. */
export function seedPositionKey(event: string, cubeSize?: number): string {
  return event === 'cubennn' ? `${event}:${cubeSize ?? ''}` : event
}

/**
 * Each scramble depends only on its own key, so skipping one or changing event
 * never moves people out of step. `leg` numbers the cubes of a multi-blind
 * attempt and the puzzles of a relay.
 */
export function seededScrambleKey(
  { seed, number }: SeededScramble,
  event: string,
  cubeSize?: number,
  leg = 0,
): string {
  return ['cubelab', SEED_VERSION, seed, seedPositionKey(event, cubeSize), number, leg].join('/')
}

export interface StoredSeed {
  version: number
  seed: string
  /** The scramble to show next, by event. Absent events start at 1. */
  positions: Record<string, number>
}

export function loadStoredSeed(): StoredSeed | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SEED_STORAGE_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null) return null
    const { version, seed, positions } = value as Record<string, unknown>
    if (typeof version !== 'number' || typeof seed !== 'string') return null
    const parsed = parseSeedCode(seed)
    if (!parsed.ok || parsed.seed !== seed) return null
    const entries = typeof positions === 'object' && positions !== null
      ? Object.entries(positions).filter((entry): entry is [string, number] =>
          typeof entry[1] === 'number')
      : []
    return {
      version,
      seed,
      positions: Object.fromEntries(entries.map(([key, n]) => [key, clampSeedNumber(n)])),
    }
  } catch {
    return null
  }
}

/** This device only, like the Draw Scramble view. Not part of a backup. */
export function saveStoredSeed(value: StoredSeed | null): void {
  try {
    if (isSiteResetInProgress()) return
    if (value) localStorage.setItem(SEED_STORAGE_KEY, JSON.stringify(value))
    else localStorage.removeItem(SEED_STORAGE_KEY)
  } catch {
    // The seed still works until this page closes.
  }
}
