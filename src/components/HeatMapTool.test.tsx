import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { HeatMapTool } from './HeatMapTool'

const now = new Date(2026, 0, 1, 12)
const solve: Solve = { id: 'a', event: '333', rawMs: 12000, createdAt: +now, penalty: 'none', scramble: '', comment: '' }
const main: Session = { id: '1', name: 'Main', event: '333', createdAt: 1, updatedAt: 1, solves: [solve, { ...solve, id: 'b', penalty: 'dnf' }] }
const other: Session = { ...main, id: '2', name: 'Other', event: '222', solves: [{ ...solve, id: 'c', event: '222' }] }
const props = { sessions: [main, other], activeSessionId: '1', disabled: false }
const button = (name: string) => screen.getByRole('button', { name })
const select = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })

describe('HeatMapTool', () => {
  afterEach(cleanup)

  it('inspects daily and monthly totals and filters by event or session', () => {
    render(<HeatMapTool {...props} />)
    fireEvent.mouseEnter(button('Jan 1, 2026 · 2 solves'))
    expect(screen.getByRole('status')).toHaveTextContent('Jan 1, 2026 · 2 solves')
    select('Heat map scope', 'all')
    fireEvent.click(button('Jan 2026 · 3 solves'))
    expect(screen.getByRole('status')).toHaveTextContent('Jan 2026 · 3 solves')
    select('Heat map scope', 'event:222')
    expect(button('Jan 1, 2026 · 1 solve')).toBeVisible()
    select('Heat map scope', 'session:1')
    expect(button('Jan 1, 2026 · 2 solves')).toBeVisible()
  })

  it('locks its controls while the timer is active', () => {
    render(<HeatMapTool {...props} disabled />)
    expect(screen.getByLabelText('Heat map scope')).toBeDisabled()
    expect(button('Jan 2026 · 2 solves')).toBeDisabled()
  })
})
