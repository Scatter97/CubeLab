/**
 * IndexedDB is the authoritative local database after migration.
 *
 * Schema decision (2026-12-07, repository version 1):
 * - Database name `cubelab`, version 1. One generation of records; a later
 *   restore can add a generation pointer without reusing this version's stores
 *   as a second writer.
 * - Solves are stored 100 per block, oldest first, keyed by session id and
 *   block index. Session metadata lives in one collection record.
 * - Training attempts use the same block size. Preferences, visits,
 *   calibrations, presets and algorithms stay in one checked metadata record.
 * - Settings are one current record. The pre-paint theme cache is a separate
 *   non-authoritative projection (`cubelab:theme-cache:v1`).
 * - `meta.migration` version 1 marks the database active only after a full
 *   read-back comparison. Unknown migration versions and a newer database
 *   version fail closed.
 * - Restore writes an inactive generation, then one transaction stores
 *   `meta.generation` version 1. Absent pointer means the original unscoped
 *   keys. Unknown generation versions fail closed. Crash before that pointer
 *   keeps the previous generation. Cleanup of inactive generations happens
 *   only after the pointer is visible and the active generation validates.
 * - Downgrade: an older build that reads only localStorage does not see edits
 *   made after activation. A build that reads only unscoped IndexedDB keys
 *   does not see a restored generation; after inactive keys are removed it
 *   fails closed instead of opening an empty copy. Returning to older bytes
 *   requires an explicit native export and restore. The original localStorage
 *   bytes stay archived in this database and are not a second writer.
 * - Schema decision (2027-01-01, repository version 2):
 *   Database version bumps to 2 to add the generation-scoped `matches` object
 *   store for Local multiplayer history and recovery drafts. Existing v1 stores
 *   stay untouched on upgrade; absent `matches` records default cleanly to empty
 *   history. Older v1 readers fail closed with `VersionError` instead of
 *   opening and dropping match history.
 * - This database is not a cloud merge log and does not read `cubelab-backup-*`
 *   or `cubelab-training-*` files. Complete backups use
 *   `cubelab-full-backup-<uuid>.json.gz` and are not written by those readers.
 */

export const REPOSITORY_DB_NAME = 'cubelab'
export const REPOSITORY_DB_VERSION = 2
export const MIGRATION_FORMAT = 'cubelab-idb-migration'
export const MIGRATION_VERSION = 1
export const SOURCE_ARCHIVE_FORMAT = 'cubelab-idb-source-archive'
export const SOURCE_ARCHIVE_VERSION = 1
export const SOLVE_BLOCK_SIZE = 100
export const ATTEMPT_BLOCK_SIZE = 100
export const THEME_CACHE_KEY = 'cubelab:theme-cache:v1'

export const REPOSITORY_STORES = [
  'meta',
  'collection',
  'solveBlocks',
  'settings',
  'trainingMeta',
  'trainingBlocks',
  'matches',
  'archive',
] as const

export type RepositoryStoreName = (typeof REPOSITORY_STORES)[number]

export const MIGRATION_KEY = 'migration'
export const COLLECTION_KEY = 'current'
export const SETTINGS_KEY = 'current'
export const TRAINING_META_KEY = 'current'
export const MATCHES_KEY = 'current'
export const SOURCE_ARCHIVE_KEY = 'local-storage-source'
export const GENERATION_FORMAT = 'cubelab-idb-generation'
export const GENERATION_VERSION = 1
export const GENERATION_KEY = 'generation'
export const RESTORE_STAGING_FORMAT = 'cubelab-idb-restore-staging'
export const RESTORE_STAGING_VERSION = 1
export const RESTORE_STAGING_KEY = 'restore-staging'
export const FULL_BACKUP_INFLIGHT_KEY = 'full-backup-inflight'

/** Record key for one inactive or active generation. Legacy data stays at `current`. */
export function generationRecordKey(generation: string): string {
  return `g:${generation}`
}
