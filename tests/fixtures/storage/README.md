# Frozen storage compatibility fixtures

**Status:** Synthetic compatibility corpus, frozen 2026-11-21.
These files are **not** captured production user data. They are minimal
fixtures derived from the historical parser contracts and existing storage
tests. Do not present them as verified historical samples.

## Files

| File | Contract |
| --- | --- |
| `sessions-v1.json` … `sessions-v12.json` | Session collection schemas 1–12 at `cubelab:sessions:v1`. v7 includes a competition session, ordering and a transfer record. v8 marks a session unofficial. v9 adds a phased session. v10 adds tags to a solve. v11 adds Alg Helper text to a session. v12 records locked inspection penalties (`inspectionPenalty`). |
| `settings-v1.json` … `settings-v44.json` | Settings schemas 1–44 at `cubelab:settings:v1`. v16 opts into mouse timing. v15 and v16 hide progress bars. v14–v16 opt out of the fullscreen timer. Earlier fixtures default to fullscreen. v19 opts into the merged Timer workspace. v20 selects the csTimer layout. v21 disables all five logo messages. v24 hides the previous-solve difference. v25 hides the ao5 below the timer but keeps the ao12. v26 adds solves by typing. v27 selects the averages Solves panel. v28 hides the running time. v29 draws the averages below the timer on one line. v30 hides the timer footer. v31 enables Timer page type-to-comment. v32 enables experimental UI components. v33 hides the Confirm Time comment box. v34 turns keyboard shortcuts off. v35 chooses two cube colors. v36 has a blind setup with its own lettering, buffers and two words. v37 sets a practice goal. v38 turns the PB card message off and celebrates only an ao5 or ao12. v39 turns the Blindfolded tab off. v40 adds the interface language. v41 lets tool panels overlap. v42 has two practice goals with the second one pinned. v43 sets custom local multiplayer start keys. v44 opts into experimental backup merging and overlapping Drive auto-merge. |
| `sessions-v8-practice.json` | Variable cube, multiline relay and Diamond sessions, including csTimer source codes. Synthetic moves are abbreviated. |
| `sessions-v8-ufo.json` | Retired UFO session with one local and one imported solve. |
| `sessions-v7-fto.json` | Sessions v7 with the `fto` event: one local solve and one imported from csTimer. |
| `cstimer-fto-misc-v7.json` | MISC practice session with legacy `fto` and explicit `ftoso` solves. Tests conversion to FTO on startup and persistence across reloads. |
| `sessions-v7-bld-fm.json` | Sessions v7 with the `333bf`, `333fm`, `444bf`, `555bf` and `333mbf` events, each with one local and one csTimer solve. MBLD scrambles contain line breaks. |
| `training-v1.json` | Current Training schema v1 (`cubelab:training:v1`). |
| `training-v1-more-sets.json` | Training v1 with F2L, COLL and ZBLL sessions, a COLL calibration, a ZBLL preset and a difficult case. |
| `training-v1-cross.json` | Training v1 with one finished cross session on white or yellow: two times and a DNF. |
| `training-v1-cross-hold.json` | The same kind of session on white only, with setups marked `official-scramble:v2` (white held on the bottom to scramble). |
| `training-v1-vls.json` | Training v1 with one finished VLS session: two times and a difficult case. |
| `training-v1-1lll.json` | Training v1 with one finished 1LLL session: two times and a difficult case. |
| `training-v1-plus-two.json` | Training v1 with two finished OLL sessions, execution and recognition: three +2 results, a DNF and a plain time. |
| `training-pending-attempt-v1.json` | Recovery copy v1 of one unsaved Training attempt (`cubelab:training-pending-attempt:v1:<attempt ID>`). |
| `pending-edits-v1.json` | Recovery copies v1 of unsaved settings, session and Training preference edits (`cubelab:pending-edits:v1:<kind>:<random ID>`). `[]` marks an absent value. |
| `pending-edits-v1-training-records.json` | The same record with a new preset, a calibration, a corrected result and an attempt brought back by Undo. |
| `native-backup-v1.json` | Native backup format v1 without a Training section. |
| `sync-v1.json` | Solve synchronization provenance v1 (`cubelab:sync:v1`). |
| `legacy-solves-v1.json` | Legacy single-session solve store (`cubelab:solves:v1`). |
| `replacement-prepared-v1.json`, `replacement-committed-v1.json` | Valid replacement journals at the two durable phases. |
| `idb-repository-v1.json` | IndexedDB repository schema v1. Local authority after migration; not a cloud merge format. |
| `idb-generation-v1.json` | Optional generation pointer inside repository schema v1. Restore activates it only after a checked read-back. |
| `full-backup-v1.json` | Complete Google Drive backup format v1. Gzip JSON, separate from native `cubelab-backup` and from legacy Drive snapshot names. |
| `full-backup-v1-complete.json` | A whole complete backup (decompressed JSON) sealed by 0.08.261222:8. Later builds must open it and, apart from defaults for settings added since, reproduce its digest. |
| `full-backup-v1-future.json` | Unsupported future complete-backup version. Readers reject it and write nothing. |
| `*-malformed.json`, `*-truncated.json`, `*-future.json` | Negative fixtures used to prove fail-closed behavior and zero writes. |

## Compatibility contract

- A valid historical fixture must load, migrate in memory, revalidate, serialize
  and reload without losing solve IDs, session IDs, raw milliseconds, penalties,
  scrambles, comments, dates, events, ordering, competition rounds, transfers,
  settings values, Training attempts/calibrations or sync provenance.
- Known older session/settings versions migrate by filling documented defaults.
  Unknown future versions are rejected; they are never rewritten by an older
  build.
- Session and settings parsers intentionally **drop unknown fields** at the
  record and top level. Any future field therefore requires a schema-version
  increase, a migration and a new frozen fixture. Do not add silent additive
  fields to those payloads.
- Training explicitly permits unknown additive JSON fields; the loader clones and
  retains them.
- Native backup v1 remains the local file format. A retired synchronization
  envelope inside that file is ignored. Complete Drive backups use
  `full-backup-v1.json`. The old solve and Training cloud ledgers are no longer
  loaded as a live protocol. A changed wire format needs an independently
  justified migration.
- Negative fixtures must produce a structured failure, preserve exact bytes and
  perform no writes. No default snapshot, tombstone or Drive publication may be
  generated from them.

## Updating

Add a new fixture when a schema version is introduced or a wire format changes.
Keep old fixtures unchanged. `npm run check:data` runs the authoritative
compatibility, migration, recovery and checked-adoption suites.

## Settings v16 safety review — mouse timing

- Version 16 adds `timerInputMode` (keyboard, mouse or both). New installs and v1–15
  records without an explicit opt-in default to keyboard. Keep existing storage
  keys, IndexedDB layout and session and Training schemas. Cover the opt-in
  with the frozen v16 fixture and round-trip all previous fixtures.
- Exercise a failed settings write, archive and restart migration, future
  version rejection and recovery with unchanged bytes. Existing checked
  migration and archive gates apply. The setting never rewrites solve data.
- Native v1 and complete Drive v1 carry this global preference. After digest
  verification, older snapshots default only a missing mode to keyboard. Reject
  lossy full restores. Training shares the setting without storing a copy.
- Before downgrade, preserve a full export. Older readers reject v16
  envelopes, may drop the flag from native or unversioned IndexedDB settings
  and may reject newer Drive snapshots. Use a v16-aware build for recovery.

## Settings v17 safety review — final time

- Add global boolean `useMilliseconds`. New installs and v1–16 records without
  the field retain hundredths. Freeze a v17 opt-in and round-trip v1–17.
