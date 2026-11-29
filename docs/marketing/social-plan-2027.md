# Waves social plan: Instagram + X, December 2026 to November 2027

Status: draft for owner review. Author: strategy lead. Written 2026-11-11.

Rules for reading this plan:

- Any number we do not own is marked **[real data needed]**. No user counts, ratings, savings figures or testimonials are invented anywhere here.
- Festival and deadline dates for 2027 are approximate. Every one carries **[confirm date]** and must be checked against the official calendar/notification two weeks before use.
- Feature claims were checked against the repo: `website/src/i18n/dictionaries/en.json`, `apps/mobile/src`, `packages/core/src/billing/plans.ts`. Claims that depend on a store listing or a release being live say **[confirm live]**.

---

## 1. Strategy

### 1.1 Positioning

**One line:** Waves is WhatsApp for finance. Money with friends, family and your team, as simple as a chat.

**Three proof points we can say today (all verified in the repo):**

1. Group splitting is free: groups, every split type, balances, settlement recording and export are unlimited (ADR-011 in `plans.ts`). Settle with UPI hand-off (opens your UPI app).
2. Your own money, kept private: SMS and statement import, voice entry (English, Hindi, Tamil, Arabic, Hinglish), receipt scanning, budgets, loans, repeats. Works offline.
3. Companies mode for small teams: attendance, tasks, wages and advances, daily allowance, bills, invoices and estimates, clients, vendors, files, leave, approvals.

**Pricing facts for copy:** Free with ads (ads never inside a money flow). Pro is Rs 79/month or Rs 699/year in India. Free scans 20/month, Pro 300/month. Other markets use store prices (AED, USD, GBP, AUD in `plans.ts`; the store is the truth, always say "see the app for your price"). Trip Pass (Rs 149, one group, 30 days) and Lifetime exist in code: **[confirm live]** before any post mentions them.

**Who we talk to, in order:**

| Segment                                  | Who                                                              | Moment of need                  | Lead feature                                       |
| ---------------------------------------- | ---------------------------------------------------------------- | ------------------------------- | -------------------------------------------------- |
| A. Groups                                | 18-35 friends, flatmates, couples, trip planners, wedding groups | Trip, dinner, rent, party       | Split, UPI settle, who owes whom                   |
| B. Self-trackers                         | Salaried 22-40, students                                         | Salary day, month end, tax      | SMS/statement import, voice, budgets               |
| C. Small business                        | Shop, clinic, workshop, agency owners with 3-50 staff            | Month end wages, GST, invoices  | Companies mode                                     |
| D. Diaspora and expats (UAE, UK, US, AU) | Flatmates, Indian friend groups abroad, remittance-minded        | Rent, Friendsgiving, trips home | Multi-currency groups, voice in Hindi/Tamil/Arabic |

**Market sequencing:** India carries 70-75% of effort all year. UAE gets a focused push Ramadan/Eid and summer. UK/US/AU get light, always-on diaspora and flatmate content plus Thanksgiving/Black Friday (Nov) and uni season (Sep-Oct, Feb). One English-language master account for IG and X; regional variants are handled through hashtags, geo-targeted boosts and creators, not extra handles, until Month 6 review.

### 1.2 Content pillars

| Pillar                                         | Share of posts | What it is                                                                                  | Feeds        |
| ---------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------- | ------------ |
| **P1. Split & Settle** (groups)                | 35%            | Relatable group-money moments, split maths, UPI hand-off demos, "who owes who"              | Segment A, D |
| **P2. Your Money, Calm** (personal)            | 25%            | Budgets, voice entry, receipts, SMS import, loans, month-end rituals. Education, not advice | Segment B    |
| **P3. Run the Business** (Companies)           | 25%            | Owner tips and feature demos: wages, advances, attendance, invoices, GST-season workflow    | Segment C    |
| **P4. Behind the Waves** (brand and community) | 15%            | Build-in-public, roadmap votes, UGC, polls, team notes, honest changelogs                   | Trust, all   |

Rule: every post maps to one pillar and one funnel goal (Reach, Trust, or Install). Target mix per month: 50% reach, 30% trust, 20% install-driving.

### 1.3 Brand voice rules

Purple, calm, simple. We sound like a friend who is good with money and never makes you feel bad about it.

1. **Short and plain.** One idea per post. Grade-6 reading level. No jargon without a one-line explanation.
2. **Warm, never preachy.** We joke about the situation ("the friend who forgot their wallet"), never about a person's poverty or debt.
3. **Show, then say.** Lead with a real screen, a real bill, a real moment. Product demos use real app UI or the films in `infra/art/videos/`.
4. **No fear selling.** No "you are losing money!" hooks, no shame about debt.
5. **Specific over vague.** "Rs 1,665 dinner, 3 people, Rs 555 each" beats "split bills easily" (this is the example already in the website hero).
6. **Inclusive language.** Indian English with light Hinglish where natural. Avoid heavy slang that dates fast. Translate for UAE/UK/US/AU posts (say "rent" not "baaki", unless the pun is explained).
7. **Never claim**: guaranteed savings, tax advice, investment advice, "bank-grade" security wording unless legal approves, or any number we have not measured.
8. **Accessibility basics.** Captions on every Reel (burned-in), alt text on every image, no text under 24 px on 1080 px frames, contrast on purple passes AA.
9. **Visuals.** Purple primary, generous whitespace, one accent colour per post, rounded cards, calm motion. Same hook-text style across Reels.

Words we use: split, settle, owe, tab, track, calm, together, "baaki" (Indian posts only). Words we avoid: "hack", "crush your budget", "financial freedom", "guaranteed", "passive income".

### 1.4 Tone: Instagram vs X

|              | Instagram                                                                       | X (Twitter)                                                                                   |
| ------------ | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Job          | Visual story, emotion, demos, saves and shares                                  | Wit, speed, conversation, trust, product updates                                              |
| Voice        | Warm, a little playful, story-led                                               | Dry, quick, self-aware, conversational                                                        |
| Length       | Hook in first 3 words/2 seconds; captions 60-150 words with a CTA               | One thought. Under 200 characters beats long. Threads for how-tos (5-8 posts)                 |
| Emoji        | 1-3, purposeful (purple heart ok)                                               | 0-1                                                                                           |
| Hashtags     | 3-5 at end or first comment                                                     | 0-2, only on trend moments                                                                    |
| Replies      | Reply to every comment first 2 hours                                            | Reply and quote-post daily; join India finance/startup/travel chatter, never hijack tragedies |
| Formats      | Reels, carousels (saves), Stories (polls, quizzes, stickers), Broadcast channel | Short posts, polls, threads, memes, build-in-public updates, quote-posts                      |
| Founder face | Occasional, in Reels and Stories                                                | Primary voice for build-in-public (owner decides, see section 11)                             |

### 1.5 Hashtag strategy

Principles: IG hashtags are discovery aids, not magic. Use 3-5 per post (1 brand, 1-2 topic, 1 community/season, 1 geo). X: 0-2. Never use banned or spammy tags. Review the set quarterly using IG Insights "reach from hashtags" **[real data needed]**.

| Bucket                  | Tags                                                                                                                  | Use                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Brand (always)          | #WavesApp #WhoOwesWho #SplitWithWaves                                                                                 | 1 on every post              |
| Series                  | #WhoOwesWhoWednesday #SplitMathMonday #MoneyMythFriday #BusinessOwnerTip                                              | Matching series only         |
| Groups topic            | #SplitTheBill #GroupTrip #Flatmates #TripPlanning #RoommateLife                                                       | P1                           |
| Personal topic          | #BudgetingTips #MoneyTracker #MonthlyBudget #SalaryDay #PersonalFinanceIndia                                          | P2 (use "tips" not "advice") |
| SMB topic               | #SmallBusinessIndia #GSTIndia #MSME #ShopOwner #PayrollIndia #BusinessOwnerTip                                        | P3                           |
| Season (rotate monthly) | See each month's block                                                                                                | Seasonal                     |
| Geo                     | #India #Bengaluru #Mumbai #Delhi #Goa; #DubaiLife #UAE; #LondonLife #UKStudents; #NYC #Austin; #Melbourne #SydneyLife | Boosts and location tags     |
| Community               | #CollegeLife #HostelLife #StartupIndia #IndianAbroad                                                                  | Segment-specific             |

