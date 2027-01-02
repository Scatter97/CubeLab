---
name: cubelab-sync-safety
description: Safely change or review CubeLab complete Google Drive backup and restore, local deletion records, storage migrations, replacement recovery, or snapshot retention. Use whenever code may replace, recover, or publish solve/session or Training data.
---

# CubeLab sync safety

Read `AGENTS.md` data-safety invariants first. All paths and commands below use the repository root. Use synthetic data and memory/mock transports for this workflow.

On `feature/cstimer-sync`, IndexedDB (`src/lib/repository/`) is the local authority after migration. Complete backups live in `src/lib/fullBackup.ts`, `src/lib/fullBackupDrive.ts` and `src/hooks/useFullDriveBackup.ts`: immutable `cubelab-full-backup-<uuid>.json.gz` files, verified by Google's checksum (or a download when it is missing or different) before success, and restore through an inactive IndexedDB generation. They must not select `cubelab-backup-*` or `cubelab-training-*` files, and they must not delete those older files. The solve and Training cloud merge protocols, conflict review, and their schedulers have been removed. Replace-only restore is the default. Explicit backup merging (`src/lib/backupMerge.ts` — **Merge from file**, the in-dialog merge toggle, and overlapping Google Drive restore auto-merge) is gated behind **Settings → Data & backups → Experimental** (`experimentalBackupMerge`, off by default) and never starts a background sync or upload. Local deletion records for Undo remain in `src/lib/localDeletions.ts` and `src/lib/trainingDeletion.ts`. The automatic schedule in `src/lib/backupSchedule.ts` and the backup-after-PB switches (single, ao5, ao12) in `src/lib/personalBestBackup.ts` are device-local and are not stored in a backup. The schedule defaults to off and the PB switches to on. Local session, settings and Training mutations go through the repository and are acknowledged only after the IndexedDB transaction completes.

[references/sync-contracts.md](references/sync-contracts.md) describes the removed
merge protocol. Use it only to avoid reintroducing that behavior. Current backup
and restore behavior is in `src/lib/fullBackup.ts` and `src/lib/fullBackupDrive.ts`.

## Trace the operation

1. Identify whether the operation is a local mutation, native backup replacement, csTimer addition, automatic backup, manual Drive restore, or cloud cleanup. Read `src/hooks/useBackupFiles.ts` and `src/components/DataDialog.tsx` for import semantics: native backups replace after confirmation; csTimer imports add sessions and retain existing settings. In Settings and first-run onboarding, display the replacement scope beside the backup list. A per-file Restore button opens `src/components/DriveRestoreDialog.tsx`. An explicit new connection with a successful nonempty listing opens the same popup in selection mode (newest selected, older files selectable, Restore later). Only Restore backup in the popup authorizes the exact reviewed file; no typed phrase or second dialog. Connecting, listing, selecting and cancelling are read-only for local application data. Normal list refresh and token renewal never repeat the offer. Google's window may open by itself only for a remembered account whose sign-in has run out, just after a page load or reload, under `src/lib/driveSignIn.ts`; that renewal never offers a restore, and the unfinished upload is checked before any automatic backup.
2. Trace validation through `src/lib/storage.ts`, `src/lib/settingsDefinitions.ts`, `src/lib/backup.ts`, `src/lib/portableBackup.ts`, `src/lib/csTimerImport.ts`, and `src/lib/fullBackup.ts`. Native backup v1 may carry an optional checked Training section from `src/lib/training/backupSection.ts`; restore it replace-only after the native confirmation. A complete Drive backup always includes Training, including an empty section, plus the portable presentation preferences in `src/lib/presentationBackup.ts`. It excludes tokens, device identity, the backup schedule, Undo journals and onboarding drafts. Check migration and malformed-input tests before changing a schema.
3. Local deletion and Undo live in `src/lib/localDeletions.ts` and `src/lib/trainingDeletion.ts`. Compare the full restored collection, not only counts. A deletion that cannot record its local tombstone must not hide the record.
4. For orchestration, follow `src/hooks/useFullDriveBackup.ts` and `src/lib/fullBackupDrive.ts` across every asynchronous boundary. Backup and restore wait until the timer is idle and no replacement, Undo or pending save is open. Keep the read-only review bound to the repository revision and exact listed file; confirmation consumes it once. Pause automatic backups during the review and operation. Reject changed local revisions and mismatched metadata counts before activation. Keep a single operation guard from confirmation through download, integrity checks and staged IndexedDB activation. Publish success and advance onboarding only after the new generation commits. Validation or staging failure must keep the previous generation active and allow retry. Restore must never trigger an upload; cancellation or failure leaves a due count pending until a new timer solve or explicit manual backup. A solve saved after the snapshot stays local until a later backup. Do not hold an IndexedDB transaction across compression or the network. Native and csTimer replacement (`src/hooks/useDurableReplacement.ts`) use the same staged generation; the localStorage journal is only for startup upgrades, a missing database and recovery of older journals. The switch transaction compares every active stored record first. Transfers stop after 30 seconds without data, and Cancel works until the switch. `src/lib/backupWorker.ts` prepares and checks backups off the page and must keep the same checks as the page fallback.
5. For transport and retention, follow `src/lib/driveTransport.ts` and `selectFullBackupDeletions` in `src/lib/fullBackup.ts`. Cleanup may select only verified `cubelab-full-backup-<uuid>.json.gz` files, keeps the newest 10, protects the file just verified, and never selects `cubelab-backup-*` or `cubelab-training-*`. An incomplete listing deletes nothing. Never present retention as a cross-file transaction.

