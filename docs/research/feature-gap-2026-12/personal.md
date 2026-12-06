# Feature gap: personal, family and couple money

Written 2026-12-06 against `main` at `e324442dd`. Read-only research: no code was changed.

Scope: expenses list, categories, budgets and plan, bills and reminders, income, reports, Ask, statement import, payment methods, rentals, vehicles, investments, needs, dates, recurring, search, export. Family and Couple spaces render the same screens as Personal (`components/household/HouseholdScreen.tsx:441` mounts `PersonalToday`), so every item below applies to all three unless it says otherwise.

How to read the ratings. **Impact** H/M/L: how many people in the five markets feel it, and how often. **Effort** S = up to a week for one builder, M = one to three weeks, L = more or needs a native build or outside service. **Migration**: personal records are blobs the server does not read, so a new _field_ needs none; a new _record kind_ needs one line in the `personal_records` kind check (as `20261220090000_personal_records_wealth_kinds` did).

## Short answer

- Waves is already level with the manual trackers (Money Manager, Spendee free, Wallet free) and ahead of every leader on four things: it works offline, it has no bank-credential link to break, it covers things nobody else does (rentals, vehicles, licence, papers), and Family and Couple cost nothing extra.
- It is behind the paid leaders on five things that are table stakes in 2026: a subscriptions view, budgets that roll over, a transactions list you can act on in bulk, a category memory that learns from corrections, and a way to get your own data out (no personal export was found).
- The cheapest wins are code that is written and not shown: the subscription detector (`packages/core/src/personal/services/detect.ts:232`) and the saving tips and cushion maths (`packages/core/src/personal/plan.ts:303,371`) have no live screen.
- Motion: Rentals got its eight plans built. Personal Home, Budgets, Reports, Recap and Review still have almost none. The three best moments are in "Top 3 animation opportunities".

## 1. What Waves has today

One line per feature, with its file. Paths are under `apps/mobile/src/` unless they start with `packages/`.

### Personal home and entry

| Feature                                                                                                                                                                                                       | File                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Personal home: Day/Week/Month/Year switch, one spend figure with change line, latest entries, top categories (tappable), "Needs you" card with inline Mark paid / Remind / Mark received, overall budget card | `components/personal/PersonalToday.tsx`, `app/(tabs)/me.tsx`                              |
| Tab header: space pill, bell, voice mic, grouped ⋮ menu (11 rows, guarded by test)                                                                                                                            | `components/personal/PersonalTabHeader.tsx`, `lib/personalMenu.ts`                        |
| Add or edit expense / income, once or repeating; currency picker; payment method; place; reimbursable; receipt photo; voice note; "split with a group" hand-off                                               | `app/personal/entry.tsx`                                                                  |
| Quick add sheets and shortcuts                                                                                                                                                                                | `components/QuickAddSheet.tsx`, `components/QuickExpenseSheet.tsx`, `lib/quickExpense.ts` |
| First-run setup: income, home, bills, loans, eating out, savings, cap (offered, never forced)                                                                                                                 | `app/personal/setup.tsx`, `lib/personalSetup.ts`                                          |
| All "needs" in one list (to collect, to pay)                                                                                                                                                                  | `app/needs.tsx`, `components/calm/NeedsYouCard.tsx`                                       |
| Hide amounts (eye)                                                                                                                                                                                            | `lib/amountsHidden.ts`                                                                    |

### Transactions, categories, search

| Feature                                                                                                                                                                                           | File                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Every entry by day, month summary card, kind tabs (All / Expense / Income / loan payments), debounced search over note, category and amount, one category filter, drill-ins from Home and Reports | `app/personal/transactions.tsx`, `lib/txnLedger.ts`                          |
| Built-in categories with market variants, icons, custom categories                                                                                                                                | `packages/core/src/category/*`, `app/settings/categories.tsx`                |
| Static category guess from text (voice, capture, statement drafts)                                                                                                                                | `packages/core/src/category/merchant.ts`, `lib/statementImport/drafts.ts:64` |
| Timeline of every expense across groups, list or map                                                                                                                                              | `app/timeline.tsx`, `components/timeline/TimelineBody.tsx`                   |

### Budgets, plan, bills, income, reminders