X: use at most one tag, usually the event tag (#IPL2027, #Diwali, #Budget2027 [confirm]) and only when we add something useful.

---

## 2. Baseline weekly cadence

This is the default. Months below only note changes.

| Channel                         | Weekly output                                                                                                                                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Instagram feed**              | 4 posts: 3 Reels (1 product-film feature, 1 relatable/meme skit, 1 education or UGC) plus 1 carousel (save-bait) per week; a static quote/meme swaps in for 1 Reel in light weeks. Total target about 4 feed posts including Reels. |
| **Instagram Stories**           | Daily, 3-5 frames: poll/quiz/slider, behind-the-scenes, re-share of UGC, one link-sticker CTA per week.                                                                                                                             |
| **Instagram Broadcast Channel** | 1-2 updates a week (changelog, polls). Start Month 2.                                                                                                                                                                               |
| **X**                           | 1-2 posts a day (7-12/week): 1 daily short post, 1 weekly thread, 1 weekly poll, 2-3 replies/quote-posts a day.                                                                                                                     |

Series calendar (fixed weekly slots):

| Day | Series                                         | Channel                      |
| --- | ---------------------------------------------- | ---------------------------- |
| Mon | Split-math meme / SplitMath Monday             | IG static or Reel, X         |
| Tue | Business-owner tip (BOT)                       | IG carousel, X thread        |
| Wed | Who Owes Who Wednesday                         | IG Reel + Story poll, X poll |
| Thu | Feature-of-the-Week Reel (from existing films) | IG Reel, X video             |
| Fri | Money Myth vs Fact                             | IG carousel, X post          |
| Sat | UGC / community / meme dump                    | IG Stories, X                |
| Sun | Light: Stories only, X founder note            | IG Stories, X                |

---

## 3. Recurring series formats

| Series                                  | Format                        | Pillar   | Concept                                                                                                  | Sample hook                                                                                       | Source / production                                                       |
| --------------------------------------- | ----------------------------- | -------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Who Owes Who Wednesday**              | Reel 15-25 s plus poll        | P1       | A real-feeling scenario. Audience votes who owes what. Reveal answer using Waves split.                  | "5 friends. 1 villa. 2 left early. Who pays what?"                                                | Skit plus screen recording of group split                                 |
| **Split-math memes (SplitMath Monday)** | Static or 8 s Reel            | P1       | The maths of awkward splits: the friend who only had a salad, the "I'll Gpay you later" that never comes | "Rs 4,200 bill. 6 people. 1 person ordered water."                                                | Template in Canva. 3 per month reused                                     |
| **Money Myth vs Fact**                  | Carousel (5 slides) or X post | P2/P1    | Myth about group money or personal tracking, then the plain fact. Never about tax law or investments     | "Myth: tracking every rupee is exhausting. Fact: say it out loud, Waves writes it." (voice entry) | Text plus UI crops                                                        |
| **Business-Owner Tip (BOT)**            | Carousel and X thread         | P3       | One practical tip for small owners: wages day, advances log, estimate follow-up. Educational, not advice | "Advance given in cash? Write it the same day. Here is the 10-second way."                        | Companies films (`companies-wages.mp4`, `companies-bills.mp4`)            |
| **Feature of the Week**                 | Reel 15-30 s                  | P1/P2/P3 | One feature, one benefit, one screen. Cycle through 18 existing films (table below)                      | "Receipts pile up? Point. Scan. Done."                                                            | Existing `infra/art/videos/` films, re-cut with captions, hook text, 9:16 |
| **Settle Up Stories**                   | UGC Story re-share            | P4       | Real users share a split moment (with permission). We never fabricate                                    | "Show us your trip tab (hide names)."                                                             | Consent log (section 9)                                                   |
| **Build in Public (Sunday note)**       | X post / thread               | P4       | What shipped, what broke, what is next. Honest                                                           | "This week: leave policies in Companies. Next: ..."                                               | Changelog                                                                 |
| **Poll of the Week**                    | IG Story poll, X poll         | P4       | Data for us and engagement                                                                               | "Who always forgets to pay back? A) Me B) Never me"                                               | Monthly bank of 8                                                         |

**Feature-of-the-Week film library** (existing files in `infra/art/videos/`; rotate in this order, repeat with new hooks after week 18):

| #   | File                                                      | Pillar | Hook idea                                     |
| --- | --------------------------------------------------------- | ------ | --------------------------------------------- |
| 1   | `personal-hero.mp4`                                       | P2     | "Your money, kept just for you."              |
| 2   | `personal-voice.mp4`                                      | P2     | "Just say it. Waves does the rest."           |
| 3   | `personal-receipt.mp4`                                    | P2     | "Stop keeping receipts in your wallet."       |
| 4   | `personal-sms.mp4`                                        | P2     | "Bank SMS to expenses, without typing."       |
| 5   | `personal-statement.mp4`                                  | P2     | "Upload the statement. See the month."        |
| 6   | `personal-budgets.mp4`                                    | P2     | "A cap for the month. Gentle nudges."         |
| 7   | `personal-loans.mp4`                                      | P2     | "Who owes whom, with a running balance."      |
| 8   | `personal-recurring.mp4`                                  | P2     | "Rent, gym, insurance. Bills that come back." |
| 9   | `personal-spending.mp4`                                   | P2     | "See where the month went."                   |
| 10  | `companies-hero.mp4`                                      | P3     | "Run your team's money like a chat."          |
| 11  | `companies-attendance.mp4`                                | P3     | "Mark the team's day in a tap."               |
| 12  | `companies-wages.mp4`                                     | P3     | "From attendance to wages, in one run."       |
| 13  | `companies-tasks.mp4`                                     | P3     | "Give the work. See it get done."             |
| 14  | `companies-bills.mp4`                                     | P3     | "Add with a photo. Approve in a tap."         |
| 15  | `companies-invoice.mp4`                                   | P3     | "Send an estimate. Collect with UPI."         |
| 16  | `companies-approvals.mp4` / `companies-approval-flow.mp4` | P3     | "Approve in a tap."                           |
| 17  | `companies-complaints.mp4`                                | P3     | "Complaints, tracked to done."                |
| 18  | `companies-inquiry.mp4`                                   | P3     | "Never lose an inquiry."                      |

Group-split content (P1) has no dedicated film in the folder. **Production gap:** make 3 short films for P1 (split a dinner with UPI settle, offline trip splitting, group balances). The website already animates "Dinner Rs 1,665, 3 ways, Rs 555 each" and offline splitting; reuse those as storyboards.

**UGC prompts and challenges (bank):**

| Name              | Prompt                                                                        | Mechanic                      | Compliance                                  |
| ----------------- | ----------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------- |
| #TabOfTheTrip     | "Screenshot your trip split (hide names) and tell us the funniest line item." | Story sticker, weekly feature | Written consent to reshare; blur names      |
| #SettledIt        | "Show the moment you finally got paid back."                                  | Reel remix                    | No payment screenshots with account numbers |
| #FriendWhoForgets | Meme template: describe the friend who always says "I'll pay later."          | Duet/remix                    | Keep friendly, no real names                |
| #MonthEndMood     | Salary-day versus 28th-of-month memes                                         | Challenge                     | Keep light; no shaming of struggle          |
| #ShopTalk         | Owners share one small-business habit that saves time                         | Tag-a-owner                   | Not financial advice; no claimed results    |
| #NoMoreChits      | Owners show their old paper wage chits versus today                           | Before/after                  | Owner consent, blur staff names             |

---

## 4. Month-by-month calendar

How to read each month: Theme, Campaigns, Cadence change, Key dates, Post ideas (at least 8, with format and hook), CTA, KPI. Post-idea numbering restarts each month. "IG" = Instagram, "X" = X. All sample captions are drafts for copy review.

Common CTAs (use exactly these so UTM and link-in-bio stay clean): **Install** ("Get Waves free", links to app store page), **Try** ("Start a group in 30 seconds"), **Pro** ("See Pro, Rs 79/month or Rs 699/year" for India only), **Team** ("Set up your company in Waves").

Seasonal tentpoles (the four biggest pushes of the year):

1. **Year-end trips and Goa season** (Dec 2026 to Jan 2027)
2. **Financial-year end, Holi and Ramadan/Eid** (Feb to Mar 2027)
3. **Monsoon trips, ITR, Raksha Bandhan and back-to-college** (Jun to Aug 2027)
4. **Diwali, bonus and wage season, then Thanksgiving/Black Friday** (Oct to Nov 2027)

---

### SEASON 1: Winter holidays and Goa season (Dec 2026 to Feb 2027)

#### December 2026: "Trip Season"

| Item          | Plan                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Theme**     | Year-end trips, parties and gifts. The tab nobody wants to open.                                                                                                                                                                                                                                                                                       |
| **Key dates** | Dec 2 UAE National Day; Dec 15 advance tax instalment [confirm date]; Christmas Dec 25; NYE Dec 31; Goa, Manali, Kerala peak travel; IPL 2027 auction chatter (late Dec) [confirm]; GCC and US/UK holiday gatherings                                                                                                                                   |
| **Campaigns** | 1) **#TabOfTheTrip** launch: Goa/Manali/Kerala trip split content and UGC. 2) **Secret Santa and gift pools** (group pot, who chipped in). 3) **Year-end money reset** (calm, non-preachy): "How did your year add up?" for self-trackers, no stats claimed. 4) **Company year-end**: Diwali is past; owners prep Dec wages and advances (BOT thread). |
| **Cadence**   | Baseline. Add 2 extra Stories/day Dec 24-Jan 1 (trip-live). X: 2 posts/day. Pause product-hard-sell on Dec 25 and Dec 31 daytime (festival sensitivity); post warm greetings only.                                                                                                                                                                     |
| **CTA**       | Try (start a trip group). Pro CTA only at Dec 28+ ("New year, new tracker").                                                                                                                                                                                                                                                                           |
| **KPI**       | New groups created per installed user [real data needed]; Reel shares; link-in-bio clicks via UTM `2026-12_trip`                                                                                                                                                                                                                                       |

