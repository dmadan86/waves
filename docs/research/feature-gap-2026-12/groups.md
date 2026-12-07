# Feature gap: groups, splitting, balances and settle-up

Written 2026-12-06 against `main` at `e324442dd`. Read-only research: no code was changed.

Area covered: groups, splitting, balances, settle-up, families as units, trips, invites and joining, activity and comments, simplify debts, multi-currency, recurring group expenses, exports.

## 1. Summary

Waves already matches or beats the market leaders on features in this area. The gaps are mostly in reach and feel, not in the ledger:

1. **Finished work is hidden.** The trip plan, trip budget and trip recap exist but no trip group can reach them on the phone (`PLAN_HIDDEN = true`).
2. **Nothing leaves the app except invites and exports.** The "who pays whom" plan and the trip recap cannot be shared to WhatsApp, which is where groups actually talk.
3. **The area has almost no motion.** The house motion kit (`lib/anim.tsx`) is used in exactly one place here: a check mark that pops when the last debt clears.
4. **Every expense starts from "split equally, I paid".** There is no default split per group and no memory of the last one. Splitwise sells this as a Pro feature.
5. **Three open money bugs** from the backlog sit in this area: the last admin can leave (B-242), two people can record the same payment offline (B-259), and the part-payment notice is wrong under simplify (B-368).

Top eight improvements are in section 4. Section 6 lists dead and duplicate UI. Section 7 lists motion.

## 2. What Waves has today

Each line is one feature and the file that owns it. Paths are under `apps/mobile/src/` unless they start with `packages/`.

### Groups

| Feature                                                                                                                                                       | File                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Group screen with tabs: Expenses, Balances, Timeline, Map (plus Vendors for event groups)                                                                     | `app/group/[id]/index.tsx`                                                                           |
| Scenic hero with your balance and pending "says they paid you" claims                                                                                         | `components/GroupHero.tsx`, `components/PendingPaymentCard.tsx`                                      |
| Expense list grouped by month, with search and a filter sheet (who paid, month, grouping)                                                                     | `app/group/[id]/index.tsx`, `components/ExpenseFilterBar.tsx`, `components/ExpenseFilterSheet.tsx`   |
| All groups list: latest-activity or money-first sort, settled groups below                                                                                    | `app/groups.tsx`                                                                                     |
| New group: type (trip, home, couple, event, friends, other), dates, budget, simplify toggle, people                                                           | `app/new-group.tsx`                                                                                  |
| Duplicate a group as a starting point; favourites float up                                                                                                    | `app/clone-group.tsx`                                                                                |
| Group settings: cover, name, type, dates, tag, other currencies, families, Split it or Share it, simplify, mute, duplicate, favourite, archive, leave, delete | `app/group/[id]/settings.tsx`                                                                        |
| "Share it" pooled household mode (nobody owes anybody) with budget and bills                                                                                  | `packages/core/src/group/ledgerMode.ts`, `app/group/[id]/budget.tsx`, `app/group/[id]/add-bills.tsx` |
| Event groups with sub-event templates and vendors                                                                                                             | `packages/core/src/trip/eventTemplates.ts`                                                           |

### Splitting

| Feature                                                                          | File                                                                             |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Equal, shares (decimals allowed), percent, exact                                 | `components/expense/SplitEditor.tsx`, `packages/core/src/split/computeShares.ts` |
| Several payers on one bill                                                       | `components/expense/PayersEditor.tsx`, `packages/core/src/split/payers.ts`       |
| Split by item, with tax and tip prorated by item subtotal; receipt scan fills it | `app/group/[id]/itemize.tsx`                                                     |
| Split by family ("units" kind)                                                   | `packages/core/src/group/units.ts`                                               |
| Server recomputes every split and rejects a mismatch                             | `packages/core/src/split/verify.ts`                                              |
| Voice entry and receipt scan into a group                                        | `app/voice.tsx`, `app/capture.tsx`                                               |

### Balances, simplify, settle-up

