import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SolveTagsContext } from '../hooks/useSolveTags'
import { countTags, withTag } from '../lib/solveTags'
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
  return <SolveTagsContext value={{ getTags: () => countTags(solves), setTag }}>{children(solves)}</SolveTagsContext>
}

function renderEditor({ tags, others = [], save = () => true, startOpen = true }: {
  tags?: string[]
  others?: string[][]
  save?: Save
  startOpen?: boolean
} = {}) {
  const spy = vi.fn(save)
  const onNotify = vi.fn()
  const view = render(
    <Harness initial={[solve('a', tags), ...others.map((entry, i) => solve(`other-${i}`, entry))]} save={spy}>
      {(solves) => <TagEditor solve={solves[0]!} startOpen={startOpen} onNotify={onNotify} />}
    </Harness>,
  )
  return { save: spy, onNotify, ...view }
}

const input = () => screen.getByRole('textbox', { name: 'New tag' })
const shown = () => screen.queryAllByRole('button', { name: /^Remove tag/ }).map((button) => button.parentElement!.textContent)
const type = (value: string) => fireEvent.change(input(), { target: { value } })

describe('TagEditor', () => {
  it('adds typed tags with Enter, Add or a comma, and hides the box on an empty Enter', () => {
    const { save } = renderEditor()
    type(' new cube ')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(input()).toHaveValue('')
    type('lockup')
    act(() => screen.getByRole('button', { name: 'Add' }).focus())
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(input()).toHaveFocus()
    type('pop,')
    expect(shown()).toEqual(['new cube', 'lockup', 'pop'])
    // Typing a tag the solve already has changes nothing.
    type('POP')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(save).toHaveBeenCalledTimes(3)

    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('button', { name: '+ Add tag' })).toBeVisible()
  })

  it('splits a pasted list', () => {
    renderEditor()
    type('a, b ,, c')
    expect(shown()).toEqual(['a', 'b', 'c'])
  })

  it('suggests tags from other solves, and one press adds only that tag', () => {
    const { save } = renderEditor({ others: [['bad cross', 'pop'], ['bad cross']] })
    const names = () => within(screen.getByRole('group', { name: 'Suggested tags' })).getAllByRole('button').map((button) => button.textContent)
    expect(names().slice(0, 2)).toEqual(['+ bad cross', '+ pop'])
    type('ba')
    expect(names()).toEqual(['+ bad cross'])
    fireEvent.click(screen.getByRole('button', { name: 'Add tag bad cross' }))
    expect(save.mock.calls).toEqual([['a', 'bad cross', true]])
    expect(input()).toHaveValue('')
    expect(names()).not.toContain('+ bad cross')
  })

  it('removes a tag and moves keyboard focus to the way to add one', () => {
    renderEditor({ tags: ['lockup', 'pop'], startOpen: false })
    fireEvent.click(screen.getByRole('button', { name: 'Remove tag lockup' }))
    expect(shown()).toEqual(['pop'])
    expect(screen.getByRole('button', { name: '+ Add tag' })).toHaveFocus()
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
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add tags' }))
    act(() => screen.getByRole('menuitem', { name: 'Add tags' }).focus())
    fireEvent.keyDown(document.activeElement!, { key: 'l' })
    expect(input()).toHaveFocus()
    expect(screen.queryByRole('textbox', { name: 'Solve comment' })).toBeNull()

    type('lockup')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(screen.getAllByTestId('history-main')[0]).toHaveTextContent('lockup')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('adds a tag from the solve card, where typing still starts a comment', () => {
    renderHistory({ view: 'averages' })
    expect(screen.getByRole('button', { name: /^Solve 1, 12.34, tagged pop\./ })).toBeVisible()
    fireEvent.click(screen.getByTestId('latest-main'))
    fireEvent.keyDown(document, { key: 'x' })
    expect(screen.getByRole('textbox', { name: 'Solve comment' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '+ Add tag' }))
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
