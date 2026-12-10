# To-dos, pills, water and goals: is a "personal agent" Waves a market fit?

Written 10 December 2026. Code read at `006cdc557` (main). Reads with this: `life-areas-gap-2026-11-27.md` and `alarm-reminders-2026-12-10.md` (branch `docs/alarm-reminders-research`, PR #2563). No code was changed.

**The owner's question:** "Users should be able to keep a to-do list (study the best to-do apps and bring that here), with reminders; also reminders for pills and drinking water; plus incentives/goals. We'd be moving from split to a personal-agent experience. Is this a good market fit?"

## Executive summary

**Verdict: no-go on the broad pivot. Go on a narrow version, after a two-week test.**

1. A general to-do app is a crowded, low-price market. Free apps come with every phone (Google Tasks, Apple Reminders, Samsung Reminder), and Todoist and TickTick are ten years ahead. Waves would be the weakest to-do app in the store.
2. Pill reminders count as a health app. That brings Play's health declaration, Apple's health-data rules (no ad use, no personal health data in iCloud), DPDP notice duties, and the risk of a missed dose. Android also gives Waves no reliable exact-time alarm. Do not build it.
3. Water and habit streaks bring people back each day, but the opens are shallow. Health-app 30-day retention is about 3 to 8%, no better than productivity apps. Streaks can backfire: a broken streak makes people quit (JCR 2023).
4. The evidence favours focus over bundling. India's super apps stalled (Paytm, Fi wound down banking in March 2026), and the "do everything" agent gadgets died (Humane). Users now keep _more_ specialist AI tools, not fewer (Menlo, Sept 2026).
5. Waves has 185 sign-ups (4 Dec 2026). The core split-and-settle message has not yet proved itself. Changing the story now resets the launch.
6. **The wedge that fits: "Dues and to-dos that become money."** One list per space (Me, Couple, Family, flat) for things with a date or a price: pay the school fee, renew PUC, buy a gas cylinder, collect Rs 500 from Ravi. Ticking an item with an amount logs the expense. It rides on the reminder engine in PR #2563 and on Ask Waves voice. No other to-do app links to a shared ledger, and no split app has to-dos.
7. **First step:** ship the #2563 reminder engine. Then run a fake-door tile and a two-week shared-list beta on Couple and Family spaces. Build only if week-2 use reaches 30% of beta households adding 3 or more items. **Do not build:** pills, water, streaks, coins, pomodoro, a calendar view, or a category change to Productivity or Health.

---

## 1. How this reads the ask

The ask bundles five different products:

| Piece                              | What it really is                    | Closest leaders                                          |
| ---------------------------------- | ------------------------------------ | -------------------------------------------------------- |
| To-do list with reminders          | Task manager                         | Todoist, TickTick, Microsoft To Do, Google Tasks         |
| Pill reminders                     | Medication adherence (health)        | Medisafe, MyTherapy                                      |
| Water reminders                    | Hydration tracker (health / fitness) | WaterMinder, Plant Nanny, many small Play apps           |
| Incentives                         | Gamification (streaks, rewards)      | Duolingo, Habitica, Finch, Streaks                       |
| Goals                              | Habit goals _or_ savings goals       | Fabulous, Streaks (habits); bank and budget apps (money) |
| "Personal agent" as the whole idea | A general AI assistant               | ChatGPT, Gemini, Poke                                    |

Each one is judged on its own below. The answer differs per piece.

## 2. Where Waves stands today

- **Positioning.** The README, the store name ("Waves: Split Expenses") and the ASO draft (`docs/marketing/app-store-aso.md`) all say split, settle, money. The draft keywords are roommate, trip, owe, udhaar, hisab, khata, rent, budget. Not one is about tasks or health.
- **Traction.** 185 sign-ups in `profiles` as of 4 to 5 December (`docs/marketing/launch-log-2026-12.md`, line 31, which notes test and demo accounts may be included). 68 registered push devices (README, 4 December). Any test on current users has a small sample, so the tests below also use outside traffic.
- **Scope already built.** Personal "Me" (expenses, income, budgets, loans, vehicles, rentals, investments), Couple and Family spaces with E2EE, Business spaces with work tasks (`set_work_task` in the MCP server), Ask Waves, voice add. The product is already wide. The life-areas research (27 November) found the biggest gap is **dated renewals**, a shared part for every "thing with a due date".
- **Reminders.** Today every reminder is quiet, fixed-time and hard-coded per feature. There is no free-standing reminder, no time picker and no snooze. PR #2563 plans one engine with user-chosen style (Silent, Vibrate, Normal, Loud). It also states that Play reserves `USE_EXACT_ALARM` and full-screen intents for alarm-clock and calendar apps, so a money app cannot fire a guaranteed exact alarm on Android.
- **Monetisation rule.** ADR-011 (`packages/core/src/billing/plans.ts`): the core money loop is free forever, with no ads in a money flow. Pro in India is Rs 79 a month or Rs 699 a year. The app ships an ad SDK (`react-native-google-mobile-ads` in `apps/mobile/package.json`). That matters for health data (section 5).

## 3. The to-do market

### 3.1 The leaders

| App             | Price (latest found)                                   | What users love                                                                                                    | Main complaints                                                 | Size (all unverified unless noted)                                                                                                 |
| --------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Todoist         | Pro $7/month or $60/year from 10 Dec 2025 (was $5/$48) | Best natural-language quick add ("pay rent every 1st at 9am"), every platform, Ramble voice capture (January 2026) | Price rise; light on collaboration                              | Revenue estimates disagree: $11M to $30M+ a year (GetLatka, RocketReach, founder claims). 30M to 50M users claimed. **Unverified** |
| TickTick        | Premium about $35.99/year (sources differ)             | Everything in one place: calendar, habits, Eisenhower matrix, pomodoro                                             | Dated look, fiddly setup, mobile behind web                     | No public figures found                                                                                                            |
| Things 3        | One-off purchase per device (Apple only)               | Design, calm, no subscription                                                                                      | Apple only, no sharing                                          | No public figures                                                                                                                  |
| Microsoft To Do | Free                                                   | Free, Outlook link                                                                                                 | Basic                                                           | Not published                                                                                                                      |
| Google Tasks    | Free, preinstalled path through Gmail and Calendar     | Free, in Calendar; Gemini can add and edit tasks; Keep reminders moved into Tasks in 2025                          | Basic; location reminders removed                               | Not published                                                                                                                      |
| Apple Reminders | Free, preinstalled                                     | Siri, shared lists, grocery sorting                                                                                | Apple only                                                      | Not published                                                                                                                      |
| Any.do          | Premium, about $3 to $6/month (sources differ)         | WhatsApp bot: forward a message, get a task and a WhatsApp reminder                                                | WhatsApp only on paid plans                                     | Not published                                                                                                                      |
| ChatGPT, Gemini | Bundled in the assistant                               | "Remind me every Monday…" in chat. ChatGPT Tasks beta January 2025, relaunched as scheduled tasks June 2026        | Not a list; capped (10 active in the beta; at most hourly runs) | No usage figures published                                                                                                         |

Market-size reports for "to-do list apps" in 2025 range from $0.85B to $3.2B. The vendors disagree four-fold, so treat this as "small and fragmented", not a number to plan on.

### 3.2 What the best ones do that people expect

1. **Quick add in plain words**, with date, time and repeat read from the sentence. This is the feature reviewers rank first.
2. **Reminders that actually fire**, with snooze and "done" from the notification.
3. **Repeat rules** (every 1st, every other Tuesday, after completion).
4. **Widgets** and a lock-screen glance.
5. **Shared lists** (Apple Reminders, Todoist, Any.do).
6. Extras for power users: calendar view, habits, pomodoro, filters.

Waves already has 1 in spirit (voice add and Ask Waves parse amounts and dates), 2 and 3 planned in PR #2563, 4 partly (widget voice, #2552) and 5 natively (spaces). It has none of 6, and should not chase it.

### 3.3 What this means

- **Free is the floor.** Every phone ships a free to-do app, and the assistants now take reminders in chat. Paying for to-dos is a niche (power users, mostly US and Europe). In India, most people will not pay for a plain list. No India-specific to-do adoption data was found (**gap**).
- **Waves cannot win "best to-do app".** It can win "the list that knows about money and the people you share costs with". No to-do app has a ledger, and no split app has a list.

## 4. Pills, water, habits and incentives

### 4.1 Pill reminders

- **Evidence is weak even for the leader.** The one randomised trial of Medisafe (MedISAFE-BP, 411 adults with poorly controlled blood pressure) found a small gain in self-reported adherence and **no difference in blood pressure** (PubMed 29710289). The trial was funded by Medisafe. No adherence trial of MyTherapy was found.
- **The job is life-critical and time-critical.** A late or missed reminder has a real cost. Section 5 covers why Waves cannot promise on-time delivery on Android.

### 4.2 Water

- No reliable India download data for water apps was found. The Play Store is full of near-identical "drink water" apps with small install counts, which points to a commodity with no brand loyalty (**inference, not measured**).
- Water is a daily tap, not a daily _decision_. It makes people open the app without bringing them any closer to money tasks.

### 4.3 Habit apps and retention

- **Health and fitness apps keep few people.** Day-30 retention: median about 5%, strong 8 to 12% (UXCam); 3.4 to 3.9% (Braze); 3 to 8% (AppsFlyer and Adjust, via Business of Apps). Productivity sits near 9.6% on the same Day-N table (getstream.io). A health-style feature does not give better retention than the category Waves is already near.
- **Finch** shows a habit app can earn money: weekly US revenue in Sensor Tower snapshots runs about $150K to $550K. But Finch's hook is a virtual pet and emotional care, a whole product, not a feature you add to a money app.

### 4.4 Incentives: what works and what backfires

- **Broken streaks make people quit.** Silverman et al., _Journal of Consumer Research_ 2023: when a broken streak is shown to people, they are less likely to continue, and some avoid the behaviour afterwards. Offering a way to repair the streak softens this. The authors advise not notifying people when a streak breaks.
- **A missed day does not break a habit.** Lally et al. 2010 (_European Journal of Social Psychology_): habit took 66 days on average (range 18 to 254), and missing one chance "did not materially affect" it. A streak counter says the opposite: one miss resets you to zero.
- **Even Duolingo's gamification is not magic.** A former Duolingo product lead describes a gamification update with "no change to our retention, no increase in DAU". What did move retention was ownership, letting people choose their own goal (Lenny's Newsletter). Duolingo's own model says the biggest lever is keeping current users, not any single mechanic.
- **For money, streaks are risky.** A "log every day" streak rewards logging, not good money outcomes, and can feel like nagging. Progress towards a named goal ("Rs 40,000 of Rs 60,000 for Goa") fits better and has no streak to break.