- Exercise failed writes, future-version rejection, archived startup migration
  and recovery. Existing keys, archives, database layout, solve and Training
  schemas are unchanged. Training reads the global preference.
- Native and complete Drive v1 backups carry the flag. After digest verification,
  default a missing flag to false and reject malformed full snapshots. No legacy
  sync protocol changes.
- Export before downgrading. Older builds reject v17 envelopes, may reject
  complete backups or drop the field from native or IndexedDB records.
  Use a v17-aware build to recover.

## Settings v18 safety review — experimental statistics table

- Add one global boolean, `csTimerStats`. Missing values in v1–17 and new
  installs use cards. Freeze an enabled v18 fixture and round-trip v1–18.
  Both views share row visibility, metric visibility and precision.
- Exercise failed writes, future-version rejection, archived migration and
  recovery. Storage keys, archives, IndexedDB layout, solve and Training
  schemas stay unchanged.
- Native and complete Drive v1 backups carry the flag. After digest verification,
  accept older snapshots without it as false and reject malformed flags.
  Training and legacy sync protocols are unaffected.
- Export before downgrade. Earlier builds reject v18 envelopes, may reject
  complete snapshots or drop the flag from native or IndexedDB settings.
  Recover with a v18-aware build.

## Settings v19 safety review — merged Timer workspace

- Add one global boolean, `mergedWorkspace`. Missing values in v1–18 and new
  installs keep separate panels. Freeze an enabled v19 fixture and round-trip
  v1–19. The flag only changes Timer presentation. Solve, session and Training
  records are unchanged. The tools panel stays a separate frame.
- Exercise failed writes, future-version rejection, archived migration and
  recovery. Storage keys, archives, IndexedDB layout, solve and Training
  schemas stay unchanged.
- Native and complete Drive v1 backups carry the flag. After digest verification,
  accept older snapshots without it as false and reject malformed flags.
  Training and legacy sync protocols are unaffected.
- Export before downgrade. Earlier builds reject v19 envelopes, may reject
  complete snapshots or drop the flag from native or IndexedDB settings.
  Recover with a v19-aware build.

## Settings v20 safety review — csTimer Timer layout

- Replace `mergedWorkspace` with `timerLayout`: `separate`, `merged`, or
  `cstimer`. v1–18 and new installs use `separate`. A v19 record with
  `mergedWorkspace: true` migrates to `merged`; any other missing or
  non-boolean value migrates to `separate`. An explicit valid `timerLayout`
  wins over the retired boolean. Invalid layout strings fall back through
  that boolean, then to `separate`. Freeze a `cstimer` v20 fixture and
  round-trip v1–20. Solve, session and Training records are unchanged.
  Scramble and Times visibility for this layout stays in
  `cubelab:cstimer-panels:v1` on this browser and is excluded from backups.
- Exercise failed writes, future-version rejection, archived migration and
  recovery. Storage keys, archives, IndexedDB layout, solve and Training
  schemas stay unchanged.
- Native and complete Drive v1 backups carry `timerLayout`. After digest
  verification, a boolean `mergedWorkspace` and no layout becomes `merged`
  or `separate`. A non-boolean `mergedWorkspace` or an invalid `timerLayout`
  fails the unchanged-settings check and does not restore. Training and
  legacy sync protocols are unaffected.
- Export before downgrade. Earlier builds reject v20 envelopes, may reject
  complete snapshots or drop the field from native or IndexedDB settings.
  Recover with a v20-aware build.

## Settings v21 safety review — CubeLab logo messages

- Preserve the frozen v20 layout fixture. The v21 fixture turns off the
  session and personal records for singles and averages, plus scramble-copy hints. Missing fields in v1–20
  default to enabled and remain inactive outside the csTimer layout.
- Native v1 and complete Drive v1 snapshots include the five booleans.
  Complete backup comparison adds defaults only for missing fields after
  integrity verification. Malformed types fail comparison. Test old and
  malformed settings, failed writes and frozen v1–21 round trips.
- Storage keys, archive/recovery paths, IndexedDB, session, Training and
  sync formats are unchanged. Panel visibility and sidebar width are local
  to this browser. Older clients can reject v21 envelopes or new complete
  backups and drop new fields on rewrite. Export before downgrading and
  recover with a v21-aware build.

## Settings v22 safety review — Solves

- Add four global booleans. Frozen v1–21 fixtures retain classic rows and
  actions. ao5 and ao12 start enabled within the opt-in table. Freeze v22
  with all four defaults reversed. Include each field in cross-tab adoption.
- Parse invalid fields independently. Test malformed types, failed writes,
  older snapshots, strict complete-backup validation and future-version
  rejection. Keep recovery and upgrade archives byte-preserving.
- Native v1 and complete Drive v1 backups carry these preferences. Compare
  old complete backups with missing keys filled only after integrity checks.
  No changes to sessions, Training, deletion metadata or backup scheduling.
- Export before downgrade. Earlier builds can reject v22 envelopes and newer
  Drive snapshots or drop unfamiliar IndexedDB fields on save. Use a
  v22-aware build for recovery.

## Settings v23 safety review — timer appearance

- Default timerFont to CubeLab. Migrate the legacy showTimerProgressBars
  value into independent showHoldProgressBar and showInspectionProgressBar
  switches, both on when absent. Freeze a non-default
  v23 and verify unchanged v1–22 fixtures reload and serialize with defaults.
- Add independent csTimerInspectionColors and csTimerInspectionCues, off
  for older records. Exercise both non-default values in the same unreleased v23.
- Test malformed and missing fields, future envelope rejection, failed writes,
  startup archive/recovery and checked backup comparison before release.
  No session, Training v1, IndexedDB or recovery archive format changes.
- Native v1 settings use the same parser. Complete Drive snapshots accept
  missing fields with migration defaults and reject conflicting malformed
  values. No change to Training or synchronization protocols.
- Export before downgrading. Older builds can reject v23 envelopes, drop these
  fields on an IndexedDB rewrite or reject newer complete snapshots. Recover
  using a v23-aware build and retain original archives.

## Settings v24 safety review — previous-solve difference

- Add boolean showSolveDelta, default on. v1–23 records lack it and migrate
  to on, so the difference that only the csTimer layout showed now appears in
  every Timer layout. Freeze a non-default (off) v24 and verify unchanged
  v1–23 fixtures reload and serialize with the default.
- A malformed value falls back to on in the settings parser and fails the
  checked comparison of a complete Drive snapshot. Test failed writes, future
  envelope rejection and the checked backup comparison before release.
- Presentation only. No session, Training v1, IndexedDB, recovery archive,
  deletion record or backup schedule changes. Native v1 settings use the same
  parser; complete Drive snapshots accept the missing field as on.
- Export before downgrading. Older builds reject v24 envelopes, drop the field
  on an IndexedDB rewrite or reject newer complete snapshots. Recover with a
  v24-aware build and keep the original archives.

## Settings v25 safety review — averages below the timer

- Add booleans showTimerAo5 and showTimerAo12, default on. Until v24 the
  readout below the timer followed the Statistics ao5/ao12 rows, so v1–24
  records inherit those rows' visibility and nobody's Timer view changes.
  Afterwards the switches and rows are independent. Freeze a v25 that hides
  ao5 while its Statistics row stays visible, and verify unchanged v1–24
  fixtures reload and serialize with the inherited value.
- A malformed value falls back to the inherited row in the settings parser and
  fails the checked comparison of a complete Drive snapshot, which fills a
  missing switch from the snapshot's own Statistics row. Test failed writes,
  future envelope rejection and the checked backup comparison before release.
- Presentation only. No session, Training v1, IndexedDB, recovery archive,
  deletion record or backup schedule changes. Native v1 settings use the same
  parser.
