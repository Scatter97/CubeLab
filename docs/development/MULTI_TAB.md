# Multi-tab storage review

## M0 — hazards and ownership

Two repository instances could both report success after replacing the same
100-solve block. An in-memory revision or queue belongs to just one document.
The fresh read and write need a common exclusion boundary. The UI may lag.

| Source | Mutation and hazard | Protection |
| --- | --- | --- |
| useSessions, recovery and Undo | delayed saves, direct edits, appends, transfers | diff against the submitting view, rebase by ID, reject stale structural edits |
| useSettings | effect saves all fields | change only submitted fields |
| TrainingController | checkpoints, attempts and single active visit | rebase attempts by ID, preserve validation, refuse invalid overlapping visits |
| bootstrap, csTimer migration | startup recovery, archive and inactive generation removal | serialize startup and generation access |
| useDurableReplacement | staged native import and csTimer import | exclusive activity lock, existing journal and Drive lock |
| useFullDriveBackup | review, snapshot, upload, recovery and retention | serialize uploads, recheck schedule and revision, exclude timing during activation |
| siteReset | global erase | exclusive activity lock and existing reset signals |

The legacy exclusive lock must conflict with the new shared compatibility lock.
Never use BroadcastChannel as evidence of durability. Observe commit order,
not wall clocks. Preserve a tab's session across peer updates. The last choice
can remain a default for a newly opened tab.

## Format and rollback decision before implementation

Keep sessions v7, settings v15, Training v1, IndexedDB database v1 and both
backup formats. Add a local meta record for revision v1. Missing means revision
zero. Reject unknown versions and malformed values. Write the revision in the
same transaction as content, including generation activation. No portable
payload, credential, archive or recovery journal needs the revision.
A failed transaction must leave both unchanged. Older builds ignore this
metadata. Close every tab before rollback or upgrading again. A fresh open
must always validate the full active generation, even at revision zero.

## Verification plan

Use synthetic fixtures, stale independent repositories, transaction aborts,
fresh reopens, 100-record boundaries, same-field and disjoint changes,
deletions, and browser tests with multiple pages in one isolated context.
Measure the single-writer path separately from contended refreshes.

## Integration — December 14, 2026

Release 0.07.261214:0 includes both legal-page updates through master 95c7eda.
The standalone legal pages remain independent of application startup.

## Local metadata

The schedule keeps its existing v1 shape and moves into local IndexedDB meta
under backupSchedule. The original localStorage value seeds a missing record
and is maintained as a display and rollback projection. The solve transaction
advances the count only for new timer IDs. There is no change to Drive data.
Do not use a stale projection to authorize an automatic upload. Recheck the
authoritative schedule under the uploader lock.

Native staging writes a local tabReplacement barrier (the numeric revision of
the stage) in the same transaction as its session write. An instance behind
that barrier must reopen, including after rollback. Drive replacement checks
the generation pointer instead. No broadcast can itself authorize a reload.

A Training save also compares the stored canonical bytes with the last committed
or adopted bytes, under the writer lock. The revision only covers writers that
advance it. A mismatch refuses the save and keeps the draft for recovery.

Session and settings saves make the same comparison inside their write
transaction, so nothing can change between the comparison and the write. They
compare only the records being replaced: the collection record and the touched
solve blocks, or the settings record, exactly as last read or written. A
mismatch aborts the transaction, leaves the revision unchanged and dispatches
`cubelab:stored-data-changed`. Unsaved timer solves go to the pending-completion
buffer, which the next load replays onto the changed collection. Other unsaved
edits are not buffered.

A Drive restore or file import compares every record of the active data, Training
included, inside the transaction that switches to the new copy. It also carries the
revision the person reviewed: a restore from when its review opened, a backup file
import from when its confirmation opened. A later revision refuses the replacement
and asks again. An additive import (csTimer, setup) carries the collection it was
built from instead, and is refused unless that is still the saved one.

## Google sign-in

A token belongs to one tab. A signed-in tab holds the Web Lock
`cubelab-google-sign-in` shared. Before a tab opens Google's window by itself it
takes the lock exclusively with `ifAvailable`, and releases it when the window
is blocked, closed or answered. So at most one such window is open, and none
while another tab is signed in. A click on **Sign in** does not need the lock.