| #   | Platform | Format       | Post idea                                                                                                                                   | Sample caption / hook                                                                 |
| --- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1   | IG       | Reel         | Skit: Goa villa, 6 friends, 2 left early. Split by nights stayed.                                                                           | "6 friends. 1 villa. 2 left early. Who pays what? Waves splits by nights, not drama." |
| 2   | IG       | Carousel     | "Goa trip checklist: before you go, set up the tab" (5 slides: group, currency, split type, UPI, offline)                                   | "Set up the tab before the first beach beer. Swipe. Save."                            |
| 3   | IG       | Reel (film)  | Feature of the week: `personal-voice.mp4` as "Say it on the scooter"                                                                        | "Hands on the handlebars? Just say it. Waves adds it."                                |
| 4   | X        | Poll         | "Trip friend type? A) Pays everything B) Settles instantly C) 'Will send later' D) Mysteriously offline"                                    | "Be honest. We will not tell the group."                                              |
| 5   | IG       | Static meme  | Split-math: "Rs 8,400 villa, 6 people = Rs 1,400. One of them: 'but I slept on the sofa.'"                                                  | "The sofa discount: a legal debate."                                                  |
| 6   | X        | Thread (6)   | "How to split a trip with no awkwardness: a 6-step thread" (set group, add currency, pick equal/shares, log as you go, settle once, export) | "Trips end. Group chats about money shouldn't. A thread."                             |
| 7   | IG       | Carousel     | Secret Santa/gift pot: "Chip in without the chasing"                                                                                        | "Gift pool for Amma's birthday? One tab. Everyone sees."                              |
| 8   | IG       | Story series | #TabOfTheTrip sticker: "Show us your funniest line item"                                                                                    | "Chai Rs 20. Parasailing Rs 1,500. Same tab. 😄"                                      |
| 9   | X        | Single post  | Offline: "Mountain homestay, no signal. Waves keeps splitting. Syncs when you're back."                                                     | "No signal? Keep splitting."                                                          |
| 10  | IG       | Reel         | Year-end quiet: "5 minutes to set up January's budget" (screen demo of `personal-budgets.mp4`)                                              | "Not a resolution. Just a cap. Set it once."                                          |
| 11  | IG       | Static       | Christmas/NYE greeting, purple minimal, no sales                                                                                            | "Wishing you a warm, uncomplicated year-end. - Team Waves"                            |

#### January 2027: "Fresh Tab"

| Item          | Plan                                                                                                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | New year, new habits. Gentle money rituals and Pongal/Sankranti/Republic Day warmth.                                                                                                                                                                                      |
| **Key dates** | Jan 1; Lohri Jan 13, Pongal/Makar Sankranti Jan 14-15 [confirm date]; Republic Day Jan 26; US MLK weekend Jan 18 [confirm]; Tax-saving season starts for salaried India (proof submissions to employers Jan-Feb); Budget 2027 on Feb 1 (typically) [confirm date]         |
| **Campaigns** | 1) **#FreshTab**: "Close last year's tab" (settle old balances, loans). 2) **Salary-day ritual**: 30-day budget challenge (self-set, no money claims). 3) **Flatmate reset**: new year, new rent split (UK/US/AU/UAE focus). 4) **Owner tip series launch** (BOT weekly). |
| **Cadence**   | Baseline; add Broadcast Channel launch late Jan. Increase X to 2/day during Budget week.                                                                                                                                                                                  |
| **CTA**       | Try (loans/settle up), Pro for budgets; Team in BOT posts                                                                                                                                                                                                                 |
| **KPI**       | Day-7 retention for Jan cohort [real data needed]; Pro trial starts; BOT thread impressions                                                                                                                                                                               |

| #   | Platform | Format      | Post idea                                                                                                | Sample caption / hook                                                 |
| --- | -------- | ----------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | IG       | Reel        | "Close last year's tab": settle old balances (UPI hand-off)                                              | "That Rs 500 from March? Today's the day. Settle with UPI."           |
| 2   | IG       | Carousel    | "A 30-day budget challenge, no stress" (day 1, 7, 15, 30 prompts)                                        | "Pick one category. Set a cap. Check weekly. That's it."              |
| 3   | X        | Thread      | BOT Launch: "5 things owners should log daily" (attendance, advances, vendor bills, tasks, client calls) | "Small businesses run on memory. Let's move some of it to the phone." |
| 4   | IG       | Reel (film) | `personal-loans.mp4`: "Who owes whom, with a running balance"                                            | "Lent Rs 2,000 to a cousin in 2025? Write it down. Kindly."           |
| 5   | IG       | Static meme | Split-math: "New Year resolution: split bills immediately. By Jan 5: 'bro send you later.'"              | "Resolution check-in."                                                |
| 6   | X        | Poll        | "Pongal/Sankranti plans: A) Home B) Trip C) Work D) Sleep"                                               | "Whichever you pick, someone owes someone dinner."                    |
| 7   | IG       | Reel        | Republic Day: "Equal share, every share counts" (values-based, no politics)                              | "Equal shares. That's the whole idea." (keep neutral; legal review)   |
| 8   | IG       | Story       | Q&A sticker: "Ask us anything about splitting"                                                           | "We answer every one."                                                |
| 9   | X        | Single      | Product update: voice entry in Tamil/Hindi/Arabic/Hinglish. Add a real clip                              | "Say it your way. Waves understands Hinglish too."                    |
| 10  | IG       | Carousel    | Flatmates: "The rent split that avoids fights" (equal vs by room size)                                   | "Bigger room, bigger share. Fair math."                               |
| 11  | IG       | Reel        | `companies-attendance.mp4` + BOT: "Mark the team's day in a tap"                                         | "Muster register or phone? Tap."                                      |

#### February 2027: "Money Is Love (and a Shared Dinner)"

| Item          | Plan                                                                                                                                                                                                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | Couples, friends, family: shared money without friction. Early tax and budget content. Ramadan begins around Feb 8 [confirm date] so UAE content shifts.                                                                                                                                                                                          |
| **Key dates** | Feb 1 Union Budget [confirm date]; Valentine's Feb 14; Maha Shivaratri Feb 17 [confirm]; Ramadan ~Feb 8 to ~Mar 9 [confirm date]; Super Bowl (US) Feb 14 [confirm]; UK uni second semester; IPL schedule release; Tax proofs deadline season in India                                                                                             |
| **Campaigns** | 1) **Couples tab**: shared expenses without the fight (humour, inclusive of all couples). 2) **Budget reaction day**: explain Waves, never interpret tax law. 3) **Ramadan prep (UAE and diaspora)**: iftar groups, shared groceries, Arabic voice entry. 4) **Owner tip: tax-proof paperwork**: invoices and bills in one place (no tax advice). |
| **Cadence**   | Baseline. UAE: add 3 posts/week targeted to UAE audiences from Feb 5 (boosted, see section 6).                                                                                                                                                                                                                                                    |
| **CTA**       | Try (couples/friends tab), Install for UAE posts, Team for BOT                                                                                                                                                                                                                                                                                    |
| **KPI**       | UAE installs (UTM `2027-02_uae-ramadan`) [real data needed]; saves per carousel; follower growth in UAE share                                                                                                                                                                                                                                     |

