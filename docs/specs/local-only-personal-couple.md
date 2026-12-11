# Local-only Personal and end-to-end Couple

Status: draft for owner review, 2026-12-11. No app code in this PR.

## 1. Problem

Personal and Couple money data sits on our servers in readable form. Staff, a leaked database or a subpoena can read it. Personal is the most private thing in the app. The owner wants the WhatsApp model: the phone is the home of the data, the server only carries sealed messages.

## 2. Decisions (owner, 2026-12-11)

1. Couple spaces (groups of type `couple`): every record travels end-to-end encrypted, phone to phone. The server holds ciphertext only until the partner's devices collect it, then deletes it. Reuse the E2EE mailbox that couple rentals already use.
2. Personal space: stored only on the phone. Existing server rows move down to the phone, then are deleted from the server.
3. The web app loses Personal and Couple. A phone-linked web companion comes later.
4. Phone backup (Drive backup and recovery key) is ON by default for these spaces. Users get a one-time notice and a settings line.
5. Build order: Couple first, then Personal.

Note on scope: the code treats `home` (Family) the same as `couple` in many places (`apps/mobile/src/e2ee/runtime.ts:194-196`, `packages/core/src/notifications/privacy.ts:12`). The owner memory says Family matches Personal and Couple. Open question 1 asks whether Family is in scope.

## 3. Current state

### 3.1 Couple today: two paths

| Data | Where it lives | How it syncs |
| --- | --- | --- |
| Rentals, tenancies, properties, vehicles, kids, loans, budgets, dates, investments, recurring (kinds in `packages/core/src/e2ee/merge.ts:98-270`) | Phone (`e2ee_records` SQLite table, `apps/mobile/src/sync/driver.ts:152`) | E2EE mailbox. Already works. |
| Shared expenses, settlements, group income plans, trip plan items, group recurring, members, activity | Server tables `expenses`, `expense_versions`, `expense_shares`, `settlements`, `group_income_plans`, `trip_plan_items`, `group_recurring_expenses`, `activity_log` (`SyncTable`, `packages/core/src/sync/protocol.ts:1140-1200`) | `/sync` edge function (`supabase/functions/sync/index.ts`, 3845 lines), offline queue `pending_mutations`, mirror `mirror_rows`, cursors `sync_cursors` (`driver.ts:115-136`) |

So half of Couple is already E2EE. The other half (the money core) is plaintext on the server, and the server does real work on it: balances, settle-up, recurring generation, push text, Ask.

Couple groups are normal `groups` rows with `type` couple or home (`packages/db/prisma/schema.prisma:309`, enum at line 26). Members, invites and roles are server-side rows. The mailbox needs them to know who may send to whom.

### 3.2 Personal today

| Data | Server table | Mobile read path |
| --- | --- | --- |
| Personal ledger (txn, recurring, loan, budget and wealth kinds) | `personal_records` (owner-scoped, `updated_seq`) | `apps/mobile/src/data/personal.ts`, `personalWealth.ts` |
| Captures (expenses with no group yet) | `captures` | sync scope = profile id |
| Category tags | `category_tags` | scope `<id>:category_tags` |
| Ghost merges, pack installs, pins, mutes | `ghost_merges`, `pack_installs`, `group_pins`, `group_mutes` | pulled by `/sync` (`index.ts:3068-3110`) |

Mutations `capture.*`, `tag.*`, `personal.upsert`, `personal.delete` ride the same offline queue (`protocol.ts:17-60`, `index.ts:76-90`). The server merges `personal_records` with CAS (`index.ts:2701-2850`).

Pins, mutes, ghost merges and pack installs are not "records of money". They can stay on the server (open question 4).

### 3.3 What the E2EE mailbox gives us today

Files: `apps/mobile/src/e2ee/{mailbox,space,runtime,deviceKey,deviceNotice,poll}.ts`, `packages/core/src/e2ee/*`, migrations `20270101090000_e2ee_mailbox` through `20270114090000_e2ee_superseded_devices`.

