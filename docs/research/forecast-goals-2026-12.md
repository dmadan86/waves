# Forecast, goals and daily target (on-device): research and plan

Status: plan for owner review, 2026-12-12. No app code in this PR.

The owner's bet: a forecast is the biggest reason people open Waves every day. Users already enter expenses, transactions, investments, subscriptions, loans, rentals and kids' fees, so the app knows their pattern. This plan turns that into three things people can act on:

1. **Where the money goes next** (3 months, day by day).
2. **Goals** (school fees, house, vacation, gold) worked out as "put aside X a month / week / day".
3. **Today's target** ("Under ₹850 today"), with a gentle push.

Phase 1 is 100% on the phone and uses no AI. Phase 2 (AI, only with explicit permission) is a hook, designed here and built last.

Rules this plan follows: global-first (US, UK, UAE, Australia, India; regional items are hints only), single-screen flows, compact UI built from the standard components, and the "Never say" list in `docs/design-standard.md`.

---

## 0. Decisions in one page

| Topic           | Decision                                                                                                                                                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine          | Pure TypeScript in `packages/core/src/forecast/`. Bigint minor units, `today` passed in, one currency per run (ADR-004), no clock, no I/O. Same style as `personal/plan.ts` and `trip/forecast.ts`.                                                                              |
| Income          | A list of **income streams**, each with a shape (fixed, periodic, weekly, rental, daily wage, irregular). Detected from history, overridden by what the user declares.                                                                                                           |
| Planning figure | For regular streams: the exact schedule. For variable streams: a **conservative** figure (25th percentile) to plan commitments, an **expected** figure (trimmed mean) to show. Goals pass only if the conservative case holds ("on track") or the expected case holds ("tight"). |
| Goals           | Sinking funds: target, date, saved so far give the per-month / week / day amount. Earliest due date is funded first.                                                                                                                                                             |
| Gap closing     | Three levers, each with its maths shown: trim named categories, move the date, lower the target. If a gap remains it is stated as "Short by ₹Z", never as advice to borrow.                                                                                                      |
| Daily target    | "Free to spend today": cash arriving before the next income, minus bills due, minus goal set-asides, minus a small buffer, divided by days. Rounded **down** to a friendly number.                                                                                               |
| Thin data       | Every output carries a confidence level (`high`, `medium`, `low`, `none`) and a list of what to add. Below `low` the card asks for one thing instead of showing a number.                                                                                                        |
| Copy            | The word "safe" is banned by the design standard. The figure is "Today's target" or "Free to spend". Never red, never "overspent", never shaming.                                                                                                                                |
| Storage         | Income streams and goals are device-local records (section 3.2). The forecast itself is **derived on every open and never stored or synced**.                                                                                                                                    |
| Flag            | `forecast` flag through `useFlagEnabled('forecast')` (`apps/mobile/src/lib/flags.tsx`), off by default, plus a `__DEV__` override.                                                                                                                                               |

---

## 1. Inventory of what we can reuse

Everything below was read in the repo on 2026-12-12. Paths are from the repo root. "Gives us" is what the forecast takes from it.

### 1.1 `packages/core` (pure maths, already tested)

| File                                                 | What it is                                                                                                                                                                                                      | Gives us                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `personal/plan.ts`                                   | `dayPlan` (per-day pool for the rest of the month, `leftToday`, `leftThisWeek`), `weekRecap`, `monthRecap`, `saveTips` (over-median, subscriptions, over-budget), `cushionMonths`, `addPlanDays`, `weekStartOf` | The daily-target skeleton. `dayPlan` already divides (income + expected income − expected expense − spent) by days left. We extend it with a goal reserve and a pay-period horizon rather than rewrite it. `saveTips` is the seed of the "trim" lever. `cushionMonths` is the runway number. |
| `personal/compute.ts`                                | `addToDate`, `stepOccurrence`, `nextOnGrid`, `occurrences`, `monthOutlook` (income, expected income, expense, expected expense), `dueInMonth`, `nextRecurring`, `recentMonths`, `monthKey`, `dayDelta`          | Walking every recurring rule across a date range (the day-by-day projection) and the month maths. Handles weekly, semimonthly, monthly (clamped to month end), yearly and `interval`.                                                                                                        |
| `personal/frequency.ts`                              | Named repeat patterns (quarterly, every N months) and the mapping to `cadence` + `interval`                                                                                                                     | "Salary every 3 months" is already storable as a recurring income rule (`cadence: 'monthly', interval: 3`).                                                                                                                                                                                  |
| `personal/types.ts`                                  | `PersonalRecurring` (has `txnKind`, `investmentId`, `tenancyId`, `endDate`, `active`), `PersonalTxn`, `PersonalLoan`, `PersonalBudget`, `PersonalInvestment`; record kinds list in `sync/protocol.ts:1020`      | The data shapes. Note `PersonalLoan` has only principal, counterpart and status (`types.ts:164`): **no EMI, rate or schedule**. Bank EMIs must come in as recurring expense rules, which the detector can find.                                                                              |
| `personal/services/detect.ts` + `catalog.ts`         | `detectRecurring(entries, options)` proposes recurring payments from the ledger with `DetectionConfidence` (`high`, `medium`, `low`) and evidence; direction can be `income`                                    | **Income detection** (salary, rent received) and expense fixed-cost detection. It proposes and never files; the forecast uses candidates as "detected, not yet confirmed" streams.                                                                                                           |
| `personal/verdict.ts`                                | `monthVerdict`, `ledgerIncomeAndBills`, `medianMinor`, `MIN_ENTRIES = 5`, `MIN_PACE_PERCENT = 40n`, `LowReason` (`noHistory`, `fewEntries`, `thin`); statuses `onTrack`, `heading`, `over`, `noIncome`, `low`   | The existing "coverage guard": with thin data the card shows what is known and asks for more. We reuse the same thresholds and the same idea for forecast confidence. `medianMinor` is reusable.                                                                                             |
| `personal/spending.ts`                               | `computePersonalSpending` splits a month into Income / Bills & subs / Everyday; `personalSpendingTrend`, `personalCategoryTotals`                                                                               | The fixed-versus-variable split per month, and per-category totals for the variable baseline.                                                                                                                                                                                                |
| `personal/children.ts`                               | `ChildItem` terms (date, amount, paid), `SavePlan` (target, `dueDate`, `startFrom`, `cadence` monthly/weekly, `setAside[]`), `generateTerms`                                                                    | **Kids' school fees and saving-up are already goals.** The forecast reads unpaid terms as fixed costs on their dates and shows each `SavePlan` as a read-only goal row that opens the Kids screen. No second copy.                                                                           |
| `personal/wealth.ts`                                 | `investedSoFar`, `goingInPerMonth` (SIP rules), `rentDues`, `rentBalance`, `rentCardStatus`, `leaseEndsIn`, `pendingEscalation`                                                                                 | Rental income schedule and lease end (income stops at lease end), SIP outflows (treated as saving, not spending). No projected returns: banned by the Never-say list.                                                                                                                        |
| `personal/digest.ts`                                 | `buildSpendingDigest`, `digestMerchant`, `monthlyEquivalentMinor`, `digestFacts`, `fallbackAnswer`                                                                                                              | Merchant normalisation to match entries to subscriptions; `fallbackAnswer` is the existing **no-model answer path**, a precedent for "explain it locally".                                                                                                                                   |
| `personal/askContext.ts`                             | Bounded digest of records for the AI Ask (`buildRecordsDigest`, caps, grounding checks)                                                                                                                         | The Phase 2 hook: the forecast summary can be added to a digest the user explicitly sends. Nothing to build in Phase 1.                                                                                                                                                                      |
| `trip/forecast.ts`                                   | Burn-rate forecast per currency ("at this pace the trip lands at ₹65,000")                                                                                                                                      | The pattern: a projection is "not a promise"; each currency on its own pace. Copy its caveats.                                                                                                                                                                                               |
| `group/recurring.ts`                                 | Recurring group expenses (rent in a flat group), shared date maths                                                                                                                                              | Couple/Family fixed costs.                                                                                                                                                                                                                                                                   |
| `notifications/prefs.ts`, `copy.ts`, `render.ts`     | Server push copy and preference types (72, 1,417 and 110 lines)                                                                                                                                                 | The copy-key and locale pattern. Forecast nudges are **local**, so they follow `lib/planNudge`, not the server push.                                                                                                                                                                         |
| `money/*`, `category/*`, `time/*`, `flags/bucket.ts` | Minor-unit helpers, `minorUnitScale`, category list and markets, date helpers, deterministic flag bucketing                                                                                                     | Money formatting and rounding, discretionary-versus-essential category tags, the flag hash.                                                                                                                                                                                                  |
| `e2ee/merge.ts`                                      | Per-field last-write-wins by HLC with tombstones; strict field whitelist per record kind                                                                                                                        | Where Couple/Family goals live (new kinds `goal`, `income_stream`), milestone 5.                                                                                                                                                                                                             |

