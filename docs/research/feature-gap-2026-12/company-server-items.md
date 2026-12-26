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

## 7. Purging deleted companies (built)

Fixed by migration `20270424090000_purge_deleted_companies`. Two bugs, not one:

1. The daily purge skipped companies, so their records stayed for good. Dropping the filter alone
   would have failed: company rows point at members with plain foreign keys, and one failure rolled
   back the whole batch. Those keys are now deferrable, and each company is purged on its own.
2. A company that had paid back a claim with a photo could not be deleted at all
   (`ENTRY_REIMBURSED`), because deleting a company clears its photos and paid claims are frozen.

No new column was needed: photos and files are queued for `storage-sweep` when the company is
deleted. Complaints and the moderation log outlive the company on purpose.

**Before deploying:** companies deleted more than 30 days ago are erased for good from the next run
on (daily, oldest first, at most 50 a run). Count them first:
`SELECT count(*) FROM groups WHERE type = 'company' AND deleted_at < now() - interval '30 days';`