| Capability | Status | Reference |
| --- | --- | --- |
| Key per device (registered public key, revoked keys, replaced and superseded devices) | Done | `deviceKey.ts`, migrations `..._revoked_keys`, `..._replaced_devices`, `..._superseded_devices` |
| Seal once per recipient device, sender id in AAD | Done | `mailbox.ts:1-10, 144-185` |
| Delivery through RPC `waves_mailbox_send`, idempotent by `delivery_id` | Done | `..._mailbox_hardening`, `..._send_lock` |
| Delete after fetch, durable receipts after delete | Done | `..._mailbox_receipts` |
| Merge: per-field last-write-wins by HLC, tombstones, idempotent and commutative | Done | `packages/core/src/e2ee/merge.ts:1-30` |
| New phone or stale phone asks for a snapshot (`resync_req`, `snapshot`, chunked) | Done | `mailbox.ts:751-800, 866-970` |
| Unfetched mail purged after 30 days, device unseen 30 days is skipped | Done | `STALE_MS` `mailbox.ts:82`, `..._stale_devices` |
| Quotas: 200 items and 512 KiB per call, 120 sends per 60 s, 8 MiB per recipient device, 8192 byte-credits per 60 s | Done | `..._send_lock/migration.sql:37-113` |
| Max message 64 KiB (chunked) | Done | `packages/core/src/e2ee/chunk.ts:9` |
| Outbox survives restarts, retried with backoff | Done | `e2ee_outbox` table, `mailbox.ts:470-580` |
| Person leaves or is removed: read-only "former" copy | Done | `space.ts` `FORMER`, `isFormer` |
| Backup of couple records inside the Drive backup | Done | `apps/mobile/src/lib/backup/payload.ts:55-69`, `coupleBridge.ts` |

What is missing for every record type:

| Gap | Why it matters | Notes |
| --- | --- | --- |
| Record kinds for expense, expense shares, settlement allocations, income plan, trip plan item, group recurring, activity | `FIELDS` in `merge.ts` has no `expense` kind. Today `txn` and `settlement` there are for wealth records, not group expenses. | New kinds with strict field whitelists. |
| Money rules run on the phone only | Balances (`group_balances`), simplified settle-up, recurring generation and the "paid in full" flows are server or core logic today. | Core already holds the pure math (`@waves/core`). Server views and the recurring generator must be replaced by on-phone code. |
| Edit and delete ordering | LWW per field with HLC works for edits and deletes. A delete beats older field writes. A settlement transition (pending to paid) needs a defined winner. | Define settlement as a state machine with monotonic states so merge stays commutative. |
| Conflicts on money | Two partners editing the same expense amount at once: LWW picks one silently. | Keep LWW. Show an "edited on two phones" note in activity. Ask owner (open question 6). |
| New phone joining | The snapshot path exists but a snapshot answer needs a partner phone online within 30 days. | If both phones are lost, only backup restores. See section 5. |
| Single user, one phone, Couple | Partner has not joined yet: nobody to snapshot from. | Backup is the only second copy. |
| Partner-less history | A partner removed or leaving today leaves a read-only copy. Same rule applies to expenses. | Already designed. |
| Membership truth | The mailbox trusts server group membership and device directory. A malicious server could add a fake device. | Known limit (backlog B-374). Add device-added notices for expense data, which `deviceNotice.ts` already supports. |
| Push hints | The `hint` on a send leaks event type (backlog B-375). | Use one generic hint for all kinds. |
| Large history | A snapshot of years of couple expenses will exceed one call. | Chunking exists. Measure: 5,000 expenses is roughly 2-3 MB sealed. Check against the 8 MiB per-device cap. |
| Receipts and photos | Receipt images are in R2 (`receiptKey`). | Needs E2EE blob keys (open question 5). |

## 4. Who reads these spaces on the server today

