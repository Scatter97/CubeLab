# CubeLab known limitations

**Reviewed:** 2026-11-23 against the implementation and the latest recorded
regression run. See [STATUS.md](STATUS.md) for test results and immediate work.
These are current boundaries; dated repair details are in the
[archived limitations record](docs/archive/PATCH_LIMITATIONS.md).

## Data safety and recovery

- **No absolute data-loss immunity.** The checked readers, verified archives and
  replacement journal prevent the specific silent-fallback paths covered by
  `npm run check:data`, but browser storage can still be cleared by the user,
  privacy software, profile deletion, catastrophic quota/filesystem failure or
  browser defects. Persistence is advisory and does not protect against clearing
  site data.
- **Some changes show just before they are saved.** A new solve is kept in the
  local completion buffer until its IndexedDB save commits, so a reload or closed
  tab cannot lose it unless the browser also refuses that buffer write. A new
  Training attempt is kept the same way. If another tab ends its session before
  the replay, the kept attempt cannot be added and stays in browser storage.
  Settings, session changes, Training case choices, preferences, presets,
  calibrations, corrected results and Undo keep a copy of what changed. It is not
  applied over a newer change from another tab, and a CubeLab update that changes
  the data format drops it. Beginning, continuing or ending a Training session
  and deleting Training records have no copy: leaving the page within about 50 ms
  can undo them, but no result is lost.
  Penalties, comments, deletions, merges and splits appear only after they are
  saved. If another tab is saving a solve at the moment a Drive backup starts,
  that backup can stop with a retryable message; the solve is still saved.
- **Migration recovery is local.** The pre-upgrade archive is not uploaded
  automatically. A user who clears all browser storage loses the local archive
  unless they downloaded an emergency recovery package or native/Drive backup.
- **Recovery export cannot prove a file reached disk.** The held start-fresh
  reset requires a prepared download and an explicit acknowledgement, but browsers do not expose
  a durable-save confirmation. A failed read produces a labelled partial package;
  reset is blocked until every data-bearing key can be read and the current bytes
  still match the acknowledged export. The reset keeps caches, the service worker
  and remote Drive files; it is not a complete site reset.
- **Already-deployed legacy clients remain a downgrade risk.** Older builds that
  predate these checks can still rewrite a newer schema if loaded from an old PWA
  cache. This build fails closed on future versions, but it cannot retroactively
  harden historical clients. Clear old caches or update before moving a profile
  between builds.
- **IndexedDB is the local authority. Drive backup is a complete snapshot.**
  `feature/cstimer-sync` stores sessions, settings and Training in IndexedDB
  (`cubelab`, repository schema v1) after a checked migration. Solves and
  Training attempts are written in blocks of 100. The migration keeps the
  original localStorage bytes, but those bytes are not updated and are not a
  second authority. A newer or unreadable database stays closed. Complete
  backups upload gzip snapshots named `cubelab-full-backup-<uuid>.json.gz`
  and keep the newest 10 verified files. Renaming a backup uploads a named copy of
  the same file and then deletes the original; the two steps are not one
  transaction. If the deletion fails, only the named copy is listed and the next
  cleanup removes the other. A named backup is not protected from the limit of 10.
  Builds before this feature show the backup without its name. Clicking **Restore** on a backup opens
  an explicit confirmation, not a download. Its incoming counts are listed
  metadata checked against the downloaded snapshot before mutation, not an
  exact per-record diff. A successful restore activates a new IndexedDB
  generation. Automatic backup defaults to off. Choosing every 25 or 100
  solves counts newly saved timer solves on this browser, including +2 and
  DNF, and uploads only while Google is already connected. The separate
  **Back up after a PB single**, **ao5** and **ao12** switches, on by default, are checked just after the
  solve is saved; closing the page in that moment can miss the trigger, not the
  solve. A new event sets PBs often at first, and those uploads count towards the
  10 kept backups, so older ones rotate out sooner. Onboarding can
  restore one complete backup through the same popup, either through the
  returning-user route or the optional guided Backup step. Automatic backups wait
  during the review; cancelling or failing a restore defers an already-due
  upload until another committed timer solve or a manual backup.
  A stopped or cancelled upload may still have reached Google. A later retry
  can then leave an unfinished file there, which is never listed as a backup.
  Backups are prepared in a worker, but confirming a restore of 50,000 solves
  still pauses the page a few times, for up to about 0.12 s each.
  The previous solve and Training merge protocol has been removed from this
  branch. Replace-only restore is the default. Explicit backup merging
  (**Merge from file** and Drive restore auto-merge when a verified backup
  overlaps local history and adds new records) is off by default behind
  **Settings → Data & backups → Experimental** (`experimentalBackupMerge`),
  runs only on user confirmation when enabled, and never starts an upload. It is
  union-only and cannot be undone (export first): deletions made only on the
  other device before its backup was exported are not propagated, and a solve
  whose raw time was edited on a different solve ID will not match by content
  key and can appear twice. Local file merge skips items with active local
  deletion tombstones by default, with an opt-in checkbox to include them; Drive
  restore auto-merge includes everything in the backup the user chose to
  restore. Existing `cubelab-backup-*` and `cubelab-training-*` files are not
  read or deleted. A backup that exceeds the existing 16 MiB compressed or
  64 MiB JSON limit is rejected. On 2026-12-09, 100,000 synthetic solves
  sealed and restored; 1,000,000 solves produced 122,794,649 bytes of JSON
  and were rejected before upload, leaving local data unchanged. A linear
  reading of that JSON size is about 547,000 solves of the same shape.
  Retention is not a cross-device transaction:
  two devices can briefly keep more than 10
  files, and a failed or incomplete listing deletes nothing. Complete backups
  include the first tool panel. Extra panels stay on this browser. Downgrade to a build
  that trusts localStorage, or that reads only the original unscoped IndexedDB
  keys, does not see a restored generation and requires an explicit native
  export. The 2026-12-09 measurements are in STATUS.md. After the append fast
  path, one additional solve at 1,000,000 solves commits in about 37–81 ms.
  The first fill of that history still rewrites every block. The 64 MiB JSON
  cap was reviewed and kept. Live Google Drive was not exercised for this
  path. The 15 Firefox failures are the mobile scramble waits and the layout
  metrics listed in STATUS.md; they also fail on master `3bca9a7`. WebKit
  now launches in an isolated Ubuntu 24.04 userland without changing Arch
  libraries. Eleven WebKit failures match that master build and remain
  separate from the 15 Firefox failures. The session-merge focus failure was
  fixed: WebKit and Chromium pass that case, including the solve-field checks.
- **Emergency export size is unbounded by design.** Recovery packages preserve
  exact raw bytes and may exceed the native backup/Drive caps. The 250k-solve
  synthetic package measured about 47 MiB; extremely large histories can exceed
  browser Blob/download memory or the destination filesystem.
- **Training has its own recovery boundary.** Training v1 is included in the
  emergency package and in the complete backup. A verified pre-upgrade archive
  restores the archived local sources and the next open rebuilds IndexedDB from
  them. Old `cubelab-training-*` Drive files are not read or deleted.
- **The crash screen covers display errors only.** An unexpected error while
  React draws the page, or a view that fails to load, replaces the whole app
  with a reload screen. Errors in event handlers and background work do not
  open it, and neither does a failure before React starts. An error that
  returns on every load shows the screen again; it has no export or reset
  action. A solve still being timed when the page fails can be lost.

## Layout and performance

