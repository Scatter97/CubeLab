# CubeLab — csTimer-style cloud backup implementation plan

**Owner-approved scope:** 2026-12-07 (Toronto)
**Branch:** `feature/cstimer-sync` · baseline `3bca9a7`
**Status:** Approved for direct integration; implementation pending. No preliminary prototype or benchmark phase.
Do not merge or deploy until release gates pass and the owner approves.

## 1. Approved decisions

| Decision | Approved behavior |
| --- | --- |
| Local persistence | IndexedDB is the authoritative application-data store. |
| Cloud model | Complete snapshot upload and explicit replacement restore, not live synchronization. |
| Backup schedule | Manual by default; optional automatic backup every 25 or 100 completed solves, selectable in Settings. |
| Contents | All durable portable application data in one backup. |
| Retention | Latest 10 complete backups per connected Google account, across devices. |
| Old cloud protocol | Remove both existing solve and Training merge protocols and their legacy cloud backup readers/migration. Owner confirms there are no users requiring compatibility. |

Keep Google Drive `appDataFolder`, existing OAuth integration and a backend-free
architecture. Adopt the workflow, not csTimer source code or interface.
[Reference implementation](https://github.com/cs0x7f/cstimer/blob/507fa6f52ac4e4d5e687851c76bd543ce743a084/src/js/export.js#L408-L508).
No incremental cloud log, reconciliation, CRDT, tombstone propagation, conflict
resolution, server, relay, or dual authoritative repositories.

Interpret the legacy decision narrowly: no compatibility for old **cloud**
files or ledgers. Preserve existing local history during the IndexedDB transition,
native CubeLab file import/export and additive csTimer file imports. Do not
delete existing Drive files implicitly; obsolete families are ignored by the
new protocol and can be removed separately with explicit authorization.

## 2. Local IndexedDB design

Use native IndexedDB, no new dependency. One repository owns all durable data;
React hooks read its committed state and coordinate edits. Keep the lifetime
`cubelab-active-tab` lock before opening editable hooks or migrating data.
Preserve the current domain models, stable IDs, raw times, penalties, order,
selection, session metadata and Training invariants.

Integrate a simple block-based layout inspired by csTimer (initial
implementation: 100 solves per block), session metadata separate from solve blocks,
settings and Training in the same database. Key blocks by stable session and
block IDs; append/edit/delete only affected blocks and update associated
metadata in the same transaction. Training storage uses bounded attempt blocks
and checked metadata rather than an ever-growing single serialized object.
Use indexes or a small block directory only where measurements justify them.
Do not require a million-row normalized join or rewrite the entire history for
every solve. Start with this layout directly; adjust it only if integrated behavior warrants it.
Derived statistics are not authoritative and need not be backed up.

Successful transaction completion is the save acknowledgement; do not debounce
or acknowledge an uncommitted solve. Preserve the timer's exact captured result,
retry identity, pending-completion recovery and visible save failures. Local
deletion and Undo must remain durable; remove cloud-specific provenance only
after replacing any local dependency on it. Keep input responsive and never
redirect a running solve. An unavailable database or corrupt/unknown version
opens recovery, not an editable empty fallback.

Migrate current local sessions v7, settings v13, Training v1 and recoverable
pending local operations under the lifetime lock. Validate and archive exact
source bytes; stage checked records, compare full content, then publish a
durable migration marker in the new database. Interrupted migration retains
the original source and retries safely. Once activated, old data is not another
writer or a fallback authority. Keep the source archive until a separately
reviewed cleanup; downgrade requires an explicit verified export/restore
rather than opening stale localStorage. Pre-paint theme cache may remain a
non-authoritative presentation projection. Audit all localStorage keys for
portable preferences, drafts, recovery and device-specific runtime state.

## 3. Complete backup format and Drive operations

Reuse domain validation from `storage.ts`, `backup.ts`,
`portableBackup.ts` and `training/backupSection.ts`. New cloud envelope has
a distinct application/format/version marker, unique backup ID, creation
metadata, complete portable data, counts and integrity metadata. New namespace
(e.g. `cubelab-full-backup-<uuid>.json.gz`) must not match old solve/Training
cleanup predicates. Use gzip through browser compression APIs; binary upload
and bounded streaming download/decoding. No new codec dependency.

Include all sessions, every solve, selection/order, partial-split ownership,
competition metadata, all portable settings, Training attempts/visits,
calibrations, presets, case choices, preferences and other durable portable
data identified by the storage-key audit (including persistent UI preferences).
Require an explicit Training section even when empty. Exclude credentials,
tokens, device identity, backup schedule counters/status, undo/recovery journals,
transient drafts, and rebuildable caches; backup policy is device-local so a
restore cannot unexpectedly enable uploads. Preserve any actual user data
represented by a pending save/recovery record by resolving it before snapshot.
Never omit damaged, oversized or unavailable data while claiming a full backup.

Capture a consistent committed revision with one readonly transaction or
equivalent proven snapshot boundary. Never hold an IDB transaction over network
or compression awaits. Compression and networking should not block timing;
a later local edit remains local and is not falsely acknowledged as backed up.
Validate full content before upload, and verify the upload by Google's SHA-256
checksum, or by reading the bytes back when it is missing or different, before
success or cleanup.
Retries must reuse stable operation identity and exact sealed bytes or create
a distinctly identified new backup; never overwrite an immutable file.
Persist enough in-flight identity to recover an uncertain upload after restart;
verify existing bytes before acknowledging it.

Existing local file limits (10 MiB JSON, 16 MiB gzip, 64 MiB decoded) remain
unchanged unless a separately reviewed capacity gate approves an increase.
Use the checked gzip limits initially in the integrated cloud path; reject
oversize explicitly before any destructive action. Review capacity after integration.
Do not promise unlimited histories or a capacity tier until measured. If
supported local datasets cannot be backed up, release is blocked until a
bounded complete export/restore path exists for the advertised capacity.

## 4. User workflow

Settings → Data → Google Drive backup:

- Connect/disconnect account, Backup now, last successful backup (date and
  revision), progress, errors and Retry. Connecting/listing never restores.
- Auto backup: Off (default/manual), Every 25 solves, Every 100 solves. Count
  durable newly completed ordinary timer solves, including +2/DNF, not edits,
  deletes, imports, restores or Training attempts. Counter survives reload;
  enabling/changing interval starts a new count. Manual success resets the
  covered count, not solves committed after the captured revision.
- Trigger once at the threshold; defer until timer and Training are idle and
  pending saves/recovery are resolved. One in-flight operation per device,
  combine repeated requests; keep later solves pending. Failed/offline/expired
  auth uploads do not reset the counter; show pending and retry safely when
  eligible, with at most one automatic Google window per expired sign-in. No time/startup/exit trigger (startup
  may resume an already-due request); no background guarantee after tab close.
- List latest backups with date, device label, size and available record counts;
  explain which local data will be replaced beside the list. In Settings and
  onboarding, a per-file Restore button opens a CubeLab confirmation with
  current and backup counts, without a typed phrase. After explicit new Google
  connection, offer a successful nonempty list in a popup with the newest
  selected, older files selectable, and Restore later. Only the popup's
  Restore backup button starts download and validation for that reviewed file.
  No second confirmation is needed for the connection offer. Connecting,
  browsing, selecting and cancelling never start a restore; normal refreshes
  do not repeat the offer. Suspend automatic backups during the decision and
  operation. Dismissal or failure keeps the count and does not itself upload.
- Restore requires idle timer, closed Training visit, no pending save/recovery,
  and exclusive repository access. Reject a changed local revision since review
  or during download, and reject mismatched listed counts. Let the user review
  again and retry. Stage complete data in an inactive
  generation using bounded transactions if necessary; validate full result,
  then atomically flip the active generation pointer in one IDB transaction.
  No UI adoption until commit; crash before activation retains old data, crash
  after activation reloads new data. Cleanup old generations only after verified
  activation; quota exhaustion leaves the original working dataset untouched.
  Reset local auto-backup progress after successful restore; never trigger an
  upload simply because data was restored.
- Onboarding offers fresh local setup or explicit restore from the new cloud
  backup format. Preserve native replacement and additive csTimer import.

## 5. Retention and concurrent devices

Retain newest 10 successful full snapshots globally per account, not per
device and with no age cutoff. Order by provider creation time with stable
ID tie-breaker. After a verified successful upload, list all pages, filter
only the new namespace and valid completed publication metadata, then prune
only older eligible snapshots. Never prune following failed upload, incomplete
listing or uncertain readback. Never overwrite snapshots. Recheck eligibility
before deletion; concurrent devices may temporarily exceed 10 and cleanup
converges on a later successful upload. Never claim strict cross-device
transactional retention. Protect the newly verified upload during its run;
report partial cleanup failures, and retry safely. Other files and legacy
families must never be selected. Restore of a concurrently deleted
backup fails without local mutation. No conflict merge: restoring a selected
older backup deliberately replaces newer local edits.

## 6. Implementation sequence and gates

Proceed directly with application integration on the feature branch. Do not
build a separate experimental harness, run preliminary benchmarks or require
a prototype approval before implementation. Verify the integrated feature
before release; keep data-safety invariants throughout.

| Phase | Deliverable / exit gate |
| --- | --- |
| M0 — Plan | This approved plan; branch baseline and source inventory. |
| M1 — Direct IndexedDB integration | Implement the block repository in the application; migrate checked local data; one authority for solve/settings/Training mutations, timer, startup, recovery and native import/export. Old cloud scheduling cannot run against this authority. No standalone prototype or preliminary benchmark. |
| M2 — Full cloud backup | Adapt OAuth and binary Drive transport; manual upload/list/restore, immutable retries, integrity verification and retention. Two independent browser profiles round trip all records and settings after reload. |
| M3 — Settings and removal | Off/25/100 scheduling, status, onboarding and per-backup Restore controls; delete old solve/Training cloud merge code, ledgers, scheduling, conflict UI, legacy readers and old cleanup. Dependency audit proves local features still work. No dual cloud protocol in a shipped build. |
| M4 — Qualification | Focused destructive-path browser tests, representative benchmarks, production offline check, full release regression matrix, documentation/skills/legal copy updated; owner review before merge/deploy. |

Use the current `useSessions`, `useSettings`, `useTraining`, App and startup
recovery boundaries for local integration. Audit `useSync`,
`useTrainingSync`, `useDriveBackup`, `useTrainingDriveBackup`,
`sync.ts`, `trainingSync.ts`, `syncStorage.ts`, `trainingSyncStorage.ts`,
`sessionRedirects.ts`, deletion/Undo, onboarding, and transport/retention
callers before deleting code. Preserve pure domain behavior and tests not
specific to retired cloud merging. Existing skills and AGENTS rules describe
the baseline; revise obsolete protocol-specific requirements at cutover while
retaining data safety, ownership and verification invariants.

## 7. Verification and schema safety

Before any persisted format changes, record schema versions, frozen fixtures
in `tests/fixtures/storage/`, migrations, failure injection, recovery/archive
impact, native file compatibility, old cloud non-compatibility and downgrade
procedure. Reject future versions. Run `npm run check:data` before release.

After integration, if capacity characterization is needed, measure 10k, 100k and 1M solves with representative Training
history and comments, on Chromium with fresh and populated targets; report
cold startup, save p50/p95, stop responsiveness, memory and disk peaks, encoded
and decoded size, export/compression, transport-separated restore and total
time. 1M is an experiment, not a supported capacity claim. Measure native
browser quota and transaction completion, not only mocked timings. Review
realistic capacity and latency after integration; no performance
claim based on csTimer or previous discarded experiments alone.

Required cases: exact-once save through reload and failure; delete/Undo;
session transfer/order and settings; Training complete round trip and
continuity; malformed/future/truncated/oversize backup; full-content mismatch;
interrupted upload, restart, token expiry, pagination and retention concurrency;
browsing without restoring, stale local revision, crash before/after activation, low quota,
local-only edits; two-device upload/restore of latest and older backup;
auto threshold 25/100, disabled mode, DNF/+2, manual reset and in-flight edits;
legacy cloud ignored and never cleaned by the new protocol; native/csTimer
import semantics; lifetime lock and production offline functionality.

Per behavior phase: typecheck, lint, affected Vitest and focused Chromium
Playwright with four workers, sequential suites; restore normal build after
mock Drive. Before release run `npm run check:data` and
`PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run check` once after focused
tests pass. Live Drive requires separate authorization and short-lived test
credential; record mock vs live evidence independently. Do not test with real
user data. Update README, STATUS, ROADMAP, KNOWN_LIMITATIONS, Training project
memory and impacted skills/legal descriptions when implementation changes them.
No production release version bump until actual release.

## 8. Current status

M1 through M3 are implemented on `feature/cstimer-sync` and are not merged.
IndexedDB database `cubelab` schema v1 is the local authority for sessions,
settings and Training. Manual and optional 25/100-solve backups use
`cubelab-full-backup-<uuid>.json.gz`. Settings and onboarding restore a specific
backup only after the CubeLab popup is confirmed; an explicit new Google
connection offers existing backups. The old solve and Training merge protocol has
been removed. Existing remote files in the old namespaces are not deleted.
M4 qualification is recorded in STATUS.md and remains NO-GO. A history whose
JSON exceeds 64 MiB cannot be backed up; that cap was reviewed and kept.
1,000,000 synthetic solves hit it and 100,000 did not. Appending one solve
no longer reparses the whole collection. WebKit ran in an isolated Ubuntu
24.04 userland: 11 failures match master `3bca9a7`. The session-merge focus
failure was fixed and that case passes in WebKit and Chromium. Live Drive
validation has not been run.