| #   | Platform | Format      | Post idea                                                                                               | Sample caption / hook                                                     |
| --- | -------- | ----------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | IG       | Reel        | Couple skit: "Who paid for dinner last time?" Waves has the answer                                      | "Love is patient. The tab is also patient. Waves remembers."              |
| 2   | IG       | Carousel    | "Shared money with a partner: 5 conversations that help" (approach, not advice)                         | "You don't need a spreadsheet. You need a shared tab."                    |
| 3   | X        | Single      | Budget day: "No take on the Budget. But if your 'month-end' needs a tracker, we're here."               | Keep neutral; avoid commentary on policy                                  |
| 4   | IG       | Reel (film) | `personal-receipt.mp4` as "Dinner receipt, 3 seconds"                                                   | "Point. Scan. Done."                                                      |
| 5   | IG       | Static      | Valentine meme: "Splitting the bill on a first date: a short film" (kind, not shaming)                  | "Both are right. Waves does the math."                                    |
| 6   | X        | Thread      | BOT: "Month-end paperwork checklist for owners: bills, invoices, wages, advances"                       | "Keep everything in one place before the CA calls."                       |
| 7   | IG       | Reel        | Ramadan: "Iftar for 12? One tab, many dates." (UAE settings, sensitive tone, no daytime eating visuals) | "Share the table. Share the tab."                                         |
| 8   | IG       | Carousel    | Arabic voice entry (UAE): "Say it in Arabic, add it in a second"                                        | Native-speaker translated copy                                            |
| 9   | IG       | Story       | Poll: "Do you track money with your partner? Yes/No/It's complicated"                                   | "No judgement."                                                           |
| 10  | X        | Poll        | "Who pays on a date? A) Me B) Them C) Split D) Whoever invited"                                         | Use inclusive language                                                    |
| 11  | IG       | Reel        | `companies-invoice.mp4`: "Send an estimate. Collect with UPI."                                          | "Quote today. Paid by Friday." (no result claims; say "Collect with UPI") |

---

### SEASON 2: Financial year end, Holi, Ramadan/Eid and IPL (Mar to May 2027)

#### March 2027: "Year-End for Owners, Colour for Everyone" (TENTPOLE 2)

| Item          | Plan                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | FY end Mar 31 for India SMBs; Holi; Eid al-Fitr; IPL begins.                                                                                                                                                                                                                                                                                                                                        |
| **Key dates** | Advance tax Mar 15 [confirm date]; Holi Mar 22 [confirm date]; Eid al-Fitr ~Mar 9-10 [confirm date]; Good Friday/Easter Mar 26-28 [confirm]; IPL 2027 starts late Mar [confirm]; FY end Mar 31; UK tax year ends Apr 5 (UK content prep); UK/US spring break; Ugadi/Gudi Padwa early Apr [confirm]                                                                                                  |
| **Campaigns** | 1) **FY-End Clean-Up for Owners**: 31 Mar countdown: paperwork, pending dues, estimates, vendor bills (BOT countdown, 10 days). 2) **Holi Gathering Tab**: group pot for party, colours, snacks. 3) **Eid Gift/Eidi pool** and family-gathering split (UAE and India; respectful tone). 4) **IPL Match-Night Tab**: friends' watch parties (snacks, pizza, bets-free; strictly no betting content). |
| **Cadence**   | Peak month for P3. IG: 5 feed posts/week for Mar 20-31. X: 2/day. Add live Story Q&A with CA creator (see section 7).                                                                                                                                                                                                                                                                               |
| **CTA**       | Team (set up your company before 31 Mar); Try for Holi/IPL tabs                                                                                                                                                                                                                                                                                                                                     |
| **KPI**       | Company workspaces created (UTM `2027-03_fy-end`) [real data needed]; BOT carousel saves; CA collaborator referral clicks                                                                                                                                                                                                                                                                           |

| #   | Platform | Format         | Post idea                                                                                    | Sample caption / hook                                    |
| --- | -------- | -------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1   | IG       | Carousel       | "FY end in 10 days: owner checklist" (bills, invoices, pending dues, wages, advances, files) | "31 March is not the day to find that missing bill."     |
| 2   | X        | Thread (8)     | "Countdown to 31 March: one task a day" (10-day thread, post daily from Mar 21)              | "Day 1: Collect every pending vendor bill."              |
| 3   | IG       | Reel (film)    | `companies-bills.mp4`: "Add with a photo. Approve in a tap."                                 | "Bills in a drawer? Photo it. Done."                     |
| 4   | IG       | Reel           | Holi skit: "Colours wash off. The tab doesn't." Group pot demo                               | "Holi party for 15. Split the colours, snacks, thandai." |
| 5   | IG       | Reel           | IPL watch-party: "Pizza for 8, 4 overs, 0 payers"                                            | "Match night. Tab ready." (no betting references)        |
| 6   | X        | Single         | IPL meme: "Chasing the run rate. Chasing friends for Rs 400 too."                            | Light; avoid team rivalry fights                         |
| 7   | IG       | Static         | Eid Mubarak greeting (calm, purple)                                                          | "Eid Mubarak from all of us at Waves." No sales copy     |
| 8   | IG       | Carousel       | Eidi/gift pool and family dinner split                                                       | "The cousins' gift tab, sorted."                         |
| 9   | IG       | Reel (film)    | `companies-wages.mp4`: "From attendance to wages, in one run"                                | "Last day of the FY: wages, advances, done."             |
| 10  | IG       | Live/Story Q&A | "Ask a CA anything (non-advice)": paperwork basics                                           | Disclaimer: "for information, not advice"                |
| 11  | X        | Poll           | "How do you keep wage records? A) Notebook B) Excel C) App D) Memory"                        | "No wrong answers, only habits."                         |
| 12  | IG       | Carousel       | UK/US/AU: Spring break group split for diaspora and students                                 | "Cancun, Cornwall or Cairns: same tab."                  |

#### April 2027: "New Financial Year, New Habits"

| Item          | Plan                                                                                                                                                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | Fresh FY, Ugadi/Gudi Padwa/Baisakhi/Vishu/Tamil New Year, summer plans, tax-year transitions.                                                                                                                                                                                           |
| **Key dates** | Apr 1 new FY (India); Ugadi/Gudi Padwa ~Apr 7 [confirm]; Baisakhi Apr 14; Vishu, Puthandu (Tamil New Year) ~Apr 14 [confirm]; Easter; Apr 5 UK tax-year end; Apr 15 US Tax Day; IPL in full swing; exam season in colleges                                                              |
| **Campaigns** | 1) **New-Year-New-Books** (owners): set up FY27-28: clients, vendors, budgets. 2) **Regional New Year greetings**: Ugadi, Vishu, Puthandu, Baisakhi (translated, culturally checked). 3) **Summer trip planning** starts (hill stations, Europe, UAE). 4) **IPL Fridays**: weekly Poll. |
| **Cadence**   | Baseline. Dip slightly (3 Reels) in exam weeks; keep X steady.                                                                                                                                                                                                                          |
| **CTA**       | Team (new FY set-up), Try (summer group)                                                                                                                                                                                                                                                |
| **KPI**       | New group creation rate; Company trial-to-active [real data needed]; engagement on regional greetings                                                                                                                                                                                   |

| #   | Platform | Format      | Post idea                                                                                                | Sample caption / hook                             |
| --- | -------- | ----------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1   | IG       | Reel        | "April 1: set up your business in 5 minutes" (company hero film)                                         | "New year. Clean books. Start with your team."    |
| 2   | IG       | Static x4   | Regional greetings (Ugadi, Vishu, Puthandu, Baisakhi) with native-language captions                      | Local-language reviewer needed                    |
| 3   | X        | Thread      | BOT: "Clients and vendors: build your list once" (Clients, Vendors in Companies)                         | "A tidy contact book saves a month of calls."     |
| 4   | IG       | Carousel    | "Summer trip planning: who books what" (assign bookings, split)                                          | "Flights by Ravi, villa by Asha, drinks by luck." |
| 5   | IG       | Reel (film) | `personal-sms.mp4`                                                                                       | "Your bank SMS, now your expense list."           |
| 6   | X        | Poll        | "IPL: batting first or chasing, but who pays for the snacks?"                                            | Light                                             |
| 7   | IG       | Meme        | "Exam week me: 'I'll split later.' Also me: owes Rs 1,200."                                              | Student-friendly, kind                            |
| 8   | IG       | Reel        | `companies-tasks.mp4`: "Give the work. See it get done."                                                 | "Task given, task seen."                          |
| 9   | X        | Single      | UK/US note: "Tax year ends soon. If your flat's bills are messy, Waves keeps them tidy. Not tax advice." | Disclaimer                                        |
| 10  | IG       | Story       | "Poll: summer destination?" with option stickers                                                         | "We'll make a tab for the winner."                |
| 11  | IG       | Carousel    | Myth vs Fact: "Myth: only big groups need a split app. Fact: two flatmates need one the most."           | Avoid stat claims                                 |

