# Personal and Family spaces: security and misuse review (2026-11-29)

Scope: the Personal space (personal records, captures, categories, statement import, Ask, loans, rentals, exports, Pro gating, offline queue, on-device data) and the Family/Couple spaces (`home` and `couple` groups: income plans, couple rentals over the E2EE mailbox, invites, leaving and removal).
Method: source review, plus local Postgres at `~/waves-pg:54330` (a fresh `waves_pf` database with every migration up to `20270119090000`). No live checks were run: the Supabase MCP had no access token, and no test-account session was needed for the findings below. The whole-app audit (`docs/security/audit-2026-11-29.md`) did not exist yet when this review ran, so nothing here is cross-referenced to it.

## Findings

| ID   | Severity | Area                  | File:line                                                                                                                                                                                         | Status                 | Impact                                                                                                                                                                                                                                                                               | Fix                                                                                                                                                                  |
| ---- | -------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PF-1 | Medium   | Family: leaving       | `packages/db/prisma/migrations/20261110090000_company_managers_pools/migration.sql:829` (guard), `20261026160000_perf_fk_indexes_policies/migration.sql:65` (policy)                              | Confirmed (SQL, local) | Someone who left a group can clear their own `left_at` and be back in with no invite. This skips the "leaving needs a new invite" rule from `20261230090000`.                                                                                                                        | The column guard refuses any client change that turns `left_at` from set back to NULL.                                                                               |
| PF-2 | Medium   | Couple rentals (E2EE) | `apps/mobile/src/e2ee/mailbox.ts:783-792`, `20270111090000_e2ee_mailbox_sender_lock/migration.sql` (recipients = every live member), `20261110090000…/migration.sql:2126` (any member may invite) | Confirmed (source)     | A couple group has no member limit, and any member can mint an invite or share the group's permanent join link. A third account that joins asks for a resync, and both partners' phones send it the full rental history (tenants, rents, agreements metadata) without asking anyone. | Limit `couple` groups to 2 live account members on the server. The app's new-member notice is a follow-up.                                                           |
| PF-3 | Low      | Personal storage      | baseline `migration.sql:7907` (`personal_records`), `:7388` (`captures`)                                                                                                                          | Confirmed (source)     | `personal_records.data` and the text fields of `captures` have no size limit, and the grants allow writing them directly through PostgREST. A user can store unlimited data in their own rows (cost and abuse).                                                                      | `CHECK (pg_column_size(data) <= 262144) NOT VALID` plus length limits on the capture text columns.                                                                   |
| PF-4 | Low      | On-device privacy     | `apps/mobile/src/lib/lock.tsx:155`; `components/wealth/RentalExtras.tsx`                                                                                                                          | Confirmed (source)     | With App Lock on, the app-switcher thumbnail still shows the last screen (balances, a statement under review). Tenant ID copies and agreements can be screenshotted or screen-recorded.                                                                                              | When the lock is on, cover the app while it is inactive or in the background. Use `usePreventCapture` on the rental documents viewer and on statement-import review. |
| PF-5 | Low      | On-device data        | `apps/mobile/src/lib/propertyDocs.ts:25`, `apps/mobile/src/sync/localWipe.ts:33`                                                                                                                              | Confirmed (source)     | Rental documents live in `Documents/property-docs`. They are not tied to an account and are not wiped when the account is deleted.                                                                                                                                                   | Wipe `property-docs` on account deletion. Keep the files on sign-out (they exist only on this phone); owner decision below.                                          |

No Critical or High findings. These areas were checked and are sound: `personal_records`, `captures`, `category_tags` and `group_pins` are owner-only RLS, and `/sync` checks the owner scope again (`requirePersonalScope`) and refuses ids from another scope. `spending-ask` reads only through the caller (RLS), sends only a digest, fences user text, grounds the figures it returns and refunds on failure. `parse-statement` checks body and image size, page caps, a signed continuation, per-import chunk caps and quotas. pdf.js 6.5 runs with `isEvalSupported:false` in a local-only WebView with a navigation guard. `xlsx` is 0.20.3, which is patched. The server CSV export neutralises formulas (`= + - @`), and the client xlsx export writes strings as string cells. Pro and credit tables (`subscriptions`, `credit_ledger`, `ai_usage`, `pro_trials`) cannot be written by `authenticated`, and `profiles` has no plan columns. The E2EE mailbox checks that both the sender and every recipient are live members, locks rows, and has rate and byte quotas. E2EE device keys are per profile in SecureStore. Deliberate sign-out wipes the encrypted mirror, the receipt queue, SMS drafts, the home snapshot and the backup state.

## Status on main (2026-11-30)

Re-checked against `origin/main`. All five findings are fixed.

