# Migration pre-flight, 2026-11-30

Seven open PRs carry migrations the owner will apply to production by hand. This is the pre-flight:
what was tested locally, what each migration does to a live database, and the read-only SQL to run
first. Nothing here touched production or any remote Supabase project.

## Verdict

- Applied together, in timestamp order, on top of origin/main (06f814e45): **all seven apply cleanly**.
- DB suite (packages/db, 206 files) against that result: **no failures from these PRs**, with one
  exception: **#2086 breaks 29 existing tests** (see below). #2086 is also **CLOSED, not merged**.
- `company-moderation.test.ts` ("admin monitoring vs content") fails on plain origin/main too. It is
  not caused by these migrations.
- Without #2086: 2437 passed, 1 failed (the pre-existing moderation test).
- With all seven: 2421 passed, 31 failed (29 from #2086, 2 moderation).

## Recommended order

Timestamp order, which is also the safe order:

| #   | PR             | Migration                                              | Edge function / server                                          |
| --- | -------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| 1   | #2076          | 20270120090000_group_members_no_self_rejoin            | none                                                            |
| 2   | #2080          | 20270120100000_couple_two_members                      | none                                                            |
| 3   | #2081          | 20270120110000_personal_size_caps                      | none                                                            |
| 4   | #2073          | 20270120120000_agent_cannot_mint_or_erase              | none (only blocks assistant tokens)                             |
| 5   | #2077          | 20270120130000_company_people_lifecycle                | app release only (LAST_OWNER message)                           |
| 6   | #2086 (closed) | 20270125090000_join_takes_matching_placeholder         | deploy `invite-accept` BEFORE or with the migration             |
| 7   | #2106          | 20270126090000_claim_history_wording_and_declined_link | deploy `sync` and `expense-write`; independent of the migration |

Order dependencies:

- No hard dependency between any two. Each applied alone on origin/main and all together.
- **#2073 rewrites the live bodies** of eight functions (it reads `pg_get_functiondef` and injects a
  guard). Apply it after any other migration that redefines those eight (none of the seven do). A later
  `CREATE OR REPLACE` of one of them from an old body would silently drop the guard.
- **#2076, #2086 and #2106 paste whole function bodies** copied from an older migration
  (`waves_guard_membership_columns` from 20261110090000; `waves_join_via_invite_base` and
  `waves_request_member_claim` from 20261230090000; `waves_decide_member_claim` from 20261110090000).
  On origin/main those are still the latest definitions, so nothing is reverted. If another migration
  redefines one of them before these are applied, re-diff first.
- #2077 and #2080 both add triggers on `group_members`. They coexist (tests pass together).
- Edge function order for #2086: the new `invite-accept` reads `claimed` from the RPC answer. New
  handler on the old RPC is harmless (the field is just absent). New RPC with the old handler is not:
  an instantly-taken placeholder claim comes back as `pending: true` with no claim id. So handler first.
- #2106's functions (`sync`, `expense-write`, shared `replay.ts`/`companyEntry.ts`, and the
  agent-mcp tools) do not need its migration, and the migration does not need them.

## Per-migration notes

| Migration                             | Safe to re-run                                                                | Locks                                                                                                                             | Backfill                        | Can existing data make it fail                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------- |
| #2076 no_self_rejoin                  | Yes (`CREATE OR REPLACE`)                                                     | None on tables                                                                                                                    | No                              | No                                                                                             |
| #2080 couple_two_members              | Yes (`DROP TRIGGER IF EXISTS` + create)                                       | Brief SHARE ROW EXCLUSIVE on `group_members` and `groups` while the triggers are created (metadata only, no scan)                 | No                              | The migration cannot fail. Over-cap couples keep running (see below)                           |
| #2081 personal_size_caps              | **No** (re-run errors "constraint already exists")                            | Brief ACCESS EXCLUSIVE on `personal_records` and `captures` (`NOT VALID`, no scan)                                                | No                              | The migration cannot fail. Oversized old rows become un-updatable (see below)                  |
| #2073 agent_cannot_mint_or_erase      | Runs, but **stacks a second guard** each time (harmless, ugly). Do not re-run | Function replace only                                                                                                             | No                              | Yes: raises if any of the 8 function signatures is missing in prod, or has no column-0 `BEGIN` |
| #2077 company_people_lifecycle        | **No** (`CREATE FUNCTION`/`CREATE TRIGGER` error on a second run)             | Brief SHARE ROW EXCLUSIVE on `group_members`. The cleanup `UPDATE` touches only `company_vendors` rows linked to a departed login | Built in (that `UPDATE`), small | No. `member_id` is nullable, the update is plain                                               |
| #2086 join_takes_matching_placeholder | Yes (`CREATE OR REPLACE`)                                                     | None on tables                                                                                                                    | No                              | No                                                                                             |
| #2106 claim_history_wording           | Yes (`CREATE OR REPLACE`)                                                     | None on tables                                                                                                                    | No                              | No                                                                                             |

