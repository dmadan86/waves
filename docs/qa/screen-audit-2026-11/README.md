# Screen audit, Nov 2026 (Fable 5.2)

183 mobile screens audited from code by 8 Fable agents: good, bad, likes and dislikes, add or remove, and fixes ranked P0/P1/P2. Nothing was run on a device.

| Report                       | Area                                            | P0     | P1      | P2      |
| ---------------------------- | ----------------------------------------------- | ------ | ------- | ------- |
| [01](01-entry-auth-home.md)  | Start, sign-in, Home, paywall, groups list      | 1      | 24      | 51      |
| [02](02-friends-captures.md) | Friends, Me, captures, voice, scan              | 5      | 35      | 32      |
| [03](03-groups.md)           | Group screens                                   | 3      | 106     | 54      |
| [04](04-company-a.md)        | Company, first half                             | 3      | 47      | 53      |
| [05](05-company-b.md)        | Company, second half                            | 1      | 38      | 60      |
| [06](06-personal-assets.md)  | Personal, investments, rentals, vehicles, dates | 9      | 83      | 66      |
| [07](07-settings-a.md)       | Settings, first half, plus the IA table         | 2      | 37      | 39      |
| [08](08-settings-b.md)       | Settings, second half                           | 1      | 35      | 40      |
|                              | **Total**                                       | **25** | **405** | **395** |

## Status (1 Dec 2026)

All 25 P0s are fixed. P1 counts are approximate, taken from the PR lists, not re-audited. All PRs are merged. Extra P2 fixes: #2188, #2190, #2191. Money tests: #2186, #2189. Language fixes: #2180.

| Report  | P0 fixed | P1 fixed (approx) | PRs                                                    |
| ------- | -------- | ----------------- | ------------------------------------------------------ |
| 01      | 1 of 1   | 19 of 24          | #2164, #2168, #2169, #2171, #2172, #2183               |
| 02      | 5 of 5   | 16 of 35          | #2165, #2167, #2170, #2175                             |
| 03      | 3 of 3   | 36 of 106         | #2165, #2167, #2169, #2176, #2185, #2187, #2190, #2206 |
| 04 + 05 | 4 of 4   | 52 of 85          | #2166, #2174, #2178, #2181, #2190, #2194, #2201, #2207 |
| 06      | 9 of 9   | 35 of 83          | #2163, #2165, #2172, #2173, #2179, #2182, #2184, #2187 |
| 07 + 08 | 3 of 3   | 28 of 72          | #2164, #2168, #2169, #2177, #2204                      |

## Open, needs the owner

- Groups sit last on Home: `src/app/(tabs)/index.tsx`
- Promo-code link on the iOS paywall (Apple 3.1.1): `src/app/settings/upgrade.tsx`
- Settings from 38 screens to about 22: `src/app/profile.tsx`
- Lazy tabs, ad placement, removing the interstitials: `src/app/(tabs)/_layout.tsx`
- Voice ad on the listening stage: `src/app/voice.tsx`
- Remove the recurring "+": `src/app/group/[id]/recurring.tsx`
- Money tab with no total or balances: `src/app/group/[id]/money.tsx`
- Where "Total pending" should open: `src/app/group/[id]/company-payments.tsx`
- Leave accrual rule, and what happens to balances when a leave type is removed: `src/app/group/[id]/company-leave-policy.tsx`
- Itemize: non-payer Save guard, replace-to-push, duplicate Currency row, second details card: `src/app/group/[id]/itemize.tsx`
- New-group header, card and Button swap (scenic design): `src/app/new-group.tsx`
- Tester voice-recorder route still registered in production: `src/app/settings/voice-recorder.tsx`

## Open, can do next

Real P1s left. Paths are under `src/app/` unless noted.

