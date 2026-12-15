# Spec: finish the baaki to waves on-device migration

Status: proposal, not implemented. Owner: Madan. Written 2026-12-15 against `main` at `e5633ae3e`.

## 0. What is already true (read this first)

The rename is mostly done in code. Two JS modules already move the old names on every launch:

- `apps/mobile/src/lib/legacyKeys.ts` moves 13 keys (`baaki.*` and web `baaki:*` to `waves.*`) and sweeps 1 retired key. Each move is "copy to new only if new is empty, then delete old". Readers `await legacyKeysMigrated` before reading (language, theme, lock, device id, sync network, session replay, app status, web driver). `onboardingSeen` deliberately does not wait, because that key is retired.
- `apps/mobile/src/sync/legacyDatabase.ts` moves `baaki.db`, `-wal`, `-shm`, `-journal` to `waves.db*` inside `Documents/SQLite`, only into an empty slot, before `SQLite.openDatabaseAsync` in `sync/driver.ts`.

Everything else on the device is already named `waves.*`, `waves:*` or `waves-*.db`. So this spec does not rename anything new. It (a) hardens the two existing migrations to the guarantees below, (b) keeps an old copy for one release, and (c) removes the legacy code once `app_releases.minimum_version` allows it.

## 1. Inventory

### 1.1 Entries that still carry the old name (15)

| #   | Store                             | Name                                        | Value                         | Already migrated by   | Safe to move?                                           |
| --- | --------------------------------- | ------------------------------------------- | ----------------------------- | --------------------- | ------------------------------------------------------- |
| 1   | AsyncStorage                      | `baaki.language`                            | locale code                   | legacyKeys            | yes                                                     |
| 2   | AsyncStorage                      | `baaki.theme_scheme`                        | scheme                        | legacyKeys            | yes                                                     |
| 3   | AsyncStorage                      | `baaki.sync_network`                        | wifi/any                      | legacyKeys            | yes                                                     |
| 4   | AsyncStorage                      | `baaki.session_replay_consent`              | consent flag                  | legacyKeys            | yes, but a lost value re-asks for consent (fail closed) |
| 5   | AsyncStorage                      | `baaki.release_policy`                      | cached `app_releases` row     | legacyKeys            | yes, it is a cache                                      |
| 6   | AsyncStorage                      | `baaki.update_dismissed`                    | dismissed version             | legacyKeys            | yes                                                     |
| 7   | AsyncStorage (web: localStorage)  | `baaki:mirror`                              | web driver ledger copy        | legacyKeys            | **careful**: holds unsynced writes                      |
| 8   | same                              | `baaki:cursors`                             | sync cursors                  | legacyKeys            | careful: must move with 7                               |
| 9   | same                              | `baaki:queue`                               | unsent mutation queue         | legacyKeys            | **careful**: losing it loses user data                  |
| 10  | same                              | `baaki:drafts`                              | autosaved drafts              | legacyKeys            | careful                                                 |
| 11  | SecureStore (Keychain / Keystore) | `baaki.device.id`                           | device id                     | legacyKeys (`secure`) | **value must not change**: the two-device cap counts it |
| 12  | SecureStore                       | `baaki.app_lock_enabled`                    | lock flag                     | legacyKeys (`secure`) | a lost value turns the lock off silently                |
| 13  | SecureStore                       | `baaki.app_lock_grace_seconds`              | grace seconds                 | legacyKeys (`secure`) | yes                                                     |
| 14  | AsyncStorage                      | `baaki.onboarding_seen`                     | retired intro flag            | swept, never moved    | n/a, delete only                                        |
| 15  | SQLite                            | `baaki.db` + `-wal` + `-shm` (+ `-journal`) | the whole local ledger mirror | legacyDatabase        | **careful**: see 3.3                                    |

Rows 7 to 10 are the web driver's store (`driver.web.ts`, `localStorage` on the web app). On a phone, `baaki:*` was never written (the phone uses SQLite), so on phones those four are no-ops.

### 1.2 Names that never carried the old name (no migration, listed so nobody renames them)

About 100 `waves.*` and `waves:*` AsyncStorage keys (backup, nudges, push prompts, analytics, E2EE meta `waves.e2ee.meta.*`, `waves.e2ee.device-id.*`, `waves:e2ee:*`, forecast, widget intro and so on); the SecureStore slots `waves.mirror.dek.v1` (row cipher key for `waves.db`), `waves.e2ee.dek.v1`, `waves.e2ee.device.v1` and the per-profile ring, pending-rotation, pending-announcement and install slots in `e2ee/deviceKey.ts`, plus `waves.personal.backup.key` (recovery key); the other databases `waves-forecast.db`, `waves-sms-drafts.db`, `waves-messages.db`.

