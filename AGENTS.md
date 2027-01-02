# CubeLab contributor instructions

## Start here

1. Read [STATUS.md](STATUS.md) for the latest verified state and immediate work.
2. Read the relevant behavior in [README.md](README.md), then its source and tests.
3. Load the matching project skill below. Read [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)
   when changing data handling, performance, platform support or related claims.

**Training feature workflow:**

1. Read [docs/training/CURRENT_STATUS.md](docs/training/CURRENT_STATUS.md) first.
2. Consult the relevant sections of [docs/training/PROJECT_MEMORY.md](docs/training/PROJECT_MEMORY.md) for the current task.
3. Read the complete `PROJECT_MEMORY.md` when beginning a major development phase or making architectural decisions.
4. Treat `PROJECT_MEMORY.md` as authoritative if the two documents conflict.
5. Update `CURRENT_STATUS.md` after meaningful completed tasks.
6. Update `PROJECT_MEMORY.md` after completed implementation phases, important verified findings, or approved design changes.
7. Keep the immediate next task and phase status accurate.

Do not duplicate the complete Training specification in this file. Algorithm
revision tracking is temporarily retired (2026-11-21): new attempts are
case-only and stored tracking data is stripped at every Training ingress.
Do not reintroduce the tracking UI without a new owner request.

Current code and tests establish implementation; dated verification establishes
what was exercised. [ROADMAP.md](ROADMAP.md) lists the retained layout, performance,
storage-design and external-validation follow-ups. Future feature-phase proposals
have been removed. Existing user authorization persists; follow the current request. `docs/archive/` holds historical records, not current instructions.

## Project and ownership

CubeLab is a React 19 / TypeScript / Vite browser application using `cubing.js`,
custom CSS, Vitest and Playwright. Use a Node.js release supported by the locked
toolchain: **22.22.2+ in the 22.x line, 24.15+, or 26+**. The `package.json`
engine range records this intersection. It has no application backend or
telemetry. Data stays in browser storage unless the user exports a file or
explicitly connects Google Drive.

The verified primary local environment is Arch Linux with KDE Plasma on Wayland,
using the official `nodejs` and `npm` packages (Node 26.13.1 and npm 12.2.2 at
the 2026-11-18 audit). No nvm path or fixed Node patch release is required. See
[docs/development/ARCH_LINUX.md](docs/development/ARCH_LINUX.md) for package,
Playwright, KDE and Wayland guidance. The browser application remains portable;
preserve other platforms' setup instructions.

The implemented product includes 18 WCA events and 45 practice events plus a MISC catch-all (custom
events are retired and migrate to MISC),
first-run onboarding, inspection, named sessions, solve comments/actions,
configurable trimmed statistics, the compact Time Trend/PB cards, the lazy
Analytics dashboard, the Training workspace (cross, F2L, VLS, OLL, PLL, COLL, ZBLL, 1LLL), Local match (two-player local multiplayer with GAN Bluetooth, wired StackMat, keyboard and manual sources), practice goals with a daily mix, floating scramble/chart
tools, native JSON/checked-gzip backup, additive csTimer import, optional solve
and Training Drive sync, light/dark/system themes and an offline-capable PWA.
Sessions use schema **v11**; settings use **v44**; Training remains **v1**; matches use **v1**; IndexedDB `cubelab`, Native Backup and Complete Drive Backup use **v2**. Storage-key
suffixes remain `v1`; do not confuse key names with payload schema versions.

