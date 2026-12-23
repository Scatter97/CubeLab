# Live Google Drive validation

Do not run this procedure unless the owner explicitly authorizes a live account
check. `npm run validate:drive` refuses to run. The old automated harness was
removed with the merge protocol. Use a dedicated test Google account, a
short-lived `drive.appdata` token, and no real solve history. Never print or
commit the token.

IndexedDB on each browser is the only application-data authority. Drive stores
immutable `cubelab-full-backup-<uuid>.json.gz` files in the app-data folder.
Success means the upload was verified, by Google's SHA-256 checksum or by reading
the bytes back, and marked complete. A failure
before the restore pointer changes leaves the previous local data in place.

Use two browsers, or one browser with two profiles. Call them Device A and
Device B. Put a distinctive solve comment on A, such as `live-a`, and a
different one on B, such as `live-b`. Keep the timer idle before every backup
or restore.

## 1. Manual upload

On Device A, connect Google Drive from Settings. If the restore offer appears
because backups already exist, choose **Restore later**, then **Backup now**.

Pass when the dialog lists one new `cubelab-full-backup-<uuid>.json.gz` file
and the status says the upload was verified. The local solves are unchanged.
Files named `cubelab-backup-*` or `cubelab-training-*`, if any already exist,
are still present. In the browser's network panel, the upload response should
hold a `sha256Checksum` and no download (`alt=media`) should follow. If one does,
the backup is still safe, but record that Google returned no checksum.

## 2. Automatic backup

On Device A, set automatic backup to every 25 solves. Record 24 timer solves,
including one +2 and one DNF. Confirm that no new backup file appears. Record
the 25th timer solve.

Pass when exactly one new verified file appears. Record one more solve and
confirm that file count does not grow. An edit, a delete, an import, or a
Training attempt must not increase the count. Turn automatic backup off before
the next section.

## 3. Two-device restoration

On Device B, connect the same account. The restore popup must show A's verified
files, with the newest selected. Select an older file if available; B must still
show `live-b`. Choose **Restore later** and verify the account remains connected,
local data and the backup list are unchanged, and no new upload appears. Close
and reopen the Drive dialog; the connection offer must not reappear.

Check the replacement explanation beside the list and click the date or device
label on A's row. B must still show `live-b`. Click **Restore** on A's backup
and check the current/backup counts and replacement warning in the CubeLab
confirmation. Cancel it and verify B still shows `live-b`. Open it again and
click **Restore backup** (no typed text). Check that progress is visible and
further Restore clicks are disabled during the operation.

After success, B shows `live-a` and no longer shows `live-b`. Reload B and
confirm the same result. Check that the Drive file list has gained no upload.
Repeat from **Already Use CubeLab?** in a fresh test profile. Connecting and
browsing must leave that profile empty. The same Google connection offer must
appear; choose A's backup and click **Restore backup** in the offer itself,
without a second dialog. Finish the device step, and check for `live-a` after
reload. In another fresh profile, **Restore later** must continue without
restoring while leaving the account connected.

## 4. Retention

On Device A, create verified backups until more than 10 complete
`cubelab-full-backup-*` files exist. The newest 10 remain. The file just
verified remains even if that briefly leaves more than 10. No
`cubelab-backup-*` or `cubelab-training-*` file is deleted. If the file list
cannot be read, nothing is deleted and the new backup still stands.

## 5. Failed upload recovery

Interrupt one upload after it starts and before the dialog reports verification.
Use airplane mode, a cancelled request, or a rejected token. Local solves must
still be the solves from before the attempt.

Pass when the dialog reports a retryable failure, or a mismatch that tells you
not to replace the unfinished file. Retry **Backup now** after the connection
returns. The retry either finishes the same prepared file after it is verified or creates a new verified file. It must not mark a mismatched upload
complete. Local data must still match the pre-failure solves unless you
explicitly recorded new ones.

Stop when these five checks are recorded. Disconnect the test account. Do not
delete unrelated Drive files by hand to make the result look cleaner.