Consequences on live data worth knowing:

- **#2081**: `NOT VALID` skips old rows, but Postgres re-checks the whole row on any later `UPDATE`.
  Tested: with an oversized `personal_records.data` row and a `captures` row with a 600-char
  description, `UPDATE captures SET status='open'` and `UPDATE personal_records SET deleted_at=now()`
  both fail with a check violation. So an old oversized row can no longer be synced, soft-deleted or
  edited until it is trimmed. Run the SQL below and clean or accept those rows first.
- **#2080**: tested on a couple with three live account members. Updating an existing member
  (`role = 'member'`) still works, a fourth join is refused with `COUPLE_FULL`. Over-cap couples are not
  repaired, only frozen. Ghosts (profile_id NULL), left and removed members are not counted.
- **#2077**: tested: a vendor linked to a left login has `member_id` set to NULL by the migration. The
  `BEFORE UPDATE` trigger runs on every `group_members` update (one `waves_is_company` lookup per row).
  After it, the last live owner of a company with other people cannot leave (`LAST_OWNER`), and a vendor
  login cannot change role (`VENDOR_ROLE`). The PR's mobile change handles the first; an older app build
  shows the raw error, so ship the app change in the same window or accept a rough message.
- **#2073**: after it, assistant (OAuth `client_id`) tokens cannot mint API tokens, register or edit API
  apps, delete the account, sign out other devices, or delete a non-empty group.

## Findings and blockers

1. **#2086 is CLOSED, never merged.** Its migration is not on main. If it is meant to ship, reopen or
   recreate it. The migration also **breaks 29 existing DB tests** (`memberClaims.test.ts` 16,
   `removed-member-old-invite.test.ts` 13) with `column u.phone does not exist`: its helper
   `waves_placeholder_is_contact_of` only guards `to_regclass('auth.users')`, and other tests leave a
   minimal `auth.users` stub (no `phone`) in the shared test database. Real Supabase has `phone`, so
   production is unaffected, but CI would go red. Fix in the PR: also guard the column (for example
   `to_jsonb(u) ->> 'phone'`, as it already does for `phone_confirmed_at`). Its own new test passes.
2. **#2077 conflicts with current main** in `apps/mobile/src/i18n/index.ts` (mobile only). The
   migration is unaffected; the branch needs a rebase before it can merge.
3. The #2073 and #2077 migration folders were renamed (to 20270120120000 and 20270120130000) so they
   no longer share a timestamp with #2076. If prod tracks versions, apply under the new names.
4. `company-moderation.test.ts` fails on main without these PRs (stub-dependent). Not a blocker here;
   worth its own ticket.

## Read-only SQL to run on production first

Nothing here writes.

