import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { downloadFile } from '../lib/downloadFile'
import type { Session } from '../types'
import { CsvExportPanel } from './CsvExportPanel'

vi.mock('../lib/downloadFile', () => ({ downloadFile: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function session(id: string, name: string, count: number): Session {
  return {
    id, name, event: '333', createdAt: 1, updatedAt: 1,
    solves: Array.from({ length: count }, (_, index) => ({
      id: `${id}${index}`, event: '333' as const, rawMs: 10_000, penalty: 'none' as const, scramble: 'R U', comment: '', createdAt: 1_000,
    })),
  }
}

const sessions = [session('a', 'Morning', 1), session('b', 'Evening', 2), session('c', 'Empty', 0)]

function choose(name: RegExp) {
  fireEvent.click(screen.getByTestId('csv-session'))
  fireEvent.click(screen.getByRole('option', { name }))
}

it('starts with the open session, then exports another or every session', () => {
  render(<CsvExportPanel sessions={sessions} activeSessionId="a" disabled={false} />)
  fireEvent.click(screen.getByTestId('export-csv'))
  expect(downloadFile).toHaveBeenLastCalledWith(expect.stringMatching(/^\uFEFFNo\./), expect.stringContaining('CubeLab Morning '), expect.any(String))
  expect(screen.getByRole('status')).toHaveTextContent('Exported 1 solve as a CSV file.')

  choose(/^Evening/)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  fireEvent.click(screen.getByTestId('export-csv'))
  expect(downloadFile).toHaveBeenLastCalledWith(expect.any(String), expect.stringContaining('CubeLab Evening '), expect.any(String))

  choose(/^Every session/)
  fireEvent.click(screen.getByTestId('export-csv'))
  expect(downloadFile).toHaveBeenLastCalledWith(expect.stringMatching(/^\uFEFFSession,Event,No\./), expect.stringContaining('CubeLab all sessions '), expect.any(String))
  expect(screen.getByRole('status')).toHaveTextContent('Exported 3 solves as a CSV file.')
})

it('starts with every session when the open one is empty', () => {
  render(<CsvExportPanel sessions={sessions} activeSessionId="c" disabled={false} />)
  expect(screen.getByTestId('csv-session')).toHaveTextContent('Every session · 3 solves')
})

it('does not widen the export when the chosen session disappears', () => {
  const { rerender } = render(<CsvExportPanel sessions={sessions} activeSessionId="a" disabled={false} />)
  rerender(<CsvExportPanel sessions={sessions.slice(1)} activeSessionId="b" disabled={false} />)
  expect(screen.getByTestId('export-csv')).toBeDisabled()
  expect(screen.getByTestId('csv-session')).toHaveTextContent('Choose a session')
})

it('cannot export without solves or during another backup operation', () => {
  const { rerender } = render(<CsvExportPanel sessions={[sessions[2]!]} activeSessionId="c" disabled={false} />)
  expect(screen.getByTestId('export-csv')).toBeDisabled()
  rerender(<CsvExportPanel sessions={sessions} activeSessionId="a" disabled />)
  expect(screen.getByTestId('export-csv')).toBeDisabled()
})