| Feature                                                                                                        | File                                                                                      |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Per-person balances, with a By family / By person lens                                                         | `app/group/[id]/index.tsx`, `packages/core/src/group/families.ts`                         |
| Simplify debts as a presentation layer; the ledger is untouched; guests are kept direct                        | `packages/core/src/simplify/simplify.ts`                                                  |
| "Who pays whom" screen                                                                                         | `app/group/[id]/simplify.tsx`                                                             |
| Settle-up at the top of the Balances tab: owes me (remind), I owe (pay), others, history                       | `components/settle/SettleBody.tsx`, `components/settle/SettleRows.tsx`                    |
| Confirm sheet with part payments                                                                               | `components/settle/SettleConfirmSheet.tsx`, `packages/core/src/settlement/partial.ts`     |
| Hand-off to payment apps per country: UPI, Venmo, PayPal, PayNow, PayID, Pix, Zelle, Wise, Revolut, bank, cash | `packages/core/src/settlement/rails.ts`                                                   |
| Two-sided confirmation: the receiver confirms or rejects; auto-confirm after 7 days; proof photo               | `app/group/[id]/pending.tsx`, `components/GroupHero.tsx`                                  |
| Per-expense settlement allocations in the core (not offered in the UI)                                         | `packages/core/src/settlement/apply.ts`                                                   |
| Settle from Home (pick a group) and from Friends (pick a person)                                               | `app/settle-up.tsx`, `app/friends/settle-pick.tsx`, `app/friends/person/[key]/settle.tsx` |
| Remind sheet: Waves push (one a day), WhatsApp, SMS, Share; works for guests too                               | `lib/useRemind.tsx`, `lib/ghostReminder.ts`                                               |

### Families, people, friends

| Feature                                                                                                  | File                                                                                          |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Families inside a group: who settles together; admin-only edits; family statement                        | `app/group/[id]/families.tsx`, `packages/core/src/export/familyStatement.ts`                  |
| Members: roles (admin, member), guests, "this is me" claims, link requests, block                        | `app/group/[id]/members.tsx`, `app/group/[id]/member/[memberId].tsx`, `app/link-requests.tsx` |
| Departed members: re-split their expenses, with undo                                                     | `app/group/[id]/departed/[memberId].tsx`, `components/DepartedExpensesBanner.tsx`             |
| Person page across all groups, with pair balances from one source                                        | `app/friends/person/[key].tsx`, `packages/core/src/balances/pair.ts`                          |
| Add a person and a one-line debt without a group                                                         | `app/friends/add-person.tsx`                                                                  |
| Add from contacts (address book stays on the phone), from another group, or find by exact email or phone | `app/friends/contacts.tsx`, `app/add-from-another-group.tsx`, `app/friends/find.tsx`          |
| Merge the same guest across groups                                                                       | `app/friends/merge.tsx`                                                                       |

### Invites and joining

| Feature                                                                                              | File                                               |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| One stable join link per group, QR, invite card, share to WhatsApp, SMS, email; link can be replaced | `app/group/[id]/invite.tsx`, `components/invite/*` |
| Join landing: preview, "is one of these you?" claim, guest join without an account                   | `app/join.tsx`, `lib/guestJoins.ts`                |
| Friend referral link                                                                                 | `app/r/[code].tsx`                                 |

### Activity and comments

| Feature                                                                | File                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Activity feed across groups, with a date-range filter and resplit undo | `app/activity.tsx`, `data/activity.ts`                                    |
| Comment thread per expense: Markdown subset, edit, delete, report      | `components/ExpenseComments.tsx`, `components/RichCommentInput.tsx`       |
| Version history per expense; delete with a toast Undo                  | `components/ExpenseHistory.tsx`, `app/group/[id]/expense/[expenseId].tsx` |

### Multi-currency

| Feature                                                                         | File                                                                                                         |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Currency per expense; exact rational rate stored on the bill                    | `packages/core/src/money/fx.ts`                                                                              |
| Three rate tiers: this bill, your rate, the trip's pinned rate                  | `packages/core/src/money/fxPolicy.ts`, `lib/tripRates.ts`                                                    |
| Automatic rate fetch; a rate from another day is never used without asking      | `lib/fxAutoRate.ts`, `lib/fxStale.ts`                                                                        |
| "Settle in the group's currency" (on for new groups), with missing-rate prompts | `components/SettleInCurrencyRow.tsx`, `components/MissingRates.tsx`, `packages/core/src/balances/convert.ts` |