```sql
-- 0. Which of these are already applied? (use the table your prod uses)
select migration_name from public._prisma_migrations
 where migration_name >= '20261230090000' order by 1;
-- or: select version from supabase_migrations.schema_migrations where version >= '20261230090000' order by 1;

-- 1. #2076: the live guard body is the one the PR copied. First three true; the fourth should be
--    false (the PR adds the "left_at cannot go back to NULL" rule).
select position('merged_into_member_id' in prosrc) > 0 as has_merge_guard,
       position('only an admin changes a placeholder' in prosrc) > 0 as has_placeholder_guard,
       position('a role is not yours to change' in prosrc) > 0 as has_role_guard,
       position('come back through a new invite, not an update' in prosrc) > 0 as already_has_new_rule
  from pg_proc where proname = 'waves_guard_membership_columns';

-- 2. #2080: couples with more than two live account members (will be frozen, not repaired)
select g.id, g.name, count(*) as live_account_members
  from public.groups g
  join public.group_members m on m.group_id = g.id
 where g.type::text = 'couple' and g.deleted_at is null
   and m.profile_id is not null and m.left_at is null and m.removed_at is null
 group by g.id, g.name having count(*) > 2;

-- 3. #2081: rows already over the new caps (they become un-updatable)
select 'personal_records.data' as col, count(*) from public.personal_records where pg_column_size(data) > 262144
union all select 'captures.description', count(*) from public.captures where char_length(description) > 500
union all select 'captures.notes', count(*) from public.captures where char_length(notes) > 5000
union all select 'captures.raw_text', count(*) from public.captures where char_length(raw_text) > 20000
union all select 'captures.parsed', count(*) from public.captures where pg_column_size(parsed) > 65536;
-- if any count > 0, list the ids with the same predicate and decide (trim, or accept).

-- 4. #2073: all 8 functions exist with these exact signatures, and the agent helper exists
select s as signature, to_regprocedure(s) is not null as present
  from unnest(array[
   'public.waves_api_create_token(uuid,text,text,text,text[],integer)',
   'public.waves_api_register_app(uuid,text,text,text,text[],text[],text,text)',
   'public.waves_api_update_app(uuid,text,text,text,text[],text[],text,boolean)',
   'public.waves_api_delete_app(uuid)',
   'public.waves_api_issue_code(uuid,text,text,text,text[],text,integer)',
   'public.waves_delete_my_account(text)',
   'public.waves_sign_out_other_devices(text,boolean)',
   'public.waves_delete_group(uuid)',
   'public.waves_agent_client_id()']) s;
-- every row must be true. And none of the 8 may already carry the guard (else it stacks a second):
select proname from pg_proc where prosrc like '%waves_agent_client_id() IS NOT NULL%'
   and proname in ('waves_api_create_token','waves_api_register_app','waves_api_update_app',
     'waves_api_delete_app','waves_api_issue_code','waves_delete_my_account',
     'waves_sign_out_other_devices','waves_delete_group');   -- expect 0 rows

-- 5. #2077: what the migration will change, and who it will start to restrict
select v.id as vendor_id, v.group_id, m.id as member_id, m.left_at, m.removed_at
  from public.company_vendors v join public.group_members m on m.id = v.member_id
 where m.left_at is not null or m.removed_at is not null;            -- links it will clear
select g.id, g.name,
       count(*) filter (where m.role::text = 'admin') as live_owners,
       count(*) as live_people
  from public.groups g join public.group_members m on m.group_id = g.id
 where g.type::text = 'company' and m.profile_id is not null and m.left_at is null and m.removed_at is null
 group by g.id, g.name
having count(*) filter (where m.role::text = 'admin') = 1 and count(*) > 1;
                                  -- single-owner companies: that owner can no longer leave

-- 6. #2086 / #2106: the functions they replace are the ones they were copied from
select proname, length(prosrc) as len
  from pg_proc
 where proname in ('waves_join_via_invite_base','waves_request_member_claim','waves_decide_member_claim');
-- if in doubt, diff pg_get_functiondef(...) against the latest migration that defines each
-- (20261230090000 for the first two, 20261110090000 for the third).
```

## How this was tested

- Local Postgres 17 at port 54330 only. Fresh database, origin/main's 207 migrations applied in one
  session with `check_function_bodies = off` (the baseline sets this for the whole Prisma session, which
  is why a bare Postgres without `auth.users` works). `_prisma_migrations` created after the baseline.
- PR migrations taken from each PR head and applied in timestamp order, then re-run to check
  idempotency. Data-risk behaviour (#2077, #2080, #2081) was tested on seeded copies.
- `packages/db` vitest suite run against the combined tree (all seven PRs merged on origin/main, the
  #2077 `i18n` conflict resolved by taking main) with `TEST_DATABASE_URL` pointing at the combined
  database. Not run: the twenty-user scenario (its own CI job), edge-function unit tests, mobile tests.
