# CubeLab status

**Updated:** 2027-01-02. Release `0.53.270102:0`. This is the current implementation/verification record
and immediate work queue. [README.md](README.md) describes the product;
[KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) records current boundaries;
[ROADMAP.md](ROADMAP.md) lists the retained follow-ups alongside delivered work.

## Session dropdown typeahead and locked inspection penalties — 2027-01-02 (0.53.270102:0)

Added multi-character typeahead (`src/lib/typeahead.ts`) across the Timer **Sessions** popover
(`SessionPanel.tsx`), **Analytics** Sessions multi-select popover (`AnalyticsPage.tsx`), and themed
`Select` / combobox dropdowns (`ShadcnSelectAdapter.tsx`). Typing focuses and scrolls to matching
sessions without switching or toggling immediately, normalizes ASCII `x` to match `×`, keeps Space
inside active multi-word queries, supports Backspace and repeated-letter cycling, and prevents global
timer/comment key listeners from stealing keys while popovers are open (`OPEN_POPUP_SELECTOR` in
`keyboardTargets.ts`, `pointerFocus.ts`, and `useTimerKeyboard.ts`). Also permanently locked `+2` and
`DNF` penalties applied automatically from exceeding the 15 s / 17 s WCA inspection limits across
Timer solves (Sessions schema **v11 → v12** with optional `inspectionPenalty`, frozen fixture
`tests/fixtures/storage/sessions-v12.json`, safety review in `tests/fixtures/storage/README.md`, and
merge preservation in `solveMerge.ts`/`backupMerge.ts`), Training cross practice (schema remains v1),
and Local multiplayer round review (`lockedSeatInspectionPenalty` in `src/lib/multiplayer/machine.ts`).
Settings v44, Matches v1, IndexedDB v2, Native Backup v2, and Complete Drive Backup v2 are unchanged.

**Verification:** `npm run typecheck` and `npm run lint` (0 errors, 17 pre-existing warnings);
`npm run check:data` (18/18 files, 445/445 tests); focused Vitest (14 files, 302/302 tests after
updating expectations in `machine.test.ts`, `useTimer.test.ts`, and `SessionPanel.test.tsx`);
Chromium Playwright `--workers=4` (`session-typeahead`, `inspection-penalty-lock`, `keyboard-focus`,
`session-management`, `cross-drill`, `local-multiplayer`, `ui-controls` — 84/85 passing after fixing
duplicate `data-session-id` in `SessionPanel.tsx` and spec selectors; the remaining failure is the
pre-existing `e2e/ui-controls.spec.ts:101` assertion matching `0.51.270102:0`'s experimental backup
merge setting text); clean non-mock `npm run build` (`dist/sw.js` precached 205 entries, 8532.93 KiB);
`src/lib/versionHistory.test.ts` and `git diff --check`. Not run: Firefox, WebKit, and the full
Vitest/Playwright suites.

## Scramble preview in solve menus — 2027-01-02 (0.52.270102:0)

Added a **Show 2D net** / **Show 3D** toggle button in the solve card (Averages/Pace), the detailed
list/table solve menu, and the csTimer solve menu dialog (`SolveDetailsDialog`), driven by the
existing **Settings → Draw Scramble visualization** (`drawScrambleMode`) and **Drag to rotate 3D
Draw Scramble** (`drawScrambleRotate`) preferences. Extracted pure diagram resolution into
`src/lib/scrambleDiagram.ts` and shared the persistent offscreen `TwistyCube` renderer via
`src/components/ScrambleDiagram.tsx` (separate slot for solve menus so a live 3D Draw Scramble panel
and a solve menu 3D preview can stay open together, with `popover="manual"` top-layer display inside
modal `<dialog>` elements, `MutationObserver` + `requestAnimationFrame` repositioning, container
scroll clipping, and `data-solve-menu-portal="true"` pointer isolation in `useHistoryMenu.ts`).
No persisted schema changes.

**Verification:** `npm run typecheck` and `npm run lint` (0 errors, 17 pre-existing warnings);
focused Vitest (`scrambleDiagram`, `ToolPanel`, `SolveHistory`, `SolveDetailsDialog` — 4 files,
81/81 tests); Chromium Playwright `--workers=4` (`solve-scramble-view`, `cstimer-solves`,
`solve-tags`, `pb-card` — 27/27 tests; `draw-scramble -g "3D|2D"` — 13/13 tests); clean non-mock
`npm run build` (`dist/sw.js` precached 205 entries with `search-worker-entry-Dxx0jK4m.js`);
`src/lib/versionHistory.test.ts` and `git diff --check`. Not run: Firefox, WebKit, the full
Vitest/Playwright suites, and the pre-existing `draw-scramble.spec.ts:284` tool-count assertion
(15 vs 16).

## Statistics table stays on one line — 2027-01-02 (0.51.270102:1)

The csTimer statistics table wrapped times, headings and labels in the middle of a word when the Times
column was near its 256 px minimum. Cells no longer wrap. `useStatsTableFit` measures the hidden copy of
the table at a fixed 100 px font and sets the ems it needs as `--stats-em`; `stats.css` caps the font
from that and the container width, so a resize needs no new measurement. While the Times width is
dragged, `TimesWidthHandle` gives the tables their remaining room as `--stats-room`. At the minimum
width, text is about 10 px for times of one to two minutes and about 8 px for times over 100 minutes.
No schema changes.

**Verification:** typecheck; lint of the changed folders; Vitest `TimesWidthHandle` and `StatsPanel`
(32 tests) and `versionHistory`; Chromium `e2e/statistics.spec.ts` csTimer table tests; the two new
one-line tests also in Firefox, and confirmed to fail on the previous code; `npm run build`. Kept small
on the owner's request to save CPU. Not run: WebKit and the full Vitest and Playwright suites.

## Experimental backup merge toggle — 2027-01-02 (0.51.270102:0)

Restored replace-only backup restore as the default for both local files and Google Drive restores,
and moved backup merging (`Merge from file` / `Merge backup`, the in-dialog merge option, and
overlapping Google Drive restore auto-merge) behind **Settings → Data & backups → Experimental →
Backup merge and smart restore (experimental)** (`experimentalBackupMerge`, default `false`).
Backup names (`0.49`) and duplicate solve counts in the backup list (`0.50`) remain enabled by default.
Settings advance from **v43** to **v44** with frozen fixture `tests/fixtures/storage/settings-v44.json`
and safety review in `tests/fixtures/storage/README.md`; Sessions v11, Training v1, Matches v1,
IndexedDB v2, Native Backup v2, and Complete Drive Backup v2 are unchanged.

**Verification:** `npm run typecheck` and `npm run lint` (0 errors, 17 pre-existing warnings);
focused Vitest (`settingsDefinitions`, `storage`, `frozenStorageCompatibility`, `fullBackup`,
`backupMerge`, `DataDialog`, `DriveRestore`, `SettingsDialog` — 8 files, 358/358 tests);
`npm run check:data` (18 files, 443/443 tests); Chromium Playwright `--workers=4` (`backup-merge`,
`full-backup`, `backup-duplicates`, `backup-names`, `backup-large`, `settings-redesign` — 22/22 tests);
clean non-mock `npm run build` (`dist/sw.js` precached 205 entries); `git diff --check`.
`src/lib/versionHistory.test.ts` verified for the release commit. Not run: Firefox, WebKit,
full Vitest/Playwright suites, and live Google Drive validation.

## Duplicate solves in the backup list — 2027-01-02 (0.50.270102:0)

Each Google Drive backup in a list, and in the restore popup, shows how many of its solves are already
in this browser and how many are new, by the same rules as a merge. Drive properties hold only totals,
so a row on screen downloads its backup once; fingerprints are kept in `cubelab-backup-solves` (see
`tests/fixtures/storage/README.md`). No schema changes, and backups made before this work. Not checked
against a real Google account.

**Verification:** typecheck and lint; the full unit suite, including a comparison with `mergeBackupData`;
`npm run check:data`; Chromium `e2e/backup-duplicates.spec.ts` (routed Google answers, a version 1
backup, a failed download, a reload without downloads), `backup-names`, `full-backup`, `backup-large`,
`backup-merge`, `drive-sign-in`.

## Backup names — 2027-01-01 (0.49.270101:0)

A Google Drive backup can be renamed by selecting its name. `renameFullBackup` uploads the same
verified bytes with `name`, `renamedAt` and `originalCreatedTime` in the file's Drive properties, marks the
copy complete, then deletes the original. No persisted schema changes: the backup file (v2), its ID
and its checksum are the same, and older builds ignore the added properties. A copy cut off midway
is never listed and is deleted by cleanup after a day. Not checked against a real Google account.

**Verification:** typecheck and lint; focused Vitest (`fullBackup`, `fullBackupDrive`, `driveTransport`,
`DriveRestore`, `Onboarding`); `npm run check:data`; the full unit suite; Chromium `e2e/backup-names.spec.ts`
(real transport against routed Google answers), `full-backup`, `backup-large`, `backup-merge`, `drive-sign-in`.

## Backup merging — 2027-01-01 (0.48.270101:0)

Implemented pure, deterministic backup merging in `src/lib/backupMerge.ts` with no schema changes
(sessions v11, settings v43, Training v1, matches v1, backup v2) and no revival of the retired
background cloud merge protocol:

- **Deduplication and placement:** solves match first by stable `solve.id` (`mergeSolveFields`
  folding differing edits deterministically without fabricating metadata on exact duplicates), then
  one-to-one by content key `(event, createdAt, rawMs, scramble, phaseSplitsMs)` so re-imported or
  cross-device csTimer-derived solves do not duplicate while pre-existing duplicates stay intact.
  Unmatched solves join their matching session ID, a single compatible overlap session, or a new
  uniquely named session; incompatible ID collisions split safely into `(merged)` sessions.
  Competition rounds, phased splits, session transfers, and `algHelper` text are preserved.
- **Full scope:** Training history (v1) merges visits, attempts, calibrations, presets, newer
  `resultCorrectedAt` corrections, and `recognitionCounts` high-water marks (validated with
  `assertTrainingData` and `stripRetiredAlgorithmTracking`); Local multiplayer match history (v1)
  merges by ID picking higher `revision` / `updatedAt` / round count (validated with
  `assertMatchesData`). Local settings stay intact on merge.
- **Entry points and deletion records:** **Merge from file** (and **Merge backup** in standalone
  `DataDialog`) plus an in-dialog **Merge into local data / Replace local data** toggle reuse
  `commitDurableReplacement` (`kind: 'additive-import'`). Local file merge skips active local
  deletion tombstones by default with an opt-in checkbox (`merge-include-deleted`). Google Drive
  restore keeps its single **Restore** button and automatically merges (with `includeDeleted: true`
  and `keepSchedule: true`, never uploading) when the verified backup shares history with local data
  and adds new records.

**Verification (2027-01-01):** `npm run typecheck`, `npm run lint` (0 warnings / 0 errors across the
7 touched files), focused Vitest (8 files, 291 tests including `src/lib/backupMerge.test.ts`,
`src/components/DataDialog.test.tsx`, `src/components/DriveRestore.test.tsx`), `npm run check:data`
(18 files, 441 tests), `npm run build`, and Playwright Chromium `--workers=4`: `e2e/backup-merge.spec.ts`
(3 passed), `e2e/full-backup.spec.ts`, `e2e/training-backup.spec.ts`, and `e2e/backup-large.spec.ts`
(13 passed, 16/16 total).

## Local multiplayer — 2027-01-01 (0.47.270101:0)

Implemented the full **Local match** workspace (two players on one device) in one cohesive release: dedicated lazy-loaded full-screen
workspace entered from **Local match** in the header, **Match** in the csTimer dock, or the phone
header/landscape-rail icon button; unified adapter interface supporting GAN Bluetooth, wired StackMat
G4/G5, keyboard and manual entry across all 7 requested pairings and all 3 extra exposed pairings
(16 ordered configurations); authoritative keyboard contract (`ControlLeft` / `ControlRight`,
Settings → Timer → Local multiplayer press-to-bind/search/Escape cancel/swap/defaults, shared
`settings.stopWithAnyKey` editable even when solo input is Mouse, US physical split `5|6`, `T|Y`,
`G|H`, `B|N`, Space excluded, Escape interrupts, two-color setup rehearsal map); **Shared
inspection** toggle defaulting to the global master Inspection setting and overridable per match;
single `cubelab-bluetooth-timer` Web Lock with dual independent GAN sessions and solo handoff
dialog; local silent `/stackmat-worklet.js` `AudioWorklet` + pure streaming UART decoder with
alias/mirror/track-loss rejection; manual typed entry reusing `src/lib/timeEntry.ts` plus untimed
DNF and explicit inspection ruling; and separate durable match history with RFC-4180 formula-safe
CSV export, undo (including winning round), void & replace, rematches with new IDs, and
hold-to-confirm deletion.

**Storage schema decisions** — IndexedDB `cubelab` bumped to **v2** (`matches` store,
generation-scoped); **Settings v43** (`multiplayerStartKeys`); **Matches v1**; **Native Backup v2**;
and **Complete Drive Backup v2**. **Sessions v11** and **Training v1** remain unchanged. Pre-upgrade
v1 backups still import cleanly with `0` matches on confirmed full replacement; additive csTimer
imports preserve existing matches. Safety review and frozen fixtures live in
`tests/fixtures/storage/`. Updated restore scope copy in `DriveBackupList.tsx` and
`FullDriveBackupDialog.tsx` to include match history.

**Verification** — All runs muted and headless, Chromium 4 workers:
- `npm run typecheck` and `npm run lint`: pass (0 errors; 17 warnings).
- `npm run check:data`: pass (18 files, 441/441 tests).
- Focused unit suite (`src/lib/multiplayer`, `src/lib/stackmat`, `src/lib/bluetooth`, `machine.test.ts`, `timeEntry.test.ts`, `settingsDefinitions.test.ts`, `stats.test.ts`, `multiTab.test.ts`, `repository.test.ts`): pass (18 files, 218/218 tests).
- Component tests (`AppHeader`, `CsTimerDock`, `PhoneNav`, `BluetoothTimerDialog`): pass (4 files, 26/26 tests).
- Full Vitest suite: 250/250 files, 3,046/3,046 tests verified green (`DriveRestore.test.tsx` 54/54 after updating restore-scope copy; `svgAssets.test.ts` 9/9 standalone after a 5 s parallel-load timeout).
- `e2e/local-multiplayer.spec.ts` (Chromium, 4 workers): pass (23/23 tests — all 16 ordered input pairings, keyboard contract regressions, Settings search/rebind/swap/Mouse mode/reload, hardware guards, inspection default toggle, solo GAN handoff, undo winning round, rematch, manual penalty syntax, history filter, CSV download, hold-to-delete, csTimer dock, dark/light themes, 320/390/768/1280 responsive viewports, live-region discipline, blur safety, and real offline `AudioWorklet.addModule('/stackmat-worklet.js')` + `cubing.js` scramble-worker smoke test under SW control).
- Neighboring Chromium specs (`bluetooth-timer`, `typed-entry`, `keyboard-focus`, `timer-response`, `single-tab`): pass (32/32 tests).
- Backup Chromium specs (`backup-large`, `full-backup`, plus `timer.spec.ts` backup export/import): pass (10/10 + 1/1 tests after updating `backup-large.spec.ts` `matches: 0` and `timer.spec.ts` `backup.version === 2`).
- Full Chromium Playwright run (`PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- --project=chromium`): 804 passed, 9 failed out of 813 before the targeted test updates — `timer.spec.ts:2288` (`backup.version === 1` → fixed to `2` and verified), `backup-large.spec.ts:122` (missing `matches: 0` → fixed and verified), `draw-scramble.spec.ts:284` (tool count 15 vs 16 — pre-existing from `01622cf` Alg Helper, left untouched), and 6 `drive-sign-in.spec.ts` auto-sign-in tests (confirmed via Chromium probe that `navigator.onLine` is `false` inside the offline sandbox, so `maySignInNow()` intentionally declines to open Google's window).
- Clean non-mock `npm run build`: pass; `dist/stackmat-worklet.js` (1,301 B) and `search-worker-entry-Dxx0jK4m.js` precached in `dist/sw.js` (191 entries); `vite.config.ts` retains `modulePreload: false` and cubing worker isolation; `dist/assets/LocalMatchPage-*.js` is lazy-loaded.
- `git diff --check`: pass.

**Not run** — Physical hardware matrix (dual GAN Bluetooth, dual wired USB audio StackMat G4/G5,
mixed physical pairings, physical keyboard rollover, 20-round reverse-order runs), Firefox and
WebKit Playwright suites, and live Google Drive validation.

## Solves heading count spacing — 2027-01-01 (0.46.270101:1)

Owner request: the completed/total solve count (`29 / 29`) sat too far from **Solves**. Adding
`margin-inline-end: auto` to `.solve-totals` in `src/styles/solves.css` keeps the count right beside
**Solves** (10 px gap) while pushing **Mean** to the right edge and preserving clean wrapping in narrow
panels. Added a heading-gap assertion to `e2e/timer-footer.spec.ts`. Sessions, settings and Training
schemas are unchanged.

**Verification** — typecheck, lint (0 errors), `versionHistory.test.ts` and a production build pass.
Chromium `timer-footer` and `solve-selection` passed 27 of 27. Screenshots and bounding-box checks in
headless Chromium confirmed a 10 px gap from **Solves** to `29 / 29` in averages (296 px and 340 px
sidebar), pace, list and phone (375 px) views. Not run: Firefox, WebKit, the rest of Vitest and the
rest of the Playwright suite.

## Alg Helper — 2027-01-01 (0.46.270101:0)

Owner request: a text box for the algs they need, above the time and also while the timer fills the
screen, with separate text per session that backups carry. It is a tool in the **Function** menu. Sessions
move to **v11** for the optional `algHelper` text; the safety review is in `tests/fixtures/storage/README.md`.
`ToolPanels.tsx` measures the free space above the time, and the panel keeps its own saved place
(`cubelab:toolPanelLayout:v1:algHelper`), so it never opens where another tool was left. In a full-screen
solve `tools.css` shows only the text, and presses go through it to the timer.

**Verification** — typecheck and lint (0 errors) pass. The full Vitest suite had one failure in 2,991, the
tool count in `ToolPanel.test.tsx`, corrected and passing. Chromium passes `alg-helper` (6) in all three
layouts and on a phone, and 58 of 60 tests in 7 neighboring files: one wrongly included this tool and
passes without it, and the other is the csTimer Training Hub skeleton test known to be 4 px off in the
cloud container. Looked at in light, dark and the csTimer layout, and on a phone both ways. Not run:
Firefox, WebKit, the other Playwright specs and a real phone.

## Several practice goals and a pin — 2027-01-01 (0.45.270101:0)

Owner request: several goals at once, and one pinned to the top bar. `practiceGoals` (settings **v42**)
replaces the single `practiceGoal`, which carries over pinned, also from a backup. Each event and
average can have one goal, each with its own daily mix. Buttons in the Today card switch between goals,
or a menu in the Timer's Today tool (`small`), where there is no room for buttons. **Pin** chooses the
goal for the button beside Weekly recap, and pressing it again leaves the top bar without one. The
pinned goal keeps the owner's rule to show only on pages where its practice counts, and comes first in
the Today card (`pinnedFirst`; the saved order does not change). An only goal is pinned by itself: the first
one, and the last one left after the pinned goal is removed (`removeGoal`). One the user unpinned stays so.
The safety review is in `tests/fixtures/storage/README.md`.

**Verification** — typecheck, lint (0 errors) and the full Vitest suite pass (2,971 tests), including settings
v1 to v42 and restoring older backups. Chromium passes 137 of 138 tests in 14 browser files, among them
`practice-goal`, `phone-layout`, `cstimer-layout`, `tool-panel-overlap`, `full-backup` and `accessibility`.
The one failure is the csTimer Training Hub skeleton test, 4 px off in the cloud container and equally
so on 0.44.270101:1. Looked at with one, three and eight goals, in light, dark and the csTimer layout, and
at 390 and 360 px. `practice-goal` ran again after the pinned goal moved to the front, and passes in Firefox
and WebKit on the owner's computer. Not run: the other Playwright specs and a real phone.

## PB stickers behind the time — 2027-01-01 (0.44.270101:1)

The owner asked for the stickers to run behind the time as well. `celebration.ts` now only gets the
point where they start and the boxes to avoid, which are the scramble, the version and the panels of
the csTimer layout. While the canvas is there, `pb-celebration.css` gives the digits an edge in
`--timer-bg` and the averages, the difference and other small text a solid backing. A speck of color
above a decimal point looked like a colon without it.

**Verification** — typecheck, lint and the full unit suite pass (2,952 tests), and 92 Chromium tests
in 8 timer browser files, all on 0.42.270101:0. On this base typecheck, lint, 4 focused unit files and
`pb-celebration.spec.ts` in Chromium and Firefox pass. Looked at in light and dark, both layouts, typed times,
seven-segment digits, a background picture and phones. WebKit and a real phone were not run.

## Two days in Comparison — 2027-01-01 (0.44.270101:0)

Owner request: compare two specific days. The owner chose Comparison in Analytics, which now has
**Two days** after **Two months**. `comparison.ts` groups solves by local calendar day and keeps a
picked day when the page filters empty it. Each side is picked in `DayPicker.tsx`, a month calendar in
which only days with solves can be chosen. Its arrows and month list skip months without solves. The
month grid is shared with the Analytics date range (`src/lib/calendar.ts`). The Active days row is left
out for days. Nothing new is stored, and no schema changes.

**Verification** — typecheck, lint (0 errors) and the full Vitest suite pass (2,959; one scramble test timed out
on a busy machine and passed alone). Chromium passes `analytics` and `analytics-layout` (36). The case for the event menus at 320x568 and 150% zoom fails now
and then, equally often on the build of 0.42.270101:0. Looked at in light, dark and the csTimer layout
at 1280 px, and at 390 and 320 px. Not run: Firefox, WebKit, the other Playwright specs and a real phone.

## A setting for overlapping tool panels — 2027-01-01 (0.43.270101:0)

**Settings → Appearance → Let tool panels overlap** (`toolPanelOverlap`, off by default) lets panels
cover each other: every panel keeps its own place, none is refused or hidden, and the one in use is
in front. New panels that do not fit start in closer rows that leave their headers clear. Turning it
off moves panels apart on screen without changing saved places, so turning it on again restores them
unless one was moved meanwhile. Settings become schema **v41**; the safety review is in
`tests/fixtures/storage/README.md`.

**Verification** — typecheck, lint (0 errors), the full Vitest suite (2,957), `check:data` (429) and
the build pass. Chromium passes `tool-panel-overlap`, `tools`, `settings-redesign`,
`cstimer-layout`, `phone-layout` and `accessibility`; Firefox passes `tool-panel-overlap`. Looked at
in light at 1280x800 and 390x844. Not run: WebKit, the other Playwright specs and a real phone.

## The PB card as a staircase — 2027-01-01 (0.42.270101:0)

The owner picked the new PB card from mockups and asked for only "x seconds faster" and the theme's
colors. `pbCardImage.ts` draws every new best (`bestSteps` in `pbCard.ts`) as a step down in
`--accent` on `--timer-bg`, with the new one on the last step and the big time below. Text uses
`--on-accent` and `--text`, or black or white where an own color would hide them (`readable`). The
text stands on the bottom edge, so a long scramble makes the time and the staircase smaller. Averages
up to ao12 list their times, without scrambles. Only a first result shows the 2D net. The window, its
buttons, the file name, settings and stored data do not change.

**Verification** — typecheck, lint (0 errors) and `check:data` pass. The full Vitest suite passed 2,950
of 2,952 tests in a copy without `docs/training`; the other two, in `svgAssets.test.ts`, need those
files and pass on the owner's computer. Chromium passes `pb-card`, `pb-celebration` and
`cstimer-solves`; Firefox passes `pb-card` (its clipboard test skips there). Looked at 20 cards: single,
ao5, ao12, ao100 and mo3, first results, Megaminx, 7x7 and 17x17 scrambles, times over an hour,
12,000 solves, all four accents in light or dark, and own colors; and the window at 1280x800, on a
phone upright and sideways. Not run: WebKit, the other Playwright specs and a real phone.

## A new PB celebration — 2027-01-01 (0.41.270101:0)

The confetti, fireworks and gold label are gone; the owner picked the replacement from mockups.
A new best fills the timer with scrambled stickers that flip to the accent color and clear, in
2.3 seconds (`celebration.ts`). `PbCelebrationCanvas.tsx` now lies in the timer stage, behind the
readout, and measures it once: the stickers leave the time, label, averages, scramble and csTimer
panels free. The label is a strip with each best and Share (`BestLabel.tsx`). **Preview** plays on
a small timer in Settings. The choice of bests, when it ends, and stored data do not change.

**Verification** — typecheck, lint, the data check and the full unit suite pass (2,948 tests). In
Chromium 16 affected browser files ran: 147 of 149 tests passed. The other two, one in
`timer-stability.spec.ts` (a second Space press on stop) and one in `timer-swipes.spec.ts` (a swipe
that begins on an average), pass alone and fail now and then on a busy computer, also on the build
of 0.40.270101:0. Looked at in light and dark, the csTimer layout, typed times and phones upright
and sideways. In Firefox 162 a scripted new best played in 2.3 seconds at 60 frames a second, at
1280x800 and 390x844; the browser tests were not run there. WebKit, a real phone and the other
browser files were not run.

## Exact date and time in the solve menu — 2027-01-01 (0.40.270101:0)

Every solve menu shows when the solve was done, to the second, on its own line (`SolveHistory.tsx`).
The one-line views keep the age for solves under a week old (`formatAge` in `format.ts`). The
detailed list's date tooltip also has seconds. No storage or backup format changes.

**Verification** — typecheck, lint (0 errors), `check:data` and the full Vitest suite pass.
Chromium passes `solve-tags`, `cstimer-solves`, `phased-sessions` and
`pb-card`. Looked at in light at 1280 and 320 px wide. Not run: Firefox, WebKit, the other
Playwright specs and a real phone.

## Three rows on the Blindfolded page — 2026-12-31 (0.39.261231:0)

The Blindfolded page shows its practices as three rows, controls on the left and results on the
right (`BlindTrainer.tsx`, `blind.css`). Rows stack by container width, not by device. Letter pairs
lists up to ten weakest pairs; Memo and Timed solves draw the last 12 results as stacked bars, with
a visually hidden table of the same numbers. Memo results cover the chosen kind only, and the page
opens on the kind practiced last. A row without results shows an example in the person's own
lettering. No storage or backup format changes.

**Verification** — typecheck, lint (0 errors), `check:data` and the full Vitest suite pass; one
`SettingsDialog` test timed out while the browser tests ran beside it and passes alone. Chromium
passes `blind-tools`, `accessibility` and `practice-goal`. In `phone-layout`, the csTimer Training
Hub skeleton test is 4 px off in the cloud container used here, and equally so on 0.38.261230:0.
Looked at in dark and light, the csTimer layout, a phone in both directions and narrow windows.
Not run: Firefox, WebKit, the other Playwright specs and a real phone.

## New defaults and one set of controls — 2026-12-30 (0.38.261230:0)

New users start with the statistics table (time, mo3, ao5, ao12, ao25, ao100, ao1000, ao5000 with
Current, Best, Target, BPA and WPA), the session total time and the Averages Solves panel. Settings
saved without those choices keep what they showed (`settingsDefinitions.ts` has a default and a
separate fallback). The shadcn/ui controls are the only ones: the setting, `useExperimentalUi.tsx`,
the original controls and their styles are gone. `experimentalUiComponents` stays in settings v40
unread, so no schema changes. Merged workspace, csTimer layout, csTimer statistics table, csTimer
table and csTimer solve menu are no longer marked experimental.

The Beta marks are gone too: beside the logo in every layout, on Google Drive backup, on
Recognition training and on the legal pages. The terms no longer say "beta" but still say that
features may change or be removed; their date is December 30, 2026.

Defects in these controls fixed on the way: the session list opened behind the csTimer layout's
panels; menus in dialogs opened away from their button at an interface size other than 100%; the
event picker left small windows; session settings drew two arrows; a deleted choice left a
dropdown blank; and a letter on a Settings dropdown also typed in Settings search.

**Verification** — typecheck, lint (0 errors), `check:data` (428) and the full Vitest suite (2,945 in
239 files) pass on top of 0.37.261230:0. The whole Chromium suite ran once on an earlier base: 746
passed and 22 failed. Those were tests written for the old controls or defaults, except one real
defect (the Scramble Sheet row no longer filled its panel). After the fixes every affected file
passes, and so do the Training, tool panel, phone, csTimer layout, backup, legal page and
`ui-controls` specs on the merged code. `analytics` and `ui-controls` passed in Firefox on the
earlier base. Looked at on desktop and phone sizes. Not run: WebKit, the rest of the Firefox suite,
live Google Drive and a real phone.

## Inspection in cross practice — 2026-12-30 (0.37.261230:0)

Cross practice has the Timer's inspection and follows the global inspection settings: on or
off, direction, 8 and 12 second warnings, spoken calls, csTimer colors and cues, and the bar.
Timer session overrides do not apply. Going over records a +2 or DNF through the existing
Training results. Escape or Reset during inspection records nothing and brings a new scramble.
Other sets start without inspection. No schema change: the inspection time is not stored.

**Verification** — typecheck, lint (0 errors), the full Vitest suite (2,935) and `check:data` (428)
pass. Chromium passes `cross-drill`, `practice-goal`, `training`, `inspection-voice`,
`bluetooth-timer`, `timer`, `timer-stability` and `cstimer-layout`. Looked at on desktop, the
csTimer layout and phone widths. Not run: Firefox, WebKit, the other Playwright specs and a real phone.

## Tool panels never overlap — 2026-12-30 (0.36.261230:1)

Open tool panels no longer cover each other (`src/lib/toolPanelArrangement.ts`). A dragged or
resized panel stops at the next one. On load, after a restore and in a smaller window, a panel
whose place is taken moves or shrinks, and one without room is hidden, still open, until there is
room. Adding a panel or choosing a larger tool is refused with a message when it would not fit.
Saved places change only when a panel is moved or resized. No storage or backup format changes.

**Verification** — typecheck, lint, the build and the full Vitest suite (2943) pass. Chromium passes
`tool-panel-overlap` (new), `tools`, `draw-scramble`, `timer-stability`, `phone-widgets-backup`,
`time-trend`, `cstimer-layout`, `blind-tools`, `experimental-ui`, `settings-redesign`,
`keyboard-focus`, `practice-goal`, `phone-layout` and `accessibility`. Firefox passes
`tool-panel-overlap`. Not run: WebKit, which cannot start on this computer, the rest of the
Playwright suite and a real phone.

## +2 and DNF in Training — 2026-12-30 (0.36.261230:0)

Training attempts take a +2 or DNF as Timer solves do: in the row, its menu, Last Result,
Attempt details and with Ctrl+Shift+1, 2 or 3. `trainingAttemptMs` adds the two seconds
wherever Training counts a time; the measured time and stored estimate stay as recorded.
Training stays at v1 with a new frozen fixture (`training-v1-plus-two.json`). An older build
cannot open data or a backup that has a Training +2.

Verified on Arch Linux: typecheck and lint pass, the full Vitest suite passes (2,933 tests) and
`npm run check:data` passes (428). In Chromium the Training, cross drill, practice goal, shortcuts,
csTimer layout, timer and accessibility specs pass. Firefox, WebKit and the other Playwright specs
were not run.

## Computer tool panels stay off phones — 2026-12-30 (0.35.261230:5)

Restoring a Drive backup on a phone no longer opens, moves or closes tool panels, or moves the
Training Last Result panel. The phone keeps the computer's panels aside in
`cubelab:computerPanels:v1` and puts them in its own backups, so another computer still gets them.
A phone that never had them backs up none, and that closes nothing on a computer. The backup format
stays v1; the review is in `tests/fixtures/storage/README.md`.

**Verification** — typecheck, lint (0 errors), `check:data` (427) and the focused Vitest files pass.
Chromium passes `phone-widgets-backup` (new), `full-backup`, `onboarding`, `phone-layout`, `tools`
and `draw-scramble` (76 cases). Not run: Firefox, WebKit, the full Vitest suite, the rest of the
Playwright suite, live Drive and a real phone.

## Weak cases start with every case — 2026-12-30 (0.35.261230:4)

The daily mix's weak cases are every selected case while the category has no practice. After
that they are five: up to three marked difficult, the least tried until each has five attempts,
then the weakest (`pickWeakCases` in `src/lib/dailyMix.ts`). **Practice difficult cases** in
**Edit cases** is off until a case is marked. No schema changes.

**Verification** — typecheck, lint (0 errors), `check:data`, the build, the focused Vitest files and, in
Chromium, `practice-goal`, `training`, `training-hub`, `training-sets` and `cross-drill` pass. Not
run: Firefox, WebKit, the full Vitest suite and the rest of the Playwright suite.

## How to hold the cube for a cross scramble — 2026-12-30 (0.35.261230:3)

Cross practice says how to hold the cube, beside the setup and in Attempt details
(`src/components/training/ScrambleHold.tsx`). A single cross color goes on the bottom with any
side in front; several colors mean white on top and green in front. The shortest cross starts
from the same hold. New setups are marked `official-scramble:v2` in the existing free-text
`generatorVersion`, so earlier attempts keep white on top. Schemas are unchanged, and older
versions, backups and other tabs accept the value.

**Verification** — typecheck, lint (0 errors), `check:data`, the Training and version history
unit tests pass. Chromium passes `cross-drill`, `training`, `training-hub`, `training-sets`,
`training-backup`, `cstimer-layout`, `phone-layout` and `practice-goal`. Looked at on phone
sizes in light and dark. Not run: Firefox, WebKit, the full suites and a real phone.

## Leaving an empty Training session — 2026-12-30 (0.35.261230:2)

Choosing another page during a Training session with no solves ends it at once, with no
**Confirm to end session** and no report. A session with solves still asks. A second press while
the end is being saved does nothing (`handleNavigate` in `src/App.tsx`). No schema changes.

**Verification** — typecheck, lint (0 errors) and, in Chromium, `training`, `cstimer-layout`,
`practice-goal`, `cross-drill` and `phone-layout` (93 cases) and `bluetooth-timer` pass, as do
`check:data` and the version history test. Not run: Firefox, WebKit, the full Vitest suite and the
rest of the Playwright suite.

## Solve rows open from anywhere — 2026-12-30 (0.35.261230:1)

The padding between solves was outside the row's button, so 15 of 47 px of each row ignored
taps and clicks. The button now covers the whole row (`.history-main::before`), which also draws
the line between rows. Training attempts share the row. This was the cause of the failing last
step in `solve-selection`'s phone test, not the scroll before it.

**Verification** — typecheck, lint (0 errors), `check:data` (426), the build and the focused Vitest
files pass. Chromium passes `solve-selection`, `cstimer-solves`, `responsive-timer`,
`phone-layout`, `competition`, `solve-tags`, `tag-rename`, `quick-comment`, `keyboard-focus`,
`training`, `statistics`, `accessibility`, `pb-card` and `about`; `solve-selection` also passes in
Firefox. One `competition` case failed once in 13 runs because it read the saved session
before the conversion was saved; it now waits. Looked at in light, at phone and desktop sizes.
Not run: WebKit, the full Vitest and Playwright suites, and a real phone.

## Add Comment and Add Tags — 2026-12-30 (0.35.261230:0)

Confirm Time is only OK, +2 and DNF again, and its comment setting is gone. Two small tools in
the Function menu act on the latest solve (`src/components/LatestSolveTools.tsx`): **Add
Comment** (150 × 120 px at least) and **Add Tags** (180 × 156), with the solve menu's tag
editor. A new panel opens them at that height (`isCompactTool`); a panel with a saved size keeps
it. Typing goes to Add Comment while it is open. Enter and Escape give the keyboard back, and
both are off during a solve. `showConfirmTimeComment` stays in settings v40 unread, so no
schema changes; the new tool IDs are reviewed in `tests/fixtures/storage/README.md`.

**Verification** — typecheck, lint (0 errors), `check:data` (426), the build and the full Vitest
suite (2,885 in 236 files) pass. Chromium passes `tools`, `keyboard-focus`, `solve-tags`,
`tag-rename`, `draw-scramble`, `typed-entry`, `phone-layout`, `quick-comment`, `cstimer-layout`,
`settings-redesign`, `accessibility`, `about` and `shortcuts`. In `bluetooth-timer`, the lost
connection test failed now and then: 2 of 10 runs here and 3 of 20 on 0.34.261230:0. The test
was wrong, not CubeLab: it pressed Space a few milliseconds after the connection dropped, before
the page showed it. It now waits for the message (60 of 60 runs pass, and a forced early press
loses no solve). The new tests also passed in Firefox and WebKit before the last
rebase. Looked at in light, dark, the csTimer layout, a phone size and with 15 panels open. Not
run: the rest of the Playwright suite and a real phone.

## Renaming tags — 2026-12-30 (0.34.261230:0)

**Settings → Statistics → Tags** lists every tag and renames one on all its solves, in all
sessions, in one save. A name already in use asks first, because the two tags become one. Undo
and Ctrl+Z restore exactly the solves that changed and keep later tag edits. Two tabs merge tag
edits one tag at a time (`src/lib/repository/tabChanges.ts`), so a rename keeps a tag added in
another tab. The time of a solve's last tag edit moves by 1 ms only, so renamed tags do not all
look recent. No schema changes.

**Verification** — typecheck, lint (0 errors), `check:data` (426) and the full Vitest suite
(2,879 in 235 files) pass. Chromium passes `tag-rename`, `solve-tags` (with its backup and
restore case), `accessibility`, `keyboard-focus`, `shortcuts`, `single-tab`, `analytics`,
`settings-redesign`, `cross-tab-timing`, `storage-safety` and `phone-layout` (89). `tag-rename`
also passes in Firefox and WebKit. Renaming a tag on 8,000 solves took 0.4 to 1.5 seconds.
Looked at in light, dark and phone sizes. Not run: the rest of the Playwright suite and a real
phone.

## Recent tags as pills — 2026-12-30 (0.33.261230:0)

Every solve menu shows the tags used last as **+ name** pills, and a **+** pill that opens the
box for a new one, so **Add tags** is gone from the action menu. `recentTags` in
`src/lib/solveTags.ts` reads the order from the solves (`fieldUpdates.tags`, else the solve's
date), so nothing new is stored. Five fit in about two rows. Cubes from 3×3 up, except
blindfolded, always offer `OLL Skip` and `PLL Skip` among them (`hasLastLayerSteps`).
<kbd>Enter</kbd> adds a tag and closes the menu; a click keeps it open. Capital letters now
matter in tags (owner decision). Sessions stay v10; the note is in
`tests/fixtures/storage/README.md`.

**Verification** — typecheck, lint (0 errors), `check:data` (426) and the full Vitest suite
(2,871 in 234 files) pass. Chromium passes `solve-tags`, `keyboard-focus`, `cstimer-solves`,
`quick-comment`, `session-management`, `phased-sessions`, `phone-layout`, `accessibility`,
`competition`, `pb-card`, `analytics` and `about`. In `solve-selection`, the phone press-and-hold
test fails most runs at its last step, a tap that should open the menu just after a scroll. It
fails the same way on 0.32.261230:1 (15 of 16 runs), so it predates this release and is open.
Looked at in light and dark at 1280, 412 and 360 pixels wide, in all three solve menus. Not run:
Firefox, WebKit, the rest of the Playwright suite and a real phone.

## Keyboard after a click — 2026-12-30 (0.32.261230:1)

A clicked control kept the keyboard: Space pressed Confirm Time, a Metronome button or
the session list again instead of starting the timer, and typed digits were lost.
`src/lib/pointerFocus.ts` remembers which controls got the focus from a click, and
`useTimerKeyboard` takes the focus back on the next timer, comment or typed-time key.
Controls reached with Tab, text boxes, open menus and windows keep their keys. So do
hold-to-confirm buttons and the Training questions, marked `data-timer-space-ignore="always"`.
No stored format changes.

**Verification** — typecheck, lint and focused Vitest pass. `keyboard-focus.spec.ts` passes in
Chromium, Firefox and WebKit (7 each). The related Chromium specs for the timer, tools,
layouts, sessions, comments, shortcuts, Training and Bluetooth pass; three of their tests
were corrected. The full Vitest suite passes. Not run: the full Playwright suite.

## Goals beside Weekly recap — 2026-12-30 (0.32.261230:0)

With a practice goal set, a target icon with a bar for each part of the daily mix sits beside
Weekly recap and opens the Today card in a window (`src/components/practice/GoalsButton.tsx`,
`GoalsDialog.tsx`). `goalBelongsOn` decides the pages: Timer always, Training for 3×3 and 3×3 OH,
Blindfolded for 3×3 BLD. Practice in the Blindfolded trainer itself does not count toward the
goal; official solves do. The names and counts show where the header has room. The button reads
only the last 30 days of solves, after the result is painted. No schema changes.

**Verification** — typecheck, lint (0 errors) and the full Vitest suite (2,861 in 233 files) pass.
Chromium passes `practice-goal`, `phone-layout`, `cstimer-layout`, `bluetooth-timer`,
`weekly-recap`, `accessibility`, `blindfolded`, `about` and `pb-celebration` (92). `practice-goal`
also passed in Firefox and WebKit before the last rebase. Looked at in light and dark, in the
separate, csTimer and phone layouts. Not run: the rest of the Playwright suite and a real phone.

## Share on a new best — 2026-12-30 (0.31.261230:0)

The message that offered the PB card is gone. The gold label above the time, which comes with
the PB celebration, has a **Share** button that shows the card. It stays until the next solve
starts. Space and a press beside it start that solve. The timer surface is one button, so
Share is a drawing there that `TimerStage` finds clicks on, as with the averages, plus an
off-screen button for the keyboard (`src/components/BestLabel.tsx`). A best that does not
celebrate has no Share; solve menus keep **PB card**. The setting for the message is gone.
Its saved value `pbCard` stays in settings v40 unread, so no schema changes.

**Verification** — typecheck, lint (0 errors), `check:data` (426) and the full Vitest suite
(2,857 in 233 files) pass. Chromium passes `pb-celebration`, `pb-card`, `timer-swipes` and 14
other timer, layout, settings and accessibility specs. `pb-celebration` and `pb-card` also pass
in Firefox and WebKit, with the clipboard test skipped there. Looked at in headless Chromium in
light and dark, in both layouts, with typed times and at phone sizes. Not run: the rest of the
Playwright suite and a real phone.

## Selecting solves — 2026-12-30 (0.30.261230:0)

The **Select** button and its checkbox list are gone. Shift-click, Shift+Enter or a
touch hold selects a solve, then a range; Ctrl/Cmd-click, Ctrl+Enter or a tap while
something is selected takes one solve. `src/hooks/useSolveSelection.ts` listens on the
whole panel, so all four views and every cell behave the same. The count, **Select all**,
**Delete** and clear button cover the heading, so rows do not move. Selecting no longer
locks the timer; starting it ends the selection. Only the delete question locks it. A
range follows the order on screen and skips solves hidden by a search or a closed round.
The heading wraps instead of cutting text off. No stored format changes.

**Verification** — typecheck, lint, `check:data` and the focused Vitest files pass.
`solve-selection.spec.ts` passes in Chromium (8), Firefox and WebKit (7 each; the touch case needs
Chromium). 57 related Chromium tests for the solve table, competition, phone layout, tags,
comments, typed entry, shortcuts and accessibility pass. Not run: the full suites and
a physical phone.

## No comment box during a solve — 2026-12-30 (0.29.261230:1)

The solve menu, with its comment box, closes when a solve starts and cannot open until
it ends; a typed draft is saved. Type to comment and the solve window also stay closed
between a press and the tab lock the timer waits for, and the PB card notification does
not open the card over a solve.

**Verification** — typecheck, lint (0 errors), `check:data` and focused Vitest pass.
Chromium passes the quick comment, PB card, multi-tab timing, csTimer solves, solve tags
and timer specs. Every enabled control was also clicked during a solve in each layout and
no window opened. Not run: Firefox, WebKit and the full suites.

## Current backup — 2026-12-30 (0.29.261230:0)

Backup & restore names the Drive backup this browser is on, the last one saved or
restored here, and says whether the saved data changed since. The list marks it
**Current**. Opening another session does not count as a change; importing a CubeLab
file clears it. The record is `cubelab:current-backup:v1`, reviewed in
`tests/fixtures/storage/README.md`. No schema version changes.

**Verification** — typecheck, lint (0 errors), `check:data` (426) and focused Vitest for
backup, restore, import and the repository pass. Chromium passes the backup, large
backup, Drive sign-in, site reset and multi-tab specs with a mock Drive. Not run:
Firefox, WebKit, the full suites and a real Drive account.

## One line under the timer averages — 2026-12-30 (0.28.261230:3)

Pointing at ao5 or ao12 below the time draws one line under the label and its
value. It was a text underline, which broke at the space between them.

**Verification** — typecheck, lint (0 errors), the TimerStage and version history
tests, and 55 Chromium tests (`timer-averages`, `timer-footer`, `typed-entry`)
pass. The line was also checked by eye in Chromium and Firefox in the separate,
csTimer, one-line and phone layouts. WebKit was not run.

## 3×3 FM scrambles and reduced-motion colors — 2026-12-30 (0.28.261230:2)

**3×3 FM.** The cubing.js FM search took 0.1 to 16.6 seconds in 47 Node timings on the
primary computer and could pass the 20-second deadline. FM now puts `R' U' F` around an ordinary random-state 3×3
scramble, retrying until neither end merges with those moves. FM seeds would give
different scrambles, so `SEED_VERSION` is 2 and every saved scramble was made again.
Codes ending in `.1` are refused with the existing message.

**Reduced motion.** The global rule gave every element a 0.01 ms transition on all
properties. After theme changes, WebKit could leave text in the old theme's color. The
rule is now `transition: none`.

**Verification** — typecheck, lint (0 errors), `check:data` (425) and the full Vitest suite
pass, except one Settings case that timed out under load and passed alone. WebKit
"chart-heavy" failed 8 of 8 before and passed 8 of 8 after. It takes 28 to 38 seconds with
four workers, so its limit is now 90 seconds. Desktop and mobile FM solves passed 36 of 36
across the three browsers. The FM seed case passed 17 of 18; one Firefox run never opened
the tool panel, and 8 more passed. All seed cases passed in the three browsers. The
accessibility dark-theme case caught a button mid-fade once in WebKit; it now waits for
colors to settle and passed 8 of 8.

After rebasing onto `0.28.261230:1`: typecheck, lint, the full Vitest suite (2832), the build,
`timer.spec.ts` in Chromium (174) and the seed, integrated Training and accessibility specs in
Chromium and WebKit (73, 1 skipped) pass.

Not fixed: WebKit `statistics.spec.ts` "wraps complete metric groups" is flaky with and
without this change. Not run: the rest of the Playwright suite, a physical iPhone or Mac.

## Installed app icons — 2026-12-30 (0.28.261230:1)

The PNG app icons were blurry enlargements that lost the cube's shading, and
the maskable one had transparent corners. They are redrawn from
`public/favicon.svg` as `app-icon-192.png`, `app-icon-512.png` and
`app-icon-maskable-512.png`, with an opaque `apple-touch-icon.png`. The new
names let browsers notice the change.

**Verification** — build, typecheck, lint (0 errors), `check:data` and the
version history test pass. Chromium reports no manifest or install errors and
loads all three icons. `check:data` passed with four workers; two earlier runs
each timed out in one Training recovery test while another suite used the CPU.
Firefox for Android's source takes the maskable icon first, pads it, caches it by
address and refreshes the shortcut when the manifest changes. No phone was checked.

## Virtual cube, puzzles, languages and solve selection — 2026-12-29 (0.28.261229:0)

Virtual Cube is a practice scramble type: choosing it shows a playable 3D
cube under the timer. The scramble is applied to the cube automatically, and
the scramble text is hidden so the cube has more room. Mirror Blocks and Gear Cube are practice events.
Scramble Sheet accepts up to 1000 scrambles. Solves can be selected and
deleted together. Holding both Ctrl keys starts and stops the timer.
Settings → Appearance → Language offers the csTimer languages. Settings
become schema **v40**. The safety review is in
`tests/fixtures/storage/README.md`. Training stays at v1.

**Verification** — typecheck, lint (0 errors), `check:data` (425) and the full
Vitest suite (2830) pass. Chromium: both-Ctrl timing, scramble sheet, seed
scrambles, Virtual Cube solve recording, Settings layout and Drive backup
restore pass. The browser showed Virtual Cube in the event menu, a playable
cube under the timer, and no Virtual cube choice under Add solves by. After
the scramble-text hide, the browser showed a scrambled Virtual Cube with no
visible scramble text, Next scramble applied a new scramble to the cube, and
3×3 still showed its scramble text. A full Playwright run was stopped at the
owner's request after two Chromium inspection-holding cases failed; Firefox,
WebKit, and a generated sheet of 1000 scrambles were not finished.

## 1LLL Training — 2026-12-29 (0.27.261229:0)

Training has 1-Look Last Layer. There are 3915 cases, grouped by starting OLL
or PLL. 1LLL starts with every case and has execution and recognition.
**Edit cases** opens on one family. Training stays at schema v1.

**Verification** — typecheck, lint (0 errors), `check:data` (424) and focused
Vitest for the case catalog, 1LLL storage, more-sets UI and frozen fixtures
pass. Chromium `training-sets` passed 9 of 9. The Hub showed 1LLL with 3915
cases, Recognition available, and **Edit cases** opened on the OLL 1 family
with last-layer diagrams. A 40-case session showed a setup and the case
diagram. Not run: Firefox, WebKit, and the rest of the Playwright suite.

## VLS Training — 2026-12-29 (0.26.261229:0)

Training has VLS. There are 216 cases in eight families, each with the last
pair ready for the front-right slot. VLS starts with every case and has
execution practice only. Training stays at schema v1.

**Verification** — typecheck, lint (0 errors), `check:data` (423) and focused
Vitest for the case catalog, VLS storage, more-sets UI and frozen fixtures
pass. Chromium `training-sets` passed 8 of 8. The Hub showed VLS with 216
cases, Recognition disabled, and the case diagrams with the pair over the
front-right slot. Not run: Firefox, WebKit, and the rest of the Playwright
suite.

## Bluetooth timer icon — 2026-12-29 (0.25.261229:3)

While a GAN timer is connected, a Bluetooth icon appears beside Weekly recap,
Backup and Settings. Pressing it opens a window with the timer name, **Close**
and **Disconnect**. The icon leaves when the timer disconnects. In the csTimer
layout it joins the dock; on a phone on its side it sits above Settings in the
rail. Sessions, settings and Training schemas are unchanged.

**Verification** — typecheck, lint (0 errors), and Vitest `AppHeader`,
`CsTimerDock`, `PhoneNav` and `BluetoothTimerDialog` (23) pass. Chromium
`bluetooth-timer` passed 8 of 8, including the new connected-icon case. The
desktop header, connected window, csTimer dock, phone header and landscape rail
were checked with a simulated timer. Not run: Firefox, WebKit, the rest of the
Playwright suite, and a physical GAN timer.

## Cross colors on the Training Hub — 2026-12-29 (0.25.261229:2)

The Cross color label and swatches stay fully visible on the Training Hub,
including in Firefox, where the swatches had been shrinking and covering the
label. **All** selects every cross color. Training stays at v1.

**Verification** — typecheck, lint (0 errors), and Vitest `crossDrill`,
`crossSet` and `ContentSkeletons` (26) pass. Chromium and Firefox
`cross-drill` each passed 5 of 5. The Hub Cross color row, **All**, and the
320 px phone layout were checked in the browser. Not run: WebKit, and the rest
of the Playwright suite.

## Set a goal in the Today panel — 2026-12-29 (0.25.261229:1)

**Set a goal** now lives in the Today panel. With no goal, the Training Hub
keeps that panel in the same place the filled Today card uses: above Recent
sessions on desktop, and under the Hub heading on a phone and in the csTimer
layout. The Timer's Today tool uses the same panel. Sessions, settings and
Training schemas are unchanged.

**Verification** — typecheck, lint (0 errors), and Vitest `practice`,
`ToolPanel` and `ContentSkeletons` (42) pass. Chromium `practice-goal` and
`training-hub` passed 13 of 13. The empty Today panel, the goal window, the
filled card, the Timer Today tool, and the separate, csTimer and phone Hub
layouts were checked in the browser. Not run: Firefox, WebKit, and the rest of
the Playwright suite.

## Blindfolded tab — 2026-12-29 (0.25.261229:0)

First-run setup asks whether to turn on blindfolded training. When it is on, a
**Blindfolded** tab opens the trainer on its own page. The default desktop layout
fits the window; the csTimer layout keeps the dock and puts a short practice
note under it. The Training Hub no longer opens the trainer. **Settings → Timer
→ Blindfolded training** turns the tab on later. New installs start off. Older
settings without the field keep the tab on, because those builds already opened
the trainer from the Hub. Settings become schema **v39**. The safety review is
in `tests/fixtures/storage/README.md`. Training stays at v1.

**Verification** — typecheck, lint (0 errors), `check:data` (422) and focused
Vitest (319) pass. Chromium `blind-tools`, `onboarding` and `training-hub`
passed 25 of 25. The welcome settings step, default Blindfolded page, csTimer
layout and Settings switch were checked in the browser. Not run: Firefox,
WebKit, and the rest of the Playwright suite.

## ZBLL starts with every case — 2026-12-29 (0.24.261229:1)

ZBLL has 472 cases. Training selected only the 72 T-family cases by default, and
**Edit cases** opened on that family, so the set looked as if it had 72 cases.
ZBLL now starts with every case, matching F2L and COLL, and the case list opens
on all families. A saved T-family selection stays until it is changed. Training
stays at schema v1.

**Verification** — typecheck, lint (0 errors), and Vitest `moreSets`,
`moreSets` UI, `trainingCases` and `crossSet` (56) pass. Chromium
`training-sets` passed 7 of 7. The Hub and **Edit ZBLL cases** were checked in
the browser: 472 selected, all families visible, and the family filter still
narrows the list. Not run: Firefox, WebKit, and the rest of the Playwright
suite.

## Drag to rotate 3D Draw Scramble — 2026-12-29 (0.24.261229:0)

Owner request: a setting that, when on, lets a drag on the 3D Draw Scramble
rotate the view. The switch is **Settings → Appearance → Drag to rotate 3D Draw
Scramble**, off by default, stored as `cubelab:drawScrambleRotate:v1` on this
device only. Face turns stay off, so the scramble does not change. Sessions,
settings and Training schemas are unchanged.

**Verification** — typecheck, lint (0 errors), and Vitest
`useDrawScrambleRotate`, `SettingsDialog` and `ToolPanel` (70) pass. Chromium
`draw-scramble` passed 22 of 22, including the new rotate and timer-isolation
cases; the CDP canvas check is Chromium-only. The production preview showed the
Appearance toggle, Settings search, 3D drawing and the off state. Not run: the
rest of the Playwright suite, Firefox and WebKit, and a physical touch drag.

## Weekly recap button, PB drops and average changes — 2026-12-29 (0.23.261229:0)

Owner request: no bar above the timer, and two separate changes in the recap. A **Weekly
recap** button beside Backup and Settings replaces the row. After a week with solves it is
highlighted until the recap is opened: by its name in the header, and by a dot on phones and
in the csTimer dock, whose top row now has four boxes. The checkbox in the recap turns the
highlight off. A phone on its side has no header, so Analytics opens the recap there.

**Biggest PB drop** is the new best that took off the most time. **Average change** is the
event solved most, of those with 12 completed solves in both weeks, faster or slower
(`−0.39`, `+0.04`). They replace the biggest improvement, and both tables have a Change
column. The time cues sign now shrinks in a small dock, to stay clear of the wrench in the
narrower Tools box. No stored format changed.

**Verification** — on the release: typecheck, lint (0 errors), `check:data` (420), the full
Vitest suite (2,781 in 225 files) and a production build pass. Chromium, 337 of 337:
`weekly-recap`, `pb-celebration`, `pb-card`, `settings-redesign`, `cstimer-layout`,
`phone-layout`, `tools`, `accessibility`, `about`, `practice-goal`, `analytics`,
`analytics-layout`, `solve-breakdown`, `timer`, `experimental-ui`, `timer-swipes` and
`onboarding`. The full Chromium suite passed on 0.19 with this change; nine of its cases
need port 4173 and were repeated there. `weekly-recap`, `tools` and `cstimer-layout` also
pass in Firefox (50, one skipped) and WebKit (51). The Heat Map case failed in 4 of 16 WebKit
runs without this change too, because a newly drawn calendar picks the day under a resting
pointer. The test now moves the pointer away (40 of 40). The button and the window were
looked at in the separate, merged, csTimer and phone layouts in the dark theme, and in the
separate and csTimer layouts in the light one. Not run: the rest of the Playwright suite in
Firefox and WebKit.

## PB celebrations, and a choice of bests — 2026-12-29 (0.22.261229:0)

A new best single, ao5 or ao12 sets off confetti in the cube's colors, small tumbling cubes, a
gold flash and one firework for each solve in the result, for about six seconds. A gold label
above the time says how much faster it was and stays until the next solve. This also works for
typed times and a Bluetooth timer. The confetti takes no clicks, keys or focus. A hold for the
next solve removes it, and so do a window, another page, a penalty and a deletion. A first
single, ao5 or ao12, or a tie, is not a new best. A device that asks for less motion only gets
the label. Without the card message, a screen reader still hears the new best.

**Settings → Timer → Personal bests** has a switch for the PB card message and one for the
celebration, each with its own single, ao5 and ao12, and a **Preview**. All start on. Settings
move to schema **v38**. The safety review is in `tests/fixtures/storage/README.md`.
`src/lib/celebration.ts` moves and draws the pieces, and
`src/components/PbCelebrationCanvas.tsx` is loaded for the first best.

**Measured** on this computer at 1920×1080, while other suites ran: a frame takes about 2 ms
with the graphics card (also at 3840×2160; 1.3 ms at a phone's size), and without it 10–12 ms in
Chromium and Firefox and 21–26 ms in WebKit. In each browser, nine holds pressed during the
confetti removed it before the timer changed color. That change came up to two frames later than
without confetti, but the times saved were as exact.

**Verification** — on the release: typecheck, lint (0 errors), `check:data` (420), the full
Vitest suite (2,778 in 225 files) and a production build pass. Chromium, 415 of 415:
`pb-celebration`, `pb-card`, `timer`, `timer-response`, `timer-stability`, `solve-delta`,
`typed-entry`, `statistics`, `timer-averages`, `timer-swipes`, `settings-redesign`,
`accessibility`, `phone-layout`, `cstimer-layout`, `responsive-timer`, `shortcuts`,
`quick-comment`, `phased-sessions`, `weekly-recap`, `experimental-ui`, `appearance-extras`,
`about`, `full-backup`, `storage-safety`, `solve-tags`, `timer-footer`, `practice-goal`,
`blind-tools` and `tools`. `pb-celebration`, `pb-card`, `typed-entry` and `settings-redesign`
also pass in Firefox and WebKit (30 each, one skipped). It was looked at in headless Chromium
in light and dark, on phones and desktop, and in every timer layout. Not run: the rest of the
Playwright suite, a real Google Drive backup, a real phone and a real Bluetooth timer.

## A sign that time cues are on — 2026-12-29 (0.21.261229:0)

Time cues beep during solves with the Metronome closed, and nothing showed it. An alarm
clock button now appears on the Timer page while they are on and the panel is closed:
beside the add-tool button, or in the corner of **Tools** in the csTimer layout. It opens
the Metronome in the panel that last held it, and cannot be pressed during a solve. The
click track has no sign because it stops when its panel closes (owner decision). The code
is `src/components/TimeCuesIndicator.tsx`. No stored data, settings or schemas changed.

**Verification** — on the release: typecheck, lint (0 errors), the full Vitest suite
(2,760 in 223 files) and a production build pass. `tools`, `cstimer-layout`,
`phone-layout`, `accessibility`, `about`, `practice-goal`, `experimental-ui`,
`scramble-list` and `scramble-seed` pass in Chromium (109). Before it was combined with
0.18 to 0.20, `tools`, `cstimer-layout` and `phone-layout` also passed in Firefox (52,
one skipped) and WebKit (53). It was looked at in the separate, merged and csTimer
layouts and in both phone orientations, in the light theme only. Not run: the rest of the
Playwright suite.

## Cross practice, goals and the daily mix — 2026-12-29 (0.20.261229:0)

Training has a cross set that times only the cross and then shows the shortest one. A
practice goal and a daily mix are in the Training Hub and in a Today tool on the Timer.
Cross practice needs no goal. Behavior is in [README.md](README.md), design in
[E23](docs/training/PROJECT_MEMORY.md#e23-cross-practice-goals-and-the-daily-mix--2026-12-29)
and limits in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md). Settings become v37;
sessions stay at v10 and Training at v1.

**Verification** — with 0.19.261229:0 included: typecheck, lint (0 errors), all of Vitest
(2,758 in 222 files), `check:data` (418) and a production build pass. The full Chromium
suite passed 697 of 698 cases. The other, "creates an ao5 competition session", read the
new session before it was saved. It now waits (12 of 12 repeats). A last Vitest run
beside another browser suite reached two time limits, in `scramble.test.ts` and
`svgAssets.test.ts`; both files pass alone (23). `practice-goal`,
`cross-drill`, `training-hub`, `cross-solver`, `about` and the three tool size cases also
pass in Firefox and WebKit (34 each). Screens were looked at in light, dark, phone and
csTimer layouts. Not run: the rest of the suite in Firefox and WebKit, live Google Drive,
and an older build against data with a cross session or goal.

The Today tool now fits a new tool panel without scrolling, and the names under
**Function** no longer lose the bottom of letters such as "y".

## Blindfolded trainer and tools — 2026-12-29 (0.19.261229:0)

Owner request: practice memo and letter pairs with memo and execution timed separately,
a tool for blindfolded sessions that checks a typed memo, and a tool that shows the best
letter pairs, read as the shortest correct memo for the scramble. Written from scratch in
`src/lib/blind/` and `src/components/blind/`.

Settings become schema **v36** with one optional field, `blind`; older settings load
with it unset. The safety review is in `tests/fixtures/storage/README.md`. Sessions v10
and Training v1 do not change. Trainer results stay on the device. A complete backup can
now name `letterPairs` or `memoCheck` as its first panel's tool, which an older CubeLab
refuses to restore.

**Verification** — on the release: typecheck, lint (0 errors), `check:data` (416), the full
Vitest suite (2,684 in 216 files) and a production build pass. Chromium, 503 of 503:
`blind-tools`, `tools`, `draw-scramble`, `blindfolded`, `cross-solver`, `phased-sessions`,
`solve-breakdown`, `cstimer-layout`, `phone-layout`, `about`, `appearance-extras`,
`settings-redesign`, `training`, `training-hub`, `training-sets`, `training-integrated`,
`training-backup`, `storage-safety`, `full-backup`, `backup-large`, `import-conflict`,
`cstimer-migration`, `onboarding`, `single-tab`, `cross-tab-timing`, `session-management`,
`weekly-recap`, `accessibility`, `experimental-ui`, `timer`, `timer-footer`, `shortcuts`,
`scramble-seed`, `legal` and `drive-sign-in`. One `storage-safety` case failed about one run
in eight: it opened the event list before the new window had moved focus to the session name.
It now waits (32 of 32 repeats). `blind-tools` (6) also passes in Firefox and WebKit. Screens
were looked at in light, dark, phone and csTimer layouts. Two independent reviews found 15 and
8 problems, all fixed. Not run: the rest of the Playwright suite, a real Google Drive backup,
and a comparison with another program's memos.

The suggested big-cube buffers follow public notes: DFr for r2, Ubl for U2 x-centers, Ufr
and Uf for commutators. Sources disagree on U2 t-centers (Ub or Ul) and on which of an
edge's two wings has the letter; CubeLab follows the Speffz wiki, where A is UBl.

## Solve tags — 2026-12-29 (0.18.261229:0)

A solve can carry up to 10 tags, such as "new cube" or "lockup". Add or remove them in the
solve menu, the solve card, the phone's **Note** button or the csTimer solve window; tags
already in use are suggested. The solve list, its search, the CSV files and the Analytics
solve lists show them. Analytics gains a **Tags** filter, with or without the chosen tags,
once a solve has one. It applies to every analysis, including both sides of a comparison and
the solve breakdown. The weekly recap ignores the Analytics filters, as before.

Tags are stored on the solve, so sessions move to schema **v10**; older data and backups load
unchanged. The safety review is in `tests/fixtures/storage/README.md`, and
[KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) covers going back to an older version. The solve
menu is now as tall as its contents, so every action shows when the window has room, and it
moves up when the tag editor opens in it.

**Verification** — on the release: typecheck, lint (0 errors), `check:data` (414) and a
production build pass. The full Vitest suite (2,587) passed just before the last change, which
only touched the height of the solve menu. Chromium, 368 of 368: `solve-tags`, `analytics`,
`analytics-layout`, `solve-breakdown`, `weekly-recap`, `pb-card`, `cstimer-solves`,
`session-csv`, `quick-comment`, `phone-layout`, `timer-swipes`, `experimental-ui`,
`accessibility`, `phased-sessions`, `about`, `statistics`, `full-backup`, `backup-large`,
`import-conflict`, `storage-safety`, `single-tab`, `session-management`, `cstimer-migration`,
`cross-tab-timing` and `timer`. `solve-tags`, `analytics`, `analytics-layout`,
`solve-breakdown`, `pb-card`, `session-csv` and `quick-comment` also pass in Firefox and
WebKit (55 each; the clipboard case needs Chromium). The solve menu, and the
comparison, breakdown and recap with a tag filter on, were looked at in headless Chromium.
Not run: the rest of the Playwright suite and a real Google Drive backup.

## Swipes on the phone timer — 2026-12-29 (0.17.261229:0)

On the stopped timer in the phone layout, a swipe left deletes the last solve, up adds or
removes its +2 and down brings a new scramble. A label names the action and fills once
letting go will run it. A touch is kept from the timer for up to 150 ms, or 300 ms while
it moves, and then passed on with the time it landed, so holds and inspection keep their
length. Stops are never delayed, and a hold that is long enough always starts. A swipe
may begin on ao5 or ao12, which still open on a tap. **Settings → Timer → Swipes on the
timer** is saved on the device, so no schema changed. The text, **Undo** and **×** in every
phone message are larger. A PB card offer that waits behind an **Undo** is dropped when its
solve is deleted meanwhile; it used to appear anyway.

**Verification** — with 0.19.261229:0 included: typecheck, lint (0 errors), all of Vitest
(2,548, which includes the `check:data` files) and a production build pass.
`timer-swipes`, `phone-layout`, `responsive-timer`, `timer-averages`, `pb-card` and
`weekly-recap` pass in Chromium (64), Firefox and WebKit (62 each; two cases need
Chromium). Just before the PB card fix, Chromium also passed those and `timer`,
`timer-response`, `timer-stability`, `bluetooth-timer`, `typed-entry`,
`settings-redesign`, `shortcuts`, `accessibility`, `single-tab`, `about` and
`phased-sessions` (292 in all). The new case for that fix failed 3 of 3 times without it.
At four phone sizes in a silent headless Chromium, the swipes worked with the weekly recap
row showing, and the PB card message stayed clear of the timer. On screens up to 360
pixels wide with that row showing, the label covers the top of the time while the finger
is down. Not run: the rest of the Playwright suite. Not tried on a physical phone.

## PB cards — 2026-12-29 (0.16.261229:0)

A new single, ao5 or ao12 personal best offers a square picture with the time, the
improvement, a graph of every result so far, and the scramble with its net. The solve
menu, the solve window and the statistics report offer it for any result that was a best
when it was set. `src/lib/personalBests.ts` decides what was a best, `src/lib/pbCard.ts`
what the card says and `src/lib/pbCardImage.ts` draws it on a canvas. The message after a
best got a switch later, with the PB celebrations. No stored data, settings or schemas
changed, and nothing is uploaded.

**Verification** — on the release: typecheck, lint (0 errors) and a production build pass.
The full Vitest suite, which includes the `check:data` files, passed 2,522 of 2,523. The
other, a focus test of the solve window, read the focus before the window had closed. It
fails now and then on 0.15.261229:0 too, and passed 16 of 16 once it waited.

`pb-card`, `weekly-recap`, `statistics`, `cstimer-solves`, `time-trend` and
`timer-averages` pass in Chromium, Firefox and WebKit; the clipboard case runs in Chromium
only. With `about` and the other files that time, list or draw solves, Chromium passed 400
of 401 cases in 26 files. The other, "scramble Retry starts a fresh worker", counted the
workers before the next scramble was ready. It failed 8 of 24 runs on 0.15.261229:0 and
18 of 36 here, and passed 10 of 10 once it waited. In a silent headless Chromium a timed
solve gave the message, the picture and a 1080 × 1080 file next to the weekly recap row.

Before the last rebase, axe found nothing in the card window, and two older cases failed
as often on 0.11.261229:4 as here: tools panel stacking in `cstimer-layout` (since fixed)
and the Training loading skeleton in `phone-layout` (passed this time). Not run: the rest
of the Playwright suite, and the wider files in Firefox and WebKit.

## Side-by-side comparison in Analytics — 2026-12-29 (0.15.261229:0)

Owner request: put two sessions, events or months side by side, such as one cube
against another. **Session comparison** in Analytics is now **Comparison**, with
**Two sessions**, **Two events**, **Two months** and **Every session** (the earlier
table, unchanged). The math is in `src/lib/comparison.ts` and the view in
`src/components/AnalyticsComparison.tsx`. The section keeps its stored `sessions` ID,
so no solve, setting or schema changed. The picked sides are not stored.

**Verification** — with 0.19.261229:0 included: typecheck, lint (0 errors), all of Vitest
(2,495, which includes the `check:data` files) and a production build pass.
`analytics`, `analytics-layout`, `solve-breakdown` and `weekly-recap` pass in Chromium,
Firefox and WebKit (50 each), including a new case for the three modes and their width at
1280, 390 and 320 pixels. Chromium also passed the other specs that touch Analytics or the
version: `about`, `experimental-ui`, `cstimer-layout`, `phone-layout`, `competition`,
`crash-screen`, `timer-footer` and `statistics` (137 in all). Before the last rebase the
view was looked at in headless Chromium from 320 to 1600 pixels wide, in light, dark, the
csTimer layout and the component-library interface, and with 100,000 solves the comparison
took 0.3 to 0.6 s on a busy computer, about as long as the page's own statistics. Not run:
the rest of the Playwright suite, including the Training specs.

## PLL picture colors — 2026-12-29 (0.14.261229:1)

The 21 PLL pictures and their descriptions had red and orange exchanged. With yellow on
top and green in front, orange is now on the right and red on the left, as on a real cube
and in the F2L, COLL and ZBLL pictures. Arrows, cases and algorithms are unchanged.

**Verification** — typecheck, lint, a production build, the diagram check and the picture,
Training and version Vitest files (417) pass. Only the two colors and the
description differ in the 21 files. Not run: the full Vitest suite and Playwright, because
no behavior changed.

## Solve breakdown in Analytics — 2026-12-29 (0.14.261229:0)

Owner request: show which step of a phased solve costs the most time, compare it with
past solves and suggest what to practice. **Analytics → Solve breakdown** does this from
the phase times already saved (`src/lib/solveBreakdown.ts`), and solve details in
Analytics list them. The analysis is added last to saved layouts. No schema changed;
older complete backups still open (see `tests/fixtures/storage/README.md`).

**Verification** — on the release: typecheck, lint (0 errors), a build with mock Drive,
the full Vitest suite (2,464) and `check:data` (403) pass. With 100,000 made-up phased
solves the breakdown takes about 0.15 seconds to work out.

The full Playwright suite ran in Chromium (645 passed, 14 failed) and Firefox (641 passed,
10 failed, 8 skipped). Every failed case passed when repeated; some need port 4173 and had
run on another one, and the computer slept during the Chromium run. In WebKit
`solve-breakdown`, `analytics`, `analytics-layout` and `phased-sessions` passed 42 of 43.
The other, "accepts precise Sub-X values", read the settings before they were saved; the
test now waits, and passed 8 of 8 in WebKit and Chromium. Not run: the other specs in
WebKit.

## F2L, COLL and ZBLL Training — 2026-12-29 (0.13.261229:0)

Training has five sets: F2L (41 cases), OLL, PLL, COLL (40) and ZBLL (472). Behavior is
in [README.md](README.md), design and data in
[E22](docs/training/PROJECT_MEMORY.md#e22-f2l-coll-and-zbll--2026-12-29), and limits in
[KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md). Training stays at v1.

Also fixed: a second calibration could not be saved after another tab had saved
anything. A new calibration was put before the saved ones, which the save check refuses.
This was already possible with OLL and PLL.

**Verification** — on the release: typecheck, lint (0 errors), a production build, the full
Vitest suite (2,445) and `check:data` (403) pass. The five Training specs: 57 of 57 in
Chromium and Firefox, 55 of 57 in WebKit. Chromium also passed `weekly-recap`, `about`,
`accessibility`, `experimental-ui`, `settings-redesign`, `cstimer-layout` and
`phone-layout` (124 with Training).

- WebKit "five sets fit at 1280px" caught a button while it was fading in. All three
  widths then passed 12 of 12 repeats.
- WebKit "chart-heavy legacy and active history" fails its contrast audit after quick theme
  switches. It failed 7 of 8 repeats on this release and 7 of 8 on 0.12.261229:0. Not fixed.
- The accessibility case in `training.spec.ts` has more time now, because its nine audits
  take about 30 seconds in Firefox.

Not run: the rest of the Playwright suite.

## Weekly recap — 2026-12-29 (0.12.261229:0)

Owner request: see the week's solves, personal bests and biggest improvement when
CubeLab opens. A row above the timer sums up last week, Monday to Sunday, and **See
recap** opens the details. **Analytics → Weekly recap** opens them at any time.

- It is a row, not a window that opens by itself. A window would take the first press
  of Space, and Google's automatic sign-in waits while any dialog is open.
- Whether the row is wanted, and the last week seen, are device-local
  (`cubelab:weekly-recap:v1`). No solve, settings or backup format changed.
- The work runs in turns of about 8 ms and never during a solve. 100,000 solves took
  33 to 280 ms in total, 14.5 ms at most in one step.
- `e2e/storage-state.json` turns the row off, so the other specs do not depend on the
  day of the week.

**Verification** — typecheck, lint (0 errors), `check:data` (402) and the production
build pass, and the build keeps the recap window for offline use. Full Vitest on the
release: 2,398 of 2,402; the other four were too slow on a busy computer and passed when
their files ran alone. Playwright, four workers, one browser at a time: `weekly-recap`,
`about` and the oversized export case, 21 of 21 in Chromium, Firefox and WebKit. Chromium
`timer`, `drive-sign-in`, `analytics`, `analytics-layout`, `cstimer-layout`,
`phone-layout`, `onboarding`, `accessibility`, `site-reset` and `experimental-ui`: 263 of
265. The two failures were older bugs, fixed in the next entry. The row and window were
looked at in the separate, merged, csTimer, phone and landscape layouts. Not run: the
full Playwright suite, and the other specs in Firefox and WebKit.

## Training start, tools panel and logo name — 2026-12-29 (0.12.261229:0)

Four older bugs, found because they made browser tests fail:

- Starting a Training session showed "Finish your previous Training visit before
  starting a session." for up to 0.4 s, until the session was saved, and moved the page
  down by 44 to 71 px. This, not a wrapped scramble, was why the Training loading
  skeleton cases in `phone-layout` failed about half the time.
- The loading screen for the same start left out the session name and attempt count until
  then, and grew by 10 to 13 px.
- In the csTimer layout, a tools panel over the side panels slipped behind them while a
  scramble loaded, because dimming the whole timer stage made it a stacking context. Only
  the timer is dimmed now. This was the random tools panel failure in `cstimer-layout`.
- The logo's spoken name left out "Beta", which is part of its visible text. The
  accessibility case in `training.spec.ts` (521) had failed since the logo became a
  button in 0.11.261228:1.

**Verification** — typecheck, lint (0 errors) and the unit files of the changed parts
pass, with 2 new cases. The skeleton and tools panel cases passed 40 of 40 repeats in
Chromium and 32 of 32 in WebKit. Chromium `cstimer-layout`, `phone-layout`, `tools`,
`draw-scramble`, `weekly-recap` and the four Training specs: 132 of 133, the other being
the logo's name before its fix. After it, that case, `about`, `accessibility`,
`cstimer-layout` and `weekly-recap` passed (46 of 46). Not run: the full Playwright
suite.

The oversized export case in `timer.spec.ts` (2382) failed in WebKit because
of the test itself: WebKit kept using the altered worker it was given. Only the test
changed.

## CSV export in Backup & restore — 2026-12-29 (0.11.261229:4)

**Export CSV** left Session settings for a **Spreadsheet** section in Backup & restore
and in Settings → Data & backups (`src/components/CsvExportPanel.tsx`). It saves one
session, the open one by default, or every session in one file whose first two columns
name the session and event. The export buttons in the solve windows are unchanged, and
so are stored data and schemas.

**Verification** — typecheck and lint pass. Full Vitest: 2,375 of 2,379; the other four
timed out on a busy computer and passed alone. Chromium, before the last rebase:
`session-csv`, `settings-redesign`, `session-management`, `full-backup` and
`backup-large`, with one failure in the 25-solve automatic backup case, which pressed
Space before the scramble was ready and then passed 4 of 4 repeats. After it, the first
three passed again. `session-csv` passed in Firefox and WebKit before the rebase. Not
run: the full Playwright suite.

## Session inspection switch — 2026-12-29 (0.11.261229:3)

Session settings no longer shows `Global default · On` or **Use global setting**. A new
session's switch starts at the global setting, not at the active session's value. A session
stores an override only when its switch differs from the global setting; switching it back
to match clears the override. Existing sessions keep what they have stored, and no schema
changed.

**Verification** — typecheck and lint pass, and the full Vitest suite passed before the
rebase onto 0.11.261229:2; the component and session files (582) and `check:data` passed
after it. `timer`, `competition`, `blindfolded`, `phased-sessions`, `session-management`
and `session-csv`: 215 of 215 in Chromium, 211 in Firefox (1 failed, 3 skipped) and 208 in
WebKit (4 failed, 3 skipped). The Firefox failure and three of the WebKit ones were
30-second timeouts on a busy computer and passed alone. The fourth, "an oversized export …
recovers after the limit clears", also fails in WebKit on 0.11.261229:2. Not run: the full
Playwright suite.

## Tool panel close button — 2026-12-29 (0.11.261229:2)

The close button sits in the corner opposite the resize handle: at the top left when the
handle is at the top right, and at the top right otherwise. The 2D/3D switch stays clear
of the handle. The change is CSS only (`src/styles/tool-panel.css`).

**Verification** — all 11 tools measured with the handle in both corners at several
widths, on desktop and phone sizes: no overlaps. Typecheck,
lint and the panel and version Vitest files (49) pass. The seven affected cases in
`tools.spec.ts` and `draw-scramble.spec.ts` pass in Chromium, Firefox and WebKit. An
earlier full run of those two files in Firefox failed 28 of 39 on an overloaded computer,
mostly while loading the app, and was not repeated. Not run: the full suites.

## Clickable averages below the time, calmer solves window — 2026-12-29 (0.11.261229:1)

ao5 and ao12 below the time open the same solves window in every layout, on phones and
with typed entry. In the default layouts they are drawn inside the timer's one button, so
`TimerStage` finds the pressed row by position while idle; `AverageButtons` gives the
keyboard and screen readers real buttons. A press during a solve still stops it.

The window that lists the solves behind a mean, average or single no longer opens with its
text selected and outlined, and clicking the text no longer selects all of it. **Copy**
still copies the whole list, and keyboard focus still shows an outline.

**Verification** — typecheck and lint pass. Full Vitest ran on a busy computer: 2,358
passed and 16 failed; every failed case passed when its file was rerun. Chromium
`timer-averages`, `statistics`, `cstimer-solves`, `timer` (without the per-event cases),
`timer-footer`, `typed-entry`, `phone-layout` and `timer-stability`: 156 passed, 2 failed.
Both failures are the Training loading skeleton cases (phone and desktop) in
`phone-layout`, which also fail about half the time on 0.11.261228:5 without this change
(9 of 16). The new cases pass in Firefox and WebKit (7 each). Not run: the full Playwright
suite and the per-event timer cases.

## Clickable values in the csTimer statistics table — 2026-12-28 (0.11.261228:5)

**current** and **best** values in the csTimer statistics table open the solves behind
them, as in csTimer: the report opens with **Export CSV**,
**Copy** and **OK**. Ties open the earliest best (`src/lib/statWindows.ts`). The same
window from the Solves table also offers **Export CSV**. No solve,
setting or schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors), the affected Vitest
files (35), `statistics.spec.ts` with `cstimer-solves.spec.ts` in Chromium and WebKit
(25 each), and the new case in Firefox. Repeated on top of
0.11.261228:4 with `about.spec.ts` in Chromium (35) and the new case in Firefox and
WebKit; the full Vitest suite (2,374, which includes the `check:data` files) passed. Not
run: the full Playwright suite.

## WebKit test fixes — 2026-12-28 (0.11.261228:4, tests only)

Two WebKit failures came from the tests, not the app.

- "refreshes relative dates and streaks across local midnight" worked out dates in
  Toronto time while the browser ran in UTC, because the Ubuntu userland has no time
  zone data. `playwright.config.ts` now sets America/Toronto for both Node and the page
  in every spec, and the test checks that they agree.
- The onboarding accessibility case read colors before WebKit finished switching
  theme. It now uses `settleColors`, as the Training specs do.

**Verification** — the midnight case passes in Chromium, Firefox and WebKit, also with
the computer set to UTC or Asia/Tokyo. `analytics`, `analytics-layout`, `backup-large`,
`onboarding` and `training-hub`: 56 of 56 in Chromium and Firefox and 55 of 56 in
WebKit, before the accessibility case was fixed. It then passed 4 of 4 in each engine.

## Logo hover and Versions — 2026-12-28 (0.11.261228:4)

- The CubeLab name in the header changes to **ABOUT** under the mouse pointer, like
  the csTimer layout's logo. Nothing beside it moves, and a locked logo keeps its name.
- Closing **Versions** in About also closes the versions opened inside it.

**Verification** — typecheck, lint and the affected Vitest files (17 tests). `about`
passes in Chromium, Firefox and WebKit (10 each), and `timer-footer`,
`settings-redesign` and `cstimer-layout` in Chromium (46).

Repeated on top of 0.11.261228:3 with the WebKit test fixes: typecheck, lint, the full
Vitest suite (2,369; the "every supported event" scramble case timed out on a busy
computer and passed when its file ran alone) and a normal production build. `about`,
`scramble-seed`, `onboarding`, `analytics` and `settings-redesign` in Chromium (84),
`about` in Firefox (10), and `about`, `onboarding` and `analytics` in WebKit (47) all
passed. Not run: `check:data`, as no stored format changed, and the full browser suite.

## Seeded Scrambles tool — 2026-12-28 (0.11.261228:3)

Owner request: scramble seeds move from the sprout button in the scramble bar to a
tool, second in the **Function** menu. The code and number stay in the scramble bar,
and closing or switching the tool does not stop the seed. Scramble generation,
`SEED_VERSION`, the saved seed and every schema are unchanged, so a running seed
carries on. As with earlier tools, a complete backup can now name `seededScrambles` as
its first panel's tool, which an older CubeLab refuses to restore. An older CubeLab on
the same device opens Draw Scramble instead.

**Verification** — on top of 0.11.261228:2: `npm run typecheck`, `npm run lint`
(0 errors), `npm run check:data` (402) and a normal production build. Full Vitest passed
2,367 of 2,368; the contact sheet case in `svgAssets.test.ts` timed out on a busy
computer and passed when its file ran alone. Playwright, four workers, one browser at a
time:

- Chromium, 80 of 82: `scramble-seed`, `tools`, `cstimer-layout` and `phone-layout`.
  The tools panel stacking case in `cstimer-layout.spec.ts` (810) passed alone. The
  Training loading skeleton in `phone-layout.spec.ts` (278) also fails at random
  without this change (7 of 18 runs there, 11 of 18 here, same element).
- Firefox: `scramble-seed` and `tools`, 47 passed, 2 skipped.
- WebKit: the same files, 46 of 48, 1 skipped. The Kilominx and Mini Guildford seed
  cases took over 45 seconds on a busy computer and passed alone.
- Before the rebase, `draw-scramble`, `cross-solver`, `experimental-ui`,
  `scramble-list` and `accessibility` also passed in Chromium.

The resize test in `tools.spec.ts` now drags 3 px per tool instead of 4, because
eleven tools at 4 px reach the smallest panel width. The tool was inspected in the
default, dark csTimer and phone layouts (390 and 320 px). Not checked: a real phone,
and the full browser suite.

## Time progression fits the usual times — 2026-12-28 (0.11.261228:2)

Analytics **Time progression** used the full range, so a few slow solves flattened
the rest. It now uses the Time Trend tool's Standard cutoff: slow singles run off the
top, averages always fit, and a **Full range** button appears when something is cut
off. Display only; no solve, statistic, setting or schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors),
`AnalyticsPage.test.tsx` and `timeTrend.test.ts` (58), and `analytics.spec.ts` with
`analytics-layout.spec.ts` in Chromium, Firefox and WebKit (35 each). In WebKit the
local-midnight case fails here and without this change, because its Ubuntu userland has
no time zone data; it passes with `TZ=UTC`. Inspected with 8,116 synthetic solves at
desktop and phone widths, light theme. The full Vitest suite (2,362), `npm run check:data` (402) and a normal
production build passed for the release. Not run: the full Playwright suite.

## Version history in About — 2026-12-28 (0.11.261228:1)

- **Versions** in the About window and in **Settings → About** opens to every main
  version, 0.01 to 0.11. Each opens to its change log and its patches, newest first.
- `src/versionHistory.json` holds all 158 releases that `src/release.json` has
  recorded. The first 155 texts were written from the commits, this file and the
  diffs, then checked against them a second time. The file loads when **Versions** is
  first opened and is part of the offline files.
- About also opens from the CubeLab name in the header of the separate and merged
  layouts, and from the version label wherever it is shown. Both are locked with the
  other navigation while the timer runs. Phones show the name on Analytics and
  Training when held upright, and the label on the Timer tab. The Solves tab has
  neither, so there **Settings → About** is the way in.
- The About window now starts near the top of the screen, so it grows downward and
  the row under the pointer stays in place.
- Every release needs its own entry; `src/lib/versionHistory.test.ts` fails without it.
- No storage, settings or backup format changed.

**Verification** — typecheck and lint pass. Vitest: 2,317 of 2,321 passed in one full
run on a busy computer; the other four timed out and passed when their files were run
again. `e2e/about.spec.ts` passes in Chromium, Firefox and WebKit (9 cases each). In
Chromium, 286 of 288 other cases passed across the csTimer layout, footer, Settings,
legal, phone, accessibility, Analytics, Training, timer and onboarding specs. The two
failures also happen on `0.10.261228:0` without this change: the Training loading
skeleton in `phone-layout.spec.ts` when the random scramble wraps to another line (5 of
24 runs there, 10 of 24 here, same element and sizes), and "scramble Retry starts a
fresh worker" in `timer.spec.ts` (8 of 8 there and here under load). The other specs
were not run in Firefox or WebKit.

Repeated on top of 0.11.261228:0: typecheck, lint, `npm run check:data` (402), the full
Vitest suite (2,361; two timed out on a busy computer and passed when run again), a
normal production build, and `about`, `tools`, `cross-solver`, `timer-footer`,
`cstimer-layout`, `settings-redesign`, `import-conflict` and `phone-layout` in Chromium
(91 passed). `about` passed again in Firefox and WebKit (9 each).

## Cross Solver tool — 2026-12-28 (0.11.261228:0)

Owner request: a tool that shows the cross or x-cross of the current scramble. Written
from scratch. Sessions v9, settings v35 and Training v1 do not change. The choice of
cross or x-cross and the color stay on the device. A complete backup can now name
`crossSolver` as its first panel's tool, which an older CubeLab refuses to restore.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors), the affected Vitest
files (95 tests) and a production build.

- 12,000 x-crosses from 3,000 scrambles, in all six colors, had exactly the length found
  in a separate table of all 72,990,720 states built from cubing.js moves. The unit tests
  use cubing.js to check that solutions solve the cross and the named pair, also after
  wide moves.
- On this computer the first request takes about 0.1 s longer to build its tables, and
  four x-crosses take 7 ms (median) to 54 ms (slowest of 400 scrambles).
- Playwright, four workers: `cross-solver`, `tools`, `phone-layout` and `cstimer-layout`
  in Chromium, and `cross-solver` in Firefox and WebKit. The only failure was the
  Training loading skeleton in `phone-layout.spec.ts` (278), known from 0.10.261228:0.
- In a production build the tool also solved a scramble offline.

Repeated on top of 0.10.261228:1: typecheck, lint, `npm run check:data` (402), the full
Vitest suite (2,355), a normal production build, and `cross-solver`, `tools`,
`import-conflict` and `timer` in Chromium (191 passed).

Not checked: a real phone, and the full browser suite.

## Changes made just before an import — 2026-12-28 (0.10.261228:1)

- A backup file import replaced a solve, setting or Training result saved in another
  tab after its confirmation opened. The confirmation only updated its counts. It now
  replaces nothing, says inside the confirmation that the data changed, and imports
  when confirmed again.
- A csTimer import or setup save built from an out-of-date session list could drop
  changes another tab had saved. It is now refused.
- The import now also refuses a change saved between its last check and the switch.
- Drive restores already had these checks, and no fault was found there. The switch
  has compared every stored record, Training included, since 0.09.261228:6. New
  tests cover its settings and Training records.
- `ApplicationRepository.stageTraining`, the only Training write without a
  comparison, was never reached and is removed.
- **Safety review:** no schema, stored record, backup or journal format changed, so
  no migration or fixture is needed. A refusal happens before anything is written.

**Verification** — on top of 0.10.261228:0: `npm run typecheck`, `npm run lint`
(0 errors), `npm run check:data` (402), the full Vitest suite (2,323) and a normal
production build. The five new cases in
`useDurableReplacement.test.ts` fail without the fix. Playwright, four workers, one
browser at a time: `import-conflict`, `training-backup`, `storage-safety`,
`backup-large`, `full-backup`, `onboarding` and `session-management` passed in
Chromium (73); `cstimer-migration`, `single-tab` and `cross-tab-timing` passed there
before that last change. `training-backup` passed in Firefox and WebKit before it and
`import-conflict` after it (Ubuntu 24.04 userland for WebKit). The confirmation was
inspected at desktop and phone widths. Not run: the full Playwright suite and live
Google Drive.

## Phases, scramble lists and sheets, own colors — 2026-12-28 (0.10.261228:0)

Released with the timer features below. Sessions move to **v9** and settings to
**v35**. A quick reload across this update drops unsaved setting and session edits
kept under the older schemas, by design; kept solves carry over.

- **Phased sessions**: a session type chosen in session setup, with 2 to 10 named
  phases. Each press ends a phase and the last one stops the timer. csTimer solves
  with phase times import into their own phased sessions. They are timed with the
  keyboard or touch even when a Bluetooth timer is chosen, and say so.
- **Scramble lists**: several scrambles pasted into the scramble box are used in order.
  A seed keeps its place while a list is used.
- **Scramble Sheet** tool: makes up to 200 scrambles to copy or print. They are random,
  not from a seed.
- **Cube colors** and a **background picture** in Appearance. The picture stays on the
  device in its own database, at most 2 MB, outside settings and backups.

**Verification** — both sections, on top of 0.09.261228:14: `npm run typecheck`,
`npm run lint` (0 errors), `npm run check:data`, the full Vitest suite and a
production build. In that build both recordings started offline, silently. Playwright,
four workers, one browser at a time, no full suite:

- Chromium, 33 spec files covering the new features, sessions, settings, storage,
  backup, tabs, timer, Bluetooth, csTimer import and layouts, onboarding, phone and
  Training. The only case still failing is the Training loading skeleton in
  `phone-layout.spec.ts` (278): the setup box is 44 to 71 px taller than its skeleton
  on some runs, also on 0.09.261228:14.
- Firefox and WebKit (Ubuntu 24.04 userland), 17 of those files: passed.
- Five cases acted or read too early and failed now and then; the two in
  `cstimer-solves` and `timer` also fail on 0.09.261228:14. They now wait and pass
  repeated runs.
- Tests are silent from this release on (`playwright.config.ts`). Firefox has no audio
  clock without a sound device, so its metronome beat checks are skipped.

Not checked: a real phone, a real printer, and the recordings by ear.

## Timer features from csTimer — 2026-12-28 (0.10.261228:0)

Written from scratch. Settings move to **v34** with three new switches. Sessions v8
and Training v1 do not change.

- **Keyboard shortcuts** (on): results, delete and undo for the last solve, and
  last/next scramble, on an idle Timer page. See the README controls table.
- **Say 8 and 12 seconds aloud** (off): plays two recordings that ship with the app
  and work offline, with two beeps when a recording cannot play.
  `src/assets/voice/README.md` names the voice and its licence. Nobody has listened
  to them on a real device yet; tests checked that they play and for how long.
- **No inspection for blindfolded events** (off): covers 3×3, 4×4, 5×5 and multi
  blindfolded, ahead of the session's choice.
- **Export CSV** in Session settings.
- 3×3 BLD already used cubing.js random-orientation scrambles. It now has a browser
  test that the drawing follows the turned cube.

**Verification** — see the section above.

## Event changes, corrected results and Undo lost by a quick reload — 2026-12-28 (0.09.261228:14)

- The copies from the section below now also keep a changed session event,
  corrected Training results, Undo of a deleted attempt or preset, new and edited
  presets, and a finished calibration.
- An event change is replayed with its solves, and only if no other tab changed
  that session. A correction is applied whole or not at all. An attempt brought
  back by Undo returns to its old place and is not counted again.
- Training edits are checked one by one at startup, so one that no longer fits
  cannot hold back the others.
- WebKit rejects the saves still waiting when the page is left, while the page
  can still run code. The Training Undo took that for a failed save and recorded
  the deletion again. It no longer does while the page is being left
  (`isLeavingPage()`); a save that really fails still keeps the deletion.
- An older bug in the same path is fixed: a change made before a Training Undo
  was saved failed to save, because it applied the Undo a second time.
- **Safety review:**
  - *Version:* no schema changed. The copies stay at version 1 with extra record
    types, frozen in `pending-edits-v1-training-records.json`.
  - *Never over newer data:* a record deleted again is not brought back, a newer
    correction or calibration stands, and every replay passes the ordinary
    Training save rules.
  - *Two tabs:* if a starting tab replays an Undo first, the first tab's own save
    still succeeds and the attempt is stored and counted once.
  - *Failures:* a refused write or a damaged deletion record keeps the copy.
  - *Recovery, backup, Drive and rollback:* as in the section below.
- Beginning, continuing or ending a Training session and deleting Training
  records have no copy. After a quick reload the session asks to resume, or the
  deleted record is still there. No result is lost.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors), `npm run check:data`
and the full Vitest suite (2,186), on top of 0.09.261228:13. The new cases in
`pendingTrainingEdits.test.ts` and `pendingEdits.test.ts` fail with the replay
disabled. Playwright, four workers, one browser at a time:

- All nine new and related reload, closed-tab and replacement cases for the three
  sections below and this one pass in Chromium, Firefox and WebKit (Ubuntu 24.04
  userland). The six cases for these fixes fail in Chromium on 0.09.261228:13.
- Chromium: 17 spec files covering sessions, settings, Training, storage, backup,
  tabs, competition, typed entry, Bluetooth and the Experimental UI passed. The
  Training, storage, tab and site reset files ran again after the Undo correction.
- WebKit: `training.spec.ts` and `training-integrated.spec.ts` (41) passed.

One case in `cross-tab-timing.spec.ts` read the database before the solve was
saved. It failed 1 run in 40 on 0.09.261228:13 and 2 in 40 here; it now waits and
passed 40 of 40. The full Playwright suite was not run.

## Settings and session changes lost by a quick reload — 2026-12-28 (0.09.261228:14)

- Settings, session and Training case or preference changes also showed before
  their IndexedDB save committed, and leaving the page lost them.
- Each tab now keeps the fields it changed in
  `cubelab:pending-edits:v1:<kind>:<random ID>` until a save that includes them
  commits (`src/lib/pendingEdits.ts`). Startup applies leftovers before the kept
  solves, so a solve finds the session it was made in.
- Two older bugs in the same save path are fixed. A session created, renamed or
  given another event while a deletion was being saved disappeared again, as did
  a solve or edit made during the save after it. An edit made during a deletion
  that failed was applied again by the next deletion.
- **Safety review:**
  - *Version:* sessions stay at v8, settings at v33 and Training at v1. The copy
    is a new device-local record, version 1. No migration is needed. A copy from
    an older data schema is dropped, not converted.
  - *Fixture:* `pending-edits-v1.json`.
  - *Never over newer data:* a field is applied only while its saved value is one
    this tab started from, and the commit is refused if any tab saved since the
    data was read. Edits from before a restore or import are dropped. A deleted
    session is not created again. Solves are never in the copy.
  - *Failures:* tests cover a save that never finishes, a refused save, a refused
    copy, another tab saving during the replay, and damaged, invalid and newer
    records. A failed replay keeps the copy and does not block startup.
  - *Recovery, backup and Drive:* the emergency recovery package includes the
    copies. Native and Drive backups do not, and their formats are unchanged.
  - *Rollback:* an older release ignores the copies and leaves them in place.
**Verification** — `npm run typecheck`, `npm run lint` (0 errors), `npm run build`,
`npm run check:data` (355, now including `pendingEdits.test.ts`) and 62 affected
Vitest files (715). The two `useSessions` cases for edits made during a deletion
fail without that fix. The new reload and closed-tab cases in
`storage-safety.spec.ts` fail in Chromium without the change and pass in
Chromium, Firefox and WebKit with it. Chromium also passed `session-management`,
`settings-redesign`, `cross-tab-timing`, `single-tab`, `timer-response`,
`training` and `training-backup`. The DNF correction case in `training.spec.ts`
failed about 1 run in 6 with and without this change because it read the database
before the save; it now waits. The full Playwright suite was not run.

## Training attempts lost by a reload right after stopping — 2026-12-28 (0.09.261228:14)

- Training attempts had the gap fixed for solves below: they were on screen
  before their IndexedDB save committed, and leaving the page lost them.
- Each new attempt is now copied to `cubelab:training-pending-attempt:v1:<id>`
  as the timer stops and removed once it is saved. Startup adds a leftover copy
  by attempt ID, before Training opens.
- **Safety review:**
  - *Version:* Training stays at v1. The copy is a new device-local record,
    version 1, holding one unchanged Training v1 attempt. No migration is needed.
  - *Fixture:* `training-pending-attempt-v1.json`.
  - *Never twice, never over newer data:* the replay skips saved and deleted
    attempts, uses the ordinary Training save rules, and commits only if no other
    tab saved since it read the history. If two tabs save one attempt, it is
    stored and counted once.
  - *Failures:* tests cover a save that never finishes, a refused save, a refused
    copy, a damaged deletion record, a damaged copy and a newer version. The copy
    is kept unless the attempt is saved or deleted. A failed replay does not block
    startup.
  - *Recovery, backup and Drive:* the emergency recovery package includes the
    copies. Native and Drive backups do not, and their formats are unchanged.
  - *Rollback:* an older release ignores the copies and leaves them in place.
**Verification** — `npm run typecheck`, `npm run lint` (0 errors),
`npm run check:data` (340, now including the new test file) and 38 affected
Vitest files (421) covering Training, the repository, recovery and backup. Four
new unit cases fail with the fix disabled. The new reload and closed-tab cases in
`training.spec.ts` fail in Chromium without the fix and pass in Chromium, Firefox
and WebKit (Ubuntu 24.04 userland) with it. `training` and `training-backup`
passed in Chromium, except the light/dark accessibility case, which timed out on
the loaded computer and passed alone. The full Playwright suite was not run.

## Code simplification — 2026-12-28 (0.09.261228:13)

Behaviour, appearance and stored formats are meant to be unchanged. Each step is
its own commit.

- The Drive functions left from the retired sync are gone.
- `SettingRow.tsx` draws every settings row. Three settings gained the
  description link that screen readers use; the rest of the HTML is the same.
- 749 lines of unused styles are deleted, and `src/index.css` is an ordered list
  of 32 files in `src/styles/`. The built stylesheet is byte-for-byte the same
  before and after the split.
- `App.tsx` went from 3,513 to 2,041 lines. The new owners are in the
  `AGENTS.md` table. Solve deletion and its Undo stay in `App.tsx`.
- `settingsDefinitions.ts` holds each setting's default and parser. The key list,
  the defaults and the older-backup check come from it. Settings stay v33. The old
  and new parser and backup check gave equal results for every fixture and for
  80,000 random inputs.

Left alone because a mistake could lose solves or backups: the older
browser-storage save path and `useFullDriveBackup.ts`. The Experimental UI still
has two sets of controls, pending an owner choice.

**Verification** — `npx tsc -b`, `npx oxlint` (0 errors), `npm run build`, the full
Vitest suite (2,137) and `npm run check:data` (329), all on the code merged with
`:12`. Playwright used mock Drive and four workers, one engine at a time:

| Code | Engine | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| Merged with `:10`, 498 tests | Chromium | 489 | 9 | 0 |
| | Firefox | 487 | 5 | 6 |
| | WebKit | 478 | 14 | 6 |
| Merged with `:12`, affected files only | Chromium | 269 | 2 | 0 |
| | Firefox | 36 | 0 | 1 |
| | WebKit | 35 | 1 | 1 |

Every failed test was repeated on this code and on release `:11` or `:12`, in the
engine where it failed. None is caused by this change:

- These also fail on the release: `accessibility` 34 (dark), `analytics` 301,
  `cstimer-layout` 810, `onboarding` 576, `phone-layout` 278, `timer` 1949, 2136
  and 2388, `training-hub` 110 and `training-integrated` 394. The cause is known
  only for `cstimer-layout` 810: the Statistics panel is still on top for a moment
  after a drag.
- `competition` 308 in WebKit sometimes reads the session just before the change to
  practice is saved. The change was always saved: 3 of 40 early reads on the
  release, 1 of 40 here.
- `session-management` 1627 and 1833, `timer` 966 and 3014, `full-backup` 319 and
  the Firefox 4×4 mobile case passed on both when repeated.

Not run: the remaining Playwright files, and live Google Drive.

## Bluetooth timers — 2026-12-28 (0.09.261228:12)

- Settings → "Add solves by" has a third choice, **Bluetooth timer**, for the GAN
  Halo and GAN Smart Timer. The timer starts and stops the solve, and CubeLab
  saves the time that the timer itself measured. Space, or a tap on the timer,
  asks for the timer, or starts inspection once it is connected.
- Choosing it opens the browser's device list. CubeLab's own window appears only
  when the browser cannot connect, when the list is closed without a choice, when
  the connection is lost, and after a reload, because browsers forget the timer.
  Connecting and losing the timer are shown as notifications.
- A solve running when the connection drops stays on screen until the timer
  reports its time or the person discards it. One tab uses the timer at a time.
- Outside timers reach the timer through `src/timer/external.ts`. Each finished
  solve takes the normal completion path, including the buffer added in `:11`.
- Driver code adapted from an MIT project ships with its notice in
  `third-party-licenses.txt`, linked from Settings → About.
- **Safety review:** no schema, stored record, setting, backup or journal format
  changed. The choice is one device-local key, `cubelab:bluetooth-timer:v1`,
  outside Settings and backups. Earlier releases ignore it.
- Smart cubes are not included. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

**Verification** — `npx tsc -b`, `npx oxlint` (0 errors), `npm run check:data`
(329) and the full Vitest suite (2,141). Chromium Playwright: bluetooth-timer
(with a simulated timer, including a reload before the save finishes), timer,
timer-response, cross-tab-timing, typed-entry, settings-redesign, legal,
accessibility and training-integrated. One combined run reached its time limit;
its remaining tests were run separately. Three per-event timer cases (4×4 BLD
and Kilominx) timed out under load and passed when rerun. The owner timed solves
with a real GAN Halo in Chrome 159 on Linux on an earlier build of this change.
Not run: Firefox, WebKit and the full Playwright suite. Not tested: a real GAN
Smart Timer, and a real Halo on Windows, macOS or Android.

## Solves lost by a reload right after stopping — 2026-12-28 (0.09.261228:11)

- A solve is on screen before its IndexedDB save commits. Leaving the page in
  between lost it. In Chromium, reloading as the solve appeared lost 10 of 10
  solves, 10 ms later 5 of 10, and 50 ms later 0 of 10.
- The completion buffer missed it because it was written only during a
  replacement or after a save was refused, never while a normal save was still
  running.
- Each new solve now goes into that buffer in the same task as the stop, and
  leaves it once the committed collection holds the solve. Startup replays by
  solve ID, so a solve already saved is not added again.
- The replay now writes only if no other tab saved since it read the data;
  otherwise it reads everything again. A solve another tab has meanwhile saved,
  edited, moved or deleted is left as that tab left it. Replayed solves count
  toward the automatic backup.
- Cleanup now also clears a buffered solve whose saved copy is newer. An exact
  match was required before, which would have left the entry behind and blocked
  Drive restores.
- The same gap remains for Training attempts (reproduced), settings (reproduced),
  and new, renamed, reordered or adjusted sessions. See
  [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
- **Safety review:** no schema, stored record, backup or journal format changed,
  so no migration or fixture is needed. The buffer keeps its version 1 records
  and keys, which earlier releases already replay at startup, so a rollback
  still recovers them. The recovery package already includes them. Backups and
  restores keep their existing checks for a pending solve. If the browser
  refuses the buffer write, the normal save continues as before.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors),
`npm run check:data` (329), and 20 affected Vitest files (449) covering sessions,
the repository, multi-tab saves, backup, restore, replacement and the timer. The
new cases fail with the fix disabled. Chromium Playwright, four workers:
timer-response, timer, cross-tab-timing, session-management, storage-safety,
full-backup, typed-entry, single-tab, site-reset and competition. All passed
except two intermittent `timer.spec.ts` cases (withheld animation frames, line
2136, and scramble Retry, line 2460), which also fail without this change.
Several others passed only on a rerun: the first run used another port than some
tests expect, and the machine was busy. The two new reload and closed-tab cases
fail in Chromium without the fix. They also pass in Firefox, and all of
`timer-response` passes in WebKit (Ubuntu 24.04 userland). The full Playwright
suite was not run.

## Scramble seeds — 2026-12-28 (0.09.261228:10)

- The owner chose seeds over a copyable scramble list. A button in the scramble bar
  started, restarted, copied and stopped a seed until the tool above replaced it.
- A seeded scramble runs the ordinary cubing.js generator in a separate worker
  whose random numbers come from the seed, event and scramble number. cubing.js's
  own `experimentalDeriveScrambleForEvent` was not used: in 0.66.1 it repeats
  only some events. Ordinary scrambles keep their own worker and stay random.
- `SEED_VERSION` is part of every code. Unit tests fail when another cubing.js is
  installed or a saved practice scramble changes; the browser test checks the rest.
- No session, settings or backup format changed. The seed is device-local.

**Verification** — on the merge with 0.09.261228:9: `npm run typecheck`,
`npm run lint` (0 errors), `npm run check:data` (329) and `npm run build`. Full
Vitest passed 2,090 of 2,093 with the computer overloaded (load average up to
38 on 8 cores); the other three timed out and passed when their two files ran alone.

`scramble-seed.spec.ts`, four workers, one browser at a time, compares every
cubing.js event with the saved scrambles:

- Chromium: 27 passed.
- Firefox: 25 passed, and Kilominx timed out, then passed alone with one worker.
- WebKit (Ubuntu 24.04 userland): 26 passed.

The offline case runs only in Chromium. Before the merge, the related layout,
accessibility, drawing and timer cases passed in Chromium, except the desktop
csTimer Training skeleton case in `phone-layout`, which also fails on
0.09.261228:8. Other browser specs were not rerun after the merge.

## Column width in every desktop layout — 2026-12-28 (0.09.261228:9)

- The csTimer layout's width handle for Sessions, Statistics and Solves now also
  works in the separate and merged layouts, and in Training's sidebar beside the
  timer. Phones (900 px and narrower) stack the panels and have no handle.
- The timer takes the room the column leaves. Default widths are unchanged
  (296 px, or 270 px in windows up to 1120 px). Beside a column wider than its
  default, a long time shrinks to fit.
- The csTimer layout's own width, limits and older shared width are unchanged.
- No schema or backup format changed. Widths use the existing device-local
  `cubelab:panel-sizes:v1` record, by session and layout. Training outside the
  csTimer layout uses the new `training:grid` scope.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors) and full
Vitest (2,074; an earlier full run on the loaded computer failed one
`scramble.test.ts` case once). Playwright, four workers: the width, zoom and `sidebar-resizable`
cases passed in Chromium and Firefox (16 each). WebKit (Ubuntu 24.04 userland)
passed 15 of 16. `sidebar-resizable.spec.ts:365` failed once there and then
passed 30 of 30.

A wider Chromium run of eleven specs had 302 passes and 10 failures on a loaded
computer (load average 15–26 on 8 cores). One was a mistake in a new test, now
fixed. The other nine also fail intermittently on `0.09.261228:8`, run the same
way: `cstimer-layout` (tools panel stacking), `cstimer-solves.spec.ts:225`,
`phone-layout.spec.ts:278` (both), `timer.spec.ts` 966, 2136, 2460 and 3014, and
`training.spec.ts:244`.

## Deprecated code updated — 2026-12-28 (0.09.261228:8)

Each replacement follows the current official documentation or the installed
version's type definitions. No stored format changed.

- `vite.config.ts` uses Rolldown's `codeSplitting` groups instead of
  `manualChunks`. The build output is byte-for-byte identical.
- React: `RefObject` replaces `MutableRefObject`, and the experimental UI
  context renders as `<Context>` instead of `<Context.Provider>`.
- `SidebarSplit` no longer falls back to `MediaQueryList.addListener`, so its
  desktop width listener needs Safari 14 or later.
- cubing.js deprecates `experimentalToTransformation()` without naming a
  replacement. `toTransformation` in `cube3.ts` builds the same value with the
  public `KTransformation` constructor.
- CSS: `clip-path` replaces `clip`, and a redundant `word-break: break-word` is
  gone. `index.html` adds `mobile-web-app-capable` beside the Apple tag.
- The multi-tab preview workflow uses `actions/checkout@v7` and
  `actions/setup-node@v7`, because GitHub retired Node 20 actions. It has not
  been run.

Kept on purpose: `event.returnValue` (MDN still recommends it for older
browsers), `document.execCommand('copy')` (only the fallback when the Clipboard
API fails), and `-webkit-box-orient` (required by `-webkit-line-clamp`).
`glob@11` is marked deprecated but comes from the latest `workbox-build`.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors), full
Vitest (2,070) and `npm run build`. Playwright, Chromium only, four workers: `sidebar-resizable`,
`cstimer-layout`, `experimental-ui`, `drive-sign-in`, `draw-scramble`, `legal`,
`accessibility`, `full-backup` and `backup-large`: 75 passed, 2 failed. Firefox
and WebKit were not run.

Both failures are intermittent `cstimer-layout` tests that fail on release
`0.09.261228:6` too: the tools panel stacking test (line 800) and the separate
Scramble panel height test (line 567). Thirty repeats of each gave 11 failures
in 60 runs on this branch and 11 in 60 on the release. The cause is not known.
## False "could not be removed" after a backup — 2026-12-28 (0.09.261228:7)

- 0.09.261228:6 reported that an older backup could not be removed although
  Google had deleted it. Google answers a deletion with an empty 204. Chrome
  gives that answer a body stream, and the new buffered read could not rebuild
  it. The owner saw this with live Google Drive. No backup or local data was lost.
- The **Retry cleanup** button is gone, at the owner's request. An older backup
  that really cannot be removed is tried again after the next successful backup.
  It no longer turns the header indicator amber, since there is nothing to press.
- No schema, stored record or backup format changed.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
the 12 affected backup and Drive Vitest files (330), and Chromium `backup-large`,
`full-backup` and `drive-sign-in` (`--workers=4`). `backup-large` now replaces the
oldest of ten backups through a 204 answer. It and a new transport case fail
without the fix. For the release: typecheck, lint, `npm run check:data` (329), the
three Drive transport, backup and restore Vitest files (125), and `backup-large`
in WebKit (Ubuntu 24.04 userland), Firefox and Chromium (3 of 3 each) passed. Not
run: the other browser specs in Firefox and WebKit, the full suites, and live
Google Drive with the fix.

## Faster, clearer backup and restore — 2026-12-28 (0.09.261228:6)

- File restore and csTimer import stage a new IndexedDB generation, like a Drive
  restore, instead of copying the old data into localStorage. That copy failed at
  24,000 solves. Old replacement journals are still recovered at startup.
- A transfer that moves no data for 30 seconds stops. Uploads and restores can be
  cancelled until the final switch. Retry reuses the prepared or downloaded copy.
  Steps and percentages are shown in the window and the header.
- Sealing, export and checking run in `src/lib/backupWorker.ts`, with the page as
  fallback. Automatic backups wait for three seconds without input. "Backup saved"
  appears before old files are removed.
- The switch to new data compares every active stored record in the same
  transaction and refuses if any differs. Read-back loads only the new copy.
- **Safety review:** no schema, stored record, backup or journal format changed,
  so no migration or fixture is needed.

| 50,000 synthetic solves, Chromium 159 in a Linux container | Before | After |
| --- | --- | --- |
| Longest page freeze, manual backup | 439–644 ms | none over 50 ms |
| Longest page freeze, file export | 283–470 ms | none over 50 ms |
| Replacing local data, medians of 5 (four interleaved runs) | 611–711 ms | 525–597 ms |

The replacement is about 19% faster by the median of those runs, just under the
20% goal, and now includes the full comparison. Confirming a restore still
pauses the page up to about 0.12 s at a time. With the worker, preparing a
backup takes longer in total (about 1.4 s, was 0.9 to 1.3 s) but does not hold
the page.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
full Vitest (2,065; two `scramble.test.ts` cases failed in that run while
typecheck and lint ran beside it, and passed when that file was run again),
Chromium Playwright (`--workers=4`) backup-large, full-backup, training-backup,
storage-safety, crash-screen, single-tab, cstimer-migration and drive-sign-in
(38). `backup-large` covers 24,000 solves, offline worker use and a frozen
connection.

After merging with the browser fixes below: typecheck, lint, full Vitest
(2,068), `npm run check:data` (329), normal production build and
`git diff --check` passed. The full Chromium suite (545) ran once in a Linux
container: 537 passed, 8 failed. The oversized-export case faked an encoder on
the page, which no longer builds exports; it now fakes it in the worker and
passes. The other seven also fail there without the backup work: 3D Draw
Scramble for non-cube puzzles, the Training Hub loading skeleton, four
per-event timer cases (4×4, 4×4 BLD and Kilominx twice) and continuing an
unfinished Training session in a new tab. Live Google Drive was not run.

On the owner's Arch machine after the merge, the six backup specs
(backup-large, full-backup, training-backup, storage-safety, cstimer-migration
and drive-sign-in) passed in Firefox (32 of 32) and passed 31 of 32 in WebKit.
The WebKit failure was the frozen-connection case: the test could not read the
upload's bytes there. The page now passes them on, and `backup-large` passes in
all three browsers (3 each). Two Chromium groups failed intermittently both
before and after the merge: the desktop per-event cases (17 of 60 before, 24 of
60 after) and the unfinished Training session in a new tab (2 of 6 before, 3 of
6 after). Those tests read the page or the saved data too early. They now wait,
and passed 120 of 120 (desktop and mobile) and 6 of 6.

## Reorder columns hidden on phones — 2026-12-28 (0.09.261228:6)

- Settings no longer offers **Reorder columns** at phone widths (900 px and
  below). The csTimer statistics table is desktop-only, so the button opened a
  mode with no headers to drag. Desktop reordering is unchanged.
- Hiding it was a default chosen while Joshua was away. The change has its own
  commit, so it can be reverted alone. The alternative is to show the table on
  phones while reordering.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
full Vitest (2,047), normal production `npm run build` and `git diff --check`.
Playwright (`--workers=4`, one browser at a time) `statistics`,
`settings-redesign`, `phone-layout`, `timer-averages` and `average-trimming`:
Chromium 54 passed, Firefox 54 passed, WebKit 52 passed and 2 failed. The
reorder test passed in all three. The section below covers the two WebKit
failures, which this change did not cause.

## Full browser run and fixes — 2026-12-28 (0.09.261228:6)

The full suite ran once per browser, one browser at a time, four workers, no
retries. The Chromium run was built just before the crash screen; the Firefox
and WebKit runs include it.

| Browser | Tests | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| Chromium | 541 | 536 | 5 | 0 |
| Firefox | 542 | 519 | 18 | 5 |
| WebKit | 542 | 508 | 29 | 5 |

The skips are the existing engine-specific ones. Seven WebKit failures were
downloads that the test setup could not reach; they passed once its output
folder was moved. **These totals predate the fixes. The full suite was not
repeated.**

Application fixes:

- The compact event menu keeps the visible group when the pointer leaves the
  options. It used to jump back to the first group.
- In WebKit, the csTimer Times column follows its resize handle again.
- Startup recovery waits 250 ms after it gets the writer lock before it reads
  the replacement journal again. WebKit can grant the lock before another tab's
  last storage write is visible, and recovery then rolled back a finished
  replacement. **Safety review:** no schema, stored record, journal or backup
  format changed, so no migration or fixture is needed, and older builds can
  open the same data.

Test corrections: two outdated layout expectations; drags that left the window,
where Playwright's Firefox sends no release; engine rounding and text
measurements; and checks that ran before a theme change, focus move, refit or
save had finished. No test was skipped or removed.

The one remaining failure, in all three browsers, was the phone column-reorder
test. The section above covers it.

**Verification with the fixes**

- The originally failed tests plus the crash screen: Chromium 5 of 6, Firefox 18
  of 19, WebKit 29 of 30. The reorder test was the only failure.
- 13 related specs: Chromium 341 passed, 2 failed; WebKit 338 passed, 3 failed,
  2 skipped. Besides the reorder test, three intermittent test races failed once
  each. The two in WebKit also fail on unmodified `35d11cf`. After their
  correction, those three tests passed 20 times each in WebKit and 3 times each
  in Chromium and Firefox. The 13 specs were not repeated.
- A later run of five related specs found two more WebKit failures. "csTimer
  table shares metric choices with cards across reloads" tapped the phone
  navigation before it was drawn. The test now waits for it, and then passed 20
  times in WebKit and 3 times each in Chromium and Firefox.
- "mirrors the desktop csTimer Training Hub and workspace while they load" fails
  now and then in WebKit (11 of 205 runs on unmodified `35d11cf`). The loading
  skeleton is briefly 44 px too low, then corrects itself. **Not fixed.**
- `npm run typecheck`, `npm run lint` (0 errors, 23 warnings), full Vitest
  (2,046), `npm run check:data` (325), normal production `npm run build` and
  `git diff --check` passed.
- Not run: a second full suite, live Google Drive, Safari on Apple hardware and
  physical devices.

## Crash screen for display errors — 2026-12-28 (0.09.261228:5)

- An unexpected error while the page is drawn, or a view that fails to load, no
  longer leaves a blank page. `CrashBoundary` wraps the whole app and shows what
  happened, that saved solves are kept, the error text and a reload button. It
  does not touch stored data, and no schema or stored format changed.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
`CrashBoundary`, bootstrap, `SingleTabGate`, `RecoveryCenter` and `StartupShell`
Vitest (23), Chromium Playwright `e2e/crash-screen.spec.ts` and
`e2e/single-tab.spec.ts` (6; the crash case fails without the boundary),
mock-Drive production build and `git diff --check`. The screen was inspected in
light and dark themes and at 360 px. The browser checks ran on a Linux copy of
the working tree. Before release, `npm run check:data` (324) and a normal
production build passed on the same copy. Firefox, WebKit, offline use and the
full suites were not run.

## Session and settings storage conflict guard — 2026-12-28 (0.09.261228:4)

- Session and settings saves now refuse to replace stored records that changed
  without a database revision, matching the Training guard. The comparison runs
  inside the write transaction and covers only the records being replaced, so an
  append to a long history still reads one solve block.
- A refusal shows a notice asking for a reload. New timer solves are buffered
  and replayed onto the changed sessions after the reload. Other unsaved edits
  (settings, names, comments, penalties) are not kept.
- Staged csTimer and native imports of sessions and settings use the same check.
  Training imports and Drive restores did not compare first in this release. They
  do since 0.09.261228:6.
- **Safety review:** no schema, stored record, backup or journal format changed,
  so no migration or fixture is needed. The buffer is the existing
  pending-completion format. Older builds can still be opened on the same data.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
full Vitest (2,038; five new cases fail with the comparison disabled), Chromium
Playwright (`--workers=4`) storage-safety, session-management, single-tab,
cross-tab-timing, full-backup, cstimer-migration, timer-response and
training-backup specs (67 passed), normal production `npm run build` and
`git diff --check`. `npm run check:data` (324) passed before release. Firefox, WebKit and the full Playwright suite were not run.

## Training storage conflict guard restored — 2026-12-28 (0.09.261228:3)

- A Training save again refuses to replace stored Training bytes that changed
  without a database revision. The multi-tab work in `9872881` (2026-12-13)
  replaced the exact-bytes check with revision-based merging, so a write that
  skipped the revision was silently overwritten. The repository now compares
  the stored bytes under the writer lock before saving. The unsaved attempt
  stays in memory with the save warning and recovery copy. Normal writes from
  other tabs still merge. No schema or stored format changed.
- Not covered: confirmed replacements (native import, Drive restore) and
  session or settings saves have no equivalent byte check.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
the repository, Training, `useTraining`, deletion, replacement, pending
completion and full-backup Vitest suites (422; the new `multiTab` case fails
without the guard), Chromium Playwright (`--workers=4`) `e2e/training.spec.ts`,
`e2e/training-backup.spec.ts` and `e2e/single-tab.spec.ts` (45, including the
previously failing storage-conflict case), normal production `npm run build`
and `git diff --check`. Before release, `npm run check:data` plus the repository
and Training Vitest suites (638) and the same 45 Chromium cases passed on master.
Firefox, WebKit and the full suites were not run.

## Solve menu stays on the clicked solve — 2026-12-28 (0.09.261228:2)

- Hovering another row no longer moves an open solve menu to that row, in every
  Solves layout and in Training attempts. Clicking another row still switches.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
`SolveHistory` Vitest (23; the four new hover cases fail without the fix),
normal production `npm run build` and `git diff --check`. Chromium Playwright
(`--workers=4`) `e2e/training.spec.ts` and `e2e/cstimer-solves.spec.ts`: 45
passed, 1 failed. The failure, "storage conflicts preserve external bytes and
retain unsaved completions for recovery", also fails 3/3 on unmodified
`98364d2`. Firefox, WebKit and the full suites were not run.

## Latest solve empty-space actions — 2026-12-28 (0.09.261228:1)

- In the averages and pace panels, the pinned latest solve trigger now fills the
  space between the time and the **+2** / **DNF** buttons. Pressing that empty
  space opens the same solve card as the other rows. The penalty buttons keep
  their own clicks.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
`SolveHistory` Vitest (19), Chromium Playwright (`--workers=4`)
`e2e/cstimer-solves.spec.ts` (10), headless Chromium click in the latest-solve
gap, normal production `npm run build` and `git diff --check`. Firefox, WebKit
and the full suites were not run.

## Solves heading count alignment — 2026-12-27 (0.09.261227:13)

- The completed/total count beside **Solves** now shares the heading baseline in
  the averages and pace panels, matching the detailed list. The count had been
  sitting high because those views centered the heading row.

**Verification** — Headless Chromium measurements and screenshots of the Solves
heading in list, averages and pace views at 1440×900 and averages at 1000×800.
The count and **Solves** bottoms now match within 1 px. Typecheck, lint, Vitest
and Playwright were skipped because this is a visual CSS alignment change.
`git diff --check` passed.

## Confirm Time comment box setting — 2026-12-27 (0.09.261227:12)

- Added **Settings → Timer → Confirm Time comment box** (`showConfirmTimeComment`,
  on by default). Turning it off hides the latest-solve comment field so Confirm
  Time shows only **OK**, **+2** and **DNF**. Typing no longer focuses a missing
  box; optional Timer type-to-comment can still open when that switch is on.
  Settings schema v33 adds the field with frozen fixture `settings-v33.json`,
  migration and [safety review](tests/fixtures/storage/README.md).

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
`ConfirmTimeTool`, `SettingsDialog`, `storage`, `frozenStorageCompatibility`,
`fullBackup` and `version` Vitest suites (212), `npm run check:data` (324),
Chromium Playwright (`--workers=4`) `e2e/tools.spec.ts` (19), normal production
`npm run build` and `git diff --check`. Firefox, WebKit and the full suites were
not run.

## Experimental controls and timer restart guard — 2026-12-27 (0.09.261227:11)

- Extended **Experimental UI components** using compact adaptations of the
  shadcn/ui New York registry and existing Radix dependencies. Controls cover
  buttons, button groups, toggles, switches, checkboxes (including mixed state),
  radio segments, sliders, text fields, text areas and labels. Analytics uses
  tabs and a separator, Training uses collapsible reports, and backup schedules
  use progress indicators. Shared presentation includes cards, tables, badges,
  alerts, keyboard hints and skeletons. The original controls remain the default.
  Native dialog focus, the opt-in checkbox, hold confirmations, puzzle and chart
  interaction, windowed solve rows, drag handles and shift-range selection stay
  under CubeLab control. No new packages or schema changes.
- The shared timer rejects timing presses for 250 ms after a completed solve,
  before requesting a new activity lock and during buffered event replay.
  Rejected presses neither extend the guard nor arm on release. Saving, raw
  timestamps, inspection penalties and normal hold thresholds are unchanged.
- Focused checks included the component suite, timer machine, timer and
  post-paint hooks, TimerStage, alerts, version, typecheck, lint (23 warnings),
  and headless Chromium with four workers. All three experimental scenarios,
  87 Analytics, mock backup, session, Settings and tool cases, and 25 targeted
  timer, competition, cross-tab, mock backup and Training cases passed.
  The csTimer preview test now waits for the native dialog to become visible.
- `PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run check` passed all
  2,022 Vitest tests and built successfully. The command ended with SIGTERM
  during Chromium (381 passed, two previously documented mobile Statistics
  expectations for the desktop-only table failed). Three more timer failures
  logged during shutdown passed in a seven-case Chromium follow-up covering
  relays, 1×1×1 and Training. Six focused Firefox cases (experimental UI,
  restart, penalties and recording) passed. WebKit could not launch on Arch
  because ICU 74, libxml2.so.2 and Flite are missing. The full browser matrix
  remains incomplete. Normal `npm run build` and `git diff --check` passed.
  Live Google Drive and physical devices were not exercised.

## Dropdown pointer-leave, compact DNF/+2 highlight, and global version footer — 2026-12-27 (0.09.261227:10)

- Cleared hover highlight on `pointerleave` in `ShadcnEventCombobox` (and fixed
  `CommandList` to use `label={ariaLabel}` so screen readers announce the picker
  name rather than `"Suggestions"`) and in legacy `Select`. Radix `Select` and
  `DropdownMenu` already clear highlight on item leave.
- Kept compact one-line solve card penalty buttons labeled **`+2`** and **`DNF`**
  when active (with `white-space: nowrap`, amber/red active highlighting, and
  `title` tooltips) instead of wrapping into `Remove +2` / `Remove DNF`.
- Extended **Show timer footer** (`showTimerFooter`) to hide `<AppVersion />`
  across Analytics, csTimer Training Hub, active Training workspace, and their
  loading skeletons as well as Timer. Updated the Settings description copy. No
  schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
`ExperimentalUi`, `SolveHistory` (19), `Select`, `SettingsDialog`,
`ContentSkeletons`, `TrainingPage`, `AnalyticsPage`, and `version` (2) Vitest
suites; Chromium Playwright (`--workers=4`) across `e2e/experimental-ui.spec.ts`
(2), `e2e/timer-footer.spec.ts` (18) and `e2e/cstimer-solves.spec.ts` (10);
normal production `npm run build` and `git diff --check`. Firefox, WebKit and
the full suites were not run.

## Experimental combobox active state and enlarged subtitles — 2026-12-27 (0.09.261227:9)

In `ShadcnEventCombobox`, controlled `Command`'s active value so opening the
picker (or clearing search) highlights only the currently selected option
instead of leaving `All events` hovered separately; typing a query still
auto-highlights the first match for `Enter`. Enlarged shadcn group/menu
subtitles (`[cmdk-group-heading]`, `[data-slot="select-label"]`,
`[data-slot="dropdown-menu-label"]`) to `0.78rem` bold with extra vertical
padding in `src/shadcn.css`. No schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings),
`ExperimentalUi.test.tsx` (7), `e2e/experimental-ui.spec.ts` (2 Chromium cases,
including light/dark screenshots), `src/lib/version.test.ts` (2), normal
production `npm run build` and `git diff --check`. Firefox, WebKit and the full
suites were not run.

## Experimental UI components (shadcn/ui dropdowns, comboboxes, popovers, menus) — 2026-12-27 (0.09.261227:8)

Added **Settings → Appearance → Experimental → Experimental UI components**
(`experimentalUiComponents`, off by default) to opt into redesigned interface
controls as they roll out without changing default behavior or adding npm
dependencies. When enabled, `ExperimentalUiProvider` swaps all 35 `<Select>`
usages (using `@shadcn/select`, or searchable `Popover` + `Command` comboboxes
for the three grouped 61-event pickers), all 12 native `<select>` elements (via
`AdaptiveSelect` with empty-string sentinel mapping and `<optgroup>` support),
the Tool Panel **Function** menu (`DropdownMenuRadioGroup`), the Analytics
**Sessions** multi-select (`Popover`, retaining indeterminate **All sessions**),
and the Timer **Session** picker (`Popover`, retaining drag and keyboard
reordering). Top-layer overlays portal into the nearest `<dialog>` or
`[popover]` ancestor and carry `data-timer-space-ignore="true"`. Settings
schema v32 adds `experimentalUiComponents` with frozen fixture
`settings-v32.json`, migration and
[safety review](tests/fixtures/storage/README.md).

**Verification** — `npm run typecheck`, `npm run lint` (0 errors, 23 warnings;
1 new `react(only-export-components)` warning in `useExperimentalUi.tsx`),
`npm run check:data` (322 tests), 161 focused Vitest cases across
`ExperimentalUi`, `Select`, `SettingsDialog`, `AnalyticsPage`, `ToolPanel`,
`SessionPanel`, `ScramblePanel`, `HeatMapTool`, `fullBackup`, `TrainingPage`,
`SessionSetupDialog`, `SessionSettingsDialog`, `MergeSessionsDialog` and
`SplitSessionDialog`, 83 focused Chromium Playwright cases across
`e2e/experimental-ui.spec.ts` (2), `e2e/analytics.spec.ts`, `e2e/tools.spec.ts`,
`e2e/settings-redesign.spec.ts` and `e2e/session-management.spec.ts`, normal
production `npm run build` and `git diff --check`. Firefox, WebKit, the full
suites, offline PWA and live Drive were not run.

## Optional Timer page type-to-comment modal — 2026-12-27 (0.09.261227:6)

Added **Settings → Timer → Type to comment** (`timerTypeToComment`, off by
default; disabled while **Add solves by** is **Typing**). When enabled on an
idle Timer page with at least one solve (and Confirm Time closed), typing any
non-space printable character synchronously opens a floating comment modal
(`QuickCommentDialog`) for the latest solve without dropping the first key.
Pressing Enter saves and closes without leaving a focus highlight; Shift+Enter
inserts a newline; clicking outside the modal (ignoring drags started inside) or
pressing Escape flushes and dismisses it; failed writes keep the modal open with
the draft intact and a Retry action. Palm-stop protection still ignores keys for
500 ms after a solve stops, and `idleSinceRef` now starts at `-Infinity` so
typing works immediately after a fresh page load. Settings schema v31 adds
`timerTypeToComment` with frozen fixture `settings-v31.json`, migration and
[safety review](tests/fixtures/storage/README.md).

**Verification** — `npm run typecheck`, `npm run lint` (22 existing warnings),
`npm run check:data` (320 tests), 83 focused Vitest cases (`QuickCommentDialog`,
`SettingsDialog`, `fullBackup`, `SolveHistory`, `SolveDetailsDialog`,
`ConfirmTimeTool`, `version`), 40 focused Chromium Playwright cases across
`e2e/quick-comment.spec.ts` (3), `e2e/tools.spec.ts` (18),
`e2e/cstimer-solves.spec.ts` (10) and `e2e/typed-entry.spec.ts` (9), normal
production `npm run build` and `git diff --check`. Firefox, WebKit and the full
suites were not run.

## Quiet startup checking without the recovery card — 2026-12-27 (0.09.261227:5)

`Bootstrap` and `SingleTabGate` no longer display the `"Opening CubeLab"` /
`"Checking for an interrupted replacement before opening your data."` card
during normal startup when `StartupShell` is absent (first launch, onboarding,
site reset, or Training/Analytics reloads). Instead they hold a quiet themed
background matching `index.html`'s pre-paint theme and only reveal a neutral
`"Loading your saved data…"` line if startup stalls past 600 ms. All tab-lock,
IndexedDB, replacement-recovery, and `RecoveryCenter` gates remain unchanged.
`App` also syncs `sessionStorage`'s `cubelab:view:v1` back to `'timer'` when a
reload from Analytics falls back to Timer without an active Training session,
so subsequent reloads use `StartupShell`. No schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (22 existing warnings),
focused Vitest cases (`bootstrap`, `SingleTabGate`, `StartupShell`,
`startupShell`, `startupDataSafety`, `RecoveryCenter`, `version`), 13 Chromium
Playwright cases in `e2e/single-tab.spec.ts` and `e2e/storage-safety.spec.ts`,
1 staged-replacement Playwright case in `e2e/session-management.spec.ts`, the
normal production `npm run build` and `git diff --check`. Firefox, WebKit and
the full suites were not run.

## Automatic Drive OAuth redirect on launch in Firefox Android PWA — 2026-12-27 (0.09.261227:4)

In Firefox for Android installed PWAs, when a remembered Google Drive sign-in
has expired on page load, CubeLab now automatically redirects once to Google's
OAuth 2.0 sign-in page (`intent: 'renew'`, offer-free) under the same
`maySignInNow()` and `SIGN_IN_LOCK` guards as desktop. A tab-only
`sessionStorage` attempt guard (`cubelab:drive-auto-redirect-attempted:v1`,
cleared on successful sign-in, disconnect, or site reset; failing closed when
`sessionStorage` is unavailable) prevents redirect loops after Back, Cancel, or
account-mismatch returns and falls back to the manual **Sign in / Dismiss**
banner (including on bfcache `pageshow` restores). No schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (22 existing warnings),
124 focused Vitest cases (`driveRedirect`, `driveSignIn`, `driveTransport`,
`DriveRestore`, `siteReset`, `version`), 7 Chromium Playwright cases in
`e2e/drive-sign-in.spec.ts` (including Firefox Android PWA auto-redirect on
launch and non-looping fallback after a cancelled redirect), the normal
production `npm run build` and `git diff --check`. Firefox, WebKit, live Google
OAuth and the full suites were not run.

## Firefox Android PWA system bars and Drive OAuth redirect — 2026-12-27 (0.09.261227:3)

The web app manifest now omits `theme_color` (`theme_color: undefined` in
`vite.config.ts`) so installed Firefox for Android PWAs follow the OS/browser
light or dark system bars instead of locking the status and navigation bars
white; Chrome and Safari continue using the dynamic `<meta name="theme-color">`
tag. In Firefox for Android installed PWAs, Google Drive sign-in now skips
automatic pop-ups (avoiding the `"Allow this site to open?"` prompt) and uses a
full-page OAuth 2.0 `response_type=token` redirect with single-use `state`
validation, immediate hash stripping, `permissionId` verification and intent
resumption across renewals, Settings/Onboarding connections and Back up now.
Desktop browsers, Chrome/Safari and regular Firefox tabs keep the existing GIS
popup flow. No schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (22 existing warnings),
149 focused Vitest cases (`driveRedirect`, `driveSignIn`, `driveTransport`,
`DriveRestore`, `fullBackupDrive`, `Onboarding`, `siteReset`, `version`),
6 Chromium Playwright cases in `e2e/drive-sign-in.spec.ts` (including the
Firefox Android PWA redirect flow), the Chromium offline installed-app case in
`e2e/timer.spec.ts`, the normal production `npm run build` and `git diff --check`.
Firefox, WebKit, live Google OAuth and the full suites were not run.

## No focus highlight after Enter closes solve comments — 2026-12-27 (0.09.261227:2)

Pressing Enter in the comment box of the anchored solve menu, one-line solve
card or csTimer solve dialog now closes without restoring focus to the solve
button, so no `:focus-visible` ring stays highlighted on the row and a follow-up
Enter does not reopen the menu. Pressing Escape or closing the dialog with its
buttons still restores focus. No schema changed.

**Verification** — `npm run typecheck`, `npm run lint` (22 existing warnings),
25 focused Vitest cases (`SolveHistory`, `SolveDetailsDialog`, `version`),
10 focused Chromium Playwright cases (`cstimer-solves`), the normal production
`npm run build` and `git diff --check`. Firefox, WebKit and the full suites
were not run.

## Type-to-comment and Enter-to-close in solve menus — 2026-12-27 (0.09.261227:1)

Clicking a solve time to open the anchored solve menu, one-line solve card or
csTimer solve dialog now lets typing focus the comment box immediately (opening
the comment editor in the detailed menu without dropping the first key). Pressing
Enter saves the comment and closes the menu or dialog, while Shift+Enter still
inserts a newline and a failed save keeps the menu open with the draft intact.
Typed time entry no longer pulls digits away from an open solve menu. No schema
changed.

**Verification** — `npm run typecheck`, `npm run lint` (22 existing warnings),
35 focused Vitest cases (`SolveHistory`, `SolveDetailsDialog`, `ConfirmTimeTool`,
`version`), 39 focused Chromium Playwright cases (`cstimer-solves`, `tools`,
`typed-entry`, plus the solve-menu and pending-replacement comment cases in
`timer`), the normal production `npm run build` and `git diff --check`. Firefox,
WebKit and the full suites were not run.

## Zoomed event menus and Sessions filter height — 2026-12-25 (0.09.261225:3)

Grouped event menus now count the interface zoom when choosing the paged
layout, so a zoomed dialog's menu opens at its trigger. On short windows the
Sessions filter matches the height of the other Analytics filters.

**Verification** — Typecheck, lint (existing warnings), 68 focused Vitest
cases, the Chromium analytics, analytics layout and session management specs,
the production build and diff checks. Firefox, WebKit and the full suite were
not run.

## Analytics custom range placement — 2026-12-25 (0.09.261225:2)

The custom date range button sits directly beside the Date range menu at the
same height. On phones it fills the filter row.

**Verification** — Typecheck, lint (existing warnings), 30 focused Vitest
cases, the Chromium analytics layout and analytics specs, the production
build and diff checks. The event-menu count test now expects 62 labels after
UFO's removal.
Firefox, WebKit and the full suite were not run.

## UFO retired — 2026-12-25 (0.09.261225:1)

The picker now lists 60 events and MISC. The startup migration moves UFO
sessions and their solves to MISC in one revision-checked save. Native and
csTimer imports use MISC. Complete backups verify the original digest before
converting UFO event fields. Source codes, solve history, Training and
recovery archives are preserved. No format changes. A failed migration
can retry on startup. A rollback cannot reconstruct the original event
for local solves from MISC alone. Keep the original backup for that case.

**Verification** — Typecheck, lint (22 existing warnings), 223 focused
Vitest cases, two version checks, 318 data checks, 17 Chromium cases with
four workers, the production build and diff checks passed. Coverage includes
the frozen v8 UFO fixture, failed save and retry, picker and reload, native
and csTimer import, multi-tab use and mock Drive. The focused patch checks
omit the full browser matrix and live Drive.

## 43 additional timer events — 2026-12-25 (0.09.261225:0)

[Practice events](README.md#practice-events) follow the original 18 in
event pickers. The six relays save a single result with numbered legs.
Draw Scramble follows the selected leg and draws big cube nets up to 25×25.
Kilominx and Diamond use cubing.js. Other new single puzzles use local
practice generators. The negative cube, 1×1×1, 1×1×2, LOL and Derrick Eide
are novelty events.

**Compatibility review** — Existing session v8 event and scramble strings
carry the new values. No settings, Training, native or complete backup
format changes. No new persistent size field or Sub-X defaults. Startup uses
the existing revision-checked migration for unedited MISC sessions with one
explicit supported csTimer code. A failed write leaves the previous data
active. Recovery and archive selection are unchanged. The new frozen v8
fixture covers storage, native backup and complete snapshots with Training.
Older clients may save new IDs as MISC or reject a complete snapshot.
Keep a backup and use the current build to restore these sessions.

**Verification** — Typecheck, lint (22 existing warnings), `npm run check:data`
(318), the normal production build and `git diff --check` passed. Focused
Chromium coverage included saving, penalties and reload for all 61 events,
plus import, replacement, offline use and mock backup. Two waits needed
adjustment and both cases passed on rerun. The release check passed all
1,975 Vitest cases, then stopped during Playwright after 73 passes and
six failures in event menus and automatic height. After fixes, 18 focused
Chromium checks passed, including all six. The final picker changes passed
46 focused Vitest cases and 11 checks each in Firefox and Chromium.
WebKit could not launch with the installed system libraries. The full
browser matrix, physical puzzle validation and live Drive remain unverified.

## Recover FTO sessions from csTimer MISC imports — 2026-12-25 (included in 0.09.261225:0)

Startup now recognizes `fto` and `ftoso` together in a MISC practice session,
including older solves that saved the type without `scrTypeSource`. Every
solve must identify FTO. Event edits, local solves and conflicting or
unavailable types still prevent conversion. The existing revision-checked
write preserves the history and enables the built-in FTO scrambler and Draw
Scramble on the first load. No schema changed.

**Verification** — The new Vitest regression failed before the fix. Passed
`npm run typecheck`, `npm run lint` (22 existing warnings), `npm run check:data`
(317), `npm run build` and `git diff --check`. Focused `npm test --` passed
120 tests across csTimerMigration, csTimerImport, events, scramble, ftoNet,
ToolPanel, repository/multiTab and repository/repository. The patch also
passed `npm test -- src/lib/version.test.ts`. Headless Chromium
with four workers passed the three existing FTO timer and 2D checks before
the change. Afterward ten checks passed across cstimer-migration, single-tab,
the two timer csTimer imports and 3D non-cube drawing. The new browser case
checks a fresh FTO scramble, its 72-sticker net and saved history across reload.
Skipped the full suites and other engines for this focused startup fix.
Used synthetic histories only. No live Drive validation.

## Centered time without the timer footer — 2026-12-25 (0.08.261225:5)

Owner request: with **Show timer footer** off, the time and its averages are now
centered in the timer area as one group (separate and merged layouts, and phones).
They sat about 40 px low on a desktop. Typed entry keeps its box on the digits. With the
footer shown, and in the csTimer layout's fixed clock position, nothing moves. No
schema changed.

**Verification:** `npm run typecheck`, `npm run lint` and `npm run build` passed.
Headless Chromium passed `timer-footer` (eight new centering cases), `timer-averages`
and `typed-entry`. Not checked: Firefox, WebKit, the full suites.

## Total time in the Statistics heading — 2026-12-25 (0.08.261225:4)

Owner request: the total time wrapped onto a second line and made the Solves heading
taller. It now sits at the right of the Statistics heading (`Total 43.60 h`), in line
with the Solves mean, in every layout and on phones. Solves keeps `7,860 / 7,912` on
one line. The csTimer Solves table no longer repeats the time. It is hidden while
statistics columns are being reordered. No schema changed.

**Verification:** `npm run typecheck`, `npm run lint`, `npm run build` and 405 component
tests passed. Headless Chromium passed `timer-footer` (now checks both heading
heights), `session-management`, `competition`, `sidebar-resizable`, `cstimer-solves`,
`cstimer-layout` and `phone-layout`. In `statistics`, the two cases listed below as
already failing still fail. Not checked: Firefox, WebKit, the full suites.

## Timer footer setting and totals in the Solves heading — 2026-12-25 (0.08.261225:3)

Owner requests:

- **Settings → Appearance → Show timer footer** (on by default). Off removes the
  version below the timer in every layout and on phones and gives the timer that
  space. In the csTimer layout the clock already filled the window, so tool panels
  and the Times handle reach the bottom edge instead. Training is unchanged.
- The session totals (`7,860 / 7,912 · 43.61 h`) moved from the footer to the Solves
  heading, in place of its plain count. Their two switches still apply. The csTimer
  Solves table adds the total time to the summary it already had.

Settings schema v30 adds the footer choice; the
[safety review](tests/fixtures/storage/README.md) covers migration, backups and
downgrading.

**Verification:** `npm run typecheck`, `npm run lint`, `npm run check:data` (317) and
`npm run build` passed, and 405 component tests. Headless Chromium passed
`timer-footer`, `cstimer-layout`, `cstimer-solves`, `timer-response`, `time-trend`,
`session-management`, `phone-layout`, `typed-entry`, `accessibility`,
`timer-averages` and `tools`. Three cases in `statistics` (csTimer table across
reloads, mobile reordering) and `timer` (scramble Retry) fail on the previous commit
too. Not checked: Firefox, WebKit, the full suites.

## One-page Training Hub on desktop — 2026-12-25 (0.08.261225:2)

Owner request, from an approved mockup: the standard desktop Training Hub fits the
window. Setup, category statistics and Practice activity stack in a left column;
Recent sessions is a table on the right and the only part that scrolls. It lists 20
sessions at a time with **Show more** (was 5). Below about 660 px of window height
the whole Hub scrolls. The csTimer layout and phones keep their previous Hub, by owner
decision for csTimer. The loading skeleton matches. No schema changed.

**Verification:** `npm run typecheck`, `npm run lint` (22 existing warnings) and
`npm run build` passed, and 17 tests in the affected Vitest files. Headless Chromium
passed `training-hub`, `phone-layout`, `cstimer-layout` and `training-backup`,
including a new one-page case at 960, 1280, 1440 and 1920 px. In `training` and
`training-integrated`, two cases fail on the previous commit too (storage-conflict
notice, 320 px Algorithms chart height). Two failed intermittently: archive
filters (also on the previous commit) and integrated history (4 of 5 attempts
recorded; not reproduced on the previous commit in 6 runs). Dark theme and 125% zoom
were inspected. Not checked: Firefox, WebKit, the full suites.

## View solves button removed from Analytics — 2026-12-25 (0.08.261225:1)

Owner request: the Analytics heading no longer has a **View solves** button. The
solve list still opens from a histogram bar in Solve time distribution. The loading
skeleton shows one heading button to match. No schema changed.

**Verification:** `npm run typecheck`, `npm run lint` and `npm run build` passed, and
32 tests in the two affected Vitest files. Headless Chromium passed `analytics` (23).
Not checked: Firefox, WebKit, the full suites.

## Tool panels stay where they are dropped — 2026-12-23 (0.08.261223:6)

Owner request: remove the snapping. Panels released over the timer, or saved
there, no longer move to its nearest clear side; they are only kept inside the
timer area. The stored `keepPosition` field is no longer written but still
accepted in saved layouts and backups. No schema changed.

**Verification:** `npm run typecheck`, `npm run lint` and `npm run build` passed, and
43 tests in the three affected Vitest files. Headless Chromium passed
`draw-scramble`, `tools`, `timer-stability` and `cstimer-layout` (64). Not checked:
Firefox, WebKit, the full suites.

## Google's window only at page load — 2026-12-23 (0.08.261223:5)

Owner request: Google's sign-in window must not open while the page is idle, only on
a reload. It now opens by itself only within 30 seconds of a page load, before any
input, and never when returning to the tab or when a sign-in runs out while the page
stays open. The header's attention indicator remains for those cases.

**Verification:** `npm run typecheck`, `npm run lint` and `npm run build` passed, and
132 tests in the six affected Vitest files. Headless Chromium passed `drive-sign-in`,
`full-backup` and `legal` (20). Not checked: a live Google account, Firefox, WebKit,
the full suites.

## Panel sizes for each session and layout — 2026-12-23 (0.08.261223:4)

Owner request: the Scramble height is saved for each session in each Timer
layout, and the csTimer Times width for each session. Sizes live in the
device-local `cubelab:panel-sizes:v1` (`src/lib/panelSizes.ts`, newest 500
entries). The older shared sizes are only read, as the starting size of a session
without its own. Training keeps its own single width and height. No settings,
session or backup schema changed.

**Verification:** `npm run typecheck`, `npm run lint` and `npm run build` passed. The
full Vitest run passed 1,960 of 1,962 tests; the two others, a wrong expectation in
a new test and a `pllIdentity` timeout under load, passed when rerun. Headless
Chromium ran `cstimer-layout` and `cstimer-solves`; one case still expected the
shared height, was updated and passed. Not checked: Firefox, WebKit, the full
browser suite.

## One ao5/ao12 style for every layout — 2026-12-23 (0.08.261223:3)

Owner request: the separate and merged layouts and phones now draw ao5 and ao12
like the csTimer layout, in two large right-aligned accent rows. Settings → Timer
→ **ao5/ao12 style** switches every layout, csTimer included, to the previous
one small line. The rows shrink to fit the stage and sit side by side when it is
too short for two. Settings schema v29 adds the choice; the
[safety review](tests/fixtures/storage/README.md) covers migration, backups and
downgrading.

**Verification:** `npm run typecheck`, `npm run lint`, `npm run build`, all 1,953
Vitest tests and `npm run check:data` (315) passed. Headless Chromium ran
`timer-averages`, `typed-entry`, `cstimer-layout`, `timer-stability`,
`responsive-timer`, `phone-layout`, `settings-redesign`, `full-backup`,
`accessibility`, `timer` and `storage-safety`. Two cases timed out waiting for a
scramble (25-solve backup, mobile 3×3 FM) and passed alone. Both styles were viewed
on desktop and a portrait phone, and the two rows also in short windows, typed
entry and a landscape phone. Not checked: Firefox, WebKit, the full browser suite.

## Steps for allowing pop-ups — 2026-12-23 (0.08.261223:2)

The row for a blocked Google window has a **How?** button. It opens the steps for
allowing pop-ups in the browser in use (`src/lib/popupHelp.ts`), or general steps
for a browser without known ones, including Firefox for Android.

**Verification:** `npm run typecheck`, `npm run lint` and `popupHelp.test.ts` (11)
passed; `drive-sign-in` (5) passed in Chromium and Firefox. The open steps were
viewed in the separate, csTimer, phone and phone-landscape layouts. Not checked:
the steps against each real browser's own menus; the full suites.

## Faster Drive backups and automatic Google sign-in — 2026-12-23 (0.08.261223:1)

Owner request: faster Google Drive backup and restore, and Google's window
opening by itself when the sign-in has run out.

- **Backup:** "Backup saved" needs 2 Drive requests instead of 7. Google's SHA-256
  checksum verifies the upload; a missing or different one falls back to the
  download. Cleanup runs after the save is reported and cannot undo it. Sealing,
  opening and comparing convert the history to text less often and pause between
  stages. The backup format is unchanged (v1); a complete backup sealed by the
  previous build is a new frozen fixture.
- **Sign-in:** a network or Google error, or a reload during the check, no longer
  discards a valid sign-in. An expired one opens Google's window once, under
  `src/lib/driveSignIn.ts`, or shows a **Sign in** row when the browser blocks it.
- **Fixed:** a failed upload or a reload during a backup stopped the
  every-25/100 backups; a second tab could reuse an outdated prepared backup;
  **Discard** was missing after a mismatched upload until a reload.

**Verification (2026-12-23, Arch Linux, Node 26)**, while other programs kept the
load between 30 and 45:

- `npm run typecheck`, `npm run lint` (one new `set-state-in-effect` warning),
  `npm run check:data` (313 tests) and `npm run build` passed. In the full Vitest run,
  1,934 of 1,939 tests passed; the other five timed out under that load. All five
  passed on rerun, two Training asset/PLL tests only with a longer time limit.
- Headless Chromium: `drive-sign-in`, `full-backup`, `site-reset`, `legal` and
  `onboarding`. The 25-solve case failed once waiting for a scramble and passed
  alone. `drive-sign-in` also passed in Firefox. The row was viewed in the
  separate, csTimer, phone and phone-landscape layouts.
- 20,000 synthetic solves, old and new build alternating in Chromium under the
  same load, medians: local work per backup 2.8 s to 1.8 s, longest freeze 2.0 s
  to 0.6 s, opening a backup 0.77 s to 0.64 s.
- Not checked: a live Google account, including whether Google returns the
  checksum for these files; WebKit; the full browser suite.

## Averages below the time and a hidden running time — 2026-12-22 (0.08.261222:8)

Owner request: the default layout seemed to have no ao5/ao12 below the timer.
They were on, but drawn at 10 px in the footer. The separate and merged layouts
and phones now draw them directly below the digits; the csTimer layout is
unchanged. Both switches already default to on for every layout, and a saved
choice is kept.

**Running timer display** is now **Timer update is:** and gains **None**, which
shows only "Solve" during a solve, in Timer and Training. Welcome setup has both
changes. Settings schema v28 adds the value; the
[safety review](tests/fixtures/storage/README.md) covers migration, backups and
downgrading.

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck`, `npm run lint` (21 existing warnings), `npm run build`, all
  1,821 Vitest tests and `npm run check:data` passed.
- Headless Chromium ran `timer`, `tools`, `phone-layout`, `draw-scramble`,
  `responsive-timer`, `session-management`, `timer-response`,
  `timer-stability`, `cstimer-layout`, `training-hub`, `training`,
  `accessibility`, `onboarding`, `statistics`, `sidebar-resizable`,
  `timer-averages`, `typed-entry`, `solve-delta`, `settings-redesign`,
  `cross-tab-timing`, `full-backup`, `single-tab` and `storage-safety` while
  other programs kept the machine at a load above 40. Three cases still fail,
  all recorded earlier as failing before this release: the two phone-width
  `statistics` cases and Training's `storage conflicts preserve external
  bytes…`. Six others (4×4, 4×4 BLD and FM recording, the csTimer tools panel,
  the failed rollback and Training's accessibility pass) failed once under that
  load and passed on rerun.
- The averages, typed entry and **None** cases also passed in Firefox. The
  separate, merged, csTimer and phone layouts were viewed in screenshots,
  including seven-segment digits. WebKit, the full browser suite and live Drive
  did not run.

## Comments in Confirm Time — 2026-12-22 (0.08.261222:7)

Owner request: Confirm Time gets a comment box for the latest solve, and typing
while it is open goes there. Enter or Escape saves and leaves the box; Space
still starts the timer. Typed time entry never moves focus to it.

Also fixed: every comment autosave disabled the open tool's controls for one
frame, which looked like a flash in Confirm Time, Time Trend and Heat Map. The
tools now lock only while a solve is missing or extra, so comment and penalty
edits update them in place. No schema or stored value changed.

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck`, `npm run lint` (warnings only), `npm run build`, all 1,817
  Vitest tests and `npm run check:data` passed.
- The flash was reproduced on the previous code by recording attribute changes
  while typing, then covered by a regression in `tools`.
- Headless Chromium ran `tools`, `timer`, `typed-entry`, `time-trend`,
  `single-tab`, `phone-layout`, `timer-response`, `cstimer-solves`,
  `cstimer-layout`, `accessibility`, `draw-scramble`, `responsive-timer` and
  `timer-stability`. One case each in `cstimer-solves` and `cstimer-layout`
  failed once under parallel load and passed on every rerun. The three new cases
  also passed in Firefox. `Confirm Time buttons fill the panel` fails in Firefox
  the same way on the previous release, when the resize gesture ends. WebKit, the
  full browser suite and live Drive did not run.

## Whole scrambles at automatic height — 2026-12-22 (0.08.261222:6)

Owner request: in the csTimer layout, 7×7, Megaminx and other long scrambles now
shrink to fit at automatic height too, and that height stops above the Times
column. Short scrambles keep their size. Megaminx moves no longer split across
lines (`D--` in Chromium, also `D++` in Firefox) in the Scramble panel, solve
details, the Averages and Pace solve card or Analytics solve details; the text
itself is unchanged. No schema or stored value changed.

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck`, `npm run lint` (warnings only) and `npm run build` passed,
  with the affected Vitest files.
- Headless Chromium ran `cstimer-layout`, `training-hub`, `accessibility`,
  `phone-layout`, `analytics`, `timer-response` and `timer-stability`, all
  passing. The five resize and fit cases also passed in Firefox.
- The `cstimer-solves` 320 px case, recorded as failing in earlier entries, was
  out of date. It now checks that phones keep the detailed list when the csTimer
  table is chosen, then that desktop shows that table. The whole spec passes in
  Chromium.
- Automatic height was measured for 2×2, 3×3, 7×7, Megaminx and MBLD at 1440 and
  1920 px, with and without reduced motion. WebKit, the full suites and live
  Drive did not run.

## Fitted scrambles in the csTimer layout — 2026-12-22 (0.08.261222:5)

Owner request: a resized csTimer Scramble panel, and active Training's Setup
panel, now fit the whole scramble like the normal layouts. Once the text reaches
below the button square it also moves clear of the Times column, which used to
cover its left edge. Text stops shrinking at 12 px, so the shortest panels still
scroll. No schema or stored value changed.

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck`, `npm run lint` (warnings only) and `npm run build`
  passed. Seven affected Vitest files passed.
- Headless Chromium ran `cstimer-layout`, `cstimer-solves`, `training-hub` and
  `accessibility`: 30 passed. `compact rows stay windowed and editable at 320px`
  fails the same way on the previous release: it expects the csTimer table on a
  phone, where the app shows the detailed list. The four resize cases also passed
  in Firefox.
- 2×2, 3×3, 7×7, Megaminx and MBLD were measured at 1280, 1440 and 1920 px, and
  Training was viewed in light and dark. WebKit, the full suites and live Drive
  did not run.

## Resizable Scramble panel in the normal layouts — 2026-12-22 (0.08.261222:4)

Owner request: the separate and merged desktop layouts get the csTimer layout's
hover-revealed Scramble height handle. The timer takes the remaining space.
Enlarged text is capped so the whole scramble fits; at the
58 px minimum, long scrambles still scroll at 12 px. Both layouts share
`cubelab:scramble-height:v1`, which is device-local and excluded from backups, so
no schema changed. Phones and Training's normal Setup panel are unchanged.

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck` and `npm run build` passed, and `npm run lint` reported
  only warnings. Seven affected Vitest files passed.
- Headless Chromium ran `cstimer-layout`, `timer`, `timer-stability`,
  `timer-response`, `responsive-timer`, `accessibility`, `draw-scramble`,
  `tools`, `typed-entry`, `phone-layout` and `sidebar-resizable`. The new
  Separate and Merged resize cases also passed in Firefox. `scramble Retry starts
  a fresh worker` fails the same way on the unmodified previous release, and the
  withheld-animation-frames pointer hold failed once and passed on every rerun.
- 2×2, 3×3, 7×7, Megaminx and MBLD scrambles were measured at 1280, 1440 and
  1920 px, and light, dark, typed entry and an open tool were viewed. WebKit, the
  full suites and live Drive did not run.

## Sortable Daily Statistics columns — 2026-12-22 (0.08.261222:3)

Owner request: Day, Solves, Best and Mean headings sort the table, and a second
click reverses it. Solves sorts by valid solves, then total attempts. Remaining
ties go newest first, and DNF-only days stay last under Best and Mean. The
choice is not stored, so there is no settings schema change.

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck` and `npm run build` passed, and `npm run lint` reported
  only warnings. `SessionTools.test.tsx` passed (10).
- Headless Chromium ran `cstimer-layout`, `tools` and `accessibility`, all
  passing. Every sort was viewed at the default and minimum panel sizes in light
  and dark. Firefox, WebKit, the full suites and live Drive did not run.

## Daily Statistics and Heat Map as separate tools — 2026-12-22 (0.08.261222:2)

Owner request: Daily Stats is split up. **Heat Map** is its own tool, the
cross-session Table (day/week/month/year) is removed, and the former Times view is
now **Daily Statistics**, whose Solves column shows valid/total. A saved Daily
Stats panel opens Daily Statistics. There are now eight tools, so up to eight
panels. The new `heatMap` tool ID has a
[safety review](tests/fixtures/storage/README.md).

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck`, `npm run check:data` and `npm run build` passed.
  `npm run lint` reported existing warnings only. Eight affected Vitest files
  passed (72).
- Headless Chromium ran `tools`, `cstimer-layout`, `draw-scramble`,
  `timer-response` and `accessibility`: 49 passed, and one ambiguous
  `Statistics` menu selector was corrected and passed on rerun.
- Both tools were viewed at 180×200, 260×260 and 400×350 in light and dark. At
  180 px, hour-long times on multi-year dates scroll sideways. Firefox, WebKit,
  the full suites and live Drive did not run.

## Averages and Pace Solves panels — 2026-12-22 (0.08.261222:1)

Owner request: optional one-line Solves panels without scrambles or ages in the
rows. **Settings → Statistics → Solves panel → Panel style** now offers Detailed
list (still the default), Averages, Pace and the csTimer table, which replaces
the former csTimer checkbox; a saved csTimer choice is kept. Settings schema
**v27** adds `solvesView`. The safety review and `settings-v27.json` are in
`tests/fixtures/storage/`. Phones keep the detailed list.

**Verification (2026-12-22, Arch Linux, Node 26)**

- `npm run typecheck`, `npm run check:data`, a mock-Drive `npm run build` and
  all Vitest tests passed (1808 in 153 files). `npm run lint` reported 21
  existing warnings.
- Headless Chromium ran `cstimer-solves`, `cstimer-layout`, `settings-redesign`,
  `accessibility`, `phone-layout`, `competition`, `sidebar-resizable`,
  `full-backup`, `statistics`, `session-management`, `solve-delta`,
  `timer-response` and `storage-safety`. Three phone-width cases fail: `compact
  rows stay windowed and editable at 320px` (recorded as failing below), and in
  `statistics` `csTimer table shares metric choices with cards across reloads`
  and `reordering from Analytics opens the actual Timer panel with no solves on
  mobile`, which fail the same way on `84458e4`. `automatic backup stays off
  until 25 solves` failed once while other suites ran and passed on rerun.
- Both panels were viewed with synthetic solves in light or dark, in the
  separate, merged and csTimer layouts, with hour-long times and in a
  competition session. Firefox, WebKit and live Drive did not run.

## Daily Stats table and heat map — 2026-12-21 (0.08.261221:28)

The existing Timer tool now compares sessions by day, week, month or year
and shows a filterable activity heat map. Times keeps the daily best and
mean. Controls are local to the open panel. Saved data formats are unchanged.

**Verification** on Node 26 and headless Chromium with four workers

- `npm run typecheck`, `npm run check:data` (309), `npm run build` and
  `git diff --check` passed. `npm run lint` reported 21 existing warnings.
- `npm test --` passed 61 tests across dailyStats, DailyStatistics,
  SessionTools, ToolPanel, useToolPanels, usePostPaintValue and toolPanelLayout.
- `npm run test:e2e` covered tools, cstimer-layout, timer-response and
  accessibility. Thirty passed initially. The new row selector matched both
  “here” and “elsewhere”. The corrected Daily Stats case passed with added
  checks for session switching and live solve counts. Inspected 180×200,
  220×250 and 385×350 panels with synthetic data. Full suites, other engines
  and live Drive were outside this tool update.

## Separate backup-after-PB switches — 2026-12-21 (0.08.261221:27)

Owner request: the one **Back up after a PB** switch is now three, for single,
ao5 and ao12, in Settings → Data & backups and the setup Backup step. All are on
by default. A choice saved with the old switch applies to all three, so a saved
off stays off. Switching one kind off forgets only that kind's waiting PB. The
device-local record is now payload v2; see the
[safety review](tests/fixtures/storage/README.md).

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck`,
`npm run check:data` (309) and `npm run build` passed; `npm run lint` reported no
errors. The six affected Vitest files passed (88). On Chromium with four workers,
the `full-backup`, `onboarding`, `settings-redesign` and `accessibility` specs
passed (29). Settings was viewed at 1280 and 320 px. Uploads used the mock Drive;
no live Google account, Firefox, WebKit, full Vitest or full browser suite ran.

## Floating tool resize handles — 2026-12-21 (0.08.261221:26)

Each Timer tool's handle faces the middle of the stage. Dragging the panel
across the midpoint switches corners. A resize keeps the same handle and
opposite bottom anchor until release. Training and saved layout formats are
unchanged.

**Verification (2026-12-21, Node 26, headless Chromium, four workers)**

- `npm test --` for toolPanelLayout, ToolPanel, useToolPanels and TimerStage
  passed (63). `npm run typecheck`, `npm run check:data` (309), `npm run build`
  and `git diff --check` passed. `npm run lint` reported 21 existing warnings.
- The focused Playwright run covered tools, draw-scramble, timer-stability,
  both csTimer Tools cases and Training Last Result drag/resize. Of 47 cases,
  46 passed initially. Header spacing let the 2D switch intercept a csTimer
  drag. After adjusting the header margin, all nine affected cases passed,
  including that drag. Full suites and live Drive were outside this UI patch.

## Multiple floating tools — 2026-12-21 (0.08.261221:25)

Each press of the Timer wrench or csTimer **Tools** adds a panel. New panels
start at bottom right, bottom left, then in rows above. Each has its own
**×**, Function menu and saved position. One panel per tool keeps the 3D
player and metronome independent of other panels. Complete Drive backups keep
the first panel as before. Extra panels use numbered local keys with the same
value formats. Crowded panels can overlap. Click or focus one to raise it.

**Verification (2026-12-21, Node 26, headless, four browser workers):**

- `npm run typecheck`, `npm run build`, `npm run check:data` (309) and
  `git diff --check` passed. `npm run lint` reported 21 warnings, no errors.
  Project skill frontmatter, source paths and document links were checked.
- `npm test --` passed for useToolPanels, toolPanelLayout, ToolPanel,
  ScramblePanel, CsTimerDock, StartupShell and presentationBackup (68).
  A second selection covered useToolPanels, ToolPanel, CsTimerDock, TimerStage,
  TimesWidthHandle, ConfirmTimeTool, MetronomeTool, SessionTools, TimeTrend,
  fullBackup and siteReset (126). The final hook check passed (4).
- `npm run test:e2e` on Chromium covered tools, draw-scramble, time-trend,
  csTimer layout, timer stability and accessibility. The layout test's
  offscreen Merged option also failed on the original commit. The test now
  confirms leaving Training, centers the control and checks the resulting
  layout. The final focused Chromium pass (47) included the tool and chart
  suites, csTimer tools, timer stability, fullscreen, focus and merged layout.
  After adjusting stacking, all four new panel cases passed again in Chromium
  and Firefox. Inspected widths from 320 to 1440 px. The full browser matrix,
  full Vitest suite and live Drive were outside this focused UI change.

## Backup after a PB on by default — 2026-12-21 (0.08.261221:24)

Owner request: **Back up after a PB** is on by default. It applies to everyone
who has not used the switch; a saved off choice stays off, and an unreadable
record reads as off. Nothing uploads until Google Drive is connected. The switch
is also in the setup Backup step, so choosing **Off** for the solve count there
does not hide it.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` and
`npm run build` passed; `npm run lint` reported no errors; all Vitest tests
passed (1786 in 150 files). On Chromium with four workers, the six specs that use
mock Drive ran (66): 64 passed. The other two needed test changes and then passed
with their whole files, `onboarding` and `accessibility` (25): a full-backup case whose random second
solve was now a PB, and `average-trimming`, which still expected PB details on
hover instead of on click (changed in 0.08.261221:3). No live Google account,
Firefox, WebKit or full browser suite ran.

## Backup after a PB — 2026-12-21 (0.08.261221:23)

Owner request: back up to Google Drive automatically after a PB single, ao5 or
ao12. Settings → Data & backups has a **Back up after a PB** switch, off by
default and separate from the 25/100-solve schedule. A PB is judged per event
across all sessions; the first mark only sets a baseline. A PB stays due until a
verified upload contains it. It has its own device-local record, so no existing
storage or backup format changed; see the
[safety review](tests/fixtures/storage/README.md).

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` and
`npm run build` passed; `npm run lint` reported no errors. The full Vitest run
passed except four cases in the new test file that passed an invalid trimming
fixture; after that test-only fix, the six affected files passed (65). On Chromium with
four workers, the `full-backup`, `settings-redesign` and `accessibility` specs
passed (16). The switch was viewed at 1280, 390 and 320 px. Uploads used the mock
Drive; no live Google account, Firefox, WebKit or full browser suite ran.

## Three-button Confirm Time — 2026-12-21 (0.08.261221:22)

Owner request: Confirm Time has only **OK**, **+2** and **DNF**, large and sized
to the panel. The buttons stack in tall panels and sit side by side in wide or
minimum-size ones, and their labels scale. The time, date, comment, scramble,
copy and delete controls left this tool; the solve menu still has them. With no
solves, or while timing, the buttons are disabled. The minimum size is the shared
150 × 170 again.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors; all Vitest tests passed (1777 in 149 files).
On Chromium with four workers, the `tools` and `accessibility` specs passed (14);
after a final label-size tweak, three `tools` cases were rerun and passed. Viewed
in light from 150 × 170 to 430 × 200 and at 390 px. Firefox, WebKit and the full
browser suite did not run.

## Collapsed Danger Zone — 2026-12-21 (0.08.261221:21)

Owner request: Settings → Data & backups hides **Reset All Solve Data**,
**Delete All Sessions** and **Reset All Site Data** in a **Danger Zone** dropdown
that starts closed. Choosing one of them in Settings search opens it. The
hold-to-confirm dialogs are unchanged.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck`,
`npm run lint` and `npm run build` passed; `SettingsDialog.test.tsx` passed (30).
On Chromium with four workers, the `settings-redesign`, `site-reset`,
`session-management` and `accessibility` specs passed (47). Viewed open and closed
at 1280 and 390 px. The full Vitest run, Firefox and WebKit did not run.

## Slimmer, wider Settings search — 2026-12-21 (0.08.261221:20)

Owner request: the Settings search box is 28 px tall instead of 38 and up to
440 px wide instead of 240. It stays centered; on phones it still fills the
space between the title and the close button.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` and
`npm run build` passed; `npm run lint` reported no errors; the
`settings-redesign` spec passed on Chromium (7). Measured in headless Chromium at
1280, 768, 390 and 320 px and viewed at 1280 and 390 px. Vitest, Firefox, WebKit
and the full browser suite did not run.

## Readable tools at every panel size — 2026-12-21 (0.08.261221:19)

Owner request: every tool must be viewable at any panel size, with a minimum size
for tools that need one.

- Minimum sizes are per tool: Time Trend, Statistics and Daily Stats 180 × 200,
  Confirm Time 180 × 220, and the others 150 × 170 as before. A smaller saved
  panel grows from its bottom-right corner while such a tool is selected.
- Time Trend draws at the real chart size. Below 80 px it used to shrink the whole
  chart, and at 150 × 170 its buttons were cut off. Short charts now label at
  least two values.
- Statistics fits all eight results without scrolling; long totals shrink to
  their cell. Confirm Time has a tighter layout below the default size. Daily
  Stats keeps day and month on one line and still scrolls through the days.
- On phones an unresized panel is now 150 or 180 px wide instead of 128.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` and
`npm run build` passed; `npm run lint` reported no errors; all Vitest tests
passed (1779 in 149 files). On Chromium with four workers, the `tools`,
`time-trend`, `draw-scramble`, `timer-stability`, `phone-layout` and
`accessibility` specs passed (60). All seven tools were viewed at their minimum
and larger sizes in Chromium; the four changed ones also in Firefox, and at
320, 640 and 1000 px viewports. WebKit and the full browser suite did not run.

## Centered Settings search — 2026-12-21 (0.08.261221:18)

Owner request: the search box in Settings is centered in the dialog. On phones it
fills the space between the title and the close button.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` and
`npm run build` passed; `npm run lint` reported no errors; the
`settings-redesign` spec passed on Chromium (7), including a new centering case.
Viewed at 1280 × 800 and 390 × 844. Vitest, Firefox, WebKit and the full browser
suite did not run.

## Automatic comment saving — 2026-12-21 (0.08.261221:17)

Owner request: comments save themselves, like csTimer, without a Save button.

- The solve menu, the csTimer solve dialog and Confirm Time save a comment 500 ms
  after typing stops, and at once when the field loses focus or its editor
  closes. The Save and Cancel buttons and the "saved" notification are gone.
- Closing the csTimer dialog with X, Escape or an outside click now saves the
  comment; it used to discard it. A new solve no longer discards a Confirm Time
  draft: it goes to the solve it was written for.
- A failed save keeps the draft and shows **Try again**, or OK in the dialog.
- A comment that lands after a session switch is saved to its own session.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck`,
`npm run check:data` and `npm run build` passed; `npm run lint` reported no
errors; all Vitest tests passed (1776 in 149 files). On Chromium with four
workers, the affected `tools`, `timer`, `single-tab` and `cstimer-solves` cases
passed (59) except `compact rows stay windowed and editable at 320px`, which
also fails on the unchanged `ca7ab9e`. The solve menu was viewed at 1280 × 800
and 390 × 844. Firefox, WebKit and the full browser suite did not run.

## Confirm Time redesign — 2026-12-21 (0.08.261221:16)

Owner request: make the Confirm Time tool look modern and match CubeLab.

- The time is centered like the timer and grows with the panel. The effective or
  raw time shares the line below it with the date, so changing the result no
  longer moves the buttons.
- OK, +2 and DNF are one sliding control in the accent, warning and danger
  colors. Copy and Delete are icon buttons; Save shows only for an unsaved
  comment.
- Everything fits at the default 220 × 250 panel. Short, wide panels use two
  columns; smaller panels still scroll.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors; all Vitest tests passed
(1770 in 148 files). On Chromium with four workers, the `tools` and
`accessibility` specs passed (12). The panel was viewed in dark at sizes from
150 × 170 to 460 × 380, and in light at the default size. Firefox, WebKit, the
phone layout and the full browser suite did not run.

## Dropdowns without scrolling — 2026-12-21 (0.08.261221:15)

Owner request: the event menu must never need scrolling.

- Every CubeLab dropdown shows all its options at once. A list that does not fit
  in one column beside its trigger gets more columns, and covers the trigger only
  when that is not enough. Left and Right move between columns.
- Dropdowns inside dialogs now open at their trigger when the interface zoom is
  not 100%; they used to be displaced.
- Only a list too long for the whole window still scrolls, which can happen only
  to the merge destination with very many sessions.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors; all Vitest tests passed (1770 in 148 files).
On Chromium with four workers, the `analytics`, `settings-redesign`,
`session-management`, `phone-layout` and `competition` specs passed (79) except
`blocks editable startup until a failed prepared rollback can be completed`,
which is flaky: 1 of 12 repeats here and 1 of 40 on the unchanged `b78a67b`. A
solve is missing after a reload right after it was recorded; not investigated.
The event menus and the merge destination with 12 sessions were measured at up to
12 combinations from 320 × 568 to 1920 × 1080 and 70–150% zoom. The merge menu at
320 × 568 and 150% could not be opened by the script. Firefox, WebKit and the full
browser suite did not run.

## Dropdown scrolling — 2026-12-21 (0.08.261221:14)

- Long dropdowns, such as the event menu, now scroll to the selected option when
  they open and follow the arrow, Home, End and type-ahead keys. Before, the
  active option could be out of sight on every screen size.
- The failing phone test from `:13` was measuring the full list inside the menu.
  The menu itself fitted the screen and scrolled. The test now measures the menu
  and covers the scrolling.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors; all Vitest tests passed (1770 in 148 files).
On Chromium with four workers, the `analytics`, `settings-redesign`,
`session-management` and `phone-layout` specs passed (67). The menu was also
measured at five sizes from 320 × 568 to 1280 × 720. Firefox, WebKit and the full
browser suite did not run.

## Unofficial sessions — 2026-12-21 (0.08.261221:13)

Owner request: a check mark that keeps a session's solves out of Analytics.

- **Unofficial** is a checkbox in the create dialog and in Session settings. It
  can change at any time, also with solves in the session, and edits no solve.
- Analytics leaves those sessions out of every report and of its Sessions menu,
  which says how many are left out.
- Splits copy the mark; a merge keeps the destination's. The Timer's statistics
  and all-time PB messages still count unofficial sessions.
- Sessions move to schema v8 for the optional `unofficial` field. Settings v26
  is unchanged; see the safety review in `tests/fixtures/storage/README.md`.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors; all Vitest tests passed (1770 in 148 files),
including the `check:data` files. On Chromium with four workers, the `analytics`,
`session-management`, `full-backup`, `competition` and `storage-safety` specs
passed except `stacks sections without horizontal overflow on mobile`, which
fails the same way on the unchanged `74d6c5e` (a test error, fixed in `:14`). Both dialogs were checked in screenshots on desktop (light)
and at phone width (dark). Firefox, WebKit and the full browser suite did not run.

## Blindfolded and fewest-moves events — 2026-12-21 (0.08.261221:12)

Owner request: every csTimer WCA event that CubeLab lacked. 3×3 BLD, 3×3 FM,
4×4 BLD, 5×5 BLD and 3×3 MBLD bring the built-in events to eighteen.

- **Scrambles:** the official `cubing.js` generators. MBLD makes five numbered
  cubes in one request, like csTimer's default. Its text is smaller, so each cube
  fits on one line on desktop.
- **Drawing:** the 2D net now applies the rotations that end 4×4 BLD scrambles,
  checked against `cubing.js`. MBLD draws one cube at a time in 2D and 3D.
- **Competition defaults:** bo3 for the blindfolded events, mo3 for FM.
- **csTimer:** `333fm`, `444bld`, `555bld` and `r3ni` import as the new events,
  and whole MISC sessions of those types move at the next start. `333ni` is
  csTimer's 3×3 blindfolded type and used to import as 3×3; new imports use
  3×3 BLD, while sessions already stored as 3×3 stay there.
- Session v7 and settings v26 are unchanged; see the safety review in
  `tests/fixtures/storage/README.md`. FM and MBLD record times only.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors; all Vitest tests passed (1756 in 148 files).
On Chromium with four workers, the `draw-scramble`, `onboarding`, `full-backup`,
`timer` and `tools` specs passed (128). After the MBLD text was made smaller,
`draw-scramble`, `cstimer-layout` and the scramble and MBLD `timer` cases passed
again. Two failures also occur on the unchanged `e7a10b7`: `scramble Retry starts
a fresh worker` is flaky (3 of 8 runs here, 7 of 8 there), and `cstimer-solves`
`compact rows stay windowed and editable at 320px` fails every time.
Screenshots of MBLD and 4×4/5×5 BLD were checked in light and dark, on desktop
layouts and at phone width. Firefox, WebKit and the full browser suite did not run.

## FTO event with 2D and 3D drawings — 2026-12-21 (0.08.261221:11)

Owner request: FTO scrambles, including Draw Scramble. FTO becomes an official
WCA event on 2027-01-02 with the ID `fto`.

- **Scrambles:** FTO is the thirteenth built-in event, with random-state
  scrambles from `cubing.js`. The existing ao5 default already fits it.
- **2D net:** front half on the left (U, L, R, F), back half on the right (B,
  BR, BL, D), white on top and green in front. A test compares the simulation
  with `cubing.js` sticker by sticker for every turn and 100 scrambles.
- **3D:** the `cubing.js` FTO, recoloured to match the net.
- **csTimer:** `ftoso` and `fto` import as FTO. Whole MISC sessions of either
  type move to FTO at the next start under the existing rules. The FTO training
  subsets and Diamond stay MISC.
- **Drive backups:** FTO adds a Sub-X default (60 s), which would have made
  every older complete backup fail its lossless check. Missing per-event targets
  are now filled before that check. Session v7 and settings v26 are unchanged;
  see the FTO safety review in `tests/fixtures/storage/README.md`.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors; all Vitest tests passed (1746 in 147 files).
On Chromium with four workers, `draw-scramble`, `onboarding`, `full-backup`,
`timer` and `tools` specs passed except `scramble Retry starts a fresh worker`,
which is flaky without this change too (4 of 28 runs on `a548cb7`): it can count
workers while the next scramble is still being generated. Screenshots of the
net and 3D view were checked in light and dark, both desktop layouts and a phone
width, plus the onboarding event grid. Firefox, WebKit and the full browser
suite did not run.

## Typed entry on the timer's spot — 2026-12-21 (0.08.261221:10)

Owner correction: the text box belongs exactly where the timer's time is, not
centered in the free space. This replaces the placement of `0.08.261221:9`.

- The box and the ao5/ao12 rows are back at the clock's fixed position in the
  csTimer layout, whatever the Times width.
- The box now matches the digits vertically too. Before `0.08.261221:9` its
  hint pushed it 12 px above them in the csTimer layout, and missing timer rows
  left it 12 px below them in the separate and merged layouts. The hint now
  hangs below the box without taking space, and `TimeEntry` keeps the timer's
  empty progress-bar and footer rows.
- The Firefox interface-zoom fix from `0.08.261221:9` stays.
- The box is wider than the digits, so its left edge goes under Times in
  windows narrower than about 1000 px or when Times is widened.

**Verification (2026-12-21, Arch Linux, Node 26):** box and digit centers match
within 0.1 px in headless Chromium and Firefox across 12 setups: csTimer at
910–1654 px, with averages off, at 125% zoom and with a wide Times, plus
separate, merged and both phone orientations. `npm run typecheck` passed;
`npm run lint` reported no errors (the 21 existing warnings); Vitest `theme`,
`TimeEntry`, `TimesWidthHandle`, `TimerStage` and `StartupShell` passed 53/53.
`e2e/typed-entry.spec.ts`, `e2e/cstimer-layout.spec.ts` and
`e2e/timer-averages.spec.ts` passed 25/25 on Chromium with four workers. On
Firefox the first two passed except the two `e2e/cstimer-layout.spec.ts` cases
that already failed on `dc2e549`. The typed-entry recording case was flaky there
(2 of 12 runs): it pressed Enter for the next scramble while one was still being
generated. It now waits for **Next scramble** to be enabled. WebKit cannot
launch on this machine; the full browser suite did not run.

## Typed entry centered beside Times — 2026-12-21 (0.08.261221:9, placement replaced)

Owner report: in the csTimer layout the text box for typed times was not
centered.

- **Cause:** the box took the clock's fixed position, 52% of the window. Digits
  have no edges, but a box shows the offset: at 1654 px it had 184 px on the
  left and 424 px on the right, and below about 1000 px it ran under Times.
- **Fix:** in Typing mode the box and the ao5/ao12 rows sit midway between Times
  and the right edge, follow the Times width, and use the whole window when
  Times is closed. The box also stays inside that space at high interface zoom.
  The timer's digits keep their fixed position. The separate, merged and phone
  layouts were already centered.
- **Firefox zoom:** `--tray` and `--tray-right` were registered as `<length>`,
  which Firefox stores already multiplied by the interface zoom, so each use
  scaled them again. At 125% the Times column was 370 px instead of 296 px, with
  its resize edge detached. Both now use the universal syntax, still
  non-inherited. This also corrects the Training sidebar and footer.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck` passed;
`npm run lint` reported no errors (the 21 existing warnings); Vitest `theme`,
`TimeEntry`, `TimesWidthHandle`, `TimerStage` and `StartupShell` passed 53/53.
With four workers, `e2e/typed-entry.spec.ts`, `e2e/cstimer-layout.spec.ts` and
`e2e/timer-averages.spec.ts` passed 22/22 on Chromium. On Firefox the first two
passed 14/16; the Training Hub bottom alignment and Tools panel drag cases fail
the same way on `dc2e549`. The new zoom case fails there on Firefox and passes
now. Headless measurements at 910–2560 px, 75–150% zoom, with default, wide and
closed Times gave equal space on both sides within 1 px. A Times drag step with
2,500 solves costs 2.1–2.5 ms of style and layout in headless Firefox (1.7–1.9 ms
before). WebKit could not launch on this machine; the full browser suite did
not run.

## Six standing test failures cleared — 2026-12-21 (0.08.261221:8)

Six cases failed on `b337be9` and before release `0.08.261221:7`. One was a
product defect; two were stale tests.

- **Product:** dark `--trend-ao5` was `#e5484d`, 4.42:1 on `--surface`, under
  the 4.5:1 the palette test requires of every trend colour. It is now
  `#e74c51` (4.58:1). Dark ao5/ao12 contrast moves from about 1.9:1 to 1.8:1.
  Light values are unchanged.
- **Test:** the Settings search case expected Enter to focus **Auto Y cutoff**,
  which Full range (the default since `0.08.261221:1`) disables. It now picks
  the Auto scale first. Search still leaves focus in the box when the matched
  control is disabled.
- **Test:** the merged-workspace case expected `data-layout="merged"` at
  320 px. Since `0.08.261220:1` phones report `separate` (README, Mobile
  layout; `e2e/phone-layout.spec.ts` asserts the same for csTimer). The case
  now expects `separate` on the phone, also after a reload, and `merged` again
  at 1280 px.

**Verification (2026-12-21, Arch Linux, Node 26):** `npm run typecheck`
passed; `npm run lint` reported no errors (the 21 existing warnings); `npm test`
passed 1734/1734 in 146 files; `e2e/settings-redesign.spec.ts` on Chromium with
four workers passed 6/6. A headless Chromium screenshot of the dark Time Trend
tool with the old and new red showed no visible difference. Firefox, WebKit and
other specs did not run.

## Add solves by typing — 2026-12-21 (0.08.261221:7)

Owner request: a setting like csTimer's "entering in times with", offering
Timer and typed input; typed input turns the timer into a text box that
records a time on Enter.

- **Settings → Timer → Add solves by** has **Timer** (default) and **Typing**.
  Settings schema **v26** adds `solveEntryMode` (`timer`/`typing`); older
  records and backups load as `timer`. Safety review and the frozen
  `settings-v26.json` fixture are in `tests/fixtures/storage/`.
- In Typing mode `TimerStage` renders `TimeEntry` in place of the timer
  surface, so no press, hold or pointer gesture can reach the timer. The global
  keyboard controller returns early: Space keeps its native meaning and a digit
  typed outside a field or control moves focus to the box. Training keeps the
  timer, and the startup shell draws a locked box.
- `parseTypedTime` in `src/lib/timeEntry.ts` follows csTimer: `12.34`,
  `1:23.45` and `1:02:03.45` as written; digits alone as `[h]mmsscc` (`1234`
  is 12.34); a trailing `+` is a +2 whose typed value includes the penalty; and
  `DNF(12.34)` keeps its time. Zero, anything from 24 hours and unreadable
  text are refused with a message and nothing is recorded.
- A typed solve goes through the same `handleSolve`/`addSolve` path as a timed
  one: raw milliseconds, a separate penalty, the displayed scramble, then the
  next scramble. Enter on an empty box skips to the next scramble, as in
  csTimer. There is no inspection.
- Times confirmed before a scramble is ready queue in order and are recorded
  one per scramble, each exactly once. The scramble is passed from the render
  that enabled the box, because a child effect runs before the parent's
  scramble ref is refreshed. A session or event change, a second Escape or a
  reload drops waiting times.
- The box scales with the readout in the separate, merged and csTimer layouts
  and on phones, and never drops below 16 px.

Verified: `npm run typecheck`; `npm run lint` (21 existing warnings);
`npm run check:data` (15 files, 300 tests); Vitest `timeEntry`, `TimeEntry`,
`TimerStage`, `StartupShell`, `startupShell`, `SettingsDialog`, `backup`,
`fullBackup`, `MetronomeTool`, `ToolPanel` (179 tests); Chromium with 4 workers
`e2e/typed-entry.spec.ts` (3 passed), `e2e/timer.spec.ts`, `e2e/tools.spec.ts`
and the new Training case in `e2e/training.spec.ts`; headless screenshots of
the separate, merged, csTimer and 375 px phone layouts in both themes.
Not run: Firefox/WebKit, the full browser suite, and a phone's on-screen
keyboard.

Failing before this change and left as they were: four dark-theme
`--trend-ao5` contrast cases in `src/lib/theme.test.ts` (4.42:1 against a 4.5
minimum), and two cases in `e2e/settings-redesign.spec.ts` (the search case
expects an enabled Auto Y cutoff, which the `full` Time Trend default disables;
the merged case expects `data-layout="merged"` on a phone, where the app
reports `separate`). All six are cleared in the section above.

## Metronome layout reworked, Time cues — 2026-12-21 (0.08.261221:7)

Owner request: the Metronome tool must never scroll and should be easier to
operate; "Solve beeps" is renamed **Time cues**. A mockup was reviewed first.

- **No scrolling.** `.metronome-tool` is a size container with fixed-height
  rows. Container-query tiers in `src/index.css` drop rows as the body gets
  shorter (interval slider, cue chips, volume, readout, cue switch) and add
  larger controls when it is taller. The interval, Start/Stop and Tap remain
  at the 150 × 170 px minimum panel. At the default 220 × 250 px panel only
  the slider is dropped.
- **Larger targets.** The interval is a large editable number between **−** and
  **+** buttons (10 ms per press, repeating while held). Start/Stop is the
  wide primary button; the pulse and beat count sit on the readout line.
- **Time cues.** A switch replaces the "Beep during solves" checkbox. Chips
  stay on one line; those that do not fit sit behind **+N**. The **+N** button,
  the cue count shown when the chip row is dropped, and the **+** button on
  panels too narrow for the inline field all open a list of every cue time
  with an add field. The list is portaled onto the tool panel so it is not
  clipped by the tool body, and it is widened and shifted to stay inside the
  timer stage. Escape, **Done** or a press outside closes it and focus returns.
- Stored names (`beepEnabled`, `beepTimes`, `cubelab:metronome:v1`) and
  `useSolveBeeps` are unchanged. No persisted format changed.

Verified: `npm run typecheck`; `npm run lint` (no new warnings); Vitest
`MetronomeTool`, `metronome`, `useSolveBeeps`, `ToolPanel` (60 tests);
Chromium `e2e/tools.spec.ts` with 4 workers (9 passed, including the new
no-scroll case at default, enlarged and minimum panel sizes); headless
screenshots at nine panel sizes, the 375 px phone layout and the dark theme.
Not run: Firefox/WebKit, the full suite, and listening on a device.

## Manual scramble entry — 2026-12-21 (0.08.261221:6)

Owner request: a button beside Last/Next scramble that lets the user type a
scramble into a text box and apply it with Enter.

- A pencil button follows **Next scramble** in the scramble bar. It swaps the
  scramble text for a text box (`ScramblePanel`); Enter applies, Esc or the
  pencil cancels, and focus returns to the button so Space still times.
- The entry goes through the existing `replay` path of `useScramble`: it is
  shown immediately, saved with the next solve, and **Next scramble** resumes
  the generated queue with its prefetch intact. **Last scramble** returns to it.
- `normalizeEnteredScramble` in `src/lib/scramble.ts` collapses whitespace and
  caps the text at 2,000 characters. Notation is deliberately not validated,
  as in csTimer; Draw Scramble already reports text it cannot draw.
- The button is available whenever the timer is idle on a scrambled event,
  including while generation is loading or has failed. The box closes when a
  solve starts or the event changes. MISC has no scramble, so it is disabled.
- No persisted format changed.

Verified: `npm run typecheck`; `npm run lint` (21 existing warnings); Vitest
`ScramblePanel`, `useScramble`, `scramble`, `StartupShell` (33 tests);
Chromium `e2e/timer.spec.ts -g "scramble|Scramble|fullscreen"` with 4 workers
(11 passed, including the new typed-scramble case); headless screenshots of
the separate, csTimer and 375 px phone layouts. Not run: Firefox/WebKit and
the full suite.

## Metronome rebuilt to cover csTimer's — 2026-12-21 (0.08.261221:5)

Owner request: give the Metronome tool the same functions as csTimer's and
make it easier to use. csTimer's source (`src/js/tools/metronome.js`) was read
for the reference behaviour: a 10–360 BPM slider, a volume slider, Start/Stop
and a persisted "Beep at" list (default `5,10,15,20`) polled against the
running timer. This supersedes the interval-only Metronome described in older
entries below.

- **Tempo stays an interval, per the earlier "no BPM" decision.** 100–10,000 ms
  covers csTimer's 167–6,000 ms. It is set by typing, a logarithmic slider or
  **Tap tempo** (mean of the last four gaps), and the readout shows the
  equivalent seconds and clicks per minute.
- **Clicks are queued on the Web Audio clock** by a lookahead scheduler in
  `src/lib/metronome.ts`, not fired from `setInterval`. The first click sounds
  at once (csTimer waits one interval), and interval or volume changes apply
  without a restart. A late scheduler tick drops the missed clicks.
- **Volume** (0–100, squared gain curve) is new here, with a preview click
  while stopped. A pulse dot and a beat count follow the clicks.
- **Solve beeps** replace csTimer's comma text box with removable chips and an
  add field that also accepts a pasted list. `useSolveBeeps` queues each
  remaining beep at its exact offset from the solve's recorded start once the
  running state has committed, and cancels the pending ones at the stop. It
  works with the panel closed, as in csTimer, and only for Timer solves.
  A timer press primes the shared audio context when beeps are on; this runs
  after the press timestamp is captured.
- The click track stops when the tool or the panel closes, as in csTimer.
- Preferences live in the new device-local key `cubelab:metronome:v1`. It is
  outside the native and complete backups, so no session, settings, Training
  or backup format changed and no migration or frozen fixture was needed.
  Reset All Site Data removes it through the `cubelab:` prefix.
- The click track and the beeps share the alert audio context
  (`sharedAudioContext` in `src/lib/alerts.ts`).

Typecheck and lint (21 existing warnings) passed. Vitest: `metronome`,
`MetronomeTool`, `useSolveBeeps`, `ToolPanel`, `alerts`, `useCurrentTool`,
`TimerStage`, `useTimer` and `siteReset` 106 passed. Chromium, four workers:
`e2e/tools.spec.ts` 8 passed, including a new case that checks click spacing
and solve-beep offsets from the scheduled oscillator times with the panel
closed after a reload; `e2e/timer.spec.ts` 68 passed and 1 failed once
(`per-session inspection overrides the global default and persists`), which
passed when rerun alone and does not touch this change. Headless screenshots
of the tool at 1440×900 and 390×844 were inspected. Not done: listening on a
real device, Firefox, WebKit, `npm run check:data` (no persisted application
format changed) and the remaining suites.

## Online Battle removed — 2026-12-21 (0.08.261221:4)

Owner request after comparing it with csTimer's server-backed battle rooms:
remove the feature. This supersedes every Online Battle description in the
older entries below.

- `BattleTool.tsx`, its unit test, `e2e/battle.spec.ts`, the `.battle-*`
  styles and the **Online Battle** Function entry are gone. The Function menu
  has seven tools. CubeLab no longer opens a WebRTC connection or contacts a
  STUN server.
- **Stored selections stay readable.** `battle` is a retired tool ID in
  `src/lib/tools.ts`. A device that still stores it opens Draw Scramble and
  keeps backing up (the backup records `drawScramble`). A complete backup
  written while Online Battle was selected still validates unchanged and
  restores the default tool. Unknown IDs are rejected as before. The complete
  backup format stays v1; no session, settings or Training schema changed and
  no migration or new frozen fixture was needed.
- The Privacy Policy and Terms drop their Online Battle sections and STUN
  mentions, renumber the later sections and show **December 21, 2026** as the
  last-updated date.

Typecheck and lint (21 existing warnings) passed. Vitest: `presentationBackup`,
`fullBackup`, `fullBackupDrive`, `useCurrentTool`, `ToolPanel` and
`scrambleCoordinator` 57 passed; `npm run check:data` 298 passed. Chromium:
`e2e/tools.spec.ts` and `e2e/legal.spec.ts` 16 passed, `e2e/draw-scramble.spec.ts`
17 passed. Firefox, WebKit, a mock-Drive restore in the browser and the other
suites were not run.

## Time Trend PB hover shows only the time — 2026-12-21 (0.08.261221:3)

Owner request: remove the mark on the latest PB and make the PB hover much
smaller, showing only the time. This supersedes the hover card, ring and
4.2 px current-PB radius described in older entries below.

- The latest PB's outer ring and larger dot are gone. Every PB marker is a
  3.4 px dot with the 16 px hit area. `data-current-pb` and the "Current
  personal best" accessible label remain; the `is-current-pb` class, the
  `time-trend-pb-ring` element and the marker's native `<title>` tooltip were
  removed.
- Mouse hover on a PB marker shows `time-trend-pb-time`: a small mono label
  with the effective time only (about 40×16 px against the 190 px card), no
  crosshair, `pointer-events: none`, positioned by the same measured placement
  as the card.
- The full PB card is unchanged but now opens only from a click, tap or
  keyboard inspection. Hovering the pinned PB keeps its card; hovering a
  different PB shows that PB's time label until the pointer leaves.

No persisted format changed. Typecheck and lint (21 existing warnings) passed;
Vitest `TimeTrend.test.tsx` 14 passed; Chromium `e2e/time-trend.spec.ts` 6
passed. A dark-theme screenshot of the hover label was inspected with a
synthetic nine-solve session. Firefox, WebKit and the rest of the suites were
not run.

## Analytics rail holds still on short desktops — 2026-12-21 (0.08.261221:2)

`analytics-layout` "heading and tabs keep their coordinates at 1440×640" failed
by 8 px. Cause: the desktop `.analytics-analysis-layout` kept a 215 px
`min-height`, but between the 620 px page-scroll fallback and about 672 px of
viewport height (about 706 px at 901 px wide, where the filters wrap) only
183 px or less remains under the overview. `.analytics-page` is
`overflow: hidden` there, so its content was 32 px taller than its box: the
footer and the panel's last rows were clipped, and revealing or focusing a
lower rail tab (Practice activity, Advanced analytics) scrolled that hidden
overflow by 8 px, moving the whole workspace. Taller viewports fit the floor
and ≤620 px scrolls the page, so only this band was affected. The
`max-height: 780px` block now sets the layout's `min-height` to 0 so it
shrinks to the space left; the rail and chart stack already scroll
internally. CSS only; no persisted format changed.

Chromium `analytics-layout`: 8 passed (the 1440×640 case failed before the
change); `analytics`: 15 passed. Headless Chromium measurements with the
spec's synthetic 60-solve session: page `scrollHeight` equals `clientHeight`
at 1440×640, 1440×621 and 901×640, the footer is visible, and the heading
stays at the same Y across all nine sections; 1440×700, 1440×900 and the
1440×620 page-scroll fallback are unchanged. Screenshots at 1440×640 and
1440×900 were inspected. At 621–671 px the analysis panel is 130–183 px tall
and its chart scrolls inside the panel. Typecheck, lint and Vitest were not
run (no TypeScript changed); no other engines ran.

## Readable Time Trend and progression charts — 2026-12-21 (0.08.261221:1)

Compared with csTimer's trend tool, the compact Time Trend and the Analytics
progression chart were harder to read: the three dark-theme series had about
1.0:1 contrast with each other, Analytics drew singles as heavily as averages,
`trendAxis` produced 25-second grid lines and rounded the top up a full step,
the compact chart had two grid lines and clipped slow singles by default, and
dense ao5/ao12 filled in as bands.

- `--trend-ao5` is now a stronger red and light `--trend-ao12` a darker blue
  (ao5/ao12 contrast about 1.9:1 dark, 1.8:1 light). Singles are thin and
  dimmed, ao5 is slimmer, ao12 is drawn last and heaviest. Analytics series
  carry a `line` hint (`raw`/`fine`/`smooth`); other Analytics charts are
  unchanged.
- `trendStep` picks clock-unit intervals (1/2/5/10/15/30 s, then minutes;
  plain 1/2/5 decades below a second, so count and percentage charts are
  unaffected). `trendAxis` keeps the top just above the data. Both charts ask
  for grid lines by plot height.
- `trendPath` gains a `mean` mode used for ao12 (compact) and averages longer
  than ao5 (Analytics). Singles and ao5 keep ordered extrema. Hover, PB cards
  and statistics still read exact values.
- The Time Trend Y scale default is now Full range. **Schema decision:** no
  settings version change; the stored format is identical and only the
  fallback for a missing or invalid `timeTrendScale` changed from `auto` to
  `full`. A stored `auto` is kept, so existing installations are unaffected
  until they change it; older settings records and backups without the field
  now load as Full range. No migration, fixture, Drive or Training impact;
  rolling back restores the `auto` fallback with no stored data to repair.

Typecheck passed; lint has the existing warnings only. Vitest `timeTrend`
(new step, tight-axis and mean-path cases), `TimeTrend`, `SettingsDialog`,
`storage`, `useSettings`, `backup`, `ToolPanel`, `AnalyticsPage`: 249 passed;
`npm run check:data`: 298 passed. Chromium `time-trend`, `analytics`,
`average-trimming`, `tools`: 32 passed. Headless screenshots of both charts
with a synthetic 7,701-solve session were inspected in dark and light themes. No other engines
ran.

## Session picker follows the accent — 2026-12-20 (0.08.261220:5)

The session picker, solve action menus, Analytics popovers and the Training end
confirmation are portalled to `document.body`, outside `.app-shell`, which
alone carried the preset accent (`data-accent`). They fell back to the default
green whatever the chosen accent; custom hex accents already worked because
`useTheme` set them on the root. `useTheme` now also sets `data-accent` on the
document root (`custom` when a custom accent is set), and the blue/violet/amber
palette blocks select `:root[data-accent=…]`. `Select` no longer copies accent
tokens onto its menu. The `.app-shell` attribute stays. No persisted format
changed. Typecheck passed; lint has the 21 existing warnings; Vitest
`useTheme` (new, 2), `theme` (new dark/light accent token parity check) and
`Select` passed (19); Chromium `timer` accent/theme/session cases (accent test
now checks the open picker's `--accent`) and `session-management`, filtered
to accent/theme/session/appearance/color: 46 passed.
A throwaway headless check confirmed the picker's accent and active row match
the shell for blue, violet and amber in both themes. No other engines ran.

## Reload draws the Timer layout — 2026-12-20 (0.08.261220:4)

A reload no longer shows the "Opening CubeLab" card while startup checks saved
data. `App` writes a display copy of the Timer presentation
(`cubelab:startup-shell:v1`: settings, session name, event and its overrides;
removed during onboarding, excluded from backups, cleared by site reset), and
`main.tsx` passes `StartupShell` to `SingleTabGate` (ownership check) and
`Bootstrap` (startup read) when the restored view is Timer. The shell reuses
the real header, dock, scramble, timer, session, split and phone components,
locked and `inert`, with skeleton scramble/statistics/solves; it strips
descendant test IDs and IDs so tests still wait for the real app. Blocked
startup still shows Recovery Center. Startup also skips decoding the archived
localStorage source, keeps the one serialized history it validates, and defers
best-average windows until after the first paint (`useAfterFirstPaint`;
`recordMessages` recomputes if a record lands first). No persisted data format
changed. Headless Chromium, 7,000 solves, medians of alternating 8–10-reload
batches against an untouched HEAD build: the shell appears at 282–339 ms (the
card appeared at 235–301 ms), the editable app at 556–679 ms (HEAD 472–632 ms)
and best averages 35–150 ms after it. Profiling attributes ~20 ms saved in
statistics and ~8 ms in serialization before the app appears, offset by the
shell's own style/layout/paint (~40–60 ms). The change improves what appears
first, not time to an editable app. Typecheck passed; lint has the 21 existing
warnings; focused Vitest (18 files, 267 tests) passed; Chromium
`single-tab`, `session-management`, `storage-safety`, `timer`, `onboarding`,
`cstimer-layout`, `phone-layout`, `site-reset`, `timer-averages`, `statistics`,
`cross-tab-timing` and `timer-response`: 171/180, then 7 of the 9 failures
passed on rerun (per-event mobile scrambles and backup export timed out under
load); `statistics` csTimer table across reloads and mobile reorder from
Analytics also fail on an untouched HEAD export. No other engines ran.

## Training loading skeleton mirrors the screen — 2026-12-20 (0.08.261220:4)

While the lazy Training chunks downloaded (seconds on an uncached phone), the
old `TrainingSkeleton` broke the layout: it was not a `.workspace`, so the
phone bottom bar rode up mid-screen, and its `grid-area: main/side` columns had
no named areas, collapsing into a 2 px sliver at the right edge. It also showed
a timer and sidebar although opening Training shows the Hub. The fallback now
mirrors the screen that will appear: the **Hub** (setup, statistics, practice
activity, recent sessions) or, when a session is open, the **workspace** (Setup,
clock, caption, Current session, Statistics/Attempts at the saved split). It
reuses those screens' classes and static labels, takes saved labels and counts
from `trainingSkeletonContent` (`src/lib/training/skeletonContent.ts`: category,
cases selected, recent sessions, open session, statistics rows, split) and keeps
computed values as placeholders. It has no controls and is `aria-hidden` inside
a "Loading training" status. Panel boxes match the loaded screens within 2 px
on phone portrait/landscape, desktop and csTimer desktop. No persisted format
changed. Typecheck passed; lint has the 21 existing warnings; Vitest
`ContentSkeletons` and `skeletonContent` (8) passed; Chromium `phone-layout`
(three held-chunk cases comparing skeleton and real boxes), `cstimer-layout`,
`training-hub`, `training` and `training-integrated` ran on a private port:
60 passed, 2 failed. Both failures (`training` storage-conflict notice and
`training-integrated` 320 px Algorithms chart height) also fail on an untouched
HEAD export, so they predate this change. No other engines ran.

## Phone strip without Delete — 2026-12-20 (0.08.261220:3)

The phone Timer tab's last-solve row is now **+2**, **DNF** and **Note** in
portrait and landscape; the full-width Delete button is gone. Deleting still
works from the solve details (Note or any recent result → trash) with Undo.
No persisted format changed. Typecheck passed; lint has the 21 existing
warnings; `PhoneSolveStrip` Vitest (6) and Chromium `phone-layout` plus
`responsive-timer` (14, delete-with-Undo now through solve details) passed.
`docs/cubelab-mobile.png` was regenerated from synthetic data. No other specs
or engines ran.

## Phone landscape result panel — 2026-12-20 (0.08.261220:2)

In phone landscape the Timer tab's right column used the desktop Statistics and
Solves panels, so custom rows and metrics (Target, BPA, WPA, ao25+) leaked in.
It now renders `PhoneLandscapePanel`: four fixed cards (Single, mo3, ao5, ao12:
current and best) and a Recent list (30 newest, with per-solve ao5; rows open
solve details). It ignores stat visibility and metric settings. The Solves tab
and portrait are unchanged. A saved desktop "tool panel open" state still shows
over the clock on phones (wrench closes it). No persisted format changed.
Typecheck passed; lint has the 21 existing warnings; Chromium `phone-layout` and
`responsive-timer` (14) passed. No Vitest, other specs or other engines ran.

## csTimer panel settings desktop-only — 2026-12-20 (0.08.261220:1)

At phone width the csTimer statistics table, Solves panel and solve menu (and
the solve dialog trigger and logo messages) are ignored, so the phone layout no
longer mixes in csTimer panels when those switches are on. Saved settings are
unchanged and apply again at 901 px and wider; Settings descriptions say
"Desktop only". csTimer inspection colors/cues stay active on phones. No
persisted format changed. Typecheck passed; lint has the 21 existing warnings;
Chromium `phone-layout` (9, including the new csTimer-settings case) passed.
No Vitest, other specs or other engines ran.

## Phone layout with bottom tabs — 2026-12-20 (0.08.261220:0)

At 900 px and narrower the separate, merged and csTimer layouts now share one
phone layout, designed at the Galaxy S25 Ultra's 412 × 891. `usePhoneLayout`
reads the same media query as the stylesheet. `PhoneNav` is a bottom bar for
Timer, Solves, Analytics and Training, and a left rail with Settings in short
landscape (520 px or less). Timer and Solves are two panes of the Timer view.
The Timer pane fits without scrolling: session picker in the header, scramble,
timer, summary, then `PhoneSolveStrip` with +2, DNF, Note and Delete for the
latest solve and the last five results. Solves holds Statistics, Time Trend
and the solve list. Timing always hides the bars on phones, and a solve started
from the keyboard on Solves returns to Timer. **Reorder columns** opens the
Solves pane. The csTimer dock, floating panels and logo messages are now
901 px and wider only. No persisted format changed, so `check:data` was not run.

Typecheck passed; lint has the 21 existing warnings. Vitest: all 137 files
(1606 tests) passed, including the new `PhoneNav`, `PhoneSolveStrip` and
`AppHeader` cases. Chromium (`--workers=4`): one full run before the spec
updates found 30 failures. After adapting the phone-width cases with the new
`showPhonePane` helper, the new `phone-layout` spec (8) and `responsive-timer`,
`timer-averages`, `statistics`, `cstimer-solves`, `cstimer-layout`,
`settings-redesign`, `timer`, `session-management`, `accessibility`,
`solve-delta` and `training` passed, apart from the misses below. Five
30-second timeouts under four workers (4×4 per-event desktop and mobile, backup
export/import, two Training cases) passed with two workers. Still failing, and
also failing on unmodified `1c306da` or recorded earlier: `analytics-layout`
heading position at 1440 × 640, `training` storage conflicts, and the
`training-integrated` 320 px chart height. `training-integrated` and the other
untouched specs were not rerun after the spec updates. Headless screenshots
at 412 × 891, 891 × 412, 360 × 640 and 320 × 568 covered light and dark. No
Firefox/WebKit, physical phone, screen reader or live Drive run.

## ao5/ao12 below the timer — 2026-12-20 (0.07.261220:5)

The current ao5 and ao12 below the timer used to appear only from the fourth
and eleventh solve, and they were hidden along with the Statistics rows. They
now show from the first solve with a dash until each window is complete.
New **ao5 below the timer** and **ao12 below the timer** switches in
Settings → Timer hide them independently of the Statistics rows. Settings v25
adds `showTimerAo5`/`showTimerAo12`; older records inherit the ao5/ao12 row
visibility so nobody's view changes (see the v25 safety review in
`tests/fixtures/storage/README.md`). In the csTimer layout (901 px and wider)
the workspace carries `data-averages`. Each hidden row moves the time and its
remaining row down and the bar up by half its height. With both hidden, the time
sits near the middle and the bar takes the rows' place at the same gap. On
phones and in the footer layouts, hiding both drops their footer row.

Typecheck passed; lint has the 21 existing warnings. Vitest: storage, frozen
compatibility, backup, full backup and SettingsDialog (198), version and
release-lib, and `npm run check:data` (298) passed. Chromium (`--workers=4`): the new
`timer-averages` spec (6) passed, and `timer`, `session-management`,
`cstimer-layout`, `cstimer-solves`, `responsive-timer`, `settings-redesign`,
`solve-delta`, `statistics` and `accessibility` passed 149 of 150. The miss was
the known `starts an eligible pointer hold on release even when animation frames
are withheld` load flake, which passed alone. `timer` now expects the readout
to stay when the Statistics rows are hidden. Headless screenshots at 1440×900,
1280×720, 1920×1080, 1000×800 and 375 px checked all four on/off combinations
and an empty session. No Firefox/WebKit or live Drive run.

## Hold to confirm replaces typed confirmations — 2026-12-20 (0.07.261220:4)

At the owner's request every typed destructive confirmation now uses the shared
`HoldToConfirmButton`: Clear session, Delete session, Delete All Sessions,
Reset All Solve Data, Reset All Site Data, Convert to practice, Merge and Split
sessions, Training archive deletion and the recovery center's start-fresh
reset. The action runs after a 1.5 s hold (mouse, touch, Space or Enter) with a
left-to-right fill and a "Hold to confirm / Keep holding / Hold until full"
hint. A plain click, an early release, sliding off, blur or the action becoming
unavailable changes nothing. Cancel gets focus when a ConfirmDialog opens.
After a completed hold, the held key's repeats and release (and a mouse
release plus its click) are swallowed at the window until the release, a fresh
press or window blur. That way a held Enter cannot reopen the dialog from the
restored focus and a held Space cannot reach the timer. Recovery reset still
requires the prepared download and the saved-copy acknowledgement. No
persisted format changed. AGENTS.md now says not to reintroduce typed phrases.

Typecheck passed; lint has the 21 existing warnings. Vitest:
`HoldToConfirmButton` (11 new), `ConfirmDialog`, `MergeSessionsDialog`,
`SplitSessionDialog`, `RecoveryCenter`, `SettingsDialog` (60) and the release
tests passed. Chromium (`--workers=4`) ran `site-reset`, `timer`,
`session-management`, `competition`, `training`, `training-integrated` and
`cross-tab-timing`: 151 of 155 passed. The site-reset failure was a misplaced
focus assertion in the new test; it passed after the fix. `starts an eligible
pointer hold on release even when animation frames are withheld` failed once
under load and passed alone. Two Training cases (`storage conflicts preserve
external bytes…` and the `chart-heavy legacy and active history…` 320 px chart
height of 133 px) also fail on unmodified `d05b60f`. Headless screenshots at
1280 and 375 px showed the hold fill, hint and stacked mobile actions. No
Firefox/WebKit, physical touch, screen reader or live Drive run.

## Previous-solve difference in every layout — 2026-12-20 (0.07.261220:3)

The signed difference from the previous solve (green faster, red slower) was
passed to the Timer only in the csTimer layout and hidden at 900 px and below.
It now follows **Settings → Timer → Difference from previous solve**, on by
default in the separate, merged and csTimer layouts at every width. The
timer readout anchors it, and the font has a 0.8 rem floor so it stays readable
on phones. Settings v24 adds `showSolveDelta`, and older records migrate to
on. See the v24 safety review in `tests/fixtures/storage/README.md`. Training
does not show it.

Typecheck passed. Lint reported 21 existing warnings. Focused Vitest (249
tests) and data safety (296 tests) passed. Chromium (`--workers=4`): the new
`solve-delta` spec (all three layouts, 375 px fit, off persists), plus
`cstimer-layout`, `responsive-timer`, `settings-redesign`, `timer`,
`timer-stability`, `timer-response`, `draw-scramble` and `accessibility`.
`timer-response` now expects the difference after the exact saved time.
Headless screenshots confirmed the difference stays inside the timer surface at
320, 375, 1000 and 1440 px with both precisions and the seven-segment font.
No full browser matrix or live Drive.

## csTimer Times width drag in Firefox — 2026-12-20 (0.07.261220:2)

The owner drags in Zen (Firefox) with 2,000+ solves, the csTimer Solves table
and the Tools panel open. Gecko profiles (`MOZ_PROFILER_STARTUP` with
Playwright Firefox) showed two Firefox-only costs per step. First, the
inherited `--tray` restyled all 508 elements despite the `initial` resets.
Second, each resizing query container (`.stats-table-scroll`, the compact
`.history-panel`) restyled its subtree and laid it out a second time. That
happens whether or not `cqi` is used. `--tray`/`--tray-right` are now
registered non-inherited `<length>` properties, and only the Times column,
handle, primary column, session caption and footer summary inherit them. On
pointer-down, `TimesWidthHandle` reads each container's computed text sizes
into `--pin-*` properties and sets `data-text-pinned` on `.side-column`. While
pinned, those panels are `container-type: normal` with `contain: inline-size
style`. Release, cancel, lost capture and unmount restore container units.
The owner approved this: the column width still resizes live, but text in the
256–342 px font band resizes once on release. At rest nothing changes, and the
pinned and rest views are identical box for box.

Measurements: synthetic 2,500 windowed solves (Tools panel open) and 150
unwindowed solves, 1600×900, current release vs fix, alternated. Headed
Firefox on an offscreen `kwin_wayland --virtual` display (hardware WebGL):
2,500 solves median frame 33/17 → 17/17 ms, frames >20 ms 214/418 and 71/551 →
14/436 and 8/428. 150 solves 50/67 → 17/17 ms, ~283/320 → 26/392 and 15/332.
Headless Gecko profile per step: refresh tick 46.2 → 20.3 ms, elements
restyled 508 → 15, reflow 22.5 → 12.0 ms. Chromium traced drag per step at
2,500 solves: layout 17.4/16.2 → 8.4/9.6 ms, frames >33 ms 66/71 → 3/8, style
unchanged (~25 elements). At 150 solves, layout 38.6/44.3 → 20.6/19.7 ms, which is still
choppy in headless Chromium. The remaining main-thread work is reflow, paint
and the React renders from the history width observer and Statistics minimum
loop, which the owner earlier kept.

Typecheck and lint passed. TimesWidthHandle Vitest passed (11, five new pinning
cases). Chromium passed `cstimer-layout`, `cstimer-solves` (new drag text and
rest-view case) and `sidebar-resizable`. `independent bars and font persist`
failed once under four workers on a Space press after closing search; it passed
in the first full run and 3/3 alone. Firefox passed 21 of 25. The four failures
(Training Hub bottom alignment, Tools panel interaction state, Statistics split
maximum, wrapped metric groups) fail identically on unmodified `4a9d7d9`. No
WebKit, full matrix, physical Zen or live Drive run.

## csTimer Times width drag — 2026-12-20 (0.07.261220:1)

Dragging the csTimer Times width handle was choppy. A Chromium trace with
synthetic sessions showed that each pointer move restyled the whole workspace,
about 1,060 elements: `--tray` sits on `.workspace` and custom properties
inherit. Up to 200 solves, every compact Solves row was also laid out, and
React applied each width in a later task than the pointer event. The panels
now reset `--tray`/`--tray-right` below `.side-column` and `.primary-column`
(the session caption keeps them for the footer). Unwindowed
`.solve-table-row`s use `content-visibility: auto` like `.history-row`. The
handle writes the width and its ARIA value inside the pointer event, then saves
on release. Width limits, keyboard, double-click reset, locking and the stored
key are unchanged. The `cqi` font scaling, the history width observer and the
Statistics minimum-height loop are unchanged and remain the main per-step costs.

Median of three alternating headless production runs, 150-solve compact table,
per drag step: style recalc 52.5 → 2.6 ms (1,062 → 26 elements), layout 74 → 38
ms (2,402 → 1,204 objects), step 188 → 75 ms. Absolute times reflect a loaded
software-rendered machine. Typecheck and lint passed (existing warnings only).
Six new TimesWidthHandle Vitest cases and the release tests passed. Chromium
passed `cstimer-layout`, `cstimer-solves` (new row-height and windowed checks)
and `sidebar-resizable` (24 tests), plus the Training footer check. Screenshots
confirmed the footer follows a drag and deep scrolling renders rows. Large-history
`timer.spec.ts` was skipped because classic rows are unchanged, and the 7,000-solve
compact case passed. No full browser matrix or live Drive.

## Solves and timer display — 2026-12-19

The optional csTimer Solves table shows a centered count and mean, sortable
columns, search and historical session bests. Filtering preserves the stored
order, round boundaries and original average windows. The default timer font
is CubeLab in all layouts. The shared Timer and Training clock also offer
seven-segment, system sans and serif. Settings v23 inherits each progress
bar from the old switch and adds optional inspection colors and right-side
8s! and Go! cues. Fullscreen inspection centers the visible digits.

Typecheck, data safety (294 tests), focused Vitest, Chromium and production
build checks passed after fixes. Browser coverage included 7,000 solves at
320px, timer stability, inspection in both directions, competition, Settings,
native import and mock Drive restore. An isolated reduced-motion check measured
centered digits at widths 390, 1024 and 1440 after disabling residual CSS
transitions. Lint reported 21 warnings. No live Drive or full browser matrix.

## Training Hub Practice activity card — 2026-12-19

**Training Hub** now includes a **Practice activity** panel directly beneath
category statistics — filling the lower-left rail below the dock in
**csTimer layout (experimental)** on desktop so its bottom edge aligns flush
with **Recent sessions** above the version footer (scrolling cleanly on short
screens), and stacking beneath category statistics in Separate/Merged and
mobile layouts. It aggregates all recorded
Training attempts across OLL and PLL categories (including DNFs) into a
`N of the last 7 days` headline with streak badge (at 2+ days), a 12-week
Monday-first calendar heatmap using the active theme and accent tokens with
bounded hover/focus/keyboard tooltips (roving `tabIndex`, arrow keys, Escape),
and summary rows for Current streak, Longest streak (across full Training
history), Attempts (7 days), and Last practiced, with automatic local midnight
refresh via `useLocalDayRefresh`. Opening the Hub remains read-only; no storage
schema or backup format changed.

Typecheck, lint (21 pre-existing warnings, 0 errors), focused Vitest unit,
component, and version tests (`practiceActivity`, `TrainingPracticeActivity`,
`TrainingPage`, `analytics`, `version`, `release-lib`), 13 focused Chromium
cases (`training-hub`, `cstimer-layout`) including bottom-edge alignment,
axe-core accessibility, and overflow checks across 1440×900, 1280×720, and
320×720 viewports, visual screenshot checks across 1600×1000, 1440×900, and
1280×720 in dark/light themes, the normal production build, and
`git diff --check` passed. No full browser matrix or live Drive run.

## csTimer Tools panel layering and bottom-footer reach — 2026-12-19

In **csTimer layout (experimental)** on desktop, the floating Tools panel now
layers above every workspace panel — the top-left six-button dock, Scramble
panel and height handle, Times sidebar and width handle, closed-panel restore
buttons, and the bottom footer — with an opaque surface so underlying text
never bleeds through. Removing the stacking context on `.primary-column` and
extending `.timer-stage` to full workspace height also lets the Tools panel
move and persist all the way down on top of the bottom footer (both the
`x/x` solve summary and the release version) while keeping its untouched
default anchor above the version, preserving the clock/meter/reset positions,
keeping the 3D Draw Scramble floating host and resize ghost layered above the
panel and hidden during fullscreen timing, and giving active Training's
floating Last Result panel the same layering. No storage schema or backup
format changed.

Typecheck, lint (21 pre-existing warnings, 0 errors), 55 focused unit and
version tests across five files (`ToolPanel`, `toolPanelLayout`, `TrainingPage`,
`version`, `release-lib`), 12 focused Chromium cases (`cstimer-layout`,
`training-hub`) plus 29 passing cases across `tools`, `draw-scramble`, and
`timer-stability` (the four pre-existing `inspection while holding` cases in
`timer-stability` still fail under default fullscreen hiding), light/dark
visual screenshot checks (default, version footer, solves footer, dock/sidebar
and scramble overlaps in 2D and 3D), the normal production build, and
`git diff --check` passed. No full browser matrix or live Drive run.

## csTimer resizable Scramble and Setup panels — 2026-12-19

In **csTimer layout (experimental)** on desktop, both the Timer Scramble panel
and active Training's Setup panel now include a hover-revealed vertical drag
handle along the bottom edge matching the Times sidebar width handle. Dragging
resizes the panel height and scales the scramble text proportionally while
keeping the clock fixed; double-clicking or pressing Enter returns to automatic
height. Arrow, Shift+Arrow, Home, and End keys work when focused without
triggering timer Space input, and the handle locks while timing and stays hidden
on narrow screens and in Separate/Merged layouts. Heights are saved separately
per browser for Timer and Training and excluded from backups. Also fixed a
Chromium hover-leave miss on the csTimer logo button when swapping its inner
label span. No storage schema or backup format changed.

Typecheck, lint (21 pre-existing warnings, 0 errors), 41 focused unit and
version tests across seven files (`cstimerLayout`, `ScrambleHeightHandle`,
`ScramblePanel`, `CsTimerDock`, `TrainingPage`, `version`, `release-lib`),
14 focused Chromium cases (`cstimer-layout`, `accessibility`, `training-hub`), visual screenshot
checks across light and dark themes (hover, expanded, compact, and active
Training), and the normal production build passed. No full browser matrix or
live Drive run.

## csTimer logo About button and dialog — 2026-12-19

In **csTimer layout**, the CubeLab logo in the dock is now a non-selectable
button matching csTimer's logo interaction: hovering switches the banner to
**ABOUT** (cancelling any active scrolling hint and holding queued hints until
unhover), and clicking opens a centered **About** dialog sharing the same
version and legal section as **Settings → About**. The logo locks while the
timer is active, restores `CubeLab` behind the open dialog, blocks timer Space
input while About is open, and returns focus on close across Timer, Analytics,
and Training. No storage or backup format changed.

Typecheck, 41 focused unit and version tests across five files, 19 focused
Chromium cases (`cstimer-layout`, `legal`, `accessibility`), visual screenshot
and axe checks across dark/light themes and 320 px mobile, and the normal
production build passed. Lint reported 21 pre-existing warnings and 0 errors.
No full browser matrix or live Drive run.

## csTimer layout for Analytics and Training — 2026-12-19

When **Settings → Appearance → Timer layout** is set to **csTimer layout
(experimental)**, Analytics (Solves and Algorithms) and Training (Training Hub
and the active Training workspace) now use the same csTimer workspace shell,
tinted backdrop, flush top command bar, and aligned left rail below the dock.
The upper-left six-button dock and CubeLab logo remain in the exact same
position and layout across Timer, Analytics, and Training (Tools stays in place
and disables off Timer). Active Training sessions reuse the segmented clock and
resizable sidebar width handle. The Draw Scramble tool panel header also
truncates its title at narrow widths so the 2D/3D switch stays inside the panel.
No storage or backup format changed.

Typecheck, 70 focused unit tests across seven files, 36 focused Chromium cases
(`cstimer-layout`, `cstimer-solves`, `training-hub`, `draw-scramble`,
`settings-redesign`), and the normal production build passed. Visual screenshot
review covered Timer, Analytics (Solves, Customize, Algorithms), Training Hub,
and active Training in light and dark themes across 1440×900, 1280×720, and
390×844 viewports (plus 320 px overflow checks). Lint reported 21 pre-existing
warnings and 0 errors. No full browser matrix or live Drive run.

## Experimental Solves panel — 2026-12-19

The centered solve dialog now copies the time directly from the digits.
The scramble keeps its copy icon and changes color on hover. Keyboard
focus keeps the outline. The scramble has no underline. The single report copies
the full result. Penalty changes save silently. The selected penalty stays
highlighted, and failed saves still display an error. Time, scramble and
report copies use temporary notifications. Successful scramble copies
respect the csTimer logo setting. The dialog stays open and keeps drafts.

Typecheck, 28 focused unit tests, seven Chromium cases and the production
build passed. Checks covered notification dismissal and expiry, stable
dialog size, clipboard errors, penalty edits and Undo. Lint reported 21
existing warnings. No full browser matrix or live Drive run.

Settings → Statistics → Solves panel offers a compact table with optional
ao5 and ao12 columns. Each average opens the window ending at that solve.
The csTimer solve menu switch alone controls clicks on solves in both
layouts. With it off, both use the anchored CubeLab menu. Settings v22
keeps both experiments off by default. The table starts with both
columns visible. Retry reuses a matching scramble and keeps the live queue.

The menu correction passed typecheck, 93 focused Vitest cases, 14 Chromium
cases and a production build. Tests cover all four panel/menu combinations,
including the anchored menu on a 320 px screen with 7,000 solves.
Lint reported 21 existing warnings. No data format changes.

For the initial release, typecheck, focused Vitest, 292 data checks, 45 Chromium cases and the normal
production build passed. Nine affected Chromium cases passed again after
final edits. Coverage included a 7,000-solve mobile history, saved settings,
modal keyboard isolation, failed comment writes, deletion and Undo, tab
coordination, timer response, native and simulated Drive restore. Lint
reported 21 existing warnings. No full browser matrix or live Drive run.

## csTimer layout — 2026-12-18

Settings → Appearance → Timer layout offers an experimental csTimer option.
The desktop clock sits behind Scramble, Sessions, Statistics, Solves and Tools.
The dock and Times column share the default workspace’s 10 px left margin.
Settings, Backup, Tools, Timer, Analytics and Training are one click away.
Scramble and Times close independently. Their visibility and the resizable
Times width are local to this browser. The footer follows the timer colour.

Settings v21 preserves v20 layout choices and adds five csTimer-only logo
message switches. Session records compare against the current session.
Personal records compare against the same event across all sessions, with
average windows kept within each session. For a given metric, a personal
record takes priority when both announcements are enabled. The logo separates
record names with commas and queues different records and successful scramble copies, with a still alternative
for reduced motion. The other layouts retain the saved choices.

Typecheck, focused Vitest, 290 data checks and the production build passed.
Focused Chromium checks covered layout, mixed records, Settings, large-session
timing and simulated Drive backup and restore. A Firefox preview check covered
the switches and a timed solve through the logo's return. Lint reported 21
existing warnings. No full browser matrix or live Drive run.

## Settings type-to-search — 2026-12-18

Typing a character while Settings is open focuses the search field and includes
that character. Text fields, dropdown typeahead, and Space on a control keep
their own keys. No stored format changed.

Typecheck, 25 Settings unit tests, and a normal production build passed.
Five existing Chromium settings cases passed, and the new type-to-search
case passed after it stopped typing into a field hidden by the results.
Lint reported 21 existing warnings. The new case typed into hold time,
toggled inspection with Space, used dropdown typeahead, then typed `insp`
from the Timer category. A local browser check confirmed search received
`insp` and a later digit stayed in hold time. No full browser matrix or
live Drive run.

## Merged Timer workspace — 2026-12-17

Settings → Appearance → Merged workspace (experimental) draws the scramble,
timer, session, statistics and solve list as one panel. The floating tools
panel keeps its own frame. The choice starts off. Settings schema v19 stores
one boolean, `mergedWorkspace`. Older records migrate to separate panels.

Typecheck, lint, 219 focused unit tests, 287 data checks and five Chromium
settings cases passed. The new case checked desktop and 320 px frames, tool
panel separation, reload and turning the layout back off. Isolated Chromium
also inspected the light layout at desktop and phone width with the tools
panel open, and confirmed Training keeps its own panels. Lint reported 21 existing warnings. No full browser matrix or live Drive run.

## Timer Time Distribution — 2026-12-19

Time Distribution keeps Range, Count and Streak/Total in three columns
down to 150 × 170 px. The phone default now respects the same minimum
width. Tight layouts reduce spacing, then omit grouping commas if needed.
Long ranges can wrap at the dash. The table keeps the 10 px floor, never
scrolls and hides the slowest ranges first when height runs out.
Calculations still use the full session. No stored format changed.

Typecheck, 14 focused unit and release tests, 292 data checks, eight
Chromium tools cases and the production build passed. Isolated Chromium
and Firefox checks covered every integer width from 150 to 280 px with
10,000 synthetic solves and three-digit ranges. Lint reported 21 warnings
in unchanged files. No full browser matrix or live Drive run.

**2026-12-17 verification.** Typecheck, 87 focused unit and release tests, 285 data checks, eight distinct
Chromium tools and timer-response cases across targeted runs, and the normal
production build passed. Lint reported 21 existing warnings. Isolated Chromium
checked six synthetic reference rows at 1350 and 320 px, including a 150 × 170
resize. Three stops per condition in the local build measured keydown to idle
DOM medians of 7.3 ms closed and 4.6 ms open at 7,000 solves, and 8.6 ms
closed and 9.2 ms open at 10,000 solves. These small samples exclude paint
and storage latency. No full browser matrix or live Drive checks.

## Timer Scramble bar — 2026-12-17

The Timer shows the puzzle type badge, moves and controls in one undivided
bar with more vertical padding. The moves sit below the badge and controls
inside the same panel on narrow screens. The app still exposes Scramble as
an accessible heading.

Typecheck, 20 focused component and version tests, seven Chromium cases and
the normal production build passed. Lint reported 21 existing warnings.
Isolated Chromium checked the built release at 1440 and 320 px, including
copying the moves, browsing history and opening Draw Scramble.

## Fullscreen Timer border — 2026-12-17

The Timer keeps its theme border color while fullscreen, so returning to the
workspace after a solve no longer flashes a near-white border in Dark Blue.

Production build and 14 versioning tests passed. Isolated Chromium checks
covered Space and mouse stops, the keyboard focus indicator, and one recorded
solve per stop.

## Data & backups and Settings search — 2026-12-17

Settings now presents file actions, Drive, csTimer import, recovery and data
management inline. The homepage shortcut shares the same controls.
Restore latest and individual older backups both require review before
download. Search edits matching dropdowns and toggles in place. Grouped
results such as Visible rows jump to a temporarily highlighted section.
No storage or backup format changed.

Typecheck, 176 focused unit tests, 285 data-safety checks, 43 distinct
Chromium cases across targeted runs and a normal production build passed.
Lint reported 21 existing warnings. Checked 320–1280 px layouts, light and
dark themes, mock Drive restore selection and cancellation, file imports,
typed resets and keyboard focus. Stabilized the csTimer test by waiting
for its baseline solve to commit. Migration assertions now use the current
Settings schema constant. No full browser matrix or live Drive run.

## Settings navigation — 2026-12-17

Settings uses one scrolling list. Category shortcuts track the visible section.
Appearance includes inline color and scramble controls. Statistics includes
panel and Time Trend controls.

Typecheck, 98 focused unit tests, 24 distinct Chromium cases across targeted
runs, normal production build and diff checks passed. Lint reported 22 existing
warnings. Inspected light and dark layouts and checked widths down to 320 px.
Browser checks used synthetic data and mock Drive. No full browser matrix or
live Drive run.

## In-place Statistics reordering — 2026-12-17 (0.07.261217:2)

Reorder columns now closes Settings and highlights the existing Timer panel.
Columns follow the pointer and slide into place. The surrounding controls
and timer stay inactive until Done or Escape. Global preferences open from
the header. Session settings remain separate.

Typecheck, build, 57 focused unit tests and 19 distinct Chromium cases passed
across targeted runs. Lint reported 22 existing warnings. Inspected desktop
and 320 px layouts. One emulated touch run timed out on Done, then a repeat
and five consecutive drag and close cycles passed, including reload.
No full browser matrix or live Drive run.

## Statistics column order — 2026-12-17 (0.07.261217:1)

The experimental csTimer table supports drag-only column reordering with
live preview. The order is browser-local. Settings and backups are unchanged.
Typecheck, production build, 17 StatsPanel tests and 13 distinct Chromium
statistics cases passed across focused runs. Lint reported 22 existing
warnings. Inspected light and dark layouts and tested touch dragging at
320 px with a hidden metric. No full browser matrix or live Drive run.

## Histogram labels and Statistics table — 2026-12-16 (0.07.261216:5)

Color-matched labels sit above the bars with connectors to the mean and median.
The csTimer Statistics table no longer has a dashed border. Verified in Chromium.
Focused Chromium regression, 56 analytics tests, typecheck and production build
passed. Lint reported 22 warnings. Inspected close, equal and reversed markers
in Chromium at desktop and narrow widths.

## Solve time distribution — 2026-12-16 (0.07.261216:4)

Mean and median markers now use the same equal-width intervals as the bars,
including grouped extremes. Statistics and solve data are unchanged.
The focused Chromium regression failed before the fix and passed afterward,
including edge-bar drill-down. Typecheck and 56 analytics tests passed.
Lint reported existing warnings.

## Training session continuation — 2026-12-16 (0.07.261216:3)

End session commits directly. Timer and Analytics show one confirmation
action. The Hub can reopen the latest nonempty session after its report.
Training v1 uses existing timestamps and accumulated pause time. No migration.

Typecheck, lint (22 warnings), 96 focused unit tests, 285 data checks,
eight distinct Chromium cases across focused runs, production build and
diff checks passed. Fixed tests to open the Training settings category and
wait for committed attempts. Checks included reload, repeated breaks,
failed saves, report delivery and a local production-build smoke test.
No full browser matrix or live Drive run.

## Statistics visibility and sizing — 2026-12-16 (0.07.261216:2)

Timer shows Single after one solve and rolling rows when the next attempt
can complete the window. The first valid average establishes a PB. Cards
and the csTimer table share these rules and fill the resized panel. The
Timer Statistics count and header context were removed. Timer and Training
keep Statistics at least as tall as its header, rows and competition footer.
Short windows scroll the surrounding sidebar.

The short-window and row eligibility regressions failed before their fixes.
Typecheck, lint (22 warnings), 81 focused unit tests, 285 data checks,
25 targeted Chromium cases, build and diff checks passed. Isolated local
production-build checks covered four and five solves, both layouts and
divider resizing. Full browser matrix and live Drive were outside this patch.

## Experimental statistics table — 2026-12-16 (0.07.261216:1)

Settings → Statistics can switch the Timer between cards (default) and a
compact csTimer table. Both use the existing row, metric, precision and
trimming preferences. Settings v18 saves only one new boolean. See the
[storage review](tests/fixtures/storage/README.md).

Typecheck, lint (22 warnings), 285 data checks, focused panel, Settings,
statistics, backup and repository tests, and the normal build passed.
All 22 focused Chromium cases passed, including shared metrics across
reloads, native import, mock Drive restore and multi-tab coordination.
Production preview checks at 1280 px (light) and 320 px (dark) showed all
five metrics without overflow for the sample session. The full browser
matrix and live Drive were outside this change.

## Final time, Settings search and inspection — 2026-12-15

Settings v17 defaults to centiseconds for stopped Timer and Training results.
Enable **Use milliseconds** to show three decimal places. Settings and
welcome setup share the three hold presets and support custom durations.
Search jumps to matching settings across
categories. Escape and Reset during inspection advance one scramble without
saving a solve. See the [storage review](tests/fixtures/storage/README.md).

Typecheck and lint passed (22 warnings). All 284 data checks and the 93
focused backup, formatting, Timer, Training and Settings tests passed.
The hold preset follow-up passed 32 component tests and four Chromium cases.
The original 14 focused Chromium cases
passed, including inspection cancellation, precision after reload, backup
restore, keyboard focus and large-session stops. Production preview checks
at 320 and 1280 px also covered searching by unselected option.

<details>
<summary>Focused verification commands</summary>

```bash
npm run typecheck
npm run lint
npm run check:data
npm test -- src/hooks/useSettings.test.ts src/components/RecoveryCenter.test.tsx src/lib/{backup,fullBackup,format}.test.ts src/timer/machine.test.ts src/hooks/{useTimer,useScramble}.test.ts src/components/{TrainingPage,TimerStage}.test.tsx
npm test -- src/components/SettingsDialog.test.tsx
npm test -- src/components/SettingsDialog.test.tsx src/components/AppearanceControls.test.tsx
npm test -- src/lib/{backup,fullBackup,format}.test.ts src/components/{TrainingPage,TimerStage,SettingsDialog,AppearanceControls}.test.tsx
npm run test:e2e -- e2e/timer.spec.ts e2e/statistics.spec.ts e2e/full-backup.spec.ts e2e/timer-response.spec.ts --project=chromium --workers=4 --grep 'fullscreen timer keeps|search finds|settings dialog contains|narrow mobile layout keeps|whole seconds|tenths and hidden|enables all metrics|backup export and import|full-backup.spec|timer-response.spec|inspection supports'
npm test -- src/components/{SettingsDialog,Onboarding}.test.tsx
npm run test:e2e -- e2e/timer.spec.ts e2e/onboarding.spec.ts --project=chromium --workers=4 --grep 'custom Space hold|Start Fresh creates|onboarding respects reduced motion|narrow mobile layout keeps'
npm run build
git diff --check
```

</details>

## Running display and statistics — 2026-12-15

Whole seconds shows no decimals while running in Timer and Training. Stopped
results default to hundredths. The mo3 row omits WPA and retains BPA and Target.
All 97 focused unit tests and six Chromium cases passed after correcting
the statistics test's stale settings version expectation.

## Timer input — 2026-12-15

Settings v16 adds Keyboard (default), Mouse and Both for Timer and Training.
Touch remains available in all three modes. Mouse disables any-key stopping
without clearing the preference. The [storage review](tests/fixtures/storage/README.md)
covers upgrades and rollback. Typecheck, lint (22 warnings), 283 data checks,
187 focused unit tests and 26 Chromium cases passed. The 7,000-solve case
passed after the browser test helper began reading counts and solve blocks
in one IndexedDB transaction. Touch was emulated in Chromium.

## Welcome setup — 2026-12-15

The csTimer preview explains MISC on hover or focus. Main Event excludes
MISC and is skipped for MISC-only imports. Start Fresh and csTimer setup
link Drive without a restore prompt, including after a listing retry.
Manual restore and returning-user offers remain available. Typecheck, lint
(22 warnings), focused onboarding, import, migration and backup unit tests,
13 Chromium onboarding cases and seven follow-up Chromium Drive cases
passed with synthetic data and mock Drive. No live account was used.

## Timer controls — 2026-12-15

The scramble text copies on activation. Last and Next browse the current
event’s in-memory history. Solves keeps scrolling with its scrollbar hidden.
Large solve lists stay windowed. Typecheck, lint
(22 warnings), 31 focused unit tests and 10 Chromium cases passed, including
recording a revisited scramble and scrolling, deleting and undoing in a
2,000-solve fixture. The scrollbar follow-up passed 282 data checks, two
SolveHistory tests, three Chromium history checks, a visual wheel-scroll
check and the normal production build.

## Multi-tab release — 2026-12-14

Multiple tabs can record solves and share history. Each timer keeps its own
session selection and scramble. The latest committed comment and penalty win
independently. The [preview checks](https://github.com/Scatter97/CubeLab/actions/runs/49201889959)
passed 1,483 unit tests, 15 multi-tab browser cases and 121 broader Chromium
cases with five retries. Both legal-page updates below are preserved.

## Legal page copy — 2026-12-14

Removed the technical paragraph from both Contact sections. Isolated Firefox
checks confirmed the text is gone and all three footer links remain on each
page. Visual inspection and `git diff --check` passed.

## Legal page navigation — 2026-12-13

Privacy and Terms now share a sticky Back to timer link, footer return link,
document switcher and mobile section menu. The legal text is unchanged.
Passed production build, lint (22 warnings), diff checks and isolated Firefox
checks of section jumps, header return links and horizontal overflow on both
pages at 320, 390, 768 and 1280 px. The Chromium legal spec could not start
its preview server. Direct Chromium launch failed with sandbox EPERM.

## Welcome route — 2026-12-13

First-run setup uses `/welcome`. Completion, skipping and returning visits
replace the URL with `/` without remounting. Legal links remain on Welcome
and Settings → About. Google Auth Platform branding is configured separately.

Passed `npm run typecheck`, `npm run lint` (22 warnings), `npm run build`,
`git diff --check` and 48 focused tests. Browser cases did not start because
Vite preview could not bind port 4173 (EPERM). Commands used for the tests:

```sh
npm test -- src/hooks/useWelcomeRoute.test.ts src/lib/onboarding.test.ts src/components/Onboarding.test.tsx src/components/SettingsDialog.test.tsx
VITE_DRIVE_MOCK=true npm run test:e2e -- e2e/onboarding.spec.ts e2e/legal.spec.ts e2e/timer.spec.ts --project=chromium --workers=4 -g 'Start Fresh creates|Skip Setup persists|interrupted onboarding|reopened setup|welcome visits|serve both standalone|Settings → About|opening a legal page|installed app loads scrambles'
```

## Multi-tab feature preview — 2026-12-13

Shared compatibility locks permit concurrent tabs. See the
[storage and integration review](docs/development/MULTI_TAB.md). Keep the
separate legal update on master when merging. No production release here.

Local verification used Node 26 and the installed locked dependencies.
Typecheck, lint (22 warnings), build and git diff --check passed.
The simulated two-writer run retained all 2,000 solves. Five writers retained
225. A temporary 10,000-solve repository probe retained 24 additional saves
across a single writer and alternating writers. Browser latency at scale
remains unverified. The native preview server failed with listen EPERM on
127.0.0.1:4173. GitHub Actions runs the browser tests sequentially with four
workers, synthetic data and mock Drive. See the branch workflow for the
exact browser commands and results. No live Google account was used.

After the first full local run, the Drive fixtures were updated for IndexedDB
and the migration failure path repaired. The diagram tests could not spawn
Node locally. Both generator checks passed when invoked directly. Local
reruns passed 1,474 tests excluding that file, then 88 focused tests after
the pending-save and restore-review lock changes, plus 282 data checks.
The branch run then passed all 1,483 unit tests and five multi-tab cases on
each browser. A broader Chromium pass identified restore focus, an ambiguous
settings selector and a worker-refill race. The follow-up restores focus after
React re-enables the row, adopts restored data without another autosave, scopes
the selector and checks worker cleanup after refill. The four local test files
for DriveRestore, useSessions, useSettings and useDurableReplacement passed
73 tests. Refer to the latest branch run for final browser results.

```sh
npm run typecheck
npm run lint
npm test
npm test -- --exclude src/lib/training/diagrams/svgAssets.test.ts
npm test -- src/hooks/useSessions.test.ts src/lib/repository/multiTab.test.ts src/components/DriveRestore.test.tsx src/lib/fullBackupDrive.test.ts src/hooks/useDurableReplacement.test.ts src/lib/repository/repository.test.ts
npm run check:data
node scripts/training/generate-diagrams.mjs --preview --check
node scripts/training/generate-diagrams.mjs --all --check
npm run build
git diff --check
```

## Timer footer — 2026-12-13

Removed the Appearance timer preview and the fallback count. Missing progress
preferences default to on. Explicit choices and settings v15 remain intact.
The averages use a centered grid area independent of both side groups.

Typecheck, lint (22 warnings), focused SettingsDialog, Onboarding, useSettings
and storage tests (122 passed after correcting the opt-out fixture),
check:data (282 passed), production build (chunk warning) and diff checks passed.
The Chromium session-management case matching `shows optional session summaries`
could not start. Preview binding returned EPERM on 4173 and Chromium launch
was blocked by the sandbox. Browser layout remains unverified.

## Timer display — 2026-12-13

Settings v15 adds `showTimerProgressBars`. Settings v1–14, unversioned
IndexedDB records and native v1 backups missing it default to visible.
The frozen v15 fixture disables both bars. Tests cover invalid values, failed
writes, future versions and round trips. Archive and recovery rules stay
unchanged. Complete Drive v1 checks the original digest before filling
missing display defaults for comparison. Training v1 is unchanged.
Older builds reject v15 envelopes, may lose the preference on unversioned
writes and may reject new Drive files. Use a current build for restore.

Verification passed with `npm run typecheck`, `npm run lint` (22 warnings),
`npm run check:data` (282 tests), `npm run build` (chunk size warning)
and `git diff --check`. Focused `npm test --` runs covered TimerStage,
SettingsDialog, backup, fullBackup, TrainingPage, fullBackupDrive, useTimer
and repository (102 tests). TimerStage passed on rerun after fixing the
formatter call. The following browser command stopped before any cases ran.
The preview server received EPERM on port 4173 and direct Chromium launch
also failed with a sandbox permission error.

```sh
VITE_DRIVE_MOCK=true npm run test:e2e -- e2e/{timer,storage-safety,full-backup,average-trimming,training-backup}.spec.ts --project=chromium --workers=4 -g 'tenths and hidden|fullscreen timer|backup export and import|pre-upgrade archive|Settings offers restore|first-run onboarding offers|trimming migrates|native backup includes'
```

## Fullscreen timer — 2026-12-12

The main timer now fills the viewport for inspection, arming and solving.
Stopping or cancelling returns to the existing workspace. Without inspection
the scramble remains visible until ready. Settings → Timer → Fullscreen timer
restores the original layout when disabled. Training is unchanged.

Settings v14 adds the global `fullscreenTimer` boolean.
Older settings (v1–13), IndexedDB records and native v1 backups without it
default to on. The new frozen v14 fixture opts out. Repository,
Training, native and complete Drive envelopes remain at v1. For old Drive
files the reader verifies the original digest first and allows only this
missing default during the exact comparison. Tests cover invalid values,
failed writes, future versions and backup round trips. Legacy migrations
retain their existing archive and
recovery checks. Older builds reject v14 settings envelopes and may drop
the preference from unversioned records or refuse newer Drive snapshots.
Use an updated build to restore those snapshots.

Typecheck, lint (existing warnings), production build, 156 focused tests and check:data
(281 tests) passed. Firefox passed 20 focused repository cases and three
additional viewport, zoom and mock Drive checks using intercepted build
assets. A Drive restore cancellation focus assertion also failed on
unchanged master 5fcf28f. The fullscreen preference survived native import,
mock Drive restore and reload. The sandbox blocked preview listening and
Chromium launch. Retries disabled service workers and Web Audio. Physical
touch devices, audible output, offline installation and live Drive were
not exercised.

## csTimer MISC reclassification — 2026-12-11

After replacement, completion and Undo recovery, startup checks eligible
MISC sessions against the import map before opening the timer. A single
revision-checked IndexedDB write saves all changes. A failed write leaves
the previous history in place for retry. Sessions v7, repository v1, native
and Drive backup formats, Training and recovery archives are unchanged.
Restored data is checked on the next startup. Downgrading does not undo
reclassification. Older builds may treat unfamiliar event IDs as MISC.

Typecheck, lint (unrelated warnings), production build, 174 focused tests
and 279 data-safety tests passed. Three Firefox cases covering startup,
reload and csTimer imports passed with intercepted production assets.
The sandbox blocked Chromium startup and preview server listening.

## Inline Analytics customization — 2026-12-11

Customize previews visibility and order in place. The overview stays pinned,
hidden analyses remain editable, and only Done persists layout changes.
Typecheck, lint (unrelated warnings), production build and 31 focused Analytics
component/settings tests passed. Two Firefox Playwright cases passed using
intercepted production assets, covering drag order, visibility after reload,
reset and mobile cancellation. The sandbox blocked preview listening and
Chromium startup. Touch drag and cancellation were simulated in component tests.

## Analytics filters and case scrolling — 2026-12-11

Select portals inherit accent tokens on open. Session type defaults to “All types”.
Typecheck, lint (warnings), build and 32 focused tests passed locally. Isolated
Firefox checks with synthetic history verified violet menu selection, matching
filter heights and keyboard access to OLL 57 without page movement at 1440×900,
1280×720 and 390×844. Full browser suites were not run.

## Analytics loading layout — 2026-12-11

The Solves fallback uses the active event's session lengths to estimate available
averages and follows visible section order. Algorithms has its own summary and
chart placeholders. Typecheck and build passed locally, lint reported warnings,
and 26 focused Analytics and skeleton tests passed. Isolated Firefox renders at
390, 1024 and 1280 CSS pixels fit without horizontal overflow with reduced motion.
The full route transition was not measured.

## Google Drive restore confirmation and connection offer — 2026-12-10

The owner approved replacing the one-click restore behavior with a CubeLab
popup in Settings → Data and returning-user onboarding. A manual Restore
click reviews the selected file; a new explicit Google connection with a
successful nonempty listing opens the same dialog in selection mode, with the
newest backup selected. Current and incoming sessions, solves and Training
counts are shown. **Restore backup** alone starts the download; neither flow
requires a typed phrase or a second dialog. Restore later keeps the account
connected and local data in place. Ordinary list refreshes do not repeat the
offer; an empty or failed listing does not open it.

The controller binds confirmation to the reviewed repository revision and the
exact file ID, consumes it once, verifies listed counts against the downloaded
snapshot and retains the staged generation/activation boundary. Timer,
Training, pending Undo and pending-completion guards remain in the commit
path. Automatic backup waits during review and restore; cancellation or
failure keeps a due count without uploading until a later committed timer
solve or a manual backup. Success resets the count and advances onboarding only
after commit. No backup format, schema, OAuth scope or retention limit changed.

Verification on the current `chore/codebase-modernization` working tree:

```bash
npm run typecheck    # passed
npm run lint         # passed; existing warnings
npm test -- src/components/DriveRestore.test.tsx src/components/Onboarding.test.tsx \
  src/components/ConfirmDialog.test.tsx src/lib/fullBackup.test.ts \
  src/lib/fullBackupDrive.test.ts src/lib/repository/repository.test.ts \
  src/lib/backupSchedule.test.ts src/lib/driveCoordination.test.ts \
  src/hooks/useDurableReplacement.test.ts
# 71 passed across 9 files
npm run check:data   # 279 passed across 15 files
VITE_DRIVE_MOCK=false npm run build  # passed; normal production/PWA output
# After adding real empty-list regressions and a due-schedule success assertion:
npm run typecheck
npx oxlint src/components/DriveRestore.test.tsx
npm test -- src/components/DriveRestore.test.tsx  # 13/13 passed
```

The focused files now account for 73 passing tests (13 final restore cases
plus 60 unchanged cases in the other eight files). Memory Drive and isolated
IndexedDB exercise both entry points, exact older-file selection, cancellation,
duplicate confirmation, stale revisions, listing errors and retry, empty
accounts, corrupt bytes, interrupted staging, pending Undo, the automatic
backup boundary and reload of committed data. The reviewed-metadata mismatch
regression also passes. Other destructive confirmations remain unchanged.

`npm run test:e2e -- e2e/full-backup.spec.ts e2e/onboarding.spec.ts --project=chromium --workers=4`
was attempted and failed before running the tests. `--list` discovered all
16 cases. A direct preview bind failed with `listen EPERM 127.0.0.1:4173`;
an isolated Chromium launch also failed with a sandbox shutdown permission
error. Native browser focus, responsive layout and the end-to-end popup flows
still require verification. The full browser matrix and live Drive validation
were not run. The M4 release recommendation remains NO-GO.

## Superseded one-click Google Drive restore — 2026-12-10

Before the confirmation change above, Settings → Data and first-run onboarding
showed the replacement scope beside each backup list and clicking a backup's
**Restore** button immediately started the verified download and staged
IndexedDB replacement. The local revision was captured at the click, and
success and onboarding progression followed the generation commit. The
verification record for that earlier behavior is retained below.

`npm run typecheck`, `npm run lint` (warnings), and `npm run build` passed.
The following focused Vitest command passed all 48 tests across seven files:

```bash
npm test -- src/components/DriveRestore.test.tsx src/components/Onboarding.test.tsx \
  src/lib/fullBackup.test.ts src/lib/fullBackupDrive.test.ts src/lib/repository/repository.test.ts \
  src/lib/backupSchedule.test.ts src/lib/driveCoordination.test.ts
```

Both entry points were exercised with synthetic sessions, memory Drive, and
in-memory IndexedDB. Connecting and clicking row text performed no download.
Corruption and interrupted staging preserved local sessions. Repeated clicks
on the chosen backup started one restore, no upload was issued, and reopening
the database recovered the committed sessions.

`npm run test:e2e -- e2e/full-backup.spec.ts e2e/onboarding.spec.ts --project=chromium --workers=4`
was attempted. Playwright discovered 16 cases with `--list`; the workspace
denied loopback access to the preview server and Chromium startup. Browser
verification is pending. Live Drive validation remains with the owner.

## M4 qualification checkpoint — 2026-12-09

**Release recommendation: NO-GO.** IndexedDB is the local authority. Chromium
covers the backup, restore, and offline paths. The 15 Firefox failures that
remain also fail on master `3bca9a7`, so they are pre-existing and stay listed
on their own below. WebKit later ran in an isolated Ubuntu 24.04 userland:
266 passed, 12 failed, and 5 Chromium-only skips. Eleven of those failures
also fail on master and stay listed with the 15 pre-existing Firefox
failures below. The session-merge focus failure was fixed afterward; that
case now passes in WebKit and Chromium, including its solve-field checks.
Live Google Drive was not run. The 64 MiB JSON backup cap stays. The command
log in this section is the earlier same-day record and is unchanged.

Defects fixed during this review:

- After a restore, deleting solves that empty a block used the unscoped
  IndexedDB key, so reopening the database failed validation.
- A fresh session omitted its default event. The complete-backup round trip
  treated that as corrupt and refused to upload.
- The 25/100 counter advanced in storage, but the backup hook never heard it,
  so an automatic backup did not start.
- Overlapping session saves could report success for a snapshot that was not
  the one committed. Direct edits now run one at a time and are acknowledged
  after the IndexedDB write.
- Site reset left the open database connection up, so delete never finished.
  The connection now closes, including on another tab's reset signal.
- A prepared replacement ignored the Drive write lock once IndexedDB was
  active. Startup now waits for that lock before rolling back.
- A failed Undo stayed in `cubelab:recovery:v1` and was not replayed into
  IndexedDB on the next open.
- Closing the database during site reset let a settings or session effect
  write `cubelab:sessions:v1` back. Those saves now stop while a reset is in
  progress. Firefox site reset then passed.
- A failed Training save returned a promise that the retry and delete paths
  treated as immediate success, so the timer stayed unprepared and the
  details dialog did not reopen.
- Appending one solve serialized and parsed the whole collection, and compared
  every saved solve as JSON, before writing the tail block. A reference-stable
  append now validates only the new solves and leaves the committed JSON cache
  until something reads it. The IndexedDB transaction is still required before
  the save is acknowledged.

```bash
npm run typecheck    # passed 2026-12-09
npm run lint         # passed 2026-12-09; existing warnings only
npm test             # 119 files, 1421 tests passed
npm run check:data   # 15 files, 279 tests passed
# focused unit files after the repository/recovery edits: 5 files, 65 tests passed
PLAYWRIGHT_WORKERS=4 npx playwright test --project=chromium --workers=4
# 283 passed (6.3m) on 2026-12-09 after the append fast path
# Earlier the same day: 282 passed, 1 failed because average-trimming read
# IndexedDB before a 1,005-solve migration finished. That spec then passed.
PLAYWRIGHT_WORKERS=4 npx playwright test --project=firefox --workers=4
# 262 passed, 16 failed. Site reset was one of them; after the reset guard,
# e2e/site-reset.spec.ts passed 4/4 on Firefox. The other 15 failed again with
# two workers: 11 mobile per-event tests never received a new scramble, plus
# statistics wrap, sidebar clamp/wrap, and session-list drop position.
PLAYWRIGHT_WORKERS=4 npx playwright test --project=webkit --workers=4
# 283 failed to launch. Playwright asked for libicu74, libxml2 and libflite1.
# This Arch host has ICU 78 and libxml2.so.16, and no libflite.
```

Chromium production preview, which is what Playwright serves, passed
`e2e/competition.spec.ts` offline competition, `e2e/timer.spec.ts` offline
scrambles, and `e2e/training.spec.ts` offline Training. The focused
`e2e/full-backup.spec.ts` cases passed earlier: manual backup, cancel,
confirmed restore, a corrupt file, an old snapshot name, two browser contexts
through mock Drive, and one upload at 25 solves with no upload at 24.

Synthetic history in the integrated repository, Chromium, Vite dev server.
Each tail sample appends one solve and saves through `saveSessions`. Backup
times include compression. Restore is `replacePortableData` of the sealed
snapshot. The first row of each size is before the append fast path; the
second is after it. The phase times are one extra serialize and parse of the
appended collection, which the fast path no longer does on each save.

| Solves | Populated startup | Bulk save | Tail save | Serialize | Parse | Gzip | Backup / restore |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 10,000 before | 0.67 s | 49 ms | 17–40 ms | — | — | 88,819 B | 286 ms / 159 ms |
| 10,000 after | 1.28 s | 26 ms | 1.2–5 ms | 3 ms | 13 ms | 88,814 B | 298 ms / 127 ms |
| 100,000 before | 1.43 s | 177 ms | 141–199 ms | — | — | 874,702 B | 1.77 s / 0.67 s |
| 100,000 after | 1.38 s | 215 ms | 9.5–24 ms | 47 ms | 96 ms | 874,696 B | 1.97 s / 0.95 s |
| 1,000,000 before | 4.74 s | 1.58 s | 1.63–1.90 s | — | — | not created | JSON rejected |
| 1,000,000 after | 5.95 s | 1.15 s | 37–81 ms | 259 ms | 1,265 ms | not created | JSON 122,794,649 B rejected |

At 1,000,000 solves the old tail save matches the parse (1.27 s) plus serialize
(0.26 s). React state and statistics were not on that path: the probe called
`repository.saveSessions` directly. The per-solve canonical JSON comparison
was also on the old append check; identical object references now skip it.
Storage estimates were 299 KB, 2.2 MB and 41.7 MB. Heap after the later run
was 56 MB, 193 MB and 1.55 GB. The 64 MiB cap is unchanged. Scaling the
measured JSON size still puts this synthetic shape near 547,000 solves.

### 64 MiB JSON cap

The cap is not a schema version. It is the decompression ceiling paired with
the 16 MiB gzip cap: a small compressed file must not expand without bound,
and `JSON.parse` of the result allocates several times the string size.
Raising it would let this build write backups that older builds reject, and
it would raise the memory a restore can force. A million of these solves
already used about 1 GB of heap before the backup was rejected. The review
does not justify increasing the limit. The constant stays 67,108,864 bytes.

### Firefox comparison with master `3bca9a7`

Isolated worktree `/home/joshua/Projects/cubelab-master-baseline`, Firefox,
four workers, 2026-12-09. Result: **1 passed, 15 failed**. The pass was mobile
3×3. The same 15 failed on this branch before and after the backup work, except
site reset, which was a branch regression and now passes. These 15 are
pre-existing:

- `e2e/session-management.spec.ts` — recalculates the drop position when the session list scrolls under a held pointer
- `e2e/sidebar-resizable.spec.ts` — clamps at the content-aware minimum and maximum without hiding rows
- `e2e/sidebar-resizable.spec.ts` — keeps wrapped metric groups intact at the measured minimum
- `e2e/statistics.spec.ts` — wraps complete metric groups for long values without separating labels and values
- `e2e/timer.spec.ts` mobile per-event coverage for 2×2, 4×4, 3×3 OH, 5×5, 6×6, 7×7, Pyraminx, Skewb, Square-1, Clock, and Megaminx. Each stops in `waitForFreshEventScramble`.

### WebKit

Direct launch on this Arch host stayed environment-blocked in the earlier run.
Playwright's WebKit build asks for `libicu74`, its expected `libxml2` soname,
and `libflite1`. This Arch host has ICU 78 and `libxml2.so.16`, and no
libflite. `docker` and `podman` are not installed. System libraries were not
modified. The isolated userland run is recorded in the next section.

The 1,000,000-solve save stayed local. The JSON cap is the binding limit for
this shape; the 16 MiB gzip cap was not reached. Scaling the measured JSON
size puts the cap near 547,000 of these synthetic solves. That boundary was
not searched. Live Google Drive validation remains unauthorized. The procedure is
[docs/development/LIVE_DRIVE_VALIDATION.md](docs/development/LIVE_DRIVE_VALIDATION.md).
`npm run validate:drive` refuses to run.

## M4 WebKit userland and live Drive — 2026-12-09

**Release recommendation remains NO-GO.** No application code was changed in
this pass. Arch system libraries were not modified. The earlier Chromium,
Firefox, unit, data-check, and capacity records above stay as written.

WebKit 27.2 (`webkit-2370`, Playwright 1.64.1) ran inside an Ubuntu 24.04.5
rootfs at `/var/tmp/cubelab-webkit-userland`. `bwrap` is on the host. The
rootfs holds Playwright's Ubuntu 24.04 WebKit library set, including ICU 74,
`libxml2.so.2`, and Flite. The browser process uses that rootfs through a
private mount namespace and a subordinate uid map. Host `/tmp` stayed the
same tmpfs across the runs. `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS` was
not set. Playwright's `ldd` check used Ubuntu's `ldd` from a directory placed
first on `PATH`, so the check saw the Ubuntu libraries. A headless launch
read a page, wrote localStorage and IndexedDB, and took a Web Lock.

```bash
PATH="/var/tmp/cubelab-webkit-userland/bin:$PATH" \
npx playwright test \
  --config /var/tmp/cubelab-webkit-userland/playwright.config.mjs \
  --workers=4
# 266 passed, 12 failed, 5 skipped (9.1m)
```

The config is outside the repository. It builds this branch with mock Drive
and does not reuse an existing preview. The five skips are existing
Chromium-only cases: offline competition, two Draw Scramble canvas checks,
mobile pointer hold, and offline scrambles.

Complete backup, site reset, storage safety, and the offline Training case
passed in this WebKit run. The same twelve titles were then run on master
`3bca9a7` in `/home/joshua/Projects/cubelab-master-baseline`, four workers,
same userland: **1 passed, 11 failed**.

These 11 also fail on master, so they are pre-existing and are not the
Firefox 15:

- `e2e/battle.spec.ts` — two peers race over an open data channel
- `e2e/battle.spec.ts` — a stalled battle scramble times out and can retry
- `e2e/onboarding.spec.ts` — onboarding screens have no serious accessibility violations
- `e2e/session-management.spec.ts` — auto-scrolls a long session list while dragging
- `e2e/session-management.spec.ts` — does not roll back a prepared transaction while another tab holds the write boundary
- `e2e/session-management.spec.ts` — splits a selected range into a new MISC session
- `e2e/sidebar-resizable.spec.ts` — keeps wrapped metric groups intact at the measured minimum
- `e2e/statistics.spec.ts` — wraps complete metric groups for long values
- `e2e/time-trend.spec.ts` — touch pins a PB card and tapping outside dismisses it
- `e2e/training-integrated.spec.ts` — chart-heavy legacy and active history accessibility
- `e2e/training.spec.ts` — Training controls expose no serious accessibility violations

Branch-specific WebKit failure, reproduced alone at one worker after the full
run, then fixed:

- `e2e/session-management.spec.ts` — merges multiple same-event sessions into
  the active destination and preserves every solve field. The merge dialog
  closed and the session button already read Morning, but focus was not on
  that button, so the test stopped before the solve-field assertions. The
  same case passed on master in this userland. Chromium's full run had passed
  it on this branch. The merge dialog was removed while it was still modal.
  WebKit kept the top layer, so the later focus call did not take. The dialog
  now calls `close()` while it is still connected, and the session button is
  focused on the next frame after no modal remains. IndexedDB still commits
  before the merge is published. The focused rerun passed the focus check and
  every following solve-field assertion:

```bash
# WebKit, isolated Ubuntu 24.04 userland, one worker
# 1 passed (4.9s) on 2026-12-09
# Chromium, one worker, the same merge case and the split-session focus case
# 2 passed (2.3s and 2.8s)
npm test -- src/components/MergeSessionsDialog.test.tsx
# 5 passed, including native dialog close before the parent is notified
```

The 11 WebKit failures above and the 15 Firefox failures in the previous
section were not rerun. Live Google Drive is still not run. This branch has
no `VITE_GOOGLE_CLIENT_ID`.
The public deployment's bundle does not contain one, and its Drive control
says the build is not configured. `npm run validate:drive` still refuses to
run. The manual procedure remains
[docs/development/LIVE_DRIVE_VALIDATION.md](docs/development/LIVE_DRIVE_VALIDATION.md).
Use a dedicated test account and synthetic solves. Do not sign in with an
account that already holds real CubeLab backups, and do not delete Drive files
by hand.

## Approved csTimer-style backup redesign — 2026-12-07

On `feature/cstimer-sync` (baseline `3bca9a7`), the owner approved IndexedDB
local authority, manual complete Drive backups with optional 25/100-solve
automatic export, ten retained backups per account, and removal of the old
solve/Training cloud protocols without legacy cloud compatibility.

[Approved implementation plan](docs/development/CSTIMER_STYLE_BACKUP_PLAN.md)
defines the sequential milestones, safety contracts, migration of existing
local data, and verification gates. M1 through M3 are implemented on this
branch and are not merged. M4 was exercised and remains NO-GO.

## M3 automatic backup and legacy sync removal — 2026-12-08

Settings → Data offers automatic backup **Off** (default), **Every 25 solves**,
or **Every 100 solves**. The counter stores newly committed timer solves,
including +2 and DNF, on this browser. It is not part of a backup. A verified
upload clears only the solves included in that snapshot. A failed upload or a
signed-out browser leaves the count unchanged and does not open another Google
prompt. Restore resets the count and does not upload.

First-run onboarding can connect Google Drive and restore one selected complete
backup after `RESTORE FROM DRIVE`. Start fresh and csTimer file import remain.
Connecting and listing do not replace local data. Older `cubelab-backup-*` and
`cubelab-training-*` files are not read or deleted.

Complete backups now include the selected tool, tool-panel open state, timer
and Training panel positions, the scramble view, and Training display
preferences. Tokens, the device id, the backup schedule, Undo journals and
onboarding drafts stay out.

The solve and Training cloud merge engines, schedulers, conflict UI, legacy
cloud readers and their tests were removed. Local Undo, session management,
Training, native file backup and the replacement journal remain. Local deletion
records moved to `cubelab:local-deletions:v1` and
`cubelab:training-deletions:v1`. The removed protocol files total 26,532
lines.

Verification on this change:

```bash
npm run typecheck                       # passed
npm test -- src/lib/backupSchedule.test.ts src/lib/fullBackup.test.ts \
  src/lib/fullBackupDrive.test.ts src/lib/trainingDeletion.test.ts \
  src/hooks/useDurableReplacement.test.ts src/lib/frozenStorageCompatibility.test.ts \
  src/components/Onboarding.test.tsx src/components/SettingsDialog.test.tsx \
  src/components/StorageHealthPanel.test.tsx src/lib/pendingCompletion.test.ts \
  src/lib/solveRecovery.test.ts src/lib/backup.test.ts src/hooks/useSettings.test.ts \
  src/lib/repository/repository.test.ts src/lib/startupRecovery.test.ts \
  src/lib/replacement.test.ts src/lib/siteReset.test.ts \
  src/lib/driveTransport.test.ts src/lib/startupDataSafety.test.tsx \
  src/hooks/useSessions.test.ts
# 20 files, 288 tests passed
```

`npm run lint` was not used as the release gate. Focused oxlint on the edited
files reported the existing confirm-dialog ref warnings in `App.tsx` and no
new errors from the schedule or backup modules. Playwright, the full Vitest
suite, production offline, live Drive and capacity measurement were not run.
Those remain M4.

## M1 IndexedDB authority — 2026-12-07

`feature/cstimer-sync` now opens IndexedDB database `cubelab` (repository
schema v1) under the existing lifetime tab lock and uses it as the only
authority for sessions, settings and Training.

- Solves are stored 100 per block, oldest first, keyed by session and block.
  A new solve rewrites the tail block and the collection record in one
  transaction. Training attempts use the same block size; the rest of the
  Training store stays in one checked metadata record.
- Startup still recovers a local replacement and migrates older localStorage
  schemas first. It then archives the exact source bytes, stages the checked
  sessions v7, settings v13 and Training v1 records, compares the full
  read-back, and only then marks the database active. An interrupted migration
  leaves the source in place and retries. After activation, localStorage is
  not read or written as solve, settings or Training authority. The pre-paint
  theme cache (`cubelab:theme-cache:v1`) is a presentation projection.
- A missing, corrupt or newer database opens recovery instead of an empty
  editable copy. Direct edits wait for the IndexedDB transaction before they
  are treated as saved. The original localStorage bytes are kept until a
  separate cleanup.
- Solve and Training cloud schedulers, and the old manual Drive backup and
  restore actions, return without reading or writing this database. The old
  protocol code is still present for M3 removal.
- Native file backup, csTimer file import and the replacement journal still
  use the existing confirmation flow. Their session, settings and Training
  bytes are captured from and restored to the repository.

Verification on this change:

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm test -- src/lib/repository/blocks.test.ts src/lib/repository/repository.test.ts \
  src/hooks/useSessions.test.ts src/hooks/useSettings.test.ts \
  src/lib/training/controller.test.ts src/hooks/useDurableReplacement.test.ts \
  src/lib/pendingCompletion.test.ts src/lib/startupRecovery.test.ts \
  src/lib/startupMigration.test.ts src/components/SolveHistory.test.tsx \
  src/components/SettingsDialog.test.tsx
# 11 files, 156 tests passed
```

A one-off headless Chromium check, not kept in the tree, loaded the frozen
sessions v7 fixture through the dev server. The fixture session and 12.34
solve were visible, IndexedDB `cubelab` was version 1, reload kept the solve,
and the original `cubelab:sessions:v1` bytes were unchanged.

The full Vitest suite, Playwright, production offline build and live Drive
were not run for M1. Browser tests that still assert `cubelab:sessions:v1`
after a save expect the retired writer and were not all updated. No capacity
measurement was run.

## M2 complete Google Drive backup — 2026-12-07

Manual backup and restore now use the existing Google OAuth client and private
`appDataFolder`. Each backup is a new immutable
`cubelab-full-backup-<uuid>.json.gz` file. It contains the committed IndexedDB
sessions, every solve, settings and the complete Training store, including an
empty Training section. It does not contain tokens, sync ledgers, device IDs,
undo or replacement journals, or backup schedule state.

Upload reads the file back before it is treated as successful. A lost response
retries the same sealed bytes and the same file name; it does not overwrite a
file. After a verified upload, CubeLab keeps the newest 10 complete backups for
the account and never selects `cubelab-backup-*` or `cubelab-training-*` files.
An incomplete listing does not delete anything.

Restore downloads and validates the backup, then asks for `RESTORE FROM DRIVE`
before changing local data. The incoming copy is written as an inactive
IndexedDB generation and activated by one pointer write. A failure before that
pointer leaves the previous data in place. The previous solve and Training
merge schedulers stay disabled. Automatic backup, onboarding restore from this
format, and deletion of the old protocol are M3.

Verification on this change:

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings plus none from this change
                         # after the device-label control-character check was
                         # rewritten without a control regex
npm test -- src/lib/fullBackup.test.ts src/lib/fullBackupDrive.test.ts \
  src/lib/repository/repository.test.ts src/lib/driveTransport.test.ts \
  src/components/SettingsDialog.test.tsx src/components/DataDialog.test.tsx \
  src/hooks/useDriveBackup.test.ts
# 7 files, 94 tests passed
```

The round trip covered sessions, a changed setting, and a Training attempt
between two IndexedDB databases through the in-memory Drive transport, including
reload.

A headless Chromium walkthrough against the dev server with mock Drive
completed onboarding, connected, saved a backup, showed it in the list, refused
restore until `RESTORE FROM DRIVE` was typed, and restored inspection after it
had been changed locally. Cancel left that setting unchanged.

Live Google Drive, the Playwright suite, the full Vitest suite, production
offline, and capacity measurement were not run. Histories that exceed the
existing 16 MiB compressed / 64 MiB JSON limits are rejected and are not backed
up.

## Analytics loading skeleton — 2026-11-23

Reworked the lazy Analytics fallback so it mirrors the loaded dashboard instead
of the previous generic card grid and centered spinner. The skeleton now uses the
real dashboard layout classes for the heading and actions, expanded filter
toolbar, statistics-overview card (five hero and ten detail metrics), analysis
rail with nine section rows, mobile analysis selector, and chart panel with
toolbar chips. It follows the desktop bounded-scroll layout, collapses the filter
toolbar behind its mobile toggle, hides the rail behind the mobile selector, and
fills the chart area at desktop sizes. `analytics-loading` and its spinner rules
were removed. No data, storage, sync or backup format changed.

Verification:

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm run build            # passed; PWA output
```

A temporary Chromium visual harness delayed the lazy `AnalyticsPage` and
`AnalyticsCharts` chunks, then inspected the fallback at 1440×1000 and 390×844.
Desktop layout measured 1408 px wide with a 582 px analysis area and a filled
486 px chart; mobile showed the collapsed filter toggle, hidden rail and visible
analysis selector. No unit or browser test suite was run for this
presentation-only change.

## Public legal pages and Vercel clean URLs — 2026-11-23

Added standalone, publicly accessible Privacy Policy and Terms of Service pages
at `/privacy` and `/terms`.

- **Static documents:** `public/privacy.html`, `public/terms.html` and shared
  `public/legal.css`. They load no React, JavaScript or application storage, do
  not acquire `cubelab-active-tab`, and support system light/dark themes,
  responsive layouts, skip links, visible focus and semantic headings.
- **URLs:** `vercel.json` enables `cleanUrls`. The `legalPagesPlugin` in
  `vite.config.ts` rewrites `/privacy` and `/terms` to the static HTML in Vite
  dev and preview. The PWA `navigateFallbackDenylist` prevents the service
  worker from substituting `index.html` for either legal path.
- **Links:** `LegalLinks` renders the two extensionless destinations in the
  first-run onboarding welcome and at the bottom of
  **Settings → About**. Every app link opens a new tab with
  `noopener noreferrer`.
- **Legal content:** documents the local solve/session/settings/Training data,
  local backups, optional `drive.appdata` Google Drive integration, memory-only
  OAuth tokens, remote snapshot retention/deletion,
  Vercel hosting logs, cookies/browser storage, security limits, privacy rights,
  and the Google API Services User Data Policy / Limited Use disclosure. Terms
  cover acceptance, eligibility (13+), permitted use, local data, Drive,
  backups, third parties, IP/no public source licence, availability, disclaimers,
  liability, termination, Ontario governing law and contact.
- **Owner details:** Joshua Wang, Toronto, Ontario, Canada;
  `JoshHTML5@gmail.com`. These details, the Ontario governing-law choice and the
  legal wording remain subject to owner/legal review.
- **Verification file:** the untracked
  `public/google1c71cd06d7d4da3d.html` is a Google Search Console verification
  file. Preserve and deploy it if that property is used.

Verification:

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm run build            # passed; 84 PWA precache entries (4,146.75 KiB),
                         # including privacy.html, terms.html, legal.css and
                         # the service-worker denylist
```

A local production-preview smoke check returned HTTP 200 and the correct titles
for `/privacy`, `/terms`, `/privacy.html`, `/terms.html` and `/legal.css`. No
automated test suite was run, per the owner’s instruction for this work. Release
record: `0.01.261123:2`.
`e2e/legal.spec.ts` and the Settings About unit regression were added but not
executed. Live Vercel deployment, Google Search Console ownership, OAuth
branding review and production consent-screen behavior were not exercised.

## Competition round summary comments — 2026-11-23

The round-complete attempt table now shows each attempt's saved solve comment
alongside the existing Best/Trimmed best/Trimmed worst note. Comments wrap in the
Note column and keep a title for long text. The dialog remains presentation-only
and writes nothing; no session, storage, sync or backup format changed.

Verification was run before the owner's stop request (no further tests were run
after it):

```bash
npm test -- src/components/competition/CompetitionRounds.test.tsx
# 1 file, 3 tests passed
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/competition.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "merges practice and competition sources"
# 1 passed
npm run build            # passed; production/PWA output restored after mock Drive
git diff --check         # passed
```

The dialog was also inspected in Chromium with a long comment and the five-attempt
table at desktop width. Firefox, WebKit, live Google Drive, physical devices and
screen readers were not exercised.

## Pre-beta capability audit — 2026-11-23

Independent review of the uncommitted tree found and fixed defects across
scramble recovery, timer input, destructive session actions, offline sync
provenance, recovery and small-screen layout. No persisted solve/session/
settings/Training schema version changed; native backup and Training formats are
unchanged. Online Battle messages now carry a race ID, and cleared session
overrides serialize a conflict side as `null` instead of dropping the property.

- **Scramble Retry after an ordinary load failure.** A cached worker
  instantiation error now releases the cached worker and moves the next request
  to the supported fresh-worker path. Previously Retry could await the same
  rejected `cubing.js` promise forever.
- **Keyboard hold release.** A Space release is honored even when focus moved
  into a text field, a tool, or a modal while the key was held, so the timer
  cannot remain armed and ignore the next press.
- **Confirm Time deletion.** Delete now drops focus after advancing the card, so
  a following Space starts the timer instead of activating Delete again and
  removing another solve.
- **Battle race isolation.** Reset and new-scramble messages stop a running
  clock on both peers. Race IDs reject late results and starts from an abandoned
  race, and re-entrant Create/Join attempts cannot overwrite a newer room code.
- **Durable penalty edits.** +2/DNF changes persist before publishing, report
  failure instead of appearing saved, and can update a buffered newly timed
  solve. Destructive solve/session mutations now refuse to use an unrelated
  completion-buffer entry during a prepared replacement.
- **Failed reset provenance.** If Reset All Solves or Delete All Sessions cannot
  write the replacement collection, the just-recorded tombstones are revoked in
  one durable write, matching the single-session failure path. Clear Session
  retains its established queued-clear contract.
- **Startup ordering.** Legacy schema migration and its pre-upgrade archive now
  run before a pending-completion replay can write a current collection.
- **Archive restore safety.** A current record that cannot be read aborts a
  verified-archive restore before any write; it is no longer treated as absent
  and removed during rollback.
- **Cleared inspection conflicts.** A cleared override conflict records `null`
  for the cleared side instead of omitting it from JSON, and matching treats
  `null`/`undefined` equivalently. A checked sync ledger and uploaded envelopes
  no longer become permanently invalid.
- **Deleted newest snapshot.** A device republishes when no own remote snapshot
  covers its last published revision, instead of reporting "up to date" from an
  older file. Conflict decisions made during an in-flight run abort that run and
  retry instead of being reverted.
- **Small screens and copy.** At 320 px the header keeps the cube mark and
  navigation with the Settings control inside the viewport, and onboarding
  progress uses two labelled rows. Custom accent/background/timer hex values can
  be typed one character at a time again. Singular counts and unavailable
  storage/Drive states read correctly.

Release record: `0.01.261123:1`.

Verification before the requested stop:

```bash
npm run typecheck        # passed after the final changes
npm run lint             # passed; pre-existing warnings only
npm test                 # 133 files, 1742 tests passed
npm run build            # passed; PWA 80 precache entries (4,073.86 KiB)
git diff --check         # passed
```

Focused Chromium runs covered Battle, all tools including Confirm Time, the
320/360/568/844 responsive layouts, delete-all failure provenance, pending
comments and normal/retried scrambles, plus the new focus-move hold case. A full
Chromium suite was started and stopped at the owner's request; before the stop,
one established Clear Session case failed against a briefly changed revocation
path, and that path was reverted. The final focused Clear Session case was not
rerun after the revert. Firefox, WebKit, live Google Drive, physical devices and
screen readers were not exercised; the remaining review items are recorded in
KNOWN_LIMITATIONS.md.

## Replacement scramble load failure — 2026-11-22

Fixed the P3 follow-up to scramble recovery found in the review of `master` at
`07224dd`. No persisted solve/session/settings/Training schema, sync wire format
or native backup format changed.

- **Prompt replacement failure.** Installed `cubing.js` follows its synchronous
  `import.meta.resolve` worker attempt with an asynchronous esbuild fallback.
  While a timed-out request is still unresolved, CubeLab cannot attribute that
  fallback worker, so it terminates it and the library promise would otherwise
  wait for another full deadline. Guarded recovery requests now disable
  `cubing.js`'s legacy/asynchronous fallbacks, keeping construction inside the
  owned entry call. The worker proxy records the replacement worker's explicit
  script-load error, and the request rejects with that primary error instead of
  the generic "no more fallbacks" failure.
- **Preserved paths.** Ordinary cached-worker startup still allows the
  esbuild-first fallback chain and explicitly restores its shared library flags.
  The 20-second deadline remains for a worker that genuinely hangs. Request
  ownership, bounded worker counts, late-result rejection, queued timer and
  Online Battle progress, the visible scramble during recovery, Retry on the
  same Battle connection and the **Reload to recover** safeguards are unchanged.
- **Regressions.** Coordinator coverage pins the shared fallback flags to ordinary
  versus guarded-recovery requests and verifies the primary worker-load error
  reaches the caller. Production Chromium coverage stalls the original worker,
  fails only the first replacement's script load, asserts the failure and Retry
  return well inside another deadline, then verifies the next Retry produces a
  valid scramble and refills both slots before further advances.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm test -- src/lib/scrambleCoordinator.test.ts src/hooks/useScramble.test.ts \
  src/lib/scramble.test.ts
# 3 files, 31 tests passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/timer.spec.ts e2e/battle.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "scramble failure disables|scramble Retry|replacement script load failure|failed replacement|puzzle switch|installed app loads scrambles|stalled battle scramble|two peers race"
# 8 passed (load failure prompt/refill, genuine stall and Retry, failed
# replacement, puzzle switch, offline installed app, stalled Battle retry,
# two-peer race)
npm run build            # passed; restores normal production output
git diff --check         # passed
```

Firefox, WebKit, the full Playwright suite, live Google Drive, physical devices
and screen readers were not run. Changes remain local for review.

## Scramble deadline and generation ownership — 2026-11-22

Fixed the two remaining scramble coordinator findings from the review of
`master` at `07224dd`. No persisted solve/session/settings/Training schema, sync
wire format or native backup format changed.

- **Finite active-request deadline.** `src/lib/scramble.ts` owns
  `DEFAULT_SCRAMBLE_TIMEOUT_MS` (20 seconds). Omitted, zero, negative, `NaN` or
  infinite overrides fall back to that value, so every request is bounded. The
  deadline starts only when the request becomes active; a queued request keeps
  its own full deadline when it starts. A timeout releases the timed-out
  generation (including its cached worker), enables the fresh-worker recovery
  path, advances the queue and rejects with `Scramble generation timed out.`.
- **Battle timeout recovery.** Online Battle relies on the shared default instead
  of passing its own timeout. A timed-out preparation shows
  **Battle scramble generation timed out. Try again on the same connection.**,
  leaves the healthy data channel open, and keeps the start action available for
  the host to retry. Disconnect, replacement and unmount cancellation remain in
  place, and a late abandoned result cannot start a race.
- **Request-owned worker generations.** Each request is now a disposable worker
  generation. The `window.Worker` proxy claims a search worker only while that
  request is synchronously entering `randomScrambleForEvent`; an abandoned
  operation marks its unresolved construction window, and any worker that
  appears later is terminated instead of joining the successor. Completing an
  old request therefore cannot terminate or reuse the current request's worker.
  Normal generation keeps the cached/esbuild loading path. Recovery uses the
  synchronous `import.meta.resolve` path, with a Vite build plugin injecting the
  emitted `search-worker-entry` chunk filename so construction is attributable.
- **Regressions.** Coordinator coverage adds the default Battle-style deadline
  with a queued timer request, invalid-override normalization, a queued request's
  own full deadline, late construction after cancellation and timeout, and four
  repeated cancellations. Battle component coverage adds the visible timeout
  error and retry on the same open channel. Chromium coverage adds a stalled
  Battle preparation recovered on the existing data channel; the existing timer
  Retry, failed replacement, four/three ordinary advances after recovery, puzzle
  switch and installed-PWA offline cases remain passing.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm test -- src/lib/scrambleCoordinator.test.ts src/hooks/useScramble.test.ts \
  src/components/BattleTool.test.tsx src/lib/scramble.test.ts
# 4 files, 33 tests passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/timer.spec.ts e2e/battle.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "scramble Retry|failed replacement|puzzle switch|installed app loads scrambles|stalled battle scramble|two peers race"
# 6 passed (stalled Battle retry, two-peer race, timer Retry with four advances,
# failed replacement with three advances, puzzle switch, offline installed app)
npm run build            # passed; PWA 80 precache entries (4,069.84 KiB)
git diff --check         # passed
```

The repeated-cancellation regression constructs four abandoned generations,
then a current worker: peak live workers was 2 (the transient overlap while a
late worker is terminated) and final live workers was 0. Firefox, WebKit, the
full Playwright suite, live Google Drive, physical devices and screen readers
were not run. Changes remain local for review.

## Isolated scramble request cleanup — 2026-11-22

Fixed overlapping scramble requests terminating each other's workers. No
persisted solve/session/settings/Training schema, sync wire format or native
backup format changed.

- **Serialized worker ownership.** `generateScramble` now serves callers from a
  shared queue and lets only the active request cross the `cubing.js` worker
  boundary. Each request records the temporary workers it constructs; the
  ordinary cached worker is tracked separately. Completing, failing or cancelling
  a request releases only that request's temporary workers. A timeout releases
  the poisoned cached worker and enables the existing fresh-worker recovery path;
  cancellation of an active ordinary request also releases its cached worker and
  moves later requests to the fresh-worker path so it cannot delay them.
- **Cancellation and timeout.** The active request owns its timeout, so a queued
  request does not start counting down before it can use a worker. The timer
  aborts its request on timeout, retry, event switch, advance or unmount.
  Online Battle aborts a pending scramble when its channel closes or it starts
  another preparation. Late results from an abandoned request remain ignored.
- **Preserved recovery.** Retry still bypasses a stalled cached worker through
  `forceNewWorkerForEveryScramble`, temporary recovery workers stay bounded,
  a usable scramble remains on screen during recovery, and **Reload to recover**
  stays gated on an idle timer and healthy local storage.
- **Regressions.** New unit cases reproduce overlapping completion, timeout and
  cancellation, including a cancelled queued request, and verify worker
  termination stays request-scoped. `useScramble` coverage adds a puzzle switch
  during a pending recovery request; Battle coverage asserts channel close aborts
  its pending request. The Chromium stall test now advances four ordinary
  scrambles after recovery, and the no-service-worker recovery suite adds a
  puzzle switch while the recovery worker is pending.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm test -- src/lib/scrambleCoordinator.test.ts src/hooks/useScramble.test.ts \
  src/components/BattleTool.test.tsx src/lib/scramble.test.ts
# 4 files, 23 tests passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/timer.spec.ts e2e/battle.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "scramble Retry|failed replacement|puzzle switch|installed app loads scrambles|two peers race"
# 5 passed (stall/retry with four advances, failed recovery, puzzle switch,
# offline production scramble, two-peer Battle). Worker accounting ended with
# live 0, maxLive <= 2 and terminated === created throughout.
npm run build            # passed; restores normal production output
git diff --check         # passed
```

Firefox, WebKit, the full Playwright suite, live Google Drive, physical devices
and screen readers were not run. Changes remain local for review.

## Pre-beta audit fixes — 2026-11-22

Implemented the ten pre-beta findings from the audit of `master` at `07224dd`.
No persisted solve/session/settings/Training schema, sync wire format or native
backup format changed.

- **Recovery reset safety.** `createRecoveryPackage` now records unreadable keys
  instead of treating a failed `getItem` as an absent key. Partial packages still
  download but are labelled incomplete and cannot authorize reset. Reset compares
  every data-bearing key with the acknowledged package, refuses to remove
  anything when a read fails, and blocks if local bytes changed after export.
- **Scramble timeout.** `useScramble` abandons a request after 20 seconds, exposes
  Retry, and ignores late results from timed-out, retried or event-switched
  requests. The initial failure renders one alert and one Retry action; a failed
  queued scramble keeps the current scramble and its recovery footer.
- **Competition slot contention.** Sync keeps both solves when two devices record
  a different attempt in the same round slot. The earliest attempt keeps the
  completed round scorable; the other moves to a deterministic `contested:` round.
  Repeated merges converge, and stored overfull/duplicate rounds display as
  Contested instead of silently unscored.
- **Battle connection gating.** Start requires an open data channel. A disconnect
  during scramble preparation or an active race cancels the pending work, stops
  the race and returns to the recoverable create/join state. A two-context
  Chromium race verifies both peers see the same two results.
- **Legacy unreadable history.** A nonempty `cubelab:solves:v1` collection with
  zero usable solves now fails the checked startup read into Recovery Center
  instead of being treated as a fresh install. Genuinely absent and genuinely
  empty legacy collections still start fresh.
- **Large Time Distribution.** Minimum and maximum are single-pass, avoiding the
  spread argument limit. A synthetic 150,000-solve regression renders all eight
  buckets and counts every valid entry.
- **All-DNF Statistics.** The Statistics tool shows real solves, zero valid, the
  DNF count and dashes for unavailable time metrics, plus the Easter egg
  “100% DNF. That’s consistency.” only for an all-DNF nonempty session. Mixed
  sessions keep valid times in Statistics and Time Distribution.
- **Daily Stats dates.** Rows use full `YYYY-MM-DD` local keys and labels include
  the year when the history spans multiple years.
- **Confirm Time comments.** The comment save path persists before publishing,
  returns the actual write outcome, keeps the draft and shows an alert on failure,
  and only reports success after the write succeeds.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm run check:data       # 17 files, 365 tests passed
npm test                 # 130 files, 1699 tests passed
npm run build            # passed; PWA 80 precache entries (4,064.49 KiB)
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/battle.spec.ts --project=chromium --workers=4 --retries=0
# 1 passed (two-peer race and matching results)
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/tools.spec.ts e2e/storage-safety.spec.ts e2e/competition.spec.ts \
  --project=chromium --workers=4 --retries=0
# 18 passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/timer.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "scramble failure"
# 1 passed
```

Firefox and WebKit were not rerun; the previously recorded layout/touch failures
remain context rather than results from this tree. Live Google Drive, physical
devices and screen readers were not exercised. Changes remain local for review.

## Independent review follow-up — 2026-11-22

Fixed the four remaining findings from the independent review of the uncommitted
pre-beta pass on `master` at `07224dd`. The first-pass recovery, all-DNF,
large-history, Battle, tool-statistics and comment-failure behavior is preserved.
No persisted solve/session/settings/Training schema, sync wire format or native
backup format changed.

- **Stale competition assignments.** A solve already moved to a deterministic
  `contested:` round keeps that resolved assignment through later merges with a
  stale device that still assigns it to the original slot. Both merge directions
  and repeated merges now converge; deleting the winning attempt leaves the
  survivor in its review round and the original round incomplete instead of
  depending on merge order. Two different resolved contests use a deterministic
  round-ID tiebreak. Serialize/reload coverage verifies the round fields.
- **Contested rounds are unscored.** `getCompetitionRounds` publishes `null`
  results for duplicate-slot and overfull rounds, and the round summary excludes
  contested rounds from Best and DNF. Statistics and Solve History use the same
  **Contested · n/size** label, and a contested round cannot open the completed-
  round dialog. Every attempt remains visible; valid completed rounds still score.
- **Comment durability.** A prepared/committed replacement may still buffer newly
  timed solves, but a comment on an existing solve is no longer reported saved
  because an unrelated solve is buffered. `setComment` requires either a durable
  write or that the edited solve itself is present in the buffered additions
  before publishing. Confirm Time and Solve History keep the typed draft, show
  failure feedback and allow retry after quota or replacement blocks.
- **Scramble worker recovery.** After the 20-second timeout, Retry asks
  `cubing.js` to instantiate a fresh search worker through its supported
  `forceNewWorkerForEveryScramble` debug path instead of reusing the stalled
  cached one. Two failed attempts expose **Reload to recover**; the action is
  disabled while timing. The current usable scramble stays queued, and late
  results from an abandoned request are still ignored.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm run check:data       # 17 files, 366 tests passed
npm test                 # 131 files, 1711 tests passed
npm run build            # passed; PWA 80 precache entries (4,066.26 KiB)
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/competition.spec.ts e2e/tools.spec.ts e2e/statistics.spec.ts \
  --project=chromium --workers=4 --retries=0
# 22 passed (competition creation/sync display/contested/offline, tools,
# all-DNF statistics)
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/timer.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "keyboard timing records|solve menu handles penalties|pending replacement keeps|scramble failure disables|scramble Retry starts|installed app loads scrambles while completely offline"
# 6 passed (normal and pending-replacement comments, stalled-worker retry,
# existing failure state, offline scramble generation)
git diff --check         # passed
```

The mock-Drive browser build was replaced with normal production output after
the runs. Firefox, WebKit, live Google Drive, physical devices and the full
Playwright matrix were not run. Changes remain local for review.

## Split round preservation and bounded scramble recovery — 2026-11-22

Fixed the two reproduced follow-up issues on the uncommitted tree based on
`master` at `07224dd`. No persisted solve/session/settings/Training schema, sync
wire format or native backup format changed.

- **Split destination round membership.** When a durable `sessionTransfers`
  owner decides a solve's destination, synchronization now also takes the round
  assignment from the snapshot that already carries that solve in the destination
  session. A stale pre-split source copy, including a resolved `contested:` round,
  can no longer override the destination's scored round. Independent field edits
  still merge by their existing timestamps and approvals; a transfer with no
  destination copy clears stale source membership so the destination assigns its
  own slots. The existing rule that a stale same-session assignment cannot undo a
  resolved contest, delete tombstones and solve ownership remain covered.
- **Regression.** A new sync regression uses the real `splitSession` operation:
  four shared attempts plus the moved fifth form a new competition ao5, then merge
  in both directions and repeatedly with the stale pre-split snapshot. It asserts
  the exact five solve IDs and destination slots, a single complete/scored 12.000
  ao5, the retained source attempt, and the durable transfer. The existing
  regression that deletes the original winning fifth and keeps the survivor in
  its separate round still passes.
- **Bounded scramble worker recovery.** A timeout releases the stalled search
  worker immediately. Retry still uses `cubing.js`'s supported
  `forceNewWorkerForEveryScramble` path, but every temporary recovery worker is
  now tracked and terminated after its request settles, fails or times out instead
  of accumulating for the rest of the page lifetime. Late results stay abandoned,
  a usable scramble remains on screen during recovery, and two failed attempts
  still expose **Reload to recover**. Reload is now gated on both an idle timer
  and healthy local storage so an unsaved solve is not discarded.
- **Browser regression.** The Chromium stall test now tracks search-worker
  construction/termination. After a successful Retry it asserts zero live search
  workers and `terminated === created`, then advances three ordinary scrambles and
  asserts each is plausible and leaves zero live workers. A second case with the
  service worker blocked fails the first recovery attempt, still exposes Retry and
  Reload, succeeds on the next Retry, and repeats the three-advance worker bound.
  The installed-PWA offline test verifies scramble generation from the production
  build with the network disabled.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; pre-existing warnings only
npm run check:data       # 17 files, 366 tests passed
npm test                 # 131 files, 1712 tests passed
npm run build            # passed; PWA 80 precache entries (4,067.17 KiB)
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/timer.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "scramble Retry|failed replacement|installed app loads scrambles"
# 3 passed (successful recovery plus three advances, failed first recovery,
# offline production scramble)
git diff --check         # passed
```

The mock-Drive browser build was replaced with normal production output after
the runs. Firefox, WebKit, live Google Drive, physical devices and the full
Playwright matrix were not run. Changes remain local for review.

## Final data-safety audit and cross-browser verification — 2026-11-21

Completed the independent audit of `fix/data-integrity-hardening` and verified
the branch in Chromium, Firefox and WebKit. Full evidence and the finding table
are in [DATA_SAFETY_FINAL_AUDIT.md](docs/development/DATA_SAFETY_FINAL_AUDIT.md).

- Found and fixed a high-severity provenance defect: pending-completion replay
  and live pending-Undo recovery used the tolerant sync reader, so a corrupt
  `cubelab:sync:v1` record looked like an empty tombstone set and could
  resurrect a deliberately deleted solve. Checked provenance is now required at
  startup and again at the Undo operation boundary; the buffer/journal stays
  pending and backup export refuses to materialize an Undo without trustworthy
  deletion records.
- An independent post-merge review found two further provenance gaps. A failed
  single-session deletion now revokes the solve tombstones created for it, not
  only the session tombstone, so a later merge cannot delete the retained
  session's solves. The private Undo journal now has a checked reader and
  refuses writes over invalid JSON, read errors or future versions; sync,
  replacement, backup export and Training guards use it.
- Added the `cubelab-upgrade-archive` database to the site-reset fallback list
  so explicit resets remove verified archives even without
  `indexedDB.databases()`.
- Repaired the WebKit test environment with a clean official Playwright bundle
  in an isolated Ubuntu 24.04 userland (`bwrap`), not host-library symlinks or a
  host-validation bypass. WebKit now launches headlessly with localStorage,
  IndexedDB, Web Locks, downloads and offline service-worker support.
- Stabilized WebKit lock test harnesses with a captured fake LockManager and
  enabled the five previously skipped cross-tab timing cases. All pass.
- No production code was changed for the WebKit launch failure.

Verification (final tree):

```bash
npm run typecheck     # passed
npm run lint          # passed; pre-existing warnings only
npm run check:data    # 17 files, 357 tests passed
npm test              # 128 files, 1672 tests passed
npm run build         # passed; production/PWA output
npm run test:e2e -- --project=chromium --workers=4 --retries=0
# 272 passed
npm run test:e2e -- --project=firefox --workers=4 --retries=0
# 252 passed, 15 pre-existing layout/touch failures, 5 skipped
# full WebKit (isolated supported userland): 258 passed, 8 pre-existing
# layout/accessibility failures, 1 load-sensitive Training case passed alone,
# 5 skipped; focused data-safety 30/30 passed
```

The 15 Firefox failures and 8 WebKit failures were reproduced unchanged on base
`3dd5aea`; the Chromium dark-theme axe failure also reproduced there. Live
Google Drive, physical devices and screen readers were not exercised.

Merged locally into `master` as `346b50a` with a regular `--no-ff` merge. The
pre-merge hardening head was `64ba2e2`; the original branch head was `7dddd9c`.
Post-merge typecheck, lint, `check:data` (357 tests), the full unit suite
(128 files / 1672 tests) and the production build passed. The independent review
corrections are in `6631ed7`; the affected Chromium set passed 41/41 and
Firefox 40/40. Full Chromium passed 272/272 on the merged tree and 271/272 after
the corrections, with one unrelated app-startup timeout that passed alone. The
focused WebKit safety set passed 30/30 at two workers. Nothing was pushed or
deployed. One WebKit Training Drive sync case is timing-sensitive under a full
four-worker run; it passes alone and at two workers and is not a data-safety
failure.

## Data-integrity hardening — 2026-11-21

Implemented the pre-release safety pass on branch `fix/data-integrity-hardening`.
Sessions remain v7, settings v13 and Training v1; native backup v1, Drive
snapshot/sync and Training wire formats are unchanged.

- Settings now have a strict checked reader. Only an absent key permits
  defaults; malformed JSON, missing mandatory fields, read errors and
  unsupported older/future versions fail closed. `Bootstrap` validates sessions
  and settings before mounting editable hooks and passes both snapshots into the
  application. Invalid replacements never become default settings.
- Historical sessions/settings/legacy solves are archived byte-for-byte in a
  verified IndexedDB (or localStorage fallback) archive before migration. The
  existing replacement journal commits the upgrade; startup recovery is
  deterministic before/after the commit marker. Already-current canonical data
  is not rewritten.
- Cross-tab session adoption and committed-replacement adoption use checked
  reads for sessions, settings and sync provenance. Invalid external bytes are
  ignored, never turned into an empty collection or deletion tombstone. An
  unreadable sync ledger blocks publication and cannot be overwritten by a
  fresh ledger.
- The recovery center replaces the Retry-only gate with affected-store details,
  exact-byte recovery-package download, verified-archive preview/restore and
  typed `RESET CUBELAB` export-and-start-fresh controls. Timers and imports stay
  closed while data is blocked.
- Settings → Data shows persistent-storage status, quota/usage, the last
  verified archive, last successful Drive sync/backup and a recovery export.
  Persistence is requested after the first accepted solve or onboarding, not on
  every launch.
- `tests/fixtures/storage/` and `npm run check:data` freeze sessions v1–v7,
  settings v1–v13, Training v1, backup v1, sync v1, journals and negative
  variants. `AGENTS.md` now requires a safety review and fixture for every
  data-bearing schema change.

See [DATA_SAFETY_HARDENING.md](docs/development/DATA_SAFETY_HARDENING.md) for
the protocol, failure model, evidence and remaining limitations. Final release
verification:

```bash
npm run typecheck     # passed
npm run lint          # passed; pre-existing warnings only
npm run check:data    # 17 files, 353 tests passed
npm test              # 128 files, 1667 tests passed
npm run build         # passed; PWA 80 precache entries
CI=1 VITE_DRIVE_MOCK=true npm run test:e2e -- --project=chromium --workers=4
# 271 passed
```

The initial full three-browser attempt could not verify WebKit because the local
Playwright bundle was broken. The later independent audit repaired the isolated
WebKit environment and verified the suite; see
[DATA_SAFETY_FINAL_AUDIT.md](docs/development/DATA_SAFETY_FINAL_AUDIT.md). The
remaining Firefox/WebKit layout and touch failures were reproduced unchanged on
baseline `master` and are not introduced here. Live Drive validation was not run
because no short-lived credential/authorization was provided. Mock Drive,
production PWA offline, Training backup/sync, single-tab and cross-tab
replacement coverage passed.

## Time Trend compact redesign — 2026-11-21

Implemented the approved
[TIME_TREND_COMPACT_REDESIGN.md](docs/development/TIME_TREND_COMPACT_REDESIGN.md)
on top of the uncommitted Auto Y scale/tool-persistence work. Time Trend is now
compact-only; **Analytics** is the large-chart destination.

- Removed the Expand button, expanded dialog/portal, series and custom-average
  controls, PB toggle, date axis, range slider, range statistics, gesture help
  and the PB statistics modal. `PBStatsDialog.tsx` is deleted. The shared
  Analytics solve-dialog CSS (`.time-trend-dialog`, `.time-trend-modal-header`,
  `.time-trend-button`, `.time-trend-pb-content` and related classes) remains.
- Fixed legend and series: time, ao5, ao12 and PB markers. The panel is legend,
  bordered plot card, five icon-only buttons and the Function footer.
- Pointer hover is PB-only and shows a compact crosshair card with PB/Current
  PB, effective time, improvement in time/percent, previous PB and solve number,
  date, mo3/ao5/ao12 and a one-line scramble. Ordinary solves are not hover or
  click targets; generic details remain on keyboard inspection. Touch pins a PB
  card, while an outside tap or Escape dismisses it. The measured card stays
  clamped inside the panel, avoids covering the PB dot, and remains open while
  moving between marker and card. PB stats are memoized by hovered ID.
- PB markers use `--trend-pb`, larger radii (3.4 ordinary, 4.2 current) and a
  16 px invisible hit area. The latest chronological lifetime PB gets the only
  static outer ring; older PBs remain static. There is no PB pulse. A stable
  `data-current-pb`/`is-current-pb` marker identifies it.
- Five buttons: axis toggle, pan earlier/later (25% of the visible span), zoom
  in/out (about √2 around center). No Fit button; repeated zoom-out reaches fit.
  Bounds and timer activity disable buttons. Compact has no wheel, Safari
  gesture, pointer-capture or drag-pan viewport changes.
- The chart is focusable with a visible ring, Left/Right solve inspection,
  Home/End first/latest, Escape dismissal and a polite live region. Space is not
  captured.
- Settings schema is **v13**. **Settings → Statistics → Time Trend** adds
  `timeTrendScale` (`auto`/`full`, default Auto) and `timeTrendCutoff`
  (`gentle`/`balanced`/`strong`, default Standard). Full range ignores and
  disables the cutoff. Older settings and backups default to Auto/Standard.
  App → ToolPanel → TimeTrend receives both fields. Cutoff fences are Gentle
  `max(Q3 + 4×IQR, 1.75×Q3)`, Standard `max(Q3 + 3×IQR, 1.5×Q3)` and Strong
  `max(Q3 + 2×IQR, 1.25×Q3)`, retaining the 10-single floor, average clamp and
  normal axis padding/tick rounding.
- No solve/session/Training schema, solve order, PB/trimming calculation or
  native backup format changed beyond the Settings fields.

**Follow-up (same date):** pointer hover and clicking are PB-only, so ordinary
solves no longer show a card or capture focus; generic details remain on
keyboard inspection. The chart uses the default cursor (PB markers use a
pointer), chart clicks do not draw the focus outline, and the PB pulse is
removed in favour of the static ring. The PB card is compact, measured and
placed beside its marker so it no longer covers the PB dot; it remains open
while moving between marker and card. `trendAxis` now starts just below the
lowest plotted result instead of forcing a zero baseline (for example a normal
10–20 second session no longer uses a 0-based axis), while Analytics keeps the
nonnegative full-range scale.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; existing archived-probe, SessionPanel and App ref warnings only
npm test -- src/lib/timeTrend.test.ts src/components/TimeTrend.test.tsx \
  src/components/SettingsDialog.test.tsx src/lib/storage.test.ts \
  src/lib/settingsMerge.test.ts src/hooks/useSettings.test.ts
# 6 files, 143 tests passed
npm test -- src/components/ToolPanel.test.tsx src/hooks/useCurrentTool.test.ts \
  src/lib/backup.test.ts
# 3 files, 62 tests passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/time-trend.spec.ts e2e/average-trimming.spec.ts e2e/tools.spec.ts \
  e2e/timer-stability.spec.ts e2e/timer-response.spec.ts \
  --project=chromium --workers=4 --retries=0
# 22 passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/statistics.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "enables all metrics inline, calculates the PB target and persists visibility"
# 1 passed (settings v13 persistence)
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/analytics.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep "filters, compares, drills down, customizes and persists layout"
# 1 passed (shared Analytics solve-dialog CSS)
npm run build            # passed; PWA 80 precache entries (4,013.13 KiB)
git diff --check         # passed
```

Visual review refreshed `docs/cubelab-time-trend.png` at 1440×900 in the dark
theme with the compact panel and a Current PB hover card. Not exercised:
Firefox, WebKit, live Google Drive, physical touch/screen-reader hardware or a
new large-history performance profile. The release record is
`0.01.261121:3`.

## Time Trend Auto Y scale and tool persistence — 2026-11-21

The Time Trend chart now defaults to an Auto Y scale so one extreme slow single
cannot flatten the rest of the session, without adding any off-scale markers or
count indicators. Full-range behavior is available from
**Settings → Statistics → Time Trend**. The selected tool also survives a reload.
No solve data or PB calculation changed.

- `trendOutlierLimit` in `src/lib/timeTrend.ts` computes a robust upper fence
  from valid single times using `Q3 + 3 × IQR`, floored at `1.5 × Q3`. Sessions
  with fewer than 10 valid singles stay full-range. Enabled rolling averages are
  always kept inside the limit, so a sustained slow period is not treated as a
  spike.
- `trendAxis` keeps its full-range default for Analytics and now accepts an
  optional upper limit. Time Trend's Auto domain uses that limit. Auto intentionally
  omits clipped singles rather than drawing top-edge markers or a count;
  **Settings → Statistics → Time Trend → Y scale** restores them. Switching
  modes resets the Y zoom. PBs, fast results and PB cards remain on their
  existing values; only the plotted upper domain changes.
- `useCurrentTool` stores the selected tool at `cubelab:currentTool:v1`.
  Missing, invalid or retired IDs fall back to Draw Scramble. The write is
  blocked during a site reset, and the preference remains device-local and
  unsynchronized. The panel-open and geometry stores are unchanged.
- Updated `TimeTrend` unit/component coverage, the Time Trend and tools browser
  specs, README, FEATURES, KNOWN_LIMITATIONS, STATUS and both project skills.

Visual check at 1440×900 in the dark theme: the 7,061-solve fixture with one
90-second solve moved from a flat 0–1:40 chart to a readable 10–35 second Auto
chart with no extra markers; Full range restored the 1:40 axis. Refreshed
`docs/cubelab-time-trend.png`.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; existing App ref, SessionPanel and archived-probe warnings only
npm test -- src/lib/timeTrend.test.ts src/components/TimeTrend.test.tsx \
  src/components/ToolPanel.test.tsx src/lib/analytics.test.ts \
  src/components/AnalyticsPage.test.tsx src/hooks/useCurrentTool.test.ts
# 6 files, 104 tests passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/time-trend.spec.ts e2e/average-trimming.spec.ts e2e/tools.spec.ts \
  e2e/timer-stability.spec.ts e2e/analytics.spec.ts e2e/timer-response.spec.ts \
  --project=chromium --workers=4 --retries=0
# 39 passed
npm run build            # passed; PWA 80 precache entries (4,015.47 KiB)
git diff --check         # passed
```

Not exercised: Firefox, WebKit, live Drive, physical devices, or a new
large-history performance profile. The release record remains `0.01.261121:2`;
no commit or push was made.

## Time Trend compact redesign plan — 2026-11-21

Approved design and implementation plan retained at
[TIME_TREND_COMPACT_REDESIGN.md](docs/development/TIME_TREND_COMPACT_REDESIGN.md).
It was implemented in the entry at the top of this file; Settings schema v13 is
now current and Analytics remains the large-chart destination.

## Confirm Time replacement — 2026-11-21

Replaced the typed-entry **Confirm Time** tool with a csTimer-style latest-solve
confirmation card. No storage schema or sync wire format changed. Release
version is now `0.01.261121:2`, the second patch for 2026-11-21.

- The tool now targets the newest solve in the active session instead of adding a
  typed solve. It shows the session solve number, raw time with a `+2` suffix,
  effective time for +2, raw time for DNF, date and scramble. Competition
  sessions also show the derived round and attempt context.
- Actions are **OK**, **+2**, **DNF**, comment save, copy solve, copy scramble and
  delete. They reuse the existing `setPenalty`, `setComment` and durable
  deletion/Undo handlers; deletion still records intent before mutation and
  offers Undo. All mutations are locked while the timer or deferred insight
  state is active. Empty sessions show a no-solves state.
- Removed the old `confirm-time-input`/`Add solve` path and its
  `onAddManualSolve` prop. The tool still does not browse older solves; those use
  the existing solve history action menu. Phase splits and reconstructions remain
  unavailable because CubeLab does not store them.
- Added `src/components/ConfirmTimeTool.tsx` plus unit coverage; updated
  `ToolPanel`, `App`, `tools.ts`, README, FEATURES, KNOWN_LIMITATIONS and the
  architecture/ownership maps. Corrected the README resize-handle description to
  the actual top-left corner.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; existing archived-probe, SessionPanel and App ref warnings only
npm test                 # 118 files, 1,527 tests passed
npm run build            # passed; PWA 80 precache entries (4,014.11 KiB)
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/tools.spec.ts e2e/draw-scramble.spec.ts e2e/time-trend.spec.ts \
  e2e/timer-stability.spec.ts e2e/accessibility.spec.ts \
  --project=chromium --workers=4 --retries=0
# 37 cases across the five specs: 36 passed; the known fake-clock
# inspection case failed under parallel load and passed alone 1/1
git diff --check         # passed
```

The focused browser run covers the new confirmation actions, comment save,
deletion/Undo, Draw Scramble geometry and tool switching, Time Trend at 320 px,
floating-panel timer stability at 1440/1024/390 and axe checks; unit coverage
also exercises clipboard copy/failure. Firefox, WebKit, physical devices, live
Drive and the full cross-engine suite were not exercised. Release version is
`0.01.261121:2`; no commit or push was made.

## Tool panel live resize — 2026-11-21

Fixed the tool panel so its selected tool reflows continuously while the resize
handle is dragged:

- Non-3D tools now apply the live resize preview instead of only showing a ghost
  outline. The panel stays fully opaque during the gesture, and the final
  geometry is still committed only on release.
- The resize grip remains at the top-left and the panel's bottom-right stays
  fixed. Resizing no longer relocates the panel and may deliberately overlap the
  readout. Readout avoidance still applies when a panel is dragged over the
  timer.
- The Function menu now chooses the side with more space and scrolls when the
  stage is too short, so its first items cannot be clipped above the stage.
- The 3D Draw Scramble renderer intentionally remains frozen during the gesture,
  keeps the ghost outline and shaded panel, and adopts the new size on release.
  This avoids repeatedly resizing the `cubing.js` rendering surface.
- Added pure resize-boundary regressions, a unit regression for live preview and
  an e2e loop covering all eight tools with fixed bottom-right assertions; the
  existing 3D frozen-renderer regression remains.

Verification:

```bash
npm run typecheck        # passed
npm run lint             # passed; existing warnings only
npm test                 # 118 files, 1,527 tests passed
npm run build            # passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  e2e/tools.spec.ts e2e/draw-scramble.spec.ts e2e/time-trend.spec.ts \
  e2e/timer-stability.spec.ts e2e/accessibility.spec.ts \
  --project=chromium --workers=4 --retries=0
# Segmented final runs: tools + draw-scramble + timer-stability 26 passed
# (known fake-clock case passed alone 1/1); time-trend 7 passed; accessibility
# 3 passed.
npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=1 \
  --retries=0 --grep "Last Result drag and resize"
# 1 passed
```

Release record remains `0.01.261121:2`; no commit or push was made.

## Release numbering semantics — 2026-11-21

Corrected the release tooling and documentation to match the intended policy:

- Every production push records a release. A second release on the same Toronto
  date increments `PATCH`; the first release on a later date starts at `PATCH` 1
  (for example `0.01.261121:2` → `0.01.261122:1` on November 22).
- A day with no release keeps the previous release record unchanged.
- A feature release resets `PATCH` to 0. Its first follow-up patch on that date is
  `:1`.
- Updated `scripts/release-lib.test.mjs`, `AGENTS.md`, `README.md` and the
  `src/lib/version.ts` documentation. The recorded release remains
  `0.01.261121:2`.

Verification:

```bash
npx vitest run scripts/release-lib.test.mjs   # 12 passed
npm run release:patch -- --dry-run   # 0.01.261121:2 -> 0.01.261121:3
npm run release:feature -- --dry-run # 0.01.261121:2 -> 0.02.261121:0
```

No application runtime, storage/sync format or release record changed in this
policy correction; no commit or push was made.

## Requested UI, MISC, Training, tool and performance pass — 2026-11-21

Implemented the 50-item request list. That pass recorded release version
`0.01.261121:1`; the Confirm Time replacement above records `0.01.261121:2`.
Settings schema is v12 (sessions remain v7, Training v1).

**Onboarding and settings**

- Welcome uses the same cube mark as the header. The fresh path is four ordered
  steps: Events → Settings → Appearance → Sync (csTimer: Import → Settings →
  Appearance → Sync). The csTimer dropzone names only `.txt`, drops the size/
  additive warning, and unsupported identifiers preview as MISC.
- Settings explains Quick/Standard/Deliberate hold times in seconds, accepts a
  custom 0–10,000 ms hold, and includes a hold/start/stop test surface.
- WCA inspection defaults on for new installs.
- Appearance is a separate onboarding step and stays in Settings: theme and
  accent presets, custom accent/background/timer-surface/timer-digit hex colors,
  and a hold-to-preview timer surface.
- Sync choice is a larger Google card with **Connect with Google** and **Maybe
  later**. The completion screen advances after about two seconds and includes
  **Skip to timer**.
- Removed the requested copy: the main-event warning, Create-session subtitles/
  footer note, WCA-style round explanation, Developer **Advanced** pill and
  description, About Data/Offline rows, footer autosave note, and the session-
  renamer/move buttons. Added a hidden even-seconds display option.

**Sessions, events and tools**

- The session picker is portalled to the document above the sidebar and shows a
  floating row while dragging; drag/arrow keys reorder without separate move
  buttons. Create/session-settings share the same field alignment. New names are
  prefilled, selected on focus, and only follow event changes until edited.
- Session type has a hover/focus `?`; round format stays visible but disabled for
  practice and uses short `ao5`/`mo3`/`bo3` labels. Competition rounds retain the
  configured trimming.
- Custom-event support is retired. A built-in **MISC** event folds legacy custom
  sessions/solves, unsupported csTimer identifiers and unknown stored IDs into one
  no-scramble category at local load, backup import, Drive adoption and sync.
- Scramble failure shows the error and a **Regenerate scramble** action.
- The default tool panel is 220×250; it crops clear of the readout when space is
  tight. First Draw Scramble open uses an animated 2D net / 3D cube pill switch
  with a Confirm action and persists the choice.
- Added Confirm Time, Statistics, Time Distribution, Daily Stats, Metronome and
  serverless Online Battle tools. Battle uses manual WebRTC invitation/answer
  codes with room ID/password validation; no backend or account is involved.

**Analytics and Training**

- Analytics Custom dates open a themed floating range calendar. Analytics and
  Training lazy routes use structural skeletons, not spinner-only text.
- Training lazy loading no longer prints “Loading Training…”; workspace loading
  uses a timer skeleton after Begin training.
- **Begin training** replaces **Begin practice**. Training settings are merged
  into the main Settings dialog and save automatically (trim, inactivity,
  baseline, per-set renewal, upcoming-case display); the separate dialog and
  Save button are retired.
- Hub set/practice controls are switches with **Recognition (BETA)**.
  Recognition labeling matches Analytics, archive and case selection.
- Removed the case-selection explanatory copy, empty-training loading text and
  the algorithm-tracking UI. Algorithm tracking is temporarily retired: new
  attempts are case-only and stored custom algorithms, preferred revisions and
  attribution are stripped at every Training ingress while timing/setups/visits/
  case statistics remain.
- Beta is now a pill at the bottom-right of the header title (and the Drive
  backup dialog), not on the cube mark.

**Performance evidence and optimizations**

- `syncStateFingerprint` now memoizes the latest immutable `(sessions, settings)`
  identity pair, removing the repeated full traversals at in-flight boundaries
  when nothing changed. Boundary semantics are unchanged.
- New `largeHistory.test.ts` covers 100,000 solves across 100 sessions with
  correctness checks: serialize 50.4 ms, parse 609.7 ms, 100k stats 281.6 ms,
  Analytics filter 92.1 ms, Analytics trend 307.5 ms, and 2,000 competition
  rounds from 10k attempts 24.8 ms (single Node/jsdom observations, not product
  thresholds).
- Production Chromium preview stop measurements (12 stops per size, synthetic
  seeds): 0 solves median 4.5–9.5 ms to idle; 1,000 solves 12.4–13.5 ms; 10,000
  solves 70–196 ms across runs. A breakdown at 10k with per-field sync metadata
  (4.6 MB payload) measured phase-idle median ~89 ms, `JSON.stringify` median
  ~45 ms (up to ~94 ms) and `localStorage.setItem` median ~38 ms (up to ~65 ms);
  the remaining ~15 ms is React render/other work. The same 10k history without
  sync field metadata is 1.44 MB and measured ~44 ms median (~13 ms serialize,
  ~18 ms write). The range is therefore serialization/storage-IO/GC variance on
  a deliberately sync-heavy fixture, not fixed timer work. Incremental storage
  remains the retained fix; deferring the durable write is intentionally not
  used.
- Drive sync defaults remain 10 solves / 5 minutes.

**Verification (focused, final tree)**

```bash
npm run typecheck                         # passed
npm run lint                              # passed; existing App ref, SessionPanel purity and archived-probe warnings
npm test                                  # 117 files, 1,507 tests passed (SVG generator now has an explicit 30 s timeout)
npm run build                             # passed; PWA 80 precache entries (4,008.03 KiB)
git diff --check                          # passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- --project=chromium --workers=4 --retries=0
# 266 passed, 2 failed: fake-clock inspection-while-holding cases under parallel load;
# both passed alone, and the wider focused timer-stability run passed 38/38
```

Focused Chromium Playwright (workers 4, mock Drive unless noted): onboarding
12/12; session management 34/34; timer/draw-scramble/competition/
average-trimming/statistics/onboarding 111/111 in one combined run; Training,
integrated, native backup and Training Drive backup/sync 43/43; Analytics and
Analytics layout 23/23; accessibility 3/3; new tools 2/2; cross-tab/single-tab
11/11; remaining stability/site-reset/storage/timer-response/time-trend 38/38.
Live Google Drive, Firefox/WebKit, physical devices, screen readers, the full
three-engine `npm run check`, and a 100,000-solve browser workflow were not
exercised. No commit or push was made.

## Bug-fix, sync-safety and beta badge pass — 2026-11-20

Fixed the defects retained from the 2026-11-20 inspection and added the requested
beta badge. No storage key, solve/Training wire format or retention cap changed.

**Training sync data safety**

- A Training sync run now aborts before persisting when local Training or the
  `cubelab:training-sync:v1` ledger changes during the network window, then
  retries once from a fresh merge. A late deletion/Undo or conflict approval can
  no longer be overwritten by the stale captured ledger.
- Replace-only Training restore (native or manual Drive) now clears stale
  tombstones, conflicts and approvals while preserving the Training device ID and
  preferences. The Training-sync key is part of the durable replacement journal,
  so rollback restores it too.
- A partially malformed ledger is treated as unreadable: the original bytes are
  preserved, writes are blocked and the warning is surfaced instead of silently
  dropping deletion provenance.
- Archived-session deletion writes the visit and all attempt tombstones in one
  storage write; a failed batch leaves no partial visit tombstone.
- Training-sync preferences are only published in memory after the write
  succeeds. A stale `syncing` status becomes `pending`/`disabled` on reload.
- Invalid or oversized remote `cubelab-training-*` files are skipped with a
  warning, sync continues with valid files, and the damaged file is listed for
  confirmed deletion in the Drive dialog.
- A fresh device adopts remote preferences instead of overwriting them with local
  defaults; manual Training upload and merge sync share one Training device ID;
  unknown additive top-level/visit/recognition fields survive a merge.
- Training sync no longer downloads the same snapshot list twice when the Drive
  dialog opens.

**Training and session behavior**

- Named-session **Visit improvement** now compares against full category history;
  counts and timing remain scoped to the active session.
- Escape during a running Training attempt no longer clears its captured context,
  so stopping records the attempt once.
- The Hub remounts after restore/sync adoption so its draft cannot stay stale;
  case-selection drafts and immediate global algorithm/preset edits are labelled
  explicitly, and controls disable while locked.
- Preset deletion offers inline Undo; historical attribution remains correctable
  after tracking is turned off (attempts recorded while tracking was off remain
  case-only).
- Legacy pre-named-session visits are documented and treated as end-only.
- A single-session delete persists before publishing and revokes its sync
  tombstone if the write fails. Destructive session actions no longer autosave
  the same collection twice.
- Site-reset dialogs are included in the global modal input guard, so Space
  cannot arm/stop the timer behind reset confirmation or failure UI.
- Empty custom-event lists use a stable reference, removing the per-render
  `useSync` deletion scan at large histories.

**Beta badge**

- Added a small uppercase, tilted BETA pill at the cube mark and the same pill
  inline after **Settings → Data → Google Drive backup**. Both use existing
  theme/accent tokens and introduce no focus target.

**Test expectation corrections**

- Native/additive import tests now assert immediate journal cleanup when a failed
  write leaves the original bytes intact (the rollback skip-if-equal path).
- The oversized-export test accepts either the portable size guard or the
  mandatory compressed read-back safety failure; both block the file.
- The Analytics rail test scrolls off-screen tabs into view and resets the rail
  before comparing geometry at short viewports.
- Onboarding axe coverage uses reduced motion so the enter animation's
  transient opacity cannot report a false contrast failure.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; existing App ref, SessionPanel purity and archived-probe warnings only
npm test                 # 114 files, 1,504 tests passed
CI=1 PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run test:e2e -- \
  --project=chromium --workers=4 --retries=0
# 270 passed (4.8m), full Chromium suite
npm run build            # passed; PWA 82 precache entries (3,988.83 KiB)
git diff --check         # passed
# Markdown link/anchor check: 115 files, 0 missing local targets
```

A full Firefox run was also attempted:
`--project=firefox --workers=4 --retries=0` measured **250 passed, 15 failed,
5 skipped**. The failures were Firefox-sensitive statistics text-wrapping
assertions, mobile per-event scramble-timeout cases, and one clock-driven
inspection-boundary case. They were not reproduced in Chromium and were not
treated as product regressions in this pass. WebKit was not run.

Not exercised: WebKit, live Google Drive, `npm run validate:drive`, physical
devices, screen readers, provider concurrency, or the full three-engine
`npm run check`. Training local retention/aggregation remains unimplemented.
No commit or push was made.

## Training Drive backup and sync — 2026-11-20

Implemented both phases of
[TRAINING_DRIVE_SYNC_PLAN.md](docs/development/TRAINING_DRIVE_SYNC_PLAN.md)
without changing Training schema v1, `cubelab:training:v1`, solve snapshots,
`SyncEnvelope`, `cubelab:sync:v1`, solve filenames/cleanup or the solve 10 MB cap.

**Phase 1 — manual replace-only cloud backup/restore.** Training uses a separate
immutable `cubelab-training-<deviceId>-<uuid>.json` family and optional
`listTrainingBackups`/`uploadTrainingBackup` transport methods. The envelope
validates the complete checked Training store, rejects open visits, ignores an
optional Phase 2 `sync` field, and enforces a 16 MB compact-JSON cap before
parsing. Upload requires an idle timer and a ready, non-pending Training store,
writes a new file, and best-effort cleans up older own files while keeping five.
Restore previews counts/date range, requires typed `RESTORE TRAINING`, uses a new
`training-restore` durable journal containing only the `training` key, adopts the
checked bytes through the controller, and recovers prepared/committed journals at
startup. Upload and restore block on active/pending/continuity states, unresolved
replacement/Undo recovery and a running solve sync. Solve sync never lists,
uploads or merges Training files.

**Phase 2 — merge-based Training synchronization.** Training Drive files may now
carry a version-1 sync envelope. Phase-one files remain readable as base
snapshots. `cubelab:training-sync:v1` stores an independent Training device ID,
enable/manual-conflict/retention preferences, attempts/visits/presets tombstones
with Undo revocations, coarse preferences field updates, exact approvals and the
last revision/fingerprint. Pure merge covers attempts (corrections by timestamp),
ended visits (acknowledgement monotonic true→false), append-only calibrations,
presets by `updatedAt`, immutable custom algorithms, whole-`preferences` updates,
recognition high-water counts and unknown additive JSON. It rejects open visits,
recomputes/validates the complete store, and never publishes or adopts a
partially resolved manual conflict. Deletions record durable intent before the
local mutation; failed writes and Undo revoke it. `useTrainingSync` has separate
enable/disable, manual sync, startup-after-idle and after-session-end triggers,
never uploads per attempt, and blocks on an active timer/attempt, pending save,
continuity decision, calibration draft, replacement journal, pending solve
recovery or native import. Training cleanup keeps the newest snapshot per device
and only selects Training files; solve cleanup only selects solve files. Native
Training restore and phase-one replace-only restore are blocked while Training
sync is enabled.

Measured synthetic path (Node/jsdom, 8,001 attempts, compact 8,040,706 bytes,
five rounds; median and range, not a browser or physical-device threshold):

- merge 209.3 ms (168.7–337.7); no-change fingerprint 123.3 ms (115.6–179.5);
  compact serialization 118.9 ms (102.8–227.1); envelope parse/validation
  226.9 ms (217.2–232.7); stage plus controller adoption 422.8 ms
  (381.8–479.0); mock in-memory upload 2.7 ms and download 0.01 ms. The payload
  stayed within the 16 MB Training cap. The mock transport bytes are not a
  network timing claim.
- Chromium mock-Drive coverage also synchronized a synthetic 4,000-attempt
  Training store within the cap without adding it to the solve file list.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; existing App ref, SessionPanel purity and archived-script warnings only
npm test -- src/lib/driveTransport.test.ts src/lib/training/backupSection.test.ts \
  src/lib/training/storage.test.ts src/lib/replacement.test.ts \
  src/lib/startupRecovery.test.ts src/hooks/useDurableReplacement.test.ts \
  src/hooks/useTraining.test.tsx src/hooks/useDriveBackup.test.ts \
  src/lib/trainingDrive.test.ts src/hooks/useTrainingDriveBackup.test.tsx \
  src/lib/remoteBackups.test.ts
# adjusted to existing/new files; 161 passed across 10 files (backupSection.test.ts is not present)
npm test -- src/lib/trainingSync.test.ts src/lib/trainingSyncStorage.test.ts \
  src/hooks/useTrainingSync.test.tsx src/hooks/useDriveBackup.test.ts \
  src/hooks/useSync.test.ts src/lib/sync.test.ts src/lib/trainingDeletion.test.ts \
  src/lib/trainingSync.performance.test.ts src/lib/trainingDrive.test.ts \
  src/hooks/useTrainingDriveBackup.test.tsx src/lib/training/controller.test.ts \
  src/hooks/useTraining.test.tsx src/lib/replacement.test.ts src/lib/startupRecovery.test.ts \
  src/lib/driveTransport.test.ts src/lib/remoteBackups.test.ts
# 335 passed across 16 files
CI=1 npm run test:e2e -- e2e/training-drive-backup.spec.ts --project=chromium --workers=4 --retries=0
# 2 passed: manual round trip, solve-list isolation, open-visit upload/restore blocks
CI=1 npm run test:e2e -- e2e/training-drive-sync.spec.ts e2e/training-drive-backup.spec.ts \
  --project=chromium --workers=4 --retries=0
# 4 passed: two-device merge, deletion/Undo, exact conflict approval, native-restore block,
# disable behavior, solve/Training file isolation, 4,000-attempt cap
npm run build            # passed; production/PWA output, existing chunk-size warning
git diff --check         # passed
```

New regressions cover Training filename filtering and separate transport methods;
envelope round trip/invalid app/format/version/store/open visit/16 MB cap;
immutable uploads, own-file cleanup and delete-failure tolerance; Training-only
replacement rollback/startup recovery; merge additions/deduplication/corrections,
tombstones and Undo, visit acknowledgement, calibration/preset/custom-algorithm
conflicts, coarse preferences, recognition high-water counts, open-visit
rejection and Phase 1 base files; deletion-ledger integration; independent
enable/disable, no-change skip, retry, guards, conflict approval, cleanup
isolation and no solve-state contamination; plus two-context mock-Drive and large
history Chromium flows. Not exercised: live Google Drive, `npm run validate:drive`,
Firefox/WebKit Training Drive flows, physical devices, provider concurrency, real
user data, automatic background sync across actual sleep/restart, and the full
Playwright/Vitest suite. Remaining boundaries are eventual merge without
consensus, coarse whole-`preferences` conflict granularity, independent Training
identity/ledger loss when its key is cleared, no local Training retention
pruning, and no live-provider claim. No commit or push was made.

## Training Drive sync plan — 2026-11-20

Plan retained at
[TRAINING_DRIVE_SYNC_PLAN.md](docs/development/TRAINING_DRIVE_SYNC_PLAN.md).
Both phases were subsequently implemented and verified in the entry above.

## Training history backup — 2026-11-20

Implemented the approved
[TRAINING_HISTORY_BACKUP_DESIGN.md](docs/development/TRAINING_HISTORY_BACKUP_DESIGN.md).
Native backup v1 gains an optional top-level `training` section containing the
complete checked Training store; Training schema remains v1 at
`cubelab:training:v1`. Drive snapshots, `SyncEnvelope`, filenames, csTimer
imports and the Drive/csTimer 10 MB cap are unchanged.

- Export reads the controller's last committed store and blocks while Training
  is unreadable, has a pending save or continuity decision, or has an active
  visit. A genuinely absent key omits the section; an existing preferences-only
  store is included.
- Native restore replaces Training only when a valid section exists and the user
  confirms. The confirmation shows local and backup attempt/session/calibration
  counts. A file without Training leaves local Training unchanged. Imported
  visits must all be ended and are never resumed.
- The existing durable replacement journal adds `training`, captures its raw
  previous bytes (including unreadable bytes), writes it after sessions,
  settings, sync and Drive, and records the commit marker only after every key.
  Rollback skips a key already at its captured value, so a still-failing quota
  does not falsely report an incomplete rollback. `adoptSavedTraining` updates
  the controller in memory without a second write, so Hub, Practice history,
  reports and Algorithms recalculate.
- Native files up to 10 MB compact stay `.json`. Larger files use checked gzip
  (`.json.gz`) within 16 MB encoded / 64 MB decoded bounds using browser
  `CompressionStream`/`DecompressionStream`. The export is decompressed and
  validated again before download. Import detects gzip by magic bytes and
  rejects oversized, corrupt/truncated, invalid UTF-8, invalid JSON and invalid
  backup/Training data before mutation. Legacy `.json` files remain importable;
  older builds cannot read `.json.gz`.

Measured synthetic sizes and timings (single-run/median observations, not
product thresholds):

- Node/jsdom: 8,000 Training attempts plus 10,000 solves serialized to 16.9 MB
  pretty / 9.4 MB compact; pretty serialization 27.9 ms median (24.9–33.7 ms),
  compact 17.1 ms (16.3–17.6 ms), `parseBackup` validation 170.8 ms
  (166.1–178.6 ms). A 10,500-attempt backup (11.9 MB compact JSON) gzipped to
  217,932 bytes in 32.1 ms median; gunzip 20.1 ms and checked read 26.1 ms.
  The complete export/readback path at that size measured 505 ms median
  (482.5–507.1 ms).
- Chromium production preview: the 10,500-attempt synthetic file measured
  10,512,989 decoded / 129,205 encoded bytes; export 758 ms, import preview
  166 ms and committed restore 454 ms in that sample. A one-attempt Training
  restore sampled 18 ms to preview, 267 ms to commit, 828 ms to first Training
  Hub and 849 ms to Analytics → Algorithms. The large fixture used a
  memory-backed Training key because browser storage cannot hold 10 MB of
  strings; it exercised production serialization, validation and gzip paths.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; existing archived-script, SessionPanel and App ref warnings only
npm test -- src/lib/backup.test.ts src/lib/portableBackup.test.ts src/lib/replacement.test.ts \
  src/lib/startupRecovery.test.ts src/hooks/useDurableReplacement.test.ts \
  src/hooks/useTraining.test.tsx src/components/DataDialog.test.tsx src/hooks/useSync.test.ts \
  src/hooks/useSessions.test.ts src/hooks/useSettings.test.ts src/lib/startupDataSafety.test.tsx \
  src/lib/remoteBackups.test.ts src/lib/csTimerImport.test.ts
# 255 passed in 13 files
CI=1 npm run test:e2e -- e2e/training-backup.spec.ts --project=chromium --workers=4 --retries=0
# 4 passed: Training round trip with unchanged no-Training file, Hub/history/report/Algorithms;
# open Training decision blocked; failed Training write rollback; >10 MB compressed round trip
npm run build            # passed; production/PWA output, existing chunk-size warning
git diff --check         # passed
```

New regressions cover Training round trip/absent/invalid/future/open-visit
sections and old backups; portable boundaries, gzip round trip, encoded/decoded
caps, gzip bomb, truncated/corrupt input, missing codecs and legacy JSON;
Training journal rollback/old-journal/absent-key/startup cleanup; durable
Training write failure and committed adoption; unreadable-store repair; async
DataDialog compressed import/export; and a Drive snapshot without Training at
the unchanged 10 MB cap. Not exercised: live Drive, Firefox/WebKit, physical
devices, screen readers, real user data, or the full Playwright suite. The
retained limits are the Drive 10 MB cap without Training sync, no automatic
Training retention/aggregation, the 16 MB encoded / 64 MB decoded portable caps,
and `.json.gz` requiring a current build. No commit or push was made.

## Competition sessions — 2026-11-19

Implemented the approved [competition sessions design](docs/development/COMPETITION_SESSIONS_DESIGN.md).
Sessions schema v7 adds optional `kind`/`competitionFormat` metadata; solves add
optional `roundId`/`roundIndex`. Rounds remain derived from solve data. Existing
v1–v6 collections, older backups and older Drive snapshots parse unchanged, and
new writes use v7.

- The session dialog now selects Practice or Competition and an immutable ao5,
  ao12, ao50, mo3 or bo3 format. `defaultCompetitionFormat` uses mo3 for 6×6/7×7
  and ao5 otherwise. The session list shows a format badge.
- `src/lib/competition.ts` owns the single entry assignment rule, round grouping,
  result calculation through the existing stats kernel, incomplete/overfull
  handling and practice normalization. Timed solves, merges, splits and cross-tab
  additions all use it. Timed assignment scans only the open round (bounded by
  format size), not the full history.
- Attempts groups rows under expandable round headers with incomplete marks.
  Statistics lists the session's Latest/Best/DNF-tagged rounds. A completed newest
  round opens a post-round summary after the timer returns to idle; reload and
  switching to existing history do not reopen it. Rail presentation consumes the
  existing post-paint solve value.
- Merge into a competition destination re-assigns incoming solves; merge into
  practice strips round fields. Split can choose a competition destination only
  from a competition source; practice sources remain practice-only. Conversion
  to practice is typed and one-way. Deleting one attempt leaves an incomplete
  round, deleting all removes the derived round, and Undo restores round fields.
- Sync reuses the existing solve/session merge with no new conflict kind. Round
  fields pass through; merged practice sessions flatten, and competition sessions
  repair missing memberships. Analytics adds All/Practice/Competition session
  type filtering through `filterAnalyticsSolves` and session comparison.

Verification (final tree):

```bash
npm run typecheck        # passed
npm run lint             # passed; only the existing archived-script, SessionPanel and App ref warnings
npm test                 # 105 files, 1,383 tests passed
CI=1 npm run test:e2e -- e2e/competition.spec.ts --project=chromium --workers=4 --retries=0
  # 5 passed: creation/ao5 inspected round/reload, incomplete+penalty+Undo/remove, merge+split+conversion, Analytics type filter, offline installed-app round
CI=1 npm run test:e2e -- e2e/session-management.spec.ts --project=chromium --workers=4 --retries=0 --grep "merge|split"
  # 5 passed
CI=1 npm run test:e2e -- e2e/timer-response.spec.ts --project=chromium --workers=4 --retries=0
  # 1 passed (7,000-solve stop-response regression)
CI=1 npm run test:e2e -- e2e/analytics.spec.ts --project=chromium --workers=4 --retries=0
  # 15 passed
CI=1 npm run test:e2e -- e2e/timer.spec.ts --project=chromium --workers=4 --retries=0 --grep "named sessions create|per-session inspection overrides|per-session inspection can be cleared"
  # 3 passed
CI=1 npm run test:e2e -- e2e/timer.spec.ts --project=chromium --workers=4 --retries=0 --grep "backup export and import restore"
  # 1 passed
npm run build            # passed; normal production/PWA output restored, existing chunk-size warning
git diff --check         # passed
```

New regressions cover format defaults and registry bounds; assignment/spill/foreign
field discard; DNF trimming, 2-DNF ao, untrimmed mo3 and bo3; incomplete/removed
rounds; v6 reading and v7 round-trip; invalid round/competition validation; backup
round trips; merge/split/conversion; reconciliation; sync field passthrough,
practice flattening and cloud adoption; hook persistence; dialog/round UI; and
the Analytics session-type filter. Not exercised: Firefox/WebKit competition
flows, live Drive, physical devices, enabled-sync browser stop latency, and a
large-history competition-specific performance trace. The full Playwright suite
was not rerun. No commit or push was made.

## Persistence and Analytics performance pass — 2026-11-19

Two focused simplifications landed, plus a measured follow-up map for Drive
sync and startup. All figures below use deterministic synthetic histories of
7,000 and 10,000 solves across 20 sessions (same fixture and runtime for the
before/after paths, 21 samples, median reported; jsdom/Node observations, not
browser thresholds).

- **Single session serialization per save.** `persistSessions` previously
  serialized twice (once inside `saveSessions`, once to track the written
  bytes). `saveSessionsSerialized` now serializes once and returns the exact
  bytes storage holds; the persist path tracks that string. The boolean
  `saveSessions` contract, storage format, write count (one per save), save
  timing, replacement-journal checks, pending-completion buffering and
  write-failure handling are unchanged.
  Measurements: at 10,000 solves (1.48 MB payload) the persist path dropped
  from 5.5 ms to 2.8 ms median; a single serialization is 4.0 ms; 7,000 solves
  (1.03 MB) dropped from 3.1 ms to 1.2 ms. Storage writes stay at exactly one
  `setItem` per save in both paths. The audit's 16.7→8.3 ms reference is the
  same shape on a different fixture.
- **One prepared rolling-series build for Analytics.** The page-level trend
  now carries the ao5/ao12/ao50/ao100/ao1000 series; the overview and the
  Progression/Averages/Personal-bests views consume the prepared result
  instead of rebuilding subsets. Overview preparation cost is unchanged
  (16.1→15.8 ms at 10,000), while per-view extra work dropped from
  12.7 ms to ~0.0 ms (Averages), 5.7 ms to 0.3 ms (Progression) and 6.2 ms to
  0.3 ms (Personal bests). Current/best values, DNF handling and chart output
  are byte-identical (equivalence is asserted by the new regressions and the
  existing Chromium suites). Edits, deletion/Undo, imports, filter changes and
  either trimming change still invalidate through the shared
  `filtered`→`trend` memos; a trimming change rebuilds exactly once.
- **Drive sync fingerprint trace (measurement only).** After one solve with
  sync enabled, the pending-state memo fingerprints the changed collection
  exactly once (0 on unchanged re-renders). One sync run then performs six
  full traversals of the same 10,000-solve state: `startFingerprint`, four
  `isLocalUnchanged` boundary checks (after the remote read, before upload,
  immediately before the remote write, after it) and `mergedFingerprint` —
  five of the six repeat an input already fingerprinted that tick. At
  10,000 solves each traversal is ~14.7 ms median (10.1 ms at 7,000), so a
  no-change run spends ~74 ms of redundant main-thread work; a repeat run
  measured 11 calls. Next step if approved: an identity-checked memo inside
  the run (WeakMap on the sessions/settings references) without changing any
  boundary semantics.
- **Startup cubing chunk (measurement only).** The production entry
  (612 kB) statically imports the 1,829 kB cubing chunk (gzip 500 kB) —
  verified in `dist/assets`: `import{…KPattern…}from"./cubing-*.js"`, with
  exactly one `new KPattern(…)` use, reached from `App.tsx → useTraining →
  TrainingController → runtime → training/cube3`. A fresh-context Chromium
  load of the production preview requests the chunk at +172 ms with no
  interaction and finishes at +462 ms; domContentLoaded lands at +559 ms and
  the timer surface at ~607 ms median (n=5). The first official scramble
  already loads the same chunk lazily via `scramble.ts`, and the PWA
  precaches it, so deferring Training's module-level `KPattern` (its only
  value uses sit inside already-async `loadCube3Model` flows, which already
  dynamically import `cubing/puzzles`) would move ~500 KB off the startup
  critical path without delaying the first scramble. Worker chunking,
  fingerprint semantics and storage architecture were deliberately left
  unchanged in this pass.

Verification (final tree, after the temporary benchmark harness was removed):

```bash
npm run typecheck        # passed
npm run lint             # passed; only the pre-existing App.tsx ref warnings
npm run build            # passed; restored normal output after mock-Drive runs
npx vitest run src/lib/storage.test.ts src/hooks/useSessions.test.ts src/lib/pendingCompletion.test.ts \
  src/lib/startupDataSafety.test.tsx src/hooks/useSync.test.ts src/hooks/useDurableReplacement.test.ts \
  src/lib/training/storage.test.ts src/lib/analytics.test.ts src/lib/analyticsSettings.test.ts \
  src/components/AnalyticsPage.test.tsx src/lib/stats.test.ts src/lib/timeTrend.test.ts \
  src/lib/sessionTransfers.test.ts    # 317 passed
CI=1 npm run test:e2e -- e2e/timer-response.spec.ts e2e/analytics.spec.ts e2e/average-trimming.spec.ts \
  --project=chromium --workers=4 --retries=0    # 19 passed (7,000-solve stop regression, 10,000-solve Analytics)
CI=1 npm run test:e2e -- e2e/session-management.spec.ts e2e/timer.spec.ts --project=chromium --workers=4 \
  --retries=0 --grep "final storage write fails|deletion record or collection cannot be saved|Clear Session when deletion intent|clear intent when the empty collection|blocks Undo before changing deletion intent|merge or split storage writes fail|solve menu handles penalties|named sessions create, switch, rename, delete, and persist|backup export and import restore"
# 9 passed (save failures, recovery, deletion/Undo, import/restore)
git diff --check       # passed
```

New regressions: `saveSessionsSerialized` returns the exact stored bytes and
writes nothing on failure; a successful save tracks its own bytes so the next
save is not buffered as an external candidate; Analytics sections must consume
one prepared five-series build and a trimming change must invalidate it
exactly once. Not measured here: browser stop-response with enabled sync,
live Drive, physical devices, and multi-engine (Firefox/WebKit) runs; the
full Playwright suite was not rerun. No commit or push was made.

## Audit follow-ups — 2026-11-19

Applied the retained follow-ups from the migration audit:

- Floating Draw Scramble/Time Trend panels now move to the nearest clear side
  when a saved or released position would cover the timer display, with pure
  geometry and browser regressions.
- Firefox 157 and WebKit 27.2 passed the focused onboarding/accessibility suites.
  WebKit required isolated ICU 74, legacy libxml2 and Flite compatibility
  libraries plus host-validation skipping; this is recorded as a compatibility
  path, not official Arch support.
- Headed Chromium 156 loaded the real timer on a nested KWin Wayland virtual
  display at 1360×860.
- The misleading Web Lock retry was removed when Web Locks are unavailable, and
  the duplicate unused `setSessionEvent` helper was removed.
- Added [incremental storage design](docs/development/INCREMENTAL_STORAGE_DESIGN.md).
- Re-downloaded the pinned Heroor/Tao audit sources and J Perm references; the
  audit reproduced 77/78 passing defaults with only the known OLL 56 exception.
- Historical records now use the current checkout path; stale nvm PATH commands
  were replaced with dated notes.
- A 10,000-solve pure analytics benchmark measured 61.7 ms total; no new cache was
  justified. Browser/chart/sync profiling remains open.

Verification: typecheck, lint (existing warnings), 103 Vitest files / 1,341
executed tests, production/PWA build, Chromium draw-scramble 15/15, single-tab
5/5, Firefox onboarding/accessibility 15/15, WebKit 15/15, and the headed nested
Wayland timer smoke. The audit did not commit or push; the delivery commit is
recorded in Git history.

## Arch Linux environment audit — 2026-11-18

Primary local development moved from Ubuntu/Zorin OS to Arch Linux rolling. The
verified desktop is KDE Plasma 6.8.3 with KWin on Wayland and systemd 262. The
verified toolchain is the official `nodejs` 26.13.1 and `npm` 12.2.2 from
`/usr/bin`; the previously documented
`~/.nvm/versions/node/v22.23.2` path does not exist on this machine. Current
instructions use the toolchain-supported Node range (22.22.2+ in the 22.x line,
24.15+, or 26+) with no nvm prefix, and `package.json` now records that
intersection instead of the old `>=22.0.0` floor. Historical entries below retain
their dated Node 22.23.2 commands and results as evidence.

Added [the Arch Linux development guide](docs/development/ARCH_LINUX.md) with
official repository packages, Playwright Chromium installation and Arch system
libraries, KDE Plasma/Wayland behavior, troubleshooting, and the verified
Chromium test path. README, AGENTS, FEATURES, ROADMAP and KNOWN_LIMITATIONS now
link to or reflect that environment. Training status/memory and dated repair
records were labeled historical or superseded where they conflicted with the
committed O1–O8 implementation; no Training code changed. Remaining current
claims were reconciled with source (Settings sections, heatmap window, split
range, reset cookie scope and release example). No application runtime source,
dependency version, production behavior, storage schema or user data changed. The only manifest change is the `engines.node` range, which now
records the locked toolchain's actual support instead of `>=22.0.0`; the one-off
Training audit script's reproduction note now uses a supported Node release.

Verification:

```bash
npm ci
npx playwright install chromium
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e -- e2e/onboarding.spec.ts e2e/accessibility.spec.ts --project=chromium --workers=4
npm run test:e2e -- e2e/onboarding.spec.ts e2e/accessibility.spec.ts --project=firefox --workers=4
PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 npm run test:e2e -- e2e/onboarding.spec.ts e2e/accessibility.spec.ts --project=webkit --workers=4
npm run test:e2e -- e2e/timer.spec.ts --project=chromium --workers=4 --grep "installed app loads scrambles while completely offline"
npm run build
```

`npm ci` installed 445 packages from the lockfile; `npm audit --omit=dev`
reported zero production advisories (the final full audit reported four
development-only moderate advisories). Typecheck passed. Lint passed with the
existing archived-evidence and React ref/purity warnings. Vitest passed 103
files with 1,341 executed tests (1,216 named definitions; parameterized cases
expand). The production/PWA build passed with the existing
chunk-size warning and 78 precache entries. The focused Chromium run passed
15/15, including axe and onboarding flows; the installed-app offline scramble
case also passed after the production service worker was installed. Firefox 157
passed the same 15 cases. WebKit 27.2 passed 15/15 using isolated ICU 74,
legacy libxml2 and Flite compatibility libraries with host validation skipped.
Chromium 156 and its headless shell launched successfully; Playwright reported
Arch as an unsupported OS and used its Ubuntu 24.04 fallback builds. The initial
FFmpeg download hit a transient DNS failure; a retry completed it, and the
ordinary trace/screenshot configuration does not require video capture. Headed
Chromium 156 also loaded the real timer on a nested KWin Wayland virtual display
at 1360×860. The Training diagram generator verified all 78 SVGs and the
complete contact sheet. The external Training audit sources were re-downloaded
at their pinned commits; the audit reproduced 57/21 reference sets, 77/78
passing defaults and only the known OLL 56 candidate-A failure. All local links
and anchors across 110 Markdown files resolve, and `git diff --check` passed.

A synthetic pure-calculation benchmark used 10,000 solves across 20 sessions:
filter 4.7 ms, trend 28.5 ms, rolling averages 13.7 ms, overview 4.7 ms,
histogram 2.0 ms, consistency 3.1 ms, Sub-X 2.2 ms, activity 2.8 ms and total
61.7 ms; `buildTrendData` took 23.1 ms. These are single-run Node observations,
not browser or physical-device thresholds. They do not justify a new cache in
the pure analytics path; chart rendering, enabled sync and stop latency still
need browser profiling.

The complete three-engine Playwright matrix, live Google Drive, physical
touch/keyboard/audio hardware, screen readers and the full 7,000–10,000-solve
browser profiling matrix were not exercised. WebKit required isolated
compatibility libraries and a host-validation skip; this is not official
Playwright support for Arch. No commit, push or deployment was made.

## Local site reset — 2026-11-11

Settings → Developer options → Danger Zone now includes **Reset All Site Data**.
The entry uses the typed confirmation **RESET** and states that Google Drive
cloud data is not deleted. The reset disables synchronization and blocks the
Drive transport before clearing app-owned state, waits up to 10 seconds for an
in-flight sync run to stop, clears CubeLab localStorage/sessionStorage keys,
CubeLab-named IndexedDB databases, CubeLab/scoped Workbox caches, the exact
application service-worker registration and readable CubeLab cookies,
revokes/clears locally held Google authorization, signals other tabs, and
reloads into first-visit onboarding. It never uploads an empty state or
deletes/replaces Drive files.

A blocked IndexedDB deletion or storage that cannot be verified as cleared
reports partial failure and offers retry; a sync that does not settle within
10 seconds clears nothing.
Other current-build tabs receive the begin/complete/failed/abandoned signals,
gate their own writes first, and either reload after completion/abandonment or
stay locked after failure so a stale in-memory collection cannot write back.
`loadSyncStorage` no longer recreates a fresh sync identity during the reset
gate (found by the cross-tab regression).

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
npm test -- src/lib/siteReset.test.ts src/lib/driveTransport.test.ts src/components/ConfirmDialog.test.tsx src/components/SettingsDialog.test.tsx
npm run test:e2e -- e2e/site-reset.spec.ts --project=chromium --workers=4
npm run build
git diff --check
```

Typecheck passed. Lint passed and retained existing warnings in archived evidence
scripts plus the pre-existing React Compiler ref/purity warnings in `App.tsx`
and `SessionPanel.tsx`. Focused Vitest passed 54/54. Chromium Playwright passed
4/4 with mock Drive: exact/cancel confirmation, full storage/IDB/cache cleanup
with unrelated data preserved, Drive content captured unchanged at completion
with no upload/delete/connect operations, first-visit and refresh onboarding, a
second reset, blocked-IDB failure/retry and cross-tab stale-tab gating. The
confirmation dialog was also inspected at 1360×900 in light and dark themes and
at 390×844 in light, and the Developer zone at 1360×900 in light; the disabled
confirmation, scrollable details list and focus ring rendered correctly. The
normal production/PWA build passed with the existing chunk-size warning, and
`git diff --check` passed. Firefox, WebKit, live Google OAuth, physical devices
and browser-managed HTTP-cache erasure were not exercised. No commit, push or
deployment was made.

## Training overhaul O8 — 2026-11-11

Integrated verification now covers a synthetic legacy and named history and a
285-attempt, 75-day chart history. The first flow exercises Begin and capture,
End, the required report, reload, read-only archive review, typed whole-session
deletion and Algorithms recalculation. The chart case checks reports and
Algorithms at 1440, 1024, 390 and 320 px in light and dark, keyboard chart
inspection, test-dispatched touch selection and axe serious/critical results.
Saved `rawMs` and `createdAt` values were unchanged by report/chart rendering.
The audit exposed one accessibility defect in the revision toggle in
`AlgorithmsAnalytics.tsx`; the toggle name now includes its visible revision count.

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
CI=1 npm run test:e2e -- e2e/training-integrated.spec.ts --project=chromium --workers=4 --retries=0
CI=1 npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4 --retries=0 --grep 'algorithm tracking stays prospective|Algorithms analytics|session report supports|archive filters'
CI=1 npx playwright test e2e/training-integrated.spec.ts --project=chromium --workers=1 --retries=0 --grep 'chart-heavy' --reporter=json
npm run build
git diff --check
```

Typecheck and lint passed; lint retained seven existing warnings. The integrated
spec passed 2/2 and the four existing Training regression cases passed 4/4 in
Chromium with mock Drive. The normal production/PWA build passed with the
existing chunk-size warning. The measurement run seeded **285 attempts
(337,771 bytes)**; archive review open sampled **27.2, 35.8 and 44.3 ms**, and
Algorithms open with charts measured **347.6 ms**. These are single-run synthetic
observations, not performance thresholds. No axe serious or critical violations
remained in the report or Algorithms views.

Firefox, WebKit, physical touch/keyboard hardware, assistive technology, live
Drive and the 7,000–10,000-solve profiling matrix were outside this pass. The
integrated history establishes flow and rendering behavior at 286 attempts, not
a production scale ceiling. No commit, push, deployment or publication was made.

## Training overhaul O7 — 2026-11-11

Optional tracking is off by default. New attempts always count by case.
Tracking captures an exact verified revision at timing start and unlocks
management and session overrides. Off-period attempts stay case-only.
Historical revision statistics remain visible in Analytics → Algorithms.

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
npm test -- src/lib/training/controller.test.ts src/lib/training/analytics.test.ts src/lib/training/reports.test.ts src/lib/training/sessionFoundation.test.ts src/lib/training/domainStorage.test.ts src/lib/training/algorithmSelection.test.ts src/lib/training/storage.test.ts src/lib/training/persistenceIntegration.test.ts src/lib/training/stats.test.ts src/components/TrainingPage.test.tsx src/hooks/useTraining.test.tsx
npm test -- src/lib/training/controller.test.ts
CI=1 npm run test:e2e -- e2e/training-hub.spec.ts e2e/training.spec.ts --project=chromium --workers=4 --retries=0
CI=1 npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4 --retries=0 --grep 'algorithm tracking stays prospective|case selection, user algorithm|built-in defaults work'
CI=1 npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4 --retries=0 --grep 'algorithm tracking stays prospective'
npm run build
git diff --check
```

Typecheck, lint, 141 focused Vitest tests and the normal production/PWA build
passed. The controller follow-up passed all 29 tests, including exact Undo
for a case-only attempt after re-enabling tracking. Initial unit fixtures
that exercised attribution and the manager needed explicit opt-in. The
Training Chromium run passed 33 of 36 cases with mock Drive. Two management
cases passed after scoping their dialog locators. The tracking case passed
after scoping the revision picker. Browser coverage includes on → off → on,
fixed session overrides, preserved historic charts, 320 px and offline
practice. Lint retained seven existing warnings. Vite emitted its existing
chunk-size warning. Full application suites, Firefox, WebKit, live Drive and
large-history profiling were outside this pass.

## Training overhaul O5, O6a and O6b — 2026-11-11

Reports show measured time and signed comparison, estimated Recognition
components with coverage, and an inspectable chart. The Hub and archive
support recent sessions, filtered review and scoped typed deletion. Algorithms
analytics reads Training history and keeps ordinary Solve Analytics separate.

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
# O5
npm test -- src/lib/training/reports.test.ts src/lib/training/visits.test.ts src/lib/training/stats.test.ts src/components/TrainingPage.test.tsx
CI=1 npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4 --retries=0 --grep 'session report supports|all-DNF report|refresh resumes'
npm run build
# O6a
npm test -- src/lib/training/controller.test.ts src/lib/training/domainStorage.test.ts src/lib/training/reports.test.ts src/lib/training/sessionFoundation.test.ts src/components/TrainingPage.test.tsx
CI=1 npm run test:e2e -- e2e/training-hub.spec.ts e2e/training.spec.ts --project=chromium --workers=4 --retries=0 --grep 'Training Hub|archive filters|refresh resumes|all-DNF report|failed Training deletion|anchored confirmation'
npm run build
# O6b
npm test -- src/lib/training/analytics.test.ts src/lib/training/reports.test.ts src/lib/training/stats.test.ts src/lib/analytics.test.ts src/components/AnalyticsPage.test.tsx
CI=1 npm run test:e2e -- e2e/training.spec.ts e2e/analytics.spec.ts --project=chromium --workers=4 --retries=0 --grep 'Algorithms analytics|filters, compares|does not route timer keys|horizontal overflow on mobile|fits the page|increased interface zoom|production Training code'
# Final focused verification
npm test -- src/lib/training/analytics.test.ts src/lib/training/reports.test.ts src/lib/training/controller.test.ts src/lib/training/domainStorage.test.ts src/lib/training/sessionFoundation.test.ts src/lib/training/stats.test.ts src/lib/training/visits.test.ts src/lib/analytics.test.ts src/components/AnalyticsPage.test.tsx src/components/TrainingPage.test.tsx
CI=1 npm run test:e2e -- e2e/training-hub.spec.ts e2e/training.spec.ts e2e/analytics.spec.ts --project=chromium --workers=4 --retries=0 --grep 'Algorithms analytics|archive filters|session report supports|all-DNF report|refresh resumes|Training Hub|filters, compares|does not route timer keys|horizontal overflow on mobile|fits the page|increased interface zoom|production Training code'
npm run build
git diff --check
```

O5 passed 32 Vitest and three Chromium cases. O6a passed 65 Vitest and eight
Chromium cases. O6b passed 68 Vitest and seven Chromium cases. The final pass
passed 139 Vitest tests, 14 Chromium cases with mock Drive, typecheck, lint and
the normal production/PWA build. Final lint retained seven existing warnings.
Vite emitted its existing chunk-size warning. Verification covered offline
practice, narrow chart inspection, failed deletion retry, history recalculation
and separation of the four Algorithms categories. Full application suites,
Firefox, WebKit, live Drive and large-history profiling were outside this pass.

## Training overhaul O4 — 2026-11-11

End and Leave share an anchored confirmation. The idle prompt is configurable
and defers while armed or running. A checked nonempty end opens the exact
report and preserves its destination through reload. Recovery offers a choice
when closure is ambiguous. Empty ends skip the report and archive row.

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
npm test -- src/lib/training/controller.test.ts src/lib/training/visits.test.ts src/lib/training/domainStorage.test.ts src/lib/training/sessionFoundation.test.ts src/lib/training/storage.test.ts src/lib/training/persistenceIntegration.test.ts src/lib/training/stats.test.ts src/hooks/useTraining.test.tsx src/hooks/useTimer.test.ts src/components/TrainingPage.test.tsx src/lib/startupDataSafety.test.tsx
CI=1 npm run test:e2e -- e2e/training-hub.spec.ts e2e/training.spec.ts --project=chromium --workers=4 --retries=0
CI=1 npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4 --retries=0 --grep 'recovery returns to Analytics|a new tab on Timer|all-DNF report|anchored confirmation|idle waits'
npm run build
git diff --check
```

Typecheck, lint and 155 focused Vitest tests passed. Both full Training
Chromium runs passed 31 cases with mock Drive, including offline practice,
deletion and Undo, failed end writes and interrupted report delivery. A
five-case rerun included Analytics recovery. The normal production/PWA build
passed. Lint retained seven existing warnings, and Vite emitted its existing
chunk-size warning. The confirmed-closure path was exercised with a supplied
signal in a controller test. Browsers' ambiguous reopening path was exercised
in Chromium. Full application suites, Firefox, WebKit, physical devices and
live Drive were outside the focused pass.

## Training overhaul O3 — 2026-11-11

**Begin practice** captures a named session and its case revisions before
setup generation. Recognition collects any required calibration for its own
set at Begin. The readout, Last Result, Attempts and Statistics use the active
session. Manual End and resume/end recovery are available while O4 owns
confirmation, idle handling and mandatory report delivery.

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
npm test -- src/lib/training/controller.test.ts src/lib/training/sessionFoundation.test.ts src/lib/training/domainStorage.test.ts src/lib/training/calibration.test.ts src/lib/training/algorithmSelection.test.ts src/lib/training/storage.test.ts src/lib/training/persistenceIntegration.test.ts src/components/TrainingPage.test.tsx src/hooks/useTraining.test.tsx src/lib/startupDataSafety.test.tsx
CI=1 npm run test:e2e -- e2e/training-hub.spec.ts e2e/training.spec.ts --project=chromium --workers=4 --retries=0
npm test -- src/components/TrainingPage.test.tsx
npm run build
git diff --check
```

Typecheck, lint, 142 focused Vitest tests and 29 Chromium cases passed. The
first Training browser pass caught four seeded setups dated after their
attempts and two tests that had not resumed after reload. After correcting
those cases, both full Training Chromium runs passed, including offline
practice, calibration, save failure, deletion/Undo and session scoping. The
final component check covered an equivalent memoization cleanup. Lint retained
seven existing warnings. The normal production/PWA build emitted the existing
chunk-size warning. Full application suites, Firefox/WebKit, physical devices
and live Drive were outside this phase's focused verification.

## Training overhaul O2b — 2026-11-11

Training opens the Hub with saved selections, category statistics and a local
case draft. The transitional **Open practice workspace** action preserves the
existing practice and recovery flows until O3.

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
npm test -- src/components/TrainingPage.test.tsx src/hooks/useTraining.test.tsx src/lib/startupDataSafety.test.tsx src/lib/training/sessionFoundation.test.ts src/lib/training/controller.test.ts src/lib/training/stats.test.ts src/lib/training/algorithmSelection.test.ts src/lib/training/domainStorage.test.ts
CI=1 npm run test:e2e -- e2e/training-hub.spec.ts e2e/training.spec.ts --project=chromium --workers=4 --retries=0 --grep 'Training Hub|keyboard and touch use the shared timer|initial calibration is explicit|refresh resumes|storage conflicts preserve|invalid Training store|inactivity ends|restored-tab ambiguity|failed writes retain|Training split|saved outcome|failed Training deletion|production Training code'
npm run build
git diff --check
```

Typecheck, lint (seven existing warnings), 91 Vitest tests, 16 Chromium cases
with mock Drive, and the normal production/PWA build passed. Browser coverage
includes a fresh Hub with no Training storage writes, draft edits at 1440 px
and 320 px with unchanged stored history, and production offline practice.
The build emitted the existing chunk size warning. Full suites and
Firefox/WebKit were outside the focused change. Live Drive was not exercised.

## Training overhaul O2a — 2026-11-11

Timer's Create session dialog uses the shared session-name allocator and the
selected event label. The [allocation decision](docs/training/PROJECT_MEMORY.md#e162-o2a-session-name-allocation--2026-11-11)
records suffix reuse and how imported and synced names occupy slots.

Node 22.23.2 verification:

```bash
npm run typecheck
npm run lint
npm test -- src/lib/sessionNames.test.ts src/lib/sessions.test.ts src/lib/sessionTransfers.test.ts src/lib/csTimerImport.test.ts src/lib/sync.test.ts
npm test -- src/components/SessionSetupDialog.test.tsx
CI=1 npm run test:e2e -- e2e/session-management.spec.ts e2e/timer.spec.ts --project=chromium --workers=4 --retries=0 --grep 'suggests Timer session names|named sessions create, switch, rename, delete, and persist|csTimer preview keeps ranked names|duplicate session names from Drive'
npm run build
```

Typecheck, lint (seven existing warnings), 211 Vitest tests, four Chromium
cases with mock Drive, and the normal production/PWA build passed. The first
Chromium launch could not start the local preview server under restricted
access. The local-access retry passed. The build emitted the existing chunk
size warning.

## Training overhaul O1 — 2026-11-11

O1 adds optional named-session configuration to Training's v1 visit records.
Existing visit IDs retain ownership of saved attempts. The checked store
protects captured revisions and ended named attempts and saves a pending report
with every nonempty end. Legacy records are read without migration. The
[progress tracker](docs/training/overhaul/CURRENT_PROGRESS.md) holds the current handoff.

Verification used Node 22.23.2 and synthetic data:

```bash
npm run typecheck
npm run lint
npm test -- src/lib/training/sessionFoundation.test.ts src/lib/training/domainStorage.test.ts \
  src/lib/training/storage.test.ts src/lib/training/records.test.ts src/lib/training/visits.test.ts \
  src/lib/training/controller.test.ts src/lib/training/calibration.test.ts src/lib/training/stats.test.ts \
  src/lib/training/algorithmSelection.test.ts src/lib/training/persistenceIntegration.test.ts \
  src/hooks/useTraining.test.tsx src/components/TrainingPage.test.tsx src/lib/startupDataSafety.test.tsx
# 173 passed across 13 files
CI=1 npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4 --retries=0 \
  --grep 'keyboard and touch use the shared timer|initial calibration is explicit|refresh resumes|storage conflicts preserve|invalid Training store|inactivity ends|restored-tab ambiguity|failed writes retain|saved outcome|failed Training deletion'
# 11 passed with mock Drive
npm run build
# Production build and PWA generation passed with mock Drive disabled
git diff --check
```

The initial `npm test -- src/lib/training/domainStorage.test.ts` run failed at
the two new cases before implementation. The first combined run caught a
deletion fixture that rolled back visit activity. The corrected fixture retains
the saved timestamp. Chromium's first launch and a `DEBUG=pw:webserver` retry
hit a local access restriction before any browser cases ran. The run with local
browser access passed. Lint reported seven pre-existing warnings in the
Training audit scripts and `SessionPanel`. Vite emitted its chunk-size warning.
The O1 documentation paths, anchors and changed-file whitespace passed.

The full unit and browser suites, Firefox, WebKit, the offline browser case and
live Drive validation were outside this local persistence slice. Whole-session
deletion and the named-session UI are covered by later phases.

## Compact Attempt details and Undo — 2026-11-11

Implemented the approved compact Training dialog with a combined case and
result summary, copyable setup, inline attribution editor, and separate
correction and deletion actions. Deletion from the menu or dialog uses
Timer’s notification with Undo. Practice History stays open and the
notification remains usable inside it. Checked restoration preserves the
original record, visit membership and renewal totals. Failed saves show
recovery controls and report success only after a committed retry.

Verification used Node 22.23.2 and isolated contexts:

```bash
npm run typecheck
npm run lint
npm test -- src/components/TrainingPage.test.tsx src/lib/training/controller.test.ts \
  src/lib/training/domainStorage.test.ts src/lib/training/storage.test.ts \
  src/lib/training/persistenceIntegration.test.ts src/lib/training/visits.test.ts \
  src/lib/startupDataSafety.test.tsx
# 118 passed
npm run test:e2e -- e2e/training.spec.ts e2e/timer.spec.ts --project=chromium --workers=4 \
  --grep 'refresh resumes|long Attempts|saved outcome|failed Training deletion|desktop/mobile light/dark|solve menu handles|window boundary'
# 8 passed with mock Drive
npm run build
git diff --check
```

A separate Chromium dev-server check inspected the dialog at 1440 and 320 px,
verified the exact setup text on the clipboard, and exercised the bottom-right
Undo notification. The full browser suite, Firefox, WebKit and live Drive were
outside this focused Training and Timer check.

## Training attempt action menu — 2026-11-11

Clicking a Training attempt or pressing Enter opens the same row-anchored
action menu as a Timer solve. Right-click uses the browser’s context menu.
The attempt menu offers result correction, clipboard actions, Attempt Details
and typed deletion. Both histories share popup positioning and keyboard
navigation. Moving keyboard focus to a distant row keeps the popup anchored
while the list settles. Existing Training details expose attribution and
recovery when a save fails.

Verification used Node 22.23.2 and isolated Chromium contexts. Commands:

```bash
npm run typecheck
npm run lint
npm test -- src/components/TrainingPage.test.tsx src/lib/historyWindow.test.ts \
  src/lib/training/records.test.ts src/lib/training/domainStorage.test.ts src/lib/training/visits.test.ts
# 52 passed
npm run test:e2e -- e2e/training.spec.ts e2e/timer.spec.ts e2e/responsive-timer.spec.ts \
  --project=chromium --workers=4 \
  --grep 'refresh resumes|long Attempts|window boundary|menu correction fails|solve menu handles|solve menu on touch|desktop/mobile light/dark'
# 8 passed with mock Drive
# Right-click follow-up:
npm test -- src/components/TrainingPage.test.tsx
# 8 passed
npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4 --grep 'refresh resumes'
# 1 passed with mock Drive
npm run build
git diff --check
```

The menu was visually checked in Chromium at 1440 px and 320 px. An isolated
quota-failure check verified that a rejected menu deletion kept the saved
attempt visible until Retry save succeeded. The full suite, Firefox, WebKit
and live Drive were outside this focused UI check.

## Approved Training workspace redesign — 2026-11-11

Implemented the five redesign stages in the
[approved blueprint](docs/training/ui-audit/REDESIGN_PLAN.md). Training shares
Timer's Statistics and Attempts presentation, reserves usable history space
alongside the resize grip and uses compact Setup and Statistics options.
Begin, Next, Retry and Resume share the Setup toolbar. The stable notation
track keeps the clock in place across modes and preview changes. The local
execution preview is on by default. Recognition still renders only the
setup and fixed precursor. Last Result keeps its preferred floating geometry
and docks below the clock in constrained layouts.

Checked category and visit changes now use a single candidate. Superseded and
expired setup generation cannot restore a ready timer. Calibration review,
saved attempts and failed writes receive distinct feedback. Attempt Details
displays the saved record while recovery is pending and exposes retry and
recovery export inside the dialog. Reports open directly from their notice.
The approved SVGs, algorithms, Training schema and calculation rules are
unchanged.

[Delivery report](docs/training/ui-redesign/DELIVERY.md) ·
[Rendered before/after comparisons](docs/training/ui-redesign/index.html) ·
[Geometry and computed styles](docs/training/ui-redesign/measurements.json) ·
[Training memory E15](docs/training/PROJECT_MEMORY.md#e15-approved-training-workspace-redesign--2026-11-11)

At 1440×900, both rails are 296 px. Training's first timing row changed from
40.34 px to 51.59 px at its default allocation. Timer is 53.84 px at its
default. Both measure 53.84 px when given the same 267 px Statistics allocation.
Ordinary Attempts and Solves rows are 46.94 px. The Training clock centre was
at (872, 501.5) CSS px across inactive, execution, recognition, preview on/off
and calibration review captures. The frame-sampled browser test also asserts
an unchanged anchor during ordinary transitions.

Verification used Node 22.23.2, isolated fixtures, mock Drive for Playwright
and four workers per browser. Focused command groups and results:

```bash
npm run typecheck
npm run lint
npm test -- src/components/StatsPanel.test.tsx src/components/SessionPanel.test.tsx \
  src/lib/historyWindow.test.ts src/components/TrainingPage.test.tsx \
  src/lib/training/statisticsPreferences.test.ts src/lib/training/stats.test.ts
# 53 passed

npm test -- src/lib/training/controller.test.ts src/lib/training/storage.test.ts \
  src/lib/training/runtime.test.ts src/lib/training/calibration.test.ts \
  src/lib/training/visits.test.ts src/hooks/useTraining.test.tsx
# 91 passed

npm test -- src/timer/machine.test.ts src/hooks/useTimer.test.ts \
  src/components/TimerStage.test.tsx src/components/ScramblePanel.test.tsx \
  src/components/ToolPanel.test.tsx src/lib/toolPanelLayout.test.ts
# 60 passed

npm run test:e2e -- e2e/training.spec.ts e2e/sidebar-resizable.spec.ts \
  e2e/timer-stability.spec.ts e2e/accessibility.spec.ts --project=chromium --workers=4
# 41 passed on the first green pass, 44 passed with final coverage

npm run test:e2e -- e2e/timer.spec.ts e2e/cross-tab-timing.spec.ts \
  e2e/draw-scramble.spec.ts e2e/timer-response.spec.ts --project=chromium --workers=4
# 85 passed and one failed while a Clock scramble was pending

npm run test:e2e -- e2e/training.spec.ts e2e/draw-scramble.spec.ts e2e/timer.spec.ts \
  --grep 'refresh resumes|window boundary|long Attempts|large histories|Last Result|unavailable state for non-cube puzzles|desktop/mobile light/dark' \
  --project=chromium --workers=4
# 10 passed, including the corrected Clock state and the 200/201 threshold

npm run test:e2e -- e2e/training.spec.ts e2e/sidebar-resizable.spec.ts \
  --grep 'keeps the timing surface|keeps the saved outcome|Last Result drag|keyboard resizing' \
  --project=firefox --workers=4
# 4 passed

npm run test:e2e -- e2e/training.spec.ts e2e/sidebar-resizable.spec.ts \
  --grep 'keeps the timing surface|keeps the saved outcome|Last Result drag|keyboard resizing' \
  --project=webkit --workers=4
# 4 passed

npm run test:e2e -- e2e/training.spec.ts \
  --grep 'docks Last Result when a wide zoomed viewport|keeps the timing surface|Last Result drag' \
  --project=firefox --workers=4
# 3 passed with the final height-aware docking

npm run test:e2e -- e2e/training.spec.ts \
  --grep 'docks Last Result when a wide zoomed viewport|keeps the timing surface|Last Result drag' \
  --project=webkit --workers=4
# 3 passed with the final height-aware docking

npm run build
node scripts/training/generate-diagrams.mjs --all --check
git diff --check
```

The visual matrix includes 1440×900, 1280×720, 1024×768, the 1100/1101
and 720/721 dock thresholds, 900/901 and 680/681 stack thresholds, 390×844,
320×740, short landscape and short desktop. Actual 150% Chromium browser
zoom was tested separately from CubeLab's 125% and 150% interface zoom.
Long times fit clear of the default Last Result at the two zoomed desktop
sizes that reproduced overlap. Keyboard focus was checked in report,
case editor, calibration and settings transitions. Long notation scrolled by
keyboard within Setup while the clock stayed anchored. At 320×740, Keep
sample was focused and visible after stopping calibration.
[Browser zoom evidence](docs/training/ui-redesign/browser-zoom.json)

Production Chromium profiling used 250 and 8,000 synthetic attempts,
two warm-up cycles and seven samples per configuration at 1440×900.
With default Statistics, median stop-to-first-frame was 29.9 ms
(22.2–37.0 ms) and 366.5 ms (356.5–416.6 ms), respectively. Median checked
save cost was 9.2 ms and 222.8 ms. With ao25 and ao100 also enabled,
stop-to-first-frame medians were 34.9 ms and 471.1 ms. Each sample stored
one attempt, with the measured input interval agreeing within 0.1 ms.
The 8,000-attempt fixture serialized to about 8.1 MB. Both runs used the
same memory-backed Training key while exercising production validation and
serialization. The pre-redesign captures are visual and provide no paired
production timing baseline. [Profile data](docs/training/ui-redesign/performance.json)

The initial Chromium Training pass had four failures from outdated copy and
accessible-name assertions. They passed after the assertions and case-action
name were updated. Lint reports existing SessionPanel and audit-script warnings.
The build retains the chunk-size warning. Mock Drive coverage includes backup,
restore and conflict review. Full suites, physical devices, real screen readers
and live Drive remain outside this verification. Existing working changes were
preserved. At that checkpoint, the redesign was local and uncommitted; it is
committed in the current baseline.

## Training UI consistency and statistics — 2026-11-10

Training uses Timer's measured Statistics presentation, history rows and
windowing, and responsive split. Each category keeps its own visible rows,
order, Current/Best options and recognition series. Detailed statistics opens
By Case and By Algorithm views. Attempts opens existing result actions across
the full category history. Training Tools was removed. Last Result retains
its geometry and run-time behavior. The setup uses the Scramble layout, the
footer shows category and visit count, and recognition still conceals its
upcoming target. [Training memory E14](docs/training/PROJECT_MEMORY.md#e14-training-ui-consistency-and-statistics--2026-11-10)
records the reuse decisions, file inventory and domain boundaries.

Verification used Node 22.23.2, synthetic records, isolated browser contexts
and sequential suites. Commands and results:

```bash
npm test -- src/lib/training src/components/TrainingPage.test.tsx --maxWorkers=2
# 278 passed in 24 files

npm test -- src/components/StatsPanel.test.tsx src/lib/stats.test.ts \
  src/lib/statInsights.test.ts src/lib/averageTrimming.test.ts \
  src/lib/historyWindow.test.ts src/lib/toolPanelLayout.test.ts \
  src/components/ToolPanel.test.tsx src/components/TimerStage.test.tsx \
  src/hooks/useTimer.test.ts src/hooks/useTraining.test.tsx \
  src/hooks/usePostPaintValue.test.ts --maxWorkers=2
# 130 passed in 11 files

npm run typecheck
npm run lint
npm run build
git diff --check
node scripts/training/generate-diagrams.mjs --all --check
# Lint retains the existing SessionPanel Date.now warning. Build retains the
# chunk-size warning. Generator verifies all 78 approved SVGs and contact sheet.
```

Chromium used production preview and mock Drive, with `--workers=4`:

```bash
npm run test:e2e -- e2e/training.spec.ts e2e/sidebar-resizable.spec.ts \
  e2e/statistics.spec.ts --project=chromium --workers=4
# Initial 35/37. Restored mobile statistics measurement and used the visible
# Attempts row text as its accessible name.

npm run test:e2e -- e2e/training.spec.ts e2e/sidebar-resizable.spec.ts \
  e2e/statistics.spec.ts e2e/average-trimming.spec.ts e2e/timer.spec.ts \
  e2e/timer-response.spec.ts e2e/cross-tab-timing.spec.ts \
  e2e/draw-scramble.spec.ts e2e/timer-stability.spec.ts \
  e2e/responsive-timer.spec.ts e2e/accessibility.spec.ts \
  --project=chromium --workers=4
# 141/142 on the broad pass. The remaining assertion raced the intentionally
# delayed Solves count. The test now waits for the same expected count.

npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4
# 16/17 on the final Training sweep. The new customization locator matched
# reorder buttons as well as the checkbox; the checkbox locator is now exact.

npm run test:e2e -- e2e/training.spec.ts e2e/timer.spec.ts \
  e2e/timer-stability.spec.ts \
  --grep 'Detailed statistics supports|large histories window rows|removes instructional captions' \
  --project=chromium --workers=4
# 3/3 passed, including both corrected assertions and Timer windowed history.

npm run test:e2e -- e2e/training.spec.ts --grep 'Last Result drag' \
  --project=chromium --workers=4
# 1/1 passed, including fit of the default actions after docking.
```

The browser coverage includes keyboard and synthetic touch timing, exact-once
recording, recognition secrecy and calibration, DNF correction/deletion,
independent persisted sidebar layouts, history windowing/show-all and scroll,
dialog focus, responsive stacking and production offline behavior. Timer
coverage includes resize bounds, statistics settings and trimming, solve
actions and Undo, backup/import and mock Drive, and Draw Scramble. Axe reported
zero serious or critical violations in the tested Training light/dark views
and settings and detailed-statistics dialogs.

Inspected before/after screenshots at 1440×900 and final views at 390×844 and
320×740. The screenshot set includes both Timer and Training themes, the
sidebars, detailed tabs, and recognition. Visual review restored the existing
dialog border/backdrop and adjusted Last Result dimensions to fit its default
actions. The before/after SVG manifest matched all 78 assets. Aggregate
SHA-256 is `f8674bbb3337ec07ce7c2ee09440314762c052d59c706a5cb460367967433825`.
The initial regression run, `npm test -- src/components/TrainingPage.test.tsx
--maxWorkers=2`, failed on the new shared-panel assertion before implementation.
The first restricted Training unit run blocked two SVG verification
subprocesses. Both passed with process access.

Full Vitest, full Playwright, Firefox, WebKit, physical hardware, screen
readers, live Drive and long-history stop-latency profiling were outside this
focused verification. At that checkpoint, the working changes remained local
and uncommitted; the implementation is committed in the current baseline.
Stop after this refinement.

## Training built-in default algorithms — 2026-11-10

The owner removed CubeLab's internal F12 bundling restriction. All **57 OLL** and
**21 PLL** standard cases now resolve to a read-only, mathematically verified
built-in default without user entry. OLL uses the owner-approved Heroor records
with the E9 OLL 45 (`F R U R' U' F'`) and OLL 56
(`r U r' (U R U' R')2 r U' r'`) corrections. PLL uses only the first-listed Tao
Yu algorithm per case; the 37 additional variants remain excluded.

The catalog lives in `src/lib/training/catalog/defaultAlgorithms.ts` with stable
`<caseId>:alg:default-v1`, version-1 immutable records, provenance/correction/frame
metadata, and default/generator links. `algorithmSelection.ts` resolves a stored
preference first, then the built-in default, then the latest verified custom
algorithm. Built-ins are never copied into `customAlgorithms` or duplicated on
startup; users can switch to custom algorithms and revisions without losing
history. Training storage remains schema **v1** with no migration. Edit Cases now
shows the built-in default, the preferred choice, custom algorithms and
verification status. A new user sees **57 enabled · 57 with verified algorithms**
for OLL and **21 enabled · 21 with verified algorithms** for PLL.

**Provenance/legal limitation:** the owner removed the internal gate, but this is
not a third-party redistribution licence. Heroor has a README-only MIT claim and
no `LICENSE` file; Tao's MIT software licence credits AlgDb for other algorithms.
The implementation bundles only the 78 owner-approved short functional sequences,
independently normalized/verified and assembled with source provenance, not a
copied compilation, diagrams, presentation structure or extra variants. It
asserts no third-party redistribution licence. Written permission or legal review
remains advisable; see [Training memory E13](docs/training/PROJECT_MEMORY.md#e13-built-in-default-ollpll-catalog--2026-11-10).

Verification used Node **22.23.2**, synthetic data and isolated browser contexts:

```bash
npm test -- src/lib/training --maxWorkers=2
# 267 passed across 22 files

npm test -- src/lib/training src/components/TrainingPage.test.tsx --maxWorkers=2
# 272 passed across 23 files

npm run typecheck
npm run lint
npm run build
# All passed. Lint retains only the pre-existing SessionPanel Date.now warning.
# Build retains the existing >500 kB chunk warning; no ineffective-dynamic-import warning.

git diff --check
# Passed

node scripts/training/generate-diagrams.mjs --all --check
# Verified 78 diagrams and the complete contact sheet

npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4
# 15/15 passed
```

Catalog tests validate all 78 records structurally and against cube states,
exercise **624** setup combinations (78 cases × execution/recognition × all four
AUFs), verify the exact OLL 45/56 corrections, exclude extra PLL variants, and
check stable IDs/provenance. Runtime tests cover built-in and custom preference
resolution, custom revision replacement of a built-in, disabled/empty pools,
recognition's two-case minimum and repeat avoidance. Persistence tests round-trip
stored built-in preferences and historical attribution snapshots without adding
defaults to storage. Chromium covers new-user defaults, refresh, PLL counts, Edit
Cases display, custom history preservation, timer/calibration and offline use.
Aggregate SHA-256 of the 78 SVG files:
`f8674bbb3337ec07ce7c2ee09440314762c052d59c706a5cb460367967433825`;
no SVG or diagram-generator source changed. Ordinary session bytes remain
unchanged in the browser regression.

Intentionally not run: full Vitest/full multi-engine Playwright or `npm run check`
(no release requested), Firefox/WebKit, physical hardware, assistive technology,
live Drive/OAuth, or large-history Training profiling. No dependency, commit,
push, deployment or publication was performed. Unrelated onboarding and working
changes are preserved.

## Training Phase 4 — 2026-11-10

> **Superseded in part by the built-in default section above (E13):** Phase 4
> originally shipped the complete UI with user-provided algorithms only. The
> defaults are now available; the Phase 4 architecture, timer, calibration,
> statistics and recovery behavior below remain current.

The explicitly expanded 4A/4B/4C implementation is complete: checked Training
controller/runtime and hook, one shared manual timer with a start-time eligibility
and immutable-context gate, third navigation destination, approved static case
assets/selection/presets/user algorithms, shared floating Tools/Last Result frames,
seven-repetition calibration and renewal, category statistics, corrections/typed
attempt deletion, visit recovery and recalculated reports. Training remains
local-only and excluded from ordinary backups/Drive. Architecture, exact file
inventory and remaining limits are in
[Training memory E12](docs/training/PROJECT_MEMORY.md#e12-expanded-phase-4--complete-training-ui-and-shared-timer--2026-11-10);
[current Training status](docs/training/CURRENT_STATUS.md) is the short entry point.

Verification used Node **22.23.2**, synthetic data and isolated browser contexts.
Separate suites ran sequentially. Final/relevant commands and results:

```bash
npm test -- src/lib/training --maxWorkers=2
# 250 passed across 20 files

npm test -- src/hooks/useTraining.test.tsx src/hooks/useScramble.test.ts src/components/TrainingPage.test.tsx src/components/ToolPanel.test.tsx src/components/TimerStage.test.tsx src/hooks/useTimer.test.ts src/timer/machine.test.ts src/hooks/usePostPaintValue.test.ts src/lib/alerts.test.ts src/lib/storage.test.ts src/lib/backup.test.ts src/lib/sessions.test.ts src/lib/sync.test.ts src/hooks/useSettings.test.ts src/hooks/useSync.test.ts --maxWorkers=2
# 370 passed across 15 files

npm test -- src/hooks/useTraining.test.tsx src/components/TrainingPage.test.tsx --maxWorkers=2
# 6 passed across 2 files after the final unsaved-exit regression; overlaps above

npm run typecheck
npm run lint
npm run build
# All passed. Final build restores ordinary output without mock Drive.

git diff --check
```

Focused milestone runs also passed: initial controller 8/8; controller/shared
machine/hook 34/34; runtime/component 7/7; shared timer/readout/tools/component
49/49. Initial missing-controller tests established the new regression boundary.
A jsdom dialog stub and a native-selector locator were corrected during test
setup. Restricted localhost/child-process launches prevented browser startup and
two SVG subprocess checks; they passed with process access. One later permission-review timeout succeeded on its permitted retry. No test assertions,
storage guards or verification rules were weakened. Final review added a failing-then-passing regression for navigation while a completion save was pending; the retained candidate now includes the visit end before Retry. Lint retains only the existing
SessionPanel Date.now purity warning. Vite reports the >500 kB main/cubing chunk
warning; this is not a large-history or bundle-performance clearance.

Production-preview Chromium commands (mock Drive, **four workers**):

```bash
npm run test:e2e -- e2e/training.spec.ts --project=chromium --workers=4
# Final full Training file: 14/14 passed
npm run test:e2e -- e2e/training.spec.ts --grep 'floating Training|production Training' --project=chromium --workers=4
# Earlier added panel/offline checks: 2/2 passed

npm run test:e2e -- e2e/timer.spec.ts e2e/timer-response.spec.ts e2e/cross-tab-timing.spec.ts e2e/draw-scramble.spec.ts e2e/timer-stability.spec.ts e2e/responsive-timer.spec.ts e2e/accessibility.spec.ts --project=chromium --workers=4
# 102/102 passed

npm run test:e2e -- e2e/analytics.spec.ts e2e/onboarding.spec.ts --project=chromium --workers=4
# 27/27 passed
```

**143 distinct targeted Chromium workflows passed.** Training coverage includes
keyboard and synthetic touch, exact-once recording/no ordinary-solve mutation,
input/navigation locks, explicit initial calibration/invalid retry/independent sets,
renewal recommendation versus forced start veto, recognition DOM/accessible
metadata hiding, case/user-algorithm/difficult/preset persistence, refresh resume,
navigation/category endings, inactivity deferred through running, restored-tab
Resume/End, non-blocking pending reports, result correction/deletion, corrupt and
future-version bytes, external-write conflict preservation/recovery download,
quota failure/navigation/retry/reload (result and visit end retained together), floating drag/resize/geometry and readout stability,
mobile docking and production service-worker offline setup generation plus all
78 image decodes. Pure domain tests retain exact count/day boundaries, baseline,
DNF/trimming, immutable snapshots and recalculated correction/deletion coverage.
The existing Timer suites also exercise ordinary deletion/Undo, backup restore,
csTimer import, mock Drive restore/conflicts, event timing, inspection/warnings,
large-session stop response and normal offline use. Analytics and pre-existing
onboarding flows passed without altering their work.

Visual review inspected real light/dark 1440×900, 390×844 and 320×740 captures,
including scrolled mobile controls. Serious/critical axe violations were zero for
these Training views and the Training settings dialog. Panels stayed below digits
when docked, defaults did not overlap, and desktop drag/resize/minimization left
the readout coordinates unchanged. Small-panel content scrolls. Native Training
configuration selectors retain platform behavior; modal focus uses the existing
containment/restoration helper. Reduced-motion emulation was included. Existing
ordinary responsive coverage also exercised short landscape viewports.

Starting SHA-256 comparison confirms **78/78 approved SVGs byte-identical** and
unchanged diagram generator, math, pure Training domain, ordinary schemas,
dependencies and unrelated onboarding source/tests. This phase adds 18 source/test
files and modifies nine existing source/test/style files plus six current docs;
E12 lists every file. Final documentation links/paths and diff whitespace were
checked. Build/browser/screenshot/scratch output is untracked/ignored or outside
the repository and is not part of delivery.

Intentionally not run: full Vitest/full multi-engine Playwright or npm run check
(no release requested; affected suites were targeted), Firefox/WebKit, physical
mobile/keyboard hardware, screen readers, live Drive/OAuth, Training large-history
profiling/retention or unauthorized backup/sync/reset format extensions. Existing
skips outside these selected Chromium suites remain unchanged. Fresh non-reload
openings with active visits still require a continuity choice; partial calibration
drafts are not durable, and forced termination can lose a failed-write candidate.
Recovery-copy export is not an automatic importer/merger. No dependency, commit,
push, deployment, publication or automatic Phase 5 work.

## Training Phase 3B — 2026-11-09

Phase 3B pure domain logic and compatible v1 extensions are implemented and
verified. No Training UI, app-mounted hook/store, browser listeners, navigation
or timer integration. Added `src/lib/training/{settings,results,calibration,stats,
visits,reports}.ts`, four owning test files, and extended types/schema/records/
storage plus their existing tests/fixtures. Updated README/known limits and both
Training memory files. See [current Training status](docs/training/CURRENT_STATUS.md)
and [E11 architecture/policies](docs/training/PROJECT_MEMORY.md#e11-phase-3b--pure-calibration-statistics-and-practice-visits--complete-2026-11-09).

File inventory for this task: created six domain modules above plus
`calibration.test.ts`, `stats.test.ts`, `visits.test.ts` and
`domainStorage.test.ts` (10 files). Modified Training `types.ts`, `schema.ts`,
`records.ts`, `storage.ts`, `records.test.ts`, `storage.test.ts`,
`persistenceIntegration.test.ts`, `persistenceFixtures.test-support.ts`, and
`README.md`, `KNOWN_LIMITATIONS.md`, `STATUS.md`,
`docs/training/CURRENT_STATUS.md`, `docs/training/PROJECT_MEMORY.md` (13 files).
All other captured existing files remain unchanged.

- Fixed inverse-precursor calibration, seven positive valid samples/exact median,
  independent OLL/PLL activation/renewal, optional vs forced renewal, durable
  deletion-safe recognition counts and immutable captured estimates. Page opening
  never calibrates. Recognition requires two distinct enabled cases.
- Success/DNF only for new attempts; no inspection/+2. Four-category raw and
  estimated summaries, case/algorithm revision attribution, 90-day default or
  configurable days/attempt-count baselines, case-matched improvements and exact
  symmetric ceiling-trim rolling averages. Empty trim windows and missing
  estimates have explicit unavailable states.
- Pure visit events cover category switching, activity, refresh, navigation,
  inactivity and confirmed closure; running attempts defer transitions. Reports
  recalculate by stable visit/attempt references with captured baseline policy
  and end/as-of cutoff. No frozen aggregates or ordinary CubeLab sessions.
- Payload/key stay v1. Optional validated extensions preserve legacy +2/invalid
  records, untagged/zero/nonmedian calibration metadata and multi-category visits
  without rewriting reads. Unsupported results are explicit in statistics;
  untagged calibration cannot authorize new recognition. Saves preserve checked
  raw-value guards, historical timing/snapshots, calibration completion order,
  visit identity/policy/end boundaries and monotonic recognition counts.
- Browser refresh vs closure requires future explicit continuity evidence;
  unknown startup returns a signal requirement. No detection is claimed. Legacy
  visit baseline policy is not invented. Native backups/Drive/reset/recovery/
  onboarding/cross-tab integration, retention/size/performance and UI remain
  future work. At the Phase 3B checkpoint, F12 blocked algorithm datasets and
  additional PLL variants; E13 later removed the internal gate for the 78 defaults.

Verification used Node **22.23.2**, with suites sequential. The dated record
prefixed npm commands with the historical nvm PATH; current setup is in
[AGENTS.md](AGENTS.md).

- `npm test -- src/lib/training/calibration.test.ts src/lib/training/stats.test.ts src/lib/training/visits.test.ts --maxWorkers=2`:
  initial three missing-module suites failed before implementation (no tests ran).
- `npm test -- src/lib/training/calibration.test.ts src/lib/training/stats.test.ts src/lib/training/visits.test.ts src/lib/training/records.test.ts src/lib/training/storage.test.ts src/lib/training/persistenceIntegration.test.ts --maxWorkers=2`:
  initially 75 passed/9 failed (new-vs-legacy fixture expectations, setup date and
  floating-point assertion); after corrections **84/84 passed**. Legacy history
  now loads through explicit legacy fixtures; new builders enforce current rules.
- `npm test -- src/lib/training/domainStorage.test.ts --maxWorkers=2`: initially
  13 passed/1 failed because the legacy fixture median was no longer one of its
  samples; fixed the fixture without weakening validation.
- `npm test -- src/lib/training/calibration.test.ts src/lib/training/stats.test.ts src/lib/training/visits.test.ts src/lib/training/domainStorage.test.ts --maxWorkers=2`:
  **44/44 passed** before additional final guard regressions.
- `npm test -- src/lib/training/calibration.test.ts --maxWorkers=2`: the added
  equal-timestamp/backward-ID replacement regression failed (11 passed/1 failed)
  before selecting the later completion and guarding persisted completion order.
- `npm test -- src/lib/training --maxWorkers=2`: restricted run had 228 passed/
  2 SVG subprocess EPERM failures; rerun with process access passed 230/230.
  After the final replacement-order/counter regressions, **232/232 in 18 files
  passed**. Existing SVG checks ran read-only with process access; none skipped.
- `npm test -- src/lib/storage.test.ts src/lib/backup.test.ts src/lib/syncStorage.test.ts src/lib/driveStorage.test.ts src/hooks/useSettings.test.ts --maxWorkers=2`:
  **111/111 in five existing persistence files passed**.
- `npm run typecheck`: final pass after resolving parameter narrowing/unused
  import and intentional invalid-input fixture typing during development.
- `npm run lint`: passed; only the existing `SessionPanel.tsx:566` purity warning.
- `git diff --check` and whitespace checks of changed untracked Training files:
  passed. Relative documentation links/new anchors and referenced source paths
  were checked. SHA-256 comparison against the pre-task manifest confirms all
  **78 approved SVGs**, existing math/setup/catalog/diagram/generator/reference
  files and captured unrelated application files are unchanged.

Intentionally skipped: application/full-browser E2E, full application Vitest,
production build/PWA/offline verification, manual UI/browser/physical-device/
physical-cube checks and live Drive. This phase has no application/UI/worker/
network integration, and the owner specifically excluded broad browser suites.
No dependencies, third-party algorithm records, production migration, commit,
push, deployment or publication. Existing unrelated work is preserved.

**Immediate Training task:** stop after Phase 3B. A separately authorized Phase 4
should review E11 continuity/storage-health/start-time snapshot prerequisites
before implementing checked-storage orchestration and the shared manual timer.
Do not start it automatically; at that checkpoint F12 remained unresolved and was
later superseded by E13.

## Training Phase 3A — 2026-11-09

Phase 3A is implemented and verified: separate versioned Training attempts,
preferences/presets/custom algorithms, practice visits and calibration snapshots,
with checked local persistence. `src/lib/training/{types,schema,records,storage}.ts`
uses schema **v1** at `cubelab:training:v1`; sessions v6/settings v11/native
backup v1/sync envelopes are unchanged. Loads never write, corrupt/unsupported
bytes block writes, saves require the checked raw value and validate the entire
candidate. First-schema migration validates/detaches v1; no invented legacy
Training migration or production startup migration is activated.

Attempts keep permanent category/raw timing/setup/calibration/preferred-at-start
snapshots. Only explicit attribution correction changes a saved attempt; no
executed algorithm is inferred. Four-category case/algorithm/visit selection is
separate from ordinary solve statistics. One automatic practice visit may span
categories while retaining exact category/attempt references. No Training UI,
app-mounted hook, calibration/statistics/report calculation, automatic visit
resume logic, dependency or bundled algorithm content was added.

The owner explicitly approved all **78 final SVGs**; hash comparison confirms
all **112 pre-existing Training source/asset/generator files** unchanged.
Gb/Gd historical visual exceptions and E9.16/E9.17 supersession remain recorded.
Unrelated onboarding/other changes are preserved; nine additionally captured
unrelated file hashes also match. No commit, push, deploy or publication.

Node 22.23.2, suites sequential. The dated record used the historical nvm
environment first; current setup is in [AGENTS.md](AGENTS.md).

- `npm test -- src/lib/training/records.test.ts src/lib/training/storage.test.ts`:
  initially failed to resolve the not-yet-created implementation; then passed
  **53/53**, and **56/56** after added guard coverage.
- `npm test -- src/lib/training/storage.test.ts`: the new immutable-history
  regression failed before the save guard (**42 passed, 1 failed**); fixed
  without relaxing validation.
- `npm test -- src/lib/training`: initial **179 passed, 6 failed**. Four new
  integration fixtures missed the existing verified-algorithm precondition;
  corrected the fixtures, preserving generator checks. Two existing SVG tests
  could not launch read-only generator subprocesses (EPERM).
- `npm test -- src/lib/training/persistenceIntegration.test.ts`: **4/4 passed**
  with real mathematically verified setup output for all four categories.
- Final `npm test -- src/lib/training --maxWorkers=2`: **185/185 passed in
  14 files**, including the existing read-only generator checks, run with the
  subprocess access they require. Includes **60 new Phase 3A tests** for
  corruption/versions/lossless serialization, failed reads/quota/stale writes,
  record creation, permanent category/attribution, preferences, custom revisions,
  visits, separate calibration snapshots, penalties/invalid attempts and ordinary
  history/custom-event/backup preservation.
- `npm test -- src/lib/storage.test.ts src/lib/backup.test.ts src/lib/syncStorage.test.ts src/lib/replacement.test.ts src/lib/startupRecovery.test.ts src/lib/onboarding.test.ts src/hooks/useSettings.test.ts --maxWorkers=2`:
  **139/139 passed in 7 files**.
- `npm run typecheck`: final pass; an initial synthetic custom-event fixture
  used the wrong placeholder field and was corrected. `npm run lint`: passed
  with only the pre-existing `SessionPanel.tsx:566` purity warning.
- `git diff --check`: passed. Local documentation link/path checks and the
  protected-file SHA-256 comparison passed.

Intentionally skipped full application Vitest, Playwright/all browser engines,
manual UI, production build/offline and live Drive: the new isolated modules
are not mounted, and no UI, existing destructive path, worker/build, backup or
sync behavior changed. No live credentials or real browser history were used.
Large-history performance/size was not profiled.

Training remains excluded from native backup/export/import and Drive sync.
Cross-tab adoption, replacement/recovery UI, reset/onboarding integration,
retention and size policy remain later work. At the Phase 3A checkpoint, F12
blocked third-party algorithm records and the 37 PLL alternatives; E13 later
implemented the 78 defaults. After a new Phase 3B request,
the exact first task is pure seven-sample calibration/median/renewal/snapshot
logic with tests, resolving F6/F8 fidelity and missing/expired/below-calibration
policy before those branches; category statistics/visit/report logic follows
with approved F9 baselines. No Phase 3B or Phase 4 started. Architecture and
prerequisites: [Training memory E10](docs/training/PROJECT_MEMORY.md#e10-phase-3a--training-data-model-and-persistence--complete-2026-11-09).

## Training PLL corner arrows — 2026-11-09

Corner arrows are lengthened (E9.16) and now centred on actual cubie-centre
lines (E9.17), removing the prior 5 px outward bias. All edge-arrow groups and
57 OLL SVGs are byte-identical. Latest focused renderer/SVG tests passed 26/26
(including deterministic generator checks), typecheck and lint passed (existing
SessionPanel warning), and all 21 PLLs were inspected in Chromium at 128/64 px
on light/dark. No head collisions or clipping; G-perms remain dense at 64 px.
Full app/browser suites and build skipped for static SVG presentation only.
See [Training current status](docs/training/CURRENT_STATUS.md) E9.17 for commands
and limits. No commit or push; unrelated working changes preserved.

## First-run onboarding — 2026-11-08

The first-run setup system is implemented as a lazy full-screen flow before the
editable timer. It reuses the existing session, settings, csTimer parser,
durable replacement, Drive transport and synchronization merge systems.

- **Detection and durability:** `cubelab:onboarding:v1` stores a completed or
  skipped decision plus a non-sensitive in-progress draft. A saved draft resumes;
  no OAuth token is persisted. Meaningful sessions, solves, custom events,
  ordering/transfers, stored settings, sync identity or Drive metadata suppress
  onboarding for existing users. An untouched auto-created placeholder does not.
  A welcome draft is written before the app hooks mount so a reload cannot be
  mistaken for an existing installation after default settings/Sync identity are
  written.
- **Start Fresh:** staged event cards (3×3 default, at least one required),
  common settings and Main Event. Commit is idempotent and durable: one empty
  session per event, untouched 3×3 placeholder reused where possible, meaningful
  sessions preserved, no duplicate sessions on retry/reopen. The Main Event
  activates its session and stamps selection metadata so a first cloud merge
  cannot silently replace it.
- **csTimer:** reuses `analyzeCsTimerBackup`/`parseCsTimerBackup`, preview,
  validation, custom-event mapping/deduplication and additive durable import.
  No event-selection step and no extra empty event sessions. A durable import
  checkpoint reconciles interrupted commits by preview signatures, preventing
  duplicate imports. Main Event choices are limited to imported events.
- **Returning user:** uses the existing Google transport, all-snapshot reader and
  sync merge; reports real found/restored counts, preserves custom events,
  ordering, settings, tombstones and selection metadata, and does not treat
  sign-in as restoration. No data found offers another account, Start Fresh,
  csTimer import or Skip. A failed restore has no completion success state.
- **Optional sync:** shown only for Start Fresh/csTimer. Existing cloud data is
  disclosed before merge; local setup is not uploaded before a choice. Maybe
  Later leaves sync disabled and local setup commits normally. Connection/sync
  failures can be skipped without losing local data. A clean-device restore
  verifies the expected solve count before advancing.
- **Device settings:** only the device-local Draw Scramble 2D/3D preference is
  requested after restoration. Synchronized inspection, timer input, theme,
  scaling, statistics and analytics settings are not re-asked.
- **Completion:** actual counts, Main Event and real Drive status display for
  about three seconds, then fade to the timer with the chosen session active. No
  Start Cubing button or tutorial. Required failures never show success.
- **Reopen:** Settings → Data → Setup assistant reopens the flow non-destructively;
  existing solves are preserved and empty event sessions are reused. Closing a
  reopened flow keeps the prior completed decision and clears only its draft.

Settings classification confirmed from the implementation: every top-level
`Settings` field in `SETTINGS_FIELD_KEYS` is synchronized; Draw Scramble mode and
tool-panel visibility/geometry are local. Only Draw Scramble mode is relevant
onboarding configuration, so the returning-user device step shows just that.

Node 22.23.2 verification, separate suites sequential unless noted:

- `npm run typecheck`: passed. `npm run lint`: passed with only the pre-existing
  `SessionPanel` purity warning. `git diff --check`: passed.
- Full Vitest: **976 passed in 70 files**. New owner coverage: onboarding
  detection/draft serialization, placeholder reuse/removal, retry idempotency,
  import reconciliation, Main Event import choice, lockstep component flows,
  save failure, csTimer preview, already-connected state, OAuth failure,
  no-cloud returning state and Settings reopen.
- `e2e/onboarding.spec.ts`: **12/12 passed** on Chromium `--workers=4`. Covers
  all three paths, three-second automatic completion, actual summaries, optional
  sync, detected cloud data with Keep local, successful returning restore with
  custom events/settings, failed optional Google read, skip persistence, upgrade
  suppression, interrupted resume, non-destructive reopen, keyboard-only event
  selection, reduced motion, mobile overflow bounds and light/dark axe checks
  with no serious/critical violations. The csTimer path asserts preserved
  custom-event definitions and three imported sessions with no extra empty event
  sessions.
- Chromium `--workers=4`: `session-management`, `storage-safety`, `single-tab`
  and `accessibility` **45/45 passed**, and `cross-tab-timing` **6/6 passed**.
  `timer.spec.ts` passed **63/64**; the one Pyraminx mobile scramble wait exceeded
  its timeout under parallel load and passed alone immediately afterward. All
  product behavior paths, native backup, csTimer, mock Drive and production
  offline cases passed.
- A user-authorized `timer.spec.ts` trial at `--workers=16` produced **55/64**
  with resource-contention timeouts in inspection clock fast-forward, large
  histories, 4×4/Square-1 scramble generation, named sessions and one backup
  flow. All **9** failed cases passed together on a normal `--workers=4` rerun.
  The 16-worker run is not treated as a product failure.
- `npm run build`: passed with normal (non-mock) output and PWA generation;
  Onboarding is a separate 37.04 kB lazy chunk, and the csTimer parser plus cloud
  reader are deferred until their paths request them. Existing large-chunk
  advisory remains.
- Visual inspection: desktop light welcome/events/settings/sync and mobile
  390×844 light/dark welcome, events, settings, sync and completion. No clipping,
  horizontal overflow or missing actions observed; completion was inspected after
  entry animation settled.

Not tested: live Google OAuth/Drive, Firefox/WebKit for onboarding, physical
devices and assistive technology. No dependencies installed, no release version
changed, no commit or push. Existing unrelated changes remain intact.

## N1/N3 startup read and native-date safety — 2026-11-07

The remaining two scoped single-tab findings are repaired:

- **N1:** Bootstrap obtains a checked session snapshot before mounting editable
  hooks. Current and legacy read failures, malformed/unsupported records and
  invalid stored dates retain their original bytes behind the retry gate.
  Only an absent current key permits legacy migration. The same snapshot and
  raw value feed `useSessions`, so normal startup reads the collection once;
  the single-read invariant is tested. Completion-buffer startup replay uses
  the checked loader too and retains its buffer on read failure. No fallback
  empty collection is autosaved after a failed read.
- **N3:** Shared date bounds reject unrepresentable provided creation/update
  timestamps in native session/solve records before local mutation. The remote
  backup reader uses that validation too. Existing invalid stored dates are
  preserved behind recovery rather than silently discarded; Retry does not
  automatically correct malformed data. History ISO attributes, full labels and
  relative labels have a defensive Unknown date path for invalid in-memory data.

Node 22.23.2 verification, with separate suites sequential and Chromium
`--workers=4`:

- Before implementation, six owning unit regressions and all four new browser
  regressions failed; the exact representable-date boundary test already passed.
- `npm run typecheck`: passed. `npm run lint`: passed with only the pre-existing
  SessionPanel purity warning.
- Focused storage/backup/format/session/completion group: **133 passed**.
- Final `npm test -- --maxWorkers=2`: **952 passed in 68 files**.
- `e2e/storage-safety.spec.ts`, `e2e/single-tab.spec.ts`, and
  `e2e/session-management.spec.ts`: **42/42 passed**. Includes failed current and
  legacy reads with successful retry, native invalid-date file rejection,
  invalid stored-record preservation, single-tab ownership and replacement/
  deletion/Undo/session regressions.
- Selected native backup round trip, mock Drive backup/restore and production
  offline bootstrap in `e2e/timer.spec.ts`: **3/3 passed**.
- Final normal `npm run build`: passed, including PWA generation; non-mock output
  restored. Existing chunk-size advisory remains. `git diff --check`: passed.

No dependencies installed, live Drive calls, commits or pushes. Firefox/WebKit,
physical devices and assistive technology were not run. Existing unrelated
changes remain intact. These changes do not claim to repair the separate N2
legacy-client deferred-adoption path; the single-tab policy prevents normal
current-build same-profile concurrent editing.

## Single-tab ownership — 2026-11-07

A dedicated `cubelab-active-tab` Web Lock now gates `Bootstrap` in `main.tsx`.
Only its owner mounts recovery and application hooks. Other current-build tabs
show a waiting screen and queue automatically until the owner closes; focus and
background suspension do not steal ownership. The lifetime lock is separate
from the existing Drive/replacement write lock. Missing or rejected coordination
keeps editing closed, with retry after request failure. Scope and older-client
boundaries are documented in `README.md` and `KNOWN_LIMITATIONS.md`.

Verification used Node 22.23.2 and sequential Chromium suites with
`--workers=4`:

- Five new browser cases failed against the pre-feature implementation.
- `npm run typecheck` and `npm run lint` passed; lint retains only the existing
  SessionPanel purity warning.
- `npm test -- --maxWorkers=2`: **938 passed in 67 files**. Focused ownership,
  startup and replacement coverage passed **21/21**, including StrictMode,
  pending request cancellation, release, blocked children and retry.
- `e2e/single-tab.spec.ts`: all **5** cases passed. Covers simultaneous opens,
  reload, saved-history takeover, running-timer focus safety, unsupported
  coordination and retry after rejection. Waiting-screen visual review passed.
- Session management, cross-tab timing and timer response: **39 passed and one
  failed** on the first corrected-gate regression run. The failure exposed a
  test-only shim dropping the native two-argument lock-request overload; the
  shim was corrected. The affected original case plus two session protocol
  cases and the five strengthened ownership cases then passed **8/8**.
- Selected native backup/import, mock Drive backup/restore and production
  offline bootstrap: **3/3 passed**. Across runs, **48 distinct Chromium cases**
  reached a passing result. The old protocol cases explicitly simulate older
  concurrent clients; production has no gate bypass.
- An earlier integration run was stopped after identifying an invalid browser
  lock-option combination; this was corrected before the passing runs above.
- Final `npm run build` passed, including PWA generation, and restored normal
  non-mock output; the existing chunk-size advisory remains. `git diff --check`
  passed. No dependencies, live Drive requests, commits or pushes.

Firefox/WebKit, crash/BFCache-specific scenarios, physical devices and assistive
technology were not tested in this batch. Existing storage-read and malformed
native-date findings are not repaired by tab exclusion. Existing sync/recovery
safeguards remain in place for older clients and other browsers/devices.

## Implemented checkpoint

This consolidated checkpoint predates the Training overhaul. The newest entries
above and [Training status](docs/training/CURRENT_STATUS.md) add the current
OLL/PLL workspace; where they differ, the newest dated record and current
code/tests win.

- React/TypeScript/Vite local-first timer with 12 built-in events: 3×3, 2×2, 4×4,
  3×3 OH, 5×5, 6×6, 7×7, Pyraminx, Skewb, Square-1, Clock and Megaminx.
  Official `cubing.js` scrambles and registry-driven visualizations are shipped.
- Custom events add stable `custom:` IDs, optional scramble placeholders,
  creation/rename/deletion, isolated statistics and Analytics filters, and
  csTimer type mapping. Valid omitted `opt.scrType` uses csTimer’s `333` default;
  explicit unsupported identifiers stay on stable custom events, and missing or
  malformed metadata never falls back to 3×3. Definitions merge and tombstone
  with selected-session reassignment plus metadata-based correction of previously
  imported solves.
- Developer options are collapsed by default. Their Danger Zone retains the
  typed-confirmation solve reset and **Delete All Sessions**, which record
  session and solve tombstones, block unsafe storage/sync states and skip
  snapshot cleanup for their publication. **Reset All Site Data** is the full
  local restart: it disables sync, blocks Drive, clears CubeLab-owned storage,
  indexed databases, caches, the scoped service worker and local Google
  authorization, then reloads into onboarding. It never uploads an empty state
  or deletes Drive files; partial failures report the blocking item and offer
  retry.
- Inspection/penalties/warnings, named sessions, comments/actions, configurable
  average trimming, compact/expanded Time Trend, wheel/pinch/pan and historical
  PB statistics are implemented. Sessions use schema v6; settings use v11.
  Sessions can be reordered with drag handles, arrow-key reordering, and
  accessible Up/Down controls inside the session selector; order is backed up
  and synchronized as an ID-based record. Session
  settings can correct a session's event (with confirmation when solves exist)
  while preserving every solve field and import provenance. **Session settings**
  also merges one or more same-event sources into a destination and splits
  individual/range-selected solves into a new session. Merge previews names,
  counts and totals and removes sources only after transfer; split copies the
  source event/settings, inserts the new session next to the source, keeps the
  source even when emptied, and selects the new session. Both require typed
  confirmation and provide no Undo. Partial splits persist durable transfer
  records so stale cloud or cross-tab copies cannot duplicate or reclaim moved
  solves. Optional completed/
  total solve and total-time summaries live in the slim timer footer, follow
  csTimer's DNF/+2 semantics, show counts without a suffix and total time in
  hours. A release-record display version appears in the bottom-right footer.
- A lazy Analytics dashboard adds global event/session/date/count/penalty
  filters, overview cards, progression and average charts, PB history,
  clickable distributions, consistency and Sub-X analysis, session comparison,
  practice activity, advanced percentiles/rankings, and a virtualized filtered
  solve-list dialog. The Statistics overview stays at the top; a left analysis
  list (or a narrow-screen dropdown) shows one remaining analysis at a time.
  Section visibility and order persist in synchronized settings; retired Solve
  explorer entries are ignored safely. Charts support hover, keyboard
  inspection, zoom, pan, reset and solve drill-down through the shared details
  dialog. The compact icon zoom group replaces text buttons. Distribution
  auto-ranges from the central 98% and groups extremes into drillable edge
  intervals; Sub-X accepts precise seconds, event-specific presets, and keeps a
  resizable chart/session-table split with sticky headings. Practice activity
  covers the complete filtered range with year-aware labels. On desktop the page
  fits the viewport with bounded internal scrolling and chart resizing; the
  session selector supports all/none/partial states and an explicit empty
  selection. Native dropdowns were replaced throughout by a shared accessible
  CubeLab combobox/listbox with type-ahead, outside-click/Escape dismissal,
  viewport positioning and focus restoration.
- Local backups, additive csTimer import, optional immutable-snapshot Drive sync,
  conflict review/Undo, recovery, retention and cross-tab reconciliation exist.
- Floating 2D/PG3D tools, persisted drag/resize, light/dark/system themes and an
  offline-capable PWA are implemented.
- The first large-history stop patch captures input before audio/focus, animates
  the readout locally and delays expensive presentation. Saving and sync still
  receive current data. Enabled-sync guards remain in place. Optional session
  summaries are memoized from stored solves, so the stop path does no extra
  aggregation work.
- Statistics rows render Current, Best and any enabled Target/BPA/WPA inline
  with independently configurable metric visibility. Target is calculated from
  the session PB (strictly faster), not a manual goal; BPA/WPA reuse the shared
  trimming and recorded-result rules. The desktop Statistics/Solves divider uses
  an intrinsic content measurement, keeps every enabled average mounted,
  shares spare row space and falls back to internal Statistics scrolling only
  when the viewport cannot fit both panel minimums.
- The November 1 regression follow-up fixes active-session approval application,
  deterministic selection metadata (including envelope parsing/adoption), and
  csTimer malformed numeric/date validation before preview/confirmation.

Core phases 2A–4, theme polish, Phase 5 remediation and Phase 6a are delivered.
Future feature-phase proposals have been removed at the user's request. The
retained work is the five follow-ups below; the retired Solve explorer was
replaced by the filtered solve-list details dialog.

## D1–D5 outstanding fixes — 2026-11-07

The five deferred findings in
[docs/CubeLab-outstanding-five-fix-plan-2026-11-07.md](docs/CubeLab-outstanding-five-fix-plan-2026-11-07.md)
are implemented.

- **D1:** Analytics now uses one local-calendar-day invalidation source. It
  schedules the next local midnight from wall-clock date arithmetic, recomputes
  after visibility/focus return, and feeds the same day token into relative-date
  filtering, session comparison and activity/streak calculations. DST, month and
  year boundaries use local calendar arithmetic rather than fixed 24-hour
  periods.
- **D2:** A matching release from `holding` starts directly when
  `release.at - holdStartedAt >= holdDurationMs`, using the release timestamp as
  `startedAt`. A readiness tick is presentation-only and no longer required.
  Early releases, wrong input sources, repeats, inspection penalties, cancel and
  exactly-once recording retain their previous behavior; zero-duration holds are
  handled explicitly.
- **D3:** Native export, manual Drive backup and automatic upload share a checked
  serializer. It measures the UTF-8 payload including formatting, prefers
  readable JSON, falls back to compact JSON, and blocks output whose complete
  form still exceeds `MAX_BACKUP_BYTES` (10 MB). Oversized automatic syncs store a
  blocked fingerprint to avoid repeated download/serialization loops; manual
  retry and local edits re-evaluate. No oversized file or snapshot is emitted.
- **D4:** Practice activity aggregates remain sparse across the full filtered
  range, while the heatmap materializes only a 371-day window with
  Earliest/Earlier/Later/Latest navigation. Totals, streaks, weekly/monthly
  volume, best/worst days and drill-down cover the complete range; a 100,000-day
  span creates two active-day records and a bounded cell set rather than 100,001
  daily rows.
- **D5:** Native import, additive csTimer import and Drive restore use a durable
  replacement coordinator. It captures every affected committed key in a local
  journal, stages sessions/settings/sync/drive values, writes a commit marker,
  then publishes React state and success metadata. A pre-marker failure rolls
  back; a post-marker failure rolls forward; failed rollback/cleanup keeps the
  journal and pauses sync/new imports. Startup recovery runs before React reads
  storage. Other tabs ignore prepared intermediate keys and adopt the committed
  result. Pending Undo recovery blocks replacement rather than being discarded.
  The replacement record is local-only and the separate storage keys are not an
  atomic transaction.

Verification: TypeScript passed. Oxlint passed with only the pre-existing
`SessionPanel` purity warning. Full Vitest **897 passed in 64 files**, including
new local-day, hold-release, checked-serialization, sparse-calendar,
replacement-journal, durable-replacement hook, staged hook, sync-base and
cross-tab/reload regressions.
Chromium passed Analytics **15/15**, session management **27/27**, custom events
**4/4**, and timer/timer-response/cross-tab timing **67/67**. The normal
production build and PWA generation passed after the mock-Drive browser runs.
Firefox/WebKit, live Drive, physical devices and assistive technology were not
run for this batch. No release version changed.

## D5 replacement-safety V1/V2 — 2026-11-07

The two remaining confirmed D5 defects are repaired without changing the
D1–D4 or earlier B/F/J work.

- **V1:** Committed/removed replacement notifications now use the same
  timer-safe adoption boundary as ordinary cross-tab session changes. The first
  prepared event records a pre-deferral collection baseline; the latest complete
  sessions/settings/sync outcome is retained until the timer is idle. Idle
  adoption reconciles solves added after the baseline by stable ID, creates a
  labelled same-event recovery session when the original owner disappeared, and
  carries the external selection with its sync provenance. Completions accepted
  while a candidate is prepared or not yet adopted go to the local-only
  `cubelab:replacement-completion:v1` buffer instead of overwriting the staged
  collection; the buffer is replayed and cleared after the outcome is adopted or
  before normal hooks mount on reload.
- **V2:** The normal application no longer mounts after an unresolved replacement
  recovery. Startup recovery runs before the session/settings hooks, and a
  prepared journal is rolled back only while holding the same
  `cubelab-drive-write` Web Lock used by the replacement coordinator. A committed
  journal is cleanup-only and may open normally. Failed prepared rollback/cleanup
  and malformed or unreadable records render a minimal retry-only recovery state
  with no editable collection, autosave, timing controls, imports or timing
  listeners. Without Web Locks a prepared record stays pending conservatively.
  Buffered completions are applied and saved before the application mounts.

Verification: TypeScript passed. Oxlint passed with only the pre-existing
`SessionPanel` purity warning. The V1/V2 probes failed before the repair (active
session changed to the committed replacement; prepared-phase completion
overwrote its candidate; failed startup rollback exposed the candidate and
accepted later work was lost). After the repair, full Vitest **917 passed in 66
files**; the focused replacement/session/sync/recovery group passed **163/163**.
Chromium passed `cross-tab-timing` **5/5** and `session-management` **32/32**
together **37/37**, including active/prepared/rolled-back ownership plus reload,
failed rollback, rollback-cleanup failure, committed-cleanup failure, malformed
journal and live-writer lock coordination. `timer` plus `timer-response` passed
**65/65**, including native import/export, delete/Undo, mock-Drive restore,
csTimer import and the production offline case. The normal production build and
PWA generation passed after the mock-Drive browser runs. Firefox/WebKit, live
Drive, physical-device and assistive-technology checks were not run for this
batch. No release version changed.

## C1–C3 completion replay and Analytics rail — 2026-11-07

The three findings in
[docs/CubeLab-C1-C3-repair-plan-2026-11-07.md](docs/CubeLab-C1-C3-repair-plan-2026-11-07.md)
are repaired without changing the earlier B/F/J/D/V work.

- **C1:** Completion replay now routes through event-aware cross-tab
  reconciliation. The original owner is reused only when its event matches the
  buffered solve; a missing or reclassified owner receives a stable labelled
  same-event recovery session. Replacement and buffered custom-event definitions
  are unioned rather than one side discarding the other. Active solve tombstones
  suppress replay, so a deliberate later deletion cannot be resurrected.
  Replaying the same buffer is idempotent, and the resulting collection passes
  the real native-backup parser.
- **C2:** Generic collection persistence no longer erases the completion buffer.
  New buffers write one local key per solve, so two competing appends survive and
  an append between a replay snapshot and acknowledgement is preserved.
  Acknowledgement removes only exact solve versions now present in the durable
  collection or superseded by an active deletion tombstone; failed removal keeps
  the durable buffer for an idempotent retry. The replacement coordinator applies
  the pending buffer before staging its candidate, updates the sync solve count,
  and acknowledges only after the commit marker succeeds. A failed collection
  stage leaves the buffer untouched. The older single-record buffer is still
  readable; its cleanup remains a non-atomic read/check/write sequence.
- **C3:** The bounded desktop Analytics rail is `position: static`; the sticky
  offset that moved the heading/tabs by four pixels between empty Practice
  activity and Advanced analytics is gone. Empty sessions, empty filtered
  results, populated history, short desktop viewports, keyboard focus and the
  mobile selector keep stable geometry.

Verification: TypeScript passed. Oxlint passed with only the pre-existing
`SessionPanel` purity warning. Full Vitest **933 passed in 66 files**, including
new event-compatible replay, custom-event union, tombstone suppression,
per-solve competing append, exact acknowledgement, failed cleanup/stage,
coordinator commit, startup replay and idle cross-tab adoption regressions.
Before the repairs, the focused C1/C2 regressions failed **7/7** and the four new
empty-scope Analytics geometry cases failed with the reported 283→287 px shift.
After the repairs, Chromium passed `session-management`, `cross-tab-timing` and
`analytics-layout` **47/47** together, including the new prepared-phase
reclassification/reload browser case and the native-import coordinator case with
a buffered follower completion. Selected `timer` native backup/import,
mock-Drive backup/restore and production offline cases passed **3/3**. The normal
production build and PWA generation passed after the mock-Drive browser runs.
Firefox/WebKit, live Drive, physical-device and assistive-technology checks were
not run for this batch. No release version changed.

## November 7 audit repairs — 2026-11-07

The eight confirmed findings in
[docs/CubeLab-audit-2026-11-07.md](docs/CubeLab-audit-2026-11-07.md) are
repaired. The five hypotheses investigated separately with temporary synthetic
fixtures were subsequently repaired in the D1–D5 batch above. The earlier
confirmed-defect patches remain independently reviewable in the working history.

- Additive csTimer imports now use a dedicated sync update instead of
  `resetBase`. Existing solve/session/event tombstones, session redirects,
  pending conflicts, exact approvals, settings field timestamps and
  active-session selection metadata survive the import; only the published
  fingerprint/count and pending status are refreshed. An unpublished deletion
  is therefore not erased by adding sessions.
- Individual solve deletion records its tombstone before removing the solve and
  blocks with no mutation if that sync write fails. Session persistence now also
  completes before the solve disappears; a failed session write revokes the
  just-written deletion intent so the visible collection and journal agree.
  Undo persists the revocation and restored solve before reporting success.
- Analytics now computes best averages as a forward prefix minimum, so a later
  slowdown or DNF window cannot replace an earlier best. The advanced moving
  median sorts each valid attempt window.
- Rolling Analytics date presets subtract local calendar dates instead of fixed
  24-hour periods, preserving inclusive day counts across DST. Equal timestamps
  inside one stored (newest-first) session are reversed back to their original
  chronology, so latest-N selection keeps the newest attempts.
- Manual Drive restore passes each snapshot's active-session metadata through
  the accumulator, and manual backup creation publishes the local selection
  metadata. The restore result now follows the same provenance as automatic
  synchronization.
- Closing the lazy Backup/Drive dialogs restores focus to the visible header
  Settings button, including after failed-file, Escape, export, cancel-import
  and completed-import paths.

Verification: TypeScript passed. Oxlint passed with the pre-existing
`SessionPanel` purity warning. Full Vitest **837 passed in 59 files**, including
new durable-deletion, additive-import metadata, Analytics chronology/calendar,
manual-restore provenance and focus regressions. Focused Chromium passed the
completed native backup round trip with focus checks, solve-menu delete/Undo,
the new sync/session-write failure cases, both csTimer import cases, mock-Drive
restore plus active-session review, and Analytics **13/13**. The mock build was
followed by a normal production/PWA build. Firefox/WebKit, live Drive and
physical accessibility checks were not run for this repair batch; the external
audit's A6/A7 fixtures still call the superseded additive/reset and
delete-then-record sequences directly and are not used as current-path tests.

## Deletion-safety follow-up — 2026-11-07

The four follow-up findings in
[docs/CubeLab-repair-plan-2026-11-07.md](docs/CubeLab-repair-plan-2026-11-07.md)
are repaired without changing the B1–B8 work.

- **F1:** `recordDeletions` and `recordAllSessionDeletions` now persist a
  detached candidate before publishing React state/refs or retention flags. A
  rejected bulk reset/delete-all leaves no active intent for a later sync.
- **F2:** Clear Session uses one checked batch tombstone write and publishes the
  empty collection only after the session write succeeds. Intent failure keeps
  every solve; collection failure leaves durable intent and a truthful retry
  message. Custom-event deletion now validates first, records its event
  tombstone first, and rolls that intent back if the collection cannot be saved.
- **F4:** Toast actions dismiss the original action toast before invoking the
  callback, so replacement failure/recovery notifications remain visible.
- **F3:** Undo now writes a local-only recovery journal before changing deletion
  intent. If revocation succeeds but the collection restore fails, the journal
  survives reload and is applied before synchronization; sync pauses while it
  remains pending. Native and manual backups include the pending solve, and a
  later deliberate deletion supersedes the journal. No unchecked rollback is
  used after the revocation has been accepted.

Verification: TypeScript passed. Oxlint passed with the pre-existing
`SessionPanel` purity warning. Full Vitest **849 passed in 60 files**; the
focused deletion/session/sync/recovery group **239 passed**. Chromium passed
`session-management` plus `cross-tab-timing` **25/25**, `custom-events` **4/4**,
the selected timer/solve/backup/csTimer/Drive cases **6/6**, and the new
failure-path probes for blocked bulk reset, Clear Session, Undo notification and
cross-reload Undo recovery. The external bulk probe now passes **2/2**. Firefox/WebKit, live
Drive, physical-device and assistive-technology checks were not run.

## Recovery-journal follow-up — 2026-11-07

The two confirmed journal defects in
[docs/CubeLab-journal-fix-plan-2026-11-07.md](docs/CubeLab-journal-fix-plan-2026-11-07.md)
are repaired, and the interrupted-Undo checkpoint is now explicit.

- **J3:** Recovery scheduling no longer depends on a notification callback that
  changes every render. The hook keeps the latest notifier in a ref, retries only
  on mount, storage-health changes, timer-idle transitions or explicit sync, and
  deduplicates unchanged journal outcomes. Recovery is deferred while the timer
  is active. A failed collection or journal-cleanup write leaves one pending
  notice, preserves the journal, and does not start a render/notification loop.
- **J2:** Recovery and backup materialization compare the normalized destination
  session event with the solve event. Incompatible or missing targets use a
  stable labelled recovery session with the original event, while the source
  session remains unchanged. Shared `restoreSolve` now rejects mismatched events,
  so direct Undo cannot bypass the same invariant. Native export and manual Drive
  backup use the same materialization and fail explicitly if a pending solve
  cannot be resolved.
- **J1 commit point:** A journal is written before the tombstone revocation. If
  the original deletion remains active, the interrupted Undo is treated as
  prepared-but-not-committed and aborts conservatively; the solve stays deleted.
  Once the revocation is durably committed, incomplete collection restoration is
  finished after reload/storage recovery. A causally later deliberate deletion
  supersedes the prepared restoration and is reported separately. Older journal
  records without original-deletion metadata use the conservative abort when an
  active tombstone is present.

Verification: TypeScript passed. Oxlint passed with the pre-existing
`SessionPanel` purity warning. Full Vitest **861 passed in 60 files**; the focused
recovery/session/sync/backup group **168 passed**. Chromium
`session-management` + `custom-events` + `cross-tab-timing` passed **30/30**,
including the cleanup-failure loop regression, which observed 13,227 toast
replacements before the fix and passed the bounded-notification assertion after
it. The selected timer/backup/csTimer/Drive cases passed **6/6**; the external
bulk probes passed **2/2**. Firefox/WebKit, live Drive, physical-device and
assistive-technology checks were not run.

## Statistics metrics and content-aware split — 2026-11-06

The Statistics panel now shows Current and Best as primary values with optional
Target, BPA and WPA inline. Settings → Statistics adds independent Row metrics
controls (Current/Best on, Target/BPA/WPA off by default), stored as
`statMetricVisibility` in settings schema v11, field-merged, backed up and
cross-tab adopted. Average-row visibility is unchanged and separate. Editable
targets and expandable rows are gone; legacy `statTargetsMs` values are retained
as validated inert data for settings/backup/sync compatibility.

Target is the maximum recorded next result that makes the next rolling average
strictly faster than the session's historical Best. It uses the already-computed
PB, examines only the newest N−1 retained solves, and accounts for the candidate
being trimmed as fastest, retained, or trimmed as slowest. BPA uses a 0.00 next
result and WPA a DNF; both use the same trimming, +2/DNF and recorded-precision
path as Current/Best. The panel shows `—` without enough history or a PB, `N/A`
when no result can beat the PB, `∞` when every finite result qualifies, and a
numerical threshold otherwise. A PB tie is not a new best.

The desktop divider now measures intrinsic content from an isolated sample
including the header, padding, every enabled row and wrapped secondary metrics.
Its dynamic minimum is passed to the sidebar clamp, so dragging upward stops
when all rows reach their compact height. The saved percentage is never
rewritten by automatic clamping. If the viewport cannot fit the Statistics
minimum and the approximately 120 px Solves floor, Statistics scrolls internally;
rows remain mounted and the panels do not overlap. Keyboard Home/End and ARIA
minimum/maximum values use the effective constraints.

A spacing follow-up keeps each secondary metric label and value together as one
inline-flex group. The flex parent distributes only complete BPA/WPA/Target
groups, wraps them at narrow widths, and never inserts placeholder columns.
Statistic names use the stronger 0.875rem/600 desktop treatment and 0.8125rem
on narrow layouts without changing the divider architecture. Playwright geometry
asserts the actual label/value gaps, same-line placement, group containment,
order, and left/edge distribution for every metric combination, plus wrapped
long-value groups and the ao9999 custom-average label at desktop, narrow desktop,
390 px and 320 px. The wrapped layout remains included in the intrinsic divider
measurement.

Verification: TypeScript passed. Oxlint passed with the pre-existing
`SessionPanel` purity warning. Full Vitest **823 passed in 58 files**. Production
build and PWA generation passed. Focused Chromium coverage passed: statistics
**11/11**, resizable sidebar **9/9**, average trimming **3/3**, timer statistics
**1/1**, accessibility **3/3**, and responsive timer **5/5**. Large synthetic
correctness/profiling used 100,000 solves: six visible average sizes built in
about 295 ms, an ao10000 prediction in about 4–6 ms, and an appended-solve
rebuild in about 258 ms in the Vitest environment. Light/dark desktop, narrow
desktop, 390 px and 320 px layouts were inspected with all metrics enabled; no
horizontal overflow was observed. Firefox/WebKit, live Drive and
assistive-technology checks were not run for this change. No release version
changed.

### Timer workspace indicators removed — 2026-11-06

The decorative phase pill, dot, `Ready`/`Inspecting`/`Arming`/`Armed`/`Solving`
labels, and the top-right event/mode group (`3×3`, `Inspection on`, `Timing`,
`15s + 2s · WCA`) were removed from the timer workspace. No replacement label,
icon, tooltip, or layout spacer was added. The timer section keeps a stable
`Timer` region label and the readout stays centered. Phase background/border
transitions, the bottom arm meter, inspection thresholds, penalties,
keyboard/pointer input, event selection, and timing calculations are unchanged.
Unit coverage asserts every timer state renders no phase or workspace status
labels; Chromium checks assert absence during idle/holding/ready, unchanged
readiness feedback and colors, centered readout geometry, and no timer-stage
event text while the selected event still drives the session and timer.

Verification: TypeScript and Oxlint passed (pre-existing `SessionPanel` purity
warning only). Full Vitest **823 passed in 58 files**. Focused Chromium:
timer stability **8/8**, timer response **1/1**, responsive timer **5/5**, and
accessibility **3/3**. Production build and PWA generation passed. Firefox/
WebKit, live Drive and assistive-technology checks were not run for this change.
No release version changed.

## Timer stability, inspection, statistics and Analytics rail — 2026-11-05

The timer readout no longer reserves the Draw Scramble gutter, so floating tools
are layout-independent and the timer's coordinates stay fixed through open,
close, drag, resize, tool switching and multiple viewports. The visible timer
captions were removed while the phase pill, colors, arm meter and accessible
timer label retain state feedback. Inspection now uses the preserved
`inspectionStartedAt` through holding and armed states, so its display keeps
updating while Space is held; release still starts the solve and penalties are
still evaluated from the actual solve start.

The Statistics panel keeps its Sessions → Statistics → Solves position. Rows show
current and best values, expand independently, and reveal an editable per-event
target, BPA, WPA and target-aware next solve. BPA/WPA and next-solve calculations
reuse the shared recorded-time, trimming and DNF helpers. Targets persist in the
existing Settings v10 record through `statTargetsMs`, backups and field-by-field
sync; expanded-row state is local. Expanded rows scroll inside the resizable
statistics panel, preserving Solves usability. The Analytics rail now keeps its
heading outside the bounded tab scroller and prevents section switches from
focus-scrolling it.

Verification: TypeScript and Oxlint passed (the pre-existing `SessionPanel`
purity warning remains). Full Vitest **805 passed in 58 files**. Production build
and PWA generation passed. Chromium focused coverage: timer stability/inspection
**8/8**, expandable statistics **5/5**, Analytics rail layout **4/4**, existing
Analytics **13/13**, resizable sidebar **8/8**, average trimming **3/3**,
Draw Scramble **15/15**, accessibility **3/3** and responsive timer **5/5**.
`e2e/timer.spec.ts` passed **61/62**; its backup-dialog focus assertion fails in a
baseline copy with this work reverted as well, so it is pre-existing and was not
changed. Firefox/WebKit, live Drive and assistive-technology checks were not run
for this change. No release version changed.

## Settings debloat, Analytics order and release versioning — 2026-11-05

Analytics now orders filters **Event → Sessions → Date range → Last solves →
Penalty** with filtering logic and persisted values unchanged. Session Settings
removes its permanent name/uniqueness explanation and transfer preamble, states
inspection as `Global default · Off` or `Session override · On`, removes nested
surface containers, and keeps its Done action visible while the body scrolls on
short screens.

The main Settings dialog keeps only short functional descriptions visible.
Explanatory disclosure sections were removed after review; detailed inspection,
warning, summary, trimming and keyboard behavior remains documented in the
README. Statistics retain every visibility and custom-average control;
destructive Developer actions keep their typed-confirmation handoffs; and About
includes the release version. Light/dark, focus containment, keyboard activation
and narrow layouts remain intact.

`src/release.json` is now the single release record. `src/lib/version.ts` formats
the footer and About labels, while `scripts/release.mjs` updates patch, feature or
major releases using the current `America/Toronto` date. Dry runs and a guard
against uncommitted duplicate release edits are included. The current released
version remains `0.01.261104:1`; no release was declared by this implementation
work and ordinary builds do not change the record.

Verification: TypeScript passed; Oxlint passed with the pre-existing
`SessionPanel` purity warning. Full Vitest **759 passed in 55 files**, including
release-date boundary tests. Production build and PWA generation passed before
and after mock-Drive browser runs. Chromium Playwright: Analytics **13/13**,
focused Settings/session flows **8/8**, Session Settings transfer flows
**5/5**, average trimming **2/2**, and accessibility/axe **3/3**. Mobile checks
covered 320×568 and 390×844 light/dark layouts, the Settings controls, and
horizontal-overflow bounds. Visual inspection used synthetic/empty local data
only. No full browser matrix or release publication is claimed.

### Explanatory Settings disclosures removed — 2026-11-05

The explanatory Settings disclosures were removed after review: inspection
penalties, warning behavior, footer DNF/+2 summaries, average calculations and
keyboard shortcuts no longer expand inside Settings. Their component, test IDs,
chevrons, styles and exclusive helper code are gone. Short inline descriptions,
controls, validation, destructive warnings and Developer actions remain; detailed
rules stay in the README. Desktop and 320px mobile visual checks showed no empty
gaps, leftover disclosure styles or horizontal overflow. TypeScript and Oxlint
passed with the existing `SessionPanel` warning; focused Vitest **43/43** passed,
the production build/PWA passed, and focused Chromium accessibility, Settings and
trimming checks passed **9/9**. No release version changed.

## UI debloat and responsive verification — 2026-11-05

The timer/sidebar workspace now sizes to content and scrolls below the timer on
narrow screens, with a compact short-height layout, so the readout cannot paint
under Sessions or Statistics at 320×568, 360×640, 568×320 or 844×390. Settings,
Solve History and Analytics moved to a four-step type scale; redundant dialog
eyebrows and the Settings intro were removed; the Drive status row is now one
human-readable state with technical sync details behind a disclosure; narrow
Solve History rows use the row menu instead of cramped inline penalty buttons;
and narrow Analytics filters collapse behind a Filters control with an active
count. The repeated Latest DNF indicators and the Analytics averages Size column
were intentionally left unchanged.

TypeScript and Oxlint passed (the pre-existing `SessionPanel` purity warning
remains). Full Vitest: **743 passed in 54 files**. Production build and PWA
generation passed. Chromium focused checks: responsive timer **5/5**, Analytics
**12/12**, accessibility **3/3**, and timer/session-management/average-trimming
**82/82**. WebKit responsive timer, Analytics and accessibility: **20/20**.
Firefox responsive timer, Analytics and accessibility passed; clean reruns of
the previously failing Drive split/delete and trimming cases passed **3/3**.

The full `npm run check` did not produce a clean matrix. Its first browser run
reused a stale preview for the Drive cases; clean targeted reruns passed. Eleven
Firefox mobile per-event cases still fail before the changed UI paths because
the custom event selector ignores Playwright Firefox `isMobile` pointer clicks;
keyboard selection reaches the same events. No full-matrix pass is claimed.

Visual inspection used isolated synthetic history at 1440×900 and 390×844 in
light and dark themes, plus timer layouts at 320×568, 360×640, 568×320 and
844×390. Settings, Solve History, Analytics, the filter disclosure and the Drive
sync details were included. No real history or live Drive account was used.

## Previous application verification — 2026-11-04

Node v22.23.2. Previous checks on the working tree:

| Check | Result |
| --- | --- |
| TypeScript, Oxlint | Passed; one pre-existing `SessionPanel` purity warning remains |
| Full Vitest run | 743 passed in 54 files |
| Production build + PWA | Passed; normal non-mock output restored after browser runs |
| Focused Chromium merge/split/sync flows | 19/19 passed (`session-management`, `cross-tab-timing`) plus duplicate-name merge 1/1 in `timer` |
| Visual merge/split inspection | Passed in light/dark at 1440×900 and 390×844 with long names and a 420-solve session |
| Focused csTimer Chromium flows | 3/3 passed (unknown custom types; invalid/valid additive import; ranked names, empty sessions and omitted defaults) |
| Example fixture visual/axe check | Passed; 49 sessions, 8,591 solves and nine empty sessions represented |

### Merge and split sessions verification — 2026-11-04

The session transfer path was exercised with stale-device ownership, concurrent
offline additions, cancellation, failed session/sync writes, reload, native
backup export, cross-tab adoption and mock-Drive publication. Focused Chromium
coverage verified merging multiple sources into an active destination, preserving
solve IDs/fields and destination settings, splitting a custom-event range with
copied settings and a new ordered/active session, storage-failure rollback,
cross-tab transfer adoption, and a stale cloud source snapshot that must not
duplicate or reclaim moved solves. Unit coverage adds empty and 10,000-solve
sessions, duplicate names, incompatible events, equal timestamps, backups,
schema-v5 load compatibility, transfer normalization and sync merge behavior. No
Undo is offered for either operation.

### Analytics debloat verification — 2026-11-04

The Analytics dashboard received a focused design pass: removed the eyebrow,
subtitle, scope-status and section dots, nav markers, metric descriptions and
read-only footer; flattened the statistics overview into a primary metrics row
and a compact secondary grid; turned the analysis rail into a flat index with an
accent selection rule; compacted the filters, empty states and Sub-X controls;
and paired the activity heatmap with the volume chart on wide screens. The green
accent remains reserved for the fastest single, selection, links and primary
actions. Calculations, filters, persistence, chart interactions and the nine
sections are unchanged.

Chart measurement now reattaches its `ResizeObserver` when an empty analysis
becomes populated, covered by a focused AnalyticsPage regression test.
TypeScript and Oxlint passed (one unrelated pre-existing `SessionPanel` purity
warning remains). Full Vitest: **708 passed in 51 files**. Focused Chromium
coverage passed `e2e/analytics.spec.ts` **12/12**. The production build and PWA
generation passed without mock Drive. A one-off axe scan of the Analytics page
reported no violations in desktop light, desktop dark, or 390 px layouts.

Manual inspection used isolated synthetic histories with 140–266 solves, seven
sessions and empty data. Light and dark themes were checked at 1440×900,
1280×720, 1024×768, 768 px tablet, 390 px and 320 px; filters, Customize, the
session menu, the Sub-X split, the solve list, histogram tooltips and 150%
interface zoom were included. Automated Chromium coverage also exercised long
session names, multi-year ranges, 10,000-solve histories and empty session
selections. No real history or live Drive account was used. Firefox/WebKit, live
Drive and assistive-technology sessions were not run for this visual change.

### Analytics layout, dropdown and footer verification — 2026-11-04

TypeScript and Oxlint passed. Full Vitest: **691 passed in 50 files**.
Focused Chromium coverage passed `e2e/analytics.spec.ts` **12/12**,
`e2e/session-management.spec.ts` **9/9** and `e2e/timer.spec.ts` **62/62**
(83/83 in the final combined run). The affected accessibility, draw-scramble,
custom-events, average-trimming, time-trend, cross-tab-timing and timer-response
suites also passed **32/32** after their custom-selector expectations were
updated. Four initial failures were test selectors still targeting removed
native `<select>` elements; no product behavior failed. The mock-Drive
delete-all/non-resurrection and session-order persistence cases passed.

Visual inspection used isolated synthetic history spanning 2025–2026, 20–26
long-named sessions, 420-solve active histories, empty data and multi-year date
ranges. Light and dark themes were checked at 1440×900 and 1280×720; narrow
390 px views covered the heatmap, scrolled Sub-X table, session menu and timer
footer; 150% interface zoom covered the Sub-X layout, menus and analysis
scrolling. The Sub-X table headers remained sticky, the session menu stayed
inside the narrow viewport, the footer summary read `415 / 420 · 1.88 h`, and
the version label read `0.01.261104:1`. No real history or live Drive account was
used.

### Single-screen Analytics and session-summary verification — 2026-11-04

TypeScript and Oxlint passed. Full Vitest: **677 passed in 47 files**. Focused
Chromium Analytics/session coverage passed **18/18**, including all/none/partial
and individual session selection, the no-sessions empty state, desktop fit at
1280x720 and 1440x900, internal personal-best scrolling, 150% interface zoom,
summary hours/formatting and independent summary settings. The timer,
accessibility and timer-response suites passed **66/66**. Light/dark desktop,
narrow 390 px, long sessions, 250-solve histories, empty sessions, disabled
summary states and the increased-zoom layout were visually inspected. The
desktop page did not scroll as a whole; longer tables and the analysis list
scrolled internally. No real history or live Drive account was used.

### Session management, Analytics and dropdown verification — 2026-11-04

TypeScript and Oxlint passed. Full Vitest: **676 passed in 47 files**. New
focused Chromium coverage passed: `e2e/session-management.spec.ts` 8/8
(session event correction and field preservation, reload and backup, keyboard
reordering and persistence, delete-all confirmation/cancellation/tombstones,
storage failure, optional summaries with DNF/+2/edits/Undo/session switches,
timer locks, and mock-Drive non-resurrection) and `e2e/analytics.spec.ts` 7/7
(session filter row alignment, keyboard multiselect, drill-down reset,
one-analysis navigation, narrow selector, precise Sub-X/presets/persistence,
and extreme-solve histogram scaling). The affected existing Chromium suites
(`timer`, `accessibility`, `draw-scramble`, `custom-events`,
`cross-tab-timing`, `sidebar-resizable`, `average-trimming`, `time-trend`,
`timer-response`) then passed **102/102**; the accessibility audit was re-run
after the final UI changes and passed 3/3. Production build and PWA generation
passed without mock Drive, restoring normal output after the browser runs.

Visual inspection used isolated synthetic histories with 163–199 solves, long
session names, custom events, empty sessions and 600-second outliers. Light and
dark themes, desktop and 390 px widths, collapsed/expanded Developer options,
Session settings confirmation, session reordering, the Analytics overview and
one-analysis nav, the session multi-select, distribution and Sub-X panels were
inspected. No real browser history or live Drive credentials were used. The full
Firefox/WebKit matrix, live-provider validation, physical touch/keyboard-only
hardware and assistive-technology sessions were not run for this change.

Earlier the same day, the full custom-event browser flow, an Analytics
customization persistence check in WebKit, and a full Playwright run were
completed before this import/preview work. The full browser matrix was not rerun
after the focused csTimer changes, following the resource-conscious verification
policy in [AGENTS.md](AGENTS.md). No real user data or live Drive account was
used.

The nine existing skips remain unchanged and are described in README's
verification section. No physical-device, assistive-technology, live Drive or
production OAuth validation is implied. Analytics runs on the main thread: the
100,000-solve case establishes correctness, not a browser performance or memory
ceiling. Normal production output was restored with a non-mock build after the
mock-based browser runs.

Routine development uses the tiered workflow in [AGENTS.md](AGENTS.md): manual
inspection for trivial visual work, affected Vitest plus TypeScript/lint for
logic, one-browser Playwright with `--workers=4` for major flows, and the full
browser matrix only for significant releases or explicit requests. Destructive
save/import/restore/Drive paths keep their focused browser coverage.

### Developer reset verification — 2026-11-03

TypeScript and Oxlint passed. Focused Vitest coverage for the Developer reset
(`ConfirmDialog`, `SettingsDialog`, `sessions`, `sync`, and `useSync`) passed with
159 tests. The cases cover typed confirmation, multiple sessions, empty sessions,
custom events, preserved session configuration, bulk tombstones, merge
non-resurrection, durable reset records, and skipping snapshot cleanup for the
reset publication. Playwright was intentionally not run for this task, so the
rendered browser layout and live Drive transport remain unverified.

### csTimer import and preview verification — 2026-11-03

The additive csTimer flow now previews a single session/count table and applies
the same final names shown there. `Example Cstimer Import.txt` contains 49
sessions and 8,591 solves; all 49 rows appeared, including its nine empty
sessions, with `3x3` at 7,061 solves and `8x8` at 0. Valid metadata that omits
`opt.scrType` resolves to csTimer’s `333` default. Explicit unsupported
identifiers remain stable custom events, while missing or malformed metadata is
not converted to 3×3. Numeric names, case-insensitive collision numbering,
already-numbered names, name-length limits, rank ordering with session-number
fallback, empty-session date fallback, persistence and native backup round trips
are covered by unit tests.

Verification at that checkpoint: TypeScript and Oxlint passed. Full Vitest: 635 passed in 46 files.
Focused Chromium csTimer coverage passed 3/3: the custom-event unknown-type flow,
the invalid/valid additive import flow, and the ranked-name/empty-session/default
flow. A one-off isolated Playwright check against `Example Cstimer Import.txt`
passed with no serious or critical axe violations; light, dark, 390 px narrow and
150% interface-zoom screenshots were inspected, including long names, empty
counts and reachable actions. Production build + PWA passed and was rerun without
mock Drive to restore normal output. The full browser matrix, live Drive and
offline re-verification were intentionally skipped. No real user history was
used. Existing imports were not automatically repaired or reclassified.

## Performance optimization and 3D viewer lifecycle — 2026-11-05

Analytics now computes section-specific reports only when their analysis is selected,
while the overview keeps its own calculations. Shared valid/effective-time views and
rolling-series builders reduce repeated filtering/sorting, and the fastest/slowest
five solves use bounded selection. The 2D net is generated only for the visible
2D view and reused while its scramble and size are unchanged. Infrequently opened
dialogs are lazy-loaded and mounted only when open. The 3D Draw Scramble player is
kept connected to a persistent offscreen host across Timer/Analytics navigation,
tool switching, and event changes, avoiding cubing.js' shared-renderer path and
unbounded graphics-context allocation.

Verification: TypeScript and Oxlint passed (pre-existing `SessionPanel` warning
only). Vitest focused files passed: `src/lib/analytics.test.ts`,
`src/components/AnalyticsPage.test.tsx`, `src/components/ToolPanel.test.tsx`,
plus Data/Merge/Split dialog tests. Production build and PWA generation passed.
Chromium Playwright: `e2e/draw-scramble.spec.ts` 15/15 and
`e2e/analytics.spec.ts` 13/13. Firefox Chromium-equivalent color regression:
1/1. No live Drive validation was run.

Baseline/after measurements on isolated synthetic 10k-solve histories:
- Analytics open: 405.5 ms -> section-specific calculations are now deferred;
  distribution 151.5 ms, consistency 78.3 ms, advanced 91.9 ms, progression
  111.8 ms when selected.
- Stop to displayed result: 89.4–106.3 ms with a 158–315 ms long-task total;
  storage write 22.3–23.3 ms for 5.19 MB; sync fingerprint 55.7–63.6 ms.
- Main bundle: 578,390 -> 484,690 bytes raw (162,806 -> 141,120 bytes gzip).

## Immediate work

1. **Confirm floating-panel occlusion at edge sizes.** Auto-avoid now moves a
   saved or released panel clear of the timer display; pure and browser tests
   cover normal desktop and compact layouts. Manually inspect 320/390 px and
   short landscape cases where the stage may be too small to find a clear side.
2. **Profile large-history performance.** Use the 7,000–10,000-solve matrix
   below, with sync on/off and charts open/closed. Include the Analytics page and
   separate first-result response from chart completion and durability before
   optimizing. Establish whether any expensive analytics pass needs worker
   offload or incremental caching.
3. **Optimize the measured bottlenecks in hashing, statistics and charts.**
   Enabled-sync hash caching must preserve exact pending/in-flight detection;
   chart/statistics/analytics caches must invalidate after edits, deletion/Undo,
   imports, session changes and trimming changes.
4. **Design incremental storage separately.** The reviewable design is
   [docs/development/INCREMENTAL_STORAGE_DESIGN.md](docs/development/INCREMENTAL_STORAGE_DESIGN.md);
   implementation still requires separate approval. Preserve migration, recovery,
   failure and cross-tab safety, and do not debounce saves to improve a benchmark.
5. **Complete external validation within its authorization.** Live Drive requires
   explicit test authorization and a short-lived credential. OAuth publishing
   needs the Google Cloud owner. The full three-engine browser matrix, physical
   mobile/trackpad and assistive-technology checks remain open. Recheck the dated
   build-tool advisory before choosing a compatible dependency change; preserve
   offline behavior.

## Profiling matrix

Use isolated synthetic histories and memory/mock Drive; never real solve history.

| Dimension | Cases |
| --- | --- |
| History | 7,000 and 10,000 solves, including field metadata |
| Runtime | Development (`localhost:5173`) and production preview (`127.0.0.1:4173`) |
| Browser | Zen Browser when available; record exact browser/version for comparisons |
| Input | Keyboard and pointer |
| Insights | Chart closed/open; expanded/custom large averages |
| Synchronization | Disabled/enabled with mock Drive |
| Measurements | Input dispatch, captured timestamp, first stopped-result render, chart completion, serialization/write cost, long tasks |

Discard/identify warm-up, record sample counts and median/range, and distinguish
DOM observation from physical contact/display latency. Do not use host-specific
performance thresholds as correctness assertions. Historical sync-off Firefox/
Chromium numbers are in the [archived handoff](docs/archive/NEXT_SESSION_HANDOFF.md#performance-evidence-and-remaining-costs);
raw traces are not tracked and those numbers were not independently remeasured.

## Documentation consolidation — 2026-11-01

Current instructions/status/limits now live in the five root documents. Detailed
milestone evidence, completed plans, the former handoff and pre-consolidation
roadmap are preserved in [docs/archive/](docs/archive/README.md). Archive snapshots
may contain superseded statements and approval boundaries; use current guidance
for new work. This consolidation changes documentation and skill references only.

Documentation checks passed: local links/fragments, active source/test paths and
npm scripts, all four project skill validators, seven-skill OpenCode runtime
discovery and `git diff --check`. Archived bodies were initially compared with
originals, allowing only relative-link rebasing; future feature-phase proposals
were subsequently removed from both current and archived plans at the user's
request. Application source, tests,
dependencies and prior working changes were preserved; the application suite
was not rerun for this documentation-only consolidation.