| Feature | Reads | Fate after this change |
| --- | --- | --- |
| Ask (`supabase/functions/spending-ask/handler.ts:198-290`) | `personal_records`, group `expenses`, `group_balances` via the caller's RLS | Server can no longer see the rows. Options: (a) phone builds the bounded digest and sends only the digest with the question (digest is already what the model sees, `handler.ts:15-30`); (b) drop Ask for Personal and Couple. Recommend (a). Digest leaves the phone each question, so the notice must say so. |
| Voice agent (`voice-agent/handler.ts:773-870`) | Reads recent expenses, balances, "same people as yesterday" | Same as Ask: the phone must send the small context. Group (non-couple) data stays server-side. |
| Statement import (`parse-statement`) | Does not read the ledger. Sends statement text to AI and gets rows back. Writes land through `/sync` | No server read to remove. Rows are written locally. The AI call still sees the statement; the notice must say so. |
| Import screenshot, receipt parse | Take an image, return rows. `receipts` table at `receipt-parse/handler.ts:341` | Still works, writes locally. Stored receipt images need a plan (open question 5). |
| Push (`notify-fanout/handler.ts:95-120`) | Reads `groups.type` to make generic text for couple and home | Couple expense pushes become "New activity" with no content (the mailbox hint). The server cannot say who paid what. Reminders must be local notifications. |
| Export (`export-data/index.ts:75-140`) | Reads groups, expenses, members as caller | Personal and Couple export moves to the phone (file or share sheet). Server export keeps ordinary groups only. |
| Admin analytics (`apps/admin`, migrations such as `..._admin_kpis_exclude_test`, `..._admin_ask_names_and_test_filter`) | Counts expenses, groups, active users | Counts for Personal and Couple vanish. Keep counting groups, members and mailbox sends. First-party events (growth plan) must not carry amounts. |
| Watch and widgets (`apps/mobile/modules/waves-watch`, `targets/watch`, `targets/widgets`) | Widget reads no shared data (`widgets/index.swift:15`). Watch module is fed from the phone | No server dependency found. Verify the watch path reads from the phone mirror, not the server. |
| Recap and emails (weekly digest, `..._weekly_digest_*`; `email-events`; `campaign-broadcast`) | Weekly digest SQL reads expenses of groups | Digest must skip Personal and Couple. Add a phone-side weekly summary as a local notification if wanted. |
| Reminders (bills, rentals, vehicles, kids) | `lib/vehicleReminders.ts`, `lib/kidReminders.ts` | Already local. Check recurring group expense reminders: today the server generator posts them. |
| Recurring generator | Server creates expenses from `group_recurring_expenses` | Couple recurring must be generated on the phone, idempotent by deterministic id (`isSharedOccurrenceId` already exists in `merge.ts`). Two phones will both generate: deterministic ids make them merge. |
| Referral and credits (`..._referral_credits`) | Profiles and credits, not ledger rows | Unaffected. |
| Telegram bot (`telegram-bot`) | Adds expenses to a linked group | Not allowed for Couple or Personal. Block linking on those spaces. |
| Web app (`apps/web/src/app/me`, `g/[groupId]`, `components/MePage.tsx`, `AskSpending.tsx`, `StatementImport.tsx`) | Personal "Me" and group pages | Remove Me, Personal import and Couple groups from web. Show a "use the phone app" message. Ordinary groups stay. |
| Public API and MCP (`apps/api`, `apps/agent-mcp/src/tools.ts`) | Tools touching `personal_records` and groups | Must stop returning Personal and Couple. Document it. |
| Account delete (`account-delete`) | Deletes server rows | Less to delete. Must also wipe mailbox rows and device keys. |

## 5. Backup: what exists and what must change

Exists (`apps/mobile/src/lib/backup/*`, `modules/waves-backup`, `docs/android-background-backup.md`):

- Sealed (XChaCha20-Poly1305) file in Google Drive `appDataFolder` only (`lib/cloud/googleDrive.ts`, `nativeGoogle.ts`). Google Drive is the only provider in `lib/cloud/providers.ts`.
- Two tiers (`tier.ts`): Standard (default; key escrowed in the same Drive folder, so a new phone with the same Google account restores with no key) and Extra protection (64-hex recovery key, never escrowed).
- Contents: `BackupBody` holds `personal_records` and couple E2EE records only (`payload.ts:40-70`). It does not hold captures, category tags, or couple expenses.
- Frequency: Off by default (`schedule.ts` `DEFAULT_FREQUENCY`). Runs only when the app is opened and a backup is owed; no unattended schedule. Network default Wi-Fi only.
- Android foreground service for manual runs. No iOS equivalent: there is no Google Drive-free option on iOS.

