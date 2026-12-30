import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../types'
import { TagSettings } from './TagSettings'

afterEach(cleanup)

const session = (id: string, ...tags: string[][]): Session => ({
  id, name: id, event: '333', createdAt: 1, updatedAt: 1,
  solves: tags.map((entry, index) => ({
    id: `${id}-${index}`, event: '333', rawMs: 10_000, penalty: 'none', scramble: 'R', comment: '', createdAt: 1, tags: entry,
  })),
})
const sessions = [session('a', ['lockup'], ['lockup', 'pop']), session('b', ['lockup'])]

describe('TagSettings', () => {
  it('lists the tags of every session with their solves', () => {
    render(<TagSettings sessions={sessions} status={null} onRename={vi.fn()} />)
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['lockup3 solvesRename', 'pop1 solveRename'])
  })

  it('renames with Enter, and leaves the box with Escape without closing the window', () => {
    const onRename = vi.fn()
    const outside = vi.fn()
    render(<div role="presentation" onKeyDown={outside}><TagSettings sessions={sessions} status={null} onRename={onRename} /></div>)
    fireEvent.click(screen.getByRole('button', { name: 'Rename pop' }))
    const input = screen.getByRole('textbox', { name: 'New name for pop' })
    expect(input).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(false)
    expect(outside).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Rename pop' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' piece popped ' } })
    fireEvent.submit(screen.getByRole('textbox').closest('form')!)
    expect(onRename.mock.calls).toEqual([[{ from: 'pop', to: 'piece popped', count: 1, joins: null }]])
  })

  it('says so before a name that is taken', () => {
    const onRename = vi.fn()
    render(<TagSettings sessions={sessions} status={null} onRename={onRename} />)
    fireEvent.click(screen.getByRole('button', { name: 'Rename pop' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'lockup' } })
    expect(within(screen.getByRole('list')).getByText('“lockup” already exists on 3 solves.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Merge…' }))
    expect(onRename).toHaveBeenCalledWith({ from: 'pop', to: 'lockup', count: 1, joins: { tag: 'lockup', count: 3 } })
  })
})