#### May 2027: "Summer Is a Group Chat"

| Item          | Plan                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Theme**     | Summer vacations, weddings, IPL final, Eid al-Adha, UAE summer prep.                                                                                                                                                                                                                       |
| **Key dates** | May 1 Labour Day; Eid al-Adha ~May 16-17 [confirm date]; IPL final late May [confirm]; wedding season (India) in pockets; UK May bank holidays; US Memorial Day May 31; AU end-of-FY prep (June 30); Mother's Day (US/IN) May 9 [confirm]                                                  |
| **Campaigns** | 1) **Wedding Tab**: bachelorette/bachelor, family function costs, vendor splits. 2) **Summer Trip Planner**: hill stations, Europe, UAE. 3) **Eid al-Adha**: family and charity-adjacent pooling (sensitive; no donations promoted). 4) **Mother's Day**: simple greeting and family pool. |
| **Cadence**   | Baseline. Wedding content peaks (UGC prompt).                                                                                                                                                                                                                                              |
| **CTA**       | Try (wedding/summer groups); Pro for receipt scanning on trips                                                                                                                                                                                                                             |
| **KPI**       | Groups with 5+ members [real data needed]; Reel completion rate; UGC submissions count                                                                                                                                                                                                     |

| #   | Platform | Format      | Post idea                                                                                  | Sample caption / hook                                                |
| --- | -------- | ----------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| 1   | IG       | Reel        | "Wedding week tab: haldi, mehendi, sangeet, travel"                                        | "Ten events. Twenty cousins. One tab."                               |
| 2   | IG       | Carousel    | "Bachelorette/bachelor trip: split with no awkward DMs"                                    | "No one wants to chase. Let the tab do it."                          |
| 3   | X        | Thread      | "How we'd split a wedding among 4 families" (concept, no real data)                        | "Fair is a split type."                                              |
| 4   | IG       | Reel (film) | `personal-recurring.mp4`                                                                   | "Gym, rent, insurance: set once, forget."                            |
| 5   | IG       | Static      | Eid al-Adha greeting                                                                       | Calm, respectful                                                     |
| 6   | X        | Poll        | "Summer: A) Hills B) Beach C) Abroad D) AC at home"                                        | Fun                                                                  |
| 7   | IG       | Reel        | UAE: "Summer in the UAE: staycation or flight home? One tab for both."                     | UAE-targeted                                                         |
| 8   | IG       | Carousel    | Receipt scanning on trips: "20 free scans a month; Pro has 300" (accurate to `plans.ts`)   | "Free: 20 scans/month. Pro: 300." **[confirm figures at post time]** |
| 9   | IG       | Story       | UGC: "#TabOfTheTrip, summer edition"                                                       | Re-share with consent                                                |
| 10  | X        | Single      | IPL finals: "Final night: whoever calls the winner buys the pizza. Waves keeps the score." | Not betting; confirm tone                                            |
| 11  | IG       | Reel        | `companies-complaints.mp4` for service businesses                                          | "Complaints logged, tracked, closed."                                |

---

### SEASON 3: Monsoon, tax, Raksha Bandhan and campus (Jun to Aug 2027) (TENTPOLE 3)

#### June 2027: "Monsoon Escapes"

| Item          | Plan                                                                                                                                                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | Monsoon trips (Lonavala, Coorg, Munnar, Meghalaya), AU end-of-FY, UAE summer, Father's Day.                                                                                                                                                                                                 |
| **Key dates** | Monsoon onset (Kerala ~Jun 1) [confirm]; Advance tax Jun 15 [confirm]; Father's Day Jun 20 [confirm]; AU FY ends Jun 30; International Yoga Day Jun 21 (skip); UK festival season starts (Glastonbury [confirm if running]); Muharram/Ashura ~Jun 16-ish [confirm] (no promotional content) |
| **Campaigns** | 1) **Monsoon Tab**: rainy-day road trips, rented cars, fuel split. 2) **Festival Season (UK/EU)**: camping group split. 3) **AU End of Financial Year**: light, student/flatmate angle, no advice. 4) **Father's Day**: gift pool.                                                          |
| **Cadence**   | Baseline. Reduce hard sells; more travel stories.                                                                                                                                                                                                                                           |
| **CTA**       | Try; UGC prompts                                                                                                                                                                                                                                                                            |
| **KPI**       | Trip groups created; Story poll responses; UK/AU follower growth [real data needed]                                                                                                                                                                                                         |

| #   | Platform | Format      | Post idea                                                                          | Sample caption / hook                                      |
| --- | -------- | ----------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | IG       | Reel        | "Monsoon road trip: who pays for fuel, tolls, chai?"                               | "Tolls, tea, tyre puncture. One tab."                      |
| 2   | IG       | Carousel    | "Rainy-day trip checklist: money edition" (offline mode, cash vs UPI, split types) | "No network in the ghat? Keep splitting."                  |
| 3   | X        | Single      | "Offline mode: because Western Ghats don't care about your signal."                | Short                                                      |
| 4   | IG       | Reel (film) | `personal-budgets.mp4`                                                             | "Plan the trip budget before the trip."                    |
| 5   | IG       | Static meme | "'I'll pay for fuel,' said no one after the first toll."                           | Light                                                      |
| 6   | X        | Thread      | "Festival camping split guide (UK)"                                                | UK English                                                 |
| 7   | IG       | Carousel    | Father's Day: "Dad's gift pool, kids chip in"                                      | Respect                                                    |
| 8   | IG       | Reel        | UAE summer: "Heading home for summer? Split the family trip"                       | UAE                                                        |
| 9   | IG       | Story       | "Rain or shine: poll on trip type"                                                 | Engagement                                                 |
| 10  | X        | Poll        | "Monsoon food: A) Chai-pakoda B) Maggi C) Corn D) All"                             | Light                                                      |
| 11  | IG       | Reel        | `companies-attendance.mp4` (rainy day absences handled calmly)                     | "Rain day? Mark it, move on." Tone: no pressure on workers |

#### July 2027: "ITR, Salary and Settling In"

| Item          | Plan                                                                                                                                                                                                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | ITR filing season (India), Q1 results, back-to-uni prep in UK/AU/US, flatmate hunting.                                                                                                                                                                                                                            |
| **Key dates** | Jul 31 ITR deadline (non-audit individuals) [confirm date]; GST returns monthly (GSTR-1 by 11th, GSTR-3B by 20th) [confirm]; Jul 4 US Independence Day; UAE summer travel peak; AU Semester 2 starts; Guru Purnima Jul ~23 [confirm]; Amazon Prime Day-type sales [confirm]                                       |
| **Campaigns** | 1) **ITR Week: Keep Your Papers Together** (not tax advice; organise statements, receipts, rent proofs, bills). 2) **Salary-Day Rituals**: 3-step monthly ritual. 3) **Flatmate Season (UK/AU/US)**: moving in, utilities, internet. 4) **GST Monthly Reminder BOT**: owners keep bills organised before returns. |
| **Cadence**   | Baseline. X 2/day in the last week of July.                                                                                                                                                                                                                                                                       |
| **CTA**       | Pro (statement import, receipts, export); Try (flatmate groups)                                                                                                                                                                                                                                                   |
| **KPI**       | Pro trial starts; statement import usage [real data needed]; flatmate groups created                                                                                                                                                                                                                              |

| #   | Platform | Format      | Post idea                                                                                                  | Sample caption / hook                                      |
| --- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | IG       | Carousel    | "ITR season: gather your papers in 10 minutes" (statements, rent receipts, loan interest, donations)       | "Not tax advice. Just tidy files. Ask your CA for filing." |
| 2   | IG       | Reel (film) | `personal-statement.mp4`                                                                                   | "Upload the statement. See the month."                     |
| 3   | X        | Thread      | "ITR checklist of papers (not rules)"                                                                      | "We organise. Your CA decides."                            |
| 4   | IG       | Reel        | Salary-day ritual: "Salary came. Do these 3 things" (pay rent share, set caps, settle friends)             | "Three taps, then enjoy the month."                        |
| 5   | IG       | Meme        | "Salary credited. 3 seconds later: EMI, rent, Swiggy."                                                     | Relatable                                                  |
| 6   | IG       | Carousel    | UK/US/AU: "Flatmates: who owns the internet bill?"                                                         | Local English                                              |
| 7   | X        | Single      | GST BOT: "Bills in a folder or on the phone? Filing day is easier when everything's already in one place." | Not advice                                                 |
| 8   | IG       | Reel        | Export: "Share the whole month as a file"                                                                  | "Export, one tap."                                         |
| 9   | X        | Poll        | "When do you file? A) Early B) Mid-July C) 31st D) Extension"                                              | Light                                                      |
| 10  | IG       | Story       | "Salary day tracker poll"                                                                                  | Engagement                                                 |
| 11  | IG       | Reel (film) | `companies-bills.mp4` for GST month                                                                        | "Bills approved, bills filed."                             |

