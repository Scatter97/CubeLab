import type { Session, Solve } from '../types'

export const MAX_TAG_LENGTH = 30
export const MAX_SOLVE_TAGS = 10

/** Suggested while the user has only a few tags of their own. */
export const STARTER_TAGS: readonly string[] = ['new cube', 'lockup', 'pop', 'lucky']

export interface TagCount {
  tag: string
  count: number
}

/** Tags match without regard to capital letters. */
export function tagKey(tag: string): string {
  return tag.toLowerCase()
}

/** Tags are one line without commas, so a comma can separate them everywhere. */
export function normalizeTag(value: string): string {
  const line = value.normalize('NFC').replace(/[\s,\p{Cc}]+/gu, ' ').trim()
  return Array.from(line).slice(0, MAX_TAG_LENGTH).join('').trim()
}

/** The tags of a stored or imported solve that can be used. Never throws. */
export function parseTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const tags = new Map<string, string>()
  for (const item of value) {
    if (tags.size === MAX_SOLVE_TAGS) break
    const tag = typeof item === 'string' ? normalizeTag(item) : ''
    if (tag && !tags.has(tagKey(tag))) tags.set(tagKey(tag), tag)
  }
  return [...tags.values()]
}

export function hasTag(solve: Pick<Solve, 'tags'>, tag: string): boolean {
  const key = tagKey(tag)
  return solve.tags?.some((candidate) => tagKey(candidate) === key) ?? false
}

/** Every tag in use, most used first. Spellings that differ only in case count as one. */
export function countTags(solves: Iterable<Pick<Solve, 'tags'>>): TagCount[] {
  const counts = new Map<string, TagCount>()
  for (const { tags } of solves) {
    for (const tag of tags ?? []) {
      const entry = counts.get(tagKey(tag))
      if (entry) entry.count += 1
      else counts.set(tagKey(tag), { tag, count: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

export function countSessionTags(sessions: readonly Session[]): TagCount[] {
  return countTags(sessions.flatMap((session) => session.solves))
}

/** Tags to offer for a solve, matching what has been typed so far. */
export function suggestTags(solve: Pick<Solve, 'tags'>, known: readonly TagCount[], typed: string): string[] {
  const own = known.map(({ tag }) => tag)
  const ownKeys = new Set(own.map(tagKey))
  const all = own.length < STARTER_TAGS.length
    ? [...own, ...STARTER_TAGS.filter((tag) => !ownKeys.has(tag))]
    : own
  const query = tagKey(normalizeTag(typed))
  return all.filter((tag) => tagKey(tag).includes(query) && !hasTag(solve, tag))
}

/**
 * Adds or removes one tag. Returns null when nothing changes. The result has no
 * `tags` field when none are left, like a solve that never had any.
 */
export function withTag(solve: Solve, tag: string, present: boolean): Solve | null {
  const name = normalizeTag(tag)
  const tags = solve.tags ?? []
  if (!name || hasTag(solve, name) === present) return null
  if (present) return tags.length < MAX_SOLVE_TAGS ? { ...solve, tags: [...tags, name] } : null
  const { tags: _tags, ...rest } = solve
  const left = tags.filter((candidate) => tagKey(candidate) !== tagKey(name))
  return left.length > 0 ? { ...rest, tags: left } : rest
}