### Trips, recurring, exports

| Feature                                                                            | File                                                                                                        |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Trip plan day by day, planned against spent, with forecast (hidden, see section 6) | `app/group/[id]/plan.tsx`, `packages/core/src/trip/forecast.ts`                                             |
| Trip recap (unreachable, see section 6)                                            | `app/group/[id]/recap.tsx`, `packages/core/src/trip/recap.ts`                                               |
| Timeline and Map tabs; cross-group timeline                                        | `components/timeline/TimelineBody.tsx`, `app/timeline.tsx`                                                  |
| Spending by category and month, with a month drill-down                            | `app/group/[id]/insights.tsx`, `app/group/[id]/month.tsx`                                                   |
| Recurring group expenses, posted by the server, with pause, edit, stop             | `app/group/[id]/recurring.tsx`, `app/group/[id]/recurring-edit.tsx`, `packages/core/src/group/recurring.ts` |
| Group export to PDF and XLSX, with a choice of what to include                     | `app/group/[id]/export.tsx`, `data/groupExport.ts`                                                          |
| Group import from a spreadsheet, CSV or Splitwise export                           | `app/group/[id]/import.tsx`                                                                                 |
| Account export to JSON, CSV, PDF                                                   | `app/settings/export.tsx`                                                                                   |

## 3. Market comparison

Source notes. Competitor facts come from a web pass on 2026-12-06 plus `docs/competitors/research.md` (2026-10-25). Reddit and Trustpilot could not be read directly, so the complaint quotes are from review pages and search summaries. Prices vary by country and store.

| App                | Free limits                                                         | What it does better than Waves                                                                                      | What users complain about                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Splitwise          | Ads; about 3 to 4 new expenses a day; a wait per expense            | Brand trust and network; **default split per group** (Pro); US card import (Pro); charts (Pro)                      | "completely unusable because of the 3 expenses daily limit"; Pro "too costly"; currency conversion and search are paid; no admins, so anyone can edit or delete |
| Tricount (bunq)    | Free, no ads, no cap                                                | One **single-currency trip total**; zero-friction start with no account; repayment suggestions and payment requests | Lost CSV and PDF export and the personal mode when Premium was dropped                                                                                          |
| Settle Up          | Recurring, receipts, categories, stats and Excel export are Premium | Custom categories (Premium)                                                                                         | Not researched                                                                                                                                                  |
| Splid              | 1 group free; one-off purchase for more                             | Very simple first run; one-off price, not a subscription                                                            | Asks for money when invited to a second group                                                                                                                   |
| Spliit             | Free, open source, no account                                       | Open a link and start; no sign-in at all                                                                            | Not researched                                                                                                                                                  |
| Venmo / PayPal     | Free                                                                | **Money moves inside the app**; receipt scan with per-item claims announced 2026-11-09                              | Everyone needs Venmo; one report that Android settle-up is broken (single source)                                                                               |
| Google Pay (India) | Free                                                                | Pay in place from the group chat; settle several bills with one person at once                                      | One tracker per chat; thin history                                                                                                                              |
| Revolut            | Free                                                                | Pay in place; guests join by link                                                                                   | "hard to track which bills you have and haven't settled"                                                                                                        |

### What Waves already beats

- **No daily cap, free currency conversion, free search, free export, free recurring.** These are the four most-cited paid walls in the category.
- **Families as one settlement unit.** No app in the comparison has it.
- **Admins and roles.** Splitwise has none, and users complain about it.
- **Two-sided payment confirmation with proof and auto-confirm.** Revolut's top complaint is not knowing what is settled.
- **Payment rails for all five target markets** in one data table, without holding money.
- **Offline first, guest join, several payers, itemised split with prorated tax, voice entry.**

### Where Waves is behind

- **Default split per group.** Splitwise has it; Waves starts every bill from equal.
- **A visible trip total.** Tricount leads with it; Waves shows a balance on the hero and keeps totals on the Spending screen.
- **Start without an account** on the creator's side. Tricount, Splid and Spliit let the first person start with none; Waves lets only the joiner be a guest.
- **Paying in place.** Venmo, Google Pay and Revolut move the money. Waves hands off by design (ADR-007). This stays a deliberate non-goal (B-575).
- **Custom categories** for group expenses (B-571).