#### August 2027: "Rakhi, Freedom and Freshers"

| Item          | Plan                                                                                                                                                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | Raksha Bandhan, Independence Day, Janmashtami, back-to-college, freshers, hostel life.                                                                                                                                                                                  |
| **Key dates** | Raksha Bandhan ~Aug 19-ish [confirm date]; Independence Day Aug 15; Janmashtami ~Aug 25-ish [confirm]; college reopening; UK A-level results mid-Aug (freshers prep); US college move-ins; Onam preview late Aug/Sept [confirm]; Ganesh Chaturthi Sep 4-ish [confirm]   |
| **Campaigns** | 1) **Siblings' Tab** (Rakhi): gift pools among siblings and cousins. 2) **Hostel/Back-to-College**: campus groups, mess bills, outings (community plays section 8). 3) **Freshers' Flatmate Guide** (UK/AU/US). 4) **Independence Day**: neutral greeting, no politics. |
| **Cadence**   | Baseline plus campus Story takeovers.                                                                                                                                                                                                                                   |
| **CTA**       | Install (campus codes if referral exists **[confirm]**); Try                                                                                                                                                                                                            |
| **KPI**       | New installs from campus UTM `2027-08_campus` [real data needed]; creator referral clicks; group creation by new cohort                                                                                                                                                 |

| #   | Platform | Format      | Post idea                                                      | Sample caption / hook                                |
| --- | -------- | ----------- | -------------------------------------------------------------- | ---------------------------------------------------- |
| 1   | IG       | Reel        | Rakhi gift pool: "Brothers and sisters, one tab for the gifts" | "Rakhi gift for 4 siblings? Chip in, no drama."      |
| 2   | IG       | Static      | Raksha Bandhan greeting                                        | Warm; no sales                                       |
| 3   | IG       | Reel        | Hostel skit: "Mess bill, Maggi, and who owes whom"             | "Hostel economy in one tab."                         |
| 4   | IG       | Carousel    | "Freshers' money guide (not advice): tracking basics"          | "Week 1: set up. Week 2: stay calm."                 |
| 5   | X        | Thread      | "Moving in with flatmates: 7 money talks to have on day one"   | "Say it early. Save the friendship."                 |
| 6   | X        | Poll        | "Hostel: who always has the last Maggi packet?"                | Fun                                                  |
| 7   | IG       | Reel (film) | `personal-spending.mp4`                                        | "See where the month went (and where Swiggy lives)." |
| 8   | IG       | Greeting    | Independence Day post                                          | Neutral                                              |
| 9   | IG       | Reel        | Student voice entry demo                                       | "Said it. Added it."                                 |
| 10  | IG       | Story       | UGC "#HostelEconomy"                                           | Consent                                              |
| 11  | IG       | Carousel    | UK/US/AU: "Freshers' flat: shared essentials list and split"   | Local English                                        |
| 12  | X        | Single      | Janmashtami greeting (calm)                                    | No selling                                           |

---

### SEASON 4: Festive, wages and gratitude (Sep to Nov 2027) (TENTPOLE 4)

#### September 2027: "Onam, Ganesh and Business Quarter-End"

| Item          | Plan                                                                                                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | Onam, Ganesh Chaturthi, Navratri prep, Q2 end for owners, UK/US university start.                                                                                                                                                            |
| **Key dates** | Ganesh Chaturthi ~Sep 4 [confirm]; Onam (Thiruvonam) ~Sep 11-ish [confirm]; Advance tax Sep 15 [confirm]; Q2 end Sep 30; Navratri early Oct [confirm]; UK/US/AU freshers; Teacher's Day Sep 5                                                |
| **Campaigns** | 1) **Onam Sadya Tab**: community gatherings and sadya splits. 2) **Ganesh Pandal Pool**: society/community contributions (accountability; transparency). 3) **Owners' Quarter Close**: Q2 BOT series. 4) **Freshers' Settle-in** (UK/US/AU). |
| **Cadence**   | Baseline. Regional greetings in local language.                                                                                                                                                                                              |
| **CTA**       | Try (community pool); Team (Q2 close)                                                                                                                                                                                                        |
| **KPI**       | Community-pool group sizes [real data needed]; BOT thread engagement                                                                                                                                                                         |

| #   | Platform | Format      | Post idea                                                                         | Sample caption / hook                             |
| --- | -------- | ----------- | --------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1   | IG       | Reel        | Onam sadya: "Pookalam, payasam, and a perfect split"                              | "Sadya for 30? Everyone chips in, everyone sees." |
| 2   | IG       | Carousel    | Ganesh pandal collections: "Transparent community pool in 4 steps"                | "Trust grows when the tab is open to all."        |
| 3   | X        | Thread      | BOT: "Quarter close: 6 things to tidy up"                                         | Not advice                                        |
| 4   | IG       | Static      | Onam/Ganesh greetings, regional                                                   | Reviewed                                          |
| 5   | IG       | Reel (film) | `companies-approval-flow.mp4`                                                     | "Approve in a tap."                               |
| 6   | X        | Poll        | "Pandal or home for Ganesh? A) Pandal B) Home C) Both D) Sweets only"             | Light                                             |
| 7   | IG       | Meme        | Split-math: "Modak bill x 21 = divided by 21 cousins"                             | Fun                                               |
| 8   | IG       | Carousel    | Freshers (UK/US/AU) "First month budget"                                          | Local                                             |
| 9   | IG       | Reel        | Teacher's Day: "Gift pool for the class teacher"                                  | Warm                                              |
| 10  | IG       | Story       | Q&A with a business creator                                                       | See section 7                                     |
| 11  | X        | Single      | "Quarter ends Sept 30. If wages and advances live in 3 places, move them into 1." | Soft CTA                                          |

#### October 2027: "Diwali Wages and Gifts" (peak)

| Item          | Plan                                                                                                                                                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Theme**     | Navratri, Dussehra, Diwali (approx. Oct 28-Nov 1) [confirm], bonus and wage season, gifting, Halloween.                                                                                                                                                                                           |
| **Key dates** | Navratri ~Oct 3-11 [confirm]; Dussehra ~Oct 11-12 [confirm]; Karwa Chauth [confirm]; Dhanteras ~Oct 27-ish [confirm]; Diwali ~Oct 29-ish [confirm]; Bhai Dooj; Halloween Oct 31; Diwali bonus payouts typically in Oct; Raksha is past                                                            |
| **Campaigns** | 1) **Diwali Wages and Bonus Week (Companies)**: attendance to wages in one run; advances recorded; bonus tracking (BOT). 2) **Diwali Gifting Tab**: family and office gifts; sweets budgets. 3) **Festive Budget Cap** (gentle). 4) **Rangoli of Receipts**: UGC (decor spends, shared expenses). |
| **Cadence**   | Highest of the year: IG 5-6 feed posts/week, X 2-3/day. Quiet on Diwali day itself: greeting only.                                                                                                                                                                                                |
| **CTA**       | Team (Diwali wages week), Try, Pro                                                                                                                                                                                                                                                                |
| **KPI**       | Companies activated before Diwali; Pro starts; Reel reach [real data needed]                                                                                                                                                                                                                      |

| #   | Platform | Format      | Post idea                                                                      | Sample caption / hook                                 |
| --- | -------- | ----------- | ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| 1   | IG       | Reel (film) | `companies-wages.mp4` "Diwali wages in one run"                                | "Staff are waiting for Diwali wages. Make it simple." |
| 2   | X        | Thread      | BOT: "Diwali bonus and advances: keep it clear and written" (not legal advice) | "Clarity is kindness. Write it down."                 |
| 3   | IG       | Carousel    | "Diwali budget for the household: sweets, gifts, decor"                        | "Set a cap before the shopping spree."                |
| 4   | IG       | Reel        | Skit: "Office Diwali gifts: 40 people, 1 budget"                               | Fun                                                   |
| 5   | IG       | Static      | Navratri/Dussehra greetings                                                    | Warm                                                  |
| 6   | IG       | Reel        | Dhanteras: "Gold on the list? Add it to the budget" (no investment advice)     | Careful wording; legal review                         |
| 7   | X        | Poll        | "Diwali shopping: A) Online B) Local market C) Last minute D) Dad's list"      | Fun                                                   |
| 8   | IG       | Carousel    | "Cousins' Diwali party, split fairly"                                          | Group                                                 |
| 9   | IG       | Reel (film) | `companies-attendance.mp4`                                                     | "Festive shifts, clearly marked."                     |
| 10  | IG       | Story       | Diwali countdown stickers                                                      | Light                                                 |
| 11  | IG       | Static      | Diwali greeting (no sales, no price)                                           | "Shubh Deepavali from Waves."                         |
| 12  | X        | Single      | UK/US/AU diaspora: "Diwali in London/Sydney/NJ? One tab for the party."        | Local                                                 |

