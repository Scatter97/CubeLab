import { useState } from 'react'
import { groupVersions, type MainVersion, type VersionEntry } from '../lib/versionHistory'

function Changes({ entry }: { entry: VersionEntry }) {
  return (
    <ul className="version-changes">
      {entry.changes.map((change) => <li key={change}>{change}</li>)}
    </ul>
  )
}

function MainVersionDetails({ version: { number, release, patches } }: { version: MainVersion }) {
  return (
    <details className="version-main">
      <summary>
        <span className="version-number">{number}</span>
        <span className="version-title">{release.title}</span>
      </summary>
      <p className="version-number">{release.version}</p>
      <Changes entry={release} />
      {patches.length ? (
        <>
          <p className="version-patches-heading">Patches ({patches.length})</p>
          <ol className="version-patches">
            {patches.map((patch) => (
              <li key={patch.version}>
                <p className="version-number">{patch.version}</p>
                <p className="version-title">{patch.title}</p>
                <Changes entry={patch} />
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </details>
  )
}

/** Every released version with its change log. Loads when first opened. */
export function VersionHistory() {
  const [versions, setVersions] = useState<MainVersion[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = () => {
    setFailed(false)
    import('../versionHistory.json').then(
      (history) => setVersions(groupVersions(history.default)),
      () => setFailed(true),
    )
  }

  return (
    <details
      className="version-history"
      data-testid="version-history"
      onToggle={({ currentTarget }) => {
        if (!currentTarget.open) {
          // Reopening starts with every version closed.
          for (const version of currentTarget.querySelectorAll('details')) version.open = false
        } else if (!versions) load()
      }}
    >
      <summary>
        <span data-search-action data-keywords="version history changelog change log patches what's new">Versions</span>
      </summary>
      {versions?.map((version) => <MainVersionDetails key={version.number} version={version} />)
        ?? <p className="version-status" role="status">
          {failed ? 'The version history did not load. Reload CubeLab and try again.' : 'Loading versions…'}
        </p>}
    </details>
  )
}
