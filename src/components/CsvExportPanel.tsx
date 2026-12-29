import { useState } from 'react'
import { Button } from '@/components/ui/elements'
import { downloadFile } from '../lib/downloadFile'
import { formatSolveCount } from '../lib/format'
import { allSessionsCsv, sessionCsv, sessionCsvFileName } from '../lib/sessionCsv'
import type { Session } from '../types'
import { BackupActionIcon } from './BackupActionIcon'
import { Select } from './Select'

/** Not a session ID: those are never empty. */
const EVERY_SESSION = ''

/** Saves one session or all of them for a spreadsheet. */
export function CsvExportPanel({ sessions, activeSessionId, disabled }: {
  sessions: readonly Session[]
  activeSessionId?: string
  disabled: boolean
}) {
  const [choice, setChoice] = useState(() =>
    sessions.some(({ id, solves }) => id === activeSessionId && solves.length > 0)
      ? activeSessionId!
      : EVERY_SESSION)
  const [message, setMessage] = useState('')
  // Another tab can delete the chosen session. Ask again rather than widen the export.
  const session = sessions.find(({ id }) => id === choice)
  const total = sessions.reduce((sum, { solves }) => sum + solves.length, 0)
  const count = choice === EVERY_SESSION ? total : session?.solves.length ?? 0

  const exportCsv = () => {
    downloadFile(
      session ? sessionCsv(session) : allSessionsCsv(sessions),
      sessionCsvFileName(session?.name ?? 'all sessions'),
      'text/csv;charset=utf-8',
    )
    setMessage(`Exported ${formatSolveCount(count)} as a CSV file.`)
  }

  return (
    <section className="backup-csv" aria-label="Spreadsheet">
      <h4 className="settings-subheading">Spreadsheet</h4>
      <p className="settings-note">
        Save times, scrambles, dates and comments as a CSV file. CubeLab cannot restore from it.
      </p>
      <div className="backup-csv-actions">
        <Select
          ariaLabel="Sessions to export"
          testId="csv-session"
          value={choice}
          disabled={disabled}
          placeholder="Choose a session"
          options={[
            { value: EVERY_SESSION, label: `Every session · ${formatSolveCount(total)}`, text: 'Every session' },
            ...sessions.map(({ id, name, solves }) => ({
              value: id,
              label: `${name} · ${formatSolveCount(solves.length)}`,
              text: name,
              disabled: solves.length === 0,
            })),
          ]}
          onChange={(value) => { setChoice(value); setMessage('') }}
        />
        <Button type="button" className="button button-secondary" data-search-action
          data-keywords="spreadsheet excel session solves" data-testid="export-csv"
          disabled={disabled || count === 0}
          title={total === 0 ? 'Add solves before exporting them' : undefined}
          onClick={exportCsv}>
          <BackupActionIcon kind="file-download"/>Export CSV
        </Button>
      </div>
      <p className="settings-note" role="status">{message}</p>
    </section>
  )
}
