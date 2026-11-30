# Web: Family vs Personal parity (2026-11-30)

Follows `family-personal-parity-2026-11-30.md` (mobile). Family = Home and Couple groups (`GroupType.Home`, `GroupType.Couple`).
Audit method: code walk of `apps/web/src/components/MePage.tsx`, `StatementImport.tsx`, `AskSpending.tsx` against `apps/web/src/app/g/[groupId]/*`.

Context: web Personal is the Me page (`/me`): a month ledger over the account's own `personal_records`. Web has one theme (no scenic photo look), so there is no theme gap. A household on web is an ordinary split group page (Expenses / Balances / Activity) with tool links.

Status: **Present**, **Added** (this PR, reusing the Personal component), **Server** (needs new server or schema work, not built), **Different** (by design).

| #   | Feature                                   | Personal web                                     | Family web                                                       | Gap / status                                                                                                     |
| --- | ----------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | Theme (calm system, same panels/rows)     | `panel`, `list`, `row`                           | Same classes                                                     | Present                                                                                                          |
| 2   | Layout: header, month, spend summary      | Page head, month picker, Spent / Earned strip    | Page head, months grouped in the ledger, balance in the subtitle | Different: Family shows who owes whom; no month picker or Spent strip (Insights covers the totals)               |
| 3   | Spending by category and month            | By-category list on Me                           | `/g/[id]/insights`                                               | Present                                                                                                          |
| 4   | Add entry                                 | Add button                                       | Add an expense button                                            | Present                                                                                                          |
| 5   | Edit / delete entry                       | Edit / Delete on each row                        | Expense page                                                     | Present                                                                                                          |
| 6   | Search                                    | Shell search                                     | Shell search filters the ledger                                  | Present                                                                                                          |
| 7   | Ask AI about spending                     | `AskSpending` on Me                              | `AskSpending` with `space=` (same Pro and flag checks)           | Added: server already accepts `space` (#2134)                                                                    |
| 8   | Recap                                     | n/a on web Me                                    | Recap link was Trip-only                                         | Added: link shown for Home and Couple (page already generic)                                                     |
| 9   | Recurring bills / income                  | none on web Me                                   | `/g/[id]/recurring`                                              | Family ahead                                                                                                     |
| 10  | Export                                    | none on web Me                                   | `/g/[id]/export`                                                 | Family ahead                                                                                                     |
| 11  | Import a statement                        | `/me/import`, files drafts to `personal_records` | none                                                             | Server-ish: the flow writes personal records only; filing to a group needs expense writes with splits. Not built |
| 12  | Loans                                     | none on web Me                                   | none                                                             | Not on web for either; mobile only                                                                               |
| 13  | Investments, vehicles, rentals            | none on web                                      | none                                                             | Not on web for either; mobile only                                                                               |
| 14  | Bills due, Mark paid, Done line, rent due | none on web Me                                   | none                                                             | Not on web for either; mobile only                                                                               |
| 15  | Category budgets                          | none on web Me                                   | Trip budgets only (`TripBudgets`)                                | Gap: group category caps (`groups.category_budgets`) are not shown on web. Needs a new web screen, not built     |
| 16  | Reminders, hide amounts, voice, scan      | phone only                                       | phone only                                                       | Different: phone features                                                                                        |
| 17  | "Only you can see this" pill              | Sub line says the ledger is private              | Group page has no privacy line                                   | Gap (small): add a one-line "only people in this group can see this" note. Needs new strings; not built          |

## Closed in this PR

- Ask AI on Home and Couple group pages (7), reusing `AskSpending`.
- Recap link for Home and Couple (8).

## Left

- Statement import into a group (11), category budgets view (15), privacy line (17).
- Rows 12-14: neither Personal nor Family has them on web yet; they are a web-wide gap, not a Family one.