### 1.2 `apps/mobile`

| File                                                                                                                  | What it is                                                                                                                                                                                                                                                                                            | Gives us                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/planNudge/{plan,schedule,settings,run,render,PlanNudge}.ts(x)`                                                   | Local plan notifications: bill the evening before, Sunday week recap, monthly recap, opt-in daily "left today". Rules: max 1 a day, max 3 a week, 08:00 to 21:00 local, next 7 days only (iOS holds 64), **falls back to recaps after 3 unopened in a row**. Pure `planNudges(input)` and an OS half. | **The notification engine we need already exists.** We add `forecast` kinds to the same planner so the one-a-day, three-a-week and quiet-hour rules are shared, not duplicated. |
| `lib/captureNudge/*`, `lib/kidReminders.ts`, `lib/wealthReminders.ts`, `lib/vehicleReminders.ts`                      | Other local reminder sets; `kidReminders` never puts an amount in the text because the lock screen shows it and hide-amounts cannot mask it                                                                                                                                                           | The "no amount on the lock screen" rule, and the replace-all-then-reschedule pattern (`generation` counter).                                                                    |
| `lib/push.ts`                                                                                                         | `localNotificationsAllowed`, `ensureAndroidChannel`, `pushSupported`                                                                                                                                                                                                                                  | Permission and channel handling.                                                                                                                                                |
| `lib/flags.tsx`                                                                                                       | `useFlagEnabled`, `useFlagVariant`, `useFlagVerdict`; off is the fallback                                                                                                                                                                                                                             | The feature flag for every milestone.                                                                                                                                           |
| `components/calm/*` (`NeedsYouCard`, `NudgeRow`, `SummaryLine`, `DoneLine`, `ComingUpList`, `WeekStrip`, `TodayWeek`) | The calm-screen pieces (design-standard "Calm screens" rules 1 to 10)                                                                                                                                                                                                                                 | Home card = `SummaryLine` + one `NudgeRow`. Upcoming list = `ComingUpList`. Week strip = `WeekStrip`.                                                                           |
| `components/personal/VerdictCard.tsx`, `PersonalToday.tsx`, `PersonalHomeParts.tsx`                                   | Personal Home top card ("on track") and the Today sections                                                                                                                                                                                                                                            | Where the Plan card sits. Same shell and same rule: lead with one number plus a verdict (calm rule 8).                                                                          |
| `app/personal/{budgets,upcoming,recurring,subscriptions,loans,accounts,spending,recap,calendar,source}.tsx`           | The existing Personal sub-screens                                                                                                                                                                                                                                                                     | Entry points and the pattern for sub-screens (`PlainHeader`, one + in the header). "Forecast" is a new sibling; "Upcoming" and "Recurring" stay as they are.                    |
| `lib/personalSetup.ts` (`SavingsBand`), `lib/personalEntry.ts`, `lib/personalPlanPrefs.ts`                            | Setup bands (savings band), quick-pick entry kinds, per-owner plan prefs                                                                                                                                                                                                                              | The "Add your income" setup step reuses the savings-band idea; prefs reuse `personalPlanPrefs`.                                                                                 |
| `lib/aiConsent.ts`, `aiConsentPure.ts`                                                                                | AI consent state                                                                                                                                                                                                                                                                                      | Phase 2 consent screen builds on this, no new store.                                                                                                                            |
| `lib/personalAccounts.ts`, `app/personal/accounts.tsx`                                                                | Accounts with balances                                                                                                                                                                                                                                                                                | Optional starting balance. If absent the projection shows net flow, not a balance (open question 5).                                                                            |
| `e2ee/space.ts`, `e2ee/mailbox.ts`, `sync/driver.ts` (`e2ee_records`)                                                 | Couple/Family local encrypted records and mailbox                                                                                                                                                                                                                                                     | Milestone 5 storage and pooling.                                                                                                                                                |
| `lib/backup/payload.ts`                                                                                               | Drive backup body: `personal_records` and couple E2EE records only                                                                                                                                                                                                                                    | **Gap:** forecast-local records must be added or a phone change loses goals (section 3.2).                                                                                      |
| `e2e/*.yaml`, `.github/workflows/e2e.yml`                                                                             | Maestro flows (`walk-spaces.yaml`, join flows) and the CI job                                                                                                                                                                                                                                         | Every milestone adds one flow here (the CRDT + e2e rule).                                                                                                                       |
| `src/i18n/index.ts`                                                                                                   | One very large strings file (about 46,000 lines)                                                                                                                                                                                                                                                      | Add a `forecast` block; copy bank keys follow the existing per-language pattern.                                                                                                |

### 1.3 What does not exist (the real build)

- Income as a first-class thing. Today income is a transaction kind and a recurring rule; there is no "my income looks like this".
- A goal that is not a kid's item or an investment.
- Any projection beyond the current month (`monthOutlook` is one month; `trip/forecast` is one trip).
- A feasibility test with levers.
- EMI knowledge (loans have no schedule).
- Forecast copy and a notification kind that carries a target.

### 1.4 Local-only architecture (spec #2611) and where forecast state lives

Spec: `docs/specs/local-only-personal-couple.md` (merged as `ac71abe22`, a draft for owner review). Decisions that matter here:

- Personal is stored only on the phone, with multi-device Personal through the E2EE mailbox (a "self group" of the user's devices). Couple and Family are E2EE phone to phone; the server holds ciphertext only until collected.
- Merge is per-field last-write-wins by HLC with tombstones, idempotent and commutative (`packages/core/src/e2ee/merge.ts`). Record kinds have a strict field whitelist.
- Backup (Drive, later iCloud) becomes the only copy and is on by default.
- Money maths runs on the phone from the merged store.

Consequences for the forecast:

1. **Derived, never stored.** The forecast (balances, targets, feasibility) is computed on open from the ledger and from the user's declarations. It is not a record, so it can never conflict or leak, and a CRDT has nothing to merge for it.
2. **Declarations are small records.** `income_stream` and `goal` are the only new stored things. Shape them as CRDT records now (`id`, per-field values, `updatedAt` as an HLC string, `deleted` tombstone) so they move into the #2611 store without a rewrite.
3. **Today, before #2611 lands:** the Personal ledger (`personal_records`) still syncs to the server in readable form. Adding `income_stream` and `goal` to `PersonalRecordKind` would send them there too and needs a server whitelist change. So Phase 1 keeps them in a **device-local encrypted table** (same `rowCipher` key the mirror uses), behind a `ForecastStore` interface. When #2611's Personal store ships, the adapter swaps; the data shape does not change.
4. **Honest copy.** "Worked out on your phone. Nothing leaves it." is true of the forecast, the goals and the income you declare. It is not true of the ledger until #2611 ships. Until then the card says: "Worked out on your phone, no AI. Goals and income you add here stay on this phone." (risk R1.)
5. **Backup.** The Drive backup body must gain the two record kinds in milestone 2, or a new phone loses every goal.
6. **Couple and Family (milestone 5):** the two kinds go into `e2ee/merge.ts` `FIELDS` and travel through the mailbox like every shared record. Note the server table `group_income_plans` still holds plaintext group income today and is listed in the spec as moving; do not build on it.

---

## 2. Research

Method: web search on 2026-12-12; sources are vendor help pages and reviews, so claims about how an app works are "as described by", not verified in the apps. Where a search found nothing it is said.

### 2.1 How the apps do forecasting, goals and "safe to spend"

| App                    | What it does                                                                                                                                                                                                                                                                                                                                              | Source                                                                                                                                                                                                                                                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monarch                | Core plan: cash flow projection a few months ahead from recurring bills. Plus plan: "Forecasting" with a chart and table, assumptions, scenarios and a "Chance of Success" measure; every cash-flow row opens to show how the number is built. Results depend on how regular income and spending are.                                                     | [Monarch help: Forecasting](https://help.monarch.com/hc/en-us/articles/48344305092244-Forecasting-in-Monarch), [Monarch blog](https://www.monarch.com/blog/forecasting), [Penny Hoarder review](https://www.thepennyhoarder.com/budgeting/monarch-money-review/)                                                                                   |
| PocketGuard            | One number, "In My Pocket": income, minus bills, goals and necessities, divided over the days left. One review example: $4,500 income, $2,800 bills, $400 savings is about $65 a day. Goal contributions are inside the number so you do not spend your savings. One reviewer saw it go negative through app miscalculation. Exact formula not published. | [Penny Hoarder review](https://www.thepennyhoarder.com/budgeting/pocketguard-review/), [AJC review](https://www.ajc.com/news/pocketguard-review-5-things-to-know-about-the-budgeting-tool/CP275HF3W5DSZPVVSKKVONML2I)                                                                                                                              |
| Simplifi (Quicken)     | Spending Plan shows a per-day figure (example "$2,615 left, $218 per day"); tapping an account shows projected balances for the next few weeks from bills and income; Projected Cash Flow up to 12 months; Watchlists notify when near a target.                                                                                                          | [Simplifi features](https://www.quicken.com/simplifi/features/), [Watchlists help](https://support.simplifi.quicken.com/en/articles/3472367-using-watchlists), [Quicken blog](https://www.quicken.com/blog/6-ways-simplifi-helps-track-your-money/)                                                                                                |
| Copilot Money          | Detects recurring charges and shows upcoming ones; goals tab (2025) suggests goals from cash flow and estimates "how long" or "how much to save"; a 2026 reviewer calls cash-flow forecasting genuinely useful for irregular income and less so for steady salaries. AI processing runs on their servers.                                                 | [Penny Hoarder review](https://www.thepennyhoarder.com/budgeting/budgeting-copilot-money-review/), [Copilot savings goals](https://www.copilot.money/dispatch/savings-goals), [Money Crashers](https://www.moneycrashers.com/copilot-money-review/)                                                                                                |
| YNAB                   | Deliberately **refuses to forecast**: "When you forecast, you're making a plan for dollars that don't really exist". Budget only money you have; targets and "Underfunded" show what each goal still needs this month; for variable income, age your money so you can budget from the previous month.                                                     | [YNAB irregular income guide](https://www.ynab.com/guide/irregular-income), [Underfunded guide](https://support.ynab.com/en_us/underfunded-a-guide-BJwPhQO09), [variable income overview](https://support.ynab.com/en_us/using-ynab-with-variable-income-an-overview-BynJaHZ09.md)                                                                 |
| Cleo, Plum, Chip, Emma | Plum and Chip learn spending and move small amounts to savings automatically; Plum has moved toward rules (round-ups, no-spend challenges, auto-savers); Cleo is a chat coach with a habit loop and (per a third-party analyst) an "Autopilot" feature since Feb 2026. **No public detail found on how daily nudges are scheduled or measured.**          | [Sacra on Cleo](https://sacra.com/chat/h/15171560-6e43-42ff-af61-030f30a5c668/), [Sacra on Cleo Autopilot](https://sacra.com/chat/h/aac23a4d-c161-45ec-975d-1021de45eda0/), [TechCrunch](https://techcrunch.com/?p=1399157), [Which?](https://www.which.co.uk/news/article/would-you-let-a-robot-control-your-savings-for-a-5-return-alqma6u0OJq9) |
| Jupiter, Fi (India)    | Jupiter "Pots" are goal-based saving with daily, weekly or monthly auto-save, plus spend categories, budget tracking and reminders. Search found nothing about Walnut or a daily spend limit in either app.                                                                                                                                               | [Jupiter on the App Store](https://apps.apple.com/in/app/jupiter-money/id1507748747), [Jupiter llms.txt](https://jupiter.money/llms.txt)                                                                                                                                                                                                           |
| Mint's successors      | Credit Karma has no budgeting; Rocket Money sells subscription cancellation and budgets; Monarch pitches rollovers. Search found nothing on their bill forecasting.                                                                                                                                                                                       | [Engadget roundup](https://www.engadget.com/apps/the-best-budgeting-apps-to-replace-mint-143047346.html), [Rocket Money](https://www.rocketmoney.com/learn/personal-finance/mint-app-shutting-down)                                                                                                                                                |

### 2.2 What drives daily return, and what hurts it

Findings (the evidence base is thin; mostly vendor and industry papers):

1. **One number beats a dashboard.** PocketGuard and Simplifi both lead with a single "per day / in my pocket" figure; the Waves Home verdict card already follows that pattern. A daily number gives a reason to open without needing to enter anything.
2. **Projection is for irregular earners.** The one detailed Copilot review says forecasting mattered for irregular income and little for steady paychecks. For a salaried user the daily target and goals carry the value; for a daily-wage or business user the forecast and the lowest-month baseline carry it. The plan must serve both from one engine.
3. **Anxiety makes people turn alerts off.** An MX white paper (vendor-authored, directional) says incessant or impersonal alerts push people to disable notifications; a practitioner account describes the cycle "enthusiasm, guilt over a missed day, shame at red bars, avoidance, deletion" ([MX](https://www.mx.com/whitepapers/financial-wellness-for-the-masses/), [Product Hunt post](https://www.producthunt.com/p/savio-2/your-budgeting-app-is-making-you-worse-with-money)). Design response: no red, no streak that can be lost, an overspent day is smoothed into the days ahead, and a quiet fall-back after ignored notifications (already in `planNudge`).
4. **Feedback can backfire.** A budget-monitoring paper found that access to budget feedback can sometimes increase spending ([Ghosh and Huang](https://cepr.org/system/files/2022-08/Dynamic%20Budget%20Monitoring%20-%20When%20Access%20to%20Budget%20Feedback%20Leads%20to%20Increase%20in%20Spending%20-%20Anastasiya%20Pocheptsova%20Ghosh%20&%20Liang%20Huang.pdf); full text not read). Design response: show "room left" framed as a target to stay under, and show progress toward the goal (what you set aside) more prominently than what is left to spend.
5. **Adoption of daily-budget apps is low** ("Daily budget app adoption stalls at 14%", [PYMNTS](https://www.pymnts.com/?p=2807428); headline only). Do not make a daily target mandatory or the only mode; offer a weekly target for variable earners.
6. **Accuracy is a trust issue.** PocketGuard's "negative In My Pocket" complaint is the failure to avoid. Every number must be explainable ("how is this worked out?") and must degrade to "add X" rather than guess.

### 2.3 Irregular-income methods the engine encodes

Consensus across consumer-finance sources: plan from the weak months, not the average; keep a buffer; use sinking funds for predictable irregular costs ([NerdWallet](https://www.nerdwallet.com/finance/learn/budget-irregular-income), [Capital One](https://www.capitalone.com/bank/money-management/ways-to-save/irregular-income-budget/), [Clever Girl Finance](https://www.clevergirlfinance.com/irregular-income/), [Synovus](https://www.synovus.com/personal/resource-center/managing-your-finances/how-to-budget-with-a-variable-income), [BestMoney](https://www.bestmoney.com/financial-advisor/learn-more/budget-irregular-income), [Nebraska DBF](https://ndbf.nebraska.gov/node/865)). Lookback windows differ (3 to 12 months).

| Method                     | What sources say                                                                   | How the engine uses it                                                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lowest-month baseline      | Budget from the lowest of the last 6 to 12 months                                  | Too harsh when one month is a zero. Use the **25th percentile** of the last 6 to 12 months as the conservative figure.                                                    |
| Income smoothing           | Pay yourself a steady amount from a buffer                                         | **Smoothed monthly income** = expected figure, shown next to the real lumpy timing; goals use the conservative figure.                                                    |
| Buffer / runway            | Fund a cushion in strong months                                                    | Runway = months of fixed + variable costs the balance covers (reuse `cushionMonths`). Surplus above baseline is offered first to the buffer goal ("Emergency fund" chip). |
| Sinking funds              | Dedicated savings for predictable irregular costs (school fees, gifts, car repair) | The goal model itself: target, date, per-period amount. Kids' terms feed it.                                                                                              |
| Variable-income side costs | Gig costs rise with income (fuel, platform fees, data)                             | Not modelled in Phase 1; the user can add a negative "costs" line later. Listed in section 8 as out of scope.                                                             |
| Aging money (YNAB)         | Spend last month's income this month                                               | Not adopted: needs account balances and a different mental model. The conservative baseline gives most of the safety.                                                     |

### 2.4 Regional hints (hints only, never gates)

| Region    | Hint                                                                                                                                                                                                                                                                                                                                                                                                                        | Source                                                                                                                                                                                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| India     | Diwali is a spending and gold-buying peak (one report: Dhanteras to Diwali gold purchases up 30% in volume, year not stated); gold saving schemes are common, more so in the south; festive budgets reported near 6% lower in 2026 with about a third of urban households using savings for a quarter or more of festive spend. Chit funds and school-fee terms: **search found nothing**; treat as user-defined schedules. | [Upstox](https://upstox.com/news/upstox-originals/investing/urban-india-might-head-into-diwali-with-a-smaller-wallet-why/article-202246/), [World Gold Council / YouGov](https://www.gold.org/goldhub/gold-focus/2021/10/urban-indians-look-forward-golden-diwali-year)                                                                |
| UAE       | Ramadan raises household spending: 57% of residents expect a hike (Gulf News survey); an Euromonitor estimate of about 15% more on food and non-food; one family expected about 25% more. Dates move about 11 days earlier each year, so a fixed calendar month is wrong.                                                                                                                                                   | [Gulf News](https://gulfnews.com/business/retail/57-of-uae-residents-expect-spending-hike-during-ramadan-1.2035450), [Khaleej Times](https://www.khaleejtimes.com/ramadan/how-ramadan-reshapes-spending-habits-across-the-uae)                                                                                                         |
| UK        | Christmas spend estimates vary widely by measure: about £530 per adult (MoneyHelper via Rightmove), about £802 per person (Finder 2025), PwC forecasts about £433 per consumer in 2024. Use a user-entered amount, not a default.                                                                                                                                                                                           | [Finder](https://www.finder.com/uk/christmas-shopping-statistics), [PwC UK](https://www.pwc.co.uk/press-room/press-releases/research-commentary/2024/a-last-minute-lift-for-retailers-as-uk-consumers-set-to-spend-p2.html), [Bank of England explainer](https://www.bankofengland.co.uk/explainers/how-much-do-we-spend-at-christmas) |
| Australia | Private schools bill by term, often one term in advance (one Melbourne school's fee schedule: term instalment about a quarter of the annual fee); no national average found.                                                                                                                                                                                                                                                | [MGGS fee schedule](https://www.mggs.vic.edu.au/app/uploads/2023/09/MGGS-Fee-Schedule-2024-International-1.pdf)                                                                                                                                                                                                                        |
| US        | Paychecks mostly biweekly or semimonthly (`PersonalRecurring` already has `semimonthly`); freelancers and gig workers use the lowest-month and buffer methods above. No source search needed beyond 2.3.                                                                                                                                                                                                                    | n/a                                                                                                                                                                                                                                                                                                                                    |

How it shows up in the product: a goal chip set that is global (section 5.2) with regional chips shown first by `regionOf` (Gold and Festival for India, Ramadan/Eid and Festival for UAE, Christmas for UK/US/AU). A "known spike" is an event the **user confirms** ("Diwali, around 1 Nov, add ₹15,000?"), never an automatic multiplier. Ramadan dates come from `Intl` with the `islamic-umalqura` calendar, not a hand table. Never infer religion: the spike chip is offered by region and dismissible, and is never tied to a profile attribute.

---

## 3. Forecasting engine design

Location: `packages/core/src/forecast/` (`types.ts`, `income.ts`, `baseline.ts`, `project.ts`, `goals.ts`, `target.ts`, `confidence.ts`, `nudges.ts`, `index.ts`), exported from `packages/core/src/index.ts`. Tests: `packages/core/test/forecast*.test.ts`.

Rules (same as `personal/plan.ts`): pure, deterministic, bigint minor units, `today` as `YYYY-MM-DD`, one currency per call (entries in other currencies are ignored, never converted), no clock, no locale, no formatting. Every number returned carries an `explain` list (label plus the maths) so the UI can show "How is this worked out?" without re-deriving anything.

### 3.1 Inputs

```ts
interface ForecastInput {
  today: string; // YYYY-MM-DD, phone local
  currency: CurrencyCode;
  txns: readonly PersonalTxn[]; // history (own entries; Couple/Family: pooled)
  recurrings: readonly PersonalRecurring[];
  budgets: readonly PersonalBudget[];
  children: readonly PersonalChild[]; // unpaid terms + save plans
  investments: readonly PersonalInvestment[];
  streams: readonly IncomeStream[]; // user-declared (section 3.2)
  goals: readonly Goal[];
  openingBalance: bigint | null; // optional (open question 5)
  horizonDays: number; // 92 default; 365 for goals past 3 months
  knownSpikes: readonly KnownSpike[]; // user-confirmed events only
}
```

### 3.2 Records the user declares (the only new stored data)

```ts
type IncomeShape = 'fixed' | 'periodic' | 'weekly' | 'rental' | 'daily' | 'irregular';

interface IncomeStream {
  id: string;
  name: string;
  shape: IncomeShape;
  currency: CurrencyCode;
  amount: bigint | null; // fixed/periodic/weekly/rental: per payment; daily: per working day
  cadence?: Cadence;
  interval?: number;
  secondDay?: number | null; // reuse core cadence maths
  nextDate?: string;
  endDate?: string | null; // lease end, contract end
  workDaysPerWeek?: number; // daily shape; else learned from history
  source: 'declared' | 'detected'; // detected ones need one-tap confirm to become declared
  updatedAt: string;
  deleted?: boolean; // CRDT-ready: HLC string + tombstone
}

interface Goal {
  id: string;
  name: string;
  icon: string;
  chip: GoalChip | null;
  currency: CurrencyCode;
  target: bigint;
  dueDate: string;
  startFrom: string;
  // `saved` is derived: the sum of this goal's contribution records, never a stored field
  // contributions are separate CRDT records: { id, goalId, date, amount, byMember }  (kind 'goal_contribution')
  priority: number | null; // null = by due date
  linkedChild?: { childId: string; itemId: string }; // read-only mirror of a kid's SavePlan
  updatedAt: string;
  deleted?: boolean;
}
```

Storage: `ForecastStore` interface (`list/put/delete` per kind) with a device-local SQLite adapter in Phase 1 (section 1.4). A kid's `SavePlan` is **not copied**: a goal with `linkedChild` is a view onto it.

### 3.3 Income model, per shape

Detection (when nothing is declared) uses `detectRecurring` on income entries, plus a residual pass for entries that match no schedule.

| Shape                                    | Declared by user                                   | Detected from history                                                                                                      | Projection rule                                                                                                                                                                                                                                                                       | Conservative / expected                                                                                                                                                                                                                                        |
| ---------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fixed` (monthly salary)                 | amount, day (or "last working day")                | `detectRecurring` high confidence: same amount within 5%, same day within 3 days, 3+ months                                | Each occurrence on its date via `stepOccurrence`. Weekend shift is a Phase 1 non-goal; show a ±2 day window.                                                                                                                                                                          | Both equal the amount.                                                                                                                                                                                                                                         |
| `periodic` (every 3 months)              | amount, next date, every N months                  | `detectRecurring` with `interval` 3, 2+ occurrences                                                                        | One lump on its date. Smoothing for goals: amount / N per month is shown as "monthly equivalent".                                                                                                                                                                                     | Equal. Goals use the **actual lump timing** (see 3.6).                                                                                                                                                                                                         |
| `weekly` / biweekly / semimonthly        | amount, next date, cadence                         | Detector (supports `weekly`, `semimonthly`)                                                                                | Each occurrence.                                                                                                                                                                                                                                                                      | Equal.                                                                                                                                                                                                                                                         |
| `rental`                                 | amount, due day, lease end                         | Existing `tenancyId` recurring rules (`wealth.ts rentDues`)                                                                | Each rent due until `leaseEndsIn`; a vacant gap is not predicted. Late payment risk is shown as a one-line note only.                                                                                                                                                                 | Equal while lease runs; **zero after lease end** in conservative.                                                                                                                                                                                              |
| `daily` (daily wages)                    | rate per working day, working days per week        | Entries are small, frequent, non-regular. Working days per week = median of the last 8 weeks' counts; rate = median entry. | Day by day: expected = rate × (days per week / 7) each day; weekly view is easier to read.                                                                                                                                                                                            | Conservative = **the lowest of the last 8 weekly totals**; expected = trimmed mean of the 8 weekly totals. Wages are placed on their **receipt dates** (the weekday history shows), not spread evenly, so rent due on Thursday is not covered by Friday's pay. |
| `irregular` (business, tips, commission) | optional "usually about ₹X a month" (a guide only) | Residual income not matched to a schedule; monthly totals of the last 6 to 12 months                                       | Spread by the average share of each weekday/month-part if 12+ months, else flat across the month.                                                                                                                                                                                     | Conservative = 25th percentile of months; expected = trimmed mean (drop the highest and lowest).                                                                                                                                                               |
| Mix                                      | any number of streams                              | Detected streams are split first; the residual forms one `irregular` stream                                                | Sum of streams. Conservative total = sum of each stream's conservative figure (assumes weak periods can coincide). Better when 6+ months exist: replay whole past months of all streams together and take the 25th percentile of the combined total, which keeps shared lean periods. | Sum.                                                                                                                                                                                                                                                           |

Two guards: (1) a one-off windfall (an entry more than 3 times the stream's median, or a "Gift/Bonus" category) is excluded from the baseline and shown as "Bonus" only when declared; (2) income in another currency is ignored and counted in `ignoredCurrencies` so the UI can say so.

Bonus months (a hint, not a default): the user may add a `periodic` stream "Bonus" with a date. Not inferred.

### 3.4 Expense baseline

1. **Fixed, known** (`FixedCost[]`): active expense `recurrings` (rent, subscriptions, EMIs, insurance, SIP outflows tagged as saving, school fees from `children` unpaid terms on their `dueDate`, vehicle and licence renewals where the record carries an amount, loan instalments only when the user recorded a recurring rule). Each has date, amount, source. Overdue-unpaid items count today.
2. **Variable, by category**: from the last 8 full weeks of `txns` that match no fixed cost, per category: weekly totals, then a **trimmed mean** (drop the highest and lowest week when 6+ weeks, else median). Monthly figure = weekly × (365/12/7). Category gives `essential | discretionary` from `category/categories.ts`; unknown means discretionary-unless-named-essential, shown as "Other".
3. **Lumps** (a single entry above 3 times the category median) leave the weekly series and join an **irregular lumps** line = their total over the lookback divided by the lookback months. This stops a one-off phone purchase from raising every month's baseline, without pretending it never happens.
4. **Seasonality (later):** with 12+ months, a month-of-year ratio per category (clamped 0.7 to 1.5). Phase 1 uses only user-confirmed `knownSpikes`.
5. **Floors** per category = 25th percentile of its weekly totals. The distance baseline minus floor bounds how much a trim can ask (3.7).

### 3.5 Projected balance, 3 months day by day

`projectDays(input): DayRow[]` for `horizonDays`. Per day: `income` (fixed streams exact, variable streams spread), `fixed` (due that day), `variable` (baseline per day, with weekday shape if 12+ weeks), `goalSetAside` (3.6), and three running balances: `low`, `expected`, `high`.

- `expected` uses expected income. `low` uses conservative income and baseline + 10% on variable spending. `high` uses expected income and baseline − 10%.
- Opening balance: `openingBalance` if known; otherwise rows carry **net flow since today** and the UI says "You'll have about ₹X more than now" instead of a balance.
- Outputs: `lowestPoint` (date and amount in the `low` band), `runwayDays` (days until `low` goes below zero, null if never within the horizon), `shortfalls[]` (windows where `low` is negative; for periodic income this is the "between paydays" dip), `monthTotals[]`.
- It is **not** a promise: the forecast screen shows the band, not a single line (the `trip/forecast.ts` stance).

### 3.6 Goals as sinking funds

For goal g with target T, saved S, due D, today t:

```
remaining      = max(0, T − S)
periodsLeft    = per the user's income rhythm:
                   salaried/fixed/periodic/rental → whole months (paydays) between max(t, startFrom) and D, min 1
                   daily / weekly / irregular     → whole weeks, min 1
requiredPerPeriod = ceil(remaining / periodsLeft)       // shown also as per day = ceil(remaining / daysLeft)
```

Cash is tracked in two pots: **spendable** and **reserved** (money set aside for goals). A set-aside moves cash between them; when a goal's bill falls due (a school fee), it is paid from the reserve first, then spendable. Required periods count only the contribution dates that actually occur before D (a quarterly payday that arrives after D counts zero).

Allocation across several goals: earliest `dueDate` first (ties by `priority`), each funded from a shared **free pool** per period:

```
freePool(period) = income(period) − fixed(period) − variableBaseline(period) − bufferShare(period)
```

with three cases per goal over its life (cumulative, not per period, so lumpy income is judged by timing):

| Status        | Test                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `onTrack`     | Cumulative **conservative** free pool through D covers this goal plus all earlier goals, and the `low` balance never goes below zero. |
| `tight`       | Only the **expected** case covers it (conservative short), or the low-balance dip crosses zero before D.                              |
| `needsChange` | Even the expected case is short.                                                                                                      |
| `needData`    | Confidence below `low` (3.9) or no income known. No status is shown; "what to add" is.                                                |

`gap` = remaining cumulative requirement minus cumulative free pool (conservative for `tight`/`needsChange` display, expected for the "even expected is short" statement). The buffer share is small by default (5% of income, floor zero) and is the first thing the user can turn off; it is shown in the maths, never hidden.

Periodic income needs timing, not smoothing: a goal due 20 Jan with a lump on 1 Jan is judged on the balance before 20 Jan; the **monthly equivalent** is a display hint only.

### 3.7 Levers (how a gap is closed), each with its maths

`levers(goal, gap): Lever[]`, returned in this order, each independently valid:

1. **Trim a category.** Candidates: discretionary categories with `baseline − floor > 0`. Take at most 30% of a category's monthly baseline, never below its floor. Greedy by largest headroom until the gap per month is closed, rounded up to a friendly step (₹100 / £5 / $5 / AED 20 by currency scale). Output: `{ category, from, to, saves, per: 'month' }` and a combined line. "Reduce Eating out by ₹2,000 this month to reach your Gold goal" is exactly this lever with the first candidate.
2. **Move the date.** The smallest later date D′ at which the status becomes `onTrack` (search month by month up to +24 months). Output: `{ newDate, extraMonths, requiredPerPeriod }`.
3. **Lower the target.** `T′ = S + cumulative conservative free pool through D`, rounded down to a friendly step.
4. **What is left.** If trimming at the caps still falls short, the remainder is shown as **"Short by ₹Z"**, with the three ways to close it (more income, later date, smaller target). The app does not tell anyone to borrow (house rule: no advice; "Never say" list). The owner's "you would need to borrow Z" appears as a neutral line: "A gap of ₹Z would have to come from somewhere else, such as a loan or family help. Estimate only." (open question 4.)

Worked example (INR, minor units omitted): gold goal ₹30,000 due in 3 months, conservative free pool ₹7,000 a month, needs ₹10,000 a month. Gap ₹3,000 a month. Eating out baseline ₹9,000, floor ₹6,500: headroom 2,500, cap 30% = 2,700, so take 2,500. Shopping baseline ₹5,000, floor ₹4,000: take ₹500. Total ₹3,000, closed. Shown: "Eating out ₹9,000 to ₹6,500 (−2,500), Shopping ₹5,000 to ₹4,500 (−500) = ₹3,000 a month. Or move two months later: ₹6,000 a month fits."

### 3.8 Today's target

Built on one **dated cash-flow ledger** (the `DayRow[]` from 3.5), not on a month average. Averages can spend tomorrow's salary today: with ₹500 in hand and ₹30,000 due tomorrow, "income to month end divided by days" would show thousands for today.

```
horizonEnd = next confirmed income date within 35 days, else end of the month;
             daily/irregular streams: end of this week (weekStartForRegion)
for each day d from today to horizonEnd:
   cover(d) = balanceBefore(d) + conservative income received on or before d
              − fixed costs and goal set-asides due on or before d − buffer share
              − variable baseline already assumed for days before d
maxToday  = min over d of ( cover(d) / (days from today to d, inclusive) )   // the tightest day sets the cap
target    = round DOWN to a friendly step (₹10 / £1 / $1 / AED 5 under 1,000; coarser above)
leftToday = target − spentToday     // spentToday is deducted once: the opening balance carries a timestamp, and only entries after it count
```

- Income that has not arrived is not counted until its date (so the cap is low before payday and rises after). If the user taps "Pay arrived", the receipt is confirmed and the cap recomputes; "Still waiting" keeps it out.
- **Reserved cash is separate from spendable cash** (3.6): a goal set-aside moves money from spendable to reserved; when the fee falls due it is paid from the reserve and only any uncovered remainder is charged to spendable. This stops a ₹12,000 fee being counted twice (twelve ₹1,000 set-asides and a ₹12,000 bill).
- A day over target is shown as "A little over, tomorrow adjusts"; the next days lower by at most 25%, **and never below what the ledger can pay**: the screen shows the true amount left and, if essentials are not covered, a plain "Tight until payday" line. The app never promises a number the cash cannot support.
- `weekly` mode for variable earners: same ledger with `horizonEnd` = Sunday.
- Without an opening balance the app shows the net change, and quotes a spendable amount only after the user adds "cash on hand" (open question 5, now recommended as the default prompt for the daily target).
- The existing `dayPlan` (month-based, no goals) stays until the flag is on; then `dailyTarget` is used in the new card only. No regression for current users.

### 3.9 Confidence and "data needed"

`confidence(input): { level: 'high'|'medium'|'low'|'none'; needs: Need[] }`, from facts the data already has:

| Signal                                                                                                      | Level effect                                                        |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| No income stream (declared or detected)                                                                     | `none`; need `addIncome`                                            |
| History under 14 days or fewer than `MIN_ENTRIES` (5)                                                       | `low`; need `logMore` with the number of weeks ("Log 2 more weeks") |
| 3+ months of history, income detected or declared, 40%+ of days have an entry (the `MIN_PACE_PERCENT` idea) | `high`                                                              |
| Between                                                                                                     | `medium`; need list shows the best one thing                        |
| Fixed costs missing (no recurring rules and no detected candidates)                                         | cap at `medium`; need `confirmBills` ("Confirm 4 bills we found")   |
| Variable streams with under 6 data points                                                                   | cap at `low` for goals; need `moreIncomeHistory`                    |

`needs` is ordered and the UI shows only the first (one question, granny-simple).

### 3.10 API surface

```ts
buildForecast(input): ForecastResult   // days, bands, lowestPoint, runwayDays, shortfalls, monthTotals, confidence
evaluateGoals(input, forecast): GoalPlan[]   // per goal: requiredPerPeriod, perDay, status, gap, levers[], explain[]
dailyTarget(input, forecast): Target | null
planForecastNudges(input): ForecastNudge[]   // pure, in nudges.ts, section 5.5
detectIncomeStreams(txns, recurrings): IncomeStream[]
```

### 3.11 Unit-test examples, one per income scenario

All figures INR, major units for readability; fixtures use paise internally. `today = 2026-12-12` unless stated.

| #   | Scenario                                                                                                                                                                       | Expected                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | Monthly salary 60,000 on the 1st; rent 18,000 and EMI 7,000 recurring; variable baseline 20,000; default buffer 5% of income (3,000); gold goal 30,000 due 2027-03-12, saved 0 | Free pool 12,000 a month (60,000 − 25,000 − 20,000 − 3,000); required 10,000 a month; status `onTrack`; slack 2,000; no levers. Daily target for the rest of December is positive and rounded down.                                                                                                                                                                 |
| T2  | Salary 1,80,000 every 3 months (next 2027-01-01); opening balance 70,000; fixed 25,000 + variable 20,000 a month                                                               | `lowestPoint` = 25,000 on 2026-12-31; `runwayDays` null in 92 days; goal checks use the lump timing, not 60,000 a month. A second case with opening balance 30,000 gives a `shortfall` window in December and status `tight` for any goal due before 1 Jan.                                                                                                         |
| T3  | Rental income 30,000 a month from a tenancy rule, lease ends 2027-02-28; no other income; fixed 12,000; variable 8,000                                                         | Conservative income is 0 from March, so a goal due 2027-05-30 is `needsChange` while a goal due 2027-02-20 is `onTrack`. Lease end appears in `explain`.                                                                                                                                                                                                            |
| T4  | Daily wages 800 on about 5 days a week for 8 weeks (weekly totals 4,000 except one week 2,400); rent 3,000 a month; variable 250 a day; goal 6,000 due in 8 weeks              | Expected weekly free pool ≈ 4,000 − 1,750 − 700 − 200 (5% buffer) = 1,350; conservative (lowest week 2,400) ≈ 2,400 − 1,750 − 700 − 120 = −170. Required 750 a week. Status `tight` (expected passes, conservative fails). Target mode `weekly`.                                                                                                                    |
| T5  | Irregular business: last 6 months [20k, 55k, 0, 90k, 30k, 45k]                                                                                                                 | Conservative (irregular streams use the 25th percentile, linear interpolation) = 22,500; expected (trimmed mean, drop 0 and 90k) = 37,500; planning commitments use 22,500. A fixed cost of 30,000 yields a `shortfall` in the conservative band only.                                                                                                              |
| T6  | Mix: salary 40,000 + rental 12,000 + gig months [0, 6k, 10k, 4k, 0, 8k]                                                                                                        | Streams sum; gig conservative = 1,000 (linear 25th percentile of [0,0,4k,6k,8k,10k]), expected 4,500 (trimmed mean of 0, 4k, 6k, 8k); goals pass only on salary + rental. Detected gig stream is `source: 'detected'` until confirmed.                                                                                                                              |
| T7  | Thin data: 9 days of entries, no income                                                                                                                                        | `confidence.level = 'none'`, `needs[0] = addIncome`; `dailyTarget` null; goals `needData`. With income declared but 9 days, level `low`, `needs[0] = logMore` ("Log 1 more week").                                                                                                                                                                                  |
| T8  | School fees goal 1,20,000 due 2027-04-01; kid's term amounts in `children`; saved 30,000                                                                                       | Remaining 90,000 over 3 paydays (1 Jan, 1 Feb, 1 Mar) required 30,000 a payday; `linkedChild` goal mirrors the SavePlan and writes no copy. Unpaid kid terms before the due date reduce the free pool.                                                                                                                                                              |
| T9  | Gap closing: free pool 7,000, required 10,000, eating out 9,000 (floor 6,500), shopping 5,000 (floor 4,000)                                                                    | Levers: trim eating out 2,500 and shopping 500 = 3,000 (each re-run through the dated ledger after rounding, floors enforced); date lever returns +2 months (5 contributions of 6,000 fit inside the 7,000 pool; 4 would need 7,500, which does not); remainder after caps is exactly 0. A second case with free pool 2,000 returns "Short by" the exact remainder. |
| T10 | Overspend smoothing: target 850, spent 1,400; and a last-day case with 100 left in the ledger                                                                                  | Today `leftToday` is not negative ("A little over"); tomorrow's target ≥ 0.75 × the base figure **but never above what the ledger can pay** (last-day case shows 100, not 637.50).                                                                                                                                                                                  |
| T11 | Two currencies                                                                                                                                                                 | Only the home currency is used; `ignoredCurrencies` lists the other; no conversion anywhere (`money` helpers).                                                                                                                                                                                                                                                      |
| T13 | Payday timing: ₹500 in hand, ₹30,000 salary arriving tomorrow                                                                                                                  | Today's cap is based on ₹500 and today's obligations, not on the salary; after "Pay arrived" the cap rises.                                                                                                                                                                                                                                                         |
| T14 | Reserve accounting: ₹12,000 fee, twelve ₹1,000 set-asides                                                                                                                      | Spendable cash is reduced by the set-asides once; the due fee draws the reserve; no double count.                                                                                                                                                                                                                                                                   |
| T12 | Determinism and purity                                                                                                                                                         | Same input twice gives deep-equal output; shuffled `txns` order gives the same result; no `Date.now` (lint rule on the folder).                                                                                                                                                                                                                                     |

---

## 4. UX plan

Principles: one number and one verdict on Home (calm rule 8), one question per step, no jumps between steps (single-screen flows), standard components only, compact, no new colours (brand indigo for actions; amber only for a real shortfall; never red for a daily overshoot).

### 4.1 Where it lives

- **Personal Home:** one **Plan card** under the verdict card, using `StandardCard` + `SummaryLine` + one `NudgeRow`. Flag off means it is not rendered.
- **Forecast screen** `app/personal/forecast.tsx`: `PlainHeader` ("Forecast"), a `SegmentedPills` (Next 30 days | 3 months | Year), the band chart, "Coming up" (`ComingUpList`), "Goals" (`ListCard` + `ListItem`), and "How this is worked out" (`SectionHeader` + `StandardCard`). Entry also from the Personal ⋮ menu, "plan" group (`lib/personalMenu.ts`; add, never remove).
- **Goal editor** is an `EditorSheet`: one screen, chips first.
- **Couple and Family:** the same card and screen inside the space, but pooled (section 4.7). Family matches Personal (calm theme, every feature), as the owner decided.

### 4.2 Goal creation, one screen

Chip row (single tap fills name, icon and a sensible due date; all editable): **School fees, Vacation, House down payment, Gold, Emergency fund, Gadget, Wedding, Festival.** Region reorders the chips and may add one (Christmas, Eid/Ramadan); the list is neutral, no chip assumes a religion. Fields: Name, Amount (user's currency symbol), Date, Icon. One primary button "Add goal". Below the fields a live line updates as the user types: "₹10,000 a month · about ₹330 a day". No wizard, no second page; income is asked only if missing (4.4).

### 4.3 ASCII wireframes

**A. Personal Home, Plan card** (below the verdict card)

```
┌───────────────────────────────────────────┐
│ Today's target                      ⓘ      │
│ Under ₹850                                │
│ ₹310 left today · Gold goal on track      │
│ ───────────────────────────────────────── │
│ ◔ Reduce Eating out by ₹2,000 this month  │
│   to reach Gold by 12 Mar          Plan › │
│ Worked out on your phone, no AI.          │
└───────────────────────────────────────────┘
```

**B. Forecast screen**

```
‹  Forecast
[ 30 days | 3 months | Year ]
Lowest point  ₹25,000 on 31 Dec        (range)
 ₹  ┤⠀⠀⣀⣀⣀⣀⠤⠤⠒⠒⠉⠉⠒⠒⠤⠤⣀⣀⣀  ← band, not a line
    └──────────────────────────────→
    Dec        Jan        Feb
Coming up
 1 Jan   Salary (every 3 months)   +₹1,80,000
 5 Jan   School fee, term 2         −₹40,000
 8 Jan   Rent                      −₹18,000
Goals
 🥇 Gold       ₹30,000 by 12 Mar    On track
 🎓 School     ₹1,20,000 by 1 Apr   Tight
How this is worked out ›
Worked out on your phone. Nothing leaves it.
```

**C. Goal detail / what to change** (opens from a goal row)

```
‹  School fees
₹90,000 more by 1 Apr
Put aside  ₹30,000 a month  ·  ₹1,000 a day
Status: Tight (works only if income is as usual)
Ways to close the gap
 • Reduce Eating out by ₹2,500 a month
 • Move the date to 14 Apr
 • Aim for ₹1,05,000 instead
 ( The maths ›  )
[ Put aside ₹30,000 now ]
```

**D. Thin-data state** (same card, one ask)

```
┌───────────────────────────────────────────┐
│ Your plan                                 │
│ Add your income and I can show where      │
│ the next 3 months land.                   │
│ [ Add your income ]                       │
│ Worked out on your phone, no AI.          │
└───────────────────────────────────────────┘
```

Income setup is one screen: shape chips (Monthly salary, Every few months, Weekly or fortnightly, Rent I receive, Daily wage, It varies), then the 2 fields that shape needs (amount and date, or rate and days a week; "It varies" asks for nothing and learns from history), and "Add". Detected streams appear first as "We found Salary ₹60,000 on the 1st. Is this right? Yes / Edit".

### 4.4 Empty and thin-data states

| State                              | Card shows                                                                   | Primary action  |
| ---------------------------------- | ---------------------------------------------------------------------------- | --------------- |
| No income                          | "Add your income and I can show where the next 3 months land."               | Add your income |
| Income, under 2 weeks of entries   | "Log 2 more weeks and your daily target appears." (number of weeks computed) | Add an expense  |
| Income and history, no goal        | Today's target plus a row "What are you saving for?" with the chip row       | Pick a chip     |
| Fixed costs undetected             | "Confirm 4 bills we found" (one line)                                        | Review bills    |
| Income varies, under 6 data points | Weekly target only, labelled "Rough: add more weeks"                         | none            |
| Everything fine                    | Target, one goal line, one lever line                                        | none            |

### 4.5 Daily target widget and "no shame" rules

- Widget (Home card, lock-screen and Wear/watch later): the target and what is left, nothing else.
- Words: "Today's target", "left today", "a little over, tomorrow adjusts". Banned: "overspent", "failed", "behind", "red", "safe" (design standard).
- Progress, light: a ring on each goal (saved / target) and a **tally** "12 days on target this month". It counts up and is never reset to zero by a miss, so there is no streak to lose. Milestones (25, 50, 75, 100% of a goal) show a one-line done state (calm rule 4), no confetti.
- A weekly **Monday reset**: "New week, fresh target." Past overshoots are not carried.
- Positive framing of levers: "Reduce Eating out by ₹2,000 to reach Gold" shows what you gain first, and is dismissible per lever ("Not this one" hides it for 30 days).

### 4.6 Notification copy bank (local notifications)

Delivery: extends `lib/planNudge`. Scheduled lock-screen text is **generic by default: no amount and no goal name** (a goal name such as "House" or "Wedding" can disclose a private plan); `{goal}` and numbers appear only in the opt-in variant. An extra nudge, "Pay arrived? / Still waiting", asks one question on expected paydays and the answer feeds the target. Existing rules apply and are shared: 08:00 to 21:00 local only (quiet hours otherwise), at most one a day, at most three a week, and **after three unopened in a row only the recaps continue**. Forecast kinds slot in the priority order bill > month > week > **target/goal** > daily. Default: opt-in, asked once when the user makes their first goal ("Remind me?" with weekly vs daily), never on first run. Numbers: the lock screen cannot be masked by hide-amounts, so the default text carries **no amount**; a numeric variant is used only when the user chose "show amounts in notifications" (the `textKey` in `planNudge` already bakes this in).

Constraint on freshness: a local notification is composed ahead of time (planner horizon 7 days) and cannot recompute at delivery. So: numeric text is scheduled only for the next day or two and rebuilt on every app open and every background refresh; later days use number-free text. A notification is never wrong about a number it does not contain.

Copy bank (English; each key exists in every language through `fill()`; amounts formatted via `Intl` with the user's currency; `{goal}` is the user's own goal name; none mention shame, debt or "should"):

| #   | Kind                | Number-free text                                               | Numeric variant (opt-in)                                       |
| --- | ------------------- | -------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | Morning target      | "Your target for today is ready."                              | "Today's target: under {amount}."                              |
| 2   | Morning, goal ahead | "A good day to move {goal} forward. Today's target is ready."  | "Under {amount} today keeps {goal} on track."                  |
| 3   | Midday check        | "Halfway through the day. You have room left."                 | "About {left} left today."                                     |
| 4   | Evening close       | "Anything to log from today? It takes a minute."               | "You're {left} under today. Log the last one?"                 |
| 5   | Gentle on-track     | "{goal} is on track. Nothing to do today."                     | "{goal}: {saved} of {target}. On track."                       |
| 6   | Milestone           | "Halfway to {goal}."                                           | "Halfway to {goal}: {saved} put aside."                        |
| 7   | Lever, weekly       | "One small change could close the gap on {goal}. Take a look?" | "Eating out {trim} lower this month reaches {goal} by {date}." |
| 8   | Monday reset        | "New week, fresh target."                                      | "This week's target: under {amount} a day."                    |
| 9   | Payday              | "Payday. Want to put some towards {goal}?"                     | "Payday. {amount} puts {goal} on schedule."                    |
| 10  | Bill before payday  | "A bill is due before your next income. Worth a look."         | "{bill} of {amount} is due before payday."                     |
| 11  | Festival spike      | "{event} is coming. Want to plan for it?"                      | "{event} is in {n} weeks. Set aside {amount} a week?"          |
| 12  | Quiet nudge         | "No rush today. Your plan is here when you want it."           | (same)                                                         |
| 13  | After a long break  | "Welcome back. Your plan updated while you were away."         | (same)                                                         |
| 14  | Thin data           | "Add your income to see your next 3 months."                   | (same)                                                         |

Rules in code (`planForecastNudges` is pure and tested): never two in a day; never within 24 hours of the same kind; no #3/#4 on a day with nothing logged and no target; skip #7 if dismissed; #11 only for events the user confirmed; back off to recaps after 3 unopened; the whole set off when the user turns the pref off. Locale: `Intl.DateTimeFormat` for dates, `weekStartForRegion` for Monday, hours in local time.

### 4.7 Couple and Family

- **Pooled by default inside the space:** income streams, fixed costs and goals of the space are the union of every member's records in that space's merged store. A member's own Personal data is **never** included unless they add a stream to the space themselves ("Add my income to this space"), an explicit toggle. Never infer household shape.
- Goals can be owned by the space ("Family holiday"). Contributions are **separate records with their own ids and a contributor** (`goal_contribution`), and `saved` is their sum, so two partners adding at once on two offline phones never overwrite each other (an array field under last-write-wins would lose one). The M5 merge test covers concurrent additions.
- The forecast is computed on each phone from its merged copy (no server maths). Two phones may differ for seconds after a sync; the screen says "Updated just now" from the last merge time.
- Family with ghosts: ghost members have no income stream unless a member adds one on their behalf.

### 4.8 Phase 2 AI hook (designed, not built)

One consent screen, "Ask Waves about this plan", reached from a "Why?" link on a lever. It lists exactly what would be sent (the lever, three category totals, the goal name; no entries, no notes) with Allow once / Always / No, built on `lib/aiConsent.ts` and the bounded digest in `personal/askContext.ts`. Off by default; the card never mentions AI unless the user opened it. Phase 1 ships only the consent screen's route stub (milestone 6) with the AI call absent.

---

## 5. Phased build plan

Each milestone is one shippable PR, behind `forecast` (`useFlagEnabled('forecast')`, default off). "Codex writes" marks slices the owner wants Codex to write; **Codex reviews every PR** regardless.

### M1. Engine with tests (Codex writes)

- Files: `packages/core/src/forecast/{types,income,baseline,project,goals,target,confidence,index}.ts`, export in `packages/core/src/index.ts`, `packages/core/test/forecast{Income,Baseline,Project,Goals,Target,Confidence}.test.ts` (T1 to T14), a lint rule or test that forbids `Date.now`/`new Date()` in the folder.
- Tests: the fourteen scenarios above plus a **backtest harness** (replay history day by day using only records known at each date; report how often a positive target preceded a cash shortfall) and property tests (balance bands ordered `low ≤ expected ≤ high`; total of daily rows equals month totals; shuffling input does not change output).
- E2E: none (no UI). The CRDT rule is satisfied by M2's record shapes being CRDT-ready; add a test that a `Goal` and an `IncomeStream` survive a merge of two replicas through `e2ee/merge.ts`-style LWW (a small pure helper).
- Risks: percentile and rounding choices change numbers users see (pin with tests); bigint division rounding; `detectRecurring` false positives on income (use `confidence ≥ medium` only to seed, never auto-confirm).

### M2. Income setup and goals UI (Sonnet builds; Codex reviews)

- Files: `apps/mobile/src/lib/forecastStore.ts` (interface + SQLite adapter), `app/personal/forecast/income.tsx`, `components/forecast/{IncomeSheet,GoalSheet,GoalChips}.tsx`, `lib/backup/payload.ts` (add the two kinds), `i18n/index.ts` strings block, `lib/personalMenu.ts` (Forecast row in the plan group), flag wiring.
- Tests: unit for the store adapter and chip-to-goal defaults; backup round-trip includes the new kinds; `uiStandardGuard` and `personalMenu` tests pass; `a11y` tokens.
- E2E: `apps/mobile/e2e/forecast-goal.yaml`: add a monthly income, tap Gold, set date, Add goal, see "a month · a day" line. Register in `.github/workflows/e2e.yml`.
- Risks: R1 honest copy until #2611; goals lost on phone change if backup is missed (test blocks the PR); i18n file size (add a block, do not reformat).

### M3. Forecast screen and Home card (Sonnet builds; Codex reviews; chart maths from M1)

- Files: `app/personal/forecast.tsx`, `components/forecast/{PlanCard,ForecastBand,GoalRow,LeverList,ExplainCard}.tsx`, `components/personal/PersonalToday.tsx` (render the card when flagged), hook `lib/useForecast.ts` (memoised over `usePersonalRecords`, recomputed on data change, off-main-thread if it measures over 30 ms for 20,000 txns).
- Tests: view-model unit tests (state to copy: thin, none, onTrack, tight, needsChange), snapshot of the standard components used, guard tests (no hand-drawn cards or headers).
- E2E: `forecast-screen.yaml`: with demo data open Forecast, see lowest point and a goal row, open "How this is worked out".
- Risks: performance on big ledgers; chart on 360dp; wording gate (no "safe", "recommended", projected growth).

### M4. Daily target and local push (Codex writes the planner; Sonnet writes the OS glue)

- Files: `packages/core/src/forecast/nudges.ts` (pure `planForecastNudges`), `apps/mobile/src/lib/planNudge/plan.ts` (new kinds in the shared planner and priority), `render.ts`, `schedule.ts`, `settings.ts` (prefs), notification settings row, strings for the copy bank (14 keys, all languages through the usual process).
- Tests: planner unit tests for each rule (one a day, three a week, quiet hours, 3-unopened back-off, no number text beyond 2 days, dismissed lever); existing `planNudge` tests unchanged and green.
- E2E: `forecast-nudge-prefs.yaml`: create a goal, accept "Remind me", see the pref on; a Maestro flow cannot see a future notification, so the OS side is covered by a unit test on the scheduled request list through a mocked `expo-notifications`.
- Risks: stale numbers in scheduled text (mitigated: number-free beyond 2 days); iOS 64-alarm cap shared with other nudges (counted in the planner); notification fatigue (default weekly, daily opt-in, back-off); permission prompt timing (asked only after the first goal).

### M5. Couple and Family pooling (Sonnet builds with Codex on the merge)

- Files: `packages/core/src/e2ee/merge.ts` (kinds `goal`, `income_stream`, whitelisted fields), `apps/mobile/src/e2ee/space.ts` wiring, `lib/forecastStore.ts` space adapter, space Plan card and screen reuse M3 components with a `scope` prop, "Add my income to this space" toggle.
- Tests: merge tests (concurrent edits, delete beats older edit, field whitelist), pooling unit test (two members' incomes sum, Personal data excluded without the toggle), forecast identical on two replicas after merge.
- E2E: `forecast-couple.yaml` (two-account flow from `walk-spaces.yaml` as a base): partner adds a goal, other side sees it after sync.
- Risks: depends on #2611 order (Couple first); the `group_income_plans` plaintext table must not be used; mailbox quotas with more records (goals are tiny); ghosts have no phone.

### M6. Phase 2 AI hook, consent screen only (Sonnet)

- Files: `app/personal/forecast/ai-consent.tsx`, `lib/aiConsent.ts` (a `forecast` scope), copy.
- Tests: consent state unit tests; a test that nothing is sent without consent (call count zero).
- E2E: `forecast-ai-consent.yaml`: open "Why?", see the exact list of what would be sent, choose No, nothing changes.
- Risks: App Store and Play data-disclosure copy must match; do not ship a live AI call in this PR.

---

## 6. Risks, short list

| ID  | Risk                                                                   | Mitigation                                                                                                                             |
| --- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | "Nothing leaves it" is not true of the ledger until #2611 ships        | Copy scoped to "forecast, goals and income you add here" until then; owner approves the line.                                          |
| R2  | Wrong numbers destroy trust (PocketGuard's negative figure)            | Confidence gate, "data needed" state, explain lines, conservative planning, tests T1 to T14.                                           |
| R3  | Notification fatigue and anxiety                                       | Opt-in, quiet hours, caps, back-off after 3 unopened, number-free default, no streaks, no red.                                         |
| R4  | EMIs and loans are invisible (no schedule on `PersonalLoan`)           | Detect them as recurring expenses; the "Confirm bills we found" step; later add an optional EMI schedule to loans (out of scope here). |
| R5  | Goals lost on a new phone                                              | Backup payload change is a blocking item in M2; restore test.                                                                          |
| R6  | Banned words ("safe", "recommended", projected growth) creep into copy | A copy test over the new strings against the Never-say list.                                                                           |
| R7  | Performance on very large ledgers                                      | Cap lookback to 12 months; measure; worker/deferred compute if over 30 ms.                                                             |
| R8  | Currency mixing                                                        | One currency per run; `ignoredCurrencies` surfaced; no conversion.                                                                     |

---

## 7. Independent critique (Codex) and what changed

Codex (`codex --search exec`, read-only, 2026-12-12) read this document and ranked seven points. All seven were accepted:

1. Daily target could spend tomorrow's salary today. **Changed:** target now comes from a dated ledger, tightest day sets the cap, income counts only from its date (3.8, T13).
2. Goal reserves need their own accounting. **Changed:** spendable versus reserved cash, fee drawn from the reserve, contribution dates counted (3.6, 3.8, T14).
3. Fixtures encoded wrong answers (T1 buffer, T4 lowest week, T6 percentile and trimmed mean, T9 date lever). **Corrected** and daily-wage conservative defined as the lowest week.
4. Timing matters as much as amount. **Changed:** wages placed on receipt dates; mixed income replays whole past months; backtest harness added (M1).
5. Smoothing and levers could promise unaffordable spending. **Changed:** smoothing is capped by what the ledger can pay; levers are re-run through the ledger after rounding (3.7, T10).
6. Shared goals lose contributions under last-write-wins arrays. **Changed:** contributions are separate records (`goal_contribution`), `saved` is derived (3.2, 4.7).
7. A reason to return after payday, and lock-screen privacy. **Changed:** "Pay arrived / Still waiting" prompt; generic scheduled text without goal names; success metrics added: repeat reconciliations, goal contributions and notification opt-outs.

---

## 8. Out of scope for this plan

Bank-linked balances, net-worth and retirement forecasting (Monarch's Plus product), investment returns (banned by the Never-say list), tax, gig cost modelling, aging-money mode, automatic seasonality multipliers, web, watch complication (the target widget is designed to be reusable later), and any server component.

---

## 9. Open questions for the owner (max 5)

1. **Name and words.** The design standard bans "safe", so "safe to spend" cannot be used. Call the number "Today's target" and the screen "Forecast"? **Recommended: yes** ("Plan ahead" would clash with the existing plan menu group and the Review tab rename was rejected earlier).
2. **Where goals and income live before #2611.** Device-local table now (never on the server), moved into the local-only store later? **Recommended: yes**, with the backup change in M2, because it keeps "nothing leaves your phone" true for everything this feature adds.
3. **Free or Pro?** **Recommended:** Free = income, the daily target, and 2 goals (the daily habit is the retention loop and must not sit behind a paywall); Pro = unlimited goals, the 12-month view, levers with what-if, and Couple/Family pooling. No ad gate anywhere in the forecast (it would break the calm and the daily habit).
4. **The "you'd need to borrow Z" line.** The house rules forbid advice. **Recommended wording:** "Short by ₹Z. It would have to come from somewhere else, such as a loan or family help. Estimate only." No product or loan suggestion, ever.
5. **Opening balance.** Ask for "Cash on hand today" (one optional field), or work only from net flow? **Recommended:** optional, asked once, skippable; without it the screen says "about ₹X more than now" and the target uses income-so-far, so nobody is forced to type a bank balance.