- Export before downgrading. Older builds reject v25 envelopes, drop the fields
  on an IndexedDB rewrite or reject newer complete snapshots. Recover with a
  v25-aware build and keep the original archives.

## Settings v26 safety review — add solves by typing

- Add `solveEntryMode` (`timer` or `typing`), default `timer`. v1–25 always
  used the timer, so older records and backups load as `timer`. Freeze a v26
  that selects `typing`, and verify unchanged v1–25 fixtures reload and
  serialize with `timer`.
- Any other value falls back to `timer` in the settings parser and fails the
  checked comparison of a complete Drive snapshot; a missing field is filled
  with `timer` there. Test failed writes, future envelope rejection and the
  checked backup comparison before release.
- The setting changes how a solve is entered, not how it is stored. A typed
  solve is an ordinary session-v7 solve (raw milliseconds, separate penalty,
  the displayed scramble) written through the same `addSolve` path as a timed
  one. No session, Training v1, IndexedDB, recovery archive, deletion record or
  backup schedule changes. Native v1 settings use the same parser.
- Export before downgrading. Older builds reject v26 envelopes, drop the field
  on an IndexedDB rewrite or reject newer complete snapshots. Recover with a
  v26-aware build and keep the original archives. Solves typed under v26 stay
  readable by older builds.

## Settings v27 safety review — Solves panel choice

- Add `solvesView` (`list`, `averages` or `pace`), default `list`. v1–26 records
  lack it and keep the detailed list. `csTimerSolves` stays a separate boolean
  and wins when on, so a saved csTimer table is unchanged. The Settings menu
  turns it on for the csTimer table and off for the other three. Freeze a v27 that selects `averages`, and verify
  unchanged v1–26 fixtures reload and serialize with `list`.
- Any other value falls back to `list` in the settings parser and fails the
  checked comparison of a complete Drive snapshot; a missing field is filled
  with `list` there. Test failed writes, future envelope rejection and the
  checked backup comparison before release.
- Presentation only. No session, Training v1, IndexedDB, recovery archive,
  deletion record or backup schedule changes. Native v1 settings use the same
  parser.
- Export before downgrading. Older builds reject v27 envelopes, drop the field
  on an IndexedDB rewrite or reject newer complete snapshots. Recover with a
  v27-aware build and keep the original archives.

## Settings v28 safety review — hidden running time

- Let `timerUpdateMode` also be `none`, which shows "Solve" instead of the
  running time. No field is added and the default stays `live`. The version
  still increases because v27 builds would silently read `none` as `live`.
  Freeze a v28 that selects `none`, and verify unchanged v1–27 fixtures reload
  and serialize with their own value.
- Any other value falls back to `live` in the settings parser and fails the
  checked comparison of a complete Drive snapshot. Test failed writes, future
  envelope rejection and the checked backup comparison before release.
- Presentation only: the recorded time still comes from the timer machine. No
  session, session preference, Training v1, IndexedDB, recovery archive,
  deletion record or backup schedule changes. Native v1 settings use the same
  parser.
- Export before downgrading. Older builds reject v28 envelopes, show the live
  time after an IndexedDB rewrite or reject newer complete snapshots. Recover
  with a v28-aware build and keep the original archives.

## FTO event safety review — sessions v7, settings v26 unchanged

- Add the event ID `fto` to sessions and solves, and an `fto` default to
  `analytics.subXTargetsMs`. No field is added and no record changes shape, so
  versions stay as they are, as when the five non-cube events were added. The
  event ID is already a validated string; unknown IDs fold to MISC.
- `sessions-v7-fto.json` freezes the new ID. All earlier fixtures load and
  serialize unchanged, apart from the new default target in settings.
- csTimer types `ftoso` and `fto` now map to FTO. The existing startup check
  moves a whole MISC session only when every solve has that explicit type and
  nothing was edited. A failed write keeps memory and disk unchanged and is
  retried at the next start; the FTO case runs in the same failure test.
- Complete Drive snapshots made earlier have no `fto` target. After digest
  verification only missing per-event targets are filled with defaults before
  the lossless comparison; supplied values, including invalid ones, are still
  compared. Without this every older snapshot would be rejected.
- Native v1 backups use the same parsers. Training v1, IndexedDB, recovery
  archives, deletion records and the backup schedule do not change.
- Export before downgrading. Older builds fold `fto` to MISC on load and may
  save it that way, and reject complete snapshots containing FTO solves without
  changing local data. Times, scrambles and csTimer source types survive.

## Blindfolded and FM events safety review — sessions v7, settings v26 unchanged

- Add the event IDs `333bf`, `333fm`, `444bf`, `555bf` and `333mbf`, each with a
  default in `analytics.subXTargetsMs`. As with FTO, no field is added and no
  record changes shape, so versions stay as they are.
- A `333mbf` scramble holds one numbered line per cube. Scrambles were already
  free text with line breaks allowed; `sessions-v7-bld-fm.json` freezes that
  through storage and native backup.
- csTimer types `333fm`, `444bld`, `555bld` and `r3ni` now map to these events.
  The existing startup check moves whole MISC sessions under its unchanged
  rules; the MBLD case runs in the same failure test. `333ni`, csTimer's 3×3
  blindfolded type, was mapped to 3×3 by mistake. New imports use `333bf`;
  sessions already stored as 3×3 are not rewritten.
- Complete Drive snapshots made earlier lack the new targets, and the existing
  fill of missing per-event targets covers them.
- Training v1, IndexedDB, recovery archives, deletion records and the backup
  schedule do not change.
- Export before downgrading. Older builds fold these IDs to MISC and reject
  complete snapshots that contain them without changing local data.

## Sessions v8 safety review — unofficial sessions

- Add one optional session field, `unofficial: true`. It is written only when
  set; absent, `false` or malformed values mean official. v1–7 sessions load
  unchanged as official. `sessions-v8.json` freezes the flag.
- No solve field changes. Turning the flag on or off rewrites only the session's
  flag and `updatedAt`. Analytics filters on it when reading.
- The existing checked migration archives v7 bytes before writing v8. A test
  covers that archive and a failed write that leaves the v7 bytes in place. The
  existing future-version test still rejects unknown versions.
- The IndexedDB layout stays v1; the flag is part of the session record, and
  concurrent tabs merge it as a single field. Settings v26, Training v1,
  deletion records, recovery archives and the backup schedule do not change.
- Native v1 and complete Drive v1 backups carry the flag. Older backups lack it
  and restore as official. A malformed flag in a complete backup fails the
  lossless comparison.
- Export before downgrading. Older builds reject a v8 envelope and complete
  snapshots with the flag. They drop it from native backups and from IndexedDB
  records they save, which returns those solves to Analytics.

## Sessions v9 safety review — phased sessions

- Add the session kind `phased` with a required `phases` list (2 to 10 non-empty
  names of up to 20 characters), and one optional solve field, `phaseSplitsMs`:
  the end of every phase but the last, in milliseconds from the start, in order and
  never above `rawMs`. v1–8 data has neither and loads unchanged.
  `sessions-v9.json` freezes a phased session with a +2 solve.
- `rawMs`, penalties and every other solve field keep their meaning. Phase
  durations are worked out from the splits when they are shown, so they always add
  up to `rawMs`, and statistics never read them.
- A solve is never dropped for its phases. Invalid splits are removed and the solve
  is kept. A `phased` session without valid phases loads as practice with its
  solves and their splits kept. A solve saved to another kind of session, or with
  the wrong number of splits, is stored without them.
- Merging needs the same number of phases on both sides. Splitting copies the
  phases. Undo, the pending-completion buffer and saves from other tabs carry the
  splits. When two copies of a solve differ, the splits follow the `rawMs` that is
  kept.
