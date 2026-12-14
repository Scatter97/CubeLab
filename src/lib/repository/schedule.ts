import { same } from './tabChanges'
import { BACKUP_SCHEDULE_KEY, loadBackupSchedule, projectSchedule, type BackupScheduleState } from '../backupSchedule'
import type { StorageLike } from '../storage'
import { readStoreValue, writeRepositoryRecords, type RepositoryWrite } from './idb'

export async function readScheduleRecord(db: IDBDatabase): Promise<BackupScheduleState> {
  const value = await readStoreValue(db, 'meta', 'backupSchedule')
  if (value === undefined) return loadBackupSchedule()
  const parsed = loadBackupSchedule({ getItem: () => JSON.stringify(value), setItem() {} })
  if (!same(parsed, value)) throw Error('Unsupported automatic backup schedule.')
  return parsed
}

export function scheduleWrite(value: BackupScheduleState): RepositoryWrite {
  return { store: 'meta', type: 'put', key: 'backupSchedule', value }
}

/** Run existing v1 transitions on an isolated copy while holding the database writer lock. */
export async function changeScheduleRecord<T>(db: IDBDatabase, change: (store: StorageLike) => T): Promise<T> {
  let state = await readScheduleRecord(db)
  const result = change({
    getItem: () => JSON.stringify(state),
    setItem(key, raw) {
      if (key === BACKUP_SCHEDULE_KEY) state = JSON.parse(raw) as BackupScheduleState
    },
  })
  await writeRepositoryRecords(db, [scheduleWrite(state)])
  projectSchedule(state)
  return result
}
