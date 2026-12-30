import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SolveTagsContext } from '../hooks/useSolveTags'
import { recentTags, withTag } from '../lib/solveTags'
import type { Solve } from '../types'
import { SolveHistory } from './SolveHistory'
import { TagEditor } from './SolveTags'

afterEach(cleanup)

const solve = (id: string, tags?: string[]): Solve => ({
  id, event: '333', rawMs: 12_340, penalty: 'none', scramble: 'R U', comment: '', createdAt: 1_700_000_000_000,
  ...(tags ? { tags } : {}),
})

type Save = (id: string, tag: string, present: boolean) => boolean | Promise<boolean>

/** Holds the solves as the app does, and applies an edit once it is saved. */
function Harness({ initial, save, children }: {
  initial: Solve[]
  save: Save
  children: (solves: Solve[]) => React.ReactNode
}) {
  const [solves, setSolves] = useState(initial)
  const setTag: Save = (id, tag, present) => {
    const apply = (ok: boolean) => {
      if (ok) setSolves((current) => current.map((item) => item.id === id ? withTag(item, tag, present) ?? item : item))
      return ok
    }
    const saved = save(id, tag, present)
    return typeof saved === 'boolean' ? apply(saved) : saved.then(apply)
  }
  return <SolveTagsContext value={{ getTags: () => recentTags([{ id: 's', name: 'S', event: '333', createdAt: 1, updatedAt: 1, solves }]), setTag }}>{children(solves)}</SolveTagsContext>
}

function renderEditor({ tags, others = [], save = () => true, open = true }: {
  tags?: string[]
  others?: string[][]
  save?: Save
  open?: boolean
} = {}) {
  const spy = vi.fn(save)
  const onNotify = vi.fn()
  const onDone = vi.fn()
  const view = render(
    <Harness initial={[solve('a', tags), ...others.map((entry, i) => solve(`other-${i}`, entry))]} save={spy}>
      {(solves) => <TagEditor solve={solves[0]!} onNotify={onNotify} onDone={onDone} />}
    </Harness>,
  )
  if (open) fireEvent.click(newTag())
  return { save: spy, onNotify, onDone, ...view }
}

const newTag = () => screen.getByRole('button', { name: 'New tag' })
const suggested = () => within(screen.getByRole('group', { name: 'Suggested tags' })).getAllByRole('button').map((button) => button.textContent)
const input = () => screen.getByRole('textbox', { name: 'New tag' })
const shown = () => screen.queryAllByRole('button', { name: /^Remove tag/ }).map((button) => button.parentElement!.textContent)
const type = (value: string) => fireEvent.change(input(), { target: { value } })

