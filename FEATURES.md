# CubeLab feature and behavior inventory

Source audit: **2026-11-21**, application baseline **`b77f7a0`** plus the
uncommitted 2026-11-20 Training backup/sync and 2026-11-21 UI/MISC/tools changes.
The inventory was originally compiled on 2026-11-04; this revision checks it
against the current source and updates the documented schema, defaults, MISC
migration, backup and Drive boundaries. It describes
implemented features, not proposed future work. It includes visible controls,
settings defaults, persistence scope, interaction rules, and data behavior.
The source links identify the owning implementation; this inventory is not a
claim that every combination has been manually tested. See [STATUS.md](STATUS.md)
for dated verification, [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) for limits,
and [docs/development/ARCH_LINUX.md](docs/development/ARCH_LINUX.md) for the
verified local development environment.

## Contents

- [Application and navigation](#application-and-navigation)
- [Training](#training)
- [First-run onboarding](#first-run-onboarding)
- [Timer, input, inspection and feedback](#timer-input-inspection-and-feedback)
- [Puzzles and scrambles](#puzzles-and-scrambles)
- [Sessions and MISC events](#sessions-and-misc-events)
- [Solve history and actions](#solve-history-and-actions)
- [Statistics and calculation behavior](#statistics-and-calculation-behavior)
- [Floating tools and Time Trend](#floating-tools-and-time-trend)
- [Analytics](#analytics)
- [Complete settings reference](#complete-settings-reference)
- [Backup, import and destructive actions](#backup-import-and-destructive-actions)
- [Google Drive backup and restore](#google-drive-backup-and-restore)
- [Persistence, accessibility and platform behavior](#persistence-accessibility-and-platform-behavior)
- [Implementation and test map](#implementation-and-test-map)

## Application and navigation

- Local-first browser application with **Timer**, **Analytics** and **Training** header views.
- Timer is the initial view; the active session supplies the current event,
  solves, statistics and history. Header context identifies session/event and
  inspection state.
- Analytics is read-only and lazy loaded. Timer keyboard handling is disabled
  there; switching to Analytics is unavailable during an active timer gesture.
- Header Settings opens automatically saved preferences; Done/Close dismisses
  the dialog rather than applying a separate batch of edits.
- Desktop uses a statistics/history rail beside scramble and timer. Narrow
  screens place timing first and stack the other areas below it; short portrait
  and landscape viewports scroll the workspace beneath a readable timer instead
  of painting panels over the readout.
- Statistics/Solves divider supports pointer dragging and keyboard resizing:
  arrows, larger Shift steps, Home/End limits, Enter/double-click reset. The
  preferred split is persisted. Desktop fits complete enabled statistic rows
  and distributes spare row height; mobile shows every enabled statistic.
- A bottom-right display version identifies the running build. It is separate
  from storage and backup schema versions.
- Toasts report actions, failures and available follow-up actions such as Undo
  or Review Merge. Empty, loading and error states are part of each relevant flow.

## Training

Training was added in the explicitly expanded Phase 4 scope (2026-11-09).
It reuses the timer machine, input handling, readout and floating Tools frame.

- Thirteen permanent categories: cross, F2L and VLS with Execution, and OLL, PLL, COLL, ZBLL and 1LLL
  with Execution or Recognition.
  The Hub restores saved selections and **Begin training** captures one named
  session with a case pool and a verified built-in algorithm for each case.
- **Cross** gives a full 3×3 scramble with untimed planning, times only the cross and
  then shows the shortest one in the chosen colors. One or more colors can be on. It has
  no algorithms, cases or difficult marks.
- **Practice goals** (each one event, single/ao5/ao12/ao100, a target time and 15–60 minutes
  a day) show the current average, time to go and 30-day change, across sessions. There can
  be one for each event and average, and **Pin** puts one first and in the top bar. Each goal's
  **daily mix** has crosses, five weak OLL or PLL cases and solves sized to the usual
  pace; **Start** opens each part. They are on the Hub and in the Timer's **Today** tool,
  and nothing else needs a goal.
- The 78 approved OLL and PLL diagrams, and generated ones for the 41 F2L, 216 VLS, 40 COLL,
  472 ZBLL and 3915 1LLL cases. VLS, ZBLL and 1LLL start with every case. Independent enabled selections, mathematical
  family filters, select all/clear, difficult cases and user preset CRUD.
- Algorithm revision tracking is temporarily retired. The setup generator still
  uses each case's verified built-in default and never copies it into user
  storage. The 37 additional PLL variants remain excluded.
- Execution needs one enabled usable case, recognition two; no extra cases are
  added. Verified setup generation stays inside that pool and avoids repeats
  when possible. Recognition hides target names, diagrams and algorithms.
- Shared manual keyboard/touch timing, no inspection or +2. OLL ends at
  orientation even with PLL remaining; PLL permits AUF. Completed attempts never
  become ordinary solves. Execution retry stays in the current session. Escape
  cancels a hold or inspection and does not discard a running attempt.
- Initial recognition calibration is explicit, uses fixed inverse precursor
  setups and seven positive samples/median, with review/retry/cancel. Independent
  medians and captured due thresholds retain historical estimates. Default
  seven-day/100-attempt renewal gates the next Recognition session. Global
  Main Settings → Training controls trimming, inactivity and historical baselines.
- Current session, Statistics and Attempts share Timer's sidebar styling and
  resize behavior. Attempts and statistics use the active session, and attempt
  counts stay session-scoped. Visit-improvement comparisons use the full
  category history. Each
  category keeps its own statistics order and visibility.
  Recognition can show Raw or Estimated timing. Detailed statistics has
  searchable case view.
- Attempts windows long histories and opens the saved attempt, including DNF
  result corrections and immediate deletion with Undo. Practice History retains
  recalculated visit reports. End and leave ask for confirmation, and the
  inactivity prompt waits for a choice. Nonempty ends open the exact report
  before returning to the Hub or queued destination. A pre-named-session legacy
  visit is end-only and is not reopened as interactive practice.
- Reports include an inspectable attempt-order chart, signed historical
  comparison and estimated Recognition components with coverage. The Hub
  lists recent sessions. Practice history provides filters, read-only review
  and held deletion of acknowledged named sessions; deletion writes the visit
  and every attempt tombstone in one Training-sync ledger write before the local
  removal. Deleting a saved preset offers Undo.
- Native backup/restore includes the complete checked Training store with
  replace-only restore; portable native files above the compact 10 MB form use
  checked gzip. Training also has separate manual Drive backup and replace-only
  restore, and optional merge-based Drive sync; manual upload and sync share the
  Training device ID. A replace-only Training restore from either source clears
  stale Training tombstones, conflicts and approvals while keeping that device ID
  and preferences. Unreadable or oversized remote Training files are skipped with
  a warning and can be deleted individually. Solve snapshots, csTimer imports and
  solve cleanup never include or list Training.
- Analytics → Algorithms shows Training progression, volume, DNF rate and
  case performance for the selected set and practice type. Solves remains
  the default Analytics view.
- Algorithm revision tracking is temporarily retired. Every attempt is
  case-only; stored custom algorithms, preferred revisions and attribution are
  erased at load while case totals, timing, setups and visits remain. The former
  algorithm editor and revision charts are not shown.
- Last Result is the Training floating panel. It keeps draggable, resizable
  geometry, minimizes while running and restores on completion. Narrow and
  short layouts dock it below the readout.

## First-run onboarding

- Onboarding opens before the editable timer only when this browser has no saved
  decision and no meaningful local history. An untouched auto-created
  placeholder is not meaningful; stored settings, sync identity, Drive metadata,
  solves, named sessions, ordering or transfer records are.
  Existing users therefore keep opening directly into CubeLab after an update.
- The intro offers **Start Fresh**, **Import from csTimer**, and **Already Use
  CubeLab?** plus a persistent **Skip Setup**. The decision is stored in
  `cubelab:onboarding:v1`; an interrupted path stores a non-sensitive draft and
  resumes without persisting OAuth tokens.
- **Start Fresh** stages event cards (3×3 selected by default; at least one event),
  timer preferences, a Main Event, and a separate Appearance step with theme,
  accent-preset and custom color controls. The hold-time step shows milliseconds,
  supports a custom value, and provides a hold/start/stop test surface. On
  completion it creates exactly one empty session per selected event, reuses the untouched 3×3
  placeholder where possible, preserves every meaningful existing session and
  activates the Main Event session. No session is written merely by selecting a
  card, and retries reuse the same staged identities.
- **Import from csTimer** uses the existing parser, validation, preview, MISC
  mapping and additive import path. It skips event selection, never adds
  empty event sessions, preserves imported names/solves/penalties/scrambles and
  lets the Main Event choose only events represented by the import. A durable
  import checkpoint prevents a resumed setup from importing the same file twice.
- **Already Use CubeLab?** can connect Google Drive and restore one selected
  complete backup with its **Restore** button. Connecting and listing do not
  replace local data. If no complete backup is found, it offers another account,
  Start Fresh, or csTimer import. Sign-in is not restoration.
- Start Fresh and csTimer import can skip Drive. A failed connection does not
  block the local setup. Existing remote files are not overwritten by setup.
- Returning users see only device-local options after restoration. The current
  device-only onboarding choice is the Draw Scramble 2D/net versus 3D view;
  synchronized settings (including inspection, timer input, theme, scaling,
  statistics and analytics preferences) are not asked for again.
- Every path ends in a summary that reports actual counts and the Main Event,
  then opens the timer after about two seconds. A **Skip to timer** button
  dismisses it immediately; reduced-motion preferences remove the transition.
- **Settings → Data → Setup assistant** reopens the flow non-destructively. It
  never deletes sessions or solves, reuses existing empty event sessions, keeps
  synchronized settings unless the user changes them, and requires an explicit
  file choice before any csTimer re-import.

## Timer, input, inspection and feedback

### Timing lifecycle

- Choose the CubeLab, csTimer seven-segment, system sans or serif clock
  across layouts. Toggle the hold and inspection bars separately. Optional
  csTimer inspection colors follow the input state, and optional right-side
  cues appear at 8 and 12 elapsed seconds in either count direction.
- After a solve, the idle Timer readout shows the signed difference from the
  previous solve in the session (green faster, red slower) in every layout.
  **Difference from previous solve** in Settings → Timer turns it off.
- The current ao5 and ao12 show directly below the time in every layout and on
  phones, on by default, with a dash until each window is complete. **ao5 below the timer** and **ao12 below
  the timer** in Settings → Timer hide each one. **ao5/ao12 style** picks csTimer's
  two large rows (default) or one small line for every layout; in the csTimer layout the time
  and progress bar move to close the space.
- Keyboard Space or primary pointer input on the timer operates the timer.
  Holding arms it; the ready state signals that release will start timing.
  Releasing before ready cancels the hold, or returns to the same inspection.
- Without inspection: hold → ready → release starts → next press stops.
- With inspection: first press starts inspection; a second hold and release
  starts the solve. Holding does not pause inspection.
- Elapsed time comes from monotonic `performance.now()`. Wall-clock dates are
  metadata, not the timer clock. Saved timer durations are floored to whole ms.
- Stopping uses the press timestamp, records one solve with event, current
  scramble and inspection penalty, and advances to the next scramble. Release
  does not stop or record again; repeated presses cannot re-arm an active hold.
- Live display updates and slower statistics/history/chart rendering are
  separated. The final result gets a rendering opportunity before expensive
  insights; persistence and sync still receive current solve data.
- Starting requires an available scramble. Loading/error states block a new
  start instead of recording a solve with a missing scramble.
- Escape cancels inspection/arming before timing. It does **not** cancel or
  discard a running solve. Modifier combinations and OS key repeat are ignored
  by the global timing shortcuts.
- Losing window focus cancels a holding/ready gesture so it cannot remain stuck;
  a running solve continues. Idle shows the last result, including a DNF raw-time
  caption or the effective +2 result when applicable. Arming has progress and
  ready/release feedback; inspection displays its progress and penalty state.

### Input boundaries

- On the Timer view, Space is reserved for timing and does not scroll the page.
  Text inputs retain normal typing; custom dropdowns/disclosures and dividers
  keep their own Space behavior. Enter activates focused buttons and switches.
- Optional any-key stop applies only while running, ignores modifier-only keys,
  repeat events and text/control entry boundaries. Tab may still move focus.
- Modal dialogs block global timer input. Settings, event/session controls and
  relevant data-changing actions are locked while holding, ready, inspecting or
  running. Floating tools do not start/stop timing through their pointer events.
- Cross-tab or cloud adoption cannot switch the session of an in-flight solve.
- Settings → Appearance → Merged workspace draws the Timer
  scramble, timer, session, statistics and solve list as one panel. The
  floating tools keep their own frames. The choice starts off.

### Inspection

| Start-time inspection elapsed | Automatic penalty |
| --- | --- |
| Through exactly 15,000 ms | None |
| Over 15,000 through exactly 17,000 ms | +2 seconds |
| Over 17,000 ms | DNF |

- Count down starts at 15; count up starts at 0. After the limits, the readout
  indicates +2 and then DNF. The penalty is determined when the solve starts.
- Independent 8-second and 12-second warnings use elapsed inspection time. In
  count-down mode their labels are 7 and 3 seconds remaining; in count-up mode,
  8 and 12 seconds elapsed.
- Enabled inspection warnings pulse visually and announce a direction-aware
  label through the live region. The visual scope can be timer or entire screen;
  there is no separate warning-text overlay. Sound/haptic follow the selected
  alert channel, including when the warning's visual pulse remains enabled.
- Solve/DNF feedback supports visual, sound, haptic and offered combinations.
  DNF sound is slightly louder than ordinary completion at the same volume.
- Inspection rules are shared by all events. Competition-specific cutoffs and
  time limits are not implemented.

Owners: [timer machine](src/timer/machine.ts), [timer hook](src/hooks/useTimer.ts),
[timer display](src/components/TimerStage.tsx), [input wiring](src/App.tsx),
[alerts](src/lib/alerts.ts).

## Puzzles and scrambles

- WCA events include **3×3, 2×2, 4×4, 3×3 OH, 5×5, 6×6, 7×7, Pyraminx,
  Skewb, Square-1, Clock, Megaminx, FTO, 3×3 BLD, 3×3 FM, 4×4 BLD, 5×5 BLD and
  3×3 MBLD**.
- Blindfolded scrambles end with the wide moves or rotations that set the cube's
  orientation. 3×3 MBLD gives five numbered cubes, one per line, like csTimer's
  default. Every event records times; FM move counts and MBLD points are not
  scored.
- The [45 practice events](README.md#practice-events) include variable N×N
  (2–25), six relays and a range of puzzles and novelty scrambles. The
  registry selects local practice moves or a supported `cubing.js` generator.
- WCA events use the official `cubing.js` generators.
  One current and one prefetched next scramble reduce waiting after a solve.
- Event changes reset the scramble queue; stale generation results are ignored.
  Loading, generation failure and explicit retry are supported.
- Scramble text supports left/center/right alignment, optional limited height,
  and a configured activation action: nothing, copy, or next scramble.
- A separate next/regenerate control advances the scramble without recording a
  solve; retry controls recover from generation failure.
- **Scramble seeds** (the **Seeded Scrambles** tool) give everyone who enters the same seed the
  same scrambles, for every event that has a generator. The scramble bar shows
  the full code, such as `friday.1`, and the scramble's number. Each event counts
  separately, and a seed can start at any number, so skipping or changing event
  does not put people out of step. The place is kept after a reload. The number
  after the dot is the seed version: a code from another version is refused with
  the reason, and a seed that an update ends is reported. Scrambles are random
  again after **Stop**.
- The floating Draw Scramble tool follows the current event and scramble.
  Settings chooses 2D net or 3D puzzle. Dragging the 3D drawing to rotate the
  view is off until **Drag to rotate 3D Draw Scramble** is turned on.
- 2D nets are scramble-derived for N×N cubes; colors are U white, D yellow,
  F green, B blue, R red, L orange. The FTO has a two-square net (front half,
  back half) with L purple, BR gray and BL orange. MBLD draws one
  cube at a time in 2D and 3D, with arrows to choose the cube. Other non-cube events explain
  that 2D is unavailable.
- Relays draw one leg at a time. Kilominx and Diamond have 3D models.
  Large cubes have 2D nets. Unsupported drawing modes say so.
- MISC shows a neutral placeholder when no scramble is stored and has no
  generated scramble or 2D/3D visualization. Imported solves keep their original
  scramble text. Legacy custom-event IDs normalize to MISC on load.

- The scramble box takes one scramble or a list of up to 500. The box says how many
  it found before Enter. Each line is one scramble; numbers in front are dropped.
  In a numbered list, a line without a number continues the one above. A single
  scramble wrapped over several short lines, as megaminx is printed, stays one.
  MBLD and relay scrambles hold several lines, so a blank line separates those.
- A list shows its place beside the event label and moves on with each solve or
  **Next scramble**. Skipping the rest keeps them under **Last scramble**. The list
  ends on a reload or when the event changes.

Owners: [events](src/lib/events.ts), [pasted lists](src/lib/scrambleList.ts), [scramble queue](src/hooks/useScramble.ts),
[scramble component](src/components/ScramblePanel.tsx),
[scramble seeds](src/lib/scrambleSeed.ts), [seed tool](src/components/SeededScramblesTool.tsx),
[tool panel](src/components/ToolPanel.tsx).

## Sessions and MISC events

### Session lifecycle

- Starts with one empty **Session 1**; create, select and rename named sessions.
  The creation dialog suggests the event label, lets the user choose event/name
  and an explicit inspection override, and requires a unique name. The lower-level
  unnamed-session fallback chooses the next unused Session number. Names are
  trimmed, limited to 40 characters and checked case-insensitively for duplicates
  during editing. Creating a session makes it active.
- Sessions have stable IDs and independent solve histories/statistics. A session
  event applies to the session's solves; event identity is never inferred from
  names, solve durations or scramble text.
- The creation dialog also selects Practice or Competition. Competition uses one
  immutable registry format: ao5, ao12, ao50, mo3 or bo3 (mo3 defaults for
  6×6/7×7/FM, bo3 for blindfolded events, ao5 otherwise). Timed solves fill the newest open round automatically
  and spill into a new round when full; there is no manual new-round action.
  Rounds are derived from optional solve `roundId`/`roundIndex` fields rather
  than stored entities. The session list shows a format badge, Attempts groups
  rows under expandable round headers, Statistics lists rounds with
  latest/best/DNF markers, and a completed round opens a summary with trimmed
  attempts, solve comments, result and session-best comparison. Deleting every
  attempt removes a derived round; deleting one leaves an incomplete round with
  no average; Undo restores round membership.
- Competition to practice conversion is one-way and requires a held confirmation;
  it removes the format and flattens every solve's round fields. Practice to
  competition is never offered.
- **Phased** sessions hold 2 to 10 named phases, fixed when the session is created,
  with presets for CFOP, Roux and Blindfolded. Each press ends a phase and the last
  one stops the solve. Splits are stored with the solve as whole milliseconds from
  the start, so the phases always add up to its time.
- Phase times and session means show below the timer, in the solve menu, in the
  csTimer solve dialog and in the CSV export. Only phased sessions record them, and
  typed entry is off there.
- Phased sessions merge only with the same number of phases, never convert to
  another type, and split into the same phases. csTimer solves with phase times
  import into their own phased session.
- Selector has separate selection and drag handles, arrow-key reordering and
  accessible Up/Down move controls. Reordering does not select another session.
- Session ordering persists locally, round-trips in native backups and syncs as
  an ID-based ordering record; additions are appended without dropping sessions.
- **Unofficial** in the creator and the session settings gear leaves all of the
  session's solves out of Analytics. It can change at any time and never edits a
  solve. Splits copy it; merges keep the destination's value.
- Session settings gear exposes name, event, type, unofficial, session overrides,
  merge/split, clear and delete in the same field layout as the creator.
  The session selector is portalled above the page and dragged rows follow the
  pointer; separate move buttons are retired. Controls lock during active timing.
- Merge accepts one or more same-event sources and one destination, previews
  names/counts/resulting total, preserves every solve field/ID, removes sources
  after transfer and makes the destination active. Incompatible events are
  disabled with an explanation.
- Split moves individual or range-selected solves into a new named session.
  It supports Shift-click ranges, position-range entry, Select all/none, live
  moved/remaining counts and windowed rendering for large histories. The new
  session copies event/per-session settings, is inserted after the source and
  becomes active; the source remains even when emptied. A competition source can
  choose practice (default) or a new competition format for the destination;
  a practice source can only split into practice. Both operations require a held
  confirmation and have no Undo. Merge preserves round membership for the
  destination: incoming solves are assigned to competition rounds or flattened
  into practice.
- **Export CSV** saves the session with one row per solve, oldest first: seconds
  with penalties applied, penalty, raw seconds, scramble, local date, comment,
  the round in competition sessions, and tags when a solve has any. It is not a
  backup and cannot be imported.
- Event correction on a populated session requires confirmation showing the
  session, previous/new events and affected count. It changes the session and
  every solve together, retaining IDs, times, penalties, scrambles, dates,
  comments and import provenance.
- Event correction also updates an untouched/default-looking session name to the
  new event label when possible; an intentionally customized name is retained.
- Clear (held confirmation) retains the session. Delete (held confirmation)
  leaves at least one session in the application.
- Optional timer-footer summaries independently show completed/total attempts
  and completed time in hours. DNF is in total attempts but excluded from
  completed count/time; +2 counts as completed and adds two seconds.
  Summaries update after solves, penalty edits, delete/Undo, import and switching.

### MISC migration

- **MISC** is the only catch-all event. It appears in event pickers and has no
  generator or diagram.
- Legacy `custom:` sessions and solves, and unsupported csTimer identifiers,
  normalize to `misc` during local load, backup import, Drive adoption and sync.
  Stored scramble text and import provenance are retained.
- The custom-event manager, custom definitions and custom event picker entries
  are retired. A stale `customEvents` collection is dropped on load.

Owners: [sessions](src/lib/sessions.ts),
[session settings](src/components/SessionSettingsDialog.tsx),
[event rules](src/lib/events.ts).

## Solve history and actions

- Newest-first session history shows numbered rows, recorded/raw display with
  penalty indication, and comment indicators. Records retain stable ID, event,
  raw milliseconds, penalty, scramble, date, comment and available edit/import
  metadata.
- Settings → Statistics → Solves panel → Panel style offers a
  detailed list, one-line Averages (time, ao5, ao12; the default for new users) and one-line Pace (bars
  against the session mean). The last two pin the latest solve with +2 and DNF
  and move the scramble and age into the solve's menu.
- Every solve menu shows the date and time the solve was done, to the second. In
  Averages and Pace it also shows the age of a solve from the last week.
- The same menu offers a compact csTimer table with
  independent ao5 and ao12 columns. Completed averages open a copyable report.
  The separate csTimer solve menu switch opens a dialog for time and number
  clicks in either layout. It includes penalties, comment, scramble, date,
  copy, single result, Retry for matching scrambles and confirmed delete.
- By default, click a row or press Enter to open its anchored action menu.
  Wider screens also show inline +2 and DNF buttons for direct penalty toggles;
  narrow screens keep those actions in the row menu so touch targets and
  metadata stay readable.
- Menu supports add/remove +2, mark/clear DNF, copy scramble, copy time, copy
  full solve text, add/edit/save/cancel a comment, add or remove tags, and delete.
- A solve that was an all-time single, ao5 or ao12 best for its event when it was
  set also offers **PB card**, and so does the report of a mean or average that was.
  After a new best from the timer or typed entry, **Share** on the label above the
  time shows it. The card is a
  1080 × 1080 PNG with the time, improvement, graph and scramble, to save, copy or
  share.
- The same new bests fill the timer with stickers that solve themselves, behind the time.
  They never take a click, a key or the focus, and the next solve ends them at once. The celebration, its label and Share
  have one switch and a choice of single, ao5 and ao12.
- Penalties are mutually exclusive; toggling the current penalty clears it.
  Raw time stays intact; effective time and statistics recalculate.
- Comments persist and are limited to 500 characters.
- **Tags** are the user's own labels on a solve, such as "new cube" or "lockup": up
  to 10 for each solve and 30 characters each. The solve menu shows up to five
  as **+ name** pills, last used first, and a **+** pill that opens a box for a new one.
  Cubes from 3×3 up, except blindfolded, always offer `OLL Skip` and `PLL Skip`; four
  examples fill the pills until enough tags are in use. They save at once.
  <kbd>Enter</kbd> adds a tag and closes the menu; a click keeps it open.
  Capital letters matter, so `Pop` and `pop` are two tags. Tags show on detailed rows;
  one-line rows show a small mark and the csTimer table its `*`. Its search finds them.
- **Settings → Statistics → Tags** lists every tag with its number of solves.
  **Rename** changes one on every solve, in all sessions, in one save. A name that
  another tag has asks first, because the two become one. **Undo** there, or Ctrl+Z
  back on the Timer, restores the solves it changed. A chosen Analytics filter
  follows the new name in the tab that renamed it.
- Solve deletion offers Undo. Deletion and restoration provenance is durable
  and synchronized, so the undo is not merely a temporary UI insertion.
- Histories over 200 solves use row windowing with preserved scroll height and
  accessible position/count metadata. Find-in-page and keyboard traversal
  cover the rendered rows.
- Desktop history scrolls inside the rail. Long content and menus are bounded
  for narrow viewports. Clipboard success/failure is reported.

Owners: [solve history](src/components/SolveHistory.tsx),
[solve dialog](src/components/SolveDetailsDialog.tsx),
[PB card](src/components/PbCardDialog.tsx),
[PB celebration](src/lib/celebration.ts),
[session mutations](src/hooks/useSessions.ts), [formatting](src/lib/format.ts).

## Statistics and calculation behavior

- New users start with the statistics table, session total time and the Averages
  Solves panel. Settings saved earlier keep the panels they showed.
- The csTimer table shares metric visibility with the cards.
  Open **Settings → Statistics → Customize statistics panel → Reorder columns**
  to drag headers directly in the Timer sidebar. The rest of the page dims
  and stays inactive until Done or Escape.
  The browser remembers the order across sessions and reloads.
- Built-in cards: **single, mo3, ao5, ao12, ao25, ao100, ao200, ao500,
  ao1000, ao5000, ao10000**, with current/latest and best values as applicable.
- Up to five additional custom averages; integer sizes 3–10,000, excluding
  duplicate/built-in average sizes. Custom ao3 is trimmed; mo3 is untrimmed.
- Missing complete windows display unavailable results; a completed DNF window
  is distinct from missing data. DNFs cannot become single or average PBs.
- Effective single = raw time plus 2 seconds for +2; DNF has no valid time.
- Recorded-result precision truncates effective singles below ten minutes to
  hundredths and rounds singles at/above ten minutes to whole seconds.
  Aggregates use corresponding precision. Raw stored values are preserved.
- mo3 averages the most recent three attempts without trimming; any DNF makes
  the result DNF.
- Other averages sort each window conceptually, trim configured best/worst
  counts and average retained results. DNFs occupy worst slots; a DNF remaining
  after trimming makes the average DNF.
- Default trimming is 5% best and Auto worst (same 5%), rounded upward. Thus
  default ao5/ao12 remove one best and one worst; ao1000 tolerates 50 DNFs.
- Better/worse rules can be asymmetric: 0 results, 1 result, 1%, 5%, 10%, 20%,
  or median. An even median retains two middle values. Invalid combinations
  that leave no counted results are handled rather than inventing an average.
- Best averages scan eligible windows across the session; changing trimming
  recalculates averages/PBs in statistics, quick stats, charts and PB details.
- Visibility and display precision affect presentation, not stored times.
  Large rolling-average windows use a shared sliding-window implementation.

Owners: [statistics](src/lib/stats.ts), [trimming](src/lib/averageTrimming.ts),
[definitions](src/lib/statDefinitions.ts), [statistics panel](src/components/StatsPanel.tsx).

## Floating tools and Time Trend

### Floating panels

- Press the wrench or csTimer **Tools** to add a panel. The first two start
  at bottom right and bottom left. Further panels stack above them. Click a
  panel to bring it forward. Close it with **×**. Each tool can be open once.
- The **Function** selector offers **Draw
  Scramble**, **Seeded Scrambles**, **Time Trend**, **Confirm Time**, **Add Comment**,
  **Add Tags**, **Statistics**, **Time
  Distribution**, **Daily Statistics**, **Heat Map**, **Metronome**,
  **Scramble Sheet**, **Cross Solver**, **Letter Pairs**, **Today**, **Alg Helper** and, in blindfolded
  sessions, **Memo Check**;
  Draw Scramble is the default when no valid selection is stored. The first Draw
  Scramble open shows an animated 2D net / 3D cube pill switch with a Confirm
  action, then remembers the choice.
- Drag by the header and resize from the top-left corner; the bottom-right
  position stays fixed. Resizing does not relocate the panel and may overlap the
  readout. The selected tool reflows during the resize gesture, except the 3D
  Draw Scramble renderer, which adopts the new size on release. Geometry is
  constrained to the timer area; saved position/size is committed at the end of
  the gesture.
- Open state, geometry and the selected tool persist for each panel. Complete
  Drive backups carry only the first panel. Panels 2–17 use the same local keys
  with an extra numbered suffix (`:2` to `:17`).
- Pointer activity inside the panel is isolated from timer gestures.
- **Daily Statistics** lists the current session's valid solves over total
  attempts, best and mean for each local calendar day.
- **Heat Map** shows day and month solve counts on a calendar for the current
  session, all sessions, one session or an event.
- **Seeded Scrambles** holds the seed, the number to start at, **Start** or
  **Restart**, **Stop** and **Copy**. The start number follows the scramble, event and
  cube size until a number is typed. Closing or switching the tool does not stop the
  seed. The controls are off while a solve is timed and for MISC. A new panel picks
  this tool by itself only when every other tool is open.
- **Scramble Sheet** makes 1–200 scrambles for a chosen event, one after another,
  with **Stop** to end early. It pauses while a solve is armed, inspected or
  timed. **Copy** writes a numbered list, or blank lines between scrambles that
  hold several cubes; **Print** prints only the sheet. The sheet lives in memory:
  closing the panel keeps it, a reload clears it.
- **Cross Solver** shows the shortest cross, or the shortest x-cross for each of the
  four pairs, in the chosen color for the current 3×3 scramble. It searches in a
  worker and starts no search while a solve is armed, inspected or timed.
- **Memo Check** (blindfolded sessions only) reads letters or words for each piece type
  and says **Right**, how many letters are missing, or which letter is wrong and what
  belongs there. It accepts every correct memo, not just the shortest one. A panel left
  on Memo Check hides in other sessions and comes back in the next blindfolded one.
  Memos typed for the last 12 scrambles stay until a reload.
- **Letter Pairs** shows a memo with the fewest letters for the saved buffers, choosing
  pairs with easy words where that costs no letter. For a 4×4, which has no fixed
  centers, it also picks the hold that needs the fewest.
- **Today** shows a practice goal and its daily mix, or **Set a goal** in that panel. With
  several goals, a menu switches between them.
  Its buttons are off while a solve is timed.
- **Add Comment** is one box for the latest solve's comment, which saves by itself.
  Typing on the Timer page goes to it, except Space, keys within half a second of a
  stop, and typed time entry. **Enter** or **Escape** leaves the box.
- **Add Tags** adds and removes the latest solve's tags with the solve menu's editor
  and up to four suggestions. **Enter** or **Escape** in its box adds the tag and closes it.
- **Alg Helper** is a text box for the algs you need, up to 5,000 characters. Each session
  has its own text, which saves by itself and is part of both kinds of backup. It opens
  above the time whatever panel holds it, and remembers its own place on this device.
  When the timer fills the screen, only the text stays, centered above the time, and a
  press on it goes to the timer. **Escape** leaves the box; **Enter** starts a new line.
- Add Comment and Add Tags open smaller than other tools (120 and 156 px high), can be made larger, are off
  during a solve, and give the keyboard back to the timer.
- **Metronome** covers csTimer's metronome (tempo, volume, Start/Stop and
  timed "beep at" times) with an interval in place of BPM. The interval
  (100–10,000 ms) is set by typing, **−** / **+** steps of 10 ms (hold to
  repeat), a logarithmic slider or **Tap tempo**, and the readout shows the
  seconds and clicks per minute. Clicks are queued on the
  Web Audio clock, start at once, and follow interval or volume changes without
  a restart. A pulse dot and a beat count follow the clicks; volume 0 keeps
  them without sound. The click track stops when the tool or panel closes.
- **Time cues** (formerly Solve beeps) list up to 20 times (0.001–3,600 s) as
  removable chips; several can be added at once with commas or spaces. With
  the **Time cues** switch on, each remaining beep is queued at its offset from
  the recorded solve start and the pending ones are cancelled at the stop. They
  apply to Timer solves, not Training attempts, and work with the panel closed.
- The Metronome tool never scrolls. Its body is a size container: as the panel
  gets shorter it drops, in order, the interval slider, the cue chips, volume,
  the readout and the cue switch, and always keeps the interval, Start/Stop and
  Tap. Chips that do not fit one line sit behind **+N**; that button and the
  cue count open a list of every cue time with its own add field, placed over
  the panel and kept inside the timer area.

### Confirm Time

- Shows the newest solve in the active session with its solve number, formatted
  time (raw time plus a `+2` suffix, with raw time shown for DNF), date and
  scramble. Competition sessions include the round and attempt context.
- **OK**, **+2** and **DNF** update the result. Copy actions cover the full solve text and the
  scramble. Delete uses the existing durable deletion/Undo flow.
- Result changes are locked while the timer or a pending insight state is
  active. An empty session shows a no-solves state. The tool always targets the
  latest solve; older solves use the history action menu.
- It does not show phase times, and CubeLab has no reconstructions, so those
  csTimer fields are missing here.

### Time Trend chart

- Compact-only tool with the fixed **time**, **ao5**, **ao12** and **PB**
  series. There is no Expand button, expanded dialog, series/custom-average
  picker, PB toggle, date axis, range slider, range statistics or gesture help.
  Other averages remain in Statistics and Analytics.
- Layout is legend, bordered plot card, five icon-only viewport buttons and the
  shared Function footer. DNFs are gaps, time axes stay nonnegative, dense paths
  are downsampled without replacing source results, and no x-axis labels are
  drawn.
- Pointer hover is PB-only. Hovering a PB marker shows a small label with that
  PB's time and nothing else: no crosshair, title, date or averages.
- Clicking a PB marker pins the PB card with PB/Current PB, effective time,
  improvement versus the previous PB in time and percent, previous PB and solve
  number, date, mo3/ao5/ao12, and a one-line scramble. The first valid PB
  explains that it is the starting PB. The label and the card are placed beside
  the marker without covering the dot and stay clamped inside the panel.
- Touch taps pin a PB card; tapping outside or pressing Escape dismisses it. The
  chart is focusable with Left/Right solve inspection, Home/End first/latest,
  a polite live-region announcement, a visible focus ring, and no Space capture.
  Ordinary solves are not pointer targets; generic details use keyboard
  inspection rather than hover or click.
- PB markers use the existing `--trend-pb` color with larger markers and a 16 px
  invisible activation area. The latest chronological lifetime PB, not
  necessarily the newest solve, is the only **Current PB**. It is named in the
  card and the accessible label but drawn like every other PB marker, with no
  ring and no pulse. Timer activity locks interactions.
- Five buttons in csTimer order: axis toggle (↔/↕), pan earlier, pan later, zoom
  in and zoom out. Pan moves 25% of the current visible span; zoom is about √2
  around the viewport center. No Fit button: repeated zoom-out reaches fit.
  Buttons disable at their bounds and during timing, use inline SVG icons,
  accessible labels and visible focus states.
- Compact mouse/trackpad gestures never change the viewport: no wheel, Safari
  gesture, pointer-capture or drag-pan listener, and no `touch-action: none` on
  the plot. Page scrolling and browser zoom remain unaffected outside hover.
- **Settings → Statistics → Time Trend** owns the global **Y scale**
  (Auto/Full range) and **Auto Y cutoff** (Gentle/Standard/Strong). Auto uses the
  robust upper fence and never clips enabled rolling averages; Full range ignores
  the cutoff. Sessions with fewer than 10 valid singles remain full-range, and
  Auto draws no off-scale marker or count. The lower axis bound sits just below
  the lowest result instead of forcing zero, so normal 10–20 second sessions do
  not collapse into the bottom of a 0-based chart.
- Chart inspection and viewport choices are transient component state.

Owners: [tool panel](src/components/ToolPanel.tsx),
[confirm time](src/components/ConfirmTimeTool.tsx),
[Time Trend](src/components/TimeTrend.tsx), [session tools](src/components/SessionTools.tsx), [metronome](src/components/MetronomeTool.tsx) ([logic](src/lib/metronome.ts), [solve beeps](src/hooks/useSolveBeeps.ts)),
[trend calculations](src/lib/timeTrend.ts).

## Analytics

### Scope, navigation and persistence

- Statistics overview plus **ten analysis destinations** below it; desktop
  index selects one analysis at a time, narrow screens use Analysis dropdown.
  Tabs support arrows, Home/End and focus-following selection.
- Global filters: event (initial active event or all events), session type
  (all/practice/competition), sessions (all/none/partial/individual), date (all
  time, today, 7/30/90 days, year, or a custom range chosen in a themed
  floating calendar), last matching solves (all,
  5, 12, 50, 100, 500, 1000), penalty (all/normal/+2/DNF), and tags (solves with
  or without any of the chosen tags; hidden until a solve has one). Reset returns to
  initial-event scope. Narrow screens collapse the controls behind a Filters
  disclosure with an active-count badge.
- Unofficial sessions are excluded before every filter, including session
  comparison and the Sessions menu, which states how many are left out.
- Last-N applies **after** event/session/date/penalty/tag filtering. Reports share
  the resulting chronological solve set, using stored event IDs and dates,
  **except Comparison**: two sides next to each other count Last solves per side and
  ignore the filter they replace, and **Every session** deliberately uses each
  session's complete matching history and ignores Last solves.
- Date filters use local calendar-day boundaries; custom end dates include the
  whole selected day. Last year is the current day plus the preceding 364 days.
- Event selection resets session selection. Session menu shows counts, supports
  keyboard dismissal and all/none/indeterminate selection. Explicit none shows
  a helpful empty state and Select all sessions action.
- Customize controls visibility and analysis order, shows visible count, and
  resets layout. Overview remains above the analysis rail. Preferences and
  per-event Sub-X targets persist with global settings and sync.
- Older retired Solve explorer entries are ignored; stored width flags remain
  compatible but do not control the single-analysis layout.
- Global filters, selected analysis, histogram interval, series/x-axis choices,
  chart viewport and Sub-X splitter position are transient page state.
- Clicking a histogram bar opens a newest-first virtualized list of the solves
  in that interval. Filters/data/interval changes
  invalidate stale interval selections. Row/point selection opens read-only
  details with event, session, effective/raw result, penalty, date, scramble and
  notes.
- Analytics and Training lazy-route loading uses structural skeletons, not
  spinner-only loading text. The Analytics skeleton mirrors the heading, filter
  toolbar, statistics overview, analysis rail and chart panel. The Training
  skeleton mirrors the screen that will open (the Hub, or the session workspace)
  with its saved labels, counts and statistics split, on desktop, csTimer and
  phone layouts.
- Compact empty charts avoid full-height blank plots and hide stale legends.
  Empty-to-populated charts reattach resize observation.
- Desktop uses bounded internal scrolling; mobile, short viewports and increased
  interface zoom permit page scrolling. Tables and heatmaps remain scrollable
  within their bounded panels.

### Legal pages

- Standalone `Privacy Policy` and `Terms of Service` documents at `/privacy` and
  `/terms` on `https://cubelab-beryl.vercel.app`. They are static HTML with a
  shared light/dark stylesheet, no React, no JavaScript, no application-storage
  access and no active-tab lock.
- Both pages include the operator/contact details, last-updated date,
  cross-links, a link back to CubeLab, semantic headings, skip links and visible
  keyboard focus.
- Legal links are at the bottom of **Settings → About** and on the first-run
  welcome screen at `/welcome`. They use `/privacy` and `/terms` and open
  in a new tab with `noopener noreferrer`.
- `vercel.json` clean URLs and the Vite dev/preview rewrite expose the
  extensionless paths locally and on Vercel. The PWA
  `navigateFallbackDenylist` prevents the service worker from serving the app
  shell for either legal path.

### Reports and controls

| Area | Implemented data and behavior |
| --- | --- |
| Statistics overview | Best single, available current ao5/ao12/ao50 with best values, total/valid/DNF counts; worst, mean, median, sample SD, recorded practice time, active days, DNF rate, improvement and available ao100/ao1000 current/best. Scope dates/session count are shown. Zero data uses a compact message. |
| Time progression | Toggle single/ao5/ao12/ao50/ao100/ao1000; solve-number/date x-axis, PB markers and point drill-down. |
| Average progression | Available ao5/ao12/ao50/ao100/ao1000 lines and current/best/size table; missing/DNF points remain gaps. |
| Historical personal bests | Cumulative single/ao5/ao12 PB chart; recent single and ao5 PB tables with date, gain and single-PB time gap. |
| Solve time distribution | Automatic or 0.25/0.5/1/2/5-second intervals; mean/median markers, sample SD, 1.5×IQR outlier count/bounds. Auto range uses central 98%, grouping extremes into drillable edge bars. Hover shows interval/count/share; click opens matching solves; clear interval restores scope. |
| Consistency | Sample SD, coefficient of variation, fastest-to-slowest spread, mean/median, latest/best rolling SD for 12/50 attempts, rolling-SD chart and solve inspection. |
| Sub-X analysis | Strictly-under-target success rate, valid-only rate, current/longest success streak, normal-approximation probability, latest-50-attempt success chart (fewer while building the first window), session count/success/rate table. DNFs count as unsuccessful attempts. Per-event target is editable to 3 decimal places, 1–3600 seconds, with built-in presets. Splitter supports drag, arrows/Shift, Home/End and reset; table headers remain sticky. |
| Comparison | **Two sessions**, **Two events**, **Two months** or **Two days** side by side: a picker for each side (a calendar of days with solves for days), a swap button, a plain-language summary, a table with the difference and the better result marked, a chart of the share of solves under each time, and ao12 (or ao5) by solve. Different events compare by ratio, without a better side, and get a chart each. **Every session** keeps the table of all matching sessions (mean, median, best single, best ao5/ao12/ao50, SD, DNF and Sub-X rates) with overlaid ao5 progression. |
| Practice activity | Timed practice, active days/frequency, streaks, weekly volume, most active days and best/hardest practice days. The daily intensity heatmap covers one bounded calendar window at a time (about one year); Earlier/Later and Earliest/Latest navigate the full filtered history. Empty dates stay visible, and labels include years when the range spans multiple years. |
| Advanced analytics | 5th/25th/50th/75th/95th percentiles, single-PB count/rate/per-month frequency, improvement, estimated target probability, moving median over the latest 25 attempt slots, fastest/slowest solve rankings and detail links. DNFs occupy moving-window slots but have no valid median value. |
| Solve breakdown | Phased sessions only, joined by event and step names, with a menu for other sets of steps. Latest solves (half, up to 50) against every earlier one: mean per step on two bars of one scale, before, change, share, and time to gain (median minus 25th percentile). Names the step to practice with a tip, links F2L, OLL and PLL to Training, and names a step that clearly slowed. Mean-of-12 chart per step with point drill-down. A suggestion needs 12 solves, a comparison 24. Without phased solves it explains how to record them. |

- Analytics line charts provide hover/per-series values, keyboard left/right
  inspection and Enter detail activation where supported, wheel zoom, drag pan,
  accessible zoom-in/out/reset controls, legends and visible-range indicators.
- Calculations are read-only and share effective-time, precision and trimming
  helpers. Normal probability estimates are estimates, not guaranteed outcomes.
- Overview improvement compares the first/latest tenth of filtered valid data;
  Advanced improvement compares older/recent halves. Recorded practice duration
  excludes idle time and DNFs, rather than measuring total wall-clock practice.

Owners: [Analytics page](src/components/AnalyticsPage.tsx),
[charts](src/components/AnalyticsCharts.tsx), [calculations](src/lib/analytics.ts),
[saved Analytics preferences](src/lib/analyticsSettings.ts).

### Weekly recap

- A button beside Backup and Settings opens the recap of last week (Monday to Sunday).
  After a week with solves it is highlighted until the recap is opened: by its name in
  the header, and by a dot on phones and in the csTimer layout. **Highlight the button
  each new week** (on by default) is device-local.
- The window shows the solves per day, the biggest PB drop and the average change (`−0.39`
  or `+0.04`), then new and old bests and each event's average beside the week before.
  Arrows step to the other weeks with solves, this week included.
- **Weekly recap** in Analytics opens it too, also on a phone on its side.
- Owners: [calculation](src/lib/weeklyRecap.ts), [highlight](src/hooks/useWeeklyRecap.ts),
  [window](src/components/WeeklyRecapDialog.tsx).

## Complete settings reference

### Global application settings

These are all fields in [Settings](src/types.ts), with defaults from
[storage](src/lib/storage.ts). They save automatically, are included in native
JSON backups and participate in settings sync. Session overrides below can
replace only the explicitly supported subset. Settings does not expose raw
storage keys to the user; keys here make the inventory auditable.

| Control / stored key | Default | Choices and behavior |
| --- | --- | --- |
| Inspection / `inspectionEnabled` | On | Enable first-press inspection before timing. |
| No inspection for blindfolded events / `skipBlindInspection` | Off | Turns inspection off for 3×3, 4×4, 5×5 and multi blindfolded, ahead of the global and session choices. Session settings show it as off and locked there. |
| Inspection timer / `inspectionCountDirection` | Down | Down/up; changes readout and warning wording, not elapsed limits. |
| Add solves by / `solveEntryMode` | Timer | `timer` times solves. `typing` replaces the Timer view's timer with a text box that records one typed time per Enter (csTimer formats, `+` for +2, `DNF(…)`), without inspection. Training always uses the timer. |
| Timer updates / `timerUpdateMode` | Live | **Timer update is:** live animation, every 0.1 s, whole seconds, or none ("Solve" replaces the running time); saved timing remains precise. |
| Hold duration / `holdDurationMs` | 300 ms | 0–10,000 ms, UI step 50 ms; affects readiness of a new hold. |
| Stop with any key / `stopWithAnyKey` | Off | Running-only non-modifier stop with input boundaries described above. |
| Type to comment / `timerTypeToComment` | Off | Typing on an idle Timer page opens a floating comment modal for the latest solve (disabled in Typing solve-entry mode). Press Enter to save and close, Shift+Enter for a newline, or click outside / press Esc to dismiss. |
| Keyboard shortcuts / `keyboardShortcuts` | On | On an idle Timer page: Ctrl+Shift+1/2/3 set the last solve to OK/+2/DNF, Ctrl+Shift+Backspace deletes it, Ctrl+Z undoes the last result change, deletion or tag rename made in this visit to the session, and Ctrl+Shift+←/→ change the scramble. Text fields, menus and dialogs keep their own keys. Hidden on phones. |
| Small decimal point / `showTimerDecimalSmall` | Off | Smaller decimal portion of timer display; no timing/data change. |
| Interface zoom / `uiZoomPercent` | 100 | 70, 80, 90, 100, 110, 125, 150%; scales interface. |
| Timer layout / `timerLayout` | Separate panels | `separate` keeps the original panels. `merged` joins them while leaving Tools separate. `cstimer` floats the panels over the desktop clock and provides direct navigation. Panel visibility and Times width stay in this browser. |
| CubeLab logo messages / `logoSessionSingle`, `logoSessionAverage`, `logoSinglePB`, `logoAveragePB`, `logoScrambleCopied` | On in csTimer | Independently announce session and event-wide personal bests for singles and enabled averages, plus successful scramble copies. A personal best takes priority for the same metric. Other layouts disable these controls and keep their values. |
| Statistics split / `statsPanelHeightPercent` | 36 | Saved desktop Statistics/Solves divider proportion; storage accepts 5–95%, while the effective range is clamped by the measured Statistics minimum and the Solves floor. |
| Scramble alignment / `scrambleAlignment` | Center | Left/center/right. |
| Limit scramble height / `scrambleLimitHeight` | Off | Constrain long scramble presentation. |
| Scramble action / `scrambleAction` | Copy | Nothing/copy/next on scramble activation. |
| Solve/DNF feedback / `alertChannel` | Off | Off, visual, sound, sound+visual, haptic, sound+haptic. |
| Alert volume / `alertVolume` | 70 | 50–150%, UI step 5; controls sound output and the spoken inspection calls. |
| 8-second warning / `inspectionWarning8s` | Off | Independent warning at 8 seconds elapsed. |
| 12-second warning / `inspectionWarning12s` | Off | Independent warning at 12 seconds elapsed. |
| Warning display / `inspectionWarningVisualScope` | Timer | Timer surface/entire screen pulse. |
| Say 8 and 12 seconds aloud / `inspectionVoice` | Off | Plays a recorded "Eight seconds!" and "Twelve seconds!" during inspection, in place of the warning tone and independent of the two warnings. Two beeps play if a recording cannot be loaded. |
| PB celebration / `pbCelebration` | On for single, ao5 and ao12 | Scrambled stickers fill the timer and solve themselves after a new best of a chosen kind, with a label above the time whose **Share** shows the PB card. Solve menus keep the card while it is off. Unticking the last kind switches it off, and the switch brings that kind back. **Preview** plays it on a small timer. |
| Theme / `theme` | Light | Light/dark/system; applied before first paint, system follows OS theme. |
| Accent / `accentColor` | Green | Green/blue/violet/amber across themed controls and surfaces. |
| Custom colors / `appearance` | None | Optional hex accent, page background, timer surface and timer digits layered over the theme. |
| Cube colors / `cubeColors` | Standard | One color for each cube face, used by Draw Scramble for cubes and the FTO in 2D and 3D. Reset returns all six. Training diagrams keep their own colors. |
| Background picture / not a setting | None | A picture behind the timer in Timer and Training, 10–80% strong. CubeLab keeps a smaller copy on this device only (up to 2,560 px and 2 MB). Holding and ready still tint the timer. |
| Blindfolded training / `blindTraining` | Off | Adds a Blindfolded tab for letter pairs, memos and timed solves. First-run setup asks; Settings can turn it on later. Older records without the field keep the tab on. |
| Blindfolded lettering and buffers / `blind` | Not chosen | Letters for each piece type, buffers, the held top and front colors, two edges left swapped for parity, and own words for pairs (up to 1,200, 40 characters each). |
| Practice goals / `practiceGoals` | None | A list. Each has an event, average, target time, minutes a day, start time and whether it is pinned to the top bar, edited in the Training Hub or the Today tool. Progress and the daily mix are worked out, not stored. |
| Hide even seconds / `hideEvenTimerSeconds` | Off | Masks the whole-second part while it is even; saved times are unchanged. |
| Visible cards / `statVisibility` | Single, mo3, ao5, ao12 on | Each of the 11 built-in statistic keys independently visible; remaining seven initially off. |
| Custom averages / `customAverages` | Empty | Up to five `{id, size, visible}` entries; valid integer size 3–10,000, excluding built-in average sizes and duplicates; add/edit/show/hide/remove. |
| Statistic row metrics / `statMetricVisibility` | Current and Best on; Target/BPA/WPA off | Independently show or hide Current, Best, Target, BPA and WPA in each statistic row. |
| Legacy targets / `statTargetsMs` | — | Validated, backed up and synchronized compatibility data; no editable UI and no effect on current Target calculation. |
| Statistics precision / `statPrecision` | Hundredths | Hundredths/tenths for statistic presentation, not rewriting raw results. |
| Time Trend Y scale / `timeTrendScale` | Auto | Auto compresses extreme singles; Full range shows every result and ignores the cutoff. |
| Time Trend Auto cutoff / `timeTrendCutoff` | Standard (`balanced`) | Gentle (`max(Q3 + 4×IQR, 1.75×Q3)`), Standard (`max(Q3 + 3×IQR, 1.5×Q3)`), Strong (`max(Q3 + 2×IQR, 1.25×Q3)`). Disabled under Full range. |
| Better trim / `averageTrimBetter` | 5% | 0, 1, 1%, 5%, 10%, 20%, median. |
| Worse trim / `averageTrimWorse` | Auto | Auto matches better side; otherwise same individual choices. |
| Show timer footer / `showTimerFooter` | On | Shows the version below the timer; off gives the timer that space and also hides the version on Analytics and Training. |
| Session solve progress / `showSessionSolveProgress` | On | Completed/total in the Solves heading, including accessible count labels. |
| Session total time / `showSessionTotalTime` | Off | Completed post-penalty recorded time in the Statistics heading, formatted in hours. |
| Analytics / `analytics` | All sections visible | Ordered `sections` entries (`id`, `visible`, legacy `wide`) and `subXTargetsMs` per event; edited on Analytics. |

Settings shows **Timer, Appearance, Statistics, Training, Data & backups
and About** in one scrolling list. Category shortcuts follow the current
section. Scramble preferences appear under Appearance. Panel customization
and Time Trend preferences appear under Statistics. The Training section
edits the separate checked Training store (domain trimming, inactivity,
baselines, per-set renewal thresholds and the device-local upcoming-case view)
and saves each valid change automatically without a separate Save button;
it is not part of the solve Settings schema or solve sync envelope.

Search allows direct editing of matching toggles and dropdowns. Choosing a
group such as Visible rows scrolls to it and temporarily highlights the group.

Data & backups shows storage status, CubeLab export and restore, Google Drive,
csTimer import, recovery tools, setup and data resets in a single scrolling
section. Solve reset, session deletion and full site reset each require a held
confirmation. About identifies the application and lists every version with its
change log.

### Session-specific settings

Absent overrides inherit the current global value; changing a global default
does not overwrite an explicit session value. Session overrides are backed up
and synchronized with session metadata. The supported `SessionPreferences`
keys are:

- `inspectionEnabled`, `inspectionCountDirection`, `inspectionWarning8s`,
  `inspectionWarning12s`, `inspectionWarningVisualScope`.
- `scrambleAlignment`, `scrambleLimitHeight`, `scrambleAction`.
- `timerUpdateMode`, `holdDurationMs`, `stopWithAnyKey`, `showTimerDecimalSmall`.

The current Session settings UI exposes **inspection enablement**. A new session's
switch starts at the global setting. A session stores an override only when its
switch differs from that setting, and switching it back to match clears the
override, so the session follows the global setting. The other listed override fields are
supported by the data model, effective-settings resolution, and imports/backups.
They are not separate editable controls in the current session gear.
The older session-level inspection field remains compatible with stored sessions.
Theme, accent, alert channel/volume, zoom, statistics display, trimming,
session-summary display and Analytics preferences remain global.

### Device-only and transient preferences

| Preference | Initial behavior | Scope |
| --- | --- | --- |
| Draw Scramble visualization | 2D net (`net`); alternative `3d` | Local `cubelab:drawScrambleMode:v1`, edited in Settings → Appearance → Scramble preferences; outside `Settings`, native backup and settings sync. |
| Drag to rotate 3D Draw Scramble | Off | Local `cubelab:drawScrambleRotate:v1`, edited in Settings → Appearance → Scramble preferences; outside every backup. When on, drag the 3D drawing to orbit the camera. The scramble is unchanged. |
| Swipes on the timer | On | Local `cubelab:timerSwipes:v1`, edited in Settings → Timer in the phone layout; outside every backup. On the stopped timer, left deletes the last solve, up adds or removes +2 and down brings a new scramble. |
| Scramble seed | Off, random scrambles | Local `cubelab:scrambleSeed:v1`: the seed, its version and the next number for each event. Outside every backup. |
| Floating panel visibility | Closed | Local `cubelab:toolPanelOpen:v1`. |
| Floating panel geometry | Default position/size constrained to stage | Local `cubelab:toolPanelLayout:v1`; end-of-gesture persistence. |
| Current tool | Draw Scramble | Local `cubelab:currentTool:v1`; missing, invalid or retired IDs fall back to Draw Scramble. |
| Metronome | 1,000 ms interval, 50% volume, time cues off at 5/10/15/20 s | Local `cubelab:metronome:v1`; outside every backup. Damaged fields fall back to their defaults one by one. |
| Blindfolded trainer results | None | Local `cubelab:blindTrainer:v1`; outside every backup. Keeps each pair's count, misses and mean time, and the last 100 memos. |
| Cross Solver | Cross, white | Local `cubelab:crossSolver:v1`; outside every backup. |
| Current app view/dialogs/menus | Timer; dialogs closed | Transient, not a saved preference. |
| Time Trend inspection/viewport | No card; fitted x/y viewport; horizontal pan/zoom axis | Transient chart state. Fixed series are time/ao5/ao12/PB; Y scale and cutoff are global Settings fields. |
| Analytics filters/active analysis/series/interval/zoom/Sub-X split | Initial-event scope; initial visible analysis; auto histogram interval | Transient page state; saved visibility/order/targets are separate. |
| Drive connection and automatic backup | Disconnected; solve-count backup off, backup after a PB single, ao5 and ao12 on | The schedule and status are device-local and are not inside a backup. The OAuth token stays in memory and tab-only session storage. |
| Undo and replacement journals | Empty until a destructive action | Local-only. Excluded from native backups and Drive snapshots. |

### Sub-X defaults and presets

Targets and presets below are in **seconds**. MISC and practice events default to 20 seconds
and have free entry without built-in presets. All target edits accept 1–3600
seconds and up to three decimal places; strict `< target` defines success.

| Event | Default | Presets |
| --- | --- | --- |
| 3×3 | 20 | 10, 15, 20, 30 |
| 2×2 | 5 | 2, 3, 5, 10 |
| 4×4 | 60 | 30, 45, 60, 90 |
| 3×3 OH | 30 | 15, 20, 30, 45 |
| 5×5 | 90 | 60, 90, 120, 180 |
| 6×6 | 150 | 120, 150, 180, 240 |
| 7×7 | 210 | 150, 210, 300, 420 |
| Pyraminx | 8 | 3, 5, 8, 12 |
| Skewb | 8 | 3, 5, 8, 12 |
| Square-1 | 30 | 15, 20, 30, 45 |
| Clock | 15 | 8, 10, 15, 20 |
| Megaminx | 90 | 60, 90, 120, 180 |
| FTO | 60 | 20, 30, 45, 60 |
| 3×3 BLD | 120 | 30, 60, 120, 180 |
| 3×3 FM | 3600 | 1200, 1800, 2700, 3600 |
| 4×4 BLD | 600 | 180, 300, 600, 900 |
| 5×5 BLD | 1200 | 480, 720, 1200, 1800 |
| 3×3 MBLD | 3600 | 1200, 1800, 2700, 3600 |

## Backup, import and destructive actions

### Native JSON and gzip backup and restore

- Backup & restore exports a local native file (readable or compact JSON, or
  checked gzip when large) containing sessions, solves, active
  session, session order, partial-split ownership records, application Settings,
  and the complete checked Training store when that local key exists. Export
  itself does not upload to a server. It blocks rather than omitting Training
  while the store is unreadable, a save is pending, a continuity decision is
  unresolved or a visit is active.
- Readable JSON is kept when it fits the 10 MB reader limit. Larger files use
  compact JSON; when the compact form is also above 10 MB, a current browser
  writes checked gzip (`.json.gz`) within 16 MB encoded and 64 MB decoded bounds.
  The produced file is decompressed and validated again before download. Missing
  compression support or an exceeded bound blocks export with the measured size
  instead of producing a file the reader would reject. Legacy uncompressed
  `.json` backups remain importable.
- Native import validates application marker, version, sessions, solve fields,
  matching session/solve events, custom definitions, settings and any optional
  Training section before mutation. Gzip is detected from the file bytes, not the
  name. Empty-session backups are valid. Native parsing sanitizes individual
  invalid session/solve entries and applies supported settings defaults/migrations;
  it does not promise strict rejection of every malformed individual row.
  Invalid markers/versions, no valid collection/settings, mixed session/solve
  events, corrupt/oversized compressed input, or a malformed optional sync or
  Training section reject the whole backup.
- Preview/confirmation explains current and incoming data; native restore
  replaces local sessions/settings only after confirmation. Cancel does nothing.
  A Training section is replace-only, reports local and backup attempt/session/
  calibration counts, and leaves local Training untouched when absent. Active
  Training, a pending save or an unresolved continuity decision blocks a Training
  restore. Imported Training visits must all be ended and are never resumed.
- Rejected input produces an inline error without mutation; accepted sanitized
  input is still subject to replacement confirmation. Device UI preferences and
  local review audit are outside the native backup payload. The parser accepts
  valid optional sync envelopes for compatibility; ordinary local export does not
  include that envelope. Native exports omit `importMode`; csTimer conversion sets
  it to `add` for additive application. Solve Drive snapshots keep their separate
  10 MB cap and never include Training.

### Additive csTimer import

- Automatically recognizes csTimer `.txt`/`.json`; previews every imported
  session's final name and solve count, including empty sessions.
- Appends sessions and custom definitions, preserving existing history/settings.
  This is additive import, not general deduplication or merging by solve ID.
- Orders sessions by csTimer rank with session number fallback/tie-breaker.
  Numeric names survive; case-insensitive collisions receive `(1)`, `(2)`, etc.
  Names are bounded to CubeLab's limit and preview matches final imported names.
- Converts supported scramble identifiers to built-in events. Valid metadata
  omitting `opt.scrType` uses csTimer's 333 default. Explicit unsupported types
  import into MISC; unavailable/malformed metadata is not guessed 3×3.
- Preserves raw time, penalty, scramble, comment, original date and source
  session/solve/type provenance, including explicit/default/unavailable type.
- Malformed rows/lists, invalid durations and invalid provided dates in sessions
  with solves reject before preview. Missing solve dates use available session
  date/current-time fallback; unusable empty-session dates use import time.
- csTimer input keeps its separate 10 MB cap and never reads or writes Training.
- Previously imported history is not silently reclassified when mappings change.

### Destructive actions and guards

A held confirmation runs only after its button is held for 1.5 seconds
(mouse, touch, or Space/Enter). An early release, sliding off or losing focus
cancels; a plain click never confirms.

| Action | Confirmation | Result |
| --- | --- | --- |
| Delete one solve | Action menu; Undo offered | Removes that solve with durable deletion metadata; Undo revokes deletion. |
| Clear session | Hold **Clear session** | Removes its solves, retains session. |
| Delete session | Hold **Delete session** | Persists the collection before publishing the removal and records durable deletion metadata; a failed write keeps the session and revokes its deletion record. |
| Delete archived Training session | Hold **Delete session** | Writes the visit and all attempt tombstones in one Training-sync ledger write, then removes the ended session/attempts. |
| Delete Training preset | Preset action; Undo offered | Removes the preset with durable deletion intent; Undo restores the preset and revokes the tombstone. |
| Reset All Solve Data | Hold **Reset all solve data** | Clears solves across sessions; preserves session names/events/preferences, custom definitions and application settings. |
| Delete All Sessions | Hold **Delete all sessions** | Removes all sessions/solves and creates empty active Session 1; retains settings/custom definitions. |
| Reset All Site Data | Hold **Reset All Data** | Disables sync, blocks Drive access, clears CubeLab-owned local/session storage, IndexedDB, caches, the scoped service worker and local Google authorization, then reloads into first-visit onboarding. Google Drive files are not deleted or replaced; reconnect explicitly. |
| Native import | Explicit replacement confirmation | Replaces collection/settings with validated backup. |
| csTimer import | Preview and import confirmation | Appends imported sessions/definitions. |
| Event correction/reassignment | Explicit affected-session/solve confirmation | Changes event identity only, preserving solve data. |

- Storage/sync safety and active-timing guards can disable destructive controls.
  Bulk reset/deletion records known solve/session tombstones even when sync is off.
  Destructive session mutations persist their checked collection once before
  publishing it; the same bytes are not rewritten by the follow-up autosave.
- Resets do not delete remote Drive snapshots; solve/session reset publications
  skip cleanup. The full site reset never uploads, deletes or replaces Drive
  files. A blocked IndexedDB deletion or unreadable storage reports partial
  failure and offers retry; browser-managed HTTP cache and Google Identity
  Services cookies are outside page-script control. Reset progress and failure
  dialogs are part of the global modal input guard.
  Unknown solves created solely on another offline device can later be recovered,
  rather than being falsely claimed erased everywhere.

Owners: [data dialog](src/components/DataDialog.tsx), [backup](src/lib/backup.ts),
[csTimer parser](src/lib/csTimerImport.ts), [action wiring](src/App.tsx).

## Google Drive backup and restore

Drive controls require a configured `VITE_GOOGLE_CLIENT_ID`. Connection requests
only `drive.appdata`. Tokens stay in memory and tab-only session storage. When a
sign-in has run out, Google's window opens by itself just after a page load or
reload, never while the page stays open, or a
row offers **Sign in** if the browser blocks it, with **How?** for the steps to
allow pop-ups in that browser. IndexedDB remains the only
application-data authority. A backup is a new immutable
`cubelab-full-backup-<uuid>.json.gz` snapshot of sessions, every solve, settings,
Training, and the portable presentation preferences. It does not include tokens,
the device id, the backup schedule, Undo journals, or onboarding drafts.

| Control | Default | Behavior |
| --- | --- | --- |
| Automatic backup | Off | Off, every 25 committed timer solves, or every 100. The count is device-local and is not inside the backup. +2 and DNF count. Edits, deletes, imports, restores, and Training attempts do not. |
| Back up after a PB single / ao5 / ao12 | All on | Three separate switches. Each uploads after a committed timer solve sets a new best of that kind for its event across all sessions. The first mark is a baseline. Independent of the solve count and device-local. |
| Back up now | Manual | Uploads only while the timer is idle and no replacement, Undo, or pending save is open. The upload is verified by Google's checksum, or by downloading it when the checksum is missing or different. "Backup saved" appears before old backups are cleaned up. |
| Restore latest / Older backups | Confirm a specific backup | The latest snapshot is available directly. Earlier files appear under Older backups. A CubeLab popup compares local and backup counts. A newly connected Google account with backups offers the newest by default, with older backups selectable or Restore later. Only the explicit confirmation downloads and replaces local data by activating a new IndexedDB generation. A failure before that pointer leaves the previous data in place. |
| Retention | Newest 10 verified files | Runs only after a verified upload. An incomplete listing deletes nothing. `cubelab-backup-*` and `cubelab-training-*` files are never selected or deleted. |

A failed upload can be retried from the local inflight record. A verified file
whose bytes do not match the prepared copy is not marked complete and is not
replaced. Restore does not upload and resets the automatic-backup count on
success. Automatic backup is paused during the restore decision; cancellation
or failure preserves the count without immediately uploading.
Disconnect does not delete remote files.

Owners: [Drive dialog](src/components/FullDriveBackupDialog.tsx),
[restore popup](src/components/DriveRestoreDialog.tsx),
[upload and retention](src/lib/fullBackupDrive.ts),
[snapshot format](src/lib/fullBackup.ts),
[schedule](src/lib/backupSchedule.ts),
[PB trigger](src/lib/personalBestBackup.ts),
[hook](src/hooks/useFullDriveBackup.ts),
[local deletion records](src/lib/localDeletions.ts),
[Training deletion records](src/lib/trainingDeletion.ts).

## Persistence, accessibility and platform behavior

- No application backend or telemetry. Records stay in IndexedDB unless the
  user exports a file or explicitly uploads a complete Drive snapshot.
  Browser and origin changes do not share that database automatically.
- Sessions schema v10, Settings schema v38, Training schema v1, and native backup
  v1. The IndexedDB repository is schema v1. Storage key suffixes remain v1.
  Validation and migrations preserve supported older data. Legacy single-session
  migration imports its supported 3×3 records into Session 1.
- Persistence failures are surfaced. Corrupt or unsafe state is not a reason to
  silently clear user history. Current tabs share committed history. A running
  solve stays with the session and scramble chosen in its tab.
  This does not provide transactional simultaneous destructive editing.
  Destructive session mutations persist once before publishing instead of
  immediately autosaving the same bytes again. An absent legacy custom-event collection
  uses a shared stable empty list, so unrelated consumers are not invalidated.
- Light/dark palettes, four accents, system-theme following and pre-paint theme
  bootstrap; interface scales without changing saved solve data.
- A reload into the Timer draws a locked, inert copy of the last Timer layout
  (desktop, merged, csTimer and phone) from a localStorage display copy while
  saved data is checked, instead of the startup card; best averages fill in one
  frame after the first paint.
- Custom combobox/listbox controls support arrows, Home/End, Enter, Space within
  their own menu, type-ahead, disabled options, outside press, Escape, focus
  restoration and viewport positioning within modal focus boundaries.
- Dialogs contain focus, support dismissal according to their flow and restore
  focus; buttons, icon controls, chart points, warnings and summaries have
  accessible labels/live announcements and visible focus states. Responsive
  tables, menus, internal scrolling and reduced-motion styling are implemented.
- Installable production PWA with service worker/asset caching supports local
  timing and built-in scramble generation offline after caching completes. Drive
  needs networking. Development-server behavior is not evidence of offline PWA
  operation.
- Browser-dependent sound, haptic, clipboard, 3D and installation support may
  differ. Automated checks do not establish physical-device or screen-reader
  compatibility for every combination. Large histories are optimized but no
  unlimited memory/performance guarantee is made.
- Known presentation boundaries include possible moved/resized tool-panel overlap
  and rounded session hours (a short session can display `0.00 h`). Analytics runs
  on the main thread; synchronous whole-collection persistence can still be costly
  for large histories. These are existing implementation limits, not features
  claimed solved by this inventory.
- Developer verification includes typecheck, lint, Vitest, focused Playwright and
  production/PWA build scripts. Live Drive validation is the manual procedure in
  [docs/development/LIVE_DRIVE_VALIDATION.md](docs/development/LIVE_DRIVE_VALIDATION.md)
  and is not an ordinary application operation. The verified primary
  local environment is Arch Linux/KDE Plasma/Wayland; see
  [the Arch Linux guide](docs/development/ARCH_LINUX.md) for official packages,
  Playwright browser prerequisites and troubleshooting.

## Implementation and test map

| Feature area | Representative regression sources |
| --- | --- |
| Timing/inspection/input | [machine tests](src/timer/machine.test.ts), [timer hook tests](src/hooks/useTimer.test.ts), [timer browser flows](e2e/timer.spec.ts), [response flows](e2e/timer-response.spec.ts) |
| First-run onboarding | [state/session helpers](src/lib/onboarding.test.ts), [component flow](src/components/Onboarding.test.tsx), [browser paths](e2e/onboarding.spec.ts) |
| Sessions/settings/summaries | [session rules](src/lib/sessions.test.ts), [Settings UI](src/components/SettingsDialog.test.tsx), [session settings UI](src/components/SessionSettingsDialog.test.tsx), [session browser flows](e2e/session-management.spec.ts) |
| MISC/imports | [event rules](src/lib/events.test.ts), [csTimer parser](src/lib/csTimerImport.test.ts), [tools flow](e2e/tools.spec.ts) |
| Statistics/trimming | [statistics](src/lib/stats.test.ts), [trimming](src/lib/averageTrimming.test.ts), [format](src/lib/format.test.ts), [browser trimming](e2e/average-trimming.spec.ts) |
| PB cards | [personal bests](src/lib/personalBests.test.ts), [card contents](src/lib/pbCard.test.ts), [browser flow](e2e/pb-card.spec.ts) |
| PB celebrations | [stickers](src/lib/celebration.test.ts), [settings](src/components/PersonalBestSettings.test.tsx), [browser flow](e2e/pb-celebration.spec.ts) |
| Scramble/tools/trends | [scrambles](src/lib/scramble.test.ts), [tool panel](src/components/ToolPanel.test.tsx), [tool selection](src/hooks/useToolPanels.test.ts), [Time Trend](src/components/TimeTrend.test.tsx), [trend calculations](src/lib/timeTrend.test.ts), [trend browser flows](e2e/time-trend.spec.ts), [tool browser flows](e2e/tools.spec.ts) |
| Analytics | [calculations](src/lib/analytics.test.ts), [settings](src/lib/analyticsSettings.test.ts), [page](src/components/AnalyticsPage.test.tsx), [browser flows](e2e/analytics.spec.ts) |
| Training | [domain modules](src/lib/training/), [page tests](src/components/TrainingPage.test.tsx), [deletion provenance](src/lib/trainingDeletion.test.ts), [native backup section](src/lib/training/backupSection.ts), [browser flows](e2e/training.spec.ts), [integrated flows](e2e/training-integrated.spec.ts), [native backup flows](e2e/training-backup.spec.ts) |
| Complete Drive backup | [format](src/lib/fullBackup.test.ts), [upload and retention](src/lib/fullBackupDrive.test.ts), [schedule](src/lib/backupSchedule.test.ts), [browser flow](e2e/full-backup.spec.ts) |
| Persistence/backup | [storage](src/lib/storage.test.ts), [backup](src/lib/backup.test.ts), [portable backup](src/lib/portableBackup.test.ts), [repository](src/lib/repository/repository.test.ts), [tab coordination](e2e/single-tab.spec.ts) |
| Theme/accessibility | [theme tests](src/lib/theme.test.ts), [browser accessibility](e2e/accessibility.spec.ts) |

For ongoing maintenance, update this file when a control, default, persisted
field or user-visible behavior changes. Record test execution in STATUS rather
than treating the presence of a test file as proof of a passing run.