Do not rename these. The row cipher key and the E2EE keys are bound to their slot names and, on iOS, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` keeps them out of backups, so a rename would strand ciphertext.

### 1.3 Shared containers (widgets, watch, App Clip, Wear)

None uses the old name, so nothing in them needs migrating today:

- iOS App Group `group.app.wavs.mobile` (`app.json`, clip and share targets): UserDefaults key `clipHandoff`, and the share extension's container files.
- Clip: `UserDefaults.standard` key `lastGroupId` (the clip's own sandbox).
- Watch: `UserDefaults.standard` keys `phoneCurrency`, `audioVoice`.
- Android Wear relay: SharedPreferences file `waves_relay` (`plugins/withWavesWear.js`).
- Android widgets: private files dir `widget-voice/` (`plugins/withWavesWidgets.js`, read by `src/lib/widgetVoiceInbox.ts`).

If a future rename touches any of these, the rule in section 2.4 applies: readers try the new name, then fall back to the old one.

## 2. Design

### 2.1 One step, one marker

On first launch of the release that carries this change, run a single `migrateStorage()` before any storage read. It is idempotent and guarded by the marker `waves.storage_migrated=1` (AsyncStorage on phone, localStorage on web). Behaviour:

1. If the marker is `1`, return immediately. No reads of old names.
2. Otherwise run 2.2 (keys), then 2.3 (database). Never throw; never show UI.
3. Write the marker only when every step ended in "done" or "nothing to do". A step that failed leaves the marker unset, so the next launch retries.

Every current reader of `legacyKeysMigrated` keeps awaiting the same exported promise, so no reader changes. The promise now resolves after the marker check.

### 2.2 Keys: copy, verify, then delete

For each of the 14 keys (13 moves plus the retired one):

1. Read old. If null, skip.
2. Read new. If new exists, keep new (new wins, as today) and go to step 5.
3. Write new = old, from the exact string read (no parsing, no trimming, no re-encoding).
4. **Read new back and compare with old. If different or the write threw, stop for this key and leave old untouched.** (Today the code deletes old right after a write that returned without error. It never reads back.)
5. Delete old, except as set out in section 4 (keep for one release).

`baaki.device.id` and every secure key keep the exact same value (a byte-for-byte copy within the same Keychain/Keystore, same `keychainAccessible` class as the source). A mismatch on read-back means the old key stays and the app keeps using the old value through the fallback read in 2.4 until a later launch succeeds.

### 2.3 Database: checkpoint, close, rename, open, check, roll back

Runs only if `baaki.db` exists. Steps, in order:

1. If `waves.db` also exists, open it read-only and count rows in the ledger tables. If it holds rows, it is real: do nothing to either file, log a Sentry breadcrumb, stop (never overwrite a real database). If it holds no rows (for example an empty file created by a build that opened the new name before the move shipped), park it as `waves.db.empty-<timestamp>` and continue. Today `next.exists` silently strands the real ledger in `baaki.db`; this closes that gap.
2. Open `baaki.db` and run `PRAGMA wal_checkpoint(TRUNCATE)` so the WAL is empty and the main file is complete. Close the connection.
3. Move `baaki.db` to `waves.db`, then `-wal`, `-shm`, `-journal` where they exist. If any move fails, move the already moved files back and stop (marker unset).
4. Open `waves.db` and run `PRAGMA integrity_check` and a row-count read of the mirror table, and confirm the row cipher still opens one row (the DEK `waves.mirror.dek.v1` has not changed).
5. If step 4 fails: close, move every file back to `baaki.db*`, delete a half-made `waves.db*` only if it was created by this run, leave the marker unset. The app then opens `baaki.db` (see 2.4) so the user never sees an error and never loses data.
6. If step 4 passes: leave `baaki.db` in place per section 4.

Disk guard: step 3 is a rename on the same volume, so it needs no extra space. Section 4's retained copy does, so it is only made if free space is at least twice the file size; otherwise skip the copy and rely on steps 1 to 5.

### 2.4 Readers fall back to the old name

Anywhere a store is read, read the new name first, then the old one:

- Phone SQLite: `driver.ts` opens `waves.db`. If the migration left the database at `baaki.db` (step 5 failed), open `baaki.db` for this run.
- Keys: the existing readers read the new name. For rows 11 to 13, a missing new key falls back to a read of the old key.
- Shared containers (section 1.3): any future renamed key is read new-then-old by the target that consumes it (Swift `UserDefaults`, Kotlin `SharedPreferences`, widget file reader).

### 2.5 Never lose data, never show an error

All failure paths end in "old data still where the old build left it, marker unset, retry next launch". No Alert, toast or Sentry error event beyond one breadcrumb per failed step. After three failed launches, stop retrying for 7 days to avoid a boot loop of heavy I/O, and record a counter in Sentry breadcrumbs only.

## 3. Keys whose value cannot safely move (flagged)

- **`baaki.device.id`**: the value must be identical or the two-device cap treats the phone as a new device. Movable only as an exact copy; if the read-back differs, do not delete the old one. Not safe to regenerate.
- **`baaki.app_lock_enabled`, `baaki.app_lock_grace_seconds`**: moving is fine, but a failed move that is then read as "missing" turns the lock off silently. The fallback in 2.4 must read the old key, so a failure fails closed (lock stays on).
- **`baaki:queue`, `baaki:mirror`, `baaki:drafts`, `baaki:cursors` (web only)**: not unsafe to move, but the four must move as a set: a cursor ahead of the mirror skips server rows. Move all four or none (copy all, verify all, then delete all).
- **Keychain items with `THIS_DEVICE_ONLY` accessibility** (the E2EE ring and `waves.mirror.dek.v1`): these are not part of this migration and must not be copied or renamed. A copy to a differently accessible class would put key material into backups.

No key found that cannot move at all; the three above are the ones where a naive move can lose or reset something.

## 4. Downgrade safety

Recommendation: keep the old copy for exactly one release.

- Keys: do not delete old keys in 2.2 step 5 in the first release. Delete them in the next release, after the marker has been `1` for a launch. Keys are tiny, so there is no cost.
- Database: keep `baaki.db` as the retained copy only if the disk guard in 2.3 allows it; use a copy (not a hard link: SQLite writes in place and would change both). Delete it in the next release.
- Caveat to accept in writing: after a downgrade, the older build opens the retained `baaki.db`, which is stale and misses everything done since. On the next upgrade, step 1 finds a real `waves.db`, so it wins and the downgrade-era edits in `baaki.db` are discarded. This is why only a short window is recommended, and why the sync server (not the retained copy) stays the source of truth. A user who downgrades loses only unsynced offline writes made on the old build.

## 5. Tests

Unit (vitest, `apps/mobile/test`, extending `legacyKeys.test.ts` and `syncLegacyAndWebRetention.test.ts`):

- Marker set means zero old-name reads.
- Old only: copied, verified, old kept (release N) then removed (release N+1).
- Old and new both present: new wins; old removed on N+1.
- Write throws; read-back mismatch: old untouched, marker unset, retry succeeds.
- Secure keys: `baaki.device.id` value byte-identical after the move.
- DB: WAL non-empty before the move still has every row after; kill between two renames resumes; empty `waves.db` plus real `baaki.db` takes the real one; real `waves.db` plus `baaki.db` leaves both alone; failed `integrity_check` rolls back and the app opens `baaki.db`; disk guard skips the copy.
- Web: the four `baaki:*` keys move as a set or not at all.

E2E (Maestro, in `e2e/`, run in GitHub): install the **current store build** (Android release APK and iOS build from the store), create a group with an expense, an offline draft and an unsent queued write, set app lock and a non-default theme and language, then install the new build over it (`adb install -r`, or the iOS equivalent) and assert: same expenses, the queued write syncs, lock still on, theme and language kept, same device id in Settings, no error UI. A second flow kills the app mid-launch right after install and relaunches.

## 6. Removal of the legacy reads

Delete the `MOVES`, `RETIRED` tables, `legacyKeys.ts`, `legacyDatabase.ts`, the 2.4 fallbacks and their tests only when `app_releases.minimum_version` is at or above the release that first ran this migration (every supported build has therefore run it and the marker is set). Bump `app_releases` per the usual release rule. Also drop `baaki.db*` and the old keys' retained copies at that point.

## 7. Release plan

This ships in the next store release together with whatever native changes it carries. Do not cut a build just for it. Note for the owner: the migration is plain JS and expo-sqlite/expo-file-system APIs that already exist in the current native runtime, so it would also be OTA-able; the instruction is to attach it to the next store build, which keeps one rollout path and lets the Maestro upgrade flow run against the real store binary first.

## 8. Open questions

1. How many installs still hold `baaki.*` keys? The first-party events could tell us whether anything real is left to migrate. If it is near zero, section 6 can come sooner and this reduces to deleting the code.
2. Is a retained 2x database copy acceptable on low-storage phones (assumed no: guarded by the disk check)?