- The existing checked migration archives v7 and v8 bytes before writing v9. Tests
  cover both archives and a failed write that leaves the old bytes in place. The
  existing future-version test still rejects unknown versions.
- The IndexedDB layout stays v1; both fields are part of the existing session and
  solve records. Settings v34, Training v1, deletion records, recovery archives and
  the backup schedule do not change.
- Native v1 and complete Drive v1 backups carry both fields. Older backups lack
  them and restore as before. In a complete backup, phases or splits that would
  have to be changed fail the lossless comparison. A native backup follows the
  loading rules above.
- csTimer import used to drop phase times without saying so. It now creates phased
  sessions for them, counts solves whose phase times it cannot read, and keeps
  those as ordinary solves.
- Export before downgrading. Older builds reject a v9 envelope and complete
  snapshots with phases. They read a native backup or existing IndexedDB records
  without the phases, show the session as practice, and drop the splits from
  records they save. Total times, penalties and scrambles are unaffected.

## Sessions v10 safety review — solve tags

- Add one optional solve field, `tags`: up to 10 labels of up to 30 characters, in
  the order they were added. A label is one line without commas. Since
  2026-12-30 capital letters matter; before, two labels that differed only in them
  were the same one, and an older build still drops the second from a solve it
  saves, and refuses to restore a complete backup that has both on one solve. The stored format is the same. A solve without tags has no
  `tags` field. `fieldUpdates.tags` records the last edit. v1–9 data has neither
  and loads unchanged. `sessions-v10.json` freezes a solve with two tags.
- There is no list of tags to keep in step. Suggestions and Analytics choices come
  from the solves themselves, so settings v35 does not change.
- Times, penalties, comments and every other solve field keep their meaning, and
  statistics never read tags. Only the Analytics tag filter does, and it starts off.
- A solve is never dropped for its tags. Labels that cannot be read are left out,
  and the solve and its other labels stay.
- Adding or removing a tag changes that one tag on the latest stored solve, so it
  cannot undo another tag. It saves before it shows, like a comment. When two
  copies of a solve differ, the newer tag edit wins as a whole, and other fields
  are decided separately. Merging, splitting, Undo and the pending-completion
  buffer carry tags.
- The bump makes an older build refuse a v10 envelope instead of dropping its tags.
  The IndexedDB records carry no sessions version, so that check does not cover
  them; see the downgrade note below. The existing checked migration archives v7,
  v8 and v9 bytes before writing v10. Tests cover each archive and a failed write
  that leaves the old bytes in place. The existing future-version test still
  rejects unknown versions.
- The IndexedDB layout stays v1; tags are part of the existing solve records.
  Training v1, deletion records, recovery archives and the backup schedule do not
  change.
- Native v1 and complete Drive v1 backups carry tags. Older backups lack them and
  restore as before. In a complete backup, tags that would have to be changed fail
  the lossless comparison. A native backup follows the loading rules above.
- Export before downgrading. Older builds reject a v10 envelope and complete
  snapshots with tags. They read a native backup or existing IndexedDB records
  without the tags, and drop them from solves they save. Nothing else is affected.

## Backup after a PB v1 safety review

- Add one localStorage record, `cubelab:backup-after-pb:v1`, frozen in
  `backup-after-pb-v1.json`. It holds the switch and solve positions, never solve
  data. A missing record means on. Unknown versions and malformed values read as
  off, since they may hold an opt-out, and are not rewritten until the switch is
  used. A saved off choice from the first release stays off.
- It is separate from the v1 schedule record on purpose. Older builds reject an
  unknown schedule field or mode, and that check runs inside timer saves.
- Sessions v8, settings v26, Training v1, IndexedDB, recovery archives, deletion
  records, native backups and complete Drive backups do not change. No migration
  is needed.
- A restore clears a waiting PB and leaves the switch as it was. Older builds
  ignore the record, so downgrading is safe.

## Backup after a PB v2 safety review

- The same localStorage key, `cubelab:backup-after-pb:v1`, now holds payload
  version 2, frozen in `backup-after-pb-v2.json`: a switch and a newest-PB
  position for each of single, ao5 and ao12. A missing record means all on.
- A v1 record is read as v2 in memory: its switch and waiting PB apply to all
  three kinds, so a saved off stays off. It is rewritten as v2 on the next change.
  Unknown versions and malformed values still read as all off and are not
  rewritten until a switch is used.
- Older builds read version 2 as unreadable: the PB trigger is off there and the
  record is kept unless the old switch is used, which replaces it with v1. The
  solve count, timer saves and manual backups are unaffected. An older tab that
  is still open therefore cannot re-enable a kind that was switched off here.
- Sessions v8, settings v26, Training v1, IndexedDB, recovery archives, deletion
  records, native backups and complete Drive backups do not change.

## Current backup v1 safety review

- Add one localStorage record, `cubelab:current-backup:v1`: the ID, date and
  device label of the last Drive backup saved or restored here, the repository
  revision that matched it, and when all data was last replaced. It holds no solve
  data and nothing decides an upload, restore or deletion from it.
- A missing record falls back to the last saved backup in
  `cubelab:full-backup-status:v1`, without saying whether the data matches.
  Unknown versions and malformed values show no current backup.
  `src/lib/currentBackup.test.ts` covers these, so no frozen fixture is added.
- Sessions v10, settings v40, Training v1, IndexedDB, recovery archives, deletion
  records, native backups and complete Drive backups do not change. Older builds
  ignore the record. After a downgrade and a return it can name an earlier backup
  until the next backup or restore.

## Heat Map tool ID safety review

- `cubelab:currentTool:v1` and `presentation.currentTool` in complete Drive
  backups gain the value `heatMap`. `dailyStats` keeps its ID and now opens
  Daily Statistics. No key, field or schema version changes, and no migration or
  new frozen fixture is needed. `presentationBackup.test.ts` covers the round trip.
- Older builds show their default tool for `heatMap`, but refuse to create a
  complete backup while it is the first panel's saved tool and reject a complete
  backup that contains it, without changing data. Before downgrading, choose
  another tool in the first panel.
- Sessions v8, settings v27, Training v1, IndexedDB, recovery archives, deletion
  records and native backups do not change.

## Scramble Sheet tool ID safety review

- `cubelab:currentTool:v1` and `presentation.currentTool` in complete Drive
  backups gain the value `scrambleSheet`, and a ninth panel may use the `:9` key
  suffix. No key, field or schema version changes, and no migration or new frozen
  fixture is needed. `presentationBackup.test.ts` covers the round trip. The sheet
  itself is never stored.
- Older builds show their default tool for `scrambleSheet`, but refuse to create
  a complete backup while it is the first panel's saved tool and reject a complete
  backup that contains it, without changing data. Before downgrading, choose
  another tool in the first panel.

## Add Comment and Add Tags tool ID safety review

- `cubelab:currentTool:v1` and complete backups gain the values `comment` and `tags`, and
  panels 15 and 16 may use the `:15` and `:16` keys. No key, field or schema version
  changes, and no migration or new frozen fixture is needed.
  `presentationBackup.test.ts` carries both through a backup and restore.
- Their panels can be 120 and 156 px high. Older builds accept that size and draw the
  panel at their own minimum.
- Older builds show their default tool for either value, but refuse to create a complete
  backup while it is the first panel's saved tool and reject a complete backup that
  contains it, without changing data. Before downgrading, choose another tool in the
  first panel.
- Comments and tags are saved through the same paths as in the solve menu.

## Tool panels on a phone safety review

- A phone (`src/lib/phoneDevice.ts`) no longer applies `currentTool`, `toolPanelOpen`,
  `toolPanelLayout` and `trainingLastResultLayout` from a complete Drive backup. It keeps
  them in the new device-local key `cubelab:computerPanels:v1` and puts that copy, not its
  own panels, in the backups it makes. A missing or damaged copy backs up as the defaults
  and never stops a backup.