| Feature                                                                                                                           | File                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Monthly budgets: one overall cap and one per category; ring; editor with stepper and "last six months cost" hint; duplicate guard | `app/personal/budgets.tsx`, `packages/core/src/personal/budgetContext.ts`                |
| Recurring rules (weekly, twice a month, monthly, yearly, every N), auto-post or remind, pause and resume, end date                | `app/personal/recurring.tsx`, `packages/core/src/personal/compute.ts`, `frequency.ts`    |
| One rule period by period ("did July get paid?"), fill a missed period                                                            | `app/personal/source/[id].tsx`                                                           |
| Upcoming: Overdue / This week / Later this month / Next month / Later; Mark-paid row exit animation                               | `app/personal/upcoming.tsx`, `lib/personalUpcoming.ts`                                   |
| Money calendar: month grid of what is due, per-day total                                                                          | `app/personal/calendar.tsx`, `components/home/MoneyCalendar.tsx`, `lib/moneyCalendar.ts` |
| Big bills: yearly and quarterly bills, monthly set-aside, per-currency threshold                                                  | `app/personal/bigbills.tsx`, `components/home/BigBills.tsx`                              |
| Loans given and taken, part payments, shared loan linked to a 1:1 group                                                           | `app/personal/loans.tsx`, `packages/core/src/personal/syncedLoan.ts`                     |
| Plan notifications: bill the evening before, weekly recap, monthly recap, opt-in "left today"; max one a day, three a week        | `lib/planNudge/plan.ts`                                                                  |
| Day plan maths: left today, left this week, daily pace                                                                            | `packages/core/src/personal/plan.ts:86-123`                                              |
| Private dates (birthdays, anniversaries), festival reminders per country                                                          | `app/dates/index.tsx`, `app/dates/edit.tsx`, `lib/dateReminders/`                        |
| Add a reminder                                                                                                                    | `components/personal/AddReminderSheet.tsx`                                               |

### Reports, recap, Ask

| Feature                                                                                                                                                 | File                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Reports: six months earned vs spent, month split, by-category list that opens the entries, names currencies left out                                    | `app/personal/spending.tsx`, `packages/core/src/personal/spending.ts`                             |
| Recap: four-page story of last week or month                                                                                                            | `app/personal/recap.tsx`, `packages/core/src/personal/plan.ts:160-246`                            |
| Ask about your spending (Pro): consent first, aggregates only leave the phone, numbers computed on device and grounded-checked, This month / Last month | `app/personal/ask.tsx`, `packages/core/src/personal/digest.ts`, `supabase/functions/spending-ask` |

### Capture and import

| Feature                                                                                                                                                                                                                           | File                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Review inbox of drafts from SMS, paste, screenshots and statements                                                                                                                                                                | `app/(tabs)/captures.tsx`, `app/captures/messages.tsx`, `app/captures/paste.tsx`                    |
| Bank SMS parsing on Android, multi-locale                                                                                                                                                                                         | `packages/core/src/sms/*`                                                                           |
| Statement import: CSV / spreadsheet / OFX / PDF with text layer read on the phone; scans and unknown layouts read by AI after redaction; duplicate and balance checks; password PDFs handled on device; Free preview then paywall | `app/captures/statement.tsx`, `packages/core/src/statement/*`, `supabase/functions/parse-statement` |
| Receipt scan, voice entry, hold-to-talk                                                                                                                                                                                           | `app/scan.tsx`, `app/voice.tsx`                                                                     |
| Import from other apps (groups)                                                                                                                                                                                                   | `app/settings/import.tsx`, `components/import/*`                                                    |

### Things you hold

| Feature                                                                                                                                  | File                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Money tab: Investments, Vehicles, Rentals with a live one-line summary each, other currencies named                                      | `app/personal/accounts.tsx`, `lib/personalAccounts.ts`         |
| Investments: hand-kept holdings, money in and out, entered value, monthly schedule, maturity date, Free limit                            | `app/investments/*`, `packages/core/src/personal/wealth.ts`    |
| Rentals (landlord): properties, tenants, rent due, 12-month strip, deposit, yearly raise, receipts, papers on the phone, lease-end nudge | `app/rentals/*`, `components/wealth/*`, `components/rentals/*` |
| Couple rentals in the Couple space                                                                                                       | `components/couple/CoupleRentalsExtras.tsx`                    |
| Vehicles: per-vehicle spend by kind, renewals, papers, sold group, driving licence with expiry                                           | `app/vehicles/*`                                               |

### Data out, devices

| Feature                                                | File                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| Export groups as JSON / CSV / PDF                      | `app/settings/export.tsx`, `supabase/functions/export-data` |
| Loan statement share / print                           | `app/personal/loans.tsx`, `lib/print.ts`                    |
| Backup and restore                                     | `app/settings/backup.tsx`                                   |
| iOS widgets: a search launcher and a Scan control only | `apps/mobile/targets/widgets/index.swift:191,219`           |
| Watch quick add                                        | `apps/mobile/targets/watch`, `lib/watch/bridge.tsx`         |

### Not found in the code