Must change to be the only copy:

| Need | Change |
| --- | --- |
| Default on | Default frequency Daily, tier Standard, auto-enabled the first time a phone holds Personal/Couple data. Needs Google sign-in; if the user has none, ask once and explain. |
| Complete content | Add captures, tags and all new couple record kinds (expenses, settlements, income plans...). Add a body version and a record count check. |
| Reliable timing | Back up after changes, debounced (for example within 10 minutes of the last write, once per day at least), not only on foreground. Add a native WorkManager job on Android (docs say it was deliberately skipped, so this is a native build). iOS: BGTaskScheduler, discretionary. Be honest on screen: "last backed up 3 days ago". |
| Verified | Read-back verification exists (95% step in the doc). Keep. Add a "restore test" in debug builds. |
| iOS and non-Google users | Google Drive only is a gap. Add iCloud (CloudKit or iCloud Drive) provider before iOS users depend on it as the only copy. Large item. |
| Key loss | Standard tier: key follows the Google account. Extra tier: key lost means backup lost; keep the existing warning. Because backup is now the only copy, Extra must not be the default and the UI must say the trade-off. |
| Escrow risk | A hacked Google account reads the whole ledger (stated in `tier.ts`). Say so in the notice. |
| Notice | One-time sheet at first launch of the new version: "Your Personal and Couple data now lives on your phone. We back it up, encrypted, to your Google Drive. Waves cannot read or recover it." Plus a settings line in Backup: status, last time, switch. Block turning backup off without a second confirm that says "if you lose this phone, this data is gone". |
| New phone flow | On sign-in, if the account owns local-only spaces but the phone has none: offer restore from Drive first, then ask partner for snapshot. |
| Couple partners | Each partner's phone backs up its own full copy. Two copies plus two backups. |

## 6. Target design

### Couple
- Add record kinds for everything a couple space holds: `expense` (with shares as nested fields), `settlement`, `income_plan`, `plan_item`, `group_recurring`, `note`. Strict field whitelist per kind, same as `FIELDS`.
- Server keeps: `groups` row (id, type, name, cover), `group_members`, invites, device directory, mailbox. The group name and members are metadata the server still sees. Everything else is ciphertext.
- Remove couple groups from `/sync` pull and write paths once all clients that matter are on the new version. Server RLS denies expense writes in `couple` groups (a hard guard).
- All money math on the phone from the merged store (core functions already exist for balances and settle-up).
- Push: send one generic mailbox hint ("New activity"). No amounts.
- Edits and deletes: per-field LWW plus tombstones, as today. Settlement states are monotonic.

### Personal
- New local tables for personal records, captures and tags (SQLite, encrypted at rest with the existing `rowCipher` key).
- `/sync` stops pulling and accepting personal kinds. A new local data layer replaces `usePersonalRecords`, `useUpsertPersonalRecord`, `useDeletePersonalRecord`.
- Multi-device Personal (a user with two phones): same E2EE mailbox with the user as the only member. This is a "self group" of devices. Without it, a second phone is empty. See open question 3.

## 7. Phased plan (each phase is small, PR-sized)

Couple first. Every phase ships dark behind a flag until its migration step is done.