- On every device, a backup whose four values are the defaults leaves the panels alone, so
  a backup from a phone that never held a computer's panels closes nothing. A computer
  that never opened or moved a panel writes the same values.
- The complete backup format stays v1 with the same fields, so no new frozen fixture is
  needed: every existing backup restores, and older builds read new ones. An older build
  on a phone shows the panels again and ignores the new key. A site reset removes the key.
- Sessions v10, settings v40, Training v1, IndexedDB, recovery archives, deletion records
  and native backups do not change. `presentationBackup.test.ts` and
  `e2e/phone-widgets-backup.spec.ts` cover computer to phone to computer.

## Solve breakdown section ID safety review

- `analytics.sections` in the settings gains the ID `breakdown`. No key, field or
  schema version changes, and no migration or new frozen fixture is needed. A layout
  saved without it gains it last and visible, as missing sections always have, and
  every saved position and choice stays. `analyticsSettings.test.ts` covers this.
- A complete backup made before it opens with the section added last. Any other
  missing section still counts as damage. `fullBackup.test.ts` covers both, and
  `full-backup-v1-complete.json` still reproduces its digest without the new entry.
- Older builds drop the unknown ID from saved layouts and native backups, so hiding or
  moving the analysis is forgotten there. They reject a complete backup that contains
  it, without changing data. Export a native backup before downgrading.
- Sessions v9, settings v35, Training v1, IndexedDB, recovery archives and deletion
  records do not change. The breakdown only reads phase times.

## Settings v29 safety review — ao5/ao12 style

- Add `timerAverageStyle`: `stacked` (default) or `inline`. Missing and invalid
  values read as `stacked`, so the separate and merged layouts and phones change
  from one line to two rows on update, as the owner asked. The switches that hide
  each average are unchanged. Freeze a v29 `inline` choice and round-trip v1–29.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, IndexedDB, sessions v8
  and Training v1 do not change, and the setting never touches solve data.
- Native and complete Drive v1 backups carry the value. After digest verification,
  a missing value defaults to `stacked` and an invalid one is rejected.
- Export before downgrading. Older builds reject v29 envelopes, may reject newer
  complete backups, and drop the field from native backups. Use a v29-aware
  build to recover.

## Settings v30 safety review — show timer footer

- Add `showTimerFooter`, a boolean that defaults to `true`. Missing and invalid
  values read as `true`, so nothing changes on update. The solve progress and
  total time switches keep their values while the footer is hidden. Freeze a v30
  `false` choice and round-trip v1–30.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, IndexedDB, sessions v8
  and Training v1 do not change, and the setting never touches solve data.
- Native and complete Drive v1 backups carry the value. After digest verification,
  a missing value defaults to `true` and an invalid one is rejected.
- Export before downgrading. Older builds reject v30 envelopes, may reject newer
  complete backups, and drop the field from native backups. Use a v30-aware
  build to recover.

## Settings v31 safety review — type to comment on Timer

- Add `timerTypeToComment`, a boolean that defaults to `false`. Missing and
  invalid values read as `false`, so nothing changes on update. Freeze a v31
  `true` choice and round-trip v1–31.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, IndexedDB, sessions v8
  and Training v1 do not change, and the setting never touches solve data on its own.
- Native and complete Drive v1 backups carry the value. After digest verification,
  a missing value defaults to `false` and an invalid one is rejected.
- Export before downgrading. Older builds reject v31 envelopes, may reject newer
  complete backups, and drop the field from native backups. Use a v31-aware
  build to recover.

## Settings v32 safety review — experimental UI components

- Add `experimentalUiComponents`, a boolean that defaults to `false`. Missing
  and invalid values read as `false`, so nothing changes on update. Freeze a v32
  `true` choice and round-trip v1–32.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, IndexedDB, sessions v8
  and Training v1 do not change, and the setting only swaps UI controls without
  touching solve data.
- Native and complete Drive v1 backups carry the value. After digest verification,
  a missing value defaults to `false` and an invalid one is rejected.
- Export before downgrading. Older builds reject v32 envelopes, may reject newer
  complete backups, and drop the field from native backups. Use a v32-aware
  build to recover.

Since these controls became the only ones (2026-12-30), nothing reads
`experimentalUiComponents`. The field is still validated, saved and backed up as before, so
there is no schema change, a saved choice survives, and an older build that opens the data
follows it again.

## Settings v33 safety review — Confirm Time comment box

- Add `showConfirmTimeComment`, a boolean that defaults to `true`. Missing and
  invalid values read as `true`, so nothing changes on update. Freeze a v33
  `false` choice and round-trip v1–33.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, IndexedDB, sessions v8
  and Training v1 do not change, and the setting only hides a comment field
  without touching solve data.
- Native and complete Drive v1 backups carry the value. After digest verification,
  a missing value defaults to `true` and an invalid one is rejected.
- Export before downgrading. Older builds reject v33 envelopes, may reject newer
  complete backups, and drop the field from native backups. Use a v33-aware
  build to recover.

Since comments moved to the Add Comment tool (2026-12-30), nothing reads
`showConfirmTimeComment`. The field is still validated, saved and backed up as before, so
there is no schema change, a saved choice survives, and an older build that opens the data
follows it again.

## Settings v34 safety review — shortcuts, inspection voice and blindfolded inspection

- Add `keyboardShortcuts`, a boolean that defaults to `true`. Missing and invalid
  values read as `true`: nothing else used these key combinations, and every
  change they make can be undone. Freeze a v34 `false` choice and round-trip v1–34.
- Add `inspectionVoice`, a boolean that defaults to `false`, so an update never
  starts speaking. Missing and invalid values read as `false`. Freeze a v34 `true`
  choice. It only changes sound.
- Add `skipBlindInspection`, a boolean that defaults to `false`, so an update keeps
  each session's inspection. Missing and invalid values read as `false`. Freeze a
  v34 `true` choice. It never rewrites a session's own inspection choice.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, IndexedDB, sessions v8
  and Training v1 do not change. The keys use the same checked result change,
  deletion record and Undo paths as the buttons.
- Native and complete Drive v1 backups carry the values. After digest verification,
  a missing value takes its default and an invalid one is rejected.
- Export before downgrading. Older builds reject v34 envelopes, may reject newer
  complete backups, and drop the new fields from native backups. Use a v34-aware
  build to recover.

## Settings v35 safety review — cube colors

- Add `cubeColors`, one six-digit hex color or `null` for each of U, D, F, B, R and
  L. Missing and invalid values read as `null`, the standard color, so nothing
  changes on update. Freeze a v35 choice of two colors and round-trip v1–35.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, the IndexedDB
  repository, sessions v9 and Training v1 do not change. The colors only change
  drawings.
- Native and complete Drive v1 backups carry the value. After digest verification,
  a missing value defaults to the standard colors and an invalid one is rejected.
- Export before downgrading. Older builds reject v35 envelopes, may reject newer
  complete backups, and drop the field from native backups. Use a v35-aware
  build to recover.

## Settings v36 safety review — blind setup

- Add `blind`, `null` until the person chooses, or an object with `top` and `front`
  (faces naming the colors held up and forward), `letters` (24 different letters or
  digits for each of five piece types), `buffers` (a spot 0–23 for each), `edgeSwap`
  (one of six pairs or `null`) and `words` (a pair of letters to a word of at most 40
  characters). Spots are numbered in Speffz order and must never be renumbered.
- Missing values and values that are not an object read as `null`, so nothing changes
  on update and the tools ask first. Inside a setup, each damaged part falls back to
  the standard on its own, so one bad entry does not lose the words. Freeze a v36
  setup and round-trip v1–36.
