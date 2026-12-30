import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SolveTagsContext } from '../hooks/useSolveTags'
import type { Solve } from '../types'
import { CommentTool, TagTool } from './LatestSolveTools'

const solve: Solve = {
  id: 'solve-1',
  event: '333',
  rawMs: 12_340,
  penalty: 'none',
  scramble: "R U R' U' F2 D L2 B' R2 U2",
  comment: '',
  createdAt: Date.UTC(2026, 10, 21, 13, 18),
}

const commentBox = () => screen.getByRole('textbox', { name: 'Comment on the latest solve' })

afterEach(cleanup)

describe('CommentTool', () => {
  it.each(['Enter', 'Escape'])('saves the comment and leaves the box on %s', (key) => {
    const onSetComment = vi.fn(() => true)
    render(<CommentTool solve={solve} onSetComment={onSetComment} />)

    commentBox().focus()
    fireEvent.change(commentBox(), { target: { value: 'Good cross' } })
    fireEvent.keyDown(commentBox(), { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(commentBox(), { key: 'Enter', isComposing: true })
    expect(commentBox()).toHaveFocus()
    expect(onSetComment).not.toHaveBeenCalled()

    fireEvent.keyDown(commentBox(), { key })
    expect(commentBox()).not.toHaveFocus()
    expect(onSetComment.mock.calls).toEqual([[solve.id, 'Good cross']])
  })

  it('shows a saved comment and keeps a draft with its own solve when a newer one arrives', () => {
    const onSetComment = vi.fn(() => true)
    const { rerender } = render(<CommentTool solve={{ ...solve, comment: 'Lucky' }} onSetComment={onSetComment} />)
    expect(commentBox()).toHaveValue('Lucky')

    fireEvent.change(commentBox(), { target: { value: 'Lucky skip' } })
    rerender(<CommentTool solve={{ ...solve, id: 'solve-2' }} onSetComment={onSetComment} />)
    expect(onSetComment.mock.calls).toEqual([[solve.id, 'Lucky skip']])
    expect(commentBox()).toHaveValue('')
  })

  it('keeps the draft and offers a retry when the comment cannot be saved', () => {
    const onSetComment = vi.fn(() => false)
    render(<CommentTool solve={solve} onSetComment={onSetComment} />)

    fireEvent.change(commentBox(), { target: { value: 'Keep me' } })
    fireEvent.blur(commentBox())
    expect(screen.getByRole('alert')).toHaveTextContent('Comment not saved.')
    expect(commentBox()).toHaveValue('Keep me')
    onSetComment.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('is off during a solve and without solves', () => {
    const { rerender } = render(<CommentTool solve={solve} />)
    rerender(<CommentTool solve={solve} disabled />)
    expect(commentBox()).toBeDisabled()
    rerender(<CommentTool solve={null} />)
    expect(commentBox()).toBeDisabled()
  })
})

describe('TagTool', () => {
  const setup = (saved = true) => {
    const setTag = vi.fn((_id: string, _tag: string, _present: boolean) => saved)
    const tags = { getTags: () => [], setTag }
    const onNotify = vi.fn()
    const tool = (props: { solve: Solve | null; disabled?: boolean }) =>
      <SolveTagsContext value={tags}><TagTool {...props} onNotify={onNotify} /></SolveTagsContext>
    const { rerender } = render(tool({ solve }))
    return { setTag, onNotify, show: (props: Parameters<typeof tool>[0]) => rerender(tool(props)) }
  }
  const type = (value: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'New tag' }))
    const box = screen.getByRole('textbox', { name: 'New tag' })
    act(() => box.focus())
    fireEvent.change(box, { target: { value } })
    return box
  }

  it.each(['Enter', 'Escape'])('saves a typed tag once and closes the box on %s', (key) => {
    const { setTag } = setup()
    fireEvent.keyDown(type('new shoes'), { key })
    expect(setTag.mock.calls).toEqual([[solve.id, 'new shoes', true]])
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(document.body).toHaveFocus()
  })

  it('closes the box when a solve starts and keeps the tag with its own solve', () => {
    const { setTag, show } = setup()
    type('half')
    show({ solve, disabled: true })
    expect(screen.queryByRole('textbox')).toBeNull()
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
    show({ solve: { ...solve, id: 'solve-2' } })
    expect(setTag.mock.calls).toEqual([[solve.id, 'half', true]])
  })

  it('says so when the tag of a closed box cannot be saved', () => {
    const { onNotify } = setup(false)
    const box = type('lost')
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(onNotify).toHaveBeenCalledWith('Could not save the tag “lost”')
  })

  it('offers a few tags, and none without a solve', () => {
    const { show } = setup()
    expect(screen.getAllByRole('button', { name: /^Add tag/ })).toHaveLength(4)
    show({ solve: null })
    expect(screen.getByTestId('tag-tool')).toHaveTextContent('No solves yet')
  })
})