- **The startup shell can briefly show an older layout.** A reload draws the
  Timer layout from a display copy written by the last tab that rendered it.
  If saved settings or the active session changed without a tab rendering them
  (for example an interrupted replacement that startup rolls forward), the
  locked shell shows the previous layout or session name until the checked data
  opens. It never shows solves or statistics. Reloads into Analytics or
  Training keep a plain themed background until saved data opens.

- **The phone layout follows width only.** It applies at 900 px and narrower,
  including a narrow desktop window, and replaces the csTimer dock, floating
  panels and logo messages there. A phone whose landscape viewport is wider
  than 900 px gets the desktop layout. The landscape rail needs a height of
  520 px or less. It was checked in headless Chromium at 412 × 891, 891 × 412
  and 360 × 640, not on a physical phone, and Analytics and Training keep
  their existing narrow layouts.

- **A backup holds one computer tool panel.** Only the first panel and the Training Last
  Result panel are in a complete backup; more panels stay on their own computer. A phone
  passes on the panels of the last backup it restored, not a computer's later changes, and
  its own panels are in no backup. Phones are recognized by their browser name or a small
  touch screen. A tablet counts as a computer.

- **Swipes on the timer need the phone layout and a touch screen.** A phone
  whose landscape viewport is wider than 900 px gets the desktop layout and so
  has none. Typing mode and Training have none either. They were tested with
  simulated touches, not on a physical phone.

- **Floating tools can cover the readout.** Tool panels do not
  participate in the readout's layout, so opening, dragging, resizing, or
  switching tools cannot move the timer. A panel stays where it is
  released or resized, even over the timer, and a smaller window can bring a
  saved position over it. Panels never cover each other, so a small window can move or
  shrink some of them, and one without room stays open but hidden until there is
  room. **Let tool panels overlap** in Settings turns this off; panels can then hide
  each other. Each tool can be open once. The 3D Draw Scramble renderer is intentionally frozen during
  a resize gesture and adopts the new size when the handle is released, avoiding
  repeated renderer resizing.
- **3D Draw Scramble rotation is optional and camera-only.** Dragging the 3D
  drawing orbits the view only after **Drag to rotate 3D Draw Scramble** is
  turned on. Face turns stay disabled so the displayed scramble cannot change.
  The preference stays on this device and is not restored from a backup.
- **3D viewer lifecycle is fixed for the shared-renderer path.** The player is
  retained across navigation, tool switching and event changes, so repeated
  Timer/Analytics round trips no longer create additional vantages or enter the
  shared renderer path. A red/blue channel swap in that path was reported on
  Zen Browser, but was not reproduced on Playwright Chromium 152 or Firefox 157; the new
  regression compares rendered sticker colors across five round trips in both
  engines.
- **Times width drag holds text until release.** In every desktop layout the
  Times column resizes live, but Solves/Statistics text that scales with the
  column (256–342 px) keeps its drag-start size until release. Firefox reached
  display rate in headed tests on a virtual display, not on the owner's physical
  Zen setup. Headless Chromium with ~150 unwindowed compact solves still spends
  ~20 ms of layout per step.
- **Stop performance evidence is limited.** Production Chromium preview
  observations on 2026-11-21 measured keydown-to-idle phase at 4.5–9.5 ms with no
  solves, 12.4–13.5 ms at 1,000 and 70–196 ms at 10,000 across runs. The 10k
  fixture intentionally carries per-field sync metadata (4.6 MB): median ~89 ms
  phase, ~45 ms `JSON.stringify`, ~38 ms `localStorage.setItem`, with the rest
  React render/other. The same history without sync metadata is 1.44 MB and
  measured ~44 ms median. Variance comes from serialization, storage IO,
  compaction and GC. Persistence still writes the complete collection
  synchronously; enabled sync, audio, physical display latency, 100,000 solves in
  a browser and Zen/Firefox/WebKit were not established. Chart/statistics
  completion can lag the first stopped result.
- **Time Trend is compact-only and PB-hover-first.** There is no expanded
  in-panel chart or PB statistics modal; **Analytics** is the large-chart
  destination. The fixed time/ao5/ao12/PB series cannot be customized in the
  panel, and viewport changes come only from the five buttons (no wheel, pinch
  or drag). Pointer hover and clicks are limited to PB markers; generic solve
  details use keyboard inspection. The compact PB card is positioned beside the
  marker and clamped inside the panel. Touch users tap a PB to pin, and keyboard
  users can inspect solves with arrows and Home/End. Screen-reader users receive
  the polite selection summary, but the visual card layout and chart shape are
  not a substitute for the Analytics tables. Pinned cards can be dismissed with
  Escape or an outside tap; they are not modal and do not trap focus.
- **Dense trend lines are sampled for display.** Once several solves share a
  pixel, singles and ao5 keep each bucket's lowest and highest point, and ao12
  and longer averages are drawn as the bucket mean, so a drawn average line can
  sit slightly off an individual rolling value. Hover, keyboard inspection, PB
  cards and statistics always use the exact values.
- **Time Trend's Auto Y scaling is a display aid.** It is opt-in; Full range is
  the default. It caps extreme slow singles
  at a robust upper fence chosen by the **Settings → Statistics → Time Trend**
  cutoff preset so one choke cannot flatten the rest of the chart. Auto does not
  draw a separate marker or count for clipped singles; **Full range** shows every
  time and ignores the cutoff. Enabled rolling averages and PBs remain on scale,
  and sessions with fewer than 10 valid singles stay full-range. The lower axis
  bound starts just below the lowest result rather than at zero, so a normal
  session is not compressed into the bottom of the plot. The fence is not a
  statistical outlier classification.
- **Analytics Time progression always starts with the same fitted axis**, at the
  Standard cutoff and regardless of the Time Trend settings. Slow singles run off
  the top and early PBs above it have no marker; hover still reads the exact time.
  A **Full range** button appears when something is cut off. It is not saved.
- **Current PB is the latest chronological lifetime PB, not necessarily the
  newest solve.** Only that marker gets the static outer ring; older PB markers
  are static. There is no PB pulse. The hover/pin PB card is the only in-panel
  PB history view; other averages remain in Statistics and Analytics.
- **Session total time is a rounded hour display.** Completed sessions show
  hours to two decimals in the Statistics heading; a short session can therefore read
  `0.00 h` even when it contains valid solves. The underlying millisecond sum
  remains precise and the completed/total count stays exact.
- **Statistics predictions are training aids.** Target compares the next rolling
  average with the current session PB using strictly faster-than semantics; BPA
  and WPA assume a 0.00 or DNF next result. They follow the current event,
  trimming, penalty and recorded-precision rules, but they are not WCA results
  or probabilities. A target can be `—`, `N/A`, a numerical ceiling, or `∞` when
  every finite result qualifies. Metric visibility is synchronized; legacy
  `statTargetsMs` values remain stored as inert compatibility data.
- **Divider minimum depends on rendered content.** The intrinsic sample includes
  the active fonts, panel width, enabled rows and wrapped metrics, so browser
  font fallback, extreme text scaling or an unusually narrow sidebar can change
  the stopping height. If the viewport cannot fit that minimum and the Solves
  floor, the entire sidebar scrolls to keep every average reachable.
- **Saving still writes the full collection.** Browser storage serialization and
  writes are synchronous. Sync fingerprints memoize the latest immutable
  `(sessions, settings)` identity pair, so repeated boundary checks in one run
  reuse the traversal; a changed reference still recomputes. Statistics/chart
  data rebuild after changes. Destructive session mutations
  persist once before publishing and skip the follow-up autosave, and an absent
  custom-event collection uses a shared stable empty reference. Future caching or
  incremental persistence needs exact invalidation and durability/recovery tests.
