# Family vs Personal: feature parity (2026-11-30)

Owner ask: "Personal and family should be the same. All features Personal has should be in Family."
Family = Family, Couple, Home and Share-it groups (`hasHouseholdHome`). Look: PR 1 (#2130). Features: PR 2.
Audit method: code walk of `app/personal/*`, `components/personal/*`, `lib/allActions.ts` against `app/group/[id]/*`, `components/household/*`.

Status: **Present** (same feature, same or shared component), **Added** (built in PR 2 from existing data), **Server** (needs DB or server work, not built), **Different** (by design or not built, no server needed).

| #   | Personal feature                                        | Family                                                                                    | Status    |
| --- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------- |
| 1   | Home: Day / Week / Month / Year switch, summary card    | Same `PersonalToday`, group scope                                                         | Present   |
| 2   | Home: week bars, day entries, top categories            | Same                                                                                      | Present   |
| 3   | Home: Coming up + See all calendar                      | Same, group bills                                                                         | Present   |
| 4   | Home: overall budget card and nudge                     | Same, group budget                                                                        | Present   |
| 5   | Needs you: bills due, Mark paid                         | Same card, household bills + Settle up                                                    | Present   |
| 6   | Needs you: rent due, Remind / Mark received             | Household tenancies, same `RentNeedRow`                                                   | Added     |
| 7   | Needs you: uncategorised entries, Pick category         | Pick category row and sheet; writes the expense's next version                            | Added     |
| 8   | Done line (recently paid)                               | Done line: entries paid today or yesterday                                                | Added     |
| 9   | Pull to refresh                                         | Same                                                                                      | Present   |
| 10  | Header: space pill, bell with due dot, mic, ⋮           | `HouseholdTabHeader` on `TabHeaderBar`                                                    | Present   |
| 11  | ⋮ Reminders (private dates)                             | Same row                                                                                  | Added     |
| 12  | ⋮ Import a statement                                    | Personal's statement flow with `?space=`: dedupes and files drafts to the group           | Added     |
| 13  | ⋮ Settings                                              | Group settings                                                                            | Present   |
| 14  | Eye: hide amounts                                       | Same setting                                                                              | Present   |
| 15  | Transactions: list, filter, search                      | Group ledger, same header bar                                                             | Present   |
| 16  | Transactions: add (+)                                   | Header +, same icon                                                                       | Present   |
| 17  | Entry detail, edit, delete                              | Group expense screen                                                                      | Present   |
| 18  | Planning: recurring bills                               | Group bills                                                                               | Present   |
| 19  | Planning: recurring income                              | Income plans                                                                              | Present   |
| 20  | Planning: overall monthly budget                        | Group budget                                                                              | Present   |
| 21  | Planning: category budgets                              | Group budget is one amount                                                                | Server    |
| 22  | Planning: loans                                         | No shared loan record                                                                     | Server    |
| 23  | Reports: spending by category and month                 | Group insights, same header bar                                                           | Present   |
| 24  | Reports: week / month recap                             | `/personal/recap?space=`, group spend                                                     | Added     |
| 25  | Reports: Ask AI about spending                          | `spending-ask` reads `personal_records` only                                              | Server    |
| 26  | Money: rentals                                          | `/rentals?space=`                                                                         | Present   |
| 27  | Money: vehicles                                         | `/vehicles?space=`                                                                        | Present   |
| 28  | Money: calendar                                         | Group calendar                                                                            | Present   |
| 29  | Money: big bills                                        | Group big bills                                                                           | Present   |
| 30  | All actions page                                        | Family section mirrors Personal                                                           | Present   |
| 31  | Money: investments                                      | `/investments?space=` over the group's records                                            | Added     |
| 32  | Money tab (accounts)                                    | Money tab (`/group/[id]/money`): same body, group scope; Members moved to the header menu | Added     |
| 33  | Credits                                                 | Per account, not per space                                                                | Different |
| 34  | Scan a bill                                             | Row on Home, targets the group                                                            | Present   |
| 35  | Voice add                                               | Mic in header, targets the group                                                          | Present   |
| 36  | Categories                                              | Row on Home                                                                               | Present   |
| 37  | Export                                                  | Group export in ⋮                                                                         | Present   |
| 38  | First-run setup flow                                    | New-group flow                                                                            | Different |
| 39  | "Only you can see this" pill                            | Same pill, "Only people in this group can see this"                                       | Added     |
| 40  | (Family only) who owes whom, Settle up, members, invite | Balance card, Settle up, Members tab                                                      | Extra     |

Counts (39 Personal features): Present 25, Added 9, Server 3, Different 2.

## Needs DB or server (not built)

- **Category budgets (21).** `groups.budget_minor` holds one household figure. Needs a `group_category_budgets` table (group, category, limit, currency), RLS for members, sync and mirror rules, then Personal's `CategoryBudgets` scoped to it.
- **Shared loans (22).** Loans are owner-only Personal records (`PersonalLoan`). A household loan needs a decision (a group record kind in the end-to-end encrypted space store, or a server table with member RLS) and a scoped `/personal/loans`.
- **Ask AI for households (25).** The `spending-ask` edge function reads the caller's `personal_records` and builds its facts server-side. A household needs it to accept a `group_id`, check membership, and read that group's expenses; the app screen then only passes the space.

## Different (no change)

- **Credits (33)** are per account, not per space. **First-run setup (38)** is the new-group flow.

Notes: the Done line counts any entry paid today or yesterday (a household has no posting rule). Household bar is now Home, Transactions, Planning, Reports, Money; Members opens from the header menu and the Money tools.
