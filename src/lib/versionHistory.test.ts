import { describe, expect, it } from 'vitest'
import history from '../versionHistory.json'
import { CUBELAB_VERSION } from './version'
import { groupVersions } from './versionHistory'

describe('version history', () => {
  it('starts with the current release', () => {
    // A new release needs its own entry at the top of src/versionHistory.json.
    expect(history[0]?.version).toBe(CUBELAB_VERSION)
  })

  it('lists every release once, newest first, each with a title and a change log', () => {
    const order = history.map(({ version }) => {
      expect(version).toMatch(/^\d+\.\d{2}\.\d{6}:\d+$/)
      return version.split(/[.:]/).map(Number)
    })
    for (const [index, older] of order.slice(1).entries()) {
      const newer = order[index]!
      const changed = newer.findIndex((part, place) => part !== older[place])
      expect(newer[changed], history[index]!.version).toBeGreaterThan(older[changed]!)
    }
    for (const { version, title, changes } of history) {
      expect(title.trim(), version).not.toBe('')
      expect(changes.length, version).toBeGreaterThan(0)
      expect(changes.every((change) => change.trim()), version).toBe(true)
      expect(new Set(changes).size, version).toBe(changes.length)
    }
  })

  it('puts patches under the main version they belong to', () => {
    const entry = (version: string) => ({ version, title: version, changes: ['Change.'] })
    const versions = ['0.03.261211:0', '0.02.261211:1', '0.02.261210:1', '0.02.261210:0', '0.01.261104:1'].map(entry)
    expect(groupVersions(versions)).toEqual([
      { number: '0.03', release: versions[0], patches: [] },
      { number: '0.02', release: versions[3], patches: [versions[1], versions[2]] },
      { number: '0.01', release: versions[4], patches: [] },
    ])
  })
})