describe('TagEditor', () => {
  it('adds typed tags with Add, a comma or Enter, which also closes the menu', () => {
    const { save, onDone } = renderEditor()
    type(' new cube ,')
    expect(input()).toHaveValue('')
    type('lockup')
    act(() => screen.getByRole('button', { name: 'Add' }).focus())
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(input()).toHaveFocus()
    type('pop,')
    expect(shown()).toEqual(['new cube', 'lockup', 'pop'])
    // Typing a tag the solve already has changes nothing.
    type('pop')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(save).toHaveBeenCalledTimes(3)
    expect(onDone).toHaveBeenCalledTimes(1)
    type('lucky')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(save).toHaveBeenLastCalledWith('a', 'lucky', true)
    expect(onDone).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(onDone).toHaveBeenCalledTimes(3)
    expect(save).toHaveBeenCalledTimes(4)
  })

  it('splits a pasted list', () => {
    renderEditor()
    type('a, b ,, c')
    expect(shown()).toEqual(['a', 'b', 'c'])
  })

  it('suggests tags from other solves, and one press adds only that tag', () => {
    const { save } = renderEditor({ others: [['bad cross', 'pop'], ['bad cross']] })
    const names = suggested
    expect(names()).toContain('+ bad cross')
    type('ba')
    expect(names()).toEqual(['+ bad cross'])
    fireEvent.click(screen.getByRole('button', { name: 'Add tag bad cross' }))
    expect(save.mock.calls).toEqual([['a', 'bad cross', true]])
    expect(input()).toHaveValue('')
    expect(names()).not.toContain('+ bad cross')
  })

  it('adds the focused pill with Enter and closes the menu, while a click keeps it open', () => {
    const { save, onDone } = renderEditor({ open: false })
    fireEvent.click(screen.getByRole('button', { name: 'Add tag OLL Skip' }))
    expect(onDone).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Add tag pop' }), { key: 'Enter' })
    expect(save.mock.calls).toEqual([['a', 'OLL Skip', true], ['a', 'pop', true]])
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('shows five tags and a last + without opening the box', () => {
    const { save } = renderEditor({ open: false, others: [['a', 'b', 'c', 'd', 'e', 'PLL Skip']] })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(suggested()).toEqual(['+ PLL Skip', '+ e', '+ d', '+ c', '+ OLL Skip', '+'])
    fireEvent.click(screen.getByRole('button', { name: 'Add tag e' }))
    expect(save.mock.calls).toEqual([['a', 'e', true]])
    expect(suggested()).toEqual(['+ PLL Skip', '+ d', '+ c', '+ b', '+ OLL Skip', '+'])
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('removes a tag and moves keyboard focus to the way to add one', () => {
    renderEditor({ tags: ['lockup', 'pop'], open: false })
    fireEvent.click(screen.getByRole('button', { name: 'Remove tag lockup' }))
    expect(shown()).toEqual(['pop'])
    expect(newTag()).toHaveFocus()
  })

  it('keeps a typed tag when focus leaves or the editor closes', () => {
    const { save, unmount } = renderEditor()
    type('lockup')
    act(() => input().focus())
    // Only the window lost focus, so the box still has it.
    fireEvent.blur(input())
    expect(save).not.toHaveBeenCalled()
    act(() => input().blur())
    expect(save).toHaveBeenLastCalledWith('a', 'lockup', true)
    type('pop')
    unmount()
    expect(save).toHaveBeenLastCalledWith('a', 'pop', true)
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('says when a tag was not saved and tries again', async () => {
    let ok = false
    const { save, onNotify, unmount } = renderEditor({ save: () => Promise.resolve(ok) })
    type('lockup')
    await act(async () => { fireEvent.keyDown(input(), { key: 'Enter' }) })
    expect(shown()).toEqual([])
    expect(screen.getByRole('alert')).toHaveTextContent('The tag “lockup” was not added.')
    ok = true
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })) })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(shown()).toEqual(['lockup'])

    save.mockRejectedValueOnce(new Error('full'))
    type('pop')
    await act(async () => { unmount() })
    expect(onNotify).toHaveBeenCalledExactlyOnceWith('Could not save the tag “pop”')
  })

  it('stops offering tags at the limit', () => {
    renderEditor({ tags: Array.from({ length: 9 }, (_, i) => `t${i}`) })
    type('last')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Suggested tags' })).toBeNull()
    expect(screen.getByText('A solve can have 10 tags.')).toBeVisible()
  })
})

describe('tags in the Solves panel', () => {
  const renderHistory = (props: Partial<React.ComponentProps<typeof SolveHistory>> = {}) => render(
    <Harness initial={[solve('a'), solve('b', ['pop'])]} save={() => true}>
      {(solves) => (
        <SolveHistory solves={solves} onSetPenalty={vi.fn()} onDelete={vi.fn()} onSetComment={vi.fn(() => true)}
          onNotify={vi.fn()} {...props} />
      )}
    </Harness>,
  )

  it('tags a solve from its menu, and typing goes to the tag box instead of a comment', () => {
    renderHistory()
    expect(screen.getAllByTestId('history-main')[1]).toHaveAccessibleName('Solve 1, 12.34, tagged pop. Open solve actions.')
    fireEvent.click(screen.getAllByTestId('history-main')[0]!)
    fireEvent.click(newTag())
    act(() => screen.getByRole('menuitem', { name: 'Add comment' }).focus())
    fireEvent.keyDown(document.activeElement!, { key: 'l' })
    expect(input()).toHaveFocus()
    expect(screen.queryByRole('textbox', { name: 'Solve comment' })).toBeNull()

    type('lockup')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getAllByTestId('history-main')[0]).toHaveTextContent('lockup')
  })

  it('adds a tag from the solve card, where typing still starts a comment', () => {
    renderHistory({ view: 'averages' })
    expect(screen.getByRole('button', { name: /^Solve 1, 12.34, tagged pop\./ })).toBeVisible()
    fireEvent.click(screen.getByTestId('latest-main'))
    fireEvent.keyDown(document, { key: 'x' })
    expect(screen.getByRole('textbox', { name: 'Solve comment' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Add tag pop' }))
    expect(screen.getByRole('button', { name: 'Remove tag pop' })).toBeVisible()
  })

  it('marks a tagged solve in the csTimer table and finds it by tag', () => {
    renderHistory({ compact: true, onOpenDetails: vi.fn() })
    expect(screen.getAllByTestId('history-main').map((row) => row.textContent)).toEqual(['212.34', '1*12.34'])
    fireEvent.click(screen.getByRole('button', { name: 'Find a solve' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pop' } })
    expect(screen.getAllByTestId('history-row')).toHaveLength(1)
  })
})