| ID   | Status | Where                                                                                                                                       |
| ---- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| PF-1 | Fixed  | `packages/db/prisma/migrations/20270120090000_group_members_no_self_rejoin/migration.sql:45` (#2076)                                        |
| PF-2 | Fixed  | `packages/db/prisma/migrations/20270120100000_couple_two_members/migration.sql:23,41` (`COUPLE_FULL`)                                       |
| PF-3 | Fixed  | `packages/db/prisma/migrations/20270120110000_personal_size_caps/migration.sql:3-8` (`NOT VALID` caps)                                      |
| PF-4 | Fixed  | `apps/mobile/src/app/_layout.tsx:551` (opaque cover), `components/wealth/RentalExtras.tsx:467` and `app/captures/statement.tsx:151` (#2082) |
| PF-5 | Fixed  | `apps/mobile/src/app/settings/delete-account.tsx:84` calls `wipePropertyDocs` (`apps/mobile/src/lib/propertyDocs.ts:31`) (#2082)                        |

Still open (product decisions, not vulnerabilities): M-1 income plans editable by any member (`20261218090000_group_income_plans/migration.sql:70,139`), M-2 reminders, M-3 export contact details, M-5 and M-6 notices. Small safe fix for M-1: in both functions, for a plan of an account member, require the caller to be that member, the plan's creator or an admin.

## Details

### PF-1: someone who left can rejoin without an invite (Medium)

The policy `group_members_update` allows `profile_id = me` on a member's own row with no membership condition. `waves_guard_membership_columns` blocks changes to `left_at` only on rows that were _removed_ (`OLD.removed_at IS NOT NULL`). Someone who left on their own (`left_at` set, `removed_at` NULL) passes both checks.
Evidence (local, `waves_pf`, as `authenticated` with B's `sub`, after B left a `home` group):

```
SELECT is_group_member(g)        -> f
UPDATE group_members SET left_at = NULL;   -> UPDATE 1
SELECT is_group_member(g)        -> t
```

With a `WHERE` clause the UPDATE matches 0 rows, because SELECT policies hide the departed row. So through PostgREST the attack needs an unfiltered PATCH. Hosted Supabase usually refuses that through `pg-safeupdate`, which could not be checked here. The SQL-level hole is real and costs one line to close, so it is rated Medium as a missing guard.
Fix: in the guard, `IF OLD.left_at IS NOT NULL AND NEW.left_at IS NULL THEN RAISE 'FORBIDDEN_COLUMN: come back through a new invite'`. Rejoining goes through the definer join RPCs, which do not run as `authenticated`, so they are unaffected.

### PF-2: anyone who joins a couple gets the rental history (Medium)

`waves_can_use_group_records` allows any live member of a `couple`/`home` group. `waves_mailbox_send` accepts every device of every live member as a recipient. When a phone gets `resync_req` it answers automatically with `space.snapshot(groupId)`. `invites_insert` lets any non-company member mint invites, and the durable `join_token` link is visible to every member. Nothing limits a couple to two people. A partner who shares the join link by mistake, or does so deliberately, gives a stranger every rental record. Family (`home`) groups are many people by design, so for them this is a privacy expectation only (see Misuse).
Fix: a trigger on `group_members` (INSERT, and UPDATE of `left_at`/`removed_at`/`profile_id`) refuses a third live account member in a `couple` group (`COUPLE_FULL`). Ghosts do not count, because they have no devices. Add a separate guard for converting a group with more than 2 live accounts into `couple`.

### PF-3: unlimited personal blobs (Low)

`personal_records.data jsonb` has no size limit, and neither do `captures.description/notes/raw_text/parsed`. `authenticated` holds INSERT and UPDATE on both tables. Fix: add the constraints as `NOT VALID`, so existing rows are not re-checked and new writes are capped.

### PF-4: app-switcher snapshot and screenshots (Low)

`lock.tsx` re-locks after the time away, but nothing hides the content when the app goes inactive. iOS and Android keep a thumbnail of the last screen. `usePreventCapture` is used only for backup keys, SMS and company details.

### PF-5: rental documents after the account is deleted (Low)

`property-docs/index.json` is one global index with no owner. `clearLocalPrivateData` does not touch it. On sign-out this is deliberate, because the documents exist nowhere else. On account deletion they should go.

## Misuse and privacy surprises between family members (not vulnerabilities)

- **M-1 Income plans can be edited by anyone.** `waves_set_group_income` / `waves_delete_group_income` (`20261218090000_group_income_plans/migration.sql:70,139`) let any live member create, change or delete the plan of _any_ member, including one with an account. Option: only the plan's own member, its creator or an admin may edit a plan for an account member; plans for ghosts stay open to everyone. Product decision, not changed here.
- **M-2 Reminders.** `reminders_update` lets any member edit any reminder row in the group.
- **M-3 Exports carry contact details.** The group JSON export includes every member row with `invite_email`/`invite_phone`, including people who have left. This is documented as "visible to the group", but a family member can export a relative's number and email in one tap.
- **M-4 Couple rentals become a Family resource.** In a `home` group, every member and every member they invite receives the rentals.
- **M-5 A departed partner keeps a copy.** A partner who leaves keeps a read-only copy on their phone (by design, WhatsApp model). The other partner cannot revoke it, so the app should say so at the moment of leaving or removal.
- **M-6 New devices get a full snapshot.** Any new device of a member receives a full snapshot. Today the only signal is a notice, and the safety-code screen comes later. Someone who briefly takes over a partner's account (by intercepting an OTP) gets the full rental history.

## Not checked

Live behaviour on the hosted project (no MCP token): `pg-safeupdate` for PF-1, and the real column grants. iOS and Android OS-level backup of the `property-docs` folder. Settle/mark-received races and offline-queue replay. These are general to the app and left to the whole-app audit, as is the voice agent beyond reading its injection tests.
