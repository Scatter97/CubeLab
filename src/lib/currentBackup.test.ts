import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  CURRENT_BACKUP_KEY, loadCurrentBackup, noteBackupSaved, noteDataReplaced, noteSelectionSaved,
} from './currentBackup'

const at = (time: string) => new Date(time).getTime()
const backup = (backupId: string, createdAt: string, revision: number | null = 5) =>
  ({ backupId, createdAt, deviceLabel: 'Laptop', revision })

beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ now: at('2026-12-30T12:00:00Z') }) })
afterEach(() => { vi.useRealTimers(); localStorage.clear() })

function status(lastBackupAt: number, lastRestoreAt: number | null) {
  localStorage.setItem('cubelab:full-backup-status:v1', JSON.stringify({ version: 1, lastBackupAt, lastBackupId: 'old', lastRestoreAt }))
}

it('uses the last saved backup from before this record existed, without claiming it matches', () => {
  expect(loadCurrentBackup()).toBeNull()
  status(at('2026-12-29T10:00:00Z'), null)
  expect(loadCurrentBackup()).toEqual({
    backupId: 'old', createdAt: '2026-12-29T10:00:00.000Z', deviceLabel: null, revision: null,
  })
  status(at('2026-12-29T10:00:00Z'), at('2026-12-29T11:00:00Z'))
  expect(loadCurrentBackup()).toBeNull()
})

it('names no backup after a file replaced the data, even with an older saved backup', () => {
  status(at('2026-12-29T10:00:00Z'), null)
  noteDataReplaced(null)
  expect(loadCurrentBackup()).toBeNull()
})

it('ignores an upload prepared before the data was replaced', () => {
  noteDataReplaced(backup('restored', '2026-12-01T10:00:00Z'))
  noteBackupSaved(backup('late', '2026-12-30T11:59:00Z'))
  expect(loadCurrentBackup()?.backupId).toBe('restored')
  noteBackupSaved(backup('new', '2026-12-30T12:01:00Z'))
  expect(loadCurrentBackup()?.backupId).toBe('new')
})

it('follows saves that only changed the open session, also during an upload', () => {
  noteBackupSaved(backup('a', '2026-12-30T12:00:00Z', 105))
  noteSelectionSaved(105, 106)
  expect(loadCurrentBackup()?.revision).toBe(106)
  noteSelectionSaved(107, 108)
  expect(loadCurrentBackup()?.revision).toBe(106)
  noteBackupSaved(backup('b', '2026-12-30T12:01:00Z', 107))
  expect(loadCurrentBackup()?.revision).toBe(108)
})

it.each(['{', '[]', 'null', '{"version":2,"current":{"backupId":"x","createdAt":"2026-12-30T12:00:00Z"}}',
  '{"version":1,"current":{"backupId":"x","createdAt":"never"}}'])('reads %s as no known backup', raw => {
  localStorage.setItem(CURRENT_BACKUP_KEY, raw)
  expect(loadCurrentBackup()).toBeNull()
})