| Area | Owner |
| --- | --- |
| Application wiring, tab coordination, startup and modals | `src/App.tsx`, `src/components/SingleTabGate.tsx`, `src/components/CrashBoundary.tsx`, `src/bootstrap.tsx`, `src/main.tsx` |
| First-run onboarding, setup drafts and setup/sync coordination | `src/components/Onboarding.tsx`, `src/hooks/useOnboardingActions.ts`, `src/lib/onboarding.ts`, `e2e/onboarding.spec.ts` |
| Confirmation dialogs, session clear/delete/convert, merge/split dialogs, site data reset | `src/components/confirmContent.tsx`, `src/hooks/useSessionRemoval.ts`, `src/hooks/useSessionTransfers.ts`, `src/hooks/useSiteReset.ts` |
| Backup file export and confirmed import | `src/hooks/useBackupFiles.ts`, `src/hooks/useDurableReplacement.ts` |
| Global timer keys, timer alerts and inspection warnings | `src/hooks/useTimerKeyboard.ts`, `src/lib/keyboardTargets.ts`, `src/lib/pointerFocus.ts`, `src/hooks/useTimerAlerts.ts`, `e2e/keyboard-focus.spec.ts` |
| Timer transitions and inspection penalties | `src/timer/machine.ts`, `src/hooks/useTimer.ts` |
| Keyboard shortcuts and undo for the last solve | `src/lib/shortcuts.ts`, `src/hooks/useSolveShortcuts.ts`, `src/hooks/useSolveUndo.ts`, `src/components/ShortcutSettings.tsx`, `e2e/shortcuts.spec.ts` |
| Phone swipes on the stopped timer | `src/timer/swipe.ts`, `src/hooks/useTimerSwipe.ts`, `src/lib/timerSwipes.ts`, `src/components/SwipeSettings.tsx`, `e2e/timer-swipes.spec.ts` |
| Spoken inspection calls | `src/lib/inspectionVoice.ts`, `src/assets/voice/`, `src/hooks/useInspectionVoice.ts`, `src/components/InspectionVoiceSetting.tsx`, `e2e/inspection-voice.spec.ts` |
| Bluetooth timers and events from outside timers | `src/timer/external.ts`, `src/lib/bluetooth/` (`deviceSession.ts`, `matchBluetooth.ts`), `src/hooks/useBluetoothTimer.ts`, `src/components/BluetoothTimerDialog.tsx`, `e2e/bluetooth-timer.spec.ts` |
| Local multiplayer (domain, keyboard split, state, storage, CSV, UI, settings) | `src/lib/multiplayer/`, `src/hooks/useLocalMatch.ts`, `src/hooks/useMatchInputs.ts`, `src/components/multiplayer/`, `src/components/MultiplayerSettings.tsx`, `src/styles/multiplayer.css`, `e2e/local-multiplayer.spec.ts` |
| Wired StackMat G4/G5 audio capture and streaming decoder | `public/stackmat-worklet.js`, `src/lib/stackmat/` (`protocol.ts`, `audioCapture.ts`) |
| Typed solve entry (Add solves by → Typing) | `src/lib/timeEntry.ts`, `src/components/TimeEntry.tsx`, `e2e/typed-entry.spec.ts` |
| Live readout and delayed insight presentation | `src/hooks/useRunningElapsed.ts`, `src/hooks/usePostPaintValue.ts` |
| Sessions, competition rounds, merge/split transfers, ordering, summaries, settings and storage validation | `src/lib/sessions.ts`, `src/lib/competition.ts`, `src/lib/sessionTransfers.ts`, `src/hooks/useSessions.ts`, `src/hooks/useSettings.ts`, `src/lib/storage.ts`, `src/lib/dates.ts` |
| Every global setting: default and parsing | `src/lib/settingsDefinitions.ts` (types in `src/types.ts`) |
| MISC/legacy event migration, csTimer event mapping | `src/lib/events.ts`, `src/lib/customEvents.ts` (legacy rules), `src/lib/csTimerImport.ts` |
| Session CSV export | `src/lib/sessionCsv.ts`, `src/components/CsvExportPanel.tsx` |
| PB cards | `src/lib/personalBests.ts`, `src/lib/pbCard.ts`, `src/lib/pbCardImage.ts`, `src/components/PbCardDialog.tsx`, `e2e/pb-card.spec.ts` |
| PB celebration, its label with Share, and which bests show it | `src/lib/celebration.ts`, `src/components/BestLabel.tsx`, `src/components/PbCelebration.tsx`, `src/components/PbCelebrationCanvas.tsx`, `src/components/PersonalBestSettings.tsx`, `e2e/pb-celebration.spec.ts` |
| Add Comment and Add Tags tools | `src/components/LatestSolveTools.tsx`, `src/hooks/useCommentAutosave.ts`, `src/components/SolveTags.tsx`, `e2e/tools.spec.ts` |
| Phased sessions | `src/lib/phases.ts`, `src/timer/machine.ts`, `src/components/PhaseFields.tsx`, `src/components/PhaseStrip.tsx`, `src/components/PhaseTimes.tsx`, `e2e/phased-sessions.spec.ts` |
| Solve tags, their Analytics filter and renaming | `src/lib/solveTags.ts`, `src/hooks/useSolveTags.ts`, `src/hooks/useTagRename.ts`, `src/components/SolveTags.tsx`, `src/components/TagSettings.tsx`, `src/components/AnalyticsTagFilter.tsx`, `e2e/solve-tags.spec.ts`, `e2e/tag-rename.spec.ts` |
| Backup and csTimer parsing, and backup merging | `src/lib/backup.ts`, `src/lib/backupMerge.ts`, `src/lib/portableBackup.ts`, `src/lib/training/backupSection.ts`, `src/lib/csTimerImport.ts` |
| Tool panels and display preferences in a backup, and what a phone does with them | `src/lib/presentationBackup.ts`, `src/lib/phoneDevice.ts`, `e2e/phone-widgets-backup.spec.ts` |
| Training deletion records | `src/lib/trainingDeletion.ts` |
| Complete Drive backup, schedule, replacement recovery and local deletions | `src/lib/fullBackup.ts`, `src/lib/fullBackupDrive.ts`, `src/lib/backupSchedule.ts`, `src/lib/personalBestBackup.ts`, `src/lib/currentBackup.ts`, `src/lib/solveKeys.ts`, `src/lib/backupSolveKeys.ts`, `src/components/DuplicateSolves.tsx`, `src/hooks/useFullDriveBackup.ts`, `src/lib/driveTransport.ts`, `src/lib/driveSignIn.ts`, `src/lib/replacement.ts`, `src/lib/localDeletions.ts`, `src/lib/startupRecovery.ts`, `src/lib/pendingCompletion.ts` |
| Recovery copies of settings, session and Training edits and new Training attempts not saved yet | `src/lib/pendingEdits.ts`, `src/lib/training/pendingAttempts.ts` |
| Display release version, version history and release commands | `src/release.json`, `src/versionHistory.json`, `src/lib/version.ts`, `src/lib/versionHistory.ts`, `src/components/VersionHistory.tsx`, `scripts/release.mjs` |
| Statistics, trimming, session summaries and trend data | `src/lib/stats.ts`, `src/lib/averageTrimming.ts`, `src/lib/timeTrend.ts`, `src/lib/sessions.ts` |
| Statistics table text size, which keeps every value on one line | `src/hooks/useStatsTableFit.ts`, `src/styles/stats.css`, `src/components/TimesWidthHandle.tsx` (during a drag), `e2e/statistics.spec.ts` |
| Analytics dashboard, filters and reporting | `src/lib/analytics.ts`, `src/lib/analyticsSettings.ts`, `src/lib/solveBreakdown.ts`, `src/lib/comparison.ts`, `src/components/AnalyticsPage.tsx`, `src/components/SolveBreakdown.tsx`, `src/components/AnalyticsComparison.tsx`, `src/components/DayPicker.tsx`, `src/components/AnalyticsCharts.tsx` |
| Weekly recap button and window | `src/lib/weeklyRecap.ts`, `src/lib/weeklyRecapNotice.ts`, `src/hooks/useWeeklyRecap.ts`, `src/components/WeeklyRecapDialog.tsx`, `e2e/weekly-recap.spec.ts` |
| Training workspace, calibration, reports and persistence | `src/lib/training/`, `src/hooks/useTraining.ts`, `src/components/TrainingPage.tsx`, `src/components/training/` |
| Events, official scrambles, pasted lists and visualizations | `src/lib/events.ts`, `src/lib/scramble.ts`, `src/lib/scrambleList.ts`, `src/components/ToolPanel.tsx`, `src/components/ConfirmTimeTool.tsx` |
| Tool panel places, kept from overlapping unless the setting allows it | `src/lib/toolPanelArrangement.ts`, `src/hooks/useToolPanels.ts`, `src/components/ToolPanels.tsx`, `e2e/tool-panel-overlap.spec.ts` |
| Repeatable (seeded) scrambles and their version | `src/lib/scrambleSeed.ts`, `src/lib/seededRandom.ts`, `src/lib/seededSearchWorker.ts`, `src/hooks/useScrambleSeed.ts`, `src/components/SeededScramblesTool.tsx`, `e2e/scramble-seed.spec.ts` |
| Scramble sheet tool | `src/lib/scrambleSheet.ts`, `src/components/ScrambleSheetTool.tsx` |
| Cross and x-cross solver tool | `src/lib/crossSolver.ts`, `src/lib/crossSolverClient.ts`, `src/lib/crossSolverWorker.ts`, `src/components/CrossSolverTool.tsx`, `e2e/cross-solver.spec.ts` |
| Blindfolded tools, lettering setup and trainer | `src/lib/blind/`, `src/components/blind/`, `e2e/blind-tools.spec.ts` |
| Practice goals, their pin, daily mix and the Today card and goals button | `src/lib/practiceGoal.ts`, `src/lib/dailyMix.ts`, `src/lib/training/caseFrequency.ts`, `src/components/practice/`, `e2e/practice-goal.spec.ts` |
| Cross practice | `src/lib/training/catalog/crossCases.ts`, `src/lib/training/crossSetup.ts`, `src/components/training/ShortestCross.tsx`, `e2e/cross-drill.spec.ts` |
| Alg Helper tool (each session's own text) | `src/components/AlgHelperTool.tsx`, `setSessionAlgHelper` in `src/lib/sessions.ts`, `src/styles/tools.css`, `e2e/alg-helper.spec.ts` |
| Metronome click track and timed solve beeps | `src/lib/metronome.ts`, `src/hooks/useSolveBeeps.ts`, `src/components/MetronomeTool.tsx` |
| Cube colors and the background picture | `src/lib/cubeColors.ts`, `src/lib/backgroundPicture.ts`, `src/components/CubeColorSettings.tsx`, `src/components/BackgroundPictureSettings.tsx`, `e2e/appearance-extras.spec.ts` |
| Theme tokens/bootstrap and PWA/worker build | `src/styles/theme.css`, `index.html`, `vite.config.ts` |
| Styles by screen, in cascade order | `src/index.css` (import list), `src/styles/` |
| Public legal pages, links and Vercel clean URLs | `public/privacy.html`, `public/terms.html`, `public/legal.css`, `src/components/LegalLinks.tsx`, `vercel.json` |

Keep calculations/transitions in pure modules, side effects in hooks, and input
adaptation/rendering in components. The architecture skill gives the fuller map.

## Shared project rules

- **Preserve user history.** Never clear or overwrite real solve/session data to
  develop, debug, profile or validate. Use synthetic fixtures, isolated browser
  contexts and memory/mock Drive transports. Preserve unrelated working changes.
  Do not add dependencies without approval.
- **One solve, one record.** Use monotonic `performance.now()` timestamps and the
  timer's authoritative ref. Capture the input time before audio/focus work.
  Display animation or rounding must never determine saved duration.
- **Only presentation may wait.** The final result, persistence, sync refs,
  deletion metadata and scheduling receive current data. Keep the session-ID
  guard on delayed insights. Do not debounce saves or weaken sync guards to
  improve responsiveness; track deletions even while sync is disabled.
- **Preserve tab coordination.** Keep the shared lifetime compatibility lock
  before startup. A legacy exclusive holder blocks current tabs. Never steal
  locks. Preserve the database writer lock, checked revisions, independent
  session selection and activity exclusions. Verify changes with the
  multi-tab repository tests and e2e/single-tab.spec.ts.
- **Respect input boundaries.** When keyboard timing is enabled, reserve Space outside text
  entry; preserve Enter/arrow access to focused controls, repeat suppression,
  optional any-key stop, modal locks and tool pointer isolation. Settings/session
  controls stay locked while armed, inspecting or running; cross-tab/cloud
  adoption must not redirect an in-flight solve.
- **Keep raw results intact.** Store raw milliseconds plus a separate penalty.
  Reuse shared effective-time, recorded-result precision and trimming helpers
  across cards, charts and historical PB windows. mo3 is untrimmed. Inspection
  is penalty-free through 15,000 ms, +2 through 17,000 ms, then DNF; warnings
  occur at 8/12 seconds elapsed, with direction-aware labels.
- **Maintain persistence compatibility.** Validate before mutation. Editable startup must use the checked session snapshot; never autosave a fallback after a failed read. Preserve unreadable bytes and use the recovery gate. Native session/solve dates must fit JavaScript Date before import/restore. Schema changes
  need migrations and tests; older settings migrate with documented defaults.
  Native backup imports replace only after confirmation and may include the
  optional Training section; csTimer imports add sessions and preserve existing
  settings. Invalid supported csTimer rows fail
  before preview/confirmation. Retain the 10 MB uncompressed native import cap
  and the checked gzip 16 MB encoded / 64 MB decoded bounds; solve Drive uploads
  and csTimer imports keep their separate 10 MB caps. Training remains schema v1.
- **Data-bearing schema changes require an explicit safety review.** Before
  changing any persisted solve/session/settings/Training/sync/replacement/
  backup format, record the schema-version decision, migration coverage, a new
  frozen fixture in `tests/fixtures/storage/`, failure-injection tests,
  recovery/archive impact, native backup compatibility, Drive/Training sync
  compatibility and downgrade/rollback notes. Never silently accept or rewrite
  unknown future versions. Run `npm run check:data` before release.
- **Keep cloud backup conservative.** IndexedDB is the only application-data
  authority. Google Drive stores complete immutable
  `cubelab-full-backup-<uuid>.json.gz` snapshots. Upload only after a committed
  read. Verify every upload before marking it complete: Google's SHA-256 checksum
  and size must match the prepared file. If the checksum is missing or different,
  download the file and compare its bytes. Renaming a backup (`renameFullBackup`)
  uploads the same bytes with the name in the file's Drive properties, verifies the copy and
  only then deletes the original. The copy keeps the backup ID and the original's date, and
  `splitRenamed` hides an original that could not be deleted. In Settings and first-run onboarding, a
  backup's Restore button opens a CubeLab confirmation showing current and
  backup counts. Start Fresh and csTimer setup link without prompting to restore. In Settings
  and returning-user setup, a new Google connection with a successful nonempty
  listing opens a restore offer with the newest backup selected and older files
  selectable. Both use the same confirmation gate (no typed phrase). Explain
  the replacement scope beside the list and in the popup. Only the popup's
  **Restore backup** button authorizes validation and staged activation
  of the specific reviewed file. A backup whose row is on screen may be downloaded once to count
  its duplicate solves (owner request 2027-01-02, `src/lib/backupSolveKeys.ts`); that read never
  restores or changes local history. Reject changed local revisions and mismatched
  backup counts. Connecting, browsing, selecting and cancelling never restore
  data. Do not repeat the offer on routine refresh or token renewal. Keep short-lived access
  tokens in memory and tab-only sessionStorage, never localStorage, IndexedDB,
  backups or a server. Clear them on expiry, disconnect, reset, a 401 or a
  different account. Keep an unexpired token, unused, after a network error, timeout,
  403, 429 or 5xx, and check it again later. Verify the remembered Drive permission
  ID and OAuth client before data API calls. Reconnect uses a valid cached token
  only. When the sign-in of a remembered account has run out, Google's window may
  open by itself once, only just after a page load or reload (owner decision
  2026-12-23), under `maySignInNow()` in `src/lib/driveSignIn.ts`: never later in
  that page load (idle, returning to the tab, or a sign-in that runs out while the
  page is open), while timing, in Training, in a dialog or other operation, hidden,
  offline, after any input, or while another tab is signed in or asking. A blocked window shows a row with
  **Sign in**; a closed one is not reopened. Signing in never authorizes or offers
  restoration. Check for an unfinished upload before an automatic backup. Suspend
  automatic backup during the review; dismissal or failure keeps the pending
  count but does not itself start an upload.
  An automatic backup also waits for three seconds without input. A transfer that
  moves no data for 30 seconds stops. Cancel is allowed until the generation
  switch; a stopped upload keeps its sealed copy for Retry. That switch compares
  every stored record of the active generation in the same transaction and
  refuses if any differs. File restore and csTimer import use the same staged
  switch. `src/lib/backupWorker.ts` seals, exports and opens backups, with the
  page as fallback; both run the same checks.
  A restore must never start an upload. A failure before that pointer leaves
  the previous data in place. Replace-only restore is the default for local
  files and Google Drive restores. Explicit local backup merging (`Merge from file`,
  `src/lib/backupMerge.ts`) and Drive restore auto-merge (when a confirmed Drive
  backup both shares history with local data and adds new records) are gated
  behind **Settings → Data & backups → Experimental** (`experimentalBackupMerge`,
  default `false`). When enabled, they combine
  sessions/solves, Training v1, and matches v1 without duplicating solves,
  keeping local settings intact and never reviving the retired background cloud
  merge protocol. Solves match by ID first, then one-to-one by
  `(event, createdAt, rawMs, scramble, phaseSplitsMs)`. Retention keeps the newest 10 verified files in
  that namespace and never selects `cubelab-backup-*` or `cubelab-training-*`.
  The automatic schedule (default off) and the three backup-after-PB switches (single,
  ao5, ao12; default on, owner decision 2026-12-21) are device-local and are not part of a backup. Do not describe the upload, retention, or restore as a cross-file
  transaction or as protection against every kind of data loss. Use the sync
  skill for the backup, restore, and recovery contracts.
- **Use the event registry.** `src/lib/events.ts` owns event IDs and scramble/3D
  mappings; use official `cubing.js` scrambles for WCA events and relay legs. Local practice generators live in `src/lib/practiceScramble.ts`. N×N puzzles use scramble-derived
  2D nets and the palette in `src/lib/cubeColors.ts` (standard unless the person chose colors); the FTO uses its
  own net (`src/lib/ftoNet.ts`). MBLD scrambles hold numbered lines
  (`src/lib/multiScramble.ts`) and are drawn one cube at a time. Other non-cube puzzles show the honest
  2D-unavailable state and their correct 3D puzzle where available. Preserve PG3D, panel
  interception and end-of-gesture layout persistence.
- **Keep seeds honest.** After a `cubing.js` update or any edit to the scramble
  generators, run `src/lib/scrambleSeed.test.ts` and `e2e/scramble-seed.spec.ts`.
  If a saved scramble differs, raise `SEED_VERSION` and save new ones by running
  both with `SAVE_SEED_SCRAMBLES=1` (Playwright with one worker). Never save new
  scrambles without raising the version. Then set `SEED_CUBING_VERSION`.
- **Preserve established UI behavior.** Global preferences live in Settings;
  per-session override/clear/delete live in the session gear. Destructive
  confirmations use the shared hold-to-confirm button
  (`src/components/HoldToConfirmButton.tsx`); do not reintroduce typed
  phrases. Keep explicit import preview/confirmation. Keep focus containment
  and restoration, tokenized themes and the pre-paint theme bootstrap.
- **Protect production workers/offline use.** Retain cubing worker chunk isolation
  and `modulePreload: false` in `vite.config.ts`. Build/PWA changes require
  production offline verification; a dev-server check cannot establish it.

## Skills

Load the relevant workflow from `.opencode/skills/` when its task applies:

| Skill | Activate for |
| --- | --- |
| `cubelab-architecture` | Ownership questions, cross-layer features and refactors |
| `cubelab-sync-safety` | Sync, storage migration, import/restore, recovery, cleanup and reconciliation |
| `cubelab-timer-testing` | Timing/input behavior, exact-once recording and stop-response regressions |
| `cubelab-chart-performance` | Statistics, Time Trend, PB details and large-history profiling |

Combine skills when boundaries overlap. The installed `vercel-react-best-practices`,
`web-design-guidelines` and `frontend-design` skills in `.agents/skills/` cover
shared frontend guidance; do not duplicate their manuals here. Playwright
conventions are in `playwright.config.ts` and `e2e/`; no separate Playwright skill
is tracked in this repository.

## Verification

Commands are run from the repository root after `npm ci`. A supported Node.js
release and npm must be available; the verified primary environment is Arch
Linux/KDE Plasma/Wayland with the official `nodejs` and `npm` packages. Do not assume the
old `~/.nvm/versions/node/v22.23.2` path; no nvm setup is required. Playwright
runs use **four workers** by default in agent commands; this user preference
supersedes older one-worker examples in dated documents. Keep separate suites
sequential:

```bash
npm run dev              # Vite development server
npm run typecheck        # TypeScript
npm run lint             # Oxlint
npm test -- <test-file>  # focused Vitest coverage; npm test runs all
npm run build            # production build and PWA
npm run test:e2e -- <spec-file> --project=chromium --workers=4
```

Playwright browser binaries are not installed by `npm ci`. Install Chromium
with `npx playwright install chromium` and use the Arch package list in the
development guide; do not assume Debian/Ubuntu `install-deps` behavior.

**Test on a virtual display unless the owner says otherwise.** Never open a
headed browser window on the owner's desktop for testing, profiling or
recording. Headless runs need no display. For headed checks, start an offscreen
KDE compositor in its own D-Bus session and point the browser at its socket
with `DISPLAY` unset (Firefox: `WAYLAND_DISPLAY=<socket> MOZ_ENABLE_WAYLAND=1`):

```bash
dbus-run-session -- env -u DISPLAY kwin_wayland --virtual --width 1920 --height 1080 --socket wayland-cubelab-test --no-lockscreen --no-global-shortcuts --no-kactivities
```

Stop the compositor when the checks finish. See the development guide for details.

**Tests must be silent.** Nothing may play sound on the owner's speakers.
`playwright.config.ts` mutes every browser; keep that in any other config or script.

Use a tiered workflow so routine work does not saturate the CPU:

| Change | Required verification |
| --- | --- |
| Documentation, copy, or minor CSS/visual-only UI | Inspect the affected view manually. Run a focused Vitest/Playwright case only when the change can affect behavior. |
| Logic, storage, statistics, import, sync, or another non-visual behavior | `npm run typecheck`, `npm run lint`, and the affected Vitest files. Add the owning regression before editing. |
| Major cross-layer feature or refactor | Focused Vitest plus the Playwright specs covering the affected flow, normally Chromium and `--workers=4`. Add other engines only when the change is engine-sensitive. |
| Significant release or explicitly requested full browser pass | `PLAYWRIGHT_WORKERS=4 VITE_DRIVE_MOCK=true npm run check` once, after the focused checks pass. This selects all three Playwright projects; a Chromium-only Arch setup must use focused `--project=chromium` runs. |

Do not run the entire Playwright suite after every change. Reserve the full
suite for significant releases, broad refactors, or an explicit request. During
normal development, target the relevant specs in one browser with `--workers=4`; never
run multiple browsers or test suites concurrently. Do not rerun a passing test
unless relevant code or configuration changed.

Never omit the focused tests required for destructive paths: saves, solve/session
deletion and Undo, native import/replacement, csTimer import, backup restore,
storage migration, or Google Drive backup, restore, and retention. Run the
affected unit and browser cases even when a full suite is otherwise unnecessary.

After a focused browser run, `npm run build` restores normal production output if
the run used mock Drive. Playwright uses Chromium, Firefox and WebKit on
`127.0.0.1:4173`. Its server command builds with mock Drive; a reused preview
skips that command, so build with `VITE_DRIVE_MOCK=true` first when reusing a
server. Keep existing skips visible.

Documentation-only edits need link/path/command checks, skill validation when
changed, and `git diff --check`; a full application rebuild is unnecessary.
`npm run validate:drive` refuses to run. The old harness was removed with the
merge protocol. The manual procedure is
[docs/development/LIVE_DRIVE_VALIDATION.md](docs/development/LIVE_DRIVE_VALIDATION.md).
Do not run it without explicit authorization. Never print or commit credentials
or add a live account check to ordinary checks or CI.

Always report exactly which commands/tests ran, which were intentionally skipped,
and why.

## Versioning

The displayed release version lives only in `src/release.json` and is formatted as
`MAJOR.FEATURE.YYMMDD:PATCH` (for example `0.01.261121:2`). `YYMMDD` is the
Toronto date of the last production release. Every production push records a
release. A patch release on the same date increments `PATCH`; a patch release on
a later date starts that date at `PATCH` 1. A feature release increments
`FEATURE`, sets the release date, and resets `PATCH` to 0; its first follow-up
patch is `:1`. If no release is made on a day, the record keeps the previous
release date and patch. Do not increment `MAJOR` without explicit administrator
approval. Update the release record (and therefore the footer plus Settings →
About) whenever a release is recorded; ordinary commits, tests and builds do not
otherwise bump it. Every release, patches included, also adds its entry at the top
of `src/versionHistory.json` in the release commit (owner decision 2026-12-28): the
version, a short title and a change log in plain words for people who use CubeLab.
Run `npm test -- src/lib/versionHistory.test.ts` before the push; it fails without
the entry.

## Documentation and delivery

- `README.md`: product behavior, setup, controls and architecture.
- `STATUS.md`: current implementation checkpoint, latest dated verification,
  immediate tasks and profiling matrix. Record new results here once.
- `KNOWN_LIMITATIONS.md`: current risks, boundaries and unverified areas.
- `ROADMAP.md`: retained follow-ups and delivery expectations.
- `docs/development/ARCH_LINUX.md`: verified Arch Linux/KDE Plasma/Wayland setup,
  Playwright prerequisites and local troubleshooting.
- `AGENTS.md`: shared rules; skills: specialized workflows and source/test maps.

Update the documents affected by a change; avoid copying status/test counts into
every file. Consult archived records only for historical decisions or evidence.
Do not keep new per-session handoff files or append repetitive milestone logs.
Do not commit dependencies, build/browser output, scratch files or secrets.
Before delivery, inspect the diff/status and state what changed, what passed,
what was not tested, remaining limits and whether changes were committed/pushed.