| # | Phase | Notes |
| --- | --- | --- |
| C0 | Measure and decide. Count couple groups, expenses per group, bytes per snapshot in prod (read-only SQL). Decide Family scope. | Output goes into this doc. |
| C1 | Core: new E2EE kinds (`expense`, `settlement`, `income_plan`, `plan_item`, `group_recurring`, `note`) in `packages/core/src/e2ee/merge.ts` with tests (commutative, idempotent, delete ordering). | No app change. |
| C2 | Phone store: couple expense read/write through `e2eeSpace` (`useGroupRecords`) behind a flag `couple_e2ee_money`. Balances and settle-up from merged records. | Old path unchanged when flag off. |
| C3 | Local generation of couple recurring expenses and reminders, deterministic ids. | Replaces server generator for couple groups. |
| C4 | Backup v2 body: include all couple kinds plus a body version. Backup defaults on for phones with couple data. Notice sheet and settings line. | Ships with C2. |
| C5 | Migration step A: on a new-version phone, upload existing couple expenses, settlements, plans as E2EE records (both partners; ids deterministic so duplicates merge). Mark the group `e2ee_money_at` server-side when both partners' devices confirm. | Needs partner on new version. See section 8. |
| C6 | Server lock: after step A, RLS and `/sync` refuse writes to couple groups' money tables. Stop pulling them. Generic push. Web hides couple. Digest and export skip couple. Ask and voice receive a phone-built digest. | |
| C7 | Delete: after both partners and backups confirm, delete couple money rows from the server (section 8). | One-way. Owner sign-off. |
| P0 | Backup complete for Personal: captures and tags in backup, background schedule (Android WorkManager, iOS background task), Drive plus iCloud provider decision. | Must finish before any Personal row is deleted from the server. |
| P1 | Local Personal store (SQLite tables, read and write hooks) behind a flag; writes go local only. Server copy kept in parallel (shadow, read-only). | |
| P2 | Personal multi-device through the mailbox (self-group). | Skip if owner accepts single-phone Personal plus backup (question 3). |
| P3 | Migration step B: phone pulls server `personal_records`, `captures`, `category_tags`, verifies counts and hashes, writes local, makes a backup, and only then marks `personal_migrated_at` on the profile. | Idempotent and resumable. |
| P4 | Server lock: `/sync` refuses personal kinds from new clients; Ask and voice use phone digest; web removes Me; export on phone; admin counts adjusted. | |
| P5 | Delete: scheduled job deletes migrated users' personal rows after a grace period (30 days) and a successful verified backup. Old rows of users who never upgrade stay. | One-way. Owner sign-off. |
| X1 | Cleanup: drop dead code, tables and RLS; update docs; remove flags. | After the force-update window. |

## 8. Data migration and server deletion

Principles: never delete before the phone has the data, a verified backup exists and (for Couple) both partners have confirmed. Everything is resumable and idempotent. A migrated marker is per user (Personal) or per group (Couple).

Personal:
1. New-version phone signs in. It pulls its own `personal_records`, `captures`, `category_tags` with the existing sync pull.
2. Writes them to local tables. Compares count and a hash per kind with the server's. Mismatch: stop, report, keep the server copy.
3. Runs a full backup. Reads it back. Only then calls a new RPC `waves_personal_migrated(counts, hash)`, which sets `profiles.personal_migrated_at`.
4. A server job deletes that user's rows 30 days after the marker, if no other device of the account is still on an old version that has not pulled. (Old phones keep reading until then.)
5. After deletion the old tables stay for old clients of unmigrated users until X1.

Couple:
1. Each partner's new-version phone uploads the group's existing records as E2EE records (deterministic ids, so both uploads merge).
2. When both partners' devices report matching record counts, the group is stamped `e2ee_money_at`. If a partner never upgrades, the group stays on the old path; the upgraded partner sees "waiting for [name] to update". Option: owner may force it by min version (see below).
3. Then lock, then delete rows 30 days later after a backup on each partner's phone.
4. Money rows deleted: `expenses`, `expense_versions`, `expense_payers`, `expense_shares`, `settlements`, `settlement_allocations`, `group_income_plans`, `trip_plan_items`, `group_recurring_expenses`, `activity_log` for those groups. Keep `groups`, `group_members`.

