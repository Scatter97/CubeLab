export const TYPEAHEAD_TIMEOUT_MS = 800

export interface TypeaheadState {
  readonly query: string
  readonly at: number
}

export const EMPTY_TYPEAHEAD_STATE: TypeaheadState = { query: '', at: 0 }

/** Normalizes text for case-insensitive matching where ASCII `x` matches `×`. */
export function normalizeTypeaheadText(value: string): string {
  return value.toLocaleLowerCase().replace(/[×✕✖]/g, 'x')
}

function isActiveBuffer(state: TypeaheadState, now: number): boolean {
  return state.query.length > 0 && now - state.at <= TYPEAHEAD_TIMEOUT_MS
}

/**
 * Returns true when a keystroke should feed an active dropdown's typeahead
 * buffer. Leading Space is left to native button/checkbox activation while
 * mid-query Space continues multi-word names like `3x3 oh`.
 */
export function isTypeaheadKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>,
  state: TypeaheadState,
  now: number,
): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  const active = isActiveBuffer(state, now)
  if (event.key === 'Backspace') return active
  if (event.key.length !== 1) return false
  if (event.key === ' ') return active
  return true
}

/**
 * Advances a dropdown's typeahead state and returns the matching item index,
 * or `-1` if no item starts with the active query. Repeating a single letter
 * with no doubled-letter prefix match cycles forward through matching items.
 */
export function advanceTypeahead<T>(
  items: readonly T[],
  getLabel: (item: T) => string,
  currentIndex: number,
  key: string,
  state: TypeaheadState,
  now: number,
): { nextState: TypeaheadState; matchIndex: number } {
  if (items.length === 0) {
    return { nextState: EMPTY_TYPEAHEAD_STATE, matchIndex: -1 }
  }

  if (key === 'Backspace') {
    const nextQuery = state.query.slice(0, -1)
    if (!nextQuery) {
      return { nextState: EMPTY_TYPEAHEAD_STATE, matchIndex: -1 }
    }
    const normalized = normalizeTypeaheadText(nextQuery)
    const matchIndex = items.findIndex((item) =>
      normalizeTypeaheadText(getLabel(item)).startsWith(normalized),
    )
    return { nextState: { query: nextQuery, at: now }, matchIndex }
  }

  const active = isActiveBuffer(state, now)
  const candidateQuery = active ? `${state.query}${key}` : key
  const normalizedCandidate = normalizeTypeaheadText(candidateQuery)

  const matchIndex = items.findIndex((item) =>
    normalizeTypeaheadText(getLabel(item)).startsWith(normalizedCandidate),
  )
  if (matchIndex >= 0) {
    return { nextState: { query: candidateQuery, at: now }, matchIndex }
  }

  const single = normalizeTypeaheadText(key)
  if (
    active &&
    key !== ' ' &&
    single.length === 1 &&
    Array.from(normalizedCandidate).every((char) => char === single)
  ) {
    const start = (Math.max(currentIndex, -1) + 1) % items.length
    for (let offset = 0; offset < items.length; offset += 1) {
      const idx = (start + offset) % items.length
      if (normalizeTypeaheadText(getLabel(items[idx]!)).startsWith(single)) {
        return { nextState: { query: key, at: now }, matchIndex: idx }
      }
    }
    return { nextState: { query: key, at: now }, matchIndex: -1 }
  }

  return { nextState: { query: candidateQuery, at: now }, matchIndex: -1 }
}