#### November 2027: "Thanks, Friends"

| Item          | Plan                                                                                                                                                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Theme**     | Post-Diwali settle-up; Thanksgiving, Friendsgiving, Black Friday; year in review; new year plans.                                                                                                                                                                                                                                                |
| **Key dates** | Bhai Dooj early Nov [confirm]; Guy Fawkes (UK) Nov 5; Children's Day Nov 14; US Thanksgiving Nov 25, Black Friday Nov 26 [confirm]; Singles Day (skip); Cyber Monday Nov 29; Waves' own first anniversary? **[real data needed]**                                                                                                                |
| **Campaigns** | 1) **Friendsgiving Tab**: potluck splits (US, diaspora). 2) **Diwali Aftermath Settle-Up**: close the festive tabs. 3) **Black Friday Pro Offer** only if the owner approves a promo (not planned by default). 4) **#WavesWrapped-style year recap** **[needs product feature and real data]** — only if built; otherwise a "year in tabs" meme. |
| **Cadence**   | Baseline. US-time posting for Thanksgiving week.                                                                                                                                                                                                                                                                                                 |
| **CTA**       | Try (Friendsgiving); Pro only with approved promo                                                                                                                                                                                                                                                                                                |
| **KPI**       | US/UK/AU installs; Friendsgiving groups; annual-plan share of Pro starts [real data needed]                                                                                                                                                                                                                                                      |

| #   | Platform | Format      | Post idea                                                                                  | Sample caption / hook            |
| --- | -------- | ----------- | ------------------------------------------------------------------------------------------ | -------------------------------- |
| 1   | IG       | Reel        | Friendsgiving: "Potluck: who bought the turkey, who brought only wine?"                    | "Fair is a split type."          |
| 2   | IG       | Carousel    | "Friendsgiving host guide: split groceries in 3 taps"                                      | US English                       |
| 3   | X        | Thread      | "How to split a potluck fairly"                                                            | Light                            |
| 4   | IG       | Reel        | Diwali aftermath: "Settle the festive tabs before December"                                | "Last month's party: settle it." |
| 5   | IG       | Static      | Thanksgiving greeting                                                                      | No selling                       |
| 6   | X        | Poll        | "Black Friday: A) Planned B) Impulse C) Window shopping D) Offline hermit"                 | Fun                              |
| 7   | IG       | Reel (film) | `personal-budgets.mp4` for BF caps                                                         | "Set a cap before the cart."     |
| 8   | IG       | Carousel    | "Year-end owner prep: December wages checklist"                                            | Segue to Dec                     |
| 9   | IG       | Story       | "Poll: Where's your December trip?"                                                        | Segue to season 1 again          |
| 10  | X        | Single      | Build-in-public: "A year of Waves: what we shipped." (only with real facts)                | **[real data needed]**           |
| 11  | IG       | Reel        | Children's Day: "Pocket-money tracker for kids" (only if feature supports; otherwise skip) | **[confirm feature]**            |

---

## 5. Paid boost guidance

Organic first. Paid only amplifies what already performs.

| Rule                                        | Detail                                                                                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **When to boost**                           | A post in the top 20% of its format's 7-day reach and saves, with healthy comments. Boost within 48 hours.                                                                |
| **Budget split (suggested, owner decides)** | 60% Meta (Reels and Stories placements), 25% X (promoted posts for threads/launches), 15% reserve for tentpoles. Set total in section 11. **[budget needed]**             |
| **Objectives**                              | Reach/video views for awareness; app installs only after the creative has proven hook rate. Avoid "engagement" objective alone.                                           |
| **Audiences India**                         | 18-35 metros and tier 2; interests: travel, college life, personal finance, small business owners (25-50), accountants. Lookalikes only once install events are reliable. |
| **Audiences UAE/UK/US/AU**                  | Indian diaspora, students, young professionals. Keep spend small (test cells) until Month 6 review.                                                                       |
| **Creative testing**                        | 3 hooks × 2 formats × 1 audience per test; kill after 3 days if cost per result is 2x the median **[real data needed]**.                                                  |
| **Tentpole flights**                        | Dec trips (2 weeks), FY end (10 days), Jul-Aug campus (3 weeks), Diwali wages (10 days).                                                                                  |
| **Frequency cap**                           | Stop when frequency exceeds 3 in 7 days for cold audiences.                                                                                                               |
| **Compliance**                              | Ads policy: no income claims; Finance category rules apply for Meta in some regions **[confirm with Meta policy]**; creators disclosed (section 9).                       |
| **Never**                                   | Boost posts with competitor mentions, tax claims, "guaranteed" language, or UGC without written consent.                                                                  |

---

## 6. Creator and influencer tiers

| Tier                                | Who                                                                       | Reach tier        | Compensation idea                                        | Use for                | Brief                                                                |
| ----------------------------------- | ------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------- |
| **Nano (1k-10k)**                   | Travel and college creators; hostel/campus pages; flatmate-life accounts  | Small but trusted | Free Pro codes **[confirm]**, product credit, small fees | Trip and campus (P1)   | "Show your last trip tab in Waves. Honest take. 1 Reel + 3 Stories." |
| **Micro (10k-100k)**                | Budget-travel, food, lifestyle, student-life, Dubai Indian-expat creators | Moderate          | Flat fee + usage rights                                  | Tentpoles; UAE Ramadan | Skit-style, 15-30 s                                                  |
| **Finance educators / CA creators** | Chartered accountants, GST and small-business educators                   | Niche, high trust | Flat fee, co-created BOT series                          | P3 and ITR/GST weeks   | Education first; Waves as a tool; **no tax advice claims by us**     |
| **SMB voices**                      | Shop owners, salon/clinic/workshop owners, agency founders                | Niche             | Free Companies access + fee                              | Real workflow demos    | "A day in my shop with Waves"                                        |
| **Macro**                           | Skip in Year 1                                                            |                   |                                                          |                        | Revisit after Month 9 **[budget needed]**                            |

Selection checklist: engagement quality over follower count; audience mostly in target market; no fake-follower signs (check comments and growth curve); no history of misleading finance content; fits brand voice.

Process: shortlist 40 → contact 25 → sign 10-12 for Q1; track in a sheet (creator, tier, link, UTM, fee, deliverables, disclosure checked). Send briefs 3 weeks ahead; approve scripts, not talking points; allow honest feedback; no scripted five-star praise.

---

## 7. Community plays