- **Analytics runs on the main thread.** The page is lazy loaded, calculation
  results are memoized, dense chart lines are downsampled and the filtered
  solve-list dialog is virtualized. A synthetic 100,000-solve correctness case
  passes, but no Web Worker offload, physical-device profiling, memory ceiling or
  100,000-solve browser workflow has been established. Very large histories can
  still make the first Analytics calculation block noticeably. Practice activity
  keeps full-range aggregates sparse, but the heatmap is a bounded calendar
  window (about one year) with earlier/later and earliest/latest navigation; it
  does not display every elapsed day in one view. Relative date filters and the
  current streak refresh at the next local midnight and after the page becomes
  visible or focused again. A tab whose timers are fully suspended by the
  platform catches up when it returns; no background execution is claimed.
- **Analytics is read-only and tag-free.** There is no solve-tag schema, so tag
  filters are not offered. The **Every session** comparison uses each included
  session's matching history rather than the latest-count limit; two sides next to
  each other apply it per side. The note that a gap could be chance treats solves as
  independent, which a warm-up or a tired streak breaks. Statistical target
  estimates are labeled approximations, not predictions or WCA probabilities.
  The one-analysis layout ignores the legacy `wide` section preference (it is
  still stored and synchronized). Retired Solve explorer entries in older saved
  layouts are ignored; solve drill-down now uses the filterable details dialog.
  Distribution edge intervals group values beyond the central 98%, so the
  first/last x-axis ranges can be wider than the selected interval; all values
  remain counted and drillable. Sub-X presets are offered for built-in events
  only; MISC keep free-form entry. The Sub-X chart/table split is
  session-local presentation state and resets to its default on reload. Practice
  activity shows the complete filtered range and scrolls horizontally when it is
  very long; it no longer silently limits itself to 52 weeks. Desktop Analytics
  keeps the page itself fixed and scrolls the overview, analysis navigation or
  selected analysis internally; at high interface zoom or short viewports users
  may need to scroll those regions rather than seeing every card or table row at
  once.
- **A dropdown scrolls only when its options cannot fit the window.** Event and
  settings menus always fit in columns. The merge destination lists every
  session, so a very large number of sessions can still scroll.
- **Custom dropdowns replace native menus.** The shared combobox/listbox supports
  keyboard selection, type-ahead, Escape/outside dismissal, viewport-aware
  positioning and focus restoration, and menus opened inside dialogs remain in
  the dialog's focus containment. Browser automation and axe scans do not replace
  a physical screen-reader, switch-control or touch validation pass. Native color
  inputs remain platform controls; Analytics custom dates use the themed range
  calendar.
- **Fingerprints have limits.** Render-time pending detection relies on immutable
  React state references; in-place mutations can leave the display stale.
  In-flight guards recompute content fingerprints, but 32-bit FNV-1a is not a
  collision-free equality proof.

## Competition sessions

- **Rounds are derived from solve fields.** There is no separate round entity,
  round history export, cutoff/combined-round simulation, or competition-day
  standings. Deleting all attempts removes the derived round; deleting one leaves
  an incomplete round that reports no average. If Undo restores an attempt after a
  replacement solve, the local round can temporarily exceed the format size; it
  is shown as contested and produces no result rather than dropping an attempt.
  The next sync moves the extra attempt to a deterministic review round so a
  completed round can stay scorable. A round with exactly the format size but a
  duplicated slot is also contested and unscored, including when it would
  otherwise appear complete.
- **The post-round summary is for the newest round only.** It opens once after
  the timer becomes idle and a previously observed open round completes. Reload,
  switching to a session, or returning to an older completed round does not
  reopen it, and a contested round never opens it. The round list remains
  available in the Statistics rail.
- **Formats are immutable and conversion is one-way.** There is no format editor,
  round reseeding, or practice-to-competition conversion, including through
  split. Changing the session event preserves round membership but does not
  revalidate it against a different puzzle's defaults.
- **Sync convergence favors flattening.** Competition kind, format and round
  fields ride the existing solve/session merge. If one snapshot has already
  converted a session to practice, that flattened shape wins over a stale
  competition copy; no new conflict kind is created. Two independent attempts in
  the same round slot are both retained: the earliest attempt keeps the slot and
  the other moves to a stable `contested:` round for review. A resolved contest
  survives later merges in either direction: a stale device's older assignment
  to the original slot cannot move the attempt back. If the winning attempt is
  deleted, the surviving attempt stays in its review round and the original
  round becomes incomplete rather than silently promoting the loser. A durable
  partial-split transfer also takes the destination snapshot's round slots, so a
  stale source or contested assignment cannot make the split round incomplete.
  Round IDs are random stable strings, so independent devices cannot create the
  same round by collision in normal use, but this is not a cryptographic
  guarantee.
- **Browser evidence is focused.** Chromium covers creation, inspected timing,
  reload, deletion/Undo, merge/split, conversion, contested display/scoring,
  Analytics filtering and an offline installed-app round. Live Drive, physical
  devices, multi-engine competition flows and large-history competition stop
  latency were not separately measured.

## Training

- **Local-first persistence inside the complete snapshot.** Training is mounted
  under the existing active-tab Web Lock and uses checked v1 reads/guarded
  writes in IndexedDB. Native JSON backups include the complete checked Training
  store when it exists, and restore it replace-only after confirmation. A
  complete Drive backup always includes Training, including an empty store.
  Export blocks rather than omitting Training while its store is unreadable, a
  save is pending, a continuity decision is unresolved or a visit is active.
  Existing `cubelab-training-*` files are not read or deleted. Local Training
  deletion records live in `cubelab:training-deletions:v1` and support Undo.
  They are not uploaded. The full **Reset All Site Data** action clears the
  local Training store along with other CubeLab-owned data, but does not delete
  remote backup files; ordinary solve/session resets leave Training untouched.
  Clearing browser storage loses Training. Native restore is blocked while
  Training has an active session, pending save or continuity decision. A valid
  backup can replace unreadable local Training bytes through the replacement
  journal; imported sessions are never resumed automatically. An exported
  session that ended with an undelivered report can reopen that report after
  restore through the existing Training rules, but its visit is not resumed.
- **Another device does not see Training until a backup is restored.** There is
  no merge, push delivery, or cross-file transaction. Restoring a selected
  backup replaces the whole local Training store after confirmation, including
  newer local attempts that were not in that file. Live Drive was not exercised.
- **Training publish and ledger recovery are conservative.** A local Training or
  ledger change during an upload aborts the stale publish and retries; it is not
  merged into the in-flight file. A malformed partial ledger blocks writes and
  preserves its bytes rather than repairing itself, and a persisted `syncing`
  status is normalized to pending or disabled on load. Unreadable or oversized
  remote Training snapshots are skipped with a warning and must be deleted
  individually; no automatic repair is claimed.
- **Failed writes cannot promise durability.** The exact candidate stays in
  memory, additional attempts are blocked, navigation retains a visible warning,
  and an unsaved-exit prompt is requested until retry succeeds. Browsers can
  suppress exit prompts, and crashes/forced termination can still discard an
  unsaved candidate. No corrupt bytes or changed external snapshot is overwritten.
- **Deletion compensation can share a storage failure.** If a Training store
  write and the compensating tombstone write fail together, the two stores can
  disagree until a retry succeeds or the page is reloaded. Deletion retries are
  preserved, but restoring an attempt or preset after a double failure is not
  guaranteed if the page is abandoned before recovery.