1. Per-device sign-out (needs a server function): `settings/devices.tsx`
2. Reverse a recorded bill payment (new mutation and migration): `group/[id]/company-bills.tsx`
3. Offline receipt upload queue: `company-entry.tsx`
4. Edit a saved company entry: `company-entry.tsx`
5. Mileage in miles by region (entry form, rate settings, statements, web)
6. Tax ID fields beyond IFSC/PAN/GSTIN (DB CHECK migration)
7. Settings: two-step device-auth gate, delete-account copy (needs the server erase function checked), import member picker, feedback Send with only a rating, invite screen when referrals are off, notifications loading with no profile, connected-apps plain-language scopes
8. Company: confirm lost, keyboard avoidance, files header, import footer/back and two-step confirm are already in the code (verified); still open: reason prompt on vendor line reject, vendor order/payment date picker, client-add "More details" collapse
9. (done in batch 4: calendar rows without an action are no longer tappable, Clients single card)
10. Friends: settled-friends chip, person overflow menu for everyone, merge flow overlays, contacts offline queue
11. Captures: undo for "Not an expense", currency picker and per-stage header on statement
12. Groups: hand-rolled headers left (departed, MoneyCalendar), Clone Back, MoneyCalendar earlier months (needs past-due expansion), insights duplicate Top categories, settle route hop (tests pin `/settle`), settings duplicate Exit row, hero-text and invite brand hex
13. Sign-up code in the card (verify-email merge), AuthFlow hex palette, first-run back target (needs a device check)
14. Personal: remove Spending nudge, Big bills "Saving on" link, Ask consent-declined note
15. Migration-gated: Families icon, clone ledgerMode seed

## P0 fix batches

**A. Settings that overwrite real choices after a failed load**

- `settings/notifications.tsx:247-253`: a failed load shows defaults, and the next tap saves them over real prefs.
- `settings/discovery.tsx:59-91`: same pattern, so a "Nobody" user becomes findable again.
- `settings/delete-account.tsx:74-97`: account deleted but sign-out failed, so the user is told "try again" while signed in to a deleted account.
- `lib/routeAccess.ts:45`: the signed-out Privacy screen's "Network activity" row bounces to Welcome.

**B. Wrong day or wrong currency**

- `voice.tsx:316-318`, `group/[id]/itemize.tsx:520`: UTC date used as "today".
- `captures/statement.tsx:762`: currency hard-coded to INR.
- `group/[id]/member/[memberId].tsx:1106-1111`: share shown in the group's currency instead of the expense's.
- `components/home/MoneyCalendar.tsx:369,413`, `personal/loans.tsx:149-151`, `personal/recurring.tsx:80-82`: currencies mixed in one total; INR fallback.
- `personal/source/[id].tsx:350-352`: weekly and twice-a-month rule history builds an Invalid Date.

**C. Groups and friends**

- `group/[id]/add-expense.tsx:899-943,1417-1442`: a stale edit draft rewrites the saved expense.
- `friends/add-person.tsx:136-140,432-461`: shows a receipt photo it never saves, and drops the contact's phone and email.
- `friends/find.tsx:311-316` _(verify)_: ends on a "not found" person page.
- `receipt/[id].tsx:90,109` _(verify)_: error text unreadable on the black page.

**D. Company**

- `company-entry.tsx:397-415`: a second Save tap while photos upload creates a duplicate entry.
- `CompanyCalendarAgenda.tsx:222`: an "Add" button opens an unconfirmed delete menu.
- `company-client-add.tsx:313`: retrying creates a duplicate client.
- `company-wages.tsx:62-66` + `core/company/phase4.ts:427`: rolling wage periods collide with the "already paid" rule.

**E. Personal asset deletes and saves**

- `personal/loans.tsx:723-730`, `investments/[id].tsx:204-217`, `rentals/[id].tsx:359-377`: multi-record deletes can stop halfway with no error.
- `vehicles/licence.tsx:152-162`: deletes in one tap, with no confirmation.
- `investments/add.tsx:84-93`: closes as if saved when the save failed.

## Cross-cutting themes (P1, fix once in shared code)

1. **India defaults leak worldwide**: `'INR'`, `Asia/Kolkata`, `+91`/`IN`, UPI-only wording and validators, IFSC/GSTIN/PAN fields, `YYYY-MM-DD` typed dates, km-only mileage, Sunday-start calendar, and "₹0 Free forever" on the plan screen.
2. **Failures that look like success**: errors drawn in the green tone (group settings), swallowed failures (bill payments, settings switches), raw sync refusal text (pending-changes).
3. **Too many screens**: settings can go from 38 to about 22, and friend settle takes 3–4 screens.
4. **Home order**: groups sit last on Home.
5. **Pricing and store policy**: no price on the buy button, the plan stays Free after a redeem, and the promo-code link on the iOS paywall (Apple 3.1.1) needs the owner's decision.
6. **False claims**: export says "No paywall" but shows an ad; Licenses says "all MIT" but misses Apache-2.0 dependencies.
