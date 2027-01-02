# CubeLab Training — Current Status

**2027-01-01 Several goals and a pin (0.45.270101:0)** —
The Hub's Today panel and the Timer's Today tool hold several goals, one for each event and
average, each with its own daily mix. **Pin** puts one first and in the top bar. Settings become
v42; the one goal of older versions carries over, pinned. Training stays at v1. See
[E23](./PROJECT_MEMORY.md#e23-cross-practice-goals-and-the-daily-mix--2026-12-29).

**2026-12-30 Inspection in cross practice (0.37.261230:0)** —
Cross practice has the Timer's 15-second inspection and follows its global settings.
Going over gives a +2 or DNF. With inspection off, planning is unlimited as before.
Other sets have no inspection. Training stays at v1. See
[E28](./PROJECT_MEMORY.md#e28-inspection-in-cross-practice--2026-12-30).

**2026-12-30 +2 and DNF like Timer solves (0.36.261230:0)** —
Attempts in every set can be marked +2 or DNF from their row, their menu, Last Result,
Attempt details and Ctrl+Shift+1, 2 or 3. A +2 adds two seconds in every Training
statistic, average, report and the daily mix. Results can change until the session ends,
as before. Training stays at v1. See
[E27](./PROJECT_MEMORY.md#e27-2-and-dnf--2026-12-30).

**2026-12-30 Weak cases start with every case (0.35.261230:4)** —
The daily mix uses all selected cases while there is no practice, then the
least-tried ones until each has five attempts, then the weakest. Cases marked
difficult come first once there is practice. Training stays at v1.

**2026-12-30 How to hold the cube for a cross scramble (0.35.261230:3)** —
Cross practice says to hold a single cross color on the bottom, with any side in front,
beside the setup and in Attempt details. Several colors mean white on top and green in
front. The shortest cross starts from that hold. Earlier attempts keep white on top.
Training stays at v1.

**2026-12-29 1LLL (0.27.261229:0)** —
Training has 1-Look Last Layer: 3915 cases, grouped by starting OLL or PLL.
It starts with every case and has execution and recognition. **Edit cases**
opens on one family. Training stays at v1. See
[E26](./PROJECT_MEMORY.md#e26-1lll--2026-12-29).

**2026-12-29 VLS (0.26.261229:0)** —
Training has VLS: 216 last-slot cases in the families WV, UF, UL, UB, UFUL,
ULUB, UFUB and all edges. It starts with every case and has execution practice
only. Training stays at v1. See
[E25](./PROJECT_MEMORY.md#e25-vls--2026-12-29).

**2026-12-29 Cross colors on the Hub (0.25.261229:2)** —
The Cross color label and swatches stay fully visible, including in Firefox.
**All** selects every cross color. Training stays at v1.

**2026-12-29 Set a goal in the Today panel (0.25.261229:1)** —
With no goal, the Training Hub keeps the Today panel and puts **Set a goal**
inside it. The Timer's Today tool uses the same panel. Training stays at v1.

**2026-12-29 Blindfolded tab (0.25.261229:0)** —
First-run setup asks whether to turn on blindfolded training. When it is on, a
**Blindfolded** tab opens letter pair, memo and timed-solve practice on its own
page, with a one-page desktop layout and a csTimer layout that keeps the dock.
The Training Hub no longer opens it. **Settings → Timer → Blindfolded training**
turns the tab on later. New installs start off. Older settings keep the tab on.
Settings become v39. Training stays at v1.

**2026-12-29 ZBLL starts with every case (0.24.261229:1)** —
ZBLL has 472 cases. The Hub used to select only the 72 T-family cases, and
**Edit cases** opened on that family, so the set looked as if it had 72 cases.
ZBLL now starts with every case, and the case list opens on all families.
A saved T-family selection stays until it is changed. Training stays at v1.

**2026-12-29 cross practice, goals and daily mix (0.20.261229:0)** —
Training has a sixth set that times only the cross and then shows the
shortest one. A goal and a daily mix of crosses, weak OLL or PLL cases and solves are in
the Hub and in a Timer tool. Cross practice needs no goal. Training stays at v1; settings
become v37. See
[E23](./PROJECT_MEMORY.md#e23-cross-practice-goals-and-the-daily-mix--2026-12-29).

**2026-12-29 blindfolded trainer (0.19.261229:0)** — Letter pair, memo
and timed-solve practice has its own code (`src/lib/blind/`, `src/components/blind/`)
and its own device-local results, and creates no Training session or attempt. Training
stays at v1.

**2026-12-29 F2L, COLL and ZBLL (0.13.261229:0)** —
Training has five sets. All cases have a checked algorithm from CubeLab's own
search, varied setups and a static diagram. COLL and ZBLL have recognition with
their own calibration; F2L is execution only. Training stays at v1, and new sets
are stored only after use. See
[E22](./PROJECT_MEMORY.md#e22-f2l-coll-and-zbll--2026-12-29).

**2026-12-29 clean session start (0.12.261229:0)** — Starting a session no longer flashes
"Finish your previous Training visit before starting a session." while the new session
is saved, and the loading screen shows the session name and attempt count at once. Saved
data trails the shown data until a save finishes, so check the shown data
(`state.data`) for the open visit. Training stays at v1.

**2026-12-28 attempts survive a quick reload (unreleased)** — A new attempt is
copied to its own local key when the timer stops and dropped once IndexedDB has
it. Startup adds a leftover copy by attempt ID. Case choices, preferences,
presets, calibrations, corrected results and Undo are kept until saved too. Training stays at v1. See
[E21](./PROJECT_MEMORY.md#e21-recovery-copy-of-an-unsaved-attempt--2026-12-28).

**2026-12-28 storage conflict guard (0.09.261228:3)** — Training saves again refuse
to overwrite stored bytes that changed without a database revision. The check was
lost in the 2026-12-13 multi-tab work. Merging between tabs is unchanged.
Training stays at v1.

**2026-12-27 controls** — Hub choices, forms, cards, tables, sample times and visit
attempts use the shadcn/ui controls. Since 2026-12-30 they are the only controls. Session and attempt formats are unchanged.

**2026-12-25 one-page desktop Hub (0.08.261225:2)** — In the standard desktop layout the
Hub fits the window: setup, statistics and Practice activity on the left, and a Recent
sessions table on the right that is the only scrolling part (20 at a time, **Show
more**). The csTimer layout and phones are unchanged. No Training data changes.

**2026-12-19 shared timer (0.07.261219:16)** — Training follows the global
timer font and Hold progress bar setting. Its default font is CubeLab in
all layouts. Inspection remains disabled in Training. No Training data changes.

**2026-12-19 Training Hub Practice activity (0.07.261219:15)** — Training Hub
now displays a **Practice activity** card below category statistics (aligned
flush with Recent sessions along the bottom edge of the csTimer desktop left
rail above the version footer, and paired with statistics in standard and
narrow layouts). It summarizes all Training attempts across OLL
and PLL categories with a 7-day cadence headline, streak badge, 12-week
Monday-first calendar heatmap with hover and roving-keyboard day tooltips,
current/longest streaks, 7-day attempt count, last practiced date, and local
midnight refresh. Read-only derivation from stored attempts; Training schema
remains v1.

**2026-12-19 csTimer resizable Setup panel (0.07.261219:12)** — In the
csTimer desktop layout, active Training's Setup panel now includes
a hover-revealed bottom drag handle that resizes panel height and scales setup
scramble text proportionally, with its own browser-local persistence and
double-click/Enter reset. No Training data format changed.

**2026-12-19 csTimer workspace layout (0.07.261219:10)** — Training Hub,
active Training sessions, and Algorithms analytics follow the
csTimer layout when selected, keeping the shared upper-left six-button dock and
logo in place across all three tabs. No Training data format changed.

**2026-12-16 Training sessions (0.07.261216:3)** — End session acts
immediately. Timer and Analytics ask once. Continue in Recent sessions
preserves attempts and excludes time away, including repeated breaks.
The inactivity prompt retains its existing choices.

**2026-12-16 Sidebar (0.07.261216:2)** — Statistics expands to fit all rows.
On short screens the sidebar scrolls as a whole. Attempts keeps its own
list scrolling. The Chromium Training split test passed.

**2026-12-15 Timer input:** Training follows the global Keyboard (default),
Mouse or Both preference. Touch works in every mode. Mouse mode suspends
any-key stopping. Whole seconds hides decimals during a run and the global
Use milliseconds setting selects hundredths (default) or milliseconds
for the stopped result. Training data stays at v1.

**2026-12-13 multi-tab preview.** Saved Training history refreshes from IndexedDB
on peer commits. Concurrent attempts in the same visit are rebased by ID and
validated with their visit references. Training v1 retains one active visit.
Validate simultaneous practice and recovery in browsers before production.

**2026-12-11 Analytics:** Case performance scrolls within the fixed Algorithms view with pinned column headers. The summary and charts can scroll separately when space is limited.

**2026-12-13 Timer display:** The shared timer shows one decimal while running in tenths mode and respects the global Timer progress bars switch. Attempt timing is unchanged.

**2026-12-17 Settings update** — The Training shortcut jumps to practice preferences in the continuous Settings list. Advanced statistics and recalibration appear inline, with separate OLL and PLL thresholds. Training settings, history and backup formats are unchanged.

**Last updated:** 2026-11-21 (algorithm-tracking retirement, main Settings
merge, and Begin training; earlier scope: native Training history backup/restore, the
checked portable gzip native-file path, manual replace-only Training Drive
backup/restore, merge-based Training Drive sync, and the same-day restore,
sync-safety, deletion and workspace follow-ups recorded in E19)
**Phase:** Phases 0–3B, the explicitly expanded **Phase 4A/4B/4C**, and the
owner-authorized **built-in default OLL/PLL catalog** are complete. The
owner-approved Training UI redesign is implemented in E15. Overhaul O1 adds
the checked session foundation, O2a adds shared naming, O2b adds the Hub,
O3 activates named practice, O4 adds session end, idle and recovery, and
O5–O6b add reports, the archive, and Algorithms analytics. O7 added optional
prospective tracking by algorithm revision (retired 2026-11-21). O8 completed integrated synthetic
verification and documentation. Native Training history backup/restore and the
portable large-file path are implemented by the 2026-11-20 design. Manual
replace-only Training Drive backup/restore and merge-based Training Drive sync
are implemented by the 2026-11-20 plan. The 2026-11-21 pass retires algorithm
revision tracking, merges Training settings into the main Settings dialog and
renames **Begin practice** to **Begin training**.

**Current repository:** branch `master`, HEAD `b77f7a0` (`feat: add competition
sessions with derived rounds`). The Training backup/Drive implementation and
the 2026-11-20 follow-ups are uncommitted working-tree changes. `562b4f7` is a
historical committed baseline, not the current repository. The verified primary
local environment is Arch Linux/KDE Plasma/Wayland; see
[the Arch Linux guide](../development/ARCH_LINUX.md). Training continues to use
schema v1 at `cubelab:training:v1`; ordinary sessions use schema v7.

[PROJECT_MEMORY.md](./PROJECT_MEMORY.md) is authoritative.
[E17](./PROJECT_MEMORY.md#e17-native-training-history-backup-and-portable-gzip--2026-11-20)
records native backup/restore, portable gzip and the durable replacement key.
[E18](./PROJECT_MEMORY.md#e18-training-drive-backup-and-merge-synchronization--2026-11-20)
records manual Training Drive backup/restore and merge-based sync.
[E19](./PROJECT_MEMORY.md#e19-training-backup-and-sync-follow-ups--2026-11-20)
records the restore-provenance, sync-safety, deletion, workspace and legacy-visit
decisions summarized here. [E20](./PROJECT_MEMORY.md#e20-algorithm-tracking-retirement-and-settings-merge--2026-11-21)
records the 2026-11-21 tracking retirement and Settings merge.
[E15](./PROJECT_MEMORY.md#e15-approved-training-workspace-redesign--2026-11-11)
describes the current workspace, display preference and save recovery.
[E13](./PROJECT_MEMORY.md#e13-built-in-default-ollpll-catalog--2026-11-10) controls
the default catalog, preference resolution and provenance limitation. [E12](./PROJECT_MEMORY.md#e12-expanded-phase-4--complete-training-ui-and-shared-timer--2026-11-10)
retains the Phase 4 architecture; E11 retains the pure-domain rules. Earlier
statements that practice requires user-provided algorithms or that F12 blocks all
default content are superseded.

## Implemented Phase 4 and built-in defaults

- **Overhaul Hub:** Training opens a draft with the saved algorithm set,
  practice type and case selection. The Hub shows category statistics and uses
  the shared name suggestion. Applying case edits changes the local draft;
  difficult-case and preset changes save immediately. Controls disable while the
  Hub is locked. **Begin training** resolves the name, checks usable cases, and
  captures the verified built-in algorithm for each case before starting the
  timer workspace.
- **O3 practice:** the checked session write precedes setup generation. The
  clock, Last Result, attempts and statistics use the active session ID.
  Execution retry stays in that session. Recognition calibration gates Begin
  for the selected set and saves its seven-sample median with the new session.
  Cancelling returns to the Hub draft. Reaching a renewal limit during practice
  leaves that session usable. The next Begin checks the limit again.
- **Reports and archive:** reports show measured time, signed comparisons,
  estimated Recognition components with coverage, and an inspectable attempt
  chart. The Hub shows five recent sessions. Practice history supports filters,
  read-only review and held (hold-to-confirm) deletion of acknowledged named sessions. Archived
  session deletion records the visit and its attempt tombstones in one ledger
  write before local removal, and preset deletion offers Undo.
- **Algorithms:** Analytics separates ordinary solves from Training. Execution
  and Recognition have OLL/PLL filters, progression, volume, DNF rate, case
  performance and filtered practice history.
- **Revision tracking is retired (2026-11-21):** attempts are always case-only.
  Stored custom algorithms, preferred revisions, `algorithmTracking` flags and
  attribution are stripped by a shared sanitizer at local load, native backup
  import, Drive backup and Training sync. Timing, setups, visits, calibrations
  and case statistics are preserved. The algorithm editor, revision charts and
  attribution controls are absent rather than disabled.
- **Native history backup:** the complete checked store is an optional top-level
  `training` section in native backup v1. Export includes it only when the key
  exists and Training has no active visit, pending save or continuity decision.
  Import is replace-only after the existing confirmation, states local and
  backup counts, and leaves local Training untouched when the section is absent.
  Imperfect local Training can be repaired through the durable replacement
  journal; imported sessions stay ended. Restore updates the controller in
  memory so the Hub, Practice history, reports and Analytics recalculate without
  reload. Every complete Drive snapshot includes Training, including an empty
  section. csTimer imports do not include Training. Older `cubelab-training-*`
  Drive files are not read or deleted.
- **Portable large native files:** native backups above the compact 10 MB form
  are written as checked gzip (`.json.gz`) within 16 MB encoded and 64 MB decoded
  limits. Import detects gzip by magic bytes, enforces both caps, validates
  UTF-8/JSON/backup/Training before mutation, and keeps legacy `.json` files
  readable. Older builds cannot read `.json.gz`.
- **Complete Drive snapshots include Training.** There is no separate Training
  merge protocol, conflict review, or `cubelab:training-sync:v1` writer. Local
  Training deletion records stay in `cubelab:training-deletions:v1`. A complete
  backup always contains the Training section. Older `cubelab-training-*` files
  stay in Drive and are not selected by retention.
- **4A:** checked `TrainingController`/`useTraining` mounted only inside existing
  active-tab ownership/startup gates. Guarded exact-raw saves, retained unsaved
  candidates, conflict feedback, retry and manual recovery-copy download.
  Corrupt/unsupported bytes cannot produce writable defaults. Unsaved warnings
  survive navigation and request an exit prompt until retry succeeds.
- **Shared timer:** one existing App `useTimer` instance; optional start-time
  gate captures immutable setup/preferred/calibration/visit and one attempt ID.
  Training completion consumes it once and writes only Training. Keyboard/touch,
  monotonic time, hold/repeat/input guards and readout are shared. No inspection,
  +2, WCA warnings or inferred cube completion. OLL stops after orientation even
  with PLL remaining; PLL permits AUF. Normal scramble generation pauses off Timer.
- **4B:** Training is the third header destination. Existing workspace/sidebar,
  themes and all 78 approved static diagrams are reused. Independent OLL/PLL
  selections/toggles, search/families, select all/clear, difficult practice and
  custom preset CRUD persist without dividing cumulative statistics.
- **Built-in defaults (E13):** all **57 OLL** and **21 PLL** standard cases now
  resolve to read-only, verified defaults. OLL uses the owner-approved Heroor
  `oll[].f` records with the E9 OLL 45 (`F R U R' U' F'`) and OLL 56
  (`r U r' (U R U' R')2 r U' r'`) corrections. PLL uses only the first-listed
  Tao Yu algorithm per case; the 37 additional variants remain excluded.
- **Catalog/preferences:** `catalog/defaultAlgorithms.ts` owns stable
  `<caseId>:alg:default-v1` version-1 records with provenance, corrections/frame
  metadata, default/generator links and no `alternativeAlgorithmIds`.
  `algorithmSelection.ts` retains the historical preference/default resolution,
  but the tracking UI is retired and the 2026-11-21 sanitizer clears stored
  custom algorithms, preferred revisions and attribution. Built-ins are never
  copied into `customAlgorithms` or duplicated on startup. Training storage
  stays schema **v1** at `cubelab:training:v1`.
- **Provenance limitation:** the owner removed CubeLab's internal F12 restriction,
  but third-party redistribution permission is not established. Heroor has a
  README-only MIT claim and no `LICENSE` file; Tao's MIT software licence credits
  AlgDb for other algorithms. E13 uses an independently assembled catalog of only
  the 78 owner-approved functional sequences, not a copied compilation, and
  asserts no third-party redistribution licence. Legal review/permission remains
  advisable; this is not a grant of rights.
- **Case visibility:** the execution preview shows the name and diagram by
  default and one device-local main Settings toggle disables it for both
  OLL and PLL execution. It has no effect on recognition.
  In recognition, only setup and precursor render before completion. No upcoming case name/image/algorithm/target metadata, including
  failed-target errors. Last Result reveals the previous attempt. A known-case
  retry names the destination when switching to execution and generates that
  case directly.
- **Shared sidebar:** Training Setup uses compact panel controls, Statistics uses
  Timer's measured rows, and Attempts uses Solves' list and windowing above 200
  entries. The Statistics/Attempts divider shares Timer's pointer, touch and
  keyboard behavior and stores a separate Training proportion. Panels stack on
  narrow layouts. The options menu keeps Statistics controls in the heading.
  The split reserves the grip separately from the history floor. Last Result
  floats bottom-right when there is room and docks below the clock at narrow
  effective widths, including increased interface zoom. A cancelled gesture
  leaves the saved desktop geometry intact.
- **Setup and review:** the clock has a stable setup track through mode, loading
  and preview changes. One toolbar action starts, advances, retries or resumes
  practice. Calibration reviews samples in the timer area. Failed corrections
  keep the saved result visible and put recovery controls inside the dialog.
- **Historical 4C calibration (pre-named-session; not a current interactive
  path):** the old opening/selection-driven calibration workflow, sample review,
  renewal recommendation and report-dismissal UI are retained only as history.
  Current named-session recognition calibration is the O3 Begin gate: seven
  accepted positive repetitions with sample review/retry/cancel and a committed
  median, plus the configured age/attempt renewal limits. Opening Training never
  starts calibration, and a forced renewal gates the next Begin rather than an
  active timer.
- **Statistics/results:** Four independent categories with configurable row
  order, visibility and Current/Best columns. Recognition offers Raw and
  Estimated views of the stored series. Single/mo3/ao5/ao12 are the defaults.
  Additional averages, success/DNF rates, case counts, difficult-case mean and
  historical improvement are optional. Named-session Visit improvement compares
  against the full category history while counts and other session statistics
  remain scoped to that session. Detailed Statistics has a searchable,
  sortable case view. Clicking an Attempts row or pressing Enter on it opens
  Timer’s shared action menu for result correction, clipboard actions, full
  details and deletion with Undo. The compact Attempt details dialog groups the
  case, result and setup. Undo restores the exact saved attempt and its visit
  membership.
  Training keeps its timing, calibration, visit and high-water rules.
- **Legacy visits:** pre-named-session visits are **end-only** in current builds.
  An unfinished legacy visit is finalized through the continuity notice or the
  confirmed-closure path; it is not resumed, and the old interactive legacy
  Training Setup, calibration and Timer report-notice flows are historical.
  Ended legacy history remains readable where stored attempts exist.
  Named-session reports use the E16 flow.

## Browser recovery and remaining limits

- Named practice confirms End and departure to Timer or Analytics. The idle
  prompt waits for a decision after 15 minutes by default and defers during
  timing. A nonempty checked end opens the exact report, including all-DNF
  sessions. Done or Escape acknowledges it before going to the Hub or queued
  destination. A failed write retains the prior saved view.
- Reload and ambiguous reopening show Resume or Continue and End. Pending
  reports reopen with their saved destination. The confirmed-closure path
  uses reliable evidence supplied by a caller. Ordinary browser lifecycle
  events are ambiguous and use the explicit choice.
- For legacy visits, current builds only finalize the old visit. A legacy active
  visit shows the continuity notice and an **End visit** action; ambiguous
  restored tabs still require an explicit decision before Training writes. End
  uses last known activity when there is no reliable close time. Pagehide/unload
  alone does not prove closure. There is no current legacy Resume flow or Timer
  report notice.
- A partial calibration draft is not persisted across reload; prior completed
  calibrations remain. Failed write candidates stay in memory; browsers can
  suppress exit prompts and forced termination can still lose unsaved changes.
  Recovery-copy download is manual preservation, not an import/merge feature.
- Training stays schema **v1**. After migration, IndexedDB is the authority.
  Native backup and restore include the checked Training store replace-only.
  Complete Drive snapshots include Training and use the 16 MiB gzip and 64 MiB
  JSON caps. csTimer imports do not include Training. **Reset All Site Data**
  clears local Training with the rest of CubeLab's browser-owned data and does
  not delete remote backup files. Local Training history is not pruned or
  aggregated. Complete backups keep the newest 10 verified
  `cubelab-full-backup-*` files and do not select older Training snapshot names.
  Histories above the 64 MiB JSON cap cannot be uploaded.
- All **78 SVGs remain byte-identical**. The generator, mathematics and catalog
  remain as approved. Aggregate SHA-256 of the 78 files
  is `f8674bbb3337ec07ce7c2ee09440314762c052d59c706a5cb460367967433825`.
- The new defaults are application assets, not user records. The 37 additional
  PLL variants remain excluded. Third-party redistribution permission remains
  unestablished; legal review is still advisable.
- Verified scope includes Chromium keyboard/synthetic touch, real light/dark,
  desktop/mobile screenshots, axe, persistence/lifecycle, the 286-attempt
  integrated report/Algorithms case and production offline use. Firefox/WebKit,
  physical hardware, assistive technology, live Drive and the 7,000–10,000-solve
  profiling matrix were not exercised. Deliberately moved desktop panels can
  cover digits; defaults and mobile docking were checked.

Exact verification is recorded in
[STATUS.md](../../STATUS.md#approved-training-workspace-redesign--2026-11-11),
with separate checks for the [attempt menu](../../STATUS.md#training-attempt-action-menu--2026-11-11)
and [compact details and Undo](../../STATUS.md#compact-attempt-details-and-undo--2026-11-11).

## Immediate next task

Overhaul O1 through O8 are complete. Native Training backup/restore and portable
gzip are in place. Training is included in the complete Drive snapshot. The
separate Training merge protocol has been removed. Algorithm revision tracking is retired as of
2026-11-21; Training settings now live in the main Settings dialog and the
workspace starts with **Begin training**. Integrated synthetic verification covers legacy
and named sessions,
the required report, archive deletion, Algorithms recalculation, realistic chart
sizes, both themes, keyboard and synthetic touch. Owner review and any release,
publication, live Drive, Firefox/WebKit, physical-device or larger-history
profiling work require separate authorization. See the
[implementation plan](overhaul/IMPLEMENTATION_PLAN.md) and
[overhaul progress](overhaul/CURRENT_PROGRESS.md).

What remains under separate decisions:

- automatic local Training retention/aggregation and its size policy;
- live Google Drive and physical multi-device validation of Training backup and
  sync (mock-drive Chromium coverage does not establish either);
- a solve Drive snapshot protocol above 10 MB and deeper large-history profiling;
- release, publication and legal/provenance review.

Training backup/restore, the checked portable gzip path, manual replace-only
Drive backup/restore, and merge-based Training Drive sync are implemented:
[TRAINING_HISTORY_BACKUP_DESIGN.md](../development/TRAINING_HISTORY_BACKUP_DESIGN.md)
and [TRAINING_DRIVE_SYNC_PLAN.md](../development/TRAINING_DRIVE_SYNC_PLAN.md).
Native backups can include the complete checked store and restore it
replace-only; the Drive dialog can upload/restore separate Training files and
optionally merge them across devices. Solve Drive snapshots remain unchanged and
exclude Training. Exact verification and measurements are in
[STATUS.md](../../STATUS.md#training-drive-backup-and-sync--2026-11-20) and
[STATUS.md](../../STATUS.md#training-history-backup--2026-11-20). The
2026-11-20 follow-ups in E19 are part of the current uncommitted working tree;
they are not separately covered by those dated verification entries.