## 4. Ranked improvements

Ranked by impact over effort. "Migration" means a database migration or a server function change.

| #   | Improvement                                                                     | Impact | Effort | Migration                                     |
| --- | ------------------------------------------------------------------------------- | ------ | ------ | --------------------------------------------- |
| 1   | Reopen trip recap and trip budget                                               | H      | S      | No                                            |
| 2   | Share the "who pays whom" plan and the recap as a card                          | H      | S      | No                                            |
| 3   | Start each bill from the group's last split and payer                           | H      | S      | No                                            |
| 4   | The payment-recorded moment and the all-settled state                           | H      | S to M | No                                            |
| 5   | Fix the three open money bugs (B-242, B-259, B-368)                             | H      | M      | Yes (two of three)                            |
| 6   | Trip total and "your share" on the group hero                                   | M      | S      | No                                            |
| 7   | Long-press on an expense row: duplicate, delete                                 | M      | S      | No                                            |
| 8   | Activity filter by type, and Restore on a deleted expense                       | M      | S to M | No                                            |
| 9   | Settle one bill (B-038)                                                         | M      | M      | No (core and server already take allocations) |
| 10  | Repeat reminder until settled (opt in)                                          | M      | M      | Yes                                           |
| 11  | Several payers on an itemised bill (B-106)                                      | M      | M      | No                                            |
| 12  | Baseline motion on the group screen                                             | M      | S      | No                                            |
| 13  | Small fixes: percent comma (B-271), zero-stake wording, note length cap (B-282) | L      | S      | No                                            |
| 14  | Custom categories for group expenses (B-571)                                    | M      | M      | Yes                                           |

### 1. Reopen trip recap and trip budget

- **Problem.** A trip's budget can be set when the group is made and then never seen or changed. The recap screen exists and no trip can open it. Both doors were closed by one flag, `PLAN_HIDDEN` (`app/group/[id]/index.tsx:213`). The comment there says so: "hiding it hides the budget too".
- **Market.** Tricount leads with the trip total. Splitwise sells charts.
- **Change.** Add "Recap" to the trip ⋮ menu under "views of the money". Add a Budget row to group settings for trips (the household budget screen already edits the same `groups.budget_minor`). Leave the day-by-day plan hidden until the owner wants it back.
- **UX.** Recap stays one screen. Budget is one question: "How much for the whole trip?".
- **Motion.** Recap arrival with `DetailEnter`; the per-person bars fill once on mount (the rentals bar fill from plan 02).
- **Impact H, effort S, no migration.**

### 2. Share the plan and the recap as a card

- **Problem.** The group agrees who pays whom in WhatsApp, not in Waves. Today the only way to send the plan is a screenshot. Guests without the app never see it.
- **Market.** Tricount sends payment requests. Splitwise emails reminders. Nobody sends a good-looking card.
- **Change.** One Share button on `app/group/[id]/simplify.tsx` and on the recap. It renders a card (reuse the invite card renderer in `lib/shareInviteCard.ts`) with the transfers as text below it and the join link at the end. Each share is also an invite.
- **UX.** One button, the system share sheet, nothing to configure.
- **Motion.** None needed; the share sheet is the feedback.
- **Impact H (growth loop and daily use), effort S, no migration.**

### 3. Start each bill from the group's last split and payer

- **Problem.** A couple that splits 60/40, or a flat where one person always pays, sets the split again on every bill. The code has no default and no memory (no match for `defaultSplit` or `lastSplit`).
- **Market.** Splitwise Pro has "default split" per group.
- **Change.** When the add-expense form opens, prefill the split kind, the people and the weights from the newest expense in that group, read from the local mirror. Show one muted line: "Same split as last time" with a Reset link. Do not add a setting.
- **Pushback on a bigger build.** A stored per-group default (`groups.default_split`) needs a migration, a settings row and admin rules. The last-expense prefill solves the same need with none of that. Add the stored default only if users ask to pin one.
- **UX.** No new screen and no new question.
- **Motion.** None.
- **Impact H, effort S, no migration.**

