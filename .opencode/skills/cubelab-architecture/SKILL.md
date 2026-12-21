---
name: cubelab-architecture
description: Navigate CubeLab ownership and plan changes spanning React UI, hooks, domain logic, persistence, events, or the Vite/PWA build. Use for architecture questions, cross-layer features, and refactors; skip for isolated styling changes.
---

# CubeLab architecture

Paths below are relative to the repository root. Read `AGENTS.md` for shared rules and `STATUS.md` for current scope; this skill is a code map, not authorization for roadmap features.

## Locate ownership

| Task | Read first | Existing regression coverage |
| --- | --- | --- |
| Wiring, global Space, modal locks, solve completion | `src/App.tsx`, `src/types.ts` | `e2e/timer.spec.ts`, `e2e/cross-tab-timing.spec.ts` |
| Timing transitions vs live display | `src/timer/machine.ts`, `src/hooks/useTimer.ts`, `src/hooks/useRunningElapsed.ts`, `src/components/TimerStage.tsx` | `src/timer/machine.test.ts`, `src/hooks/useTimer.test.ts`, `src/components/TimerStage.test.tsx` |
| Sessions, merge/split transfers, ordering, summaries, comments, settings, IndexedDB authority | `src/lib/sessions.ts`, `src/lib/sessionTransfers.ts`, `src/hooks/useSessions.ts`, `src/hooks/useSettings.ts`, `src/lib/storage.ts`, `src/lib/repository/`, `src/components/MergeSessionsDialog.tsx`, `src/components/SplitSessionDialog.tsx` | `src/lib/sessions.test.ts`, `src/lib/sessionTransfers.test.ts`, `src/hooks/useSettings.test.ts`, `src/lib/storage.test.ts`, `src/lib/repository/repository.test.ts`, `src/components/SessionSettingsDialog.test.tsx`, `src/components/MergeSessionsDialog.test.tsx`, `src/components/SplitSessionDialog.test.tsx`, `e2e/session-management.spec.ts` |
| Import/export and confirmation | `src/lib/backup.ts`, `src/lib/portableBackup.ts`, `src/lib/training/backupSection.ts`, `src/lib/csTimerImport.ts`, `src/components/DataDialog.tsx`, confirmation handlers in `src/App.tsx` | `src/lib/backup.test.ts`, `src/lib/portableBackup.test.ts`, `src/lib/csTimerImport.test.ts`, `src/components/DataDialog.test.tsx`, `e2e/timer.spec.ts`, `e2e/training-backup.spec.ts` |
| Complete Google Drive backup, schedule and restore | `src/lib/fullBackup.ts`, `src/lib/fullBackupDrive.ts`, `src/lib/backupSchedule.ts`, `src/lib/presentationBackup.ts`, `src/hooks/useFullDriveBackup.ts`, `src/components/FullDriveBackupDialog.tsx`, `src/components/DriveRestoreDialog.tsx`, generation restore in `src/lib/repository/repository.ts` | `src/lib/fullBackup.test.ts`, `src/lib/fullBackupDrive.test.ts`, `src/lib/backupSchedule.test.ts`, `src/lib/repository/repository.test.ts`, `src/components/DriveRestore.test.tsx`, `e2e/full-backup.spec.ts` |
| Local deletion records for Undo | `src/lib/localDeletions.ts`, `src/lib/trainingDeletion.ts`, `src/hooks/useLocalDeletions.ts` | `src/lib/trainingDeletion.test.ts`, `src/lib/pendingCompletion.test.ts`, `src/lib/solveRecovery.test.ts` |
| Training workspace, controller and reporting | `src/lib/training/`, `src/hooks/useTraining.ts`, `src/components/TrainingPage.tsx`, `src/components/training/` | `src/lib/training/`, `src/components/TrainingPage.test.tsx`, `src/hooks/useTraining.test.tsx`, `e2e/training.spec.ts`, `e2e/training-integrated.spec.ts` |
| Statistics and trends | `src/lib/stats.ts`, `src/lib/averageTrimming.ts`, `src/lib/timeTrend.ts`, `src/components/TimeTrend.tsx` | `src/lib/stats.test.ts`, `src/lib/timeTrend.test.ts`, `e2e/average-trimming.spec.ts` |
| Analytics dashboard, one-analysis navigation, filters and reporting | `src/lib/analytics.ts`, `src/lib/analyticsSettings.ts`, `src/components/AnalyticsPage.tsx`, `src/components/AnalyticsCharts.tsx` | `src/lib/analytics.test.ts`, `src/lib/analyticsSettings.test.ts`, `src/components/AnalyticsPage.test.tsx`, `e2e/analytics.spec.ts` |
| Events/MISC and scramble tools | `src/lib/events.ts`, `src/lib/scramble.ts`, `src/hooks/useScramble.ts`, `src/components/ToolPanel.tsx`, `src/components/ConfirmTimeTool.tsx`, `src/components/SessionTools.tsx`, `src/components/MetronomeTool.tsx`, `src/lib/metronome.ts`, `src/hooks/useSolveBeeps.ts`, `src/lib/cubeNet.ts`, `src/lib/multiScramble.ts`, `src/lib/ftoNet.ts`, `src/lib/ftoNetLayout.ts`, `src/lib/cubeColors.ts` | `src/lib/events.test.ts`, `src/lib/scramble.test.ts`, `src/lib/ftoNet.test.ts`, `src/components/ToolPanel.test.tsx`, `src/components/ConfirmTimeTool.test.tsx`, `src/lib/metronome.test.ts`, `src/components/MetronomeTool.test.tsx`, `src/hooks/useSolveBeeps.test.ts`, `e2e/draw-scramble.spec.ts`, `e2e/tools.spec.ts` |
| Panel layout, tool selection and appearance | `src/lib/tools.ts`, `src/lib/toolPanelLayout.ts`, `src/hooks/useToolPanelLayout.ts`, `src/hooks/useToolPanelOpen.ts`, `src/hooks/useCurrentTool.ts`, `src/components/AppearanceControls.tsx`, `src/hooks/useTheme.ts` | `src/lib/toolPanelLayout.test.ts`, `src/hooks/useCurrentTool.test.ts`, `src/components/ScramblePanel.test.tsx`, `src/components/ToolPanel.test.tsx`, `e2e/tools.spec.ts`, `e2e/accessibility.spec.ts` |
| Theme/bootstrap and production workers | `src/index.css`, `index.html`, `src/hooks/useTheme.ts`, `src/lib/theme.ts`, `vite.config.ts` | `src/lib/theme.test.ts`, `e2e/accessibility.spec.ts`, offline scenario in `e2e/timer.spec.ts` |