- **Portable backup limits.** Native backups stay readable or compact JSON up to
  10 MB and otherwise use checked gzip with a 16 MB encoded and 64 MB decoded
  cap. Files above those bounds, corrupt/truncated gzip,
  invalid UTF-8 and invalid backup or Training records are rejected before
  mutation. Older CubeLab builds cannot read `.json.gz`; restore them with a
  current build. Drive snapshots and csTimer imports keep their separate 10 MB
  cap and never include Training.
- **Deletion Undo is temporary.** Training offers Undo for the latest saved
  attempt deletion through the same six-second notification used by Timer.
  A reload, dismissal, or replacement notification can end that opportunity.
  Preset deletion offers Undo inside the case dialog; closing that dialog ends
  the opportunity. Held deletion of an archived session writes the visit and
  attempt tombstones in one ledger write and is permanent.
- **Recognition timing splits are estimates.** An estimate needs the attempt's
  captured calibration, a saved algorithm identity and enough matching
  Execution history in the session's saved window. Reports show coverage and
  leave unavailable values blank. Legacy visits without a saved comparison
  policy retain their measured results.
- **Algorithm revision tracking is retired.** Every loaded attempt is rewritten
  to case-only: custom algorithms, preferred revisions, `algorithmTracking` flags
  and attribution are removed at local load, native backup import, Drive adoption
  and Training sync. Timing, setups, visits, calibrations and case statistics are
  preserved. The feature is intentionally absent rather than greyed out and may
  be reintroduced later.
- **Browser continuity has limits.** Named sessions offer an explicit
  resume/end choice after reload or ambiguous reopening. Browser lifecycle
  events do not reliably establish site closure. When ending a recovered
  session without a reliable close time, CubeLab uses the last saved activity.
  The required report and its destination survive reload after a successful
  end write. A previously saved report remains available in Practice history.
  A pre-named-session legacy visit is end-only: CubeLab offers **End visit**
  rather than reopening it as interactive named practice.
- **Persisted verification is metadata.** Loading validates structure/history,
  not physical execution. Runtime built-in and user algorithms and every new setup
  are mathematically reverified. Success is manually reported by stopping; DNF can
  be corrected afterwards. Calibration drafts commit only after seven accepted
  positive repetitions; refreshing a partial calibration discards its draft and
  preserves the previous committed median.
- **Recognition and result visibility.** Upcoming names/diagrams/algorithms stay
  out of the rendered recognition UI. Retrying a revealed known case explicitly
  switches to execution. The fixed physical precursor cannot prevent an expert
  inferring its target from the setup itself. No smart-cube observation is made.
- **Comparisons and large histories.** Visit improvement requires eligible
  successes for matching cases or algorithm revisions in the latest visit and
  its saved baseline. Improvement compares against the full category history,
  while displayed attempt counts and listed statistics remain session-scoped.
  Missing estimates and empty trim windows show a dash.
  The Attempts list windows histories above 200 rows, with Show all available
  for browser search and sequential navigation. Best rolling averages scan
  category history when attempts change. The isolated 8,000-attempt production
  profile measured several hundred milliseconds before the stopped frame,
  including synchronous validation and serialization. It used a memory-backed
  key for the 8.1 MB fixture. Device quota and a pre-redesign timing baseline
  remain unverified. [Profile data](docs/training/ui-redesign/performance.json)
- **Responsive input.** Detailed statistics tables scroll horizontally on
  narrow screens. Physical-device and screen-reader validation remains open.
  The default Last Result docks below the clock in constrained layouts. A
  deliberately positioned floating desktop panel can still cover digits.
