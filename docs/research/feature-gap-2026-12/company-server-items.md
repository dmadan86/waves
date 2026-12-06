# Company batch: server items 6 and 7 (proposals, not built)

Both need a database migration, so they are not part of the OTA-only company PR. Nothing here was
run against a database.

## 6. Reminders for the owner's own work

**Today.** `waves_company_daily_reminders` (migration `20270303090000_company_vendor_notify`) only
loops over vendor bills due tomorrow or overdue. Claims waiting, overdue tasks, overdue client
bills and unmarked attendance produce no nudge.

**Proposal (function-only migration, no new table).** Add four branches to the same hourly job,
each reusing `waves_company_notify` and its per-day dedupe key, with the existing "more than 5
becomes one summary" rule:

| Reminder                          | Who gets it                                                           | Rule                                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Claims or advances pending 3 days | The reviewer (owner, or the manager of that team; never the claimant) | `status = 'submitted'` and `created_at < now() - 3 days`; one push, "N claims waiting"                                    |
| Overdue task                      | Assignee and creator                                                  | task past its day and not done                                                                                            |
| Overdue client bill               | Owner only, never the client                                          | bill past `due_on`, unpaid                                                                                                |
| Attendance not marked             | Owner or manager of that team                                         | off by default; a per-company hour setting is needed, so this one adds one column (`attendance_nudge_hour smallint null`) |

**Open check before building.** The vendor reminder titles are English text built in SQL. Confirm
whether `notify-fanout` renders by `kind` in the reader's language. If it does not, the new
reminders must add a `kind` and a catalogue entry per locale (en, ta, hi, ar), otherwise Tamil,
Hindi and Arabic readers get English.

**Privacy.** The reviewer sets only follow the existing approver rule (owner sees all, manager
sees own team). A crew member never gets a reminder about someone else's entry.

**Tests.** SQL tests in `packages/db` against the local Postgres: one per branch, plus the dedupe
(running the job twice in a day sends one push) and the summary rule.

## 7. Purging deleted companies

**Bug.** `waves_purge_deleted_groups` (migration `20261219090000_purge_deleted_groups`) selects
`deleted_at < now() - interval '30 days' AND type <> 'company'`, so a deleted company is never
purged. Its entries, files and people stay forever.

**Why it was excluded.** Company rows reference more tables than a normal group: entries, photos
in the `company-entry-images` bucket, vendors, documents, attendance, two-step records. A bare
`DELETE FROM groups` either fails on a foreign key or orphans storage objects.

**Proposal.**

1. Inventory every table with a `group_id` (or reachable from one) and confirm each has
   `ON DELETE CASCADE`, or add the missing cascades in the migration.
2. Remove the storage objects first: a small edge function (or the existing storage sweeper) lists
   `company-entry-images/<group_id>/` and company file prefixes and deletes them, then marks the
   group `storage_purged_at`. The SQL purge only takes companies where that column is set.
3. Drop the `type <> 'company'` filter in a new `CREATE OR REPLACE` of the function, guarded by
   `AND (type <> 'company' OR storage_purged_at IS NOT NULL)`.
4. Keep the 30-day window. For the first production run, unschedule or pause the daily `waves-purge-deleted-groups` job (its default limit is 50), run the function by hand with `p_limit = 1`, check the result, then restore the schedule.

**Tests.** A local-Postgres test that builds a deleted company with one row in every child table
and checks the purge removes all of it and leaves other companies untouched.