## Follow a change through its boundaries

1. Choose the owning row. Read the implementation and its tests before editing. Keep domain transitions/calculations in pure modules; hooks coordinate state and side effects; components render and adapt input. `src/App.tsx` connects them.
2. For a persisted field, trace its type, default/parser/migration, mutation metadata, backup round trip and sync merge. Session preference keys also live in `src/lib/sessionPreferenceKeys.ts`; global setting keys live in `src/lib/settingsMerge.ts`. Local panel preferences are separate from synchronized settings. Training uses its own v1 store, the optional native `training` section, and the separate `cubelab:training-sync:v1` ledger; never route it through solve snapshots or `cubelab:sync:v1`.
3. For an event change, trace the registry through scramble generation, storage/import validation and both visualizations. `cubeSize` selects the N×N net and `hasScrambleNet` says whether any 2D net exists; `puzzleId` selects the 3D puzzle. Follow the event rules in `AGENTS.md`.
4. Distinguish current state from presentation: `src/App.tsx` uses `src/hooks/usePostPaintValue.ts` for insights, guarded by session ID. Follow the timer/chart skills if changing this boundary; use the sync skill for data replacement or durability.
5. Run the focused tests from the relevant row using `npm test -- <test-file>`. For behavior changes, finish the verification chain in `AGENTS.md`. Build/worker changes also need the production offline scenario; a dev-server check cannot exercise it.

State the affected owners, data path, tests actually run and remaining limits. Do not copy generic React, design or Playwright tutorials into this map.
