import { createContext, useContext } from 'react'

/** Stable for the life of the page, so a new solve never re-renders its readers. */
interface SolveTags {
  /** Every tag in use right now, last used first. */
  getTags: () => string[]
  /** Adds or removes one tag. Returns whether the change reached durable storage. */
  setTag: (solveId: string, tag: string, present: boolean) => boolean | Promise<boolean>
}

/** Null where tags are shown but cannot be edited. */
export const SolveTagsContext = createContext<SolveTags | null>(null)

export const useSolveTags = () => useContext(SolveTagsContext)