## 5. Regulatory and store-policy risk

| Area                        | What applies                                                                                                                                                                                                                                                             | Risk to Waves if it adds pills/water                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Play Health apps     | Every app must file a Health apps declaration (App content); apps with health features must declare them, post a privacy policy covering health data and show required disclaimers. Medication management and adherence apps are named as in scope (Play help 14738291). | **Medium.** The declaration and Data safety form change ("Health info" collected). More review scrutiny for a finance app that now says "health".         |
| Apple 5.1.3 (health data)   | Health data may not be used or shared for advertising or data mining. Apps "may not store personal health information in iCloud".                                                                                                                                        | **High.** Waves ships an ad SDK, and its backups go to the person's own cloud. Pill data would need to stay out of both, by design and in review answers. |
| Apple 1.4.1 / 1.4.2         | Medical apps get more scrutiny and should tell users to check with a doctor. Dosage calculators must come from an approved body.                                                                                                                                         | **Medium.** A reminder is fine; anything that suggests a dose is not.                                                                                     |
| Apple HealthKit Medications | New Medications API in iOS 26 for reading medications and doses; Apple says no updates in iOS 27.                                                                                                                                                                        | **Opportunity cost.** Apple's own Health app already reminds people to take medicines. A third-party reminder competes with the OS.                       |
| India DPDP Act and Rules    | Rules notified 13 or 14 November 2025, phased in over 18 months. Notices must list the exact data fields and why; withdrawal must be as easy as consent. The 2011 SPDI Rules, which list health data as sensitive, stay in force during the transition.                  | **Medium.** Health data needs its own notice and consent path; children's data needs verifiable parental consent (Family spaces have kids).               |
| Android exact alarms        | Play reserves `USE_EXACT_ALARM` and full-screen intents for alarm, calendar and calling apps (PR #2563 research). Without them, Android 12+ may deliver minutes late, more under Doze and OEM battery savers.                                                            | **High for pills.** A pill reminder that arrives 20 minutes late, or not at all on a vivo, is a safety and trust failure. Fine for "pay rent tomorrow".   |
| Liability                   | A missed dose that a user blames on the app.                                                                                                                                                                                                                             | **Medium.** Disclaimers help in the store, not with an angry family.                                                                                      |

Money reminders carry none of these extra duties. That asymmetry alone argues for keeping reminders money- and household-shaped.

## 6. The "personal agent" and super-app trend

### 6.1 What the evidence says

- **Bundling has a poor record in India.** Paytm's super-app push stalled after the RBI action on Paytm Payments Bank (Business Standard, February 2024; Inc42). Fi wound down banking on its app in March 2026 and pivoted to enterprise AI (TechCrunch, 11 March 2026). Commentators blame weak unit economics and regulation as much as bundling itself, so this is a warning, not proof.
- **The "do everything" AI gadget failed.** Humane's AI Pin was shut down in February 2025 after HP bought its assets for $116M; it had raised over $230M, and returns at one point outpaced sales (TechCrunch, 18 February 2025). The Rabbit R1 had a similar weak start.
- **Messaging-first agents are getting traction.** Poke (iMessage and SMS) raised $15M seed in September 2025 (later reported $300M post-money, **unverified**), has relayed about 100M messages (TechCrunch, April 2026), and in June 2026 became the first AI agent approved on Apple's Messages for Business. Any.do's WhatsApp bot has done "forward a chat, get a reminder" since 2019. In India, WhatsApp reminder bots are many but none has published credible user numbers (**gap**).
- **Assistants are absorbing plain reminders.** ChatGPT has scheduled tasks; Gemini writes to Google Tasks. A plain "remind me" is becoming a free OS and assistant feature.
- **People add specialists rather than replacing them.** Menlo Ventures, _State of Consumer AI 2026_ (survey of 5,067 US adults, July 2026, published 16 September 2026): 25% of US adults use AI daily (19% a year earlier). Use of specialised AI products rose from 69% to 75% of AI users, and 72% use both general and specialised tools. 27% of those who stick to general assistants name data privacy with niche tools as the barrier. 20% let agents into financial accounts, 23% into health apps.

### 6.2 What that means for Waves

- A "general personal agent" puts Waves head-on against ChatGPT and Gemini, which are free, preinstalled and already take reminders. Waves loses that fight.
- A **specialist money agent with private, on-device data** is the position the Menlo data supports: people do add trusted specialists, and privacy is the main doubt about them. Ask Waves (on-device first) and the MCP server already fit this. To-dos about money make that agent more useful; pills and water make it less focused.

## 7. What split apps did when they grew

| App                      | What it did                                                                                                                                                                                         | Result                                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Splitwise                | Stayed on splitting. Added Pro paywall features and, in December 2023, a daily expense cap on free (3 to 5 a day; sources differ). Pay-by-bank with Tink (UK, April 2024), Splitwise Pay in the US. | Loud backlash and a wave of "alternatives" posts, but no evidence it left its core. Grew _deeper_ into money, not wider into life. |
| Tricount                 | Stayed a trip-split app; bought by bunq (announced 3 May 2022, 5.2M to 5.4M users) as the top of a banking funnel.                                                                                  | Exit through money, not through scope. Tricount reports £20.2B split in 2025.                                                      |
| Splid, Settle Up, Spliit | Stayed small and focused; known for "free, no subscription".                                                                                                                                        | Steady niche players.                                                                                                              |

No split app was found that grew into to-dos or health. Every expansion that worked went **deeper into money** (payments, banking, budgets). Waves has already done this, more widely than any of them.

## 8. Fit analysis: piece by piece

Scores: **Fit** to Waves' money-and-household core; **Moat** (can Waves do it better than free options); **Risk** (policy, liability, dilution); **Cost** after PR #2563.

| Piece                                                   | Fit    | Moat   | Risk   | Cost | Call                                   |
| ------------------------------------------------------- | ------ | ------ | ------ | ---- | -------------------------------------- |
| Money dues (bills, fees, renewals) with chosen reminder | High   | High   | Low    | S    | **Build** (largely #2563 + life-areas) |
| Shared household list per space, items can carry Rs     | High   | High   | Low    | M    | **Test, then build**                   |
| Personal free-form to-dos in Me                         | Medium | Low    | Low    | S    | Allow, as the same list in Me; no more |
| Voice / Ask Waves "add to my list"                      | High   | Medium | Low    | S    | **Build with the list**                |
| Savings goals with progress                             | High   | Medium | Low    | M    | Build (life-areas item 8)              |
| Habit goals, streaks, coins                             | Low    | Low    | Medium | M    | **Do not build**                       |
| Water reminders                                         | Low    | None   | Low    | S    | **Do not build**                       |
| Pill reminders                                          | Low    | None   | High   | M    | **Do not build**                       |
| Calendar view, pomodoro, Eisenhower matrix              | Low    | None   | Low    | M    | **Do not build**                       |
| Move store category to Productivity or Health           | n/a    | n/a    | High   | n/a  | **Do not do**                          |

### 8.1 Does it strengthen or dilute?

- **Strengthens:** dues and a shared list put a date and a person on money Waves already tracks. A family's list ("school fee", "cylinder", "pay maid") is half money already. Ticking "buy cylinder Rs 950, split with flat" writes the expense in one step. That is something no to-do app and no split app does.
- **Dilutes:** pills, water and streaks move the story to "wellness app", where Waves has no right to win and new policy duties. They also add settings, permissions and notifications that crowd out money reminders. The PR #2563 notes already show each module competing for iOS's 64 pending-notification limit; eight water pings a day would use that budget fast.

### 8.2 Store category and ASO

- Apple indexes the primary and secondary category for search; the primary one matters most for discovery (Apple, "Choosing a category"). Waves should stay **Finance** primary. Productivity as secondary is reasonable only once the list ships. The secondary category may help search a little; vendors disagree on how much.
- "to do list" and "reminder" are among the most crowded keywords in both stores, against free first-party apps. Spending the 100-character keyword field on them would push out udhaar, hisab, khata and split, where Waves can rank. Better: use the words in the description and screenshots ("bills and to-dos for the whole family") and keep the keyword field on money.

### 8.3 Retention: is a daily hook worth it?

- The owner's instinct is right: money apps lack a daily reason to open. But the hook should be a **money moment**, not a glass of water. Candidates already in the product: an evening "anything to log today?" nudge, today's dues, a shared list a partner just added to.
- Opens driven by a pointless ping do not turn into money use, and too many pings get the app muted. Muting would also silence the rent reminder, since everything sits on one channel today.

### 8.4 Monetisation

- Plain to-dos will not sell Pro in India. Todoist only raised to $7 a month in December 2025 and still drew "value for money" complaints.
- **Never paywall a reminder that protects money** (a due date, a renewal). That would break ADR-011's spirit and anger people at the worst moment.
- Fair Pro items, if the list proves itself: more than N shared lists, attachments on items, location reminders, and Ask Waves turning a photo or WhatsApp message into list items.

### 8.5 Build cost

- PR #2563 (reminder engine, styles, snooze, one native build) is a prerequisite for anything here, and is already planned.
- Life-areas "renewals as a shared part" is about a week once the engine exists.
- A shared list per space reuses the space sync, E2EE for Couple and Family, and the four locales (English-first phase applies). Rough size: two to three weeks for one builder, plus tests. **Estimate, not measured.**
- Pills would add a health consent flow, store declarations, ad-SDK isolation, backup exclusion and support load: weeks of non-feature work for a feature with no moat.

## 9. Recommendation

### 9.1 Verdict

**Do not pivot Waves into a general personal-agent, to-do or wellness app.** Do extend it one step, into **"dues and to-dos that become money"**, for the people and spaces it already serves. If the two-week test fails, stop at money dues (which are needed anyway).

### 9.2 The wedge

**One list per space, for things with a date or a price.**

- In Me, Couple, Family and flat spaces. Shared spaces see each other's items; E2EE where the space already has it.
- Each item: a title, optional date and time, optional repeat, optional amount, optional "who". Reminder style from PR #2563.
- **Tick with an amount = an expense**, already split the way the space splits. Tick without one = done.
- Add by voice or Ask Waves: "add school fee 12,000 due 5 Jan, remind me 3 days before".
- Money dues already in the app (bills, renewals, rent, loans, settle-ups) show in the same list, so it becomes the one "what's coming" place. This also replaces "Add reminder" saving a bill rule or a yearless private date (`AddReminderSheet.tsx`).

Positioning line for testing: **"Everything your home has to pay or do, in one shared list."** Do not say "personal agent" in the store yet.

### 9.3 Build order

1. PR #2563 reminder engine (already planned).
2. Renewals as a shared part (life-areas item 1).
3. The fake-door test and landing-page test below (days, not weeks).
4. Only if the tests pass: the shared list, voice add, and tick-to-expense.
5. Savings goals with progress (life-areas item 8). This is the "goals and incentives" part, done the money way.

### 9.4 Explicitly not building

- Pill or medicine reminders, dosage, refill tracking, HealthKit or Health Connect.
- Water tracking or reminders.
- Habit streaks, coins, badges, leaderboards. If a streak ever appears, make it forgiving (repairable, never announced when broken).
- Pomodoro, calendar view, priority matrices, project hierarchies.
- A separate companion app. It doubles store, review and compliance work for a team of one, and gets none of Waves' spaces or ledger. Revisit only if the list succeeds and people keep asking for non-money items.
- A store-category change.

### 9.5 Cheap tests and what counts as a pass

Turn on a basic event counter before starting; without one, none of this can be read.

| Test                              | How                                                                                                                                                                                                           | Runs    | Pass                                                                                                       | Fail → do                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| A. Fake door in the app           | A "Lists and reminders" tile in Me and in each space. Tapping shows "coming soon, what would you put on it?" with four choices: home and family to-dos, bills and dues, my personal to-dos, medicine or water | 14 days | 15% or more of weekly active users tap; home/dues choices beat medicine/water by 2 to 1 or more            | Under 5%: stop after money dues                |
| B. Landing-page split             | Two pages on wavs.co.in with the same traffic (X, Reddit replies, Telegram): "split and settle" against "split, settle and your home's shared list". Waitlist button on each                                  | 14 days | Waitlist rate on B at least 1.3 times A, with 300 or more visitors per page                                | No lift: keep the split story                  |
| C. Two-week shared-list beta      | A rough list (no tick-to-expense yet) for willing Couple and Family spaces, via a preview build                                                                                                               | 14 days | In week 2, 30% or more of beta households add 3 or more items a week; 20% or more of items carry an amount | Under 15%: drop the list, keep dues            |
| D. Notification health (during C) | Count mutes or notification-off events                                                                                                                                                                        | 14 days | No rise against the two weeks before                                                                       | Rise: cut reminder volume before anything else |

The sample is small (185 sign-ups), so read A and C as direction, not proof. B uses outside traffic to make up for it.

### 9.6 Risks of the recommended path

- **Scope creep.** "Lists" invite "and habits, and pills". Keep the not-build list in the spec.
- **Notification fatigue.** One shared channel today; PR #2563 must split channels before lists add volume.
- **Android timing.** Lists must not promise exact times. Say "around 9:00" in the copy until the platform allows better.
- **Message drift.** Keep the store name and first screenshots on splitting and settling until the list has proven pull.
- **Measurement.** If analytics stays off, the test cannot be read. Fix that first.

## 10. Sources

Dates are publication or last-checked dates as shown by the source. "Unverified" means a third-party estimate or a figure only one weak source gives.

**To-do apps**

- Todoist price change ($5→$7 monthly, $48→$60 yearly, effective 10 Dec 2025): https://www.todoist.com/help/articles/todoist-pro-pricing-update-in-2025-bxBvHZuJZ (Todoist help, 2025); Android Authority coverage: https://www.androidauthority.com/best-todoist-alternatives-3615857/
- Todoist revenue and user estimates (**unverified**, disagree): https://getlatka.com/companies/todoist.com ; https://www.operatorbook.dev/stories/todoist-revenue-100m-number-founder-calls-boring ; https://indiemakerlist.com/p/amir-salihefendic/
- TickTick pricing and review: https://clickup.com/learn/topic/task-management/tools/ticktick/ (2026); https://www.capterra.com/p/170641/TickTick/pricing/
- Comparisons (Todoist quick add, TickTick bundle, Things 3 Apple-only): https://dev.to/jdekant/the-best-task-apps-of-2026-an-in-depth-review-5gi5 (2026); https://zapier.com/blog/best-todo-list-apps/
- To-do market size range (vendor reports, **unverified**): https://www.marketreportsworld.com/market-reports/to-do-list-apps-market-14722351 ; https://dataintelo.com/report/global-to-do-list-apps-market ; https://www.360iresearch.com/library/intelligence/to-do-list-apps
- Any.do WhatsApp reminders: https://intercom.help/anydo-helpcenter/en/articles/8616832-any-do-whatsapp-reminders-tasks ; https://9to5google.com/2019/12/06/whatsapp-reminders/ (6 Dec 2019)
- ChatGPT Tasks: https://techcrunch.com/2025/01/14/chatgpt-now-lets-you-schedule-reminders-and-recurring-tasks (14 Jan 2025); relaunch: https://9to5mac.com/2026/06/17/openai-launches-scheduled-tasks-in-chatgpt-details-here/ (17 Jun 2026)
- Gemini and Google Tasks: https://support.google.com/gemini/answer/15230285 ; https://9to5google.com/2024/02/21/gemini-reminders-google-tasks/ (21 Feb 2024)

**Health, habits, incentives**

- MedISAFE-BP trial: https://pubmed.ncbi.nlm.nih.gov/29710289/ (2018); AHA news on funding: https://www.heart.org/en/news/2018/09/10/phone-app-gets-more-adults-to-take-their-blood-pressure-medication (10 Sep 2018)
- Retention benchmarks: https://uxcam.com/blog/mobile-app-retention-benchmarks/ ; https://www.braze.com/resources/articles/mobile-app-retention ; https://www.businessofapps.com/data/health-fitness-app-benchmarks ; https://getstream.io/blog/app-retention-guide (2026)
- Finch weekly revenue snapshots (Sensor Tower blog, 2025): https://sensortower.com/blog/2025-q4-unified-top-5-health-and-fitness-units-us-600af518241bc16eb8dce802 ; https://sensortower.com/blog/2025-q2-unified-top-5-health%20and%20fitness-units-us-600af518241bc16eb8dce802
- Broken streaks (Silverman et al., JCR 2023): https://knowledge.insead.edu/marketing/consumer-streaks-are-motivating-key-keeping-them-alive ; https://thedecisionlab.com/insights/consumer-insights/streak-creep-the-perils-of-too-much-gamification
- Habit formation (Lally et al. 2010): https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit ; https://bps.org.uk/research-digest/how-form-habit
- Duolingo: https://blog.duolingo.com/growth-model-duolingo ; https://www.lennysnewsletter.com/i/104096876/the-streak-vector ; https://lennysnewsletter.com/p/behind-the-product-duolingo-streaks
- Habit app prices (Habitica, Streaks, Fabulous): https://apps.apple.com/us/app/habitica-gamified-taskmanager/id994882113 ; https://zapier.com/blog/best-habit-tracker-app/ (July 2025)
- Water apps (no reliable India data found): https://www.similarweb.com/app/google/com.remind.drink.water.hourly/india

**Policy and regulation**

- Google Play Health apps declaration: https://support.google.com/googleplay/android-developer/answer/14738291 ; https://support.google.com/googleplay/android-developer/answer/13996367 (checked 10 Dec 2026, page shows no date)
- Apple App Review Guidelines 1.4.1, 1.4.2, 5.1.3: https://developer.apple.com/app-store/review/guidelines/ (checked 10 Dec 2026)
- HealthKit Medications API: https://developer.apple.com/videos/play/wwdc2025/321/ (WWDC25); https://developer.apple.com/forums/thread/833045
- DPDP Rules 2025: https://pib.gov.in/PressReleasePage.aspx?PRID=2190655 (PIB, 14 Nov 2025); https://www.khaitanco.com/sites/default/files/2025-11/ERGO%20-%20Digital%20Personal%20%20Data%20Protection%20Rules%20-%2015%20November%202025.pdf (15 Nov 2025); https://theleaflet.in/explainer/indias-new-digital-personal-data-protection-rules-2025-a-detailed-reading
- Android exact alarms and Waves' reminder state: `docs/research/alarm-reminders-2026-12-10.md` (PR #2563)
- App Store categories: https://developer.apple.com/app-store/categories/ ; https://developer.apple.com/app-store/search/

**Agents, super apps, split apps**

- Menlo Ventures, State of Consumer AI 2026: https://menlovc.com/perspective/2026-the-state-of-consumer-ai/ (16 Sep 2026); 2025 edition: https://menlovc.com/perspective/2025-the-state-of-consumer-ai/ (26 Jun 2025)
- Humane: https://techcrunch.com/2025/02/18/humanes-ai-pin-is-dead-as-hp-buys-startups-assets-for-116m (18 Feb 2025); Rabbit: https://www.laptopmag.com/au/ai/humane-ai-pin-failed-gadget
- Poke: https://techcrunch.com/2026/04/08/poke-makes-ai-agents-as-easy-as-sending-a-text/ (8 Apr 2026); https://techstartups.com/2025/09/08/poke-com-launches-imessage-ai-assistant-with-15m-seed-funding-at-100m-valuation-now-used-by-6000-vc-insiders/ (8 Sep 2025); https://appleinsider.com/articles/26/06/04/first-ai-agent-for-messages-business-chat-approved-by-apple (4 Jun 2026); $300M valuation: https://rywalker.com/research/poke (**unverified**)
- WhatsApp assistants (claims **unverified**): https://play.google.com/store/apps/details?id=com.brainlogic.zapia ; https://heyzuno.com/
- Paytm: https://www.business-standard.com/opinion/columns/emperor-s-new-clothes-124022601134_1.html (26 Feb 2024); https://inc42.com/features/how-paytms-super-app-machine-came-to-a-grinding-halt/
- Fi: https://techcrunch.com/2026/03/11/india-neobank-fi-winds-down-banking-services-on-its-platform (11 Mar 2026)
- CRED reminders and rent: https://apps.apple.com/in/app/cred-credit-cards-payments/id1428580080 ; https://techcrunch.com/2024/07/24/cred-launches-personal-finance-manager-for-indias-affluent/ (24 Jul 2024)
- India app market 2025 (25.5B downloads, gen-AI 602M): https://techcrunch.com/2026/01/21/indias-app-downloads-rebounded-to-25-5-billion-in-2025-fueled-by-ai-assistants-and-microdrama-boom/ (21 Jan 2026)
- Splitwise limits and backlash: https://www.areweeven.com/blog/splitwise-free-vs-pro-2026 (2026); https://x.com/ArtemR/status/1740150704268849568 (Dec 2023); Tink: https://en.wikipedia.org/wiki/Splitwise
- Tricount and bunq: https://techcrunch.com/2022/05/03/bunq-to-acquire-group-expenses-app-tricount (3 May 2022); https://press.bunq.com/213869-bunq-becomes-second-biggest-neobank-in-eu

**Waves internal**

- `README.md` (push devices, 4 Dec 2026); `docs/marketing/launch-log-2026-12.md` (185 sign-ups); `docs/marketing/app-store-aso.md`; `docs/research/life-areas-gap-2026-11-27.md`; `packages/core/src/billing/plans.ts` (ADR-011 note, Pro price); `apps/mobile/package.json` (ad SDK).

## 11. What this research could not verify

- India usage of to-do, reminder, water or pill apps. No credible country breakdown was found.
- Revenue and users of Todoist, TickTick, Splitwise and Any.do. All public figures are estimates or self-reported.
- Whether WhatsApp reminder bots have real Indian traction.
- How much a secondary App Store category changes ranking (vendors disagree; Apple does not say).
- Waves' own weekly active users. The tests above need that number as their base.