- At most 1,200 words are kept. A full list of 552 adds about 15 KB to the settings
  record, and the limit is about 70 KB.
- Cover a failed settings write, future-version rejection and startup migration
  with the existing gates. Storage keys, recovery archives, the IndexedDB
  repository, sessions v10 and Training v1 do not change. No solve is read or
  written by the setup.
- Native and complete Drive v1 backups carry the value. After digest verification,
  a missing value defaults to `null` and an invalid one is rejected.
- Export before downgrading. Older builds reject v36 envelopes, may reject newer
  complete backups, and drop the field from native backups. Use a v36-aware
  build to recover.

## Settings v37 safety review — practice goal

- Add `practiceGoal`: `null`, or one event, average (`single`, `ao5`, `ao12`,
  `ao100`), whole-millisecond target, minutes a day (15, 30, 45, 60) and start time.
  A missing or invalid goal reads as `null`, so nothing changes on update. Freeze a
  v37 goal and round-trip v1–37.
- Progress and the daily mix are worked out from saved solves and attempts and are
  never stored. The older `statTargetsMs` values are not read and stay as they are.
- Existing gates cover a failed settings write, future-version rejection and startup
  migration. Storage keys, recovery archives, the IndexedDB repository, sessions v10
  and Training v1 do not change.
- Native and complete Drive v1 backups carry the goal. Older backups have none, so
  restoring one clears it. A complete backup with an invalid goal is rejected.
- The Today tool adds the ID `today` to `cubelab:currentTool:v1`. As with every new
  tool, older builds show their default tool and refuse a complete backup naming it.
- Export before downgrading. Older builds reject v37 envelopes, may reject newer
  complete backups, and drop the goal from native backups. Use a v37-aware build to
  recover.

## Settings v38 safety review — personal bests

- Add `pbCard` and `pbCelebration`, each `{ enabled, single, ao5, ao12 }`. Only `false`
  switches a field off, so a missing or invalid value reads as on. That keeps the PB card
  message as it was, and the celebration starts on after an update. The kinds are kept
  while `enabled` is `false`. Freeze a v38 choice and round-trip v1–38.
- Existing gates cover a failed settings write, future-version rejection and startup
  migration. Storage keys, recovery archives, the IndexedDB repository, sessions v10 and
  Training v1 do not change. The choices only affect what shows after a solve, never what
  is recorded.
- Native and complete Drive v1 backups carry both. Older backups have neither, so
  restoring one switches both on for every kind. After digest verification, a complete
  backup with an invalid choice is rejected.
- Export before downgrading. Older builds reject v38 envelopes, may reject newer
  complete backups, and drop both choices from native backups. Use a v38-aware build to
  recover.

Since the PB card message was removed (2026-12-30), nothing reads `pbCard`. The field is
still validated, saved and backed up as before, so there is no schema change, a saved choice
survives, and an older build that opens the data follows it again.

## Settings v39 safety review — Blindfolded tab

- Add `blindTraining`. New installs start off. A missing field on v1–38 records
  reads as on, because those builds already opened the trainer from the Training
  Hub. Only `true` or `false` is kept; any other value reads as off. Freeze a v39
  choice of off and round-trip v1–39.
- Existing gates cover a failed settings write, future-version rejection and
  startup migration. Storage keys, recovery archives, the IndexedDB repository,
  sessions v10 and Training v1 do not change. The choice only shows or hides the
  tab. Trainer results stay in `cubelab:blindTrainer:v1` either way.
- Native and complete Drive v1 backups carry the choice. Older backups have no
  field, so restoring one turns the tab on. After digest verification, a complete
  backup with an invalid choice is rejected.
- Export before downgrading. Older builds reject v39 envelopes, may reject newer
  complete backups, and drop the choice from native backups. Use a v39-aware
  build to recover.

## Background picture safety review

- The picture is not a setting, so it cannot enlarge the settings record or a
  backup. It lives in its own database, `cubelab-background` v1, with one store,
  `picture`, and two keys: `bytes` (a JPEG, at most 2 MB) and `strength` (10–80).
- The application repository, its generations, recovery archives, native backups
  and complete Drive backups never read or write it. An unreadable, oversized or
  missing picture shows none. A failed save keeps the picture that was shown.
- Connections close after each request, so Reset All Site Data can delete the
  database, which it lists by name. Older builds ignore it, and their reset
  removes it in browsers that can list databases.

## Backup solve fingerprints safety review

- `cubelab-backup-solves` v1 is a cache with one store, `keys`: two numbers per solve of a
  Google Drive backup, under the file's SHA-256, for at most 20 backups. No persisted solve,
  settings, Training or backup format changes, and no migration is needed.
- The repository, recovery and every backup never read or write it. A missing, damaged or
  other-version record is made again by downloading the backup.
- Connections close after each request, and Reset All Site Data lists it by name. Older builds
  ignore it.

## Training v1 safety review — F2L, COLL and ZBLL

- Training stays at schema v1. `f2l`, `coll` and `zbll` are optional members of
  `preferences.sets` and, for COLL and ZBLL, of `recognitionCounts` and
  `calibrations`. Case, category and precursor IDs for the new sets are accepted
  where OLL and PLL IDs were. `preferences.categories` keeps its four keys.
- No migration. A set is absent until it is used, and loading writes nothing, so
  a history with only OLL and PLL keeps its exact bytes and still opens in an
  older build.
- Validation stays strict. An unknown set, case or category, an F2L recognition
  attempt, a calibration for another set, or a setup that does not reach its case
  makes the store unreadable. The original bytes are kept and nothing is written.
- `training-v1-more-sets.json` freezes a history made by the real controller.
  `src/lib/training/moreSets.test.ts` covers the round trip, a native backup,
  each rejected damage and two tabs changing different sets. `check:data` covers
  failed writes, recovery and startup.
- Recovery archives, IndexedDB blocks, pending copies and generations store
  Training as before. Native and complete Drive v1 backups carry the new sets in
  the same Training section.
- Export before downgrading. Once a session, calibration or preset of a new set is
  saved, an older build blocks the whole local database, solves and settings
  included, keeps the bytes and writes nothing. A tab still running the older build
  cannot save solves or settings until it is reloaded. An older build also rejects a
  backup that holds a new set. If only preferences of a new set are stored, it opens
  and may drop them. Use a build with these sets to recover.

## Training v1 safety review — cross

- Training stays at schema v1. `cross` is another optional member of
  `preferences.sets`, absent until someone practices a cross, so existing data
  needs no migration and is not rewritten.
- A cross has no fixed case and no algorithm. Its case is the set of colors it
  may be solved in (`cross:u`, `cross:ud`), its `generated` setup holds only the
  scramble, and `generatorAlgorithm` and the session's `algorithm` are `null`.
  Validation accepts `null` for a cross only, and rejects a cross with an
  algorithm, a precursor, recognition, algorithm tracking, moves outside an
  official 3×3 scramble or colors in another order. The bytes stay in place.
- `training-v1-cross.json` freezes a history made by the real controller.
  `src/lib/training/crossSet.test.ts` checked that the app still recorded exactly
  this, and covers the round trip, a native backup, each rejected damage and two
  tabs. `check:data` covers failed writes, recovery and startup.
- Native and Google Drive backups carry the new set in the existing Training
  section. The shortest cross shown after an attempt is not stored.
- An older build refuses Training data or a backup that names `cross` and cannot
  open local data until it is updated. The data is not changed. Export before
  downgrading.

## Training v1 safety review — VLS

- Training stays at schema v1. `vls` is an optional member of `preferences.sets`,
  absent until it is used, so existing data needs no migration and is not rewritten.