Keep the active-session regressions: exact reviewed choices, reversed merges, metadata round trips and no restamping on cloud adoption. Session ordering is an ID-based record with deterministic timestamp/editor-ID convergence; missing IDs are appended, never dropped. Destructive delete-all records session tombstones with `knownSolveIds` plus solve tombstones before replacing the collection. csTimer preview/import must reject malformed supported rows and nonfinite/negative times or invalid dates before confirmation; valid rows must survive storage reload.

## Training-specific invariants

The Training merge protocol, `cubelab:training-sync:v1` writer, and separate
`cubelab-training-*` retention are removed. Do not reintroduce them. Training
is part of every complete Drive snapshot. Local deletion records stay in
`cubelab:training-deletions:v1`.

- Archived-session deletion writes the visit and every known attempt tombstone before the local removal. A failed deletion revokes that set. Preset deletion offers Undo. Recognition high-water counts are unchanged by deletion.
- Pre-named-session visits are end-only in current builds. Historical attribution recorded while tracking was on remains correctable after tracking is disabled. Attempts recorded off stay case-only.
- Retention of complete backups keeps the newest 10 verified `cubelab-full-backup-*` files and never selects `cubelab-training-*` or `cubelab-backup-*`.

## Select regression coverage

Run the groups affected by the change; extend the existing test that best reproduces the risk.

```bash
# Complete backup format, merge, schedule, upload and retention
npm test -- src/lib/backupMerge.test.ts src/lib/fullBackup.test.ts src/lib/fullBackupDrive.test.ts src/lib/backupSchedule.test.ts src/lib/backupWorkerClient.test.ts src/components/DriveRestore.test.tsx
# Local deletion records, Undo recovery and replacement
npm test -- src/lib/trainingDeletion.test.ts src/lib/pendingCompletion.test.ts src/lib/solveRecovery.test.ts src/lib/replacement.test.ts src/hooks/useDurableReplacement.test.ts
# Transport, locking and native backup
npm test -- src/lib/driveTransport.test.ts src/lib/driveSignIn.test.ts src/lib/driveCoordination.test.ts src/lib/backup.test.ts src/lib/portableBackup.test.ts
```

For user-visible changes, exercise mock Drive backup and restore in the settings dialog and onboarding, `e2e/drive-sign-in.spec.ts` for the Google sign-in, `e2e/training-backup.spec.ts` for Training native backup/restore, `e2e/session-management.spec.ts` for ordering and delete-all, or `e2e/cross-tab-timing.spec.ts` as appropriate. Run only the affected spec with `--project=chromium --workers=4` during development. Reserve the full matrix for M4 or an explicit request. Then follow the tiered checks in `AGENTS.md` and report what ran or was skipped.

Do not run live Google Drive validation unless the owner explicitly authorizes it. `npm run validate:drive` refuses to run because the old harness was removed. The manual procedure is `docs/development/LIVE_DRIVE_VALIDATION.md`. Never test repair by clearing real browser storage. Report mock evidence separately from live-provider evidence and retain the limitations in `KNOWN_LIMITATIONS.md`.
