export interface VersionEntry {
  /** The full release version, as in `src/release.json`: 0.09.261227:3. */
  version: string
  title: string
  changes: string[]
}

export interface MainVersion {
  /** The part before the date: 0.09. */
  number: string
  /** The first release of this main version, which says what it is about. */
  release: VersionEntry
  /** Every later release of this main version, newest first. */
  patches: VersionEntry[]
}

/** Groups `src/versionHistory.json`, which lists every release newest first. */
export function groupVersions(history: readonly VersionEntry[]): MainVersion[] {
  const versions: MainVersion[] = []
  for (const entry of history) {
    const number = entry.version.split('.', 2).join('.')
    const current = versions.at(-1)
    if (current?.number === number) {
      current.patches.push(current.release)
      current.release = entry
    } else {
      versions.push({ number, release: entry, patches: [] })
    }
  }
  return versions
}
