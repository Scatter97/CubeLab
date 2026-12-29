import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpenAboutContext } from '../hooks/useOpenAbout'
import { CUBELAB_VERSION } from '../lib/version'
import { groupVersions } from '../lib/versionHistory'
import history from '../versionHistory.json'
import { AppVersion } from './AppVersion'
import { VersionHistory } from './VersionHistory'

afterEach(cleanup)

describe('VersionHistory', () => {
  it('loads when opened and nests every patch under its main version', async () => {
    render(<VersionHistory />)
    const details = screen.getByTestId<HTMLDetailsElement>('version-history')
    expect(details.open).toBe(false)
    expect(within(details).queryByText(CUBELAB_VERSION)).toBeNull()

    details.open = true
    fireEvent(details, new Event('toggle'))
    await within(details).findByText(CUBELAB_VERSION)

    const versions = groupVersions(history)
    const shown = [...details.querySelectorAll<HTMLDetailsElement>('details')]
    expect(shown).toHaveLength(versions.length)
    for (const [index, { number, release, patches }] of versions.entries()) {
      const main = shown[index]!
      expect(main.open).toBe(false)
      expect(main.querySelector('summary')).toHaveTextContent(`${number}${release.title}`)
      const items = [...main.querySelectorAll('ol > li')]
      expect(items).toHaveLength(patches.length)
      for (const [place, patch] of patches.entries()) {
        expect(items[place]).toHaveTextContent(`${patch.version}${patch.title}${patch.changes.join('')}`)
      }
    }
  })

  it('closes the open versions when it is closed', async () => {
    render(<VersionHistory />)
    const details = screen.getByTestId<HTMLDetailsElement>('version-history')
    const toggle = (open: boolean) => {
      details.open = open
      fireEvent(details, new Event('toggle'))
    }
    toggle(true)
    await within(details).findByText(CUBELAB_VERSION)
    const versions = [...details.querySelectorAll<HTMLDetailsElement>('details')]
    versions[0]!.open = true
    versions[2]!.open = true

    toggle(false)
    toggle(true)
    expect(versions.filter(({ open }) => open)).toEqual([])
  })
})

describe('AppVersion', () => {
  it('opens About when it can, and is plain text while locked or loading', () => {
    const openAbout = vi.fn()
    const { rerender } = render(<OpenAboutContext value={openAbout}><AppVersion /></OpenAboutContext>)
    fireEvent.click(screen.getByRole('button', { name: `CubeLab version ${CUBELAB_VERSION}. About CubeLab` }))
    expect(openAbout).toHaveBeenCalledOnce()

    rerender(<OpenAboutContext value={openAbout}><AppVersion placeholder /></OpenAboutContext>)
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<OpenAboutContext value={null}><AppVersion /></OpenAboutContext>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByTestId('app-version')).toHaveTextContent(CUBELAB_VERSION)
  })
})
