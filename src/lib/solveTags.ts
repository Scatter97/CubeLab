import type { Session, Solve } from '../types'
import { hasLastLayerSteps } from './events'

export const MAX_TAG_LENGTH = 30
export const MAX_SOLVE_TAGS = 10

/** Suggested while the user has only a few tags of their own. */
export const STARTER_TAGS: readonly string[] = ['new cube', 'lockup', 'pop', 'lucky']

/** Always offered on puzzles with these steps. */
export const SKIP_TAGS: readonly string[] = ['OLL Skip', 'PLL Skip']

export interface TagCount {
  tag: string
  count: number
}

/** Tags are one line without commas, so a comma can separate them everywhere. */
export function normalizeTag(value: string): string {
  const line = value.normalize('NFC').replace(/[\s,\p{Cc}]+/gu, ' ').trim()
  return Array.from(line).slice(0, MAX_TAG_LENGTH).join('').trim()
}

/** The tags of a stored or imported solve that can be used. Capital letters matter. Never throws. */
export function parseTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const tags = new Set<string>()
  for (const item of value) {
    if (tags.size === MAX_SOLVE_TAGS) break
    const tag = typeof item === 'string' ? normalizeTag(item) : ''
    if (tag) tags.add(tag)
  }
  return [...tags]
}

export function hasTag(solve: Pick<Solve, 'tags'>, tag: string): boolean {
  return solve.tags?.includes(tag) ?? false
}

/** Every tag in use, most used first. */
export function countTags(solves: Iterable<Pick<Solve, 'tags'>>): TagCount[] {
  const counts = new Map<string, TagCount>()
  for (const { tags } of solves) {
    for (const tag of tags ?? []) {
      const entry = counts.get(tag)
      if (entry) entry.count += 1
      else counts.set(tag, { tag, count: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

export function countSessionTags(sessions: readonly Session[]): TagCount[] {
  return countTags(sessions.flatMap((session) => session.solves))
}

/**
 * Every tag in use, last used first. A solve records when its tags last changed;
 * imported ones count from the solve itself. Later tags on one solve are newer.
 */
export function recentTags(sessions: readonly Session[]): string[] {
  const recent = new Map<string, { tag: string; at: number; position: number }>()
  for (const { solves } of sessions) {
    for (const { tags, createdAt, fieldUpdates } of solves) {
      if (!tags) continue
      const at = fieldUpdates?.tags?.updatedAt ?? createdAt
      tags.forEach((tag, position) => {
        const entry = recent.get(tag)
        if (!entry) recent.set(tag, { tag, at, position })
        else if (at > entry.at || (at === entry.at && position > entry.position)) Object.assign(entry, { at, position })
      })
    }
  }
  return [...recent.values()]
    .sort((a, b) => b.at - a.at || b.position - a.position || a.tag.localeCompare(b.tag))
    .map(({ tag }) => tag)
}

/**
 * Tags to offer for a solve, matching what has been typed so far: the last used
 * ones, always with the skips its puzzle can have. `own` is from `recentTags`.
 */
export function suggestTags(
  solve: Pick<Solve, 'tags' | 'event'>, own: readonly string[], typed: string, limit = Infinity,
): string[] {
  const presets = hasLastLayerSteps(solve.event) ? SKIP_TAGS : []
  const extra = own.length < STARTER_TAGS.length ? [...presets, ...STARTER_TAGS] : presets
  const query = normalizeTag(typed).toLowerCase()
  const matches = [...own, ...extra.filter((tag) => !own.includes(tag))]
    .filter((tag) => tag.toLowerCase().includes(query) && !hasTag(solve, tag))
  let room = limit - matches.filter((tag) => presets.includes(tag)).length
  return matches.filter((tag) => presets.includes(tag) || room-- > 0)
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
  const left = tags.filter((candidate) => candidate !== name)
  return left.length > 0 ? { ...rest, tags: left } : rest
}

const sameTags = (left: readonly string[], right: readonly string[]) => left.join() === right.join()

/** `tags` with one renamed in place. It joins the new name where both are present. */
export function renameInTags(tags: readonly string[], from: string, to: string): string[] {
  return [...new Set(tags.map((tag) => tag === from ? to : tag))]
}

/** Repeats the change from `before` to `after` on tags that may have changed since. */
export function reapplyTags(before: readonly string[], after: readonly string[], current: readonly string[]): string[] {
  if (sameTags(before, current)) return [...after]
  const removed = before.filter((tag) => !after.includes(tag))
  const added = after.filter((tag) => !before.includes(tag))
  return parseTags([...current.filter((tag) => !removed.includes(tag)), ...added])
}

export interface TagRenamePlan {
  from: string
  to: string
  /** Solves that have the old name. */
  count: number
  /** The other tag that already has the new name, which the two become. */
  joins: TagCount | null
}

/** What renaming would do, or null when there is nothing to rename. */
export function planTagRename(sessions: readonly Session[], from: string, typed: string): TagRenamePlan | null {
  const name = normalizeTag(typed)
  const counts = countSessionTags(sessions)
  const old = counts.find(({ tag }) => tag === from)
  if (!name || !old || name === from) return null
  const joins = counts.find(({ tag }) => tag === name) ?? null
  return { from, to: name, count: old.count, joins }
}