Old app versions (runtimes native-2, native-5, native-6 are in the wild; `app.json` is native-6):
- Old clients talk to `/sync` and read/write `personal_records` and couple expenses. They cannot read E2EE money. After the lock they would show an empty space or fail writes.
- Mechanism that exists: `app_releases.minimum_version` per platform, checked before sign-in (`apps/mobile/src/data/api.ts:2185-2200`, `components/AppStatus.tsx`).
- Plan: ship the new build in stores, wait for adoption (target 90% of weekly active), then raise `minimum_version` to the new version before C6 and P4. Until then, run the old and new paths side by side (dual read). Never raise the minimum before the build is live on both stores (owner rule: owner presses Publish, then bump `app_releases`).
- OTA cannot do this: it needs native changes only if backup scheduling needs them (WorkManager, BGTask, iCloud). The record-kind and store work is JS and could go by OTA within runtime native-6, but the backup scheduler forces a new runtime (native-7). Plan on a store build.
- Version skew guard: server returns a clear "update the app" code (not a sync refusal text; see rule on no refusal errors) and the app routes to the update screen.

## 9. Risks

| Risk | Severity | Mitigation |
| --- | --- | --- |
| Phone lost or broken, no backup: data gone forever | High | Backup default on, status shown, nag if older than 7 days, Standard tier escrow. |
| Google account lost, or no Google account (many iOS users) | High | iCloud provider (P0). Until then block "delete server copy" for users with no working backup. |
| Backup fails silently (Doze, iOS limits, Wi-Fi only default) | High | Native schedulers, honest status, allow mobile data option. |
| Both couple phones lost at once | Medium | Each has own backup. |
| One partner never updates | Medium | Waiting state, nudge, min version. |
| Merge bugs duplicate or lose money edits | High | Property tests (commutative, idempotent), shadow period comparing server and local totals before lock. |
| Balances differ between phones | High | Same deterministic core math, test vectors. Show "last synced" in the group. |
| Ask quality and cost: digest built on phone, more client logic | Medium | Digest builder already exists in server code (`buildSpendingDigest`); move to `@waves/core` and share. |
| Server loses ability to help users (support, bug reports) | Medium | In-app "send diagnostics" that excludes amounts. |
| Subpoena or abuse reports can no longer be served for these spaces | Low | Intended. Update privacy policy and store data-safety forms. |
| Store data-safety and privacy policy mismatch | Medium | Update Play data safety and App Store privacy labels before release. |
| Mailbox quotas (8 MiB per device, 30-day purge) hit by heavy couples | Medium | C0 measures. Raise quota or compress. |
| Free-text notes carry private data in snapshots chunked past 64 KiB | Low | Chunking exists; size tests. |
| Receipts and photos remain plaintext in R2 | Medium | Question 5. |
| Admin KPIs go blind | Low | Keep first-party events without amounts. |
| Rollback is hard after delete | High | Deletes only after grace period; keep a service-role cold export of deleted rows for 30 days only if owner agrees (conflicts with "server holds nothing"; open question 7). |

## 10. Open questions for the owner

1. Does Family (`home`) go the same way as Couple? Code treats them together, memory says Family matches Personal.
2. Backup provider: Google Drive only is enough for Android. iOS needs iCloud or the "only copy" promise is false for many users. Build iCloud before Personal deletion, or keep the server copy for iOS users who have no backup?
3. Personal on two phones: is single-phone plus backup acceptable, or must Personal sync between a user's own phones (through the mailbox)? This is a big cost difference (P2).
4. Pins, mutes, ghost merges, pack installs, tags: keep on server (not money) or move too? Tags were listed as personal in the brief.
5. Receipt and attachment photos: encrypt them end to end too (new key per space), or leave R2 as is?
6. On a two-phone edit conflict on the same money field, silent last-write-wins is the default. Acceptable, or should the app show a visible "edited on two phones" choice?
7. Is a short-lived server cold copy (30 days, access restricted) before final delete acceptable as a safety net, or must deletion be immediate once migrated?
8. Ask and voice: send only a small digest from the phone for each question (recommended), or turn them off for Personal and Couple?
9. Who counts as "migrated" for deletion if a user never updates: delete after a long inactivity period, or keep forever?
10. Backup default sends data to the user's Google Drive. Do we also need explicit consent text for regions with strict privacy law (UK, EU)?