- Validation accepts VLS case and category IDs. A VLS recognition attempt, a
  setup that says F2L is already solved, or an unknown VLS case makes the store
  unreadable. The original bytes are kept and nothing is written.
- `training-v1-vls.json` freezes a history made by the real controller.
  `src/lib/training/vlsSet.test.ts` covers the round trip, a native backup, each
  rejected damage and a real session. `check:data` covers the frozen fixture.
- Native and complete Drive v1 backups carry VLS in the same Training section.
- Export before downgrading. Once a VLS session or preference is saved, an older
  build blocks the whole local database and a backup that holds the set. The
  data stays intact.

## Training v1 safety review — 1LLL

- Training stays at schema v1. `1lll` is an optional member of `preferences.sets`,
  absent until it is used, so existing data needs no migration and is not rewritten.
- Validation accepts 1LLL case and category IDs. A setup that says F2L is unsolved,
  or an unknown 1LLL case, makes the store unreadable. The original bytes are kept
  and nothing is written.
- `training-v1-1lll.json` freezes a history made by the real controller.
  `src/lib/training/lllSet.test.ts` covers the round trip, a native backup, each
  rejected damage and a real session. `check:data` covers the frozen fixture.
- Native and complete Drive v1 backups carry 1LLL in the same Training section.
- Export before downgrading. Once a 1LLL session, calibration or preference is
  saved, an older build blocks the whole local database and a backup that holds
  the set. The data stays intact.

## Training v1 safety review — +2

- Training stays at schema v1. `result.penalty` already allowed `+2`, but only on
  attempts without `rulesVersion`. An attempt with `rulesVersion` 1 may now have it too.
  Existing data needs no migration and is not rewritten.
- `rawMs` and the stored estimate never include the two seconds. A save may change a
  result only with a newer `resultCorrectedAt`, and may not change the measured time. A +2
  must leave the estimate as it was. An old +2 without `rulesVersion` still counts nowhere,
  so stored recognition counts stay valid.
- `training-v1-plus-two.json` freezes a history made by the real controller.
  `src/lib/training/plusTwo.test.ts` checks that the app still records exactly this,
  and covers the round trip, a native backup, two tabs, refused saves and rejected
  damage. `check:data` covers the frozen fixture, failed writes, recovery and startup.
- Pending copies of a corrected result, recovery archives, native backups and complete
  Drive v1 backups carry it in the same fields.
- Export before downgrading. Once a +2 is saved, an older build blocks the whole local
  database and a backup that holds it. The data stays intact. A tab still running the
  older build must be reloaded.

## Settings v40 safety review — language

- Version 40 adds `uiLanguage` (default `system`). New installs and v1–39
  records without the language field default to `system`. Keep existing storage
  keys, IndexedDB layout and session and Training schemas. Cover the new field
  with the frozen v40 fixture and round-trip all previous fixtures.
- Exercise a failed settings write, archive and restart migration, future
  version rejection and recovery with unchanged bytes. Existing checked
  migration and archive gates apply. The settings never rewrite solve data.
- Native v1 and complete Drive v1 carry these global preferences. After digest
  verification, older snapshots default a missing language to `system`. Reject
  lossy full restores. Training shares the language without storing a copy.
- Before downgrade, preserve a full export. Older readers reject v40.

## Settings v40 — defaults for new users (2026-12-30)

- New installs start with `csTimerStats` and `showSessionTotalTime` on, `solvesView`
  `averages`, eight statistics rows and all five metrics. The version stays 40, because
  no field, type or allowed value changed.
- A saved record, backup or damaged value that lacks one of these fields still reads as
  before (`false`, `list`, four rows, Current and Best), so nobody's saved panels change.
  `settingsDefinitions.test.ts` covers both, and the fixtures are unchanged.
- A downgrade keeps the saved choices, which older builds already understand.

## Training v1 safety review — cross hold

- Training stays at schema v1 and nothing migrates. New cross setups have
  `generatorVersion` `official-scramble:v2`, which means that a single cross color
  is held on the bottom to scramble. `v1` attempts keep white on top and green in
  front, so their shortest cross does not change.
- `generatorVersion` was always checked as free text, so older builds, backups,
  Drive restore and tab merging accept `v2`. An older build shows such an attempt's
  shortest cross for white on top. No data is lost by a downgrade.
- `training-v1-cross-hold.json` freezes a history made by the real controller, and
  `training-v1-cross.json` is unchanged. `src/lib/training/crossSet.test.ts` reads
  both and carries them through a backup.

## Training v1 safety review — cross inspection

- Training stays at schema v1 and no field is new. Inspection can give a new cross attempt
  a +2 or DNF, the same result a correction gives, without `resultCorrectedAt` because
  nothing was corrected. `rawMs` stays the measured time and the inspection time is not stored.
- `src/lib/training/crossSet.test.ts` records both through the real controller and carries
  them through storage and a backup. The +2 rules, recovery, sync and downgrade notes of
  `training-v1-plus-two.json` apply unchanged.

## Settings v41 safety review — overlapping tool panels

- Version 41 adds `toolPanelOverlap` (default `false`). New installs, v1–40 records and
  damaged values keep panels apart, as before. Storage keys, the IndexedDB layout and the
  session and Training schemas do not change. The frozen v41 fixture covers the field and
  all earlier fixtures still round-trip.
- Changing the setting writes only the setting. Panel places keep their own keys and
  format, and are still written only when the person moves or resizes a panel.
- The existing checked migration, archive, failed-write, recovery and future-version tests
  run against version 41. Settings never rewrite solve data.
- Native v1 and complete Drive v1 backups carry the field with the other global settings.
  Older backups have none and restore as `false`.
- Before a downgrade, keep a full export. Older readers reject v41 and leave it unchanged.

## Settings v42 safety review — several practice goals

- Version 42 replaces `practiceGoal` with `practiceGoals`, a list of the same goals, each with
  `pinned`. Records without the list read the v37–41 goal as one pinned goal, so it stays in the
  top bar after an update; v1–36 records and `null` read as an empty list. Once the list is saved,
  the old field is not read.
- The parser leaves out a damaged goal, a second goal for the same event and average, and every
  pin after the first. One damaged goal does not remove the others. The frozen v42 fixture has two
  goals, and v1–42 round-trip.
- The existing checked migration, archive, failed-write, recovery and future-version tests run
  against version 42. Storage keys, the IndexedDB layout and the session and Training schemas do
  not change, and solves are never rewritten.
- A goal edited in an older version in the moment before the update, and not saved yet, is not
  carried over by its pending copy; the goal saved before it is.
- Native v1 and complete Drive v1 backups carry the list. A backup from v37–41 restores its goal as
  the pinned one. A complete backup whose goal or list would have to change is refused, as before;
  `fullBackup.test.ts` covers both.
- Before a downgrade, keep a full export. Older readers reject v42 and leave it unchanged, refuse a
  newer complete backup, and drop the goals from a native one.

## Sessions v11 safety review — Alg Helper text

- Version 11 adds one optional session field, `algHelper`: the text typed in the Alg Helper tool,
  trimmed and at most 5,000 characters. A session without text has no field. v1–10 data has none
  and loads unchanged. `sessions-v11.json` freezes a session with two lines.
- Solves are never read or rewritten for it. Text that cannot be read is left out and the session
  stays. A session with text no longer counts as the untouched first session, so an import or setup
  cannot replace it.
- An edit shows at once and has the same recovery copy as a renamed session, so a reload right after
  typing keeps it. Two tabs merge it as one field; the later save wins. Splitting leaves it with the
  source, merging joins the texts, and clearing solves keeps it.
