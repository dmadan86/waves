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

## Status (1 Dec 2026, re-checked)

All 25 P0s are fixed. Every P1 was re-checked against the code on 1 Dec: 267 of 405 are fixed, 16 are owner decisions, 122 are still open. Each report ends with a "Status (1 Dec 2026, re-checked)" section listing only its open P1s. All PRs are merged. Extra P2 fixes: #2188, #2190, #2191. Money tests: #2186, #2189. Language fixes: #2180.

| Report | P0 fixed | P1 fixed       | Owner  | Still open | PRs                                                                  |
| ------ | -------- | -------------- | ------ | ---------- | -------------------------------------------------------------------- |
| 01     | 1 of 1   | 19 of 24       | 1      | 4          | #2164, #2168, #2169, #2171, #2172, #2183, #2199                      |
| 02     | 5 of 5   | 23 of 35       | 1      | 11         | #2165, #2167, #2170, #2175, #2196, #2200, #2202                      |
| 03     | 3 of 3   | 57 of 106      | 6      | 43         | #2165, #2167, #2169, #2176, #2185, #2187, #2190, #2195, #2206, #2209 |
| 04     | 3 of 3   | 35 of 47       | 1      | 11         | #2166, #2174, #2178, #2181, #2190, #2194, #2201, #2207               |
| 05     | 1 of 1   | 25 of 38       | 1      | 12         | #2166, #2174, #2178, #2181, #2190, #2194, #2198, #2201, #2207        |
| 06     | 9 of 9   | 66 of 83       | 0      | 17         | #2163, #2165, #2172, #2173, #2179, #2182, #2184, #2187, #2193, #2208 |
| 07     | 2 of 2   | 21 of 37       | 3      | 13         | #2164, #2168, #2169, #2177, #2204, #2210                             |
| 08     | 1 of 1   | 21 of 35       | 3      | 11         | #2164, #2168, #2169, #2177, #2204, #2210                             |
|        | **25**   | **267 of 405** | **16** | **122**    |                                                                      |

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

The 122 open P1s, grouped. Each report's Status section has the file and line. Items marked "(needs migration)" need a database migration or a server function.

1. **Home and first run** (report 01): Collect/Pay arrows are swapped in `components/home/CollectPayTiles.tsx`; first run ends with no Home under Create group (`start.tsx`, `_layout.tsx`, needs a device check); `profile.tsx` loading and error states have no back; `/paywall` pushes from voice and statement are unreachable when the paywall flag is off.
2. **Friends and captures** (report 02): Scan and Merge tiles on Friends; Undo for "Not an expense"; add-person retry safety and match against existing friends; contacts (offline queue, back handler, "New group with these people"); find (region keyboard, dismiss keyboard); merge confirm plus invite in one sheet; empty state for a missing bank message.
3. **Groups** (report 03, 43 items):
   - New group and clone: `ledgerMode` seed from the source group (needs migration), dead Company currency code.
   - Add from another group: duplicate people, hand-built rows.
   - Hero and group menu: incoming claim on the first slide, ⋮ lacks Members/Import/Export, "Who pays whom" capsule, `/settle` redirect hop.
   - Expense: scenic header on calm groups, duplicate "Paid by" card, add-expense draft misses fields, no "Restored what you typed" line, add-bills rule id retry.
   - Members: empty/loading state, member ⋮ and header, departed hero hex and split modes, invite (illustration, channel row, hex).
   - Standard components still missing: SettleBody, simplify, month, recap, money tiles, insights duplicate Top categories and pill dropdown.
   - Plan and budget: planned amounts, spend bar, locale format; MoneyCalendar earlier months (needs past-due expansion).
   - Recurring, export, import: payer replace, repeat interval drop, ad before build, People step auto-skip.
   - Families: glyphs for ✓/½, `familyEmoji` (needs migration).
   - Settings: duplicate Exit row, Archive for non-admins.
4. **Company, first half** (report 04): double tap on `new-company.tsx`; offline receipt upload queue; GST-too-big message; bills empty state and Cancel; reverse a recorded bill payment (needs migration); Clients header back and "More details"; tax ID fields beyond IFSC/PAN/GSTIN (needs migration); Vendors and Files tiles in More.
5. **Company, second half** (report 05): Team tab start; storage header; ticket form (due chooser title, new client row, parts row); vendor add/line/order/payment (field order, reject reason, vendor search, remove button, "Advance with vendor", duplicate add button); two-step people list.
6. **Personal** (report 06): Personal Today (duplicate budget bar, other-currency rent); entry screen (title, iOS date Done, currency symbol); loans (⋮ menu, in-place PaymentSheet); setup step label; transactions (filtered summary, scrollable month list, header +, one filter button); rentals add (reuse TenantFlow) and receipt icon; vehicles total and list card; dates "no longer exists" state.
7. **Settings, first half** (report 07): app-updates Pending row; backup subtitle; categories drag a11y and padding; delete-account copy; per-device sign-out (needs migration); devices Add button; export (ad vs "100% free" badge, default format, coverage text); feedback Send with only a rating; import "next group"; invite "Have a code?" (may need a server flag).
8. **Settings, second half** (report 08): upgrade (price on buy button, trial "Current plan", empty offering message); purchases billing-issue line; storage manage photos; paying Save disabled; packs loading text; notifications (toast, email card); Watch row when unpaired; pending-changes Retry all.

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