| Play                      | Where                                                                                                       | Action                                                                                                         | Rules                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **College groups**        | College fests, hostel WhatsApp/Telegram groups, student clubs, Reddit campus subs                           | Offer a "Fest budget tab" template; campus ambassadors (nano creators); stall at 2-3 fests **[budget needed]** | Ask admins' permission; no spam; identify as Waves |
| **Flatmate groups**       | Facebook flatshare groups (UK/AU/US), Bangalore/Mumbai/Delhi flatmate groups, UAE "Indians in Dubai" groups | Post helpful "rent split cheat sheet"; answer questions; link only when asked or allowed                       | Read group rules; one post per group per month     |
| **Trip communities**      | Backpacker/trekking/biking clubs, Reddit r/travel-type subs, Goa/Manali groups                              | Offline trip-split guide; weekend trip template                                                                | Value first; no hard CTAs                          |
| **Small business forums** | LinkedIn groups, local trade associations (traders' unions), CA networks, Udyam/MSME events                 | BOT content, webinar with CA creators                                                                          | Webinar content reviewed for advice claims         |
| **Housing societies**     | Society WhatsApp admins                                                                                     | Ganesh/Onam/Diwali pool templates                                                                              | Admin consent; privacy for contributors            |
| **Our own**               | Instagram Broadcast Channel; X community; email later                                                       | Early features, polls, roadmap votes                                                                           | Honest changelogs                                  |

---

## 8. Measurement framework

### 8.1 Funnel and metrics

| Stage      | Metric                                                            | Source                                   | Cadence |
| ---------- | ----------------------------------------------------------------- | ---------------------------------------- | ------- |
| Reach      | Reach (IG), impressions (X), 3-sec views, follower growth         | IG Insights, X Analytics                 | Weekly  |
| Engagement | Saves, shares, comments, replies (IG saves and shares weigh most) | Same                                     | Weekly  |
| Click      | Link-in-bio and Story-link clicks                                 | UTM in analytics                         | Weekly  |
| Install    | Installs from social UTMs; install-to-signup                      | Mobile attribution **[tool needed]**     | Weekly  |
| Activation | Group created, first expense added; company created               | Product analytics **[real data needed]** | Monthly |
| Revenue    | Pro trial starts, conversions from social cohorts                 | Store/RevenueCat dashboards              | Monthly |
| Trust      | Sentiment in comments, support queries from social                | Manual tag                               | Monthly |

### 8.2 Weekly review (30 minutes, Monday)

Top 3 and bottom 3 posts by saves+shares per reach; hook retention (Reels 3-sec rate); best posting times; replies backlog; next week's calendar tweaks.

### 8.3 Monthly review (90 minutes, first week)

Targets vs actuals per KPI listed in each month; funnel conversion; creator performance; paid CAC by creative **[real data needed]**; top series; decide keep/kill/iterate. Quarterly (Feb, May, Aug, Nov): review hashtag sets, pillar mix, market split and budget.

### 8.4 Targets

Set targets from Month 1 baselines, not guesses. Month 1 purpose: collect baseline. Targets for later months: **[real data needed]**.

### 8.5 UTM convention

`utm_source` = instagram | x | creator-name | community-name
`utm_medium` = organic | paid | creator | bio | story | broadcast
`utm_campaign` = YYYY-MM_campaign-slug (e.g. `2027-03_fy-end`)
`utm_content` = format_slug (e.g. `reel_split-math-01`, `carousel_fy-checklist`)
`utm_term` = optional audience tag (e.g. `uae`, `campus`)

Example: `https://<waves-site>/?utm_source=instagram&utm_medium=bio&utm_campaign=2027-03_fy-end&utm_content=carousel_fy-checklist` (domain **[owner to confirm]**). All lowercase, hyphens, no spaces. Keep a UTM log sheet. Creators get unique `utm_source` plus a unique code if available **[confirm referral feature]**.

---

## 9. Production workflow

| Step                                                                    | Owner                                    | Timing                     |
| ----------------------------------------------------------------------- | ---------------------------------------- | -------------------------- |
| Monthly planning (themes, dates, scripts outline)                       | Strategy lead                            | 4 weeks before month start |
| Script/caption drafting                                                 | Copywriter                               | 3 weeks before             |
| **Batch shoot day** (skits, voiceovers, screen recordings): 1 day/month | Creator/founder + editor                 | 2.5 weeks before           |
| Batch design (carousels, memes, greetings) in templates                 | Designer                                 | 2 weeks before             |
| Review (brand, accuracy, compliance)                                    | Strategy lead; owner for pricing, claims | 1 week before              |
| Schedule                                                                | Social manager                           | 1 week before              |
| Live engagement and replies                                             | Social manager                           | Daily, 2 windows           |
| Reactive/trend posts                                                    | Strategy lead approves in under 2 hours  | As needed, max 2 a month   |

Templates to build once: Reel hook-text overlay (purple), carousel cover and inner, split-math meme, Who Owes Who poll card, BOT carousel, festival greeting (minimal), Story poll frames, X thread header image.

Asset rules: all Reels 9:16, burned-in captions, safe-zones respected; re-cut films from `infra/art/videos/` (MP4 already) with hooks; keep a asset log; store source files in one folder with naming `YYYY-MM_pillar_slug_v1`.

Approvals: two-step. Step 1: strategy/brand check. Step 2: owner check only for pricing, new feature claims, legal-sensitive copy (tax/GST, finance), festival content in new markets, paid creator briefs. Regional-language copy gets a native reviewer. Content marked **[confirm]** cannot publish until resolved.

Crisis/outage protocol: pause scheduled posts, acknowledge on X within 1 hour, update every 2 hours, post-mortem in plain language.

---

## 10. Risk and compliance

| Risk                            | Rule                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fake reviews/testimonials**   | None. No invented users, ratings, quotes, or counts. All testimonials are real, written-consented, and traceable. Use **[real data needed]** until available.                                                                                                                                                                                                             |
| **Financial advice**            | Waves is a tool, not an adviser. No investment, tax, GST, or legal advice. Educational posts say "information, not advice; consult a qualified professional". CA collaborators speak in their own name and are reviewed.                                                                                                                                                  |
| **Claims accuracy**             | Feature claims match the app and `plans.ts` at publishing time. Prices vary by store/country; say "see the app". Do not state savings or time-saved numbers without measurement.                                                                                                                                                                                          |
| **Paid creators, India (ASCI)** | Follow ASCI influencer-advertising guidelines: clear disclosure labels (e.g. #ad, #sponsored, or the platform's paid partnership tool) in the first lines and visible in video; no hiding disclosure in hashtag clusters; creators must have actually used the product; no misleading claims. Keep contracts and proof of disclosure. **[confirm current ASCI guidance]** |
| **Other markets**               | UK: ASA/CAP code disclosure (#ad). US: FTC endorsement guides. UAE: media regulations and influencer licensing requirements may apply **[confirm]**. Australia: AANA code.                                                                                                                                                                                                |
| **Data privacy**                | UGC only with written consent; blur names, numbers, UPI IDs and account numbers; never show real users' balances. Follow platform and local privacy law (DPDP Act India, GDPR UK).                                                                                                                                                                                        |
| **Festival sensitivity**        | No jokes about religion, caste, region, or fasting. Ramadan: no daytime-eating visuals in UAE-targeted content; Muharram/Ashura and similar: no promotional posts. Diwali, Eid, Christmas day-of: greeting only, no sales. Regional greetings reviewed by native speakers. Calendar checked for bereavement/national mourning events; pause when needed.                  |
| **Betting/gambling**            | IPL content never references betting, fantasy cash games, or odds.                                                                                                                                                                                                                                                                                                        |
| **Politics/national events**    | Neutral greetings only for Republic/Independence Day; no political commentary, including Budget day.                                                                                                                                                                                                                                                                      |
| **Debt and shame**              | No mocking of people in debt. Loans content is kind and practical.                                                                                                                                                                                                                                                                                                        |
| **Platform rules**              | Follow Meta and X policies on financial services ads; keep an eye on changes **[confirm]**.                                                                                                                                                                                                                                                                               |
| **Competitors**                 | No named attacks. Comparison only with verified, dated facts approved by owner.                                                                                                                                                                                                                                                                                           |
| **Security**                    | Social accounts with 2FA, a password manager, a shared-access tool (not shared passwords), least privilege.                                                                                                                                                                                                                                                               |

---

## 11. Decisions the owner must make

1. **Handles and brand accounts**: confirm exact IG and X handles, and whether one global handle or later regional ones.
2. **Posting/scheduling tool**: e.g. Meta Business Suite plus X native scheduler (free) versus a paid tool (Buffer, Later, Hootsuite) **[budget needed]**.
3. **Budget**: monthly paid-media budget, creator budget, production budget **[budget needed]**.
4. **Founder face**: will the owner appear on X/IG in build-in-public content?
5. **Pro promotions**: whether to run any Black Friday/festive offer, and whether Trip Pass and Lifetime are live and promotable **[confirm live]**.
6. **Referral/promo codes**: whether creators/campuses get codes **[confirm feature]**.
7. **Group-split films**: approve production of 3 new P1 films (gap noted in section 3).
8. **Attribution tool**: choose mobile attribution (AppsFlyer, Adjust, Branch or store-only) **[budget needed]**.
9. **Regional languages**: which (Hindi, Tamil, Malayalam, Arabic) get native-language greetings and who reviews.
10. **Data access**: grant access to product analytics so **[real data needed]** items can be filled each month.

---

## 12. Appendix: first 30 days launch checklist

1. Lock handles; set up bios, link-in-bio, highlight covers (Split, Track, Teams, Offline, Voice).
2. Build templates (section 9).
3. Shoot batch day 1 (Dec skits).
4. Re-cut 6 films with hooks and burned-in captions.
5. Build UTM sheet and dashboard.
6. Shortlist 40 creators; send first 10 outreach messages.
7. Publish 10 evergreen posts before Dec 1 so the profile is not empty.
8. Record Month-1 baselines and fill the **[real data needed]** targets by Jan 5.