- The bump makes an older build refuse a v11 envelope. The existing checked migration archives v7 to
  v10 bytes before writing v11. Tests cover each archive and a failed write that leaves the old bytes
  in place, and unknown versions are still rejected. IndexedDB stays v1 and its session records carry
  the field. Settings, Training v1, deletion records and the backup schedule do not change.
- Native v1 and complete Drive v1 backups carry the text. Older backups have none. A complete backup
  whose text would have to change is refused. The panel's place is device-local and not in a backup.
- Export before downgrading. Older builds drop the text from sessions they save and refuse a complete
  backup that has it. Nothing else is affected.

## Settings v43, Matches v1, IndexedDB v2 and Backup v2 safety review — local multiplayer

- **Schema versions:**
  - Settings advance from **v42** to **v43** for `multiplayerStartKeys: { left, right }` (defaults `{ left: 'ControlLeft', right: 'ControlRight' }`). v1–42 records migrate to `{ left: 'ControlLeft', right: 'ControlRight' }`. Malformed, duplicate or unsupported code pairs fall back to defaults in tolerant parsing and fail strict complete-backup comparison; never activate a duplicate pair.
  - Local match history uses a versioned **Matches v1** payload (`{ version: 1, matches, draft }`) stored in a new generation-scoped IndexedDB object store `matches`. `REPOSITORY_DB_VERSION` advances from **1** to **2** so older builds fail closed with `VersionError` instead of silently opening and dropping matches. Upgrading an existing v1 database creates the `matches` store non-destructively and treats an absent record as empty match history without touching sessions, solves, settings or Training.
  - Sessions remain **v11** and Training remains **v1**; local matches never write into solo sessions, solves, PBs, Analytics or Training.
  - Native file backup (`cubelab-backup`) advances from **v1** to **v2** to carry the `matches` v1 section, because v1 readers ignore unknown top-level fields and would otherwise silently drop match history. Readers accept v1 (treated as empty match history on confirmed full replacement) and v2, and reject any version outside 1–2.
  - Complete Google Drive backup (`cubelab-full-backup`) advances from **v1** to **v2** to include `data.matches` (v1), `counts.matches` and `appProperties.matches`. Readers accept v1 (empty match history, `matches: 0`) and v2, and reject any version outside 1–2.
  - Local match deletions use `cubelab:match-deletions:v1` for deletion provenance and Undo, included in emergency recovery packages and site resets and excluded from portable backups.
- **Frozen fixtures:** `settings-v43.json`, `matches-v1.json`, `matches-malformed.json`, `matches-future.json`, `idb-repository-v2.json`, `full-backup-v2.json`, `full-backup-v2-future.json`. All earlier fixtures (`sessions-v1`..`v11`, `settings-v1`..`v42`, `training-v1*`, `native-backup-v1`, `full-backup-v1*`, `idb-repository-v1`) remain untouched.
- **Validation & recovery guarantees:**
  - Every match and round validates timestamps (finite JS Dates), numeric bounds (`0 <= rawMs < 24h`, `targetWins` 1..99), distinct player names (1..40 chars), eligible multiplayer event IDs, unique match and round IDs, `roundOrder` matching round ordinals, outcome consistency (`rawMs === null` only with `penalty === 'dnf'`), and absence of hardware IDs, Bluetooth handles, audio recordings or tokens.
  - Drafts are persisted through the checked repository queue before countdown and on captured results; confirmation commits both seat results and match revision atomically in one transaction with an idempotency key and expected-record check. A failed or ambiguous write keeps unsaved values visible and requires checked readback before retry. Reload restores committed history and any draft without ever resuming a running clock.
  - Conflicting tabs coordinate via `cubelab-db-writer`, `cubelab-activity` and `cubelab-match-writer`: a second tab can read committed match history but cannot score the same match, and an active match blocks session replacement, restore, reset and auto sign-in popups.
  - Staged generation restore writes every store including `matches`, verifies read-back before flipping the generation pointer, and aborts cleanly on interruption, corruption, quota failure or revision mismatch so partial restores never activate. Restore confirmations always display current and incoming match counts, including when incoming is `0`.
  - Additive csTimer imports preserve local match history unchanged. Matches never trigger personal-best backups and restoring a backup never triggers an upload.
- **Downgrade & rollback:** Preserve a pre-upgrade export before downgrading. Older builds reject IndexedDB v2, Settings v43, native backup v2 and Drive backup v2 rather than corrupting or truncating data. Rolling back to an older reader requires compatible v1/v42 data and omits local match history; older builds cannot read the new match history.

## Settings v44 safety review — experimental backup merge toggle

- Version 44 adds global boolean `experimentalBackupMerge` (default `false`). New installs, v1–43 records and damaged values read as `false`, keeping replace-only restore as the default and hiding backup merging until opted in.
- `settings-v44.json` freezes an opt-in (`experimentalBackupMerge: true`) fixture; all v1–44 fixtures round-trip with documented defaults, and unknown future versions remain rejected without rewriting bytes. Existing checked migration, archive, failed-write and recovery tests run against version 44.
- Storage keys, IndexedDB layout, Sessions v11, Training v1, Matches v1, Native Backup v2 and Complete Drive Backup v2 schemas are unchanged. Changing the toggle writes only settings and never rewrites solve, session, Training or match records.
- Native v2 and complete Drive v2 backups carry `experimentalBackupMerge` with the other global settings. Older backups without it fill `false` only after integrity verification; malformed types fail strict complete-backup comparison and lossy restores remain rejected.
- **Downgrade & rollback:** Export before downgrading. Older readers reject v44 settings envelopes and leave bytes unchanged; use a v44-aware build to recover.

## Sessions v12 safety review — locked inspection penalties

- **Schema version:** Sessions advance from **v11** to **v12** to add one optional solve field, `inspectionPenalty?: '+2' | 'dnf'`. Solves recorded without exceeding the 15 s / 17 s WCA inspection limits omit the field. v1–11 records have none and load unchanged without rewriting solves.
- **Frozen fixture:** `sessions-v12.json` freezes a v12 collection retaining all v11 content, adding `inspectionPenalty: "+2"` on the phased `+2` solve and a new solve with `penalty: "dnf"` and `inspectionPenalty: "dnf"`. Earlier fixtures `sessions-v1.json` … `sessions-v11.json` stay untouched.
- **Validation & migration:** Tolerant `parseSolve` retains `inspectionPenalty` only when it is `'+2'` or `'dnf'` and matches `solve.penalty`; malformed or mismatched values are dropped (while strict complete-backup comparison rejects any snapshot whose `inspectionPenalty` would have to change). The checked startup migration archives v1–11 bytes before writing v12; failed writes preserve the prior bytes, and unknown future versions remain rejected.
- **Recovery & locking:** `setSolvePenalty`, `useSolveUndo`, `handleSetPenalty`, keyboard shortcuts, phone swipes, Confirm Time, Solve History inline buttons/menus, Solve Details dialog, and Phone Solve Strip refuse to alter a solve with `inspectionPenalty`. Deletion, comments, tags, copy, and retry remain available.
- **Backup & merge compatibility:** IndexedDB v2, Settings v44, Matches v1, Native Backup v2, and Complete Drive Backup v2 schemas are unchanged. `solveMerge.ts` and `backupMerge.ts` preserve locked inspection penalties across merges so merging can never unlock or alter an over-inspection penalty (`'dnf'` wins over `'+2'` if both conflict). Training remains schema v1 with optional `inspectionPenalty` on `TrainingAttempt` (validated to match `result.penalty` on sets with inspection).
- **Downgrade & rollback:** Export before downgrading. Older readers reject v12 session envelopes and leave bytes unchanged, and older builds may drop `inspectionPenalty` from native backups; use a v12-aware build to recover.