### 4. The payment-recorded moment and the all-settled state

- **Problem.** Recording a payment is the one emotional moment in this area, and the row just disappears. Only the final check mark pops (`SettleBody.tsx:786`).
- **Market.** Venmo and Google Pay both make paying feel finished. Splitwise does not.
- **Change.** Copy rentals plan 04 (`docs/animation-plans/04-rent-recorded-moment.md`): the paid row collapses, a check pops, one success haptic, and the balance figure ticks to its new value with `ValueTick`. When the whole group reaches zero, show one calm full-width "All settled" card with the Share button from item 2.
- **UX.** Nothing new to tap.
- **Motion.** `popEntering`, `SPRING_POP`, `hapticSuccess`, `ValueTick`. Reduced motion: the row is removed and the check appears with no movement.
- **Impact H, effort S to M, no migration.**

### 5. Fix the three open money bugs

- **B-242 (High).** The last admin can leave, and the group then has nobody who can remove members or delete it. Splitwise's "no admins" complaint shows how much users care. Change: on leave or account deletion, promote the longest-standing live member in the same server call; block the leave only when nobody else is live. Migration: yes (RPC).
- **B-259 (High, wrong money).** The payer taps "I paid" and the receiver taps "Mark received" while both are offline. Expected one payment; the backlog says two payments and a flipped balance. Change: the server treats a second settlement between the same pair, for the same amount, inside a short window as a confirmation of the first. Migration: yes (RPC).
- **B-368 (Medium).** The "40 of 100" part-payment notice takes its total from direct pairwise debt, so it is lost or wrong when the transfer comes from the simplified plan. Change: take the total from the transfer the person tapped. No migration.
- **Impact H, effort M.**

### 6. Trip total and "your share" on the group hero

- **Problem.** "How much has this trip cost me?" needs a trip to the Spending screen. The hero shows the balance only.
- **Market.** Tricount shows the total and "my total" at the top of every group.
- **Change.** One muted line under the hero balance: "Total 84,000 · your share 21,000", per currency, tapping through to Spending. In a converting group this is one figure.
- **UX.** One line, no card. It must fit 360dp; drop "your share" before wrapping.
- **Motion.** `ValueTick` when the total changes after a save.
- **Impact M, effort S, no migration.**

### 7. Long-press on an expense row