- **Built-in defaults and provenance.** All 57 OLL and 21 PLL cases have a
  verified default, available without user entry. The 37 additional PLL variants
  are not included. Defaults are read-only. Algorithm revision tracking is
  temporarily retired, so custom algorithm storage is not part of the current
  workflow. The owner removed CubeLab's internal bundling restriction,
  but no explicit third-party redistribution permission was established. The
  catalog contains only the 78 owner-approved short functional move sequences,
  independently normalized/verified and assembled with source provenance, not a
  copied compilation or artwork. Written permission or legal review remains
  advisable before broader redistribution. See
  [Training memory E13](docs/training/PROJECT_MEMORY.md#e13-built-in-default-ollpll-catalog--2026-11-10).
- **F2L, VLS, COLL, ZBLL and 1LLL.** The algorithms come from CubeLab's own search, so they
  are short but not chosen for finger tricks and may differ from published ones.
  They are stored for checking setups and are not shown. F2L and COLL use the
  common public case numbers. VLS uses the public family names and CubeLab's own
  numbers inside each family. ZBLL and 1LLL have no shared numbering, so their numbers
  are CubeLab's own. 1LLL families follow the starting OLL, or PLL when the last
  layer is already oriented. Each case is practiced from one angle, F2L and VLS only in the
  front-right slot. F2L uses eight last layers per case. Each session of all 472 ZBLL
  cases adds about 125 KB to the local database, and saving slows as such sessions
  build up: about three times the time of OLL sessions after 100 of them. One
  family at a time stays close to OLL. A session of all 3915 1LLL cases is larger
  still. **Edit cases** for 1LLL opens on one family so the dialog does not draw
  every diagram at once. After a session, calibration or preset of a
  new set is saved, builds from before this feature cannot open any local CubeLab
  data, the Timer included, or a backup of it. The data stays intact. A tab still
  running such a build cannot save until it is reloaded.
- **Cross practice.** Only the cross is timed, by you: CubeLab cannot check that it was
  solved. The shortest cross counts a half turn as one move and is not chosen for how easy
  it is to turn. It is worked out again when shown, not stored. After a cross session is
  saved, builds without cross practice cannot open any local CubeLab data or a backup of
  it, as with the sets above.
- **Goals and the daily mix.** Each event and average has one goal, and one goal at a time is in
  the top bar. Goals for the same event count the same solves, and each has its own
  minutes, so their amounts are not added up. A goal's average spans sessions, so it can differ from the Timer's. Weak cases come from OLL and PLL only, by the latest
  20 attempts of each case. The mix is not stored: deleting old attempts, or changing
  starred cases or the Hub's cases, can change today's. An older build refuses a complete
  Google Drive backup made after this update, and drops the goals from a native backup.

## Onboarding

- **Onboarding is new in this build.** Its first-run detection deliberately uses
  stored settings, sync identity and Drive metadata as evidence of an existing
  browser. A browser with only an untouched placeholder is treated as new. This
  protects existing users from an unexpected setup screen but cannot distinguish
  a deliberately cleared settings record from a genuinely new browser.
- **Live Google OAuth is not part of routine verification.** Browser automation
  uses the existing mock Drive transport. Popup blocking, account switching,
  cancellation, real redirects and provider outages were exercised through mocked
  states and error paths, not a live Google account. The existing app-data scope
  does not request account email or profile scopes. An opaque Drive permission
  ID is checked through Drive about.get and kept locally to bind reconnection
  to the original account. The short-lived token is cached in tab-only sessionStorage to survive reloads,
  then verified against that account. No long-lived refresh token is used, so
  Google must be asked again about every hour and in every new tab. CubeLab opens
  Google's window by itself only just after a page load or reload, and browsers block it until pop-ups are allowed for
  the site, and Google may ask which account to use. An automatic backup that is due while signed
  out waits for the sign-in. The sign-in tests use a stand-in for Google's script, and
  whether Google returns a checksum for these files was not checked live; without
  one, each upload is downloaded again. Script access to sessionStorage is an
  additional XSS exposure compared with memory-only authorization.
- **Returning-user setup can restore one complete backup.** An explicit new
  Google connection in Settings or returning-user setup offers existing
  `cubelab-full-backup-*` files in a popup, newest selected by default. Users
  can restore later while remaining connected. Nothing is restored until
  **Restore backup** in the popup is clicked for a specific file. Failed or
  empty listings do not open an offer, and normal refreshes do not repeat it.
  Older merge snapshots are not adopted. Start Fresh and csTimer setup
  only show a restore confirmation when you select a backup to restore.
- **Only the Draw Scramble 2D/3D choice is device-local onboarding configuration.**
  Tool-panel visibility and geometry remain local persisted UI state but are not
  requested during setup. Other global and session preferences are synchronized.
- **Completion summaries use current local counts.** They are not a historical
  audit. A reload during the completion summary opens the timer directly because
  the completed decision is already durable. The summary advances after about two
  seconds and also offers **Skip to timer**.
- **The full site reset is bounded by browser storage APIs.** It removes only
  CubeLab-prefixed localStorage/sessionStorage keys, CubeLab-named IndexedDB
  databases, CubeLab/scoped Workbox caches, this application's exact `sw.js`
  registration and readable CubeLab-prefixed cookies. Browser-managed HTTP cache
  entries and cookies set by Google Identity Services are not fully erasable by
  page JavaScript; locally held Google authorization is revoked/cleared and the
  transport is blocked for the rest of the document. A reset whose IndexedDB
  deletion stays blocked reports a partial failure and must be retried after the
  holding tab or connection closes. The cross-tab reset broadcast is understood
  only by this build, so refresh or close older CubeLab tabs before resetting.
  Google Drive files are never deleted, replaced, or emptied by this action, and
  reconnecting requires an explicit new authorization.

## Synchronization and recovery

- **Multi-tab preview.** Web Locks coordinate current tabs in one origin and
  browser profile. Refresh clients after upgrades. A suspended tab catches up
  when resumed. A stale structural edit may require retrying. Reloading after
  replacement discards unsaved form drafts. The existing Training v1 model
  permits one open practice visit. Concurrent distinct named visits do not
  become separate active visits. Cross-tab refresh currently validates a
  complete generation when the cached revision falls behind. Check performance
  on large histories before production. The deletion and recovery journals
  are separate from the IndexedDB transaction.

- **Drive convergence is eventual.** Each device must merge again to see another
  device's newest snapshot. Unique immutable files prevent overwriting a writer's
  snapshot; they do not provide ordering, push delivery, read-after-write
  guarantees or a transaction across files. Web Locks serialize same-origin
  writes only. ETag/`If-Match` protects the legacy mutable file only.
- **Review is not consensus.** Different approval sets can yield different
  results until exchanged. A newer local approval can hide an older independent
  cloud approval in a multi-remote disagreement. Redirect merging is deterministic
  but an applied redirect cannot be automatically undone.
- **Duplicate names require user action.** Same-named sessions are never merged
  automatically. Dismissing a warning leaves the collision unresolved until the
  user reopens the Drive review action.
- **Merge and split operations are not undoable.** Whole-session merges use
  redirect records and partial splits use durable solve-ownership records; both
  converge eventually with other devices. CubeLab does not offer Undo because
  reversing an already-published redirect or transfer safely would require a
  separate conflict/approval design. Use a backup before reorganizing data.
  Simultaneous splits of the same solve use the newest transfer record with a
  deterministic device/ID tiebreak, so one destination may remain empty; solve
  fields and identities are still preserved rather than duplicated or discarded.
- **Split ownership depends on current clients.** Older clients do not
  understand partial-split transfer records. Keep every syncing browser on a
  current build; an older client can publish a stale source copy, which a current
  device will place back in the recorded destination on its next merge.
- **Cleanup is best effort.** Listing can lag uploads; independent deletes can
  partially succeed. Automatic cleanup runs after merge/publication, preserves
  each group's newest snapshot and can prune superseded device groups. Manual
  cleanup is own-device only. Legacy ownership falls back to sanitized filenames;
  unusually renamed files may group separately. No server-side cleanup job exists.
- **Legacy deletions remain ambiguous.** Tombstones without `knownSolveIds` use
  wall-clock comparison for clearly newer solves and explicit review for the
  ambiguous set. A user can choose incorrectly; older clients may not understand
  recovery review or durable `restoredAt` revocations. Keep sharing clients current.
- **Resolution history is local and bounded.** It retains 50 entries, is neither
  synced nor exported, and is lost if sync storage is cleared. Undo requires the
  exact decision to remain current; redirect merges, completed legacy recovery
  and superseded decisions are not automatically reversible.
- **A changed source event can block a durable merge redirect.** If an offline
  device changes the puzzle event of a session that another device already merged
  away, applying that redirect fails closed because the destination and source
  events differ. Synchronization retries until the event is reverted, a native
  import clears redirects, or the device is reset. No solves are silently
  discarded by that failure, but there is no in-app redirect repair action.
- **Prepared-replacement edits are only partly buffered.** New solves, comments
  and penalties on those solved attempts can be replayed from the completion
  buffer, and destructive solve/session actions are blocked. Renaming a session,
  changing its event or preferences, reordering sessions, and similar structural
  edits can still appear in memory during a prepared replacement without a
  durable write; the normal storage warning may be the only signal.
- **Exit sync is best effort.** A browser may terminate OAuth/network work on
  close despite lifecycle requests. Local storage remains the durability boundary.
- **Local deletion records are not a cloud ledger.** Solve and session Undo
  uses `cubelab:local-deletions:v1`. If that record cannot be written, CubeLab
  blocks the deletion instead of hiding the solve. If the IndexedDB collection
  cannot be written after the deletion record is saved, the revocation is kept
  so the solve stays visible. Restoring a Drive backup does not replay those
  local records onto another device.
- **A partial Undo uses a local recovery journal.** Undo first saves a durable
  local record containing the solve, its session and its position, then records
  the revocation and restores the collection. If the collection write fails, the
  journal survives reload and is applied before synchronization; sync stays
  paused while it remains pending. Recovery retries only on mount, storage-health
  changes, timer-idle transitions or explicit sync. The journal is local-only, is
  not included in remote envelopes, and is not an atomic transaction across the
  two storage keys. A journal whose original deletion is still active is treated
  as an Undo interrupted before its commit point: it aborts conservatively and
  the solve stays deleted. Once revocation is committed, recovery completes.
  A causally later deliberate deletion supersedes the journal, while older
  records without original-deletion metadata also use the conservative abort.
  If the recorded session was deleted or its event changed, recovery uses a
  labelled same-event recovery session instead of mixing events. Native and
  manual backups include that materialized solve, but clearing this browser's
  local recovery/sync storage can still discard the only pending copy.
- **MISC replaces custom events.** Unknown or `custom:` event IDs normalize to
  `misc` at every ingress, and stored custom definitions are dropped. An older
  client can still publish `custom:` IDs; a current client folds them into MISC.
  Keep every syncing browser on a current build for consistent labels.
- **FM and MBLD record times only.** CubeLab has no move count for FM and no
  solved/attempted points for MBLD, so their statistics rank by time. A generated
  MBLD attempt always has five cubes; enter a scramble by hand for other counts.
- **Inspection is not turned off for blindfolded events.** Turn it off in the
  session's settings when it is on globally.
- **Practice scrambles** use one generator per event. Alternate csTimer
  notation and random-state options are not selectable. The variable cube
  size is tab-local, starts at 12 on reload and shares statistics across
  sizes. Only the generated moves retain the size. Imported N×N scrambles
  without it cannot be drawn reliably. Practice events have limited diagram
  support. Relays save one total time without splits.
- **Older builds do not know newer events** (including the 45 practice events).
  They show those sessions as MISC and may save them that way, and they reject a
  complete Drive backup that contains such solves. Times and scrambles are kept. Reload every open tab after
  updating, and restore such backups only with a current build.
- **Older builds do not know unofficial sessions.** They drop the mark when they
  save, which returns the solves to Analytics, and they reject a complete Drive
  backup that contains one. Solves are not affected. Reload every open tab after
  updating.
- **Unofficial applies to Analytics only.** The Timer's statistics and the
  all-time PB messages in the logo still count unofficial sessions, and so do PB
  cards.
- **PB cards trust the recorded dates.** Earlier results in other sessions are found
  by date, so a wrong device clock or an import without dates can change which old
  results count as personal bests. Results without a date count as earlier.
- **A PB card shows a 2D net only for a first result**, and only where Draw Scramble has
  one. Every other card has the staircase in its place, with the scramble as text. The text
  of a very large N×N scramble is cut short.
- **The staircase of a PB card starts after the first few results.** Results far slower than
  those are left out above it, so that the newer steps stay visible.
- **A PB celebration is placed once.** In the csTimer layout its stickers leave the
  scramble and the panels free where those are when it starts. If the timer changes size in the
  next 2 seconds, such as when a phone turns, they can end up behind them. It only follows a solve that
  you just finished on the Timer, not one from an import, another tab or a corrected
  penalty. An older build refuses a complete Google Drive backup made after this update.
- **Session order is last-writer-wins, not review-gated.** Concurrent reorders
  converge deterministically and never remove sessions, but the losing order is
  not surfaced as a manual conflict. Equal-timestamp ties use editor-ID and
  serialized-ID order, so an unusual mix of both orders can result until a user
  reorders again. Reordering lives inside the session selector and supports
  pointer drag handles and arrow-key reordering on the handle; separate Up/Down
  buttons are retired.
- **Delete all sessions preserves recovery semantics.** Session and solve
  tombstones prevent every solve known to the deleting device from returning.
  A solve created only on another offline device and never merged can still
  arrive later and is recovered into a clearly labelled recovered session, as
  with the existing solve reset. Google Drive snapshots are not deleted.
- **A full reset only tombstones solves this device knows about.** A solve created
  solely on another offline device and never merged can arrive later. The
  reset-triggered publication skips snapshot cleanup so existing historical
  snapshots are not pruned by that operation; later routine synchronization still
  follows the configured retention policy. Keep devices synchronized when a
  cross-device wipe is required.

## Import and supported scope

- **Failed startup reads never authorize an empty autosave.** Startup validates
  current sessions (or legacy history only when the current key is absent) and
  passes that checked snapshot to the editable hooks. Failed reads, malformed or
  unsupported records and unrepresentable stored dates keep the app behind the
  recovery screen with the original bytes intact. Retry handles recovered
  storage access; it does not automatically repair malformed records. A damaged
  record still requires correction or recovery from a valid backup before the
  editable app can open. The gate deliberately does not expose import/editing
  hooks over an unvalidated collection. Missing storage retains memory-only
  behavior. Completion-buffer replay uses the same checked read.
- **Native dates must be representable.** Provided session/solve creation or
  update timestamps outside JavaScript Date's range reject a native file or
  downloaded backup before mutation. History rows have a defensive Unknown date
  display, but this is not a policy of silently dropping invalid stored solves.

- Native CubeLab JSON imports replace local data after confirmation; csTimer
  imports add sessions and retain existing settings. Neither implements a general
  local-file merge by solve ID. Uncompressed imports remain capped at 10 MB;
  native files above the compact 10 MB form use checked gzip with 16 MB encoded
  and 64 MB decoded limits. Legacy `.json` backups remain readable, and a native
  file without a Training section leaves local Training untouched. Solve Drive
  uploads (manual and automatic) apply the unchanged 10 MB check and never include
  Training; Training uses its separate 16 MB file family. Onboarding's additive
  import remains sessions-only and ignores a Training section. A collection that
  cannot fit the relevant cap has no
  full-backup path until it is reduced; solves, settings and Training records are
  never silently omitted.
- **Replacement recovery uses separate local-storage keys, not a transaction.**
  Since 2026-12-28, native import, additive csTimer import and Drive restore
  stage a new IndexedDB generation and switch to it in one transaction. They no
  longer copy the previous data into localStorage, which failed near 24,000
  solves. The journal remains for startup upgrades, for a browser without the
  database, and to recover one left by an earlier build. A replacement needs
  room for both copies until it finishes. A prepared journal is rolled back at startup
  only while this tab owns the same origin-wide Web Lock used by the writer; a
  browser without Web Locks keeps the editable app closed rather than guessing
  that the other writer is dead. A committed journal only needs journal cleanup
  and can open normally. Rollback skips a key whose failed write already left the
  captured bytes in place, so a still-failing quota does not falsely report an
  incomplete rollback. Failed prepared rollback/cleanup, or a malformed or
  unreadable record, keeps the editable application closed behind an explicit
  retry state; no session hooks, autosave, timing controls or imports run in that
  state. A cross-tab replacement committed during a solve is deferred until idle,
  then reconciled by stable solve ID so the completion keeps its original
  session/event/scramble. Replay never appends an event-incompatible solve to the
  replacement owner; a removed or reclassified owner is recovered into a labelled
  same-event session, with active solve tombstones preventing resurrection.
  Solves accepted while a candidate is still staged use a local-only completion
  buffer, which is applied before hooks mount on reload. New buffers write one
  local key per solve so competing appends are not overwritten, and cleanup
  acknowledges only solves that are durable in the same or a later version; the older single-record buffer
  remains readable and its cleanup is still a read/check/write sequence. The
  journal and completion buffer are local-only and are not part of remote
  envelopes, and the separate keys are not a cross-key transaction. Clearing this
  browser’s local recovery/sync storage can discard the only pending copy.
  Cross-tab followers ignore a prepared replacement, but this remains eventual
  coordination rather than an atomic multi-tab commit.
- **An oversized unchanged sync payload remains blocked.** Automatic triggers
  skip the same known-oversized local fingerprint instead of repeatedly
  downloading and rejecting it. Editing the collection, resetting sync state,
  or using **Sync now** retries. Reducing the data or exporting after it fits the
  10 MB limit is the recovery path.
- **Solve Drive snapshots never include Training.** The 10 MB solve Drive cap,
  solve wire format, solve filenames, solve merge rules and solve restore behavior
  are unchanged. Training has a separate file family and independent sync state;
  Training cleanup cannot select solve files and solve cleanup cannot select
  Training files. A compressed native backup is a local file, not a Drive
  snapshot. See the Training limitations for its merge, tombstone, conflict and
  retention boundaries.
- Invalid rows, durations, or provided dates in csTimer sessions that contain
  solves reject the file before preview. Valid session metadata that omits
  `opt.scrType` uses csTimer’s `333` default; explicitly supplied unsupported
  identifiers import into MISC, and missing or malformed metadata is imported as
  unavailable rather than converted to 3×3. Empty sessions are
  imported, with import time as the fallback when their dates are missing or
  unusable. Missing solve dates retain the established
  session-date/current-time fallback.
- **Legacy csTimer corrections depend on saved puzzle types.** Startup can
  reclassify a MISC practice session when all solves carry the same explicit
  supported csTimer type and no event was manually changed. FTO accepts both
  `ftoso` and `fto` together, including older records missing only the source
  flag. Missing puzzle types, conflicting puzzles or local solves require manual
  reassignment in Session settings. Confirming a change moves the entire
  session. CubeLab never guesses the puzzle from times or scramble text.
- **MISC has no scramble generator or 3D/2D visualization.** It shows a neutral
  placeholder when no scramble is stored. Imported csTimer solves and migrated
  custom-event solves keep their original scramble text. Solve duration is never
  used to infer an event.

## Bluetooth timers

- **Tested hardware.** Only a GAN Halo (which calls itself `GAN-STA90`) on Chrome 159 for
  Linux has been used. The GAN Smart Timer uses the same messages but has not
  been tried. The QiYi timer is not supported: its messages are not published.
- **Browsers.** Firefox, Safari and ordinary iPhone and iPad browsers have no Web
  Bluetooth. Chrome on Linux needs an experimental setting.
- **A time can be missed.** If a solve ends while the timer is out of reach,
  CubeLab does not get its time later. The solve stays open until it is discarded,
  the timer is reset or the next solve starts, and is then not saved.
- **No phases.** The timer only sends a start and a stop, so phased sessions are
  timed with the keyboard or touch.
- **No automatic connection.** Browsers require choosing the timer again after
  each page load.

## Local multiplayer

- **Real dual hardware is not yet verified on physical devices.** All 16 ordered
  input combinations pass automated Chromium simulation, but physical hardware
  validation (dual GAN BLE links, dual USB audio StackMat G4/G5 capture, mixed
  hardware rounds, keyboard rollover on physical keyboards, and 20-round reverse
  order matrices) has not been executed yet. Only a single GAN Halo has been
  tested on real Linux hardware previously.
- **Dual Web Bluetooth varies by OS and adapter.** Some host Bluetooth stacks
  drop or stall simultaneous BLE notification links; CubeLab enforces separate
  chooser actions and rejects duplicate `BluetoothDevice.id` values, and offers
  an explicit **Use manual instead** fallback per seat. Firefox, Safari and
  ordinary iPhone/iPad browsers still lack Web Bluetooth.
- **Wired StackMat requires two independent audio inputs.** Passive splitters
  combine or mirror signals and cannot separate two timers; setup runs a
  waveform-correlation isolation check and blocks mirrored pairs. Use two USB
  audio adapters with mic/line inputs and compatible G4/G5 data cables (with
  headset breakout where needed). Microphone permission is requested only from
  setup on HTTPS or `localhost`, processed silently via `/stackmat-worklet.js`
  with zero speaker monitoring or audio storage, and released on exit.
  Real G4/G5 hardware traces (cable polarity, adapter AGC/filtering, sample-rate
  jitter) remain unverified.
- **Browser-reserved keys and keyboard rollover.** OS/browser-reserved shortcuts
  and matrix-limited laptop keyboards may drop simultaneous key combinations
  (for example stopping while the opponent holds Ctrl). Setup provides a live
  rehearsal map and rebinding for any supported printable key or either Ctrl.
- **Persistence and downgrade compatibility.** Local match history bumps
  IndexedDB `cubelab` to **v2** (`matches` store), Settings to **v43**
  (`multiplayerStartKeys`), Native Backup to **v2**, and Complete Drive Backup
  to **v2** (`sessions` **v11** and `Training` **v1** are unchanged). Older v1
  readers fail closed with `VersionError` rather than dropping match history.
  Older v1 backup snapshots remain readable and import with `0` matches on a
  confirmed full replacement. Downgrading to an older build requires an
  explicit native export and cannot preserve v2 match history in a v1 reader.

## Tools and appearance

- **Typed solve entry records what is typed.** With **Add solves by** set to
  **Typing**, a time is not measured, has no inspection, and is saved with the
  scramble on screen whether or not that scramble was solved. Seconds and
  minutes are added up without a 59 limit, as in csTimer, and results are
  limited to under 24 hours. Times waiting for a scramble exist only on the
  page: a reload, a second Escape or a session or event change drops them
  before they are recorded. The mode applies to the Timer view only and is one
  global setting, not a per-session one. Tool panels can cover the text box. The box is wider than the digits it
  replaces, so in the csTimer layout its left edge goes under Times in windows
  narrower than about 1000 px or when Times is widened. Verified in Chromium and
  Firefox; WebKit and on-screen phone keyboards were not exercised.
- **Confirm Time, Add Comment and Add Tags only edit the latest solve.** Older
  solves, copying and deletion use the solve history action menu. Typing goes to
  Add Comment's box while that tool is open, except Space and any key within half a second of a stop, so
  a stray letter struck just before Space can put Space in the comment. Confirm Time does not show phase times, and CubeLab does not store
  reconstructions, so those csTimer fields are not available. Changes use the
  normal solve persistence path.
- **Alg Helper needs room above the time.** In a very low window, such as a phone held
  sideways, its panel covers part of the time until it is moved. During a full-screen solve a
  long list gets smaller letters, down to 12 px; what still does not fit is cut off at the
  bottom. It is on the Timer page only, not in Training. A new session made by splitting
  starts empty, and merging sessions joins their texts up to 5,000 characters. An older
  CubeLab version drops the texts from sessions it saves and refuses a complete backup with them.
- **Comment edits require a durable write.** A quota failure or a pending
  replacement keeps the typed draft and editor available with failure feedback.
  Comments save after a 500 ms pause in typing and when the editor closes. If the
  save made while closing fails, a notification says so and the draft is lost.
  Reloading or closing the tab within that pause can lose the last characters;
  the completion buffer is only for newly timed solves, so an unrelated buffered
  solve is never reported as saving a comment.
- **Tags are added one solve at a time.** There is no way yet to tag many solves at
  once, tag every new solve, or rename a tag everywhere. A solve holds up to 10 tags.
  Closing the editor saves what was typed, as with a comment. csTimer has no tags to
  import.
- **An older CubeLab version loses tags.** It drops them from solves it saves, and it
  rejects a complete Drive backup that contains them. Everything else stays. Reload
  every open tab after updating, and export a backup before going back to an older
  version.
- **A scramble seed belongs to one seed version.** cubing.js does not promise the
  same scrambles after an update, so CubeLab raises the version when any saved
  scramble changes and refuses older codes. A bare word carries no version: two
  people who type `friday` on different versions each see a different code in the
  scramble bar, but nothing can warn them. Seeded scrambles can be looked up in
  advance by anyone who knows the seed, and saved solves do not record it.
  Stopping a seed or changing its number needs the **Seeded Scrambles** tool.
- **3×3 FM scrambles are ordinary random-state 3×3 scrambles with `R' U' F` at both
  ends.** CubeLab discards a scramble whose first or last move would merge with those
  moves. That skips some cube positions, so FM positions are not exactly equally
  likely. The cubing.js FM search does not have this limit, but it could take longer
  than the 20-second deadline.
- **Scramble workers are serialized, timed, and released per request.**
  `cubing.js` has no public terminate or replacement call for its cached search
  worker. CubeLab therefore serializes scramble generation, gives every active
  request a finite 20-second deadline (queued
  requests start their deadline only when active), and cancels queued or running
  requests through their own signal. Each request is a disposable generation
  for worker ownership: construction during the request's entry into
  `cubing.js` belongs to it, while late construction from an abandoned request
  is terminated instead of joining its successor. Recovery uses the synchronous
  `import.meta.resolve` path with the emitted worker chunk URL and disables
  `cubing.js`'s asynchronous legacy fallbacks while worker ownership is guarded;
  normal generation keeps `cubing.js`'s cached/esbuild loading path. A replacement
  worker's explicit script-load failure therefore rejects promptly with its
  primary error instead of waiting for another deadline. After a timeout,
  Retry uses `cubing.js`'s supported "force a new worker" debug path for the rest
  of the session. Temporary recovery workers are explicitly terminated when
  that request settles, fails, is cancelled or times out. Cancelling an active
  ordinary request also releases its cached worker and moves later requests to
  the fresh-worker path, so an abandoned request cannot delay them behind the
  same transport. Completing or cancelling one request cannot terminate another
  request's worker. Repeated failures expose **Reload to recover**. The original
  stalled worker is released at timeout, its late result is ignored, and a usable
  scramble stays on screen. The reload action is disabled during an active solve
  or while local data has not been saved.
- **The background picture stays on one device.** It is not in any backup and does
  not appear in another open tab until that tab reloads. A strong picture can make
  the timer's text hard to read; lower **Picture strength** then. Analytics, the
  Training Hub and panels stay plain.
- **Custom colors are user-supplied.** The color pickers accept six-digit hex
  values; CubeLab does not audit contrast for arbitrary custom combinations.
  Hold-to-preview shows the timer states, but low-contrast color choices remain
  the user's responsibility.
- **The Cross Solver handles one 3×3 scramble at a time.** It does not solve
  multi-blind or relay scrambles. A solution has the fewest moves, counting a half
  turn as one, but is not chosen for easy finger tricks, and other solutions of the
  same length are not listed.
- **Memo Check and Letter Pairs trace, they do not watch a solve.** They say whether
  the letters solve the scramble with your buffers, not whether you executed them.
  "Shortest" means fewest letters: algorithm-friendly orders, floating buffers and
  two-twist or two-flip algorithms are not considered. The suggested big-cube buffers
  are common choices, so check them against your own method. Wing letters follow the
  Speffz wiki, where A is UBl; some people put A on UBr and must change the letters.
  Typed memos are not saved with a solve, and practice results are in no backup.
- **A pasted list of scrambles is not saved.** Reloading the page or changing the
  event ends it. Scrambles are not checked against the event, so a heading in the
  pasted text becomes a scramble. Skip it with **Next scramble**.
- **Phases cannot be changed after a session is created**, and phase times cannot be
  edited. Phased sessions merge only with the same number of phases. A solve that
  missed a press must be deleted or marked DNF.
- **Solve breakdown only knows your own solves.** It does not compare steps with other
  cubers. The step with the most to gain is often the longest one, and easy or skipped
  last-layer cases count toward your fastest quarter. Sessions with other step names,
  such as csTimer's "Phase 1", are listed apart; merge them into a session with the
  names you want to join them.
- **An older CubeLab version loses phases.** It shows a phased session as practice
  and drops the phase times from records it saves. The solves and their total
  times stay. Export a backup before going back to an older version.
- **The interface language covers a small set of labels.** Settings → Appearance
  → Language offers the csTimer languages and follows the browser by default.
  The header tabs use that language. Other screens, dialogs and settings stay in
  English. Arabic, Persian and Hebrew set the page direction to right to left.
- **Spoken inspection calls are in English only.** They are two short synthetic
  recordings.
- **Metronome timing depends on the browser's audio clock.** Clicks and time
  cues are Web Audio oscillators queued a little ahead of time. Output latency
  of the device (Bluetooth audio in particular) delays what is heard and is not
  compensated. A background tab throttles the scheduler, so clicks can be
  skipped there; missed clicks are dropped, not played late. A browser that
  never starts its audio context shows a running metronome with no beats.
  Time cues were verified by their scheduled times in Chromium, not by
  listening on a device; Firefox and WebKit were not exercised.
- **The Metronome's cue list can exceed a very short timer area.** The tool
  body never scrolls, but the list of every cue time opens over the panel and
  grows with the number of times. With the full 20 times in a timer area
  shorter than the list, its lower edge is clipped by the timer area.
- **Metronome settings are device-local.** They are not in any backup and do
  not follow a restore to another browser.

## Legal and public deployment

- **The legal pages are owner-review drafts.** They describe the implementation
  as verified from source, but they are not a substitute for legal advice and
  have not been reviewed by a lawyer. The operator, contact, Ontario governing
  law, 13+ eligibility and no-public-licence statements need the owner’s
  confirmation before release.
- **No live Vercel or Google verification was performed.** The extensionless
  `/privacy` and `/terms` URLs return the correct static pages in a local
  production preview; Vercel’s clean-URL behavior still depends on the deployed
  `vercel.json` and was not exercised against the live domain. Live deployment,
  Google Search Console domain ownership, OAuth branding review and the
  production consent screen remain owner actions. See
  [README.md](README.md#public-legal-pages).
- **Google brand review can change.** The current `drive.appdata` scope is
  documented by Google as non-sensitive, but branding/logo review is still
  required for an external production app. Google’s policies and console labels
  can change; recheck them before publishing.

## External validation and build tooling

- **Live Drive evidence is dated.** The October 28 harness used independent
  transports in one process, not two physical browsers/machines. It exercised
  immutable concurrency, convergence, legacy conditional writes and cleanup.
  The latest repair suite used mock Drive; no new live-provider claim follows.
- **OAuth publishing is owner-dependent.** The last record reported Testing under
  another owner account. Repository code cannot establish today's console state;
  production branding and non-test sign-in need owner action and verification.
- **Hardware/accessibility coverage is partial.** Browser automation and axe scans
  do not replace physical mobile/trackpad or assistive-technology testing.
  Checked-in offline coverage is scoped to the supported Chromium project; the
  final audit also passed the manually unskipped offline case in WebKit. Non-cube
  player checks establish puzzle IDs/initialization, not every rendered pixel.
  README describes existing engine-specific skips.
- **Hold-to-confirm needs a real press.** Destructive confirmations run only from
  a held pointer, touch or Space/Enter. A screen reader's browse-mode or
  virtual-cursor activation sends a plain click, which never confirms; switch to
  focus/forms mode (or the reader's pass-through gesture, such as VoiceOver's
  double-tap and hold) and hold Space or Enter. Not tested with a physical
  screen reader or touch device; Chromium automation covers mouse and keyboard.
- **Arch browser coverage is focused, not a full official matrix.** Playwright
  reports Arch as unsupported and uses Ubuntu 24.04 fallback builds. The
  2026-11-21 final audit ran the full WebKit suite in an isolated Ubuntu 24.04
  userland (`bwrap`) with the official Playwright dependency set: 258 passed, 8
  pre-existing layout/accessibility failures reproduced on base `3dd5aea`, one
  load-sensitive Training sync case that passed alone and at two workers, and 5
  deliberate skips.
  Chromium passed 272/272. Firefox passed 252 with the same 15 pre-existing
  layout/touch failures reproduced on the base commit. No host-validation bypass
  or production code workaround is used. `npm run test:e2e` and `npm run check`
  select all three projects by default; use focused `--project=...` commands.
  The 2026-12-28 full run and its corrections are in STATUS.md.
  This is not official Playwright support for Arch or a full three-engine
  physical-device matrix.
- **Build advisory needs rechecking before action.** The October 30 record found
  `GHSA-gcqx-w48m-w2h4` through `vite-plugin-pwa → workbox-build →
  @rollup/plugin-node-resolve → deepmerge@4.3.1`. It concerned build tooling;
  the proposed forced downgrade broke the offline pipeline. This is a dated
  dependency observation, not a current upstream-status claim. Recheck before
  selecting a compatible fix; do not force-install a breaking downgrade.
- **Development dependency advisories remain.** The 2026-11-18 `npm ci` audit
  reported four development-only moderate advisories and zero production
  advisories. The existing lockfile was used and no dependency version changed
  in the environment audit. Recheck the advisories before choosing a compatible
  update.