- A personal export: `supabase/functions/export-data` has no mention of personal records, and no CSV or share path exists under `app/personal` except the loan statement.
- Accounts with balances, transfers between accounts, net worth. "Payment method" is a label on an entry (`packages/core/src/personal/types.ts:80`).
- Budget rollover, weekly or pay-cycle budgets, budget threshold alerts.
- Goals or savings pots (built in #1812, removed in #1817).
- Tags, a "for whom" person on an entry, splitting one entry across categories.
- A category memory that learns from corrections (`guessCategory` is a static table).
- Bulk select, swipe actions or sort on Transactions.
- A subscriptions screen (the detector feeds Ask only: `packages/core/src/personal/digest.ts`).
- A spending widget.

## 2. Market comparison

Web research ran on 2026-12-06 through search results that were mostly review sites; official pricing pages could not be fetched. Prices are third-party figures. "(unverified)" marks a claim from one weak source or from background knowledge.

| App                                          | What it does better than Waves                                                                                                                                | What its users complain about                                                                       | What Waves already beats                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **YNAB** (about $109/yr, no free tier)       | Envelope method with Targets that fill; approve-and-categorise inbox; split transactions, flags; shared with up to 6 people; teaching content                 | Price rises (a silent $99 to $109 renewal); steep learning curve; bank sync breaks; mobile lags web | Free; no method to learn; works with no bank link; India / UAE usable       |
| **Monarch** ($99.99/yr, 7-day trial)         | Flex or category budgets with rollover; recurring and bills calendar; goals; net worth; Sankey cash-flow chart; investments; partner sharing at no extra cost | Price; sync breakage on some banks; mobile has fewer features than web                              | Offline; rentals, vehicles, papers; SMS and statement import outside the US |
| **Copilot** (about $95/yr, Apple only)       | Best motion and design in the category; auto-categorisation that learns from fixes; review inbox; recurring detection; month and year in review; widgets      | No Android; price; US bank list only                                                                | Android; global; voice entry; free tier                                     |
| **Rocket Money** (freemium, US only)         | Subscriptions found automatically, cancel help, bill alerts, net worth                                                                                        | Billing after cancel; hard to leave Premium; savings claims                                         | No dark patterns; works outside the US                                      |
| **Spendee** (about $36/yr)                   | Pretty category budgets; shared wallets; multiple wallets with balances                                                                                       | Bank coverage patchy; custom categories and wallets paywalled                                       | Custom categories free; richer bills and recurring                          |
| **Wallet by BudgetBakers** (free + premium)  | Accounts with balances, debts, goals, planned payments, wide bank coverage, shared accounts                                                                   | Sync failures; slow support; paywall                                                                | No sync to fail; calmer screens; assets                                     |
| **Money Manager (Realbyte)** (free with ads) | Two-tap entry; calendar view of spend per day; accounts and transfers (double entry); receipt photos; PC editing                                              | Ads; dated look; no automation; backup worries                                                      | Voice, SMS, statement and receipt capture; modern look; AI                  |
| **axio / Walnut** (India, free)              | Reads bank SMS with zero setup; bill reminders; balances from SMS                                                                                             | Became a lending funnel; upsell; SMS permission worry                                               | Neutral (no loans to sell); SMS read on the phone; works outside India      |
| **Jupiter** (India, neobank)                 | Pots for goals; spend insights from real account data                                                                                                         | Freezes; account closures; India only; needs their bank account                                     | No bank account needed; global                                              |
| **Emma** (UK, free to £14.99/mo)             | Subscription detection; open-banking feed; net worth; offline accounts                                                                                        | Price; constant upgrade nudges; slow refunds                                                        | Fewer nudges; real free tier; landlord tools                                |
| **Honeydue** (US, free)                      | Couples: joint view, chat and comments on a transaction, choose what each partner sees, bill reminders                                                        | Glitchy; only a per-category monthly limit; no desktop; US only                                     | Couple space is global and offline; richer budgets; couple rentals          |

### What the leaders share (2026 table stakes)

1. A review inbox that learns from your fixes.
2. Subscription and recurring detection with a bills calendar.
3. Budgets with rollover.
4. Search and filters you can combine, and act on in bulk.
5. Split transactions and tags.
6. Accounts and net worth, including investments.
7. Cash-flow and trend reports, plus a month or year in review.
8. Shared household access.
9. CSV export.
10. Widgets and reminders.

Waves has 2 (half), 7 (half), 8 and 10 (reminders only). It lacks 3, 5, 6 and 9 for personal data, and 1 and 4 in part.

### Gaps the leaders leave open

- Bank sync is a US and Canada product. India, UAE and Australia are served badly, and sync breakage is the top complaint everywhere. A manual, SMS and statement app has no such failure.
- Price fatigue: YNAB, Monarch and Copilot are $95 to $110 a year with no free tier.
- No Android Copilot: nobody on Android has that level of polish.
- Couples and families are thin: Honeydue is US-only and basic; Spendee's sharing is manual.
- None of the eleven covers rentals, vehicles and papers beside daily money (unverified, none found).

## 3. Ranked improvements

Ranked by impact for effort. Each has: the problem, the market reference, the change, UX notes, motion, and ratings. Motion uses the house kit only (`lib/anim.tsx`: `Stagger`, `PressableScale`, `DetailEnter`, `EASE_OUT`, `SPRING_SETTLE`, `SPRING_POP`; `components/standard`: `ValueTick`, `ListPresence`) and every item is gated on `useReducedMotion()` from `@/lib/reducedMotion`. The AUDIT's rejections stand: no counting-up money, no row entrances on Transactions, no replay on refetch.

### 1. Subscriptions view from the detector that already exists

- **Problem:** people cannot see what repeats and what it costs a year. The detector is written and tested but only Ask reads it.
- **Market:** Rocket Money, Emma, Copilot, Monarch all lead with this.
- **Change:** a "Subscriptions" filter on Recurring (`app/personal/recurring.tsx`): per-month and per-year total, next date, and a "Found in your entries" card of `detectRecurring` candidates with one action, "Track this". Run it after a statement import too ("We found 6 repeat payments").
- **UX:** one card, three rows, "Show N more". No cancel service, no advice words ("Never say" list).
- **Motion:** a tracked candidate leaves the "Found" card with `ListPresence` (fade 180ms, rows glide 220ms) and the total above updates through `ValueTick`. Reduced motion: instant swap.
- **Impact H · Effort S · Migration: no.**

### 2. A personal export

- **Problem:** there is no way to take personal transactions out as a file. People need it for tax, a claim, an accountant or simply trust. The store listing says export is free.
- **Market:** every leader has CSV export; Emma charges for it.
- **Change:** "Export" in the Transactions ⋮ and in Settings > Export: the current filter (month, category, reimbursable) as CSV, plus a plain PDF. Built on the phone from the local mirror (`packages/core/src/export/pdf.ts` already formats money without floats). A "Reimbursable" preset gives the work-claim report in one tap.
- **UX:** exports what is on screen; one button; file name carries the period.
- **Motion:** none needed beyond the standard button busy state.
- **Impact H · Effort S to M · Migration: no.**

### 3. Budgets that roll over, follow pay day and warn in time

- **Problem:** budgets are calendar-month only, with no carry-over and no warning before the limit. A person paid on the 25th or fortnightly cannot budget their real cycle.
- **Market:** Monarch (rollover, flex), YNAB (targets), Spendee and Wallet (weekly / custom periods), Honeydue (limit alerts).
- **Change:** three optional fields on `PersonalBudget`: `rollover` (yes/no), `period` (month / week / pay cycle) and `alertAt` (80%, 100%). Add a budget alert kind to `lib/planNudge/plan.ts` under the same one-a-day cap. Offer "Suggest from my last 3 months" using `budgetSpendWindow`.
- **UX:** the editor keeps one amount field; the three options sit behind "More options". Default behaviour does not change.
- **Motion:** the budget bar fills from its last value to the new one on screen focus after a save (`withTiming` 260ms `EASE_OUT`, scaleX on the UI thread); crossing 100% tints the bar once with a 200ms colour change and a light haptic. Reduced motion: bar drawn at its value.
- **Impact H · Effort M · Migration: no.**

### 4. Category memory: fix it once, never again

- **Problem:** `guessCategory` is a fixed table. A person who files "BigBasket" under Household must do it for every import and every SMS. This is the main reason review inboxes feel like work.
- **Market:** Copilot (learns from fixes), YNAB and Monarch (rules), Wallet.
- **Change:** when a category is changed on a draft or entry that has a merchant name, save `merchant → category` in a small on-device map (synced as one personal record) and consult it before `guessCategory`. After the change, offer one quiet line: "Also change 7 other BigBasket entries? Change".
- **UX:** no rules screen in v1. The rule is made by doing, and shown only as the one nudge row.
- **Motion:** the corrected chip crossfades to the new category (160ms); the "also change 7" row slides in under it with `FadeInDown` 200ms.
- **Impact H · Effort M · Migration: one line if stored as a new record kind; none if stored inside an existing settings record.**

### 5. Transactions you can act on

- **Problem:** the summary card ignores the filters (`app/personal/transactions.tsx:328` always sums the month), there is one filter (category) behind two different buttons (`:179`, `:201`), and nothing can be done to more than one entry at a time. After a statement import of 200 rows that is painful.
- **Market:** Copilot and Monarch (multi-select, bulk edit, saved filters), Money Manager (totals follow the view).
- **Change:** (a) summary follows the filtered rows; (b) one filter sheet: category, payment method, amount range, reimbursable, has receipt, vehicle / property; (c) long-press to select, then "Change category" and "Delete" with Undo; (d) swipe left on a row for Delete, right for Category, using the existing `SwipeRow`.
- **UX:** one 40dp filter button with a count badge (the standard's search row). Remove the second chip.
- **Motion:** selection mode: a check disc scales in on each visible row (`SPRING_SETTLE`, 0.8 to 1); the bottom action bar rises 220ms `EASE_OUT`. Deleted rows fade 180ms. No list entrance.
- **Impact H · Effort M · Migration: no.**

### 6. Safe to spend until pay day (cash-flow line)

- **Problem:** Home says what was spent. It does not answer the question people open a money app for: "can I afford this before my salary comes?"
- **Market:** Monarch cash flow, Copilot, YNAB's "available"; in India, Jupiter's insights.
- **Change:** one line under the Home figure for Month view: "{amount} free until {pay day} · about {x} a day", from income rules, bills still due and budget (`dayPlan`, `budgetDailyPace` already compute most of it). Tapping opens the Calendar with a running "after this bill" figure per day.
- **UX:** one sentence, calm rule 8. Shown only when an income rule exists; otherwise a nudge row "Tell Waves your pay day".
- **Motion:** the line uses `ValueTick` when an entry is saved. On the Calendar, selecting a day slides one highlight between cells (220ms `EASE_IN_OUT`) in place of a colour swap.
- **Impact H · Effort M · Migration: no.**

### 7. Faster entry and regional defaults

- **Problem:** a new entry is a full page that defaults to Cash (`app/personal/entry.tsx:276`) in every country, the iOS date picker stays open inline (`:566-571`, also `loans.tsx:1107`, `source/[id].tsx:493`), and an edit is not clearly titled.
- **Market:** Money Manager and Monefy add an expense in two taps; Copilot's forms close themselves.
- **Change:** default the payment method to the last one used, else by region (card in US / UK / AU / UAE, instant transfer in India); put the iOS picker in a sheet with Done (one shared component for the three files); make amount → category tile → Save reachable without scrolling on 360dp.
- **UX:** nothing new on screen. Fewer taps.
- **Motion:** on Save, the amount field gives a single success haptic and the screen dismisses; Home's figure ticks (`ValueTick`, already wired). Keep it that quiet: this is a tens-per-day action.
- **Impact H · Effort S · Migration: no.**

### 8. Show the insights that are already computed

- **Problem:** `saveTips`, `cushionMonths` and `weekVsUsual` exist in core and their only screen, `components/PersonalPlanCards.tsx`, is imported by nothing. Home has no positive feedback ("success loop" in the roast is still half open).
- **Market:** Copilot and Emma surface one insight at a time; Monarch's weekly review.
- **Change:** one nudge row on Home under the summary, at most one a day: "Eating out is ₹1,200 under your usual this week" or "3 subscriptions cost ₹14,000 a year · See". Then delete `PersonalPlanCards.tsx`.
- **UX:** `NudgeRow` from `components/calm`. Dismiss hides it for the week. Never advice words.
- **Motion:** the row fades in once per day (200ms); dismiss collapses height 180ms.
- **Impact M to H · Effort S · Migration: no.**

### 9. Ask: follow-ups, longer periods, answers you can tap

- **Problem:** Ask answers one question about this or last month. People ask "and last year?" next, and want to open the entries behind a number.
- **Market:** Copilot and Monarch assistants (Monarch unverified) answer over all history and link to transactions.
- **Change:** period choices 3 months / this year / last year (the digest already takes a range); keep the last three turns as context; each fact row under an answer opens Transactions with that filter; suggestion chips send on tap. One free question a month so Free users see it work.
- **UX:** still one input, one answer card. No chat history screen.
- **Motion:** the answer card arrives with `DetailEnter` (scale 0.97 to 1 + fade); fact rows stagger at 55ms, capped at 5. While waiting, three dots pulse; reduced motion shows a static "Thinking".
- **Impact M to H · Effort M · Migration: no.**

### 10. Reports that answer "what changed?"

- **Problem:** Reports shows six months and one month's categories. It cannot compare a category over time, show top merchants, or show a year.
- **Market:** Monarch (Sankey, trends), Copilot (category trend lines), Wallet and Spendee (period compare).
- **Change:** (a) tapping a chart bar selects that month; (b) each category row shows "↑ 12% vs last month"; (c) a category opens a six-month bar for that category above its entries; (d) "Top places" list from `digestMerchant`; (e) a Year option. Skip a Sankey: a single stacked "where it went" bar says the same on a phone.
- **UX:** same screen, same `ListCard`. Replace the gradient bars and `SPEC_ACCENT` hex with theme tokens while there.
- **Motion:** bars grow from the baseline once at mount (scaleY, 260ms `EASE_OUT`, 30ms stagger, max 6); switching month crossfades the category list (160ms) and ticks the total. Reduced motion: bars drawn full.
- **Impact M to H · Effort M · Migration: no.**

### 11. One place and one gesture for "what is due"

- **Problem:** bills appear on five surfaces, each with its own "paid" gesture (Home row button, Upcoming sheet, Recurring ⋮ "Add now", Calendar chip, rule history button). Bell opens Upcoming while ⋮ "Reminders" opens Dates.
- **Market:** Monarch has one Recurring screen with a list / calendar switch.
- **Change:** make Upcoming and Calendar one screen with a `SegmentedPills` List | Calendar switch; Big bills becomes a section in it. "Mark paid" is always a button on the row (calm rule 5). Rename the menu row to "Birthdays and dates".
- **UX:** removes two menu rows' worth of destinations without removing a menu key (the guard test needs every key reachable: keep the keys, point them at the merged screen with the right view selected).
- **Motion:** List ↔ Calendar crossfades (`useCrossfade`, 200ms); the Mark-paid exit from plan 07 is reused everywhere.
- **Impact M · Effort M · Migration: no.**

### 12. Tags and "for whom"

- **Problem:** a family cannot answer "what did we spend on Dad's health this year?" or "what was the Goa trip?" inside Personal. The life-areas study lists this as the small change that unlocks medical, education and parents' support.
- **Market:** YNAB flags, Monarch tags, Wallet labels.
- **Change:** one optional `tags: string[]` field on `PersonalTxn`, with family members offered as the first suggestions. Filter and export by tag.
- **UX:** one "Tag" row in the entry form's facts card, hidden until used once or tapped under "More".
- **Motion:** chips appear with `ListPresence`.
- **Impact M · Effort S to M · Migration: no.**

### 13. Recap worth sharing, and a year in review

- **Problem:** the recap has four pages, cannot be shared, and plays four pages of zeroes in an empty week.
- **Market:** Copilot's month and year in review is its most shared feature.
- **Change:** one page for an empty period; a "Share" button that renders the page as an image with amounts optional; a "Your 2026" recap in the last week of December (the maths is `monthRecap` over 12 months).
- **UX:** amounts hidden by default in the shared image ("Food was my top category"), since money is private.
- **Motion:** this is the one place delight is allowed (rare, emotional): page-to-page slide 260ms `EASE_OUT` with the headline number fading up 8dp; the final page's top category disc pops once with `SPRING_POP` and a success haptic. Reduced motion: plain crossfade.
- **Impact M · Effort S to M · Migration: no.**

### 14. Accounts with balances and net worth (optional)

- **Problem:** the Money tab shows no money. Wallet, Money Manager and Spendee users look for "how much is in my bank and my wallet", and transfers between them.
- **Market:** Wallet, Money Manager (double entry), Monarch and Emma (net worth).
- **Change:** an optional "Accounts" card on Money: name, kind (cash / bank / card), a balance the person types or that a statement import sets (`packages/core/src/statement/balance.ts` already reads it). Entries with a matching payment method move the balance. A "Net worth" line: accounts + entered investment values − loans owed, per currency, labelled "Values you entered".
- **UX:** off until the person adds the first account; never asked for in setup. Push back on double-entry and reconciliation: not granny-simple.
- **Motion:** balance uses `ValueTick` only.
- **Impact H · Effort L · Migration: one line (new record kind `account`).**

### 15. Credit card as a thing with two dates

- **Problem:** a card bill is the payment people most fear missing; today it is a recurring bill with a guessed amount, and paying it can be counted as spending twice.
- **Market:** CRED (India), Copilot and Monarch card views.
- **Change:** as the life-areas study proposes: name, last four digits, statement day, due day; ask once a month "How much is this bill?"; remind three days before; mark the payment as a transfer so it is not spent twice.
- **UX:** one card on Money, one question a month.
- **Motion:** reuse the "rent received" beat (plan 04) for "bill paid".
- **Impact H · Effort S to M · Migration: one line (new record kind), or none if modelled as a recurring rule with extra fields.**

### 16. Goals and an emergency fund (needs an owner decision)

- **Problem:** every leader has goals; Waves removed group goals in #1817 with no reason written down.
- **Market:** YNAB targets, Monarch goals, Jupiter pots, Wallet goals.
- **Change:** Personal only, no money movement: name, target, date; Waves says "about {x} a month"; the person taps "Put in" to log progress. An emergency-fund preset uses `cushionMonths`.
- **UX:** one card on Money. Find out why #1817 happened first.
- **Motion:** the progress ring fills on "Put in" (strokeDashoffset 400ms `EASE_OUT`); reaching 100% is the second place a `SPRING_POP` check and haptic are earned.
- **Impact H · Effort M · Migration: one line (new record kind).**

### 17. A spending widget and quick-add

- **Problem:** the only widgets are a search launcher and a Scan control. The leaders put "left this month" on the home screen.
- **Market:** Copilot, YNAB, Monarch widgets; Money Manager's Android quick-add widget.
- **Change:** one small widget: spent today / left this month, tap to add. iOS first in `targets/widgets/index.swift`; Android after.
- **UX:** honours the hide-amounts eye (shows dots).
- **Motion:** none.
- **Impact M · Effort M to L · Migration: no. Needs a native build, so it waits for the next store release (EAS free-plan limit).**

### 18. Split one entry across categories

- **Problem:** one supermarket bill is food, household and a gift. Budgets by category are wrong without a split.
- **Market:** YNAB, Monarch, Copilot.
- **Change:** "Split by category" under More in the entry form: rows of amount + category that must add up; stored as `parts` on the entry; category totals read the parts.
- **UX:** hidden by default; the remaining amount fills the last row on its own.
- **Motion:** new rows enter with `ListPresence`; the "left to assign" figure ticks.
- **Impact M · Effort M · Migration: no (touches every category total in `packages/core/src/personal/spending.ts`, so test well).**

### 19. Couple and family touches

- **Problem:** the shared spaces mirror Personal but have little that is about being two people.
- **Market:** Honeydue: comment or react on a transaction, choose what your partner sees, nudge "your turn to pay".
- **Change:** reuse `components/ExpenseComments.tsx` on household entries; a "Private to me" switch on an entry; a monthly "who paid what" line in the household recap. What the household spaces already have here was not read in full, so check before building.
- **Impact M · Effort M · Migration: depends on where household entries live (group tables may need a column).**

### 20. Statement import polish

- **Problem:** dates are read day-first (a known deferral for the US); a returning user re-picks the same bank layout; nothing happens after import except drafts in Review.
- **Market:** YNAB file import remembers the format; Copilot shows "what we found".
- **Change:** date order by region with a visible switch when ambiguous; remember the last layout; an after-import summary: rows added, duplicates skipped, repeat payments found (item 1), and "categorised 82%".
- **Motion:** the progress banner's bar animates between real stages (never a fake loop); the summary rows stagger once.
- **Impact M · Effort S to M · Migration: no.**

### 21. Smaller items

| Item                                | Reference                                                                                                                          | Change                                                                                                                               | I / E / Migration |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| One period picker                   | Five different pickers today (Home `PeriodSwitch`, Transactions month sheet, Reports and Calendar `MonthSwitcher`, `PlanMonthRow`) | One component; Transactions' month sheet scrolls and uses Home's month grid                                                          | M / M / no        |
| One multi-currency rule             | Wallet shows per-currency totals                                                                                                   | One helper: total the default currency, name the others (the Money tab's rule) for Home "Needs you", Rentals "Due now", Vehicles     | M / S / no        |
| Investments value over time         | Monarch, Wallet                                                                                                                    | Keep each "Update value" as a dated point; a small line on the detail; a value column on the list. Wording stays "Value you entered" | M / S / no        |
| Bank loan details                   | Life-areas #14                                                                                                                     | Rate, term, regular payment; "left" and end date                                                                                     | L to M / M / no   |
| Search everywhere                   | Copilot                                                                                                                            | Search from the Personal header finds entries, bills, loans, vehicles, properties                                                    | M / M / no        |
| Setup: one indicator, pay frequency | US / UK / AU fortnightly pay                                                                                                       | Drop the "Step n of 7" text beside the bar (`app/personal/setup.tsx:205`); offer weekly and fortnightly pay                          | M / S / no        |
| Tenant side of renting              | Life-areas #7                                                                                                                      | Mirror the landlord fields for a renter: deposit, lease dates, receipts                                                              | M / S / no        |

## 4. Bugs and loose ends seen in the code

Checked at `e324442dd`. The November screen audit (`docs/qa/screen-audit-2026-11/06-personal-assets.md`) listed many more; most are fixed (weekly-rule labels, calendar currency, licence delete, Upcoming "Later", sold vehicles, EMI wording, dates order were re-checked and are fine now).

| #   | Where                                                                                               | What                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| B1  | `app/personal/transactions.tsx:328`                                                                 | Summary card is `monthSummary(txns, browseMonth)`: it ignores search, tab and category, so the total does not match the rows. |
| B2  | `app/personal/transactions.tsx:179-217`                                                             | Two filter controls (`filterButton`, `filterChip`) with different icons open the same sheet.                                  |
| B3  | `app/personal/entry.tsx:566-571`, `app/personal/loans.tsx:1107`, `app/personal/source/[id].tsx:493` | iOS date picker is inline and only closes on Android. Same block in three files.                                              |
| B4  | `app/personal/entry.tsx:276`                                                                        | New entries default to `'cash'` in every region.                                                                              |
| B5  | `app/personal/setup.tsx:205`                                                                        | Step label shown beside the progress bar: two indicators (the single-screen-flow rule says one).                              |
| B6  | `components/personal/PersonalToday.tsx:261,270`                                                     | Entries and needs in another currency are filtered out of Home without a word.                                                |
| B7  | `app/personal/transactions.tsx`, `spending.tsx`, `entry.tsx`, `loans.tsx`                           | `SPEC_ACCENT`: a second purple and hex literals beside the theme.                                                             |
| B8  | `apps/mobile/src/app/(tabs)/me.tsx`                                                                 | The Personal tab root is still named `me.tsx` (cosmetic; confuses new readers).                                               |

Still listed open on 1 Dec and not re-checked here: summary budget bar shown twice on Home (`PersonalToday.tsx:332`), loans action bar per card (`loans.tsx:503`), `rentals/add.tsx:78` not reusing `TenantFlow`, duplicate receipt icon (`rentals/[id].tsx:450`), `dates/edit.tsx:33` missing-id state.

## 5. Dead or duplicate UI

| What                                                                                                             | Where                                                                                                                         | Do                                                         |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `PersonalPlanCards` (save tips, cushion) imported by nothing                                                     | `components/PersonalPlanCards.tsx`                                                                                            | Wire one insight into Home (item 8), then delete the file  |
| `detectRecurring` has no screen                                                                                  | `packages/core/src/personal/services/detect.ts`                                                                               | Item 1                                                     |
| Upcoming, Calendar, Big bills, Recurring "Upcoming" tab, Home "Needs you", `needs.tsx`: six views of what is due | `app/personal/upcoming.tsx`, `calendar.tsx`, `bigbills.tsx`, `recurring.tsx`, `app/needs.tsx`                                 | Item 11                                                    |
| Five period pickers                                                                                              | see item 21                                                                                                                   | One component                                              |
| Two filter buttons on Transactions                                                                               | B2                                                                                                                            | Keep one                                                   |
| Two quick-add components at two paths                                                                            | `components/HomeQuickActions.tsx` and `components/home/HomeQuickActions.tsx`; `QuickAddSheet.tsx` and `QuickExpenseSheet.tsx` | Not read in full: check which is live and delete the other |
| Disabled "Share" card on a date, "coming soon"                                                                   | `app/dates/edit.tsx` (audit line 195-211; not re-checked)                                                                     | Remove until it works                                      |
| `Reports` header comment still describes a bills row that was removed                                            | `app/personal/spending.tsx:1-12`                                                                                              | Trim the comment                                           |

## 6. Top animation opportunities

1. **Budget bars and goal rings that fill** (items 3, 16). The bar moves from where it was to where it is after a save, 260ms `EASE_OUT`, and crossing the limit changes colour once with a light haptic. It is the YNAB "target filled" feeling with one transform. Reduced motion: drawn at value.
2. **The "paid" beat, everywhere** (items 11, 15). Rentals already has it (plan 04: collapse, crossfade, check pop, haptic). Use the same component for a bill marked paid on Home, Upcoming and Calendar, and for a card bill. One memorable moment, repeated, becomes the app's signature.
3. **Recap and year in review** (item 13). The only rare, emotional surface in Personal: page slides, headline number rising 8dp, one `SPRING_POP` on the last page, a shareable image.

Also worth doing, smaller: Reports bars growing once at mount (item 10); the Ask answer arriving with `DetailEnter` and staggered facts (item 9); selection mode on Transactions (item 5); a sliding day highlight on the Calendar (item 6).

Do not animate: money counting up, Transactions rows entering, filter changes, tab switches (AUDIT section 3).

## 7. Method and limits

- Code: `graphify query` first, then targeted reads and greps of `app/personal`, `app/(tabs)`, `app/rentals`, `app/vehicles`, `app/investments`, `app/dates`, `app/captures/statement.tsx`, `app/settings/export.tsx`, `components/personal`, `components/home`, `components/household`, `packages/core/src/personal`, `statement`, `category`, `export`. Docs read: `docs/design-standard.md`, `docs/animation-plans/AUDIT.md` and `README.md`, `docs/research/life-areas-gap-2026-11-27.md`, `docs/qa/screen-audit-2026-11/06-personal-assets.md`, headings of `docs/personal-screen-ux-roast.md` and `docs/backlog.md`. `docs/competitors/research.md` covers group-split apps only, so it was skimmed.
- Not read in full: `app/(tabs)/captures.tsx` (3,040 lines, the Review inbox), `app/personal/loans.tsx`, `setup.tsx`, the rentals and vehicles detail screens, the household tabs, `docs/backlog.md` body. Items 4 and 19 should be checked against those before building.
- "Not found" means a search of the listed folders found nothing; it is not proof of absence elsewhere (web app, edge functions).
- Nothing was run on a device. Line numbers are from `e324442dd`.
- Competitor facts come from one web pass on 2026-12-06 through review sites: [Penny Hoarder on YNAB](https://www.thepennyhoarder.com/budgeting/ynab-review/), [Penny Hoarder on Monarch](https://www.thepennyhoarder.com/budgeting/monarch-money-review/), [Penny Hoarder on Copilot](https://www.thepennyhoarder.com/budgeting/budgeting-copilot-money-review/), [Money Crashers on Rocket Money](https://www.moneycrashers.com/rocket-money-review/), [MakerStack on Spendee](https://makerstack.co/reviews/spendee-review/), [Finder UK on Wallet](https://www.finder.com/uk/budgeting/wallet-budgetbakers-review), [Expensify roundup (Money Manager)](https://use.expensify.com/blog/personal-expense-tracker-apps), [Getfinny India roundup (axio)](https://getfinny.app/blog/best-expense-tracker-apps-india-2026), [App Store: Jupiter](https://apps.apple.com/in/app/jupiter-money/id1507748747), [Emma help: plans](https://help.emma-app.com/en/article/what-are-the-features-of-emma-plus-pro-and-ultimate-678fjp), [Money Crashers on Honeydue](https://www.moneycrashers.com/honeydue-review/). Official pricing pages were not fetched; AI features of YNAB and Monarch, Wallet's SMS support and regional bank-sync coverage are unverified.