- **Problem.** There is no way to copy last week's grocery bill. There is no duplicate anywhere in the group code, and expense rows have no long-press (Friends rows do).
- **Market.** Splitwise and Settle Up both let you repeat a past expense.
- **Change.** Long-press opens the standard `OverflowMenu` with Duplicate (opens add-expense prefilled, today's date) and Delete (with the existing Undo toast).
- **Pushback.** Do not add swipe actions as well. One gesture is enough, and swipes fight the tab pager.
- **Motion.** `PressableScale` dip on press; the menu already animates.
- **Impact M, effort S, no migration.**

### 8. Activity filter by type, and Restore

- **Problem.** The feed filters by date and by group only. In a busy group, "show me only payments" is not possible. A deleted expense can be restored only from the toast shown at the moment of deletion (`useRestoreExpense` has one caller).
- **Market.** Splitwise shows deleted expenses with an "undelete" action in the feed.
- **Change.** A `SegmentedPills` row: All, Expenses, Payments, Comments. Add a Restore button on a "deleted" activity row, calling the existing restore.
- **UX.** One row of pills above the feed; no sheet.
- **Motion.** The selected pill slides (plan 07). No list reflow animation: this is a frequent control.
- **Impact M, effort S to M, no migration.**

### 9. Settle one bill (B-038, owner decision pending)

- **Problem.** "I'll pay you back for the hotel now, the rest later" has to be typed as a part payment with the right number.
- **Market.** Google Pay settles chosen bills with one person.
- **Change.** On an expense you owe on, one button: "Settle this bill". It opens the same confirm sheet with the amount filled and the allocation set. The core already supports allocations (`settlement/apply.ts`).
- **Check first.** B-362 says the settlement RPC once accepted another group's expense as an allocation; confirm that fix is complete before exposing this.
- **Impact M, effort M, no migration expected.**

### 10. Repeat reminder until settled

- **Problem.** Reminding is manual and limited to one a day. People forget to remind, and feel awkward doing it.
- **Market.** Splitwise sends reminder emails.
- **Change.** In the Remind sheet, one extra choice: "Remind weekly until paid". The server sends the existing push; it stops on payment. Off by default, shown to both sides, and the receiver can mute it.
- **Pushback.** Do not make it automatic for everyone. An app that nags by default gets muted and uninstalled.
- **Impact M, effort M, migration yes (a schedule row and a cron).**

### 11. Several payers on an itemised bill (B-106)

- **Problem.** Split by item allows only the signed-in member as the sole payer.
- **Change.** Reuse `PayersEditor` on the itemise screen. Check that the receipt scan path still fills one payer by default.
- **Impact M, effort M, no migration.**

### 12. Baseline motion on the group screen

See section 7. **Impact M, effort S, no migration.**

### 13. Small fixes

- **Percent field rejects a comma** ("33,33") while shares accepts it (B-271). Matters in every market that writes decimals with a comma.
- **Zero-stake wording.** A bill where you paid exactly your own share reads "Settled" on the pill and "All settled" to a screen reader (`lib/expenseCaption.ts:23`, `app/group/[id]/index.tsx:535`). Nothing was settled; "Even" or "Your share only" is accurate.
- **Expense note has no length cap** (B-282), so a long note can be refused at sync. This breaks the "no sync refusal errors" rule; cap it in the field.
- **Leave, remove and delete are online-only calls** (B-266). Offline they should say "needs a connection" and do nothing.

### 14. Custom categories for group expenses (B-571)

Group expenses have a fixed category list. Settle Up sells custom ones. **Impact M, effort M, migration yes.** Lower priority than everything above.

## 5. Open bugs in this area from the backlog

Not re-verified on a device in this pass. Status is as recorded in `docs/backlog.md`.

| Id                  | Finding                                                                                    | Severity note |
| ------------------- | ------------------------------------------------------------------------------------------ | ------------- |
| B-242               | Last admin can leave; group is left with no admin                                          | Broken flow   |
| B-259               | Same payment recorded by both sides offline gives two payments                             | Wrong money   |
| B-368               | Part-payment notice wrong under simplify                                                   | Confusing     |
| B-083, B-254        | Two phones edit one expense offline; one edit is dropped with no notice                    | Partly done   |
| B-095               | A USD re-split showed rupees in Activity (resplit rows carry no currency)                  | Partly done   |
| B-088               | Underscores in a comment rendered as italics and ate characters                            | Partly done   |
| B-089               | Invite preview showed a stale "Could not open this invite" before Join                     | Not started   |
| B-267               | Delete a group with debts in two currencies: the warning must list both                    | Partly done   |
| B-269               | A 15 to 20 digit amount has no cap in the field                                            | Partly done   |
| B-049, B-205, B-206 | QR join, web join and the receiver's side of settle were never tested with a second person | Test gap      |

## 6. Dead and duplicate UI

| What                                                                                 | Where                                                                                                                               | Suggested action                                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Trip plan screen, 1,121 lines, hidden by a flag                                      | `app/group/[id]/plan.tsx`, `index.tsx:213`                                                                                          | Decide: reopen or remove. See improvement 1                       |
| Trip recap screen, linked only from the hidden plan                                  | `app/group/[id]/recap.tsx`                                                                                                          | Reopen from the ⋮ menu                                            |
| Places list, linked only from the hidden plan; the group screen has its own Map tab  | `app/group/[id]/map.tsx`                                                                                                            | Delete; the tab replaced it                                       |
| Travel split presets (car rental, riders, treat, by units) with no caller in any app | `packages/core/src/split/travel.ts`                                                                                                 | Delete with its tests, or build a UI. Nobody has asked for the UI |
| `fairness()` is used by the web plan page only                                       | `packages/core/src/trip/fairness.ts`                                                                                                | Keep; note that mobile never shows it                             |
| `balanceDeckSlides` has no caller in mobile, web or agent code                       | `packages/core/src/balances/heroSlides.ts`                                                                                          | Confirm, then delete                                              |
| Two split-kind selectors that do the same job                                        | `SplitKindChips` (recurring edit, field sheet) and `SplitKindSegments` (add expense, voice) in `components/expense/SplitEditor.tsx` | Keep Segments; it fits four choices on 360dp without scrolling    |
| Design standard lists "plan" in the ⋮ order while the row is hidden                  | `docs/design-standard.md`                                                                                                           | Update when the decision in row 1 is made                         |
| Redirect-only route for old links                                                    | `app/group/[id]/settle.tsx`                                                                                                         | Keep; it is 13 lines and protects stored deep links               |

## 7. Animation and motion

The house rules already exist (`docs/animation-plans/AUDIT.md`): calm, not bouncy; bounce only when money arrives; no counting-up money; no entrance replay on refetch; every effect gated by `useReducedMotion`. The kit is `Stagger`, `PressableScale`, `DetailEnter`, `popEntering`, `settleEntering`, `ValueTick`, `ListPresence`, with `EASE_OUT`, `SPRING_SETTLE` and `SPRING_POP`. No new library is needed, so all of this can ship by OTA.

Finding: in the group, friends, settle, join, invite and activity screens, the kit is used once.

| #   | Opportunity                                                                                                    | Where                                      | How                                                                 | Reduced motion                                      |
| --- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------- | --------------------------------------------------- |
| A1  | **Payment recorded.** Row collapses, check pops, one success haptic, balance ticks                             | `components/settle/SettleBody.tsx`         | As rentals plan 04: `popEntering`, `ValueTick`, `hapticSuccess`     | Row removed, check shown, no movement; haptic stays |
| A2  | **Joined.** After Join, the invite card settles into the group header and your avatar pops into the member row | `app/join.tsx`                             | `DetailEnter` on the group screen, `popEntering` on the new avatar  | Plain navigation                                    |
| A3  | **By family / By person.** Family rows open and close with their people sliding out from under the family row  | Balances tab in `app/group/[id]/index.tsx` | Layout transition with `SPRING_SETTLE`; chevron turns, not swaps    | Instant toggle                                      |
| A4  | Press dip on expense rows, balance rows and group cards                                                        | `index.tsx`, `components/GroupCard.tsx`    | Swap `Pressable` opacity for `PressableScale`                       | Opacity only                                        |
| A5  | A just-saved or just-synced expense arrives in the list                                                        | Expenses tab                               | `ListPresence` on the new row only; never on first load or refetch  | No motion                                           |
| A6  | Simplify: direct debts merge into the fewer simplified payments, once, when the toggle is turned on            | `app/group/[id]/simplify.tsx`              | Rows fade and settle with `settleEntering`, 55 ms step, capped at 8 | Instant swap                                        |
| A7  | Split editor: per-person amounts tick when the kind or a weight changes                                        | `components/expense/SplitEditor.tsx`       | `ValueTick` (180 ms) on the amount only                             | No motion                                           |
| A8  | Invite card and QR arrive                                                                                      | `app/group/[id]/invite.tsx`                | `DetailEnter` on the card; QR fades in when painted                 | No motion                                           |

Do not animate: the expense list on tab switch, filter results, activity rows, balances counting up, or the group tab bar beyond the sliding pill.

## 8. Considered and not recommended

- **Moving money inside Waves** (B-575). It needs licences in five markets. The hand-off covers the need.
- **Emoji reactions on expenses.** Comments exist. Reactions need a table, sync, notifications and moderation for a small gain. Revisit if comment use is high.
- **Swipe actions on rows.** Long-press covers it with one gesture.
- **A stored default split with its own settings row.** The last-expense prefill is smaller and needs no migration.
- **Travel split presets as new buttons.** Shares and exact already cover them.
- **A group whiteboard or notes.** The trip plan already holds notes; reopen that first.

## 9. Not checked

- Nothing was run on a device or simulator; bugs in section 5 are from the backlog, not re-tested.
- Reddit and Trustpilot were blocked, so complaint quotes come from review pages and search summaries.
- Settle Up and Splid prices disagree between sources; do not quote them.
- The web app (`apps/web`) was read only where it shares core code.
- Whether B-362 (allocation from another group) is fully fixed, which improvement 9 depends on.
