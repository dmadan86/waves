# Life areas: what people manage money for, and what Waves covers

Written 27 to 28 November 2026. Code read at `dd0811b55` (PR #1926); `origin/main` moved to `01a41a417` (PRs #1928, #1929, #1930) while this was written, and those three do not touch any area below. Open pull requests that matter here: **#1933 Vehicles**, #1932 Personal design pass (Accounts hub), #1927 rental Details card, #1924 couple-rentals hardening.

Scope: every area of life a person or a household manages money for, in the five target markets (India first, then US, UK, UAE, Australia). For each area: what leading apps do, what Waves has in code today, and the smallest useful first version. No code was changed.

## Short answer

- Waves models **money that moved** (entries, bills, loans, budgets) and two kinds of **things** (investments, rental properties). It does not model the other things a household looks after: vehicles, insurance policies, identity papers, cards, appliances, pets. Almost every gap below is the same shape: **a thing, a few dates that expire, some papers, and the money spent on it.**
- That shape is being built once already, for vehicles, in open PR #1933 (+2,994 lines, 33 files). The cheapest route to the other areas is to lift three parts out of it (renewals, papers on the phone, an expense tag) and reuse them, not to build each area as its own module.
- Ten additions are worth doing, in the order given in "Top 10". Five of them are a week or less each once the shared parts exist.
- Earlier research missed these areas because nobody asked the question. The reasons are in "Why earlier research missed these".

How to read the ratings. **Effort**: S = about a week for one builder, M = one to three weeks, L = more, or it needs an outside service. **Value**: H, M or L, judged on how many people in the target markets have the job, how often a dated reminder would bring them back to the app, and how well it fits "dead simple".

## Summary table

| #   | Life area                               | Waves has                                                                    | Top 3 jobs users expect                                                                                                                                     | Regional notes                                                                                                                                                            | Effort        | Value  | v1 scope                                                                    |
| --- | --------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------ | --------------------------------------------------------------------------- |
| 1   | Vehicles                                | **No** on main. Open PR #1933 builds it                                      | 1. Never miss insurance, emissions test, registration, licence, service. 2. Know what the vehicle costs (fuel, service, per km). 3. Papers and dues at hand | IN: PUC, RC for 15 years, FASTag. UK: MOT yearly after year 3, vehicle tax. UAE: registration yearly, with a test. AU: rego and CTP, rules per state. US: rules per state | M (in review) | H      | Vehicle card, up to five dates, papers on the phone, Add fuel               |
| 2   | Insurance (health, life, vehicle, home) | **Partial**: a bill preset or an investment type; no policy record           | 1. Never let a policy lapse. 2. Find the policy paper fast, for the family too. 3. Start a claim and follow it                                              | IN: yearly renewal, 80D. US: open enrolment 1 Nov to 15 Jan. UK: auto-renewal rules. UAE: health cover tied to the residency permit. AU: Medicare levy surcharge          | S to M        | H      | Policy card: type, insurer, who is covered, premium, renewal date, paper    |
| 3   | Documents vault                         | **Partial**: papers on the phone for a rental property only                  | 1. Show the paper when asked. 2. Be warned before it expires. 3. Let the right family member reach it                                                       | IN: only a DigiLocker-issued copy equals the original. UAE: Emirates ID renewed within 30 days of expiry. US, UK, AU: phone IDs vary, keep the card                       | S             | H      | List: name, whose it is, photo or PDF, expiry date; stays on the phone      |
| 4   | Credit cards                            | **Partial**: a monthly card-spend total only                                 | 1. Never miss a payment. 2. See what the bill is made of. 3. Watch utilisation                                                                              | IN: total and minimum due, 3 days before a late fee. US: statement 21 days before the due date. UK: persistent-debt rules                                                 | S             | H      | Card: name, last four digits, statement day, due day; one question a month  |
| 5   | Subscriptions                           | **Partial**: a saving tip and a service list; the detector in core is unused | 1. See every repeat payment with its next date and the total. 2. Be warned before a renewal, a trial end or a price rise. 3. Help cancelling                | IN: RBI 24-hour notice before an auto-debit. UK: new rules from 2027. AU: subscription traps banned from July 2027. US: federal rule struck down in 2025                  | S             | M      | Subscriptions list with per-month and per-year totals and a trial-ends date |
| 6   | Renting as a tenant                     | **Partial**: rent is one recurring bill                                      | 1. Pay on time and keep proof. 2. Know the lease dates and what a rise may be. 3. Get the deposit back                                                      | IN: rent receipts for HRA, landlord PAN above Rs 1 lakh a year. UK: deposit schemes. UAE: Ejari, post-dated cheques. AU: bond of at most 4 weeks (NSW). US: per state     | S             | M      | "My rented home" card and a receipt for each payment                        |
| 7   | Warranties and big purchases            | **No**                                                                       | 1. Prove the purchase. 2. Know when cover ends. 3. Get it fixed                                                                                             | UK, AU: legal rights can outlast the warranty. IN: warranty card, AMC, count from installation                                                                            | S             | M      | "Keep for warranty" switch on an expense, with a bill photo and an end date |
| 8   | Emergency fund, goals, savings          | **No**. Group goals were built in #1812 and removed in #1817                 | 1. Name a goal with a target and date, and be told the monthly amount. 2. Keep the money visibly separate. 3. Save without thinking                         | Deposit cover: IN Rs 5 lakh, US $250,000, UK GBP 120,000, AU A$250,000                                                                                                    | M             | H      | One Personal goal, and an Emergency fund preset of three months' spending   |
| 9   | Tax proofs                              | **No**                                                                       | 1. Keep proofs through the year. 2. Have the official papers ready. 3. Hand over cleanly                                                                    | IN: 80C, 80D, HRA (renumbered from April 2026), year April to March. UK: 6 April to 5 April. AU: July to June. UAE: no personal income tax                                | M             | M      | A Tax tick with a proof photo, one list per tax year, one export            |
| 10  | Home and household running costs        | **Partial**: bills, income plans, upcoming, mark paid                        | 1. See every home bill and be reminded. 2. Share costs and see who owes. 3. India: keep a helper's attendance and pay straight                              | IN: society maintenance. UK: council tax in 10 payments. UAE: housing fee on the DEWA bill. AU: strata levies. US: "nanny tax" above $3,000                               | M             | M      | Helper card: wage, days absent, advances; real presets per region           |
| 11  | Family members and dependents           | **Partial**: family groups; no person on a Personal entry                    | 1. See household money together, with chosen privacy. 2. Record money per family member. 3. Keep dependants' proofs                                         | IN: parents' health premium. US: qualifying relative. UK: Carer's Allowance. UAE: sponsorship rules                                                                       | S             | M      | "For whom" on an entry, and a total per person                              |
| 12  | Medical expenses                        | **Partial**: a Health category                                               | 1. Keep every bill and prescription for a claim or tax. 2. Spend per family member per year. 3. Health records per person                                   | IN: 80D. US: HSA limits and receipts. UK: prescription prepayment. AU: Medicare Safety Net                                                                                | S (after 11)  | M      | Health entry with "for whom", a claimed switch and a year export            |
| 13  | Education and kids                      | **Partial**: one quarterly bill preset                                       | 1. Each child's fee schedule. 2. Pocket money without thinking. 3. Save for the child in the right account                                                  | UAE: three term payments or 10 instalments. IN: Sukanya Samriddhi. UK: Junior ISA. US: 529                                                                                | S to M        | M      | A fee schedule per child with chosen dates                                  |
| 14  | Loans given and taken                   | **Yes** for loans between people. **Partial** for bank loans                 | 1. Who owes whom, with part payments. 2. For a bank loan: what is left and when it ends. 3. What paying extra would do                                      | IN: "EMI"; no prepayment charge on floating-rate loans from January 2026. US: APR. UAE: caps                                                                              | S             | M      | Add lender, instalment, pay day and end date to a loan                      |
| 15  | Investments                             | **Yes**, hand-kept                                                           | 1. One total across providers. 2. Bring holdings in without typing. 3. Watch progress                                                                       | IN: CAS statement, EPF by UAN. US: 401(k). UK: ISA. UAE: gratuity                                                                                                         | L for import  | M      | Keep it hand-kept; add a nominee and folio note; import later               |
| 16  | Gold, jewellery, physical assets        | **Partial**: a value typed by hand                                           | 1. What is it worth today. 2. Proof for insurance or resale. 3. Keep up with gold savings                                                                   | IN: hallmark HUID; no new gold bonds since February 2024. US: home policies pay little for jewellery theft                                                                | S             | L to M | Weight, purity, photo and bill on a metals holding                          |
| 17  | Rentals as a landlord                   | **Yes**                                                                      | Already covered: rent due, deposits, raises, papers, receipts                                                                                               | Deposit words per region already in code                                                                                                                                  | none          | none   | Ship #1924 and #1927; back up the papers                                    |
| 18  | Pets                                    | **No**                                                                       | 1. Never miss a vaccination or licence. 2. Cost per pet. 3. Health record                                                                                   | UK: microchip by 8 weeks. Dubai: yearly registration. IN: city rules                                                                                                      | S             | L      | A pet card on the shared parts                                              |
| 19  | Gifts and festivals                     | **Partial**: Gifts category, private dates, opt-in festivals                 | 1. Who gave what, to give back fairly. 2. A budget per occasion. 3. Reminders                                                                               | IN: gifts above Rs 50,000 from non-relatives are taxed. US: $19,000 a year. UK: GBP 3,000                                                                                 | S             | L      | An opt-in register per function                                             |
| 20  | Everyday tracking and budgets           | **Yes**                                                                      | 1. Log in seconds. 2. See where money went. 3. Keep to a budget                                                                                             | IN: SMS reading. UK: Open Banking. AU: Consumer Data Right                                                                                                                | none          | none   | Not a gap; listed as the baseline                                           |

## One set of shared parts, many areas

Twelve of the rows above need the same four parts. Waves has each of them in one place only.

| Part                                                                                                                                         | Exists today                                                                                                                                                                                                                                                                                                                                                                                                                                   | What to generalise                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **A dated renewal**: a title, a full date with a year, "remind me N days before", an optional amount, and "done" that moves the date forward | Only inside PR #1933 (`VehicleRenewal`: kind, label, dueDate, remindDaysBefore, provider, policyNumber). On main, a reminder without an amount is saved as a private date with `year: null`, so it returns every year for ever (`apps/mobile/src/components/personal/AddReminderSheet.tsx:92-100`, `packages/core/src/personal/types.ts:196-208`). "My licence expires on 12 March 2031" and "the certificate lasts six months" cannot be said | Lift the shape and its reminder planner out of vehicles so any record can carry renewals. One Upcoming merger, not one per area |
| **Papers kept on the phone**, in named slots                                                                                                 | Rental properties (`apps/mobile/src/lib/propertyDocs.ts:1-5`, `propertyDocsPure.ts:114-122`). PR #1933 already lets another owner bring its own slots                                                                                                                                                                                                                                                                                          | Give a paper an optional expiry (a renewal). Offer a place to see all papers: that is the documents vault                       |
| **An expense tag** that ties an entry to a thing                                                                                             | `investmentId` and `propertyId` on an entry (`types.ts:93-96`); PR #1933 adds `vehicleId` and `vehicleKind`                                                                                                                                                                                                                                                                                                                                    | After vehicles, stop adding one id per area. One `thingId` with a kind covers policies, cards, pets and people                  |
| **Regional words** on a neutral core                                                                                                         | `apps/mobile/src/lib/wealthPlan.ts:35-73`, `packages/core/src/group/household.ts:118-150`                                                                                                                                                                                                                                                                                                                                                      | Keep the rule: neutral stored value, local word as a hint. Do not reuse one bill for another (see area 10)                      |

Adding a record kind is cheap on the server: the personal ledger stores each record as a blob it does not read (`packages/core/src/sync/protocol.ts:967-975`), so a new kind is one line in a database check (`packages/db/prisma/migrations/20261220090000_personal_records_wealth_kinds/migration.sql`) plus a codec. The cost is on the phone: screens, four languages, reminders, Upcoming. That is why the parts should be shared.

Where the new tiles go: open PR #1932 adds an Accounts hub to Personal (cards for Budgets, Loans, Investments, Rentals). That hub is the natural home for Vehicles, Insurance, Cards and Documents. Show a tile only after the person has said in setup that they have such a thing; the Personal roast already asked for tools to be hidden until useful (`docs/personal-screen-ux-roast.md`, "What I Would Remove or De-emphasize" item 1).

## Top 10 recommended additions, ranked by value for effort

**1. Renewals and expiries as a shared part (value H, effort S).** This is the one piece that turns Waves from a ledger into something that brings people back on a date. Every India app in the vehicle research is built on reminders first (Park+, CRED garage), the UK government runs a service that does nothing else, and 1Password times its document reminders by type. PR #1933 has the right shape for vehicles. Lifting it out costs about a week and makes areas 2, 3, 4, 5, 6, 7 and 18 small. It also fixes a present defect: a plain reminder has no year.

**2. Vehicles (value H, effort M, in review as PR #1933).** The owner's own example, and the strongest area in India, where a household's scooter or car carries four dated papers (insurance, PUC, registration, licence). The PR covers the card, renewals, licence, papers, expenses by kind, Upcoming and regional words. Two things to settle before it merges: the PR text says the free plan allows one vehicle while the branch has `FREE_VEHICLES = 2` (`apps/mobile/src/lib/vehiclePlan.ts`), and it records fuel as money only, with no litres or odometer per fill-up, so it cannot show distance per litre or cost per km, which all four global fuel loggers treat as the basic feature. Add two optional fields to the fuel entry; leave trip tracking, fine lookups and toll balances out.

**3. Insurance policies (value H, effort S to M).** Today a policy is either a yearly bill or, if it pays back, an investment; the form even says "Then it stays a normal bill". Nothing holds the insurer, the policy number, who is covered, the nominee or the paper, and those are exactly what a family needs on a bad day. A policy card is the second template on the shared parts: renewal date, premium as the existing recurring bill, one paper slot. A vehicle's insurance renewal in #1933 and a vehicle policy here must be one record seen from two places, not two.

**4. Documents vault with expiry (value H, effort S).** The slots already exist and already stay on the phone. Letting them hang off a person, with an expiry date, gives passports, licences, visas and Emirates IDs a home and a reminder. It must stay on the device, behind the app lock, with one honest line that a photo is not the official copy (in India only a DigiLocker-issued document is). Decide backup at the same time: today rental papers are in no backup at all.

**5. Credit cards (value H, effort S).** A card is a name, four digits, a statement day and a due day. Ask one question a month ("How much is this bill?") and remind three days before. Spend by card already falls out of the payment method on entries. This is CRED's core job done without reading SMS or statements, and it avoids the trap of counting the bill payment as spending twice.

**6. Subscriptions list (value M, effort S).** The hard part is written and unused: `detectRecurring` in `packages/core/src/personal/services/detect.ts:232` (PR #925) and a 35-entry service list. A Subscriptions filter on Recurring with per-month and per-year totals, a "trial ends on" date and "found in your entries: add?" is mostly screen work.

**7. Renting as a tenant (value M, effort S).** Waves knows tenancies from the landlord's side only. The same fields, mirrored, give a renter a deposit record, lease dates with a reminder, and a receipt per payment. In India that receipt is a tax paper (HRA), which gives the feature a yearly moment of clear value.

**8. Warranties and big purchases (value M, effort S).** A switch on an expense ("keep for warranty"), a bill photo, a length and a reminder a month before it ends. No inventory, no catalogue. Nobody in the research has real traction here, which suggests people want it only if it costs them one tap.

**9. Goals and an emergency fund (value H, effort M, needs a decision first).** Every budgeting leader has goals, and "three months of my own spending" is a number Waves can already work out. But group goals were built in #1812 and removed whole in #1817 with no reason written down. Find out why before building again; if it comes back, make it Personal only, with no money movement.

**10. Tax proofs (value M, effort M).** A tick, a proof photo, a list per tax year and one export. No calculation and no filing: the rules changed in India in April 2026 and differ in every market, so anything cleverer is a liability. It reuses the receipt photo that exists and gains from areas 3, 6 and 12.

Just outside the ten: a "for whom" tag on Personal entries (small, and it unlocks medical, education and support for parents), the household helper card, and real regional bill presets. Low for now: gold details, bank-loan details, pets, the gift register, investment import.

## Why earlier research missed these

Based on what the old documents cover, not on guesswork:

1. **The only competitor study was scoped to bill-splitting apps.** `docs/competitors/research.md` opens with "Competitor research for the /compare pages". It compares Waves with Splitwise, Tricount, Settle Up, Spliit, Splid, Kittysplit, Splitkaro, Google Pay, PhonePe and Venmo Groups, and lists Revolut Group Bills, Beem, Ziina and Splyt for later. It never mentions Monarch, YNAB, Copilot, Rocket Money, Emma, Money Manager, Walnut or axio, Jupiter, Fi, ClearTax, Fuelio, Drivvo, Honeydue, DigiLocker or Policybazaar (CRED appears once, in passing). A second pass over the document for this backlog confirmed it: eleven apps, every one a bill splitter or a payment app's split feature. Its question was "what can the website truthfully say against splitters", and it answered that well.
2. **The two UX roasts each looked at one existing screen.** `docs/personal-screen-ux-roast.md` reviews `me.tsx` "based on the local implementation, not a rendered screenshot". Its list of "Features I Think Are Needed" has ten items, all about onboarding, naming, privacy wording and copy, and its main advice was to hide tools, not to add areas. `docs/review-screen-ux-roast.md` does the same for Review.
3. **QA tests what exists.** Every file in `docs/qa/` checks built features. A test run cannot report an area that was never built.
4. **Plans were written one request at a time.** Recurring, company expenses, drafts, ads, notifications: each plan goes deep on the feature that was asked for. Investments and Rentals arrived in one pull request (#1818) with no research document in `docs/` at all. The closest any plan came is one line: `docs/plan-recurring-money-events.md:772` names "School fees" and "Insurance premium" as bill names the picker lacks.
5. **The words are simply absent.** Across all 93 files in `docs/` on 27 November: `vehicle`, `odometer`, `PUC`, `MOT`, `driving licence`, `DigiLocker`, `jewellery`, `pets`, `appliance`, `emergency fund`, `domestic help`, "life area" and "jobs to be done" appear zero times. `warranty` appears once, in an unrelated sentence. It was not a wrong answer inside a document. Nobody, including the earlier Claude and Codex research passes, was asked the question, and none of them stepped back to ask it unprompted.
6. **The product's own shape hid them.** Waves is a ledger: it records money that moved. A ledger has ten spending categories "for charts" (`packages/core/src/category/categories.ts:1-21`), so fuel disappears into Travel and insurance into Health. Vehicles, policies, papers and warranties are not spending categories; they are things with dates. A ledger-first view cannot see them, and every review started from the ledger.

What to change so it does not happen again: keep the summary table above as the standing map and re-check it at each planning round; make every research brief say what it did not look at; and put every finding into `docs/backlog.md` the day it is written.

## Per-area detail

How to read the research parts: each one was gathered from the web on 27 or 28 November 2026 and is quoted as written, with its own numbered sources underneath. Where a page could not be opened the text says "not verified" or "search summary". Mobbin screens are linked where they show the pattern.

### 1. Vehicles

**Waves today: No on main; in review.** The personal ledger has eight record kinds and none is a vehicle (`packages/core/src/sync/protocol.ts:967-968`). Fuel is only a keyword: "petrol, diesel, fuel, toll, fastag, parking" file an expense under Travel (`packages/core/src/category/categories.ts:127-160`). The household bill picker has a `fuel` entry that becomes a category budget (`packages/core/src/group/household.ts:237`). Company groups have a per-km rate for staff claims (`packages/core/src/sync/protocol.ts:76, 517`), which a private person cannot use. `odometer` appears in no source file.

**Open PR #1933** (branch `feat/vehicles`, not merged, Codex review pending) adds record kinds `vehicle` and `licence`; renewals with a full date and "remind N days before" (insurance, emission test, service, road tax, registration, inspection, permit, other); expenses tagged to a vehicle by kind (fuel, service, insurance, tax, toll and parking, repair); month spend and a 12-month strip; papers on the phone; rows in Upcoming and a local notification; regional words (PUC, MOT, Rego) and km or miles; use inside couple and home spaces.

**Still missing after #1933.** Litres and odometer on a fuel entry, so no distance per litre and no cost per km. A service reminder by distance. The PR text and the code disagree on the free limit (1 against 2).

**Recommended v1 (effort M, value H).** Merge #1933 once reviewed, with the free limit settled. Add two optional fields to "Add fuel" (volume, odometer) and show cost per km after the second fill-up. Let the user type the date printed on each paper; do not work out the next PUC date from the emission norm, since that rule changed this month.

**Leave out.** Number-plate lookups, fines, FASTag or Salik balances, GPS trips, fuel-price maps, service booking.

**Design references.** CRED garage lists insurance, FASTag, challans and pollution check as rows with a status pill ([Mobbin](https://mobbin.com/screens/355d3ffb-11c1-43a8-a2dc-84fce0a53b2f)). Lloyds shows four tiles: MOT and Tax with dates, Insurance and Servicing with "Set reminder" ([Mobbin](https://mobbin.com/screens/9f05b39a-3e76-488d-849d-81273fb6b96d)). Tesla lists each maintenance item with its next date or the distance at which it was last done ([Mobbin](https://mobbin.com/screens/8f1aa943-f0a9-49f0-aea8-af893c74fb25)).

**What leading apps offer.**

**1. Jobs (ranked)**

1. **Never miss a legal or service date**: insurance, emissions / roadworthiness test, registration or road tax, licence, next service. The UK government runs a free service that does only this [V14]. Drivvo, Fuelio, Park+ and CRED garage all put reminders up front [V3][V1][V8][V9].
2. **Know what the vehicle really costs**: log each fill-up, get real mileage and cost per km / mile, then add service, insurance, tolls and fines [V1][V3][V5].
3. **Have the papers and dues at hand**: registration and licence on the phone, fines and toll balance checked and paid [V11][V8][V9].

The order is my judgement: India's biggest vehicle apps are built on jobs 1 and 3 (Park+ claims 2.5 crore car owners [V8]); the global loggers are built on job 2 (Fuelio claims 8M+ Google Play downloads [V1]).

**2. Apps**

| App                                 | What it offers for this area                                                                                                                                                                                                                                                                                                                                                                                     | Source       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| **Fuelio** (global, owned by Sygic) | Fill-up log with real mileage and cost per distance; cost log (service, insurance, parking, tolls); reminders "by date or by mileage"; automatic GPS trip log; fuel-price map; backup to Google Drive, Dropbox or iCloud; CSV export; no account needed. On iPhone, costs, reminders and on-device receipt scanning sit in Fuelio Pro (US$17.99 a year).                                                         | [V1][V2]     |
| **Drivvo** (global, 79 languages)   | Refuelling, expenses (insurance, taxes, parking, tolls, fines), services, income for drivers, routes; reminders by date or mileage for taxes, insurance, registration and services; reports per day and per km; fuel-price map. Free for personal use; paid fleet plan.                                                                                                                                          | [V3]         |
| **Simply Auto**                     | Fill-ups, background trip tracking, service reminders, expenses, scheduled reports, cloud sync. Free tier, Gold US$9.99 one-time, Platinum US$9.99 a year; PDF receipts and web access are paid.                                                                                                                                                                                                                 | [V4]         |
| **Fuelly** (US; also owns aCar)     | Fill-up MPG log, service log, service reminders with presets, sync to fuelly.com, community mileage data (site claims 711,236 users and 1,110,156 vehicles). Photo / PDF attachments in Premium (US$7.99 a year). The iPhone app's latest version is dated 3 June 2024. Fuelly bought the Android app aCar in May 2014 [V7, S]; aCar's current Play listing could not be opened, so its status is unverified.    | [V5][V6][V7] |
| **Park+** (India)                   | All vehicles on one dashboard; buy and recharge FASTag, see balance; look up and pay e-challans, with violation alerts; RC owner details from public records; compare and renew car insurance with "timely reminders before your policy expires"; parking booking. PUC-expiry alerts are not in the listing I read: not verified.                                                                                | [V8]         |
| **CRED garage** (India)             | Add a car by registration number; reminders for "pollution checks, emissions tests, and insurance renewals"; FASTag recharge; DigiLocker access to licence and vehicle papers; 24x7 concierge for servicing, claims and roadside help (launch release, 28 Sep 2023, a sponsored press release). Motor insurance added Nov 2024 with "reminders to check challans, PUCC" [V10, S]. Not re-checked inside the app. | [V9][V10]    |

Official services worth copying:

- **NextGen mParivahan** (India, government): virtual RC and DL with an encrypted QR code; vehicle details including insurance validity and fitness validity. App Store rating 2.2 from 26k ratings [V11].
- **UK "Get MOT reminders"**: free text or email one month before the MOT is due; needs only the number plate and a phone number or email; not offered in Northern Ireland [V14].
- **ACKO** (India): fine lookup by registration number (Jan 2025 release) [V12]. PUC reminders in the ACKO app: not verified [V13].

**3. Regional**

- **IN**: _PUC certificate (PUCC)_: validity now depends on emission norm and age. BS-VI private vehicle up to 6 years old: 3 years; over 6 to 10 years: 1 year; over 10 years: 6 months. BS-IV: 6 months. BS-I to BS-III: 3 months. Set by the Central Motor Vehicles (Sixteenth Amendment) Rules, 2026, notified 13 Nov 2026; an older certificate moves to the new schedule at its first renewal [V20][V21][V22][V36]. I did not read the gazette text itself. _RC_: a private vehicle is registered for 15 years, then renewed; one-time road tax covers those 15 years [V23, search summary]. _Driving licence (DL)_: 20 years or until age 40, whichever comes first, then 10 years, then 5 [V23, search summary]. _Fines and tolls_: e-challan; FASTag, with an optional Annual Pass (Rs 3,075 for FY 2026-27; one year or 200 trips) [V24, search summary].
- **US**: no national rule; each state sets its own. _California_: Smog Check every other year to renew registration; petrol cars eight model years and newer are exempt; smog and insurance must be on record before DMV completes a renewal [V31][V32][V33]. _Texas_: the safety inspection for non-commercial vehicles ended on 1 Jan 2025; a yearly emissions test remains in 17 counties [V34, search summary]. A hint has to be per state.
- **UK**: _MOT_: first one by the third anniversary of registration, then yearly; up to GBP 1,000 fine without one; can be done up to a month (minus a day) early and keep the date [V15]. _Vehicle tax (commonly VED)_: paid yearly, six-monthly or monthly by Direct Debit (5% surcharge unless yearly); DVLA posts a reminder [V16][V17]. _Insurance_: third party is the legal minimum [V18]. _Photocard licence_: renew every 10 years; DVLA sends a reminder [V19].
- **UAE (Dubai RTA)**: registration (commonly called Mulkiya [V35, S]) lasts at most 12 months; can be renewed up to 150 days early; 30-day grace period. Needs valid insurance, a passed technical test (certificate valid 30 days; a new private car bought from a local authorised dealer can be renewed for 3 years without one) and all traffic fines paid. After 2 months unrenewed the traffic file is blocked [V25][V26]. _Salik_ toll tag is prepaid; AED 50 violation if a short balance is not topped up within 5 working days [V27, search summary]. Other emirates: not verified.
- **AU**: registration ("rego") is run by each state. _NSW_: buy CTP insurance ("green slip") first; most light vehicles over 5 years old need a yearly safety check ("pink slip"), valid 6 months and sent electronically; the renewal notice arrives 4 to 6 weeks ahead [V28][V29]. _Victoria_: a roadworthy certificate is needed only when selling or re-registering, so there is no yearly check [V30, search summary].

**4. Table stakes vs delighters**

- **Table stakes** (all four loggers: Fuelio, Drivvo, Simply Auto, Fuelly): several vehicles; fill-up log that gives mileage and cost per distance; service and expense log; reminders by date or odometer [V1][V3][V4][V6]. In the India apps: add a vehicle by its registration number and its details come from public records [V8][V9][V11].
- **Delighters** (one or two apps): fuel-price map (Fuelio, Drivvo); automatic GPS trip log (Fuelio, Simply Auto); on-device receipt scanning (Fuelio on iPhone); income tracking for drivers (Drivvo); community real-world mileage (Fuelly); FASTag recharge and challan payment in the app (Park+, CRED); DigiLocker papers and a human concierge (CRED); a free government reminder (UK MOT).

**5. Simplest v1**

One card per vehicle: a name or number plate and up to four dates (insurance, emissions / roadworthiness test, registration or tax, licence), each labelled with the local word (PUC, MOT, Mulkiya, rego, smog check). A reminder a month before and again a week before; the UK service uses one month [V14]. An optional photo of each paper. One "add fuel" button (amount, litres, odometer) that shows cost per km.

Leave out on purpose: number-plate lookups of government records, challan / FASTag / Salik payments, GPS trip tracking, fuel-price maps, receipt scanning, fleet and income features, service booking. Also leave out working out the next PUC date from the emission norm: the rule changed this month, so let the user type the date printed on the certificate.

**Sources: Vehicles**

- [V1] Fuelio official site (P, opened): https://fuel.io/
- [V2] Fuelio, App Store listing (P, opened): https://apps.apple.com/us/app/fuelio-gas-log-mpg/id1487753318
- [V3] Drivvo official site (P, opened): https://www.drivvo.com/en
- [V4] Simply Auto official site (P, opened): https://simplyauto.app/
- [V5] Fuelly official site (P, opened): https://www.fuelly.com/
- [V6] Fuelly: MPG & Service Tracker, App Store listing (P, opened): https://apps.apple.com/us/app/fuelly-mpg-service-tracker/id295905460
- [V7] Android Police, "Car management app aCar receives first update since bought by Fuelly months ago", 28 Jul 2014 (S, search summary): https://www.androidpolice.com/2014/07/28/car-management-app-acar-receives-first-update-since-bought-fuelly-months-ago/
- [V8] Park+, App Store India listing (P, opened): https://apps.apple.com/in/app/park-rto-parivahan-fastag/id1244749178
- [V9] "CRED launches Garage, streamlines vehicle management for members", ANI press release on ThePrint, 28 Sep 2023 (P, sponsored release, opened): https://theprint.in/ani-press-releases/cred-launches-garage-streamlines-vehicle-management-for-members/1782202
- [V10] Inc42, "CRED forays into insurance vertical", 4 Nov 2024 (S, opened): https://inc42.com/buzz/cred-forays-into-insurance-vertical/
- [V11] NextGen mParivahan, App Store India listing (P, opened): https://apps.apple.com/in/app/nextgen-mparivahan/id1450914131
- [V12] ACKO e-challan widget press release, 22 Jan 2025 (P, opened): https://www.prnewswire.com/in/news-releases/ackos-new-e-challan-widget-simplifies-pending-fine-management-for-drivers-302357063.html
- [V13] ACKO insurance app page (P, opened): https://www.acko.com/insurance-app/
- [V14] GOV.UK, Get MOT reminders (P, opened): https://www.gov.uk/mot-reminder
- [V15] GOV.UK, Getting an MOT (P, opened): https://www.gov.uk/getting-an-mot
- [V16] GOV.UK, Tax your vehicle (P, opened): https://www.gov.uk/vehicle-tax
- [V17] GOV.UK, Vehicle tax Direct Debit (P, opened): https://www.gov.uk/vehicle-tax-direct-debit
- [V18] GOV.UK, Vehicle insurance (P, opened): https://www.gov.uk/vehicle-insurance
- [V19] GOV.UK, Renew your driving licence (P, opened): https://www.gov.uk/renew-driving-licence
- [V20] News On AIR (India's public broadcaster), PUC validity revised, 19 Nov 2026 (P-adjacent, opened): https://newsonair.gov.in/govt-revises-puc-certificate-validity-extends-renewal-intervals-for-bs-vi-vehicles-for-six-months/
- [V21] Onmanorama, "PUC certificate validity extended to 3 years for newer BS VI private vehicles", 19 Nov 2026 (S, opened): https://www.onmanorama.com/news/india/2026/11/19/puc-certificate-validity-extended-to-3-years-for-newer-bs-vi-private-vehicles.html
- [V22] Autocar Professional, "MoRTH revises PUC certificate validity by vehicle age and emission norms", 19 Nov 2026 (S, opened): https://www.autocarpro.in/news/morth-revises-puc-certificate-validity-by-vehicle-age-and-emission-norms-136027
- [V23] Parivahan (Ministry of Road Transport and Highways), FAQ and New Driver's Licence services (P, search summary; the pages reset the connection): https://parivahan.gov.in/en/content/faq and https://parivahan.gov.in/en/faq/new-driver-license-services
- [V24] PIB, "NHAI to revise FASTag Annual Pass fee from 1st April 2026 for FY 2026-27" (P, search summary; page returned 403): https://www.pib.gov.in/PressReleasePage.aspx?PRID=2240305 ; IHMCL FAQ, Annual Pass for FASTag users (P, search summary): https://ihmcl.co.in/wp-content/uploads/2025/08/FAQ-Annual-Pass_12.08.25.pdf
- [V25] Dubai RTA, Renew vehicle ownership, service 582 (P, opened): https://www.rta.ae/wps/portal/rta/ae/home/rta-services/service-details?serviceId=582
- [V26] Dubai RTA, Apply for vehicle inspection, service 455 (P, opened): https://www.rta.ae/wps/portal/rta/ae/home/rta-services/service-details?serviceId=455
- [V27] Salik FAQs (P, search summary; page returned 403): https://www.salik.ae/en/support/FAQs
- [V28] NSW Government, Safety checks and vehicle inspections (P, opened): https://www.nsw.gov.au/driving-boating-and-transport/driving-nsw/vehicle-registration/renewing-vehicle-registration/safety-checks-and-vehicle-inspections
- [V29] Service NSW, Renew a vehicle registration (P, opened): https://www.service.nsw.gov.au/transaction/renew-a-vehicle-registration
- [V30] Transport Victoria, Roadworthy certificate (P, search summary; page returned 403): https://transport.vic.gov.au/road-and-active-transport/registration-and-licensing/registration/roadworthy-certification/roadworthy-certificate
- [V31] California Bureau of Automotive Repair, Smog Check (P, opened): https://www.bar.ca.gov/smog-check
- [V32] California DMV, Smog inspections (P, opened): https://www.dmv.ca.gov/portal/vehicle-registration/smog-inspections/
- [V33] California DMV, Vehicle registration renewal (P, opened): https://www.dmv.ca.gov/portal/vehicle-registration/vehicle-registration-renewal/
- [V34] Texas DPS, "Vehicle Safety Inspection Program Changes Now in Effect" (P, search summary; connection reset): https://www.dps.texas.gov/news/vehicle-safety-inspection-program-changes-now-effect
- [V35] Shory, "Mulkiya renewal process in Dubai" (S, search-result title only, used for the term): https://www.shory.com/car-insurance/blog/mulkiya-renewal-process-in-dubai
- [V36] DD News (India's public broadcaster), "Govt revises PUC certificate validity, extends renewal intervals for newer BS-VI vehicles" (P-adjacent, search summary): https://ddnews.gov.in/en/govt-revises-puc-certificate-validity-extends-renewal-intervals-for-newer-bs-vi-vehicles/

### 2. Insurance

**Waves today: Partial.** Insurance that pays back is an investment type, `insurance_linked` (`packages/core/src/personal/types.ts:219`); the add form asks "Do you get money back at the end?" and otherwise says "Then it stays a normal bill, not an investment" (`apps/mobile/src/i18n/wealth.ts:350-351`, `apps/mobile/src/lib/investmentForm.ts:51`). The household bill picker has a yearly `insurance` entry filed under Health (`packages/core/src/group/household.ts:253`). The word "insurance" files an expense under Health (`packages/core/src/category/categories.ts:300`).

**Missing.** A policy record: insurer, policy number, type, who is covered, sum insured, nominee, renewal date, the paper, claim notes.

**Recommended v1 (effort S to M, value H).** One card per policy on the shared parts: type (health, life, vehicle, home, travel, other), insurer, who is covered, premium and how often (this creates the recurring bill, as the investment flow does today), renewal date with reminders 30 and 7 days before, one paper slot. Sum insured, nominee and a claims phone number are optional. A vehicle policy and that vehicle's insurance renewal are the same record. Claims in v1 are a dated note, nothing more.

**Leave out.** Pulling policies from insurers or repositories, comparing or buying cover, filing claims, tax sums.

**Design references.** Lloyds "Policy details": days remaining, provider, end date, level of cover, amount, how often, policy number ([Mobbin](https://mobbin.com/screens/511cb48c-10ac-47eb-92c0-29469c70cd57)). State Farm: a policies list above one billing card with the due date ([Mobbin](https://mobbin.com/screens/d394b371-1557-4a06-b2d1-ca4c431cd2f1)). Zocdoc: plan, member ID and "Upload insurance card" ([Mobbin](https://mobbin.com/screens/6d2492ae-f25f-435f-bfe0-ae6da142feab)).

**What leading apps offer.**

**1. Jobs (ranked; the order is my judgement)**

1. **Never let a policy lapse**: renewal date plus a reminder [I1][I6].
2. **Find the policy paper fast**, for the family too, even after a death [I2][I5][I6].
3. **Start a claim and follow it** [I1][I6].

**2. Apps**

- **ACKO** (India, insurer): policies and health e-cards in the app; "Renew instantly with timely reminders every year"; register a claim, "Track claim status, get repair updates". Family members and document storage are not mentioned on the page [I1].
- **Policybazaar** (India, marketplace): Policies tab, download the policy, expired policies kept (for tax filing), renew; claim help is support only, the insurer settles [I2][I3][I4].
- **e-Insurance Account** (India, IRDAI insurance repositories): "free of cost", one per person, holds life, health, general and annuity policies; an authorised representative gets access when the holder dies [I5].
- **MyAviva** (UK, insurer): all policies in one overview, policy documents, renewal dates and reminders, make a claim or check its status; not every feature for every product [I6].
- **Monarch** (US, budgeting): insurance is only a recurring bill that its Recurring view detects; no policy record (sum insured, nominee, claims) appears in the pages seen [I7].
- Not checked in this run: Ditto, the NSDL NIR and CAMS Bima Central apps, IRDAI's DigiLocker circular, any US policy-wallet app.

**3. Regional**

- **IN**: yearly renewal [I1]. _Section 80D_ health-premium deduction: Rs 25,000, or Rs 50,000 for senior citizens, old tax regime. Secondary sources say it became _Section 126_ of the Income-tax Act, 2025 from 1 April 2026; the Act text was not checked [I8][I9].
- **US**: Marketplace _Open Enrollment_ is November 1 to January 15; enrol by December 15 for cover from January 1; otherwise only with a _Special Enrollment Period_ [I10]. State-run exchanges: not verified.
- **UK**: _auto-renewal_: firms must say a policy will auto-renew and make stopping it easy; a home or motor renewal price cannot exceed the equivalent new-customer price (since 1 January 2022) [I11]. Usual 12-month term: not verified.
- **UAE**: since 1 January 2025 employers must buy health cover before a _residency permit_ is issued or renewed, in every emirate [I12][I13].
- **AU**: _Medicare levy surcharge_: 1% to 1.5% extra tax above AUD 105,000 (single) or AUD 210,000 (family) in 2026-27, reported as the penalty for having no private hospital cover [I14].

**4. Table stakes vs delighters**

- **Table stakes** (ACKO, Policybazaar, MyAviva): policy list, document download, renewal reminder, claim start and status.
- **Delighters**: a named person sees every policy after a death (eIA); expired policies kept for tax filing (Policybazaar); repair updates during a motor claim (ACKO); saving a twelfth of a yearly premium each month (Monarch blog [I15]).

**5. Simplest v1**

One card per policy: type, insurer, who is covered, premium, renewal date, and a photo or PDF of the policy; sum insured and nominee optional. Reminders 30 and 7 days before renewal; the premium shows as a recurring bill; one regional hint line under the date.

Leave out on purpose: pulling policies from insurers, repositories or DigiLocker; comparing or buying cover; filing claims; tax sums.

**Sources: Insurance**

- [I1] ACKO insurance app page (P, opened): https://www.acko.com/insurance-app/
- [I2] Policybazaar, "How to Download a Health Insurance Copy from Policybazaar?" (P, search summary): https://www.policybazaar.com/health-insurance/articles/how-to-download-health-insurance-copy-from-policybazaar/
- [I3] Policybazaar insurance app page (P, search summary): https://www.policybazaar.com/insurance-app/
- [I4] Policybazaar, App Store India listing (P, search summary): https://apps.apple.com/in/app/policybazaar-compare-buy-save/id956740142
- [I5] IRDAI policyholder site, Insurance Repositories (P, opened): https://policyholder.gov.in/web/guest/irs
- [I6] Aviva, "The MyAviva app" (P, search summary; a direct fetch of aviva.co.uk/myaviva/ returned 403): https://www.aviva.co.uk/myaviva-app/
- [I7] Monarch, "Track recurring bills and subscriptions" (P, search summary): https://www.monarch.com/blog/track-recurring-bills-and-subscriptions
- [I8] Income Tax Department, Section 80D (P, search summary; still shows the 1961 Act): https://www.incometaxindia.gov.in/w/section-80d-63
- [I9] ClearTax, "Section 126 of Income Tax Act 2025" (S, search summary): https://cleartax.in/s/section-126-income-tax-act-2025
- [I10] HealthCare.gov, Dates and deadlines (P, opened; the page banner says "Enroll for 2027 now" but the date bullets name no plan year): https://www.healthcare.gov/quick-guide/dates-and-deadlines/
- [I11] FCA press release, "FCA confirms measures to protect customers from the loyalty penalty in home and motor insurance markets" (P, search summary; status in 2026 not confirmed): https://www.fca.org.uk/news/press-releases/fca-confirms-measures-protect-customers-loyalty-penalty-home-motor-insurance-markets
- [I12] MOHRE, Health insurance scheme (P, search summary): https://mohre.gov.ae/en/media-center/awareness-and-guidance/health-insurance-scheme.aspx
- [I13] u.ae, Getting a health insurance (P, search summary): https://u.ae/en/information-and-services/health-and-fitness/Healthcare-access-and-insurance/getting-a-health-insurance
- [I14] ATO, Medicare levy surcharge income, thresholds and rates (P, search summary; a direct fetch of ato.gov.au returned 403; the summary warned the 2026-27 figures rested on a Budget measure that was not yet law when published; the "no hospital cover" condition comes from result titles, not the ATO text): https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy-surcharge/medicare-levy-surcharge-income-thresholds-and-rates
- [I15] Monarch, "Planning for the unexpected: non-monthly expenses" (P, search summary): https://www.monarch.com/blog/planning-for-the-unexpected-non-monthly-expenses
- Could not be read: Policybazaar's Google Play listing (loaded without its text): https://play.google.com/store/apps/details?id=com.policybazaar

### 3. Documents vault

**Waves today: Partial, rentals only.** A rental property keeps papers on the phone in named slots: agreement, tenant ID, move-in photos, police verification in India, and custom slots (`apps/mobile/src/lib/propertyDocsPure.ts:114-122`). The files are copied into the app's private folder and "nothing is uploaded" (`apps/mobile/src/lib/propertyDocs.ts:1-5`). Receipts on entries are separate: a photo in a private bucket that only the owner can open (`packages/core/src/personal/types.ts:87-92`).

**Missing.** A place for a person's own papers (passport, licence, visa, ID cards, certificates). An expiry date on a paper. Any backup: nothing under `apps/mobile/src/lib/backup/` refers to these files, so a lost phone loses them.

**Recommended v1 (effort S, value H).** A Documents list: name, whose it is, a photo or PDF, an optional expiry date that becomes a renewal. Slots suggested by region as hints only (Aadhaar and PAN, Emirates ID and visa, Medicare card, and so on). Files stay on the phone behind the app lock. One line says a photo is not the official copy and names the local official wallet. Offer to include the files in the encrypted Drive backup, or say plainly that they are not backed up. When this exists, the licence record from #1933 should become one of its documents.

**Leave out.** Reading numbers off IDs, cloud sync, share links, fetching or verifying papers from a government.

**What leading apps offer.**

**1. Jobs (ranked; the order is my judgement)**

1. **Show the paper when asked**: ID, licence or policy on the phone, and accepted [D1][D6][D12].
2. **Get warned before it expires** [D11][D9].
3. **Let the right family member reach it** [D10][D8].

**2. Apps**

- **DigiLocker** (India, government): documents _issued_ into it are "at par with original physical documents" (Rule 9A); scans you upload yourself are not treated as originals [D1][D2].
- **UAE Pass** (UAE, government): Documents section: request official digital copies (Emirates ID, driving licence, residence visa), share them by email or WhatsApp, prove them by QR code through UAE Verify [D6][D7][D8].
- **myGov app wallet** (Australia, government): digital Medicare card, Centrelink concession cards, organ donor card, with a QR check; carrying the physical card is still advised [D13].
- **Apple Wallet** (US): a state licence or ID in some states only (13 to 16, sources differ) and a passport-based Digital ID since November 2025; works at eligible TSA checkpoints, does not replace the card [D3]. Google Wallet: not checked.
- **Trustworthy** (US, private): IDs, wills, policies, deeds; "Automatically rescue important documents from your email"; "Intelligent Reminders"; you "decide who can access it"; "AES-256 encryption and multi-factor authentication". Prices, offline use and access after a death are not on the page [D10].
- **1Password** (global, private): Watchtower flags licences, cards and memberships 2 months before expiry and passports 10 months before; any item can carry an expiry date [D11].

**3. Regional**

- **IN**: only a DigiLocker-_issued_ document equals the original; a photo does not [D1][D2].
- **US**: phone IDs depend on the state; keep the physical card [D3].
- **UK**: _GOV.UK Wallet_: the digital Veteran Card is live; the digital driving licence was in private testing in January 2026 and, per a third-party guide, still not public on 18 September 2026 [D4][D5]. gov.uk/wallet itself was not opened.
- **UAE**: _Emirates ID_: renew within 30 days of expiry, then AED 20 a day up to AED 1,000 [D9].
- **AU**: the NSW _Digital Driver Licence_ is legal across NSW and optional; hold the plastic card when driving outside NSW [D12].

**4. Table stakes vs delighters**

- **Table stakes**: government wallets hold official copies that others check by QR code [D6][D13]; private vaults hold any file behind encryption and a second login step, opened to chosen people [D10].
- **Delighters**: expiry warnings timed by document type (1Password) [D11]; pulling documents out of email (Trustworthy) [D10]; legal equality with the original (DigiLocker) [D1].

**5. Simplest v1**

A list of documents: name, whose it is, a photo or PDF, an expiry date. Reminders timed by type (passport many months ahead, the rest two months, as 1Password does). Files stay on the phone behind the app lock. One line says a photo is not the official copy and names the local official wallet.

Leave out on purpose: fetching or verifying documents from governments, share links, email import, e-signing, cloud sync. Offline access in the apps above: not verified.

**Sources: Documents vault**

- [D1] DigiLocker circular on Rule 9A (P, search summary): https://digilocker.gov.in/assets/img/Circulars/DL%20Circular.pdf
- [D2] Setu support, "Are DigiLocker-issued documents, treated as originals under Rule 9A, acceptable for verification process?" (S, search summary): https://support.setu.co/support/solutions/articles/81000419889-are-digilocker-issued-documents-treated-as-originals-under-rule-9a-acceptable-for-verification-proces
- [D3] 9to5Mac, "iPhone driver's licenses: here are all the states working on support", 20 Jan 2026 (S, search summary, read together with MacRumors results; Apple's own list was not opened): https://9to5mac.com/2026/01/20/iphone-drivers-licenses-here-are-all-the-states-working-on-support/
- [D4] GDS blog, "Making the government's first digital wallet a reality", 21 Jan 2026 (P, search summary): https://gds.blog.gov.uk/2026/01/21/making-the-governments-first-digital-wallet-a-reality/
- [D5] passrates.uk, digital driving licence guide, "updated 18 September 2026" (S, search summary): https://passrates.uk/guide/digital-driving-licence-uk
- [D6] u.ae, The UAE Pass app (P, search summary): https://u.ae/en/about-the-uae/digital-uae/digital-transformation/platforms-and-apps/the-uae-pass-app
- [D7] u.ae, UAE Verify (P, search summary): https://u.ae/en/about-the-uae/digital-uae/digital-transformation/platforms-and-apps/uae-verify
- [D8] Gulf News, "How to convert your Residence Visa, driving licence and Emirates ID into 'trusted digital documents'" (S, search summary): https://gulfnews.com/living-in-uae/ask-us/how-to-convert-your-residence-visa-driving-licence-and-emirates-id-into-trusted-digital-documents-1.1646400196772
- [D9] u.ae, Renewing Emirates ID (P, search summary, for the 30 days); the AED 20 a day and AED 1,000 cap are from Gulf Today (S, search summary): https://u.ae/en/information-and-services/visa-and-emirates-id/emirates-id/renewing-emirates-id- and https://gulftoday.ae/news/2023/01/23/dhs20-per-day-fine-for-delayed-application-to-renew-id-card
- [D10] Trustworthy home page (P, opened): https://www.trustworthy.com/
- [D11] 1Password support, Watchtower (P, opened): https://support.1password.com/watchtower/
- [D12] Service NSW, NSW Digital Driver Licence (P, search summary): https://www.service.nsw.gov.au/nsw-digital-driver-licence
- [D13] Services Australia, How to get a digital Medicare card (P, search summary): https://www.servicesaustralia.gov.au/how-to-get-digital-medicare-card

### 4. Credit cards

**Waves today: Partial.** An entry can say it was paid by card (`packages/core/src/personal/types.ts:78-81`). Personal home shows the month's credit-card spend and count (`apps/mobile/src/lib/personalMonthBreakdown.ts:22-68`, `apps/mobile/src/app/(tabs)/me.tsx:1175-1223`). The SMS parser knows a card-bill payment from a purchase (`packages/core/src/sms/vocabulary.ts:796-813`).

**Missing.** A card: its name, due day, statement day, this month's bill, a reminder, spend per card.

**Recommended v1 (effort S, value H).** A card is a name, the last four digits, a statement day and a due day. Each month ask "How much is this bill?", show "Pay X by 14 Dec", remind three days before and on the day, tick it when paid. Paying the bill is recorded as a transfer, not as spending, because the purchases are already counted.

**Leave out.** Reading statements from SMS, email or PDF, bank linking, paying inside the app, credit score, reward points.

**What leading apps offer.**

**1. Jobs**

1. Never miss a payment: every card's statement amount, minimum due and due date in one list, with a reminder [C1][C3].
2. See what the bill is made of: spend by category, recurring charges, hidden or duplicate charges [C1][C4][C5].
3. Watch credit health: utilisation per card and credit score [C4][C6][C1].

**2. Apps**

- **CRED (India)**: manages multiple cards, automatic bill reminders, bill payment, "spot hidden charges & duplicate spends", "smart statements", credit score history. Membership needs a score of 750 or more [C1]. Statement analysis needed the user's approval to read Gmail (secondary, 2018) [C8].
- **axio, formerly Walnut (India)**: reads transactional SMS on the phone to detect spends and bills; "never miss your credit card dues"; cards, bank accounts and wallets in one view [C2].
- **Monarch (US)**: Bill Sync shows statement balance, minimum due and due date for cards and loans, reminds before the due date and marks the bill paid. The data comes from one authorisation to the credit report (partner Spinwheel), not from the bank login [C3].
- **Copilot (US; iPhone, iPad, Mac, web)**: each card shows balance and "utilized" percentage; subscriptions and recurring charges are listed [C4].
- **Rocket Money (US)**: finds recurring charges, cancels eligible subscriptions on paid plans, full credit report with change alerts, bill negotiation [C5][C6][C7].
- **Emma (UK)**: 2 bank logins on the free plan; credit score from Plus, credit report from Pro [C10].
- **Frollo (Australia)**: links credit card and loan accounts through Open Banking (CDR), tracks recurring bills and due dates; free [C11].

**3. Regional**

- IN: the statement carries "Total Amount Due" and "Minimum Amount Due"; a late fee or bureau report is allowed only after 3 days past due; the holder may change the billing cycle at least once [C12]. Bill payments through third-party apps route through BBPS since 1 July 2024 (secondary) [C9].
- US: the statement must reach the holder at least 21 days before the due date [C13].
- UK: "persistent debt": the issuer must contact the holder at 18 months and offer a repayment plan at 36 months [C14]. Section 75 makes the issuer jointly liable for purchases over £100 and up to £30,000 [C15].
- UAE: cards only for annual income of AED 60,000 or more, or an equal pledged deposit; a monthly statement is mandatory [C16].
- AU: since 1 January 2019 a new limit must be repayable within three years [C17].

**4. Table stakes vs delighters**

- Table stakes: all cards in one list, current balance, due reminder, categorised spend, recurring-charge list.
- Delighters: hidden-charge detection (CRED); minimum due read from the credit report (Monarch); cancellation and negotiation done for the user (Rocket Money); utilisation per card (Copilot); best card per purchase and offers without linking a bank (CardPointers, a specialist app) [C18].
- Reward-point balances and annual-fee reminders: none of the general leaders' pages above advertised them. Not verified either way.

**5. Simplest v1**
A card is a name, last four digits, statement day and due day. Each month ask one question: "How much is this bill?" Then show "Pay ₹X by 14 Dec", remind three days before and on the day, and tick it when paid. Expenses already tagged to the card give spend by card with no extra work.
Leave out on purpose: SMS, email or PDF statement parsing, bank linking, in-app payment, credit score, reward points, utilisation maths.

**Sources**

- [C1] CRED, Google Play listing (primary): https://play.google.com/store/apps/details?id=com.dreamplug.androidapp
- [C2] axio: Income & Expense Tracker, Google Play listing (primary): https://play.google.com/store/apps/details?id=com.daamitt.walnut.app
- [C3] Monarch, "Introducing Bill Sync" (primary): https://www.monarch.com/blog/introducing-bill-sync
- [C4] Copilot Money, home page (primary): https://www.copilot.money/
- [C5] Rocket Money, Manage subscriptions (primary): https://www.rocketmoney.com/feature/manage-subscriptions
- [C6] Rocket Money, Credit score (primary): https://www.rocketmoney.com/feature/credit-score
- [C7] Rocket Money, Lower your bills (primary): https://www.rocketmoney.com/feature/lower-your-bills
- [C8] YourStory, "Kill the bill with Kunal Shah's CRED" (secondary, 2018): https://yourstory.com/2018/12/app-friday-kunal-shah-cred
- [C9] Business Standard, "Credit card users can still use third-party apps for repayment" (secondary, July 2024): https://www.business-standard.com/finance/personal-finance/credit-card-users-can-still-use-third-party-apps-for-repayment-know-more-124070100588_1.html
- [C10] Emma, Compare plans (primary): https://emma-app.com/plans/compare-emma-plans
- [C11] Frollo, App Store listing, Australia (primary): https://apps.apple.com/au/app/frollo/id1179563005
- [C12] Reserve Bank of India, Master Direction: Credit Card and Debit Card, Issuance and Conduct Directions, 2022 (official): https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12300
- [C13] US Consumer Financial Protection Bureau, Regulation Z §1026.5(b)(2)(ii) (official): https://www.consumerfinance.gov/rules-policy/regulations/1026/5/
- [C14] UK Financial Conduct Authority, "New credit card rules introduced by the FCA" (official): https://www.fca.org.uk/news/press-releases/new-credit-card-rules-introduced-fca
- [C15] UK Consumer Credit Act 1974, section 75 (official): https://www.legislation.gov.uk/ukpga/1974/39/section/75
- [C16] Central Bank of the UAE Rulebook, Article (5) Credit Cards (official): https://rulebook.centralbank.ae/en/rulebook/article-5-credit-cards
- [C17] ASIC media release 18-257MR, three-year period for credit card assessments (official): https://asic.gov.au/about-asic/news-centre/find-a-media-release/2018-releases/18-257mr-asic-prescribes-three-year-period-for-credit-card-responsible-lending-assessments/
- [C18] CardPointers, home page (primary): https://cardpointers.com/

### 5. Subscriptions

**Waves today: Partial.** Recurring rules exist (`packages/core/src/personal/types.ts:103-135`). A list of 35 known services, 13 of them subscriptions, names what a charge is (`packages/core/src/personal/services/catalog.ts:95`). One saving tip counts subscriptions and opens Recurring (`packages/core/src/personal/plan.ts:257`, `apps/mobile/src/components/PersonalPlanCards.tsx:79, 158`). "Ask about my spending" lists them for Pro users (`apps/mobile/src/app/personal/ask.tsx:221`). A detector that finds repeating payments in the ledger is in core (`packages/core/src/personal/services/detect.ts:232`, PR #925) and no screen calls it.

**Missing.** A subscriptions list with totals. A trial-end date. "We found these in your entries".

**Recommended v1 (effort S, value M).** A Subscriptions filter on Recurring: each row with its next charge, and the total per month and per year on top. A "free trial ends on" date as a renewal with a reminder three days before. Suggestions from the existing detector, each added with one tap.

**Leave out.** Cancelling for the user, price-rise detection, bank linking.

**What leading apps offer.**

**1. Jobs**

1. Show everything I pay for on repeat, with the next charge date and the total. Rocket Money "scans your transactions to identify recurring charges and subscriptions automatically" [1]; Bobby shows upcoming bills and total subscription spend [3].
2. Warn me before a renewal, a trial ending or a price rise. Emma: "Get real-time alerts when subscription prices increase" [4]; RBI requires a notice "at least 24 hours prior" to each auto-debit [10].
3. Help me cancel. Rocket Money's team "works with the provider to shut the subscription down" (Premium plans) [1].

**2. Apps**

- **Rocket Money (US)**: finds subscriptions from linked accounts by merchant, amount and billing cycle; the free plan lists them; cancellation is in Premium plans, covers "over 1,000 services", and "does not guarantee cancellations" [1]. It alerts when a price rises by more than $1.99 and more than 5% [2]. It was Truebill until August 2022 [13].
- **Bobby (iPhone)**: manual tracker. Pick a preset service or "create your own custom subscriptions"; it "notifies you when a bill is due"; totals; many currencies with daily exchange rates; free with unlocks from $0.99; 4.7 stars from 8K ratings [3].
- **Emma (UK)**: bills and subscriptions in one place; price-rise alerts; "Cancel what you don't need in a few taps" [4].
- **Monarch (US)**: recurring merchants found from transaction patterns; calendar or list view; reminders; no in-app cancel described [5].
- **Copilot (US)**: shows "every subscription and recurring charge" [6]. Price-hike alert: not verified.
- **Apple and Google Play**: a subscriptions list with self-serve cancel. Apple says to cancel a trial at least 24 hours before it ends [7]; Google Play also lets users pause or change the payment method [8].
- **Google Pay (IN, UPI AutoPay)**: a bank notice 24 hours before each debit; pause or cancel from that reminder; revoke with UPI PIN [9].
- Not verified: subscription trackers in CRED and Jupiter; "Subby" on Android (several unrelated apps share the name [18]). Fi wound down its banking services in 2026 [12].

**3. Regional**

- **IN**: RBI E-mandate Framework 2026 (cards, wallets, UPI): notice at least 24 hours before a debit, the right to opt out of one debit or the whole mandate, no extra authentication up to ₹15,000 per debit (₹1,00,000 for insurance, mutual funds, credit card bills) [10]. Seeing or moving all UPI mandates across apps: unverified, secondary sources conflict [11].
- **US**: the FTC "click-to-cancel" rule was struck down on 8 July 2025; the FTC restarted rulemaking in 2026; the older ROSCA law is still enforced [14].
- **UK**: new rules (renewal and trial-end reminders, easy cancelling, 14-day cooling-off) apply to contracts from 1 January 2027 per law firms [16]; GOV.UK had said spring 2027 [15].
- **UAE**: not verified.
- **AU**: "unfair trading practices and subscription traps will be banned from 1 July 2027" [17].

**4. Table stakes vs delighters**

- Table stakes: a list with next charge date, a total, and a reminder before renewal (Rocket Money, Bobby, Emma, Monarch) [1][3][4][5].
- Delighters: someone cancels for you (Rocket Money only) [1]; price-rise alerts (Rocket Money, Emma) [2][4]; totals across currencies (Bobby) [3].
- Auto-detection always depends on a linked bank account [1][5]; Bobby's manual list is the only approach here that works without one [3].

**5. Simplest v1**
A manual list like Bobby's: pick a service from a preset list or type a name, then amount, next renewal date and cycle (monthly / yearly), with an optional "free trial ends on" date. Show "per month" and "per year" totals. Send one reminder 3 days before a renewal or trial end.

Leave out on purpose: detection from bank or SMS, cancelling on the user's behalf, price-rise detection, per-service cancel guides.

**Sources**

1. Rocket Money, "Manage subscriptions" [F, P] https://rocketmoney.com/feature/manage-subscriptions
2. Rocket Money, "Is There an App That Can Tell Me When My Subscription Price Increased?" [F, P] https://www.rocketmoney.com/learn/personal-finance/is-there-an-app-that-can-tell-me-when-my-subscription-price-increased
3. Bobby - Track subscriptions, App Store listing (version 3.10.4, 12/09/2025) [F, P] https://apps.apple.com/app/bobby-track-subscriptions/id1059152023
4. Emma, "Take control of your subscriptions" [F, P] https://emma-app.com/features/recurring-payments/
5. Monarch, "Recurring" [F, P] https://www.monarch.com/features/recurring
6. Copilot, pricing page [F, P] https://copilot.money/pricing/
7. Apple Support, "If you want to cancel a subscription from Apple" [F, P] https://support.apple.com/en-us/118428
8. Google Play Help, "Cancel, pause or change a subscription on Google Play" [F, P] https://support.google.com/googleplay/answer/7018481
9. Google Pay Help (India), "Manage AutoPay" [F, P] https://support.google.com/pay/india/answer/10452280?hl=en
10. Reserve Bank of India, "Digital Payments – E-mandate Framework, 2026" (RBI/DPSS/2026-27/396, 21 April 2026) [F, P] https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13374&Mode=0
11. Inc42, "NPCI To Let Users Port UPI AutoPay Mandates Across Apps: Report" [S, 2nd] https://inc42.com/buzz/npci-to-let-users-port-upi-autopay-mandates-across-apps-report/ ; Razorpay docs, "AutoPay interoperability" [S, 2nd] https://razorpay.com/docs/payments/recurring-payments/autopay-interoperability
12. TechCrunch, "India neobank Fi winds down banking services on its platform" (11 March 2026) [S, 2nd] https://techcrunch.com/2026/03/11/india-neobank-fi-winds-down-banking-services-on-its-platform
13. Rocket Money Help, "Why is Truebill becoming Rocket Money?" [S, P] https://help.rocketmoney.com/en/articles/6445754-rocket-money-rebrand-faqs
14. Gibson Dunn, "FTC Restarts Negative Option Rulemaking After Eighth Circuit Vacatur; Enforcement Under ROSCA Continues" [S, 2nd] https://gibsondunn.com/ftc-restarts-negative-option-rulemaking-after-eighth-circuit-vacatur-enforcement-under-rosca-continues/
15. GOV.UK, "Consumers to save around £400 million every year from government crackdown on costly subscription traps" [S, P] https://www.gov.uk/government/news/consumers-to-save-around-400-million-every-year-from-government-crackdown-on-costly-subscription-traps
16. Stephenson Harwood, "Subscription reforms brought forward to January 2027: is your business ready?" [S, 2nd] https://www.stephensonharwood.com/insights/subscription-reforms-brought-forward-to-january-2027-is-your-business-ready/
17. Australian Treasury ministers, "Unfair trading tricks and traps to be banned" (2 July 2026) [F, P] https://ministers.treasury.gov.au/ministers/andrew-leigh-2025/media-releases/unfair-trading-tricks-and-traps-be-banned
18. AlternativeTo, "Subby" [S, 2nd] https://alternativeto.net/software/subby/about

### 6. Renting as a tenant

**Waves today: Partial.** Rent is one bill preset (`packages/core/src/group/household.ts:162`) and one keyword. Everything Waves knows about a tenancy is on the landlord's side (`packages/core/src/personal/types.ts:296-318`).

**Missing.** Deposit paid, lease start and end, landlord contact, a receipt per payment, the date a rise is due.

**Recommended v1 (effort S, value M).** A "My rented home" card that mirrors the tenancy fields: rent and due day (the existing rule), landlord name and phone, lease dates with a reminder 90 days before the end, deposit paid. "Paid" logs the payment and makes a receipt to share. India hint: add the landlord's PAN when yearly rent passes Rs 1 lakh; one receipt per month for HRA. Reuse the paper slots for the agreement and move-in photos.

**Leave out.** Paying rent through the app, TDS, rent-rise calculators, anything for the landlord (it exists).

**What leading apps offer.**

**1. Jobs**

1. Pay rent on time and keep proof of every payment. NoBroker calls a rent receipt "a vital piece of document for claiming the HRA exemption" [1]; RentRedi keeps "Lease, receipts, payment history" in one app [4].
2. Know the lease dates and what a rent rise may legally be. England: a landlord "can only increase the rent once a year" with at least 2 months' notice [8]; NSW: once every 12 months with 60 days' written notice [10].
3. Get the deposit back. England: the deposit must go into an approved scheme "within 30 days" and be returned "within 10 days" of agreeing the amount [7].

**2. Apps**

- **NoBroker (IN)**: rent receipt generator: tenant and owner names, rent, owner PAN, address and period in, a printable PDF out [1]. NoBroker Pay sends rent by card or UPI and issues a receipt per payment [2].
- **Housing.com (IN)**: "Pay on Credit" for house rent, office rent and tuition fees by credit card; "Get an auto-generated receipt and invoice for every payment"; fee shown before confirming; no reminders mentioned [3].
- **CRED RentPay (IN)**: launched April 2020; CRED, PhonePe and Paytm stopped credit-card rent payments in September 2025 after new RBI payment-aggregator rules [5]. Status today: not verified.
- **RentRedi (US)**: the landlord invites the tenant. Autopay, a reminder before the due date, automatic late fees, on-time rent reported to three credit bureaus, maintenance requests with photos or video, renters insurance, cash payment at 90,000+ shops [4].
- **Bilt (US)**: rent paid through the Bilt Payment Center at partner properties (bank transfer, credit or debit card), points for on-time rent, free reporting to three credit bureaus [6].
- **Avail (US)**: page could not be fetched; not verified.
- **Budgeting apps**: in the pages I read, rent is only a recurring bill; none stores a lease, a deposit or move-in photos (see Monarch in Subscriptions source 5).

**3. Regional**

- **IN**: rent receipts support the HRA claim; landlord PAN is mandatory when annual rent exceeds ₹1 lakh; from 1 April 2026 Form 124 replaces Form 12BB and asks for the relationship with the landlord [12]. A tenant deducts 2% TDS when rent exceeds ₹50,000 a month [13]. Cash receipts above ₹5,000 need a revenue stamp [1].
- **US**: rules are set by each state. California: deposit capped at one month's rent since 1 July 2024, returned within 21 days with an itemised statement [11].
- **UK (England)**: three approved deposit schemes [7]. Since 1 May 2026 tenancies have no end date, rent rises need Form 4A, and rent in advance is capped at 1 month [8].
- **UAE (Dubai)**: the tenancy is registered in Ejari [14]; a rent change needs 90 days' notice before renewal and must fit the RERA index [15]; rent is usually paid by 1 to 12 post-dated cheques; deposit is commonly 5% (unfurnished) or 10% (furnished) of annual rent [16].
- **AU (NSW)**: "Rental bond of no more than 4 weeks rent", paid through Rental Bonds Online; rent in advance of no more than 2 weeks [9].

**4. Table stakes vs delighters**

- Table stakes: a record of each rent payment with a receipt (NoBroker, Housing.com, RentRedi) [1][3][4].
- Delighters: rent builds a credit score (RentRedi, Bilt) [4][6]; reward points on rent (Bilt) [6]; photo or video maintenance requests (RentRedi) [4].
- Gap: no app I read lets a tenant alone track the deposit, the notice window or move-in photos; those sit in government schemes [7][9] or landlord-led apps [4].

**5. Simplest v1**
A "My rented home" card: monthly rent, due day, landlord name and phone, lease start and end, deposit amount. A reminder before the due day. Tapping "Paid" logs the payment and makes a rent receipt to share (India hint: add landlord PAN; one receipt per month for HRA). One more reminder 90 days before the lease ends.

Leave out on purpose: paying rent through the app (regulated; see [5]), credit reporting, TDS filing, rent-rise calculators, move-in photo albums, anything for landlords.

**Sources**

1. NoBroker, "Create Rent Receipts" (online rent receipt generator) [F, P] https://www.nobroker.in/online-rent-receipt-generator/
2. NoBroker blog, "NoBroker rent payment" [S, P] https://www.nobroker.in/blog/nobroker-rent-payment
3. Housing.com, "Pay your rent using credit card" (Pay on Credit) [F, P] https://housing.com/edge/pay-rent
4. RentRedi, tenants page [F, P] https://rentredi.com/tenants
5. Entrackr, "CRED, PhonePe, Paytm stop rent payments via credit cards" [S, 2nd] https://entrackr.com/news/cred-phonepe-paytm-stop-rent-payments-via-credit-cards-10474094 ; Business Standard, "PhonePe, Paytm, Cred end rent service as RBI tightens payment rules" [S, 2nd] https://www.business-standard.com/finance/personal-finance/phonepe-paytm-cred-end-rent-service-as-rbi-tightens-payment-rules-125091800422_1.html ; launch date: The News Minute, "CRED launches new products, now allows members to pay rent using their credit cards" [S, 2nd] https://www.thenewsminute.com/atom/cred-launches-new-products-now-allows-members-pay-rent-using-their-credit-cards-123011
6. Bilt Support, "What is Bilt" [F, P] https://support.biltrewards.com/hc/en-us/articles/15792165456525-What-is-Bilt
7. GOV.UK, "Tenancy deposit protection" [F, P] https://www.gov.uk/tenancy-deposit-protection
8. GOV.UK, "Renters' Rights Act: overview for tenants" [F, P] https://www.gov.uk/guidance/renters-rights-act-overview-for-tenants
9. NSW Government, "Costs at the start of a residential tenancy" [F, P] https://www.nsw.gov.au/housing-and-construction/rules/costs-at-start-of-a-residential-tenancy
10. NSW Government, "Tenants and rent increases" [F, P] https://www.nsw.gov.au/housing-and-construction/renting-a-place-to-live/rent-increases
11. California Courts Self-Help Guide, "Guide to security deposits in California" [S, P] https://selfhelp.courts.ca.gov/guide-security-deposits ; California Attorney General, "Know Your Rights: Security Deposits" [S, P] https://www.oag.ca.gov/system/files/media/Know-Your-Rights-Security-Deposits-English.pdf
12. Angel One, "New HRA Rules From April 1, 2026: PAN and Rent Proof Now Mandatory" (1 April 2026) [F, 2nd; the article does not say whether the rules were draft or notified, and no official page was read] https://www.angelone.in/news/taxation/new-hra-rules-from-april-1-2026-pan-and-rent-proof-now-mandatory
13. Income Tax Department, "TDS on rent by certain individual or HUF" [S, P; the page returned 403 when opened] https://www.incometaxindia.gov.in/w/tds-on-rent-by-certain-individual-or-huf
14. Dubai Land Department, "Register / Renew Tenancy Contract" [S, P] https://dubailand.gov.ae/en/eservices/register-renew-tenancy-contract
15. Khaleej Times, "Dubai: 90-day notice must for rent hikes even under smart rental index, DLD clarifies" [S, 2nd] https://www.khaleejtimes.com/business/property/rents-in-dubai-landlords-must-give-90-day-notice-to-increase-rates-under-new-rental-index
16. Gulf News, "How to pay rent in Dubai: Top 3 payment methods for tenants" [S, 2nd] https://gulfnews.com/living-in-uae/housing/how-to-pay-rent-in-dubai-top-3-payment-methods-for-tenants-1.500425918

### 7. Warranties and receipts for big purchases

**Waves today: No.** An entry can carry one receipt photo (`packages/core/src/personal/types.ts:87-92`, `apps/mobile/src/components/PersonalReceiptRow.tsx`). The word "warranty" appears in no app source file.

**Recommended v1 (effort S, value M).** A "keep for warranty" switch on any expense: the receipt photo, a warranty length, an optional service phone number, and one reminder a month before it ends. Hint line per region: in the UK and Australia legal rights can outlast the warranty; in India note the installation date and any AMC.

**Leave out.** Reading receipts automatically, product lookups, selling extended cover, a home inventory with values.

**What leading apps offer.**

**1. Jobs (ranked; the order is my judgement)**

1. **Prove the purchase**: the receipt "proves the date you bought the product", for a warranty, return or insurance claim [W7][W1].
2. **Know when cover ends**: a reminder before the warranty or return window closes [W3][W4].
3. **Get it fixed**: who to call and how to raise a service request [W12].

**2. Apps**

- **HomeZada** (US): home inventory with "unlimited digital photos, documents, receipts" [W2]; a Household Inventory PDF "that you could send to your insurance agent"; spreadsheet export; free Essential plan, Premium USD 99 a year [W1]. Warranty tracking: not verified.
- **Small warranty trackers** (Warrantly, Warranty Wallet and a dozen like them): scan the receipt, read out merchant, date and total, remind before expiry (Warrantly: 1 to 90 days), some also for return and repair deadlines. No download figures were found, so no leader with proven traction [W3][W4].
- **OneAssist** (India, protection plans): a fault must be registered in its app or website "within 7 (seven) calendar days" [W12]. Trustpilot reviews are mixed to negative: app trouble, rejected claims [W15].
- **Onsitego** (India, extended warranty and AMC): the product must carry at least a one-year manufacturer's warranty; earlier repair costs are deducted from the cover limit [W13]. Current brand status: not checked.
- **Centriq** (US): one search found a live help centre and no shutdown notice; features not checked [W14].

**3. Regional**

- **IN**: "no statutory minimum warranty": not verified (only a forum post said so). Found: a maker is liable when a product fails its _express warranty_ (Consumer Protection Act, 2019) [W8]; a ministry advisory says white-goods warranty should run from installation, not purchase [W9]. Local words: warranty card, AMC.
- **US**: a written warranty "must be available for you to read before you buy"; state _implied warranties_ cover "almost everything you buy" and last "as long as four years in some states" [W7]. Magnuson-Moss is not named on that page: not verified.
- **UK**: full refund for a faulty item; one returned within 6 months must be repaired or replaced unless the seller shows it was not faulty; claims up to 6 years (5 in Scotland); 14 days to cancel online orders; all "regardless of whether they have a warranty or guarantee" [W5]. The 30-day refund window: not verified.
- **UAE**: Federal Law No. 15 of 2020: the supplier must repair, replace or refund a defective item, honour warranties, and provide spare parts and after-sales service (as quoted by commentators) [W10][W11].
- **AU**: _consumer guarantees_ are automatic and separate from any warranty; a remedy can be claimed after the warranty expires; minor fault: free repair; major fault: replacement or refund [W6].

**4. Table stakes vs delighters**

- **Table stakes**: receipt photo, purchase date, warranty end date, reminder before expiry [W3][W4].
- **Delighters**: details read off the receipt photo, and return-deadline reminders (Warranty Wallet) [W4]; an inventory PDF for the insurer (HomeZada) [W1]; raising a service request in the app (OneAssist) [W12].

**5. Simplest v1**

A "keep for warranty" switch on any big expense: attach the receipt photo, pick the warranty length, add an optional service phone number. One reminder a month before it ends. Hint line: in the UK and Australia legal rights can outlast the warranty; in India note the installation date.

Leave out on purpose: reading receipts automatically, product or barcode lookup, selling extended warranty or AMC plans, service booking, a full home inventory with values, return-window tracking.

**Sources: Warranties and receipts**

- [W1] HomeZada FAQ (P, search summary; a direct fetch of homezada.com/homeowners/home-inventory returned 403): https://www.homezada.com/faq
- [W2] Slashdot software directory, HomeZada listing (S, search summary): https://slashdot.org/software/p/HomeZada
- [W3] Warrantly - Warranty Tracker, App Store listing (P, search summary): https://apps.apple.com/us/app/-/id6758876669
- [W4] Warranty Wallet: Receipts, App Store listing (P, search summary): https://apps.apple.com/us/app/-/id6754895555
- [W5] GOV.UK, Accepting returns and giving refunds: the law (P, opened): https://www.gov.uk/accepting-returns-and-giving-refunds
- [W6] ACCC media release, "Broken but out of warranty? Your consumer guarantee rights may still apply" (P, search summary; a direct fetch of the ACCC consumer guarantees page returned 403): https://accc.gov.au/media-release/broken-but-out-of-warranty-your-consumer-guarantee-rights-may-still-apply
- [W7] FTC consumer advice, Warranties (P, opened): https://consumer.ftc.gov/articles/warranties
- [W8] Nishith Desai Associates, "New consumer protection law in India: broadening the horizon" (S, search summary): https://nishithdesai.com/research-and-articles/hotline/dispute-resolution-hotline/new-consumer-protection-law-in-india-broadening-the-horizon-4536
- [W9] ThePrint, "CCPA, appliance makers discuss issue of commencement of warranty period" (S, search summary): https://theprint.in/india/ccpa-appliance-makers-discuss-issue-of-commencement-of-warranty-period/2143793
- [W10] u.ae, Consumer protection law (P, search summary): https://u.ae/en/information-and-services/justice-safety-and-the-law/consumer-protection/consumer-protection-law
- [W11] Al Tamimi, "Federal Law No. 15 of 2020 on Consumer Protection" (S, search summary): https://www.tamimi.com/news/federal-law-no-15-of-2020-on-consumer-protection
- [W12] OneAssist plan terms hosted on Flipkart, for example (P, search summary; the summary did not say which of several such pages holds the 7-day wording): https://www.flipkart.com/pages/one-assist-protection-plan-tv-tnc
- [W13] Onsitego Extended Warranty terms and conditions, hosted on Flipkart (P, search summary): https://flipkart.com/pages/ew-booklet-tnc
- [W14] Centriq help centre article (P, search summary): https://intercom.help/centriq/articles/1266167-the-app-suddenly-closed-what-do-i-do
- [W15] Trustpilot, OneAssist reviews (S, search summary): https://ca.trustpilot.com/review/www.oneassist.in
- Could not be read: https://www.gov.uk/consumer-protection-rights loaded but holds none of the rules; https://www.accc.gov.au/consumers/buying-products-and-services/consumer-rights-and-guarantees returned 403.

### 8. Emergency fund, goals and savings

**Waves today: No.** There is a savings rate (`packages/core/src/personal/compute.ts:663`), saving tips (`packages/core/src/personal/plan.ts:257`) and budgets (`packages/core/src/personal/types.ts:172-182`), but no goal. Group goals (tables, a goal screen, a "put aside" sheet, a voice tool) were added in PR #1812 and taken out whole in PR #1817: "Remove group goals entirely: screens, hooks, core logic, sync tables, voice tool, Prisma models and the undeployed migration" (`git show -s 4f2235f33`). The repository does not say why.

**Recommended v1 (effort M, value H, after a decision).** First write down why goals were removed. If they return: Personal only. Three questions ("What for?", "How much?", "By when?"), one line ("Put aside 4,000 a month"), a bar the person tops up by hand with "I saved X", entries that do not count as spending. "Emergency fund" as a ready-made goal that proposes three months of the person's own average spending.

**Leave out.** Moving real money, interest, round-ups, rules, shared goals.

**What leading apps offer.**

**1. Jobs**

1. Name a goal, give it a target and a date, and be told how much to put aside each month [G1][G3].
2. Keep the money visibly separate, in pots or savers, so it is not spent by accident [G8][G9].
3. Save without thinking: round-ups, payday splits and other rules [G9][G10].

**2. Apps**

- **YNAB (US, sold worldwide)**: a "target" per category. It works out the amount needed each week, month, year or by a custom date, shows colour-coded progress bars, and lets the user snooze a target for a month [G1].
- **Monarch (US)**: any number of goals with a target amount, planned monthly contribution and picture. Accounts are assigned to a goal so progress updates by itself. Emergency fund and debt payoff are named uses [G2].
- **Copilot (US; Apple devices and web)**: a Goals tab. Enter a target amount, then pick a target date (it shows the monthly amount) or a monthly contribution (it shows the finish date). Part of an account's balance can be allocated to a goal [G3].
- **Monzo Pots (UK)**: up to 20 pots with a name and picture; hide or lock a pot; pay Direct Debits straight from a pot; Savings Pots earn interest [G8].
- **Up Savers (Australia)**: up to 50 Savers with names and emojis, lock and hide, Round Ups, Pay Splitting on payday, Auto Transfers, and Maybuy (save in instalments before buying) [G9].
- **Qapital (US)**: unlimited goals, saving "rules" as triggers (monthly, every payday, when you shop), goals shared with a partner; from $3 a month [G10][G11].
- **Jupiter Pots (India)**: "auto-save for multiple goals and track progress in one place". Still offered [G4].
- **Fi Jars and FIT rules (India)**: no longer usable as designed. Fi's home page says existing savings accounts now run in Federal Bank's FedMobile app and new ones cannot be opened; its Play listing returns "not found"; TechCrunch reported the wind-down in March 2026 [G5][G7][G20]. The FIT rules page (round up to the nearest ₹10, ₹50 or ₹100 into funds or jars) is still online [G6]. Exact status of Jars: not verified.
- **Emergency fund in months**: Empower gives "a personalized emergency fund goal". Its calculator asks for monthly expenses and a number of months, and suggests 3, 6 or 9 [G12][G13].

**3. Regional**

- IN: bank deposits are insured up to ₹5,00,000 per depositor per bank (DICGC) [G15].
- US: FDIC covers $250,000 per depositor per bank. The CFPB says the right amount "depends on your situation" [G16][G14].
- UK: FSCS covers £120,000 per person per bank since 1 December 2025. Help to Save pays 50p for every £1 saved by people on Universal Credit [G17][G18].
- UAE: not verified.
- AU: the Financial Claims Scheme covers A$250,000 per account holder per institution [G19].

**4. Table stakes vs delighters**

- Table stakes: named goal, target amount, progress bar, picture or emoji, a monthly amount worked out from the date.
- Delighters: lock or hide a pot (Monzo, Up); payday splitting and Maybuy (Up); behaviour-triggered rules (Qapital); snooze a target (YNAB); an emergency goal sized in months of expenses (Empower).

**5. Simplest v1**
One screen with three questions: "What are you saving for?", "How much?", "By when?". Show one line, "Put aside ₹4,000 a month", and a progress bar the user tops up by hand with "I saved ₹X". Offer "Emergency fund" as a ready-made goal that proposes three months of the user's own average spending, which the app already knows.
Leave out on purpose: real money movement, interest, round-ups, rules, linked accounts, shared goals.

**Sources**

- [G1] YNAB, Goal tracking (primary): https://www.ynab.com/features/goal-tracking
- [G2] Monarch, Planning and goals (primary): https://www.monarch.com/features/planning
- [G3] Copilot Help Center, "Creating New Goals" (primary): https://help.copilot.money/en/articles/11100462-creating-new-goals
- [G4] Jupiter, Pots (primary): https://jupiter.money/pots/
- [G5] Fi Money, home page "Important update" notice (primary): https://fi.money/
- [G6] Fi Money, FIT rules (primary; marketing page still online): https://fi.money/features/fit-rules
- [G7] TechCrunch, "India neobank Fi winds down banking services on its platform" (secondary, 11 March 2026): https://techcrunch.com/2026/03/11/india-neobank-fi-winds-down-banking-services-on-its-platform
- [G8] Monzo, Pots (primary): https://monzo.com/features/pots
- [G9] Up, Savers (primary): https://up.com.au/features/savers/
- [G10] Qapital, Saving (primary): https://www.qapital.com/saving/
- [G11] Qapital, Pricing (primary): https://www.qapital.com/pricing/
- [G12] Empower, Emergency Fund tool (primary): https://www.empower.com/tools/emergency-fund
- [G13] Empower, Emergency fund calculator (primary): https://www.empower.com/calculators/emergency-fund
- [G14] US Consumer Financial Protection Bureau, "An essential guide to building an emergency fund" (official): https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/
- [G15] DICGC, A Guide to Deposit Insurance (official, India): https://www.dicgc.org.in/guide-to-deposit-insurance
- [G16] FDIC, Understanding Deposit Insurance (official, US): https://www.fdic.gov/resources/deposit-insurance/understanding-deposit-insurance
- [G17] FSCS, Banks, building societies and credit unions (official, UK): https://www.fscs.org.uk/what-we-cover/banks-building-societies-credit-unions/
- [G18] GOV.UK, Help to Save (official): https://www.gov.uk/get-help-savings-low-income
- [G19] APRA, Overview of the Financial Claims Scheme (official, Australia): https://www.apra.gov.au/financial-claims-scheme/overview-financial-claims-scheme
- [G20] Fi Money, Google Play listing, returned HTTP 404 "Not found" on the access date: https://play.google.com/store/apps/details?id=com.epifi.paisa

### 9. Tax

**Waves today: No.** An investment can be marked as held in a tax-advantaged account, "a label only; nothing is computed from it" (`packages/core/src/personal/types.ts:252-253`). An entry can be marked reimbursable (`types.ts:85-86`). Exports exist (`apps/mobile/src/app/settings/export.tsx`). There is no tax year, no deduction mark and no pack of proofs.

**Recommended v1 (effort M, value M).** A "counts for tax" tick on an entry with a proof photo. One list per tax year in plain buckets (rent, insurance, investments, medical, donations, work), with the year set by region (April to March in India, 6 April to 5 April in the UK, July to June in Australia, the calendar year in the US; hidden in the UAE). One "share with my accountant" export. India's section and form numbers changed in April 2026, so show plain names, not section numbers.

**Leave out.** Filing, tax sums, comparing regimes, importing official statements.

**What leading apps offer.**

**1. Jobs**

1. Keep proofs through the year in one place: receipt photos, rent receipts, premium and investment proofs [T9][T1][T12].
2. Have the year's official papers ready at filing time: Form 16 / AIS / 26AS, W-2 / 1099, UTR [T5][T13][T8].
3. Hand over cleanly to the return, the employer or an accountant, before the deadline [T9][T14].

**2. Apps**

- **ClearTax (IN)**: upload the Form 16 PDF; a Form 26AS upload adds TDS details; its site says Form 16, AIS and 26AS are pre-filled [T5].
- **Quicko (IN)**: imports trades from brokers (Zerodha, Upstox, Groww and others) and salary from HRMS software; some features need the Income Tax Department account linked [T6].
- **Keeper (US)**: scans linked bank and card transactions for write-offs; cash receipts by photo; can file the return [T7]. Price: not verified (sources conflict).
- **HMRC app (UK)**: tax code, Self Assessment UTR and amount owed, payments and payment reminders, refund claim. The page lists no receipt store [T8].
- **ATO app, myDeductions (AU)**: free; income, expenses and trips with receipt photos; sends the records (not the photos) to the return or the tax agent; photos stay on the phone with no automatic backup [T9][T10].
- **Budget apps**: Monarch ships a default "Tax" tag and exports transactions [T11]; YNAB advises a flag plus a memo tag, then CSV export [T12].

**3. Regional**

- IN: rent receipts go to the employer; landlord PAN is needed when yearly rent passes ₹1 lakh [T1]. News reports say that from 1 April 2026 the new Act uses "tax year", 80C becomes section 123, Form 12BB becomes Form 124, Form 16 becomes Form 130 and 26AS becomes Form 168 [T2][T3][T4]; not checked against the Act. New number for 80D: not verified.
- US: gather W-2s, 1099s (including 1099-K and 1099-DA) and Form 1095-A [T13]. Date they arrive: not verified.
- UK: tax year 6 April to 5 April; online return and payment by 31 January; paper return by 31 October [T14].
- UAE: no federal or emirate personal income tax [T15][T16]; ministry page not opened.
- AU: one myDeductions upload per financial year, from one device [T9].

**4. Table stakes vs delighters**

- Table stakes: document upload with pre-fill (ClearTax, Quicko), receipt photos (ATO, Keeper), export or hand-off (ATO, YNAB, Monarch).
- Delighters: write-offs found automatically from the bank feed (Keeper); a ready-made Tax tag (Monarch); payment reminders (HMRC).

**5. Simplest v1**

- A "Tax" tick on any expense plus a photo of the proof; one list per tax year in plain buckets (rent, insurance, investments, medical, donations, work); one "Share with my accountant" export.
- Leave out: filing, tax calculation, regime comparison, AIS import, bank-feed detection.

**Sources (Tax)**

- [T1] ClearTax, "Landlord's PAN Mandatory for HRA Exemption" (secondary; snippet): https://cleartax.in/s/landlord-pan-card-mandatory-for-hra-exemption
- [T2] Angel One, "New HRA Rules From April 1, 2026: PAN and Rent Proof Now Mandatory" (secondary; snippet): https://www.angelone.in/news/taxation/new-hra-rules-from-april-1-2026-pan-and-rent-proof-now-mandatory
- [T3] Business Today, "Form 16 to Form 130: new Income Tax Act brings in new forms from April 1" (secondary; snippet): https://www.businesstoday.in/personal-finance/news/story/form-16-to-form-130-new-income-tax-act-brings-in-new-forms-from-april-1-522253-2026-03-25
- [T4] Zoho Payroll, "New Income Tax Act: Complete Guide" (secondary; snippet): https://www.zoho.com/in/payroll/academy/taxes-and-compliance/new-income-tax-act-2025.html
- [T5] ClearTax help, "File ITR on ClearTax" (primary; snippet): https://docs.cleartax.in/product-help-and-support/for-individuals/file-itr/file-itr-on-cleartax
- [T6] Quicko, "For salaried individuals" and partner pages (primary; snippet): https://quicko.com/personal/for-salaried-individuals
- [T7] Keeper, "Track every tax deduction from your phone" (primary; snippet): https://www.keepertax.com/lp/g/tax-write-off-app
- [T8] GOV.UK, "Download the HMRC app", updated 7 September 2026 (primary; opened): https://www.gov.uk/guidance/download-the-hmrc-app
- [T9] ATO, "myDeductions" (primary; snippet): https://www.ato.gov.au/online-services/online-services-for-individuals-and-sole-traders/ato-app/using-mydeductions/mydeductions
- [T10] ATO, "Tax professionals using myDeductions" (primary; snippet): https://www.ato.gov.au/online-services/online-services-for-individuals-and-sole-traders/ato-app/using-mydeductions/tax-professionals-using-mydeductions
- [T11] Monarch help, "Organizing Transactions with Tags" (primary; snippet): https://help.monarch.com/hc/en-us/articles/4409690120596-Organizing-Transactions-with-Tags
- [T12] YNAB, "Filing your taxes just got a little easier" (primary; snippet): https://www.ynab.com/filing-your-taxes-just-got-a-little-easier
- [T13] IRS, "Get ready to file your taxes", reviewed 10 November 2026 (primary; opened): https://www.irs.gov/individuals/get-ready-to-file-your-taxes
- [T14] GOV.UK, "Self Assessment tax returns: deadlines" (primary; opened): https://www.gov.uk/self-assessment-tax-returns/deadlines
- [T15] PwC Tax Summaries, "United Arab Emirates: taxes on personal income" (secondary; snippet): https://taxsummaries.pwc.com/united-arab-emirates/individual/taxes-on-personal-income
- [T16] Gulf News, "UAE affirms there are no plans to introduce income tax on individuals", January 2024 (secondary; snippet): https://gulfnews.com/business/economy/uae-affirms-there-are-no-plans-to-introduce-income-tax-on-individuals-1.1705996309815
- Not researched in this lean run: TurboTax, TaxBuddy, India ITR due date.

### 10. Home and household running costs

**Waves today: Partial.** Couple, home and pooled groups open on a household home (`packages/core/src/group/household.ts:10-19`; `apps/mobile/src/components/household/HouseholdScreen.tsx`). It has sixteen bill presets, from rent and electricity to household help, school and insurance (`household.ts:63-79, 161-276`), with local labels such as society maintenance, HOA, service charge, strata and DEWA (`household.ts:118-150`); a monthly bill total; income plans per member (`household.ts:323-338`); upcoming bills (`household.ts:420`); mark paid and reminders (`apps/mobile/src/lib/householdBillReminders.ts`, PR #1817). Personal has recurring bills and a "Home & bills" category (`packages/core/src/category/categories.ts:246-275`).

**Missing.** A helper's ledger: wage, days absent, advances, what to pay at month end. The maths exists, but only inside company mode (`apps/mobile/src/app/group/[id]/company-attendance.tsx`, `company-wages.tsx`).

**A defect found on the way.** Regional labels replace one bill with another. In the UK the childcare-and-school preset is shown as "Council tax"; in Australia as "Rates"; in the UAE the water preset is shown as "Chiller" (`household.ts:134-145`, used at `apps/mobile/src/app/group/[id]/add-bills.tsx:75`). Those users lose the school and water presets, and council tax is filed under Other on a quarterly cycle.

**Recommended v1 (effort M, value M).** A helper card on the household home: name, role, monthly wage, tap a date to mark absent, note an advance; month end shows one "to pay" number and "Paid" logs the expense. Reuse the company attendance and advance maths. Add real presets for council tax, rates and district cooling.

**Leave out.** Bank linking, paying bills inside the app, gate or society integrations, payroll or tax filing for helpers.

**What leading apps offer.**

**1. Jobs**

1. See every recurring home bill and be reminded before it is due. Rocket Money shows "all your upcoming bills on a calendar with notifications for due dates" [5]; Mygate "sends automatic reminders" for society dues [2].
2. Share home costs with a partner or flatmates and see who owes what. Honeydue: "Divvy up expenses, and square up with your partner" [6].
3. India: keep house help's attendance and pay straight. ADDA: "View monthly attendance for accurate salary tracking" [3].

**2. Apps**

- **Mygate (IN)**: pending maintenance and facility charges on one page; pay by UPI, card or auto-pay; automatic reminders; receipts and past invoices [2]. House help: entry and exit alerts, daily / weekly / monthly attendance logs, late or absent flags, in-app salary payment [1].
- **ADDA (IN)**: dues by "UPI, cards, or auto-pay with zero convenience fees, instant receipt and full history"; alert when the maid, cook or driver enters the gate; monthly attendance [3].
- **NoBrokerHood (IN)**: maintenance and utility bills paid in the app, with invoices, receipts, history and due reminders [4]. House-help attendance for residents: not verified.
- **CRED (IN)**: Bharat BillPay agent institution since June 2022 for recurring bills such as electricity, with reminders [8].
- **Rocket Money (US)**: bill calendar and due-date alerts; Premium widgets show the week's bills and what is safe to spend before payday [5].
- **Honeydue (US)**: bill reminders; "Choose how much you share with your partner"; split and settle; free with optional tips; 4.5 stars from 10K App Store ratings [6].
- **Splitwise (global)**: recurring bills exist, but with no end date and few interval choices, per Splitwise's own feedback forum [7].

**3. Regional**

- **IN**: Bharat Connect (BBPS) is the national bill rail. Its categories include electricity, water, LPG, piped gas, municipal taxes, housing society maintenance, rent, broadband and DTH [9].
- **US**: cash wages of $3,000 or more in 2026 to one household employee trigger Social Security and Medicare withholding (the "nanny tax") [10].
- **UK**: Council Tax "is usually split into 10 monthly payments"; councils can spread it over 12 [11].
- **UAE**: Dubai housing fee is 5% of annual rent, collected monthly on the DEWA bill [12]. House-help wages can go through the MOHRE Wages Protection System, mandatory for some professions [13].
- **AU**: strata levies: "The owners corporation decides how often you need to pay levies" (NSW) [14]. A usual quarterly cycle: not verified.

**4. Table stakes vs delighters**

- Table stakes: bill list with due dates and reminders (Rocket Money, Mygate, Honeydue, CRED) [5][2][6][8]; payment history and receipts (Mygate, ADDA, NoBrokerHood) [2][3][4].
- Delighters: attendance captured automatically at the society gate (Mygate, ADDA only) [1][3]; choosing how much a partner sees (Honeydue) [6]; "safe to spend after bills" widget (Rocket Money Premium) [5].
- Gap: neither society app's page mentions advances or days off for house help [1][3].

**5. Simplest v1**
A "Home" space with two kinds of card.

- Bill card: name, amount, due day, repeats (monthly / quarterly / yearly), who pays. A reminder a few days before. One tap on "Paid" records the expense and can split it with the people at home.
- Helper card: monthly wage, tap a date to mark absent, note an advance. Month end shows one "to pay" number.

Leave out on purpose: bank linking and auto-detection, paying bills inside the app, gate integration, payroll or tax filing, usage charts.

**Sources**

1. Mygate, "Locate & manage househelp" [F, P] https://mygate.com/daily-help-management/
2. Mygate, "Pay with ease" (society dues) [F, P] https://mygate.com/society-dues/
3. ADDA, "The Official App for your Residential Community" [F, P] https://ind.adda.io/community-super-app
4. NoBrokerHood, "Hassle-free Bill Payments" [S, P; the page opened but its body was cut off, so the features come from the search excerpt] https://nobrokerhood.com/maintenance-and-utility-bill-payment
5. Rocket Money, "Tracking expenses with Rocket Money" [F, P] https://www.rocketmoney.com/learn/personal-finance/tracking-expenses-with-rocket-money
6. Honeydue: Couples Finance, App Store listing [F, P] https://apps.apple.com/us/app/id1157633945
7. Splitwise feedback forum, "Recurring expense" [S, P] https://splitwise.uservoice.com/forums/162446-general/suggestions/7802040-recurring-expense
8. Business Today, "NPCI Bharat BillPay on-boards CRED as key agent institution" [S, 2nd] https://www.businesstoday.in/latest/corporate/story/npci-bharat-billpay-on-boards-cred-as-key-agent-institution-bill-payments-to-be-made-easier-336945-2022-06-09
9. Bharat Connect, "Billers" [F, P] https://www.bharat-connect.com/billers/
10. IRS, "Topic no. 756, Employment taxes for household employees" [F, P] https://www.irs.gov/taxtopics/tc756
11. GOV.UK, "Council Tax: paying your bill" [F, P] https://www.gov.uk/council-tax/paying-your-bill
12. Bayut, "All about the Dubai Municipality housing fee" [S, 2nd; no official Dubai Municipality page found] https://www.bayut.com/mybayut/dubai-municipality-housing-fee/
13. Gulf News, "New UAE Salary rule: WPS now mandatory for new worker categories" [S, 2nd] https://gulfnews.com/uae/government/new-salary-rule-uae-mandates-wps-for-paying-domestic-workers-1.500084904 ; MOHRE, "Wages Protection System" [not opened, P] https://www.mohre.gov.ae/en/guidance-and-awareness-portal-new/wages-protection-system
14. NSW Government, "Your strata levies, finances and insurance" [S, P] https://www.nsw.gov.au/housing-and-construction/strata/living/levies-finances-insurance

### 11. Family members and dependents

**Waves today: Partial.** Families and couples have shared spaces; a group can split "by family" (`packages/core/src/group/families.ts`); income is planned per member (`packages/core/src/group/household.ts:329`); private dates include a family birthday (`packages/core/src/personal/types.ts:185-194`). A Personal entry has no person on it (`types.ts:65-101`), so "what did we spend on my mother this year" has no answer.

**Recommended v1 (effort S, value M).** An optional "For whom" on a Personal entry, from a short private list of names. A filter and a total per person. A repeating entry for money sent to parents. This one field is what medical, education and pets need.

**Leave out.** Children's cards or wallets, elder-care planning, tax sums.

**What leading apps offer.**

**1. Jobs**

1. See household money together, with each person choosing what the others see [F1][F3].
2. Record money by family member: spouse, child, parent [F6][F7].
3. Keep dependants' proofs ready for tax or benefits: parents' health premium, support paid [F8][F12].

**2. Apps**

- **Honeydue**: per account, the owner picks what the partner sees: balances and transactions, balances only, or nothing; single transactions can be hidden [F1][F2].
- **Monarch**: partner invited at no extra cost, with their own login; its help centre says accounts and transactions cannot be hidden from them [F4]. "Shared Views" labels (mine, partner's, shared): not verified.
- **YNAB Together**: one subscription for 2 to 6 people; the manager picks which plans each member sees and always sees members' plans; a shared plan gives full edit access [F3].
- **Goodbudget**: one household envelope budget synced across phones: unverified (from memory) [F5].
- **India**: no family app with clear traction found. Appu Expense: Ghar Ka Hisab (Google Play) lets you add family members [F6]; Fincurry turns a personal tracker into a family group of up to 15 by WhatsApp invite [F7].

**3. Regional**

- IN: parents' health premium, section 80D: ₹25,000, or ₹50,000 for a senior-citizen parent [F8][F9]; from 1 April 2026, section 126 of the Income-tax Act, 2025 [F10]. 80DD becoming section 127: one source only [F11]. Limits under the new Act: not verified.
- US: "qualifying relative": income under $5,200 for 2025 ($5,300 for 2026) and you pay over half their support [F12][F13].
- UK: Carer's Allowance: £86.45 a week for at least 35 hours of care a week [F14].
- UAE: family sponsorship needs a salary of AED 4,000, or AED 3,000 plus accommodation; a sponsored parent needs medical insurance renewed yearly. Salary needed for parents: sources conflict [F15].
- AU: Carer Payment and Carer Allowance: unverified (from memory); the page timed out [F16].

**4. Table stakes vs delighters**

- Table stakes: partner invited at no extra cost, own login each, one shared view [F1][F3][F4].
- Delighters: per-account visibility levels and hidden single transactions (Honeydue) [F1][F2]; up to six people with selective sharing (YNAB) [F3].
- Gap: no page checked shows a per-dependant view (support to parents, elder care, allowances).

**5. Simplest v1**

- A "For whom" tag on any entry (me, spouse, child, parent), a monthly total per person, and a repeating entry for money sent to parents. One visibility choice per person: full detail, totals only, or hidden.
- Leave out: bank linking, children's cards or wallets, tax calculations, elder-care planning.

**Sources (Family members and dependents)**

- [F1] Honeydue support, "Will my partner see my bank account balances and transactions?": https://support.honeydue.com/en/articles/3179542-will-my-partner-see-my-bank-account-balances-and-transactions (Primary. Snippet.)
- [F2] Honeydue support, "How to change what my partner can see": https://support.honeydue.com/en/articles/3283211-how-to-change-what-my-partner-can-see (Primary. Snippet.)
- [F3] YNAB support, "YNAB Together": https://support.ynab.com/en_us/ynab-together-B1nS78Cki.md and https://www.ynab.com/ynab-together (Primary. Snippet.)
- [F4] Monarch help centre, "Monarch for Couples and Households": https://help.monarch.com/hc/en-us/articles/20926382202004-Monarch-for-Couples (Primary. Snippet. A Penny Hoarder review and a Sacra note describe per-account privacy and "Shared Views"; no Monarch page found confirming them.)
- [F5] Goodbudget home page: https://goodbudget.com/ (Primary. Not opened; claim is from memory.)
- [F6] Google Play, "Appu Expense: Ghar Ka Hisab": https://play.google.com/store/apps/details?id=com.appu.expense (Primary. Snippet. Installs and rating not checked.)
- [F7] Product Hunt, "Fincurry": https://www.producthunt.com/products/fincurry (Maker's launch listing. Snippet. New product; traction not checked.)
- [F8] Income Tax Department (India), "Section 80D": https://www.incometaxindia.gov.in/w/section-80d-60 (Primary. Snippet.)
- [F9] Motilal Oswal, "Section 80D: health insurance deductions for FY 2025-26": https://www.motilaloswal.com/personal-finance/tax/section-80d-of-income-tax-act-health-insurance-deductions-for-fy-2025-26 (Secondary. Snippet.)
- [F10] ClearTax, "Section 126 of Income Tax Act 2025": https://cleartax.in/s/section-126-income-tax-act-2025 (Secondary. Snippet.)
- [F11] CAclubindia, "Deduction Provisions: Income Tax Act, 1961 vs Income Tax Act, 2025": https://www.caclubindia.com/articles/deduction-provisions-incometax-act-1961-vs-incometax-act-2025-56035.asp (Secondary. Snippet; the most likely page for the mapping table, not opened.)
- [F12] SmartAsset, "Can I claim my parents as dependents?": https://smartasset.com/taxes/can-i-claim-my-parents-as-dependents (Secondary. Snippet.)
- [F13] IRS, "Dependents": https://www.irs.gov/credits-deductions/dependents and IRS Understanding Taxes tutorial: https://apps.irs.gov/app/understandingTaxes/hows/tax_tutorials/mod04/tt_mod04_12.jsp (Primary. Snippet.)
- [F14] GOV.UK, "Carer's Allowance": https://www.gov.uk/carers-allowance (Primary. Opened.)
- [F15] UAE Government portal, "Residence visa for family members": https://u.ae/en/information-and-services/visa-and-emirates-id/residence-visas/residence-visa-for-family-members (Primary. Snippet. An archived u.ae page gives AED 20,000 a month for parents in Dubai; a property site gives AED 10,000.)
- [F16] Services Australia, "Carer Payment": https://www.servicesaustralia.gov.au/carer-payment (Primary. Timed out; not opened.)

### 12. Medical expenses

**Waves today: Partial.** A Health category that catches medicine, pharmacy, doctor, hospital, lab and dentist (`packages/core/src/category/categories.ts:280-302`), a receipt photo, and custom categories with medical icons (`packages/core/src/category/tagIcons.ts`).

**Recommended v1 (effort S once area 11 exists, value M).** On a Health entry: "for whom", the bill photo, and one switch, "claimed" or "not yet". A year view per person and one export of the year's bills for the insurer or the tax return.

**Leave out.** Digitising lab reports, health-ID linking, filing claims, medicine reminders.

**What leading apps offer.**

**1. Jobs**

1. Keep every medical bill and prescription where I can find it at claim or tax time. IRS on HSAs: "You must keep records sufficient to show" what each withdrawal paid for [7]; Lively: "The app stores your receipts" [1].
2. See medical spend per family member and per year, against a tax or insurance limit. The US deduction covers expenses "you paid for yourself, your spouse, and your dependents" above 7.5% of income [6]; Australian families register together "to combine your costs" [11].
3. Keep the health records themselves for each family member. Eka Care: "Store health records for all family members in one secure place" [3].

**2. Apps**

- **Lively (US, HSA)**: photograph a receipt and the app reads it and fills in the details; receipts stored; spending insights for out-of-pocket costs; Claim Sync can "Auto-reimburse eligible claims through 95%+ of U.S. health carriers" [1]. Save a receipt now and reimburse years later [2]. HSA Bank's app: not checked.
- **Eka Care (IN)**: lab reports and prescriptions turned into "smart data"; records for all family members; a view of insurance policies; a "Secret Locker" kept only on the device. Its page mentions no bills or expense tracking [3].
- **ABHA app (IN, government)**: create an ABHA address, link and view health records, set up a locker, give consent to share records [4]. Family profiles: not verified.
- **Tata 1mg (IN)**: "track & manage health records for your entire family" [5]. Refill reminders, and Practo's records: not verified.
- **Small US trackers**: HSA Vault+ (mark an expense as reimbursed, PDF export) and Reimbursify (dashboard of out-of-network insurance claims) [9]. Traction: not verified.
- **Budgeting apps**: YNAB treats medical as an ordinary category group ("Medical, Dental, Optical") [10]. A per-person medical view in a budgeting app: none found.

**3. Regional**

- **IN**: Section 80D (moved to Section 126 of the Income-tax Act 2025, per secondary sources): health-insurance premium deduction up to ₹25,000, or ₹50,000 for senior citizens, including up to ₹5,000 for preventive check-ups; generally old tax regime only [8].
- **US**: 2026 HSA limits are $4,400 (self-only) and $8,750 (family); keep the receipts but "Don't send these records with your tax return" [7].
- **UK (England)**: a prescription prepayment certificate costs £32.05 for 3 months or £114.50 for 12 months [12]; single items cost £9.90 [13].
- **UAE**: basic health insurance is mandatory for private-sector employees and domestic workers in every emirate since 1 January 2025; the employer buys it [14].
- **AU**: 2026 Medicare Safety Net thresholds are $594.40 (original) and $2,699.10 (extended; $861.20 with a concession card); couples and families must register to be counted together [11].

**4. Table stakes vs delighters**

- Table stakes: photo upload of bills, prescriptions or reports [1][3]; a profile per family member in Indian record apps [3][5].
- Delighters: reading the receipt automatically and syncing claims with insurers (Lively only) [1]; a locker that never leaves the phone (Eka Care only) [3].
- Gap: Indian apps keep the documents but not the money [3][4]; US HSA apps keep the money but only for one account type [1]. I found no leader doing "family medical spend plus bills for claims" across regions.

**5. Simplest v1**
A "Medical" tag on any expense, a "for whom" picker (family member), and a photo of the bill or prescription. A year view shows the total per person and one switch per bill: "claimed" or "not yet". One button exports a year's bills as a single file for the insurer or the tax filing.

Leave out on purpose: digitising lab reports, ABHA linking, filing claims with insurers, medicine reminders, tax-eligibility rules.

**Sources**

1. Lively, "The Lively Mobile App" [F, P] https://livelyme.com/app
2. Lively, "Lively Individual HSA" (features) [S, P] https://livelyme.com/features ; Lively blog, HSA reimbursement rules [S, P] https://livelyme.com/hsa-reimbursement-rules
3. Eka Care, "Organize all your health data at one place" [F, P] https://eka.care/s/for-patients/medical-records-features
4. Ayushman Bharat Digital Mission, "ABHA App" (PDF) [S, P] https://abdm.gov.in:8081/uploads/ABHA_App_8413f7c295.pdf ; ABHA ABDM, App Store listing [S, P] https://apps.apple.com/in/app/abha-abdm/id1630917266
5. Tata 1mg - Healthcare App, App Store listing [S, P] https://apps.apple.com/in/app/1mg/id554578419
6. IRS, "Topic no. 502, Medical and dental expenses" [F, P] https://www.irs.gov/taxtopics/tc502
7. IRS, "Publication 969, Health Savings Accounts and Other Tax-Favored Health Plans" [F, P] https://www.irs.gov/publications/p969
8. ClearTax, "Section 80D of Income Tax Act" [S, 2nd] https://cleartax.in/s/medical-insurance ; ClearTax, "Section 126 Income Tax Act 2025" [S, 2nd] https://cleartax.in/s/section-126-income-tax-act-2025 ; Income Tax Department, "Section 80D" [S, P; heading only, amounts not shown] https://www.incometaxindia.gov.in/w/section-80d-60
9. HSA Vault+, App Store listing [S, P] https://apps.apple.com/app/id6765796301 ; Reimbursify: File Claims Fast, App Store listing [S, P] https://apps.apple.com/us/app/reimbursify-file-claims-fast/id1243424101
10. YNAB Support, "How to Add a Health Savings Account in YNAB" [S, P] https://support.ynab.com/en_us/how-to-add-a-health-savings-account-in-ynab-ByRXzZOAc.md
11. Services Australia, "What are the thresholds" (Medicare Safety Nets) [S, P] https://www.servicesaustralia.gov.au/what-are-medicare-safety-nets-thresholds?context=22001 ; Services Australia, "How to register" [S, P] https://www.servicesaustralia.gov.au/how-to-register-for-medicare-safety-nets
12. NHS, "Save money with a prescription prepayment certificate (PPC)" [F, P] https://www.nhs.uk/nhs-services/prescriptions/save-money-with-a-prescription-prepayment-certificate-ppc/
13. Community Pharmacy England, "NHS prescription charges frozen for the second year running" [S, 2nd] https://cpe.org.uk/our-news/nhs-prescription-charges-frozen-for-the-second-year-running/
14. MOHRE, "Health insurance scheme" [S, P] https://mohre.gov.ae/en/media-center/Awareness-and-Guidance/health-insurance-scheme.aspx ; UAE government portal, "Getting a health insurance" [S, P] https://u.ae/information-and-services/health-and-fitness/getting-a-health-insurance

### 13. Education and kids

**Waves today: Partial.** One quarterly "childcare and school" bill preset, filed under Other (`packages/core/src/group/household.ts:245`), and a school-fees entry in the service list. No child, no term dates.

**Recommended v1 (effort S to M, value M).** Let a recurring rule take chosen dates (terms, instalments) as well as a cadence, and tag it to a child (area 11). A reminder a week before each instalment; a year total per child. Pocket money is a repeating entry per child.

**Leave out.** Cards or wallets for children, chores, child logins, savings products, links to school systems.

**What leading apps offer.**

**1. Jobs**

1. Know each child's fee schedule and never miss an instalment. Dubai schools may collect tuition in three term payments or 10 monthly instalments [8]; India's bill rail has an "education fees" category [5].
2. Run pocket money without thinking about it. Greenlight: "Set it up once and forget it. Allowance is on time, every time." [1]
3. Save for the child in the right account. UK Junior ISA: £9,000 a year, no withdrawal "until they turn 18" [6].

**2. Apps**

- **Greenlight (US)**: a debit card per child with limits and real-time alerts; automatic allowance; chores tied to earning; savings goals with interest that depends on the plan; investing where the parent approves each trade, from $1; "Plans start at just $5.99/month for the whole family", up to five kids [1].
- **GoHenry (UK)**: prepaid card for ages 6 to 18; scheduled pocket money; paid tasks; savings goals; card lock; "Money Missions" lessons; about £3.99 a month. The US version was renamed Acorns Early [2].
- **FamApp, formerly FamPay (IN)**: a UPI ID and a numberless prepaid card for teens aged 11+, without a bank account, with parental consent [3]. Junio is named among teen apps in June 2026 coverage; its features are not verified [4]. NPCI's UPI Circle lets a parent delegate UPI payments with limits [4].
- **Spriggy (AU)**: a prepaid Visa per child, pocket money and jobs, savings goals, a Parent Wallet with scheduled transfers; from $5 a month billed yearly [11].
- **School fees (IN)**: paid through bill rails, not tracked. Bharat Connect lists education fees [5]; Housing.com "Pay on Credit" covers tuition fees by credit card [12]; CRED announced education-fee payments with Mastercard in May 2022 (status today not verified) [13].
- **Budgeting apps (Monarch, YNAB, Honeydue)**: no child-specific feature found in the pages I read. Only small App Store apps track costs per child, for example BabyExpenses [14].

**3. Regional**

- **IN**: Sukanya Samriddhi account for a girl under 10: ₹250 minimum and ₹1.5 lakh maximum per financial year [9].
- **US**: 529 plan: contributions "are not deductible" federally; up to $10,000 a year of school tuition qualifies [7].
- **UK**: Junior ISA limit is £9,000 for 2026 to 2027; the child takes control at 16 [6].
- **UAE (Dubai)**: tuition in three term payments (first at most 40%, the others at most 30% each) or 10 equal monthly instalments; fees frozen for 2026-27 [8].
- **AU**: school costs follow a four-term year (NSW publishes term dates each year) [10].

**4. Table stakes vs delighters**

- Table stakes in kids' money apps: a card for the child, scheduled allowance, chores or tasks, savings goals, parent controls (Greenlight, GoHenry, Spriggy) [1][2][11].
- Delighters: investing with parent approval (Greenlight) [1]; money lessons (GoHenry) [2]; UPI for a teen with no bank account (FamApp) [3].
- Gap: "what is due for which child this term" is handled by payment rails and school portals; I found no consumer tracker for it.

**5. Simplest v1**
A card per child. Add a fee (school, tuition, activity class) with an amount and a schedule: monthly, per term, yearly or chosen dates. A reminder a week before each instalment. "Paid" logs the expense against that child. A year view shows the total per child. Pocket money is just a repeating entry per child.

Leave out on purpose: cards or wallets for children (regulated), chores, child logins, savings or investing products, links to school systems.

**Sources**

1. Greenlight, home page [F, P] https://greenlight.com/
2. GoHenry, UK pricing [S, P; the site returned 403 when opened] https://gohenry.com/uk/pricing ; GoHenry, App Store listing [S, P] https://apps.apple.com/us/app/gohenry/id683249974 ; Finder UK, "GoHenry review" [S, 2nd] https://www.finder.com/uk/banking/childrens-banking/gohenry-review
3. Business Today, "Pocket Money goes digital: Which payment apps are best for teenagers in India?" (29 May 2026) [S, 2nd] https://www.businesstoday.in/personal-finance/banking/story/pocket-money-goes-digital-which-payment-apps-are-best-for-teenagers-in-india-533778-2026-05-29 ; TechCrunch, "FamPay, a fintech aimed at teens in India, raises $38 million" (2021) [S, 2nd] https://techcrunch.com/2021/06/15/fampay-a-fintech-aimed-at-teens-in-india-raises-38-million
4. Business Today, "UPI for teens is here! Parents can now track kids' spending with UPI Circle" (5 June 2026) [S, 2nd] https://www.businesstoday.in/amp/personal-finance/banking/story/what-is-upi-circle-how-the-new-feature-is-making-digital-payments-safer-for-families-teenagers-534941-2026-06-05
5. Bharat Connect, "Billers" [F, P] https://www.bharat-connect.com/billers/
6. GOV.UK, "Junior Individual Savings Accounts (ISA)" [F, P] https://www.gov.uk/junior-individual-savings-accounts
7. IRS, "529 Plans: Questions and answers" [F, P] https://www.irs.gov/newsroom/529-plans-questions-and-answers
8. KHDA, "Registration and Refund Policy for all Dubai Private Schools" (PDF) [S, P] https://web.khda.gov.ae/KHDA/media/KHDA/Registration_and_Refund_Policy_for_all_Dubai_Private_Schools_En_3.pdf ; Khaleej Times, "Dubai school fees fact sheet" [S, 2nd] https://www.khaleejtimes.com/uae/education/dubai-school-fees-fact-sheet-full-list-of-payments-you-have-to-make-every-year?amp=1 ; Dubai Media Office, "KHDA confirms no fee increase" (22 May 2026) [S, P] https://www.mediaoffice.ae/en/news/2026/may/22-05/under-hamdan-bin-mohammeds-directives-khda-confirms-no-fee-increase
9. Central Bank of India, Sukanya Samriddhi page [S, 2nd] https://www.centralbank.bank.in/en/node/223407 ; Press Information Bureau, scheme features (PDF, 2022) [S, P] https://static.pib.gov.in/WriteReadData/specificdocs/documents/2022/jan/doc20221207101.pdf
10. NSW Department of Education, "2026 term dates" [S, P; the four-term table itself was not opened] https://education.nsw.gov.au/schooling/calendars/2026
11. Spriggy, plans [S, P] https://spriggy.com.au/plans/
12. Housing.com, "Pay your rent using credit card" (Pay on Credit) [F, P] https://housing.com/edge/pay-rent
13. Mastercard, "Mastercard partners with CRED to enable safe, convenient payments for education fees and rent via credit cards" (May 2022) [S, P] https://www.mastercard.com/news/ap/en-in/newsroom/press-releases/en-in/2022/may/mastercard-partners-with-cred-to-enable-safe-convenient-payments-for-education-fees-and-rent-via-credit-cards
14. BabyExpenses, App Store listing [S, P] https://apps.apple.com/ie/app/babyexpenses/id1000130764

### 14. Loans given and taken

**Waves today: Yes for loans between people; Partial for bank loans.** A loan has a direction, a person, a principal and a start date; repayments link to it; it can be shared with the other person as a debt in a one-to-one group (`packages/core/src/personal/types.ts:137-170`, `packages/core/src/personal/syncedLoan.ts`; screen `apps/mobile/src/app/personal/loans.tsx`). It has no interest rate, instalment, pay day or end date, so a home or car loan is only a bill preset (`packages/core/src/group/household.ts:164`).

**Recommended next step (effort S, value M).** Four optional fields on a loan: lender, instalment, pay day, end date; the instalment is a recurring rule linked to the loan. Show "left to pay" as the principal less repayments.

**Leave out.** Interest maths, amortisation tables, prepayment simulators.

**What leading apps offer.**

**1. Jobs**

1. Remember who owes whom, with every part payment, and nudge politely [L1][L2][L3].
2. For a bank loan, see what is left, how each payment splits into interest and principal, and the end date [L6][L7].
3. See what paying extra would do to the end date [L4][L5].

**2. Apps**

- **Khatabook (IN)**: a credit ledger per customer, payment reminders (SMS or WhatsApp, per reviews), reports [L1].
- **OkCredit (IN)**: SMS on every entry; automatic WhatsApp and SMS reminders that carry a UPI pay link; basic plan free [L2].
- **Splitwise (global)**: "informal debts and IOUs", cash payments recorded, settle-up outside groups; month-end reminders (review) [L3].
- **Undebt.it (US, web)**: free, no bank login; snowball or avalanche plan with a debt-free date; extra one-off payments; paid tier $10 a year [L4].
- **Debt Payoff Planner (US)**: payoff date per debt and a comparison of strategies (reviews) [L5].
- **YNAB (US)**: a Loan account works out monthly interest itself and splits each payment [L6].
- **Monarch (US)**: Pay Down Goals show projected interest and principal, a debt-free date and a planned monthly payment [L7].
- **CRED, INDmoney (IN)**: loan and EMI tracking not verified; the search found only CRED's bank-account view and INDmoney's card-bill tracker [L12].

**3. Regional**

- IN: the word is "EMI". For loans sanctioned or renewed from 1 January 2026, lenders cannot charge for pre-paying a floating-rate loan given to an individual for non-business use [L8].
- US: lenders quote APR, a wider cost measure than the interest rate because it includes fees [L9].
- UK: student loans are repaid through pay or through Self Assessment, by repayment plan [L10].
- UAE: a personal loan is capped at 20 times salary and 48 months; all instalments must stay within 50% of income [L11].
- AU: not verified.

**4. Table stakes vs delighters**

- Table stakes: a running balance per person or loan, part payments, a reminder.
- Delighters: a pay link inside the reminder (OkCredit); automatic interest split (YNAB); debt-free date and strategy comparison (Undebt.it, Monarch).

**5. Simplest v1**

- "Lent or borrowed": person, amount, date, optional due date; record part payments; share a polite reminder.
- "Bank loan": lender, amount left, monthly payment, pay day, end date; reminder before pay day.
- Leave out: interest maths, amortisation table, prepayment simulator, bank linking, credit report, payoff strategies.

**Sources (Loans)**

- [L1] App Store, "Khatabook - Credit Ledger Book" (primary; snippet): https://apps.apple.com/us/app/id6633420817 ; G2, "Khatabook reviews" (secondary; snippet): https://www.g2.com/products/khatabook/reviews
- [L2] OkCredit, "Udhar payment reminder app for shopkeepers" (primary; snippet): https://okcredit.in/payment-reminder-app ; OkCredit home (primary; snippet): https://okcredit.in/en/
- [L3] App Store, "Splitwise" (primary; snippet): https://apps.apple.com/us/app/splitwise/id458023433 ; TechRadar review (secondary; snippet): https://techradar.com/computing/websites-apps/this-free-bill-splitting-app-has-made-settling-my-shared-expenses-a-breeze
- [L4] Undebt.it, "Free Debt Payoff Planner" (primary; snippet): https://undebt.it/ ; "Undebt.it+ Premium Content Features & Pricing" (primary; snippet): https://undebt.it/plus-info.php
- [L5] The Motley Fool, "Best debt payoff apps" (secondary; snippet): https://www.fool.com/money/personal-finance/best-debt-payoff-apps
- [L6] YNAB support, "Loan Accounts" (primary; snippet): https://support.ynab.com/en_us/loan-accounts-a-guide-HkNSkPHJi.md ; "Handling Interest in Loan Accounts" (primary; snippet): https://support.ynab.com/en_us/handling-interest-in-loan-accounts-a-guide-r1Y17LAkj.md
- [L7] Monarch help, "Using Pay Down Goals" (primary; snippet): https://help.monarch.com/hc/en-us/articles/44373293932052-Using-Pay-Down-Goals
- [L8] Reserve Bank of India, "Reserve Bank of India (Pre-payment Charges on Loans) Directions, 2025", issued 2 July 2025 (primary; snippet): https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12878
- [L9] CFPB, "What is the difference between a mortgage interest rate and an APR?" (primary; opened): https://www.consumerfinance.gov/ask-cfpb/what-is-the-difference-between-a-mortgage-interest-rate-and-an-apr-en-135/
- [L10] GOV.UK, "Repaying your student loan" (primary; opened; the page does not name the plan types): https://www.gov.uk/repaying-your-student-loan
- [L11] Central Bank of the UAE Rulebook (primary; snippet): https://rulebook.centralbank.ae/en/entiresection/1793 and https://rulebook.centralbank.ae/node/1702 ; Gulf News, "UAE scraps minimum salary rule for loans" (secondary; snippet): https://gulfnews.com/business/banking/uae-scraps-minimum-salary-rule-for-loans-what-does-this-really-mean-for-residents-1.500352440
- [L12] Inc42, "CRED unveils new offering to help customers manage bank accounts, track expenses" (secondary; snippet): https://inc42.com/buzz/kunal-shah-led-cred-unveils-new-offering-to-help-customers-manage-bank-accounts-track-expenses ; INDmoney, "Track Credit Card Bills" (primary; snippet): https://www.indmoney.com/networth/track-credit-card-bills
- Not researched in this lean run: Australia (HELP debt), Splitwise's own help pages.

### 15. Investments

**Waves today: Yes, hand-kept.** Eleven neutral types (`packages/core/src/personal/types.ts:212-236`) with local hints (`apps/mobile/src/lib/wealthPlan.ts:57`); a contribution schedule tied to a holding (`types.ts:127-128`); invested so far and going in per month (`packages/core/src/personal/wealth.ts:13-52`); a maturity date that shows in Upcoming (`apps/mobile/src/lib/personalUpcoming.ts:139-140`). The current value is "their own entered figure, never a computed or advised one" (`types.ts:239-240`). The free plan tracks three (`wealthPlan.ts:31`). It is in the mobile app only: the web app has just `/me` and `/me/import`.

**Missing.** Import from a statement, a return figure, a nominee or folio note.

**Recommended next step (effort S now, L for import, value M).** Add a nominee and reference note. Leave import until the higher-value areas ship; it needs a statement parser per market.

**What leading apps offer.**

**1. Jobs**

1. See everything I own as one total across providers [I2][I7][I5].
2. Bring holdings in without typing (statement import or account link), and add the rest by hand [I4][I5].
3. Watch progress: retirement readiness, dividends, performance [I6][I9].

**2. Apps**

- **INDmoney (IN)**: one net-worth figure across its own and outside holdings: Indian and US stocks, mutual funds, bonds, EPF, PPF, NPS, gold, ESOPs, real estate; family accounts; tracking is free [I1][I2]. How outside holdings come in (email, CAS or Account Aggregator): not verified.
- **Kuvera (IN)**: imports outside mutual funds from the CAMS consolidated account statement (Kuvera requests it, the user forwards the email); EPF by linking the UAN; outside gold added by hand; family account under one login [I3][I4].
- **Monarch (US)**: linked accounts, or manual accounts tracked by balance or by holdings (ticker and quantity, priced automatically); no manual dividends [I5].
- **Empower (US)**: net worth and a retirement planner from linked accounts; history starts at sign-up (review) [I6].
- **Moneyhub (UK)**: connects current accounts, cards, savings, mortgages, pensions and investments; property value through Zoopla; manual assets; net worth sits in the paid tier (review) [I7][I8].
- **Sharesight (AU)**: free plan of one portfolio and 10 holdings; automatic dividends; tax reports on paid plans [I9]. **Frollo (AU)**: free; net worth across accounts, investments, assets and liabilities [I10].

**3. Regional**

- IN: mutual funds arrive through the consolidated account statement (CAS) from CAMS; EPF is keyed to the UAN [I3][I4]. Account Aggregator import, PPF and NPS rules: not verified.
- US: 401(k) employee limit is $24,500 for 2026, plus $8,000 catch-up from age 50 [I12]. IRA limit: not verified.
- UK: ISA allowance is £20,000 per tax year (6 April to 5 April); types are cash, stocks and shares, innovative finance, Lifetime [I11]. SIPP: not verified.
- UAE: end-of-service gratuity is 21 days' basic pay per year for the first five years and 30 days per year after that (news reports of the ministry rule) [I13]; official page not found.
- AU: super rules: not verified.

**4. Table stakes vs delighters**

- Table stakes: one net-worth total; linked or imported holdings plus manual assets.
- Delighters: family accounts (INDmoney, Kuvera); EPF by UAN (Kuvera); property value from Zoopla (Moneyhub); retirement planner (Empower); dividend and tax reports (Sharesight).
- Gap: no app checked showed maturity reminders for fixed deposits held elsewhere (not verified either way).

**5. Simplest v1**

- A hand-kept list of "things I own": name, type, current value, optional maturity date and monthly SIP amount; one total; a reminder before maturity and a monthly "update values" nudge.
- Leave out: live prices, statement import, account linking, returns, tax reports, advice.

**Sources (Investments)**

- [I1] App Store, "INDmoney: Stocks, Mutual Funds" (primary; snippet): https://apps.apple.com/in/app/id1450178837
- [I2] INDmoney, "Track Your Net Worth On INDmoney" (primary; snippet): https://www.indmoney.com/networth
- [I3] App Store, "Kuvera: SIP Mutual Funds App" (primary; snippet): https://apps.apple.com/app/id1329701793
- [I4] Kuvera help, "How to invest, track and redeem mutual funds" (primary; snippet; may be dated): https://kuvera.freshdesk.com/support/solutions/articles/82000888525-how-to-invest-track-and-redeem-mutual-funds-
- [I5] Monarch help, "Investments in Monarch" (primary; snippet): https://help.monarch.com/hc/en-us/articles/41855507661076-Investments-in-Monarch
- [I6] Empower, "Empower Personal Dashboard" (primary; snippet): https://www.empower.com/personal-investors/financial-tools ; Rob Berger, "Empower Review and User's Guide" (secondary; snippet): https://robberger.com/empower-review/
- [I7] Moneyhub, "What Moneyhub can do" (primary; snippet): https://moneyhub.com/the-details
- [I8] Money to the Masses, "Moneyhub review" (secondary; snippet): https://moneytothemasses.com/banking/moneyhub-review-is-it-worth-the-subscription-fee
- [I9] Sharesight, "Pricing & plans" (primary; snippet): https://sharesight.com/au/pricing ; Finder, "Sharesight review" (secondary; snippet): https://www.finder.com.au/share-trading/sharesight-stock-portfolio-tracker-review
- [I10] Frollo, "Feel good about money" (primary; snippet): https://frollo.com.au/app/
- [I11] GOV.UK, "Individual Savings Accounts (ISAs): how ISAs work" (primary; opened): https://www.gov.uk/individual-savings-accounts/how-isas-work
- [I12] IRS, "401(k) and profit-sharing plan contribution limits", reviewed 8 April 2026 (primary; opened): https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits
- [I13] Gulf News, "UAE end-of-service gratuity: how much are employees entitled to" (secondary; snippet): https://gulfnews.com/uae/government/uae-end-of-service-gratuity-how-much-are-employees-entitled-to-and-when-must-it-be-paid-1.500719938
- Not researched in this lean run: Groww, Emma (investments), prices of Moneyhub and Sharesight.

### 16. Gold, jewellery and physical assets

**Waves today: Partial.** A `metals` holding with a value the person types (`packages/core/src/personal/types.ts:217, 239-257`); `property` and `other` types for the rest.

**Recommended v1 (effort S, value L to M).** On a metals holding: optional weight in grams, purity, a photo and a bill slot, and a hallmark number in India. Keep the value hand-entered: a live gold rate would be the first computed figure in a part of the app that promises none.

**Leave out.** Buying or selling gold, scheme payments, bond tracking.

**What leading apps offer.**

**1. Jobs**

1. Know what my gold is worth today: weight, purity, today's rate [G12][G1].
2. Keep proof for insurance or resale: bill, photo, hallmark number, valuation [G10][G11].
3. Keep up with gold savings: digital gold, jeweller scheme instalments, bond redemption [G5][G7][G8].

**2. Apps**

- **INDmoney (IN)**: lists gold and silver among outside assets in net worth [G1]. Entry by weight and purity: not verified.
- **Kuvera (IN)**: "add gold bought externally", by hand [G4].
- **Jar (IN)**: daily small-ticket digital-gold buys (news reports; own page not found) [G7].
- **Tanishq Golden Harvest (IN)**: 10 monthly instalments, one per month; join in store, on the website or in the app; discount of up to 75% of one instalment at the end (secondary; official terms not found) [G5].
- **Monarch (US)**: manual account with name, value and type "Valuables"; value updated by hand [G2].
- **Empower (US)**: manual "Jewelry" account with description and value; it states it cannot track precious-metal value automatically [G3].
- **DhanRakh (IN, small app)**: jewellery, coins and bars by weight and purity with live rates (its own blog) [G12].

**3. Regional**

- IN: a hallmark has three marks: BIS logo, purity, six-character HUID; anyone can check the HUID in the BIS Care app [G10]. No new sovereign gold bond since February 2024; reports differ on "discontinued" versus "paused"; RBI still redeems old bonds [G8][G9]. On 8 November 2025 SEBI said digital gold is outside its rules [G6].
- US: a standard home policy pays about $1,500 for jewellery theft; more cover needs each item "scheduled" and appraised [G11].
- UK: not verified. UAE: not verified. AU: not verified (Moneysmart page returned an error).

**4. Table stakes vs delighters**

- Table stakes: gold as a manual asset with a typed value (Monarch, Empower, Kuvera).
- Delighters: weight and purity with a live rate (DhanRakh); scheme instalments in the jeweller's own app (Tanishq).
- Gap: no leader checked keeps a bill and photo per item (not verified either way).

**5. Simplest v1**

- One card per item: name, photo, weight in grams, purity (24K, 22K, 18K), bill photo, optional hallmark number; value from one daily gold rate; total on top; a shareable list for insurance.
- Leave out: buying or selling gold, digital-gold links, scheme payments, bond tracking, making charges.

**Sources (Gold)**

- [G1] App Store, "INDmoney: Stocks, Mutual Funds" (primary; snippet): https://apps.apple.com/in/app/id1450178837
- [G2] Monarch help, "Tracking your property, vehicles, and valuables" (primary; snippet): https://help.monarch.com/hc/en-us/articles/4404739126548 ; "Manual Accounts" (primary; snippet): https://help.monarch.com/hc/en-us/articles/360058187072
- [G3] Empower support, "Tracking the Value of Precious Metals" (primary; opened): https://support-personalwealth.empower.com/hc/en-us/articles/360008221913-Tracking-the-Value-of-Precious-Metals
- [G4] App Store, "Kuvera: SIP Mutual Funds App" (primary; snippet): https://apps.apple.com/app/id1329701793
- [G5] BankBazaar, "Tanishq Gold Schemes" (secondary; snippet): https://www.bankbazaar.com/gold-rate/tanishq-gold-schemes.html ; Bajaj Finserv Markets, "Tanishq gold schemes" (secondary; snippet): https://www.bajajfinservmarkets.in/discover/tanishq-gold-schemes
- [G6] News On Air (Government of India), "SEBI warns investors against unregulated digital gold schemes", 8 November 2025 (snippet): https://www.newsonair.gov.in/sebi-warns-investors-against-unregulated-digital-gold-schemes
- [G7] Entrackr, "SEBI's caution on digital gold seen as positive move for fintech platforms" (secondary; snippet): https://entrackr.com/news/sebis-caution-on-digital-gold-seen-as-positive-move-for-fintech-platforms-10652107 ; Inc42, "India's Digital Gold Rush Gets Regulatory Reality Check" (secondary; snippet): https://inc42.com/?p=538225
- [G8] Business Today, "RBI issues schedule for premature redemption of SGBs from Oct 2025 to Mar 2026" (secondary; snippet): https://www.businesstoday.in/personal-finance/investment/story/rbi-issues-schedule-for-premature-redemption-of-sgbs-from-oct-2025-to-mar-2026-491128-2025-08-26
- [G9] Outlook Business, "Sovereign Gold Bond issuance paused since Feb 2024" (secondary; snippet): https://www.outlookbusiness.com/ampstories/markets/sovereign-gold-bond-issuance-paused-since-feb-2024heres-when-next-tranche-may-arrive ; GoldenPi, "Sovereign gold bond scheme discontinued for new issues" (secondary; snippet): https://goldenpi.com/blog/bond-news/sovereign-gold-bond-scheme-discontinued-for-new-issues/
- [G10] Bureau of Indian Standards, "Hallmarking FAQ" (primary; snippet): https://www.bis.gov.in/hallmarking-overview/hallmarking-faqs/hallmarking-faq
- [G11] Insurance Information Institute, "Special coverage for jewelry and other valuables" (industry body; opened): https://www.iii.org/article/special-coverage-for-jewelry-and-other-valuables
- [G12] DhanRakh blog, "Gold investment tracking app India" (primary for that app; snippet): https://dhanrakh.pages.dev/blog/gold-investment-tracking-app-india
- Could not fetch: https://moneysmart.gov.au/home-insurance/contents-insurance (HTTP 403). Not researched in this lean run: SafeGold's own site, UK and UAE rules.

### 17. Rentals as a landlord

**Waves today: Yes.** Properties and tenancies (`packages/core/src/personal/types.ts:259-318`); a running rent balance with part payments, deposit settlement and a yearly raise (`packages/core/src/personal/wealth.ts:54-203`); screens under `apps/mobile/src/app/rentals/`; a shareable rent receipt (`apps/mobile/src/app/rentals/[id].tsx:313-341`); papers on the phone; rentals inside a couple's space, encrypted end to end (PRs #1907 and #1910 to #1920). The free plan tracks one property (`apps/mobile/src/lib/wealthPlan.ts:32`).

**Open work, already known.** The Codex review of the encrypted path has seventeen items in open PR #1924, including one that can delete another property's papers (see `docs/backlog.md`). The Details card is in open PR #1927. The papers are in no backup.

No new research was done for this area.

### 18. Pets

**Waves today: No.** A paw icon for a custom category (`packages/core/src/category/tagIcons.ts`).

**Recommended v1 (effort S on the shared parts, value L).** Add a pet (name, photo). Tag any expense to it. One repeating renewal with a photo of the certificate: next vaccination, licence or insurance.

**What leading apps offer.**

**1. Jobs**

1. Never miss a vaccination, vet visit or licence renewal, with the certificate at hand [P1][P4][P8].
2. Know what each pet costs: vet, food, grooming, medicine, by month and year [P5][P6].
3. Keep the pet's health record and share it with a vet or groomer [P1][P4].

**2. Apps**

- **11pets**: medication tracking, vaccination records and documents, weight and vital signs, records shared with the vet [P1]; booster reminders [P2]. About 754K Google Play installs, rating near 2.6 [P3]. Expense tracking: not verified.
- **PetDesk**: tied to the pet's own clinic: appointment requests at any hour, refill requests, vaccine records to view and share, alerts when care is due [P4].
- **PetCost** and **PetnotePlus** (small apps, traction not checked): costs by category (vet, food, medicine, grooming, toys, fees), monthly and yearly totals, per-pet view [P5][P6].
- **Budget apps with a pets view**: none found in one search.
- **India**: no India pet-records app surfaced in these searches (see the India note below the sources).

**3. Regional**

- IN: city rule, not national. Delhi requires pet-dog registration under section 399 of its municipal Act, with an anti-rabies certificate (2022 report) [P9]; Jaipur made dog and cat registration mandatory in 2026, fine up to ₹5,000 [P10]. Chennai, Bengaluru: not verified.
- US: 6.4 million pets insured at end of 2024; dog accident-and-illness cover averaged $749 a year [P11][P12].
- UK: dogs microchipped and registered by 8 weeks; cats by 20 weeks, England only; fine up to £500 [P8].
- UAE (Dubai): dogs and cats registered with Dubai Municipality, microchipped and vaccinated; registration renewed each year with the rabies shot [P13]. Official page: not found.
- AU (New South Wales): microchip by 12 weeks; one-off lifetime registration through the NSW Pet Registry or a council; councils differ on the deadline (12 weeks or 6 months) [P14].

**4. Table stakes vs delighters**

- Table stakes: pet profile, vaccination and medicine records, reminders, stored documents [P1][P4].
- Delighters: clinic-linked booking and refills (PetDesk) [P4]; cost per pet by category (PetCost, PetnotePlus) [P5][P6]; receipt scanning into per-pet costs (PawPrint AI) [P7].
- Gap: the two apps with traction track health, not money; cost tracking sits in small apps.

**5. Simplest v1**

- Add a pet (name, photo). Tag any expense to the pet (vet, food, grooming, medicine, insurance) and show its cost per month and year. One repeating reminder with a photo of the certificate: next vaccination, licence or insurance renewal.
- Leave out: weight and vitals, vet booking, insurance claims, receipt scanning, breed data.

**Sources (Pets)**

- [P1] App Store, "11pets: Pet Care": https://apps.apple.com/us/app/id1232470530 (Primary. Snippet.)
- [P2] Android Authority, "Best pet apps for Android": https://androidauthority.com/best-pet-apps-for-android-862500 (Secondary. Snippet.)
- [P3] AppGoblin, "11pets: Pet care" (Google Play figures): https://appgoblin.info/apps/com.m11pets.elevenpets (Aggregator. Snippet; the most likely page for these figures, which may be out of date. The Google Play listing itself did not come up.)
- [P4] App Store, "PetDesk": https://apps.apple.com/us/app/id631377773 and PetDesk, "Veterinary mobile app": https://petdesk.com/veterinary-mobile-app (Primary. Snippet. Vendor's own copy.)
- [P5] App Store, "PetCost: Pet Expense Tracker": https://apps.apple.com/us/app/id6764573361 (Primary. Snippet.)
- [P6] App Store, "Dog and cat care - PetnotePlus": https://apps.apple.com/us/app/id1553584485 (Primary. Snippet.)
- [P7] App Store, "PawPrint AI: Pet Tracker": https://apps.apple.com/us/app/-/id6762988041 (Primary. Snippet. Traction not checked.)
- [P8] GOV.UK, "Get your dog or cat microchipped": https://www.gov.uk/get-your-dog-cat-microchipped (Primary. Opened.)
- [P9] ThePrint, "Delhi civic body urges citizens to register pets after rise in dog bite cases": https://theprint.in/india/delhi-civic-body-urges-citizens-to-register-pets-after-rise-in-dog-bite-cases/1125373 (Secondary. Snippet.)
- [P10] Free Press Journal, "Jaipur civic body makes pet dog, cat registration mandatory; ₹5,000 fine for non-compliance": https://www.freepressjournal.in/amp/india/jaipur-civic-body-makes-pet-dog-cat-registration-mandatory-5000-fine-for-non-compliance (Secondary. Snippet.)
- [P11] AVMA, "US pet insurance industry surpasses $4B in 2024": https://www.avma.org/news/us-pet-insurance-industry-surpasses-4b-2024 (Secondary, reporting the industry body's figures. Snippet.)
- [P12] NAPHIA, "State of the Industry 2025 report highlights" (PDF): https://naphia.org/wp-content/uploads/2025/04/NAPHIA-SOI2025-Report-Highlights_Public-April22.pdf (Primary. Snippet. A 2026 edition exists; its premium figures were not seen.)
- [P13] Khaleej Times, "Own a pet in the UAE? Mandatory rules to know": https://khaleejtimes.com/life-and-living/own-a-pet-in-the-uae-mandatory-rules-to-know?amp=1 and Gulf News, "How to microchip and register your pet in Dubai": https://gulfnews.com/amp/living-in-uae/ask-us/how-to-microchip-and-register-your-pet-in-dubai-1.1631176268699 (Secondary. Snippet. Fees conflict across sites.)
- [P14] Inner West Council, "Registration and microchipping pets": https://www.innerwest.nsw.gov.au/animals/registration-and-microchipping-pets and Blacktown City Council, "Animal registrations": https://www.blacktown.nsw.gov.au/Services/Pets-and-animals/Keeping-animals/Animal-registrations (Official council pages. Snippet. The state registry's own page was not found; other states not checked.)

**India note (Pets), from a last search**

- **Vetic** (India, clinic chain's app): its App Store listing describes video vet consultations, digital records, stored vaccination cards and test reports, and reminders for vaccinations, deworming and check-ups [P15]. Like PetDesk, it is tied to the vendor's own clinics; it shows no cost tracking in the snippet. Traction and a Google Play listing: not verified.
- [P15] App Store, "Vetic - Pet Clinic & Grooming": https://apps.apple.com/app/id6444027769 (Primary. Snippet. Vendor's own copy.)

### 19. Gifts and festivals

**Waves today: Partial.** A Gifts category that knows birthday, wedding and shagun (`packages/core/src/category/categories.ts:304-320`); a gift income source (`packages/core/src/personal/sources.ts:39`); private dates, and festivals per country that are off until switched on (`packages/core/src/personal/dates.ts:11-110`, PR #1913).

**Recommended v1 (effort S, value L, opt-in).** A register per function: name, amount or item, given or received. Search a name before the next function to see what they gave. Local labels: moi, shagun, red packet, Eidi.

**Leave out.** Wish lists, shop links, tax sums, collecting money at the event.

**What leading apps offer.**

**1. Jobs**

1. Remember who gave what at a function, and what you gave, so you can give back fairly next time [G2][G5].
2. Set a budget for a festival or occasion, per person, and save towards it through the year [G3][G4].
3. Avoid duplicate gifts and forgotten dates: shared lists and reminders [G1][G2].

**2. Apps**

- **Giftster**: private family groups share wish lists; a bought item stays hidden from the list's owner; Secret Santa draw for groups of three or more [G1].
- **Gifted - Gift List Manager**: budget per event and per person; tracks ideas and gifts given [G3].
- **Gift Tracker - Money & Ledger** (iPhone, $1.99): records gift money and items, shows "who you owe and who owes you", occasion reminders; few ratings [G2].
- **India**: no moi or shagun register found on Google Play in two searches. DMoi (iPhone) says it tracks moi at weddings and family events; a Play version and its traction: not verified [G5].
- **YNAB**: a holiday category with a yearly target that asks for a monthly amount; free holiday template (presents, decorations, food, travel, shipping, cards) [G4]. Monarch: not checked.

**3. Regional**

- IN: gifts from non-relatives above ₹50,000 a year are taxed in full on the receiver; relatives' gifts and gifts on one's own marriage are exempt; gifts to parents at a child's wedding are not [G6][G7]. Old section 56(2)(x); new section 92(2)(m): one source [G8].
- US: giver's annual exclusion is $19,000 per person for 2026; above it, Form 709 [G9]. IRS page not opened.
- UK: £3,000 a year, £250 small gifts, wedding gifts £5,000 (child), £2,500 (grandchild), £1,000 (others); other gifts are tax free if the giver lives seven years [G10].
- UAE: no gift, estate or inheritance tax on individuals [G11].
- AU: no gift or inheritance tax; a genuine gift is not income [G12].

**4. Table stakes vs delighters**

- Table stakes: people and occasions, budget per person or event, bought or given status, reminders [G1][G2][G3].
- Delighters: a received-gifts ledger showing who you owe (Gift Tracker, DMoi) [G2][G5]; Secret Santa draw (Giftster) [G1]; monthly set-aside target (YNAB) [G4].

**5. Simplest v1**

- A gift register per function: name, amount or item, given or received. Search a name before the next function to see what they gave. One feature, regional labels: moi, shagun, red packet, Eidi.
- Leave out: wish lists, Secret Santa, shop links, tax sums, collecting money at the event. Red-packet and Eidi apps were not searched.

**Sources (Gifts and festivals)**

- [G1] App Store, "Giftster - Wish List Registry": https://apps.apple.com/us/app/id478126039 (Primary. Snippet.)
- [G2] App Store, "Gift Tracker - Money & Ledger": https://apps.apple.com/app/id984994630 (Primary. Snippet. Developer's own copy.)
- [G3] App Store, "Gifted - Gift List Manager": https://apps.apple.com/app/gifted/id543667653 (Primary. Snippet.)
- [G4] YNAB holiday budget template: https://www.ynab.com/templates/christmas and YNAB support, "Getting Started with Targets": https://support.ynab.com/en_us/getting-started-with-targets-ryAEP08xC.md (Primary. Snippet.)
- [G5] App Store, "DMoi": https://apps.apple.com/us/app/dmoi/id6757980618 (Primary. Snippet. A Google Play developer page lists an app titled "Moi Note", https://play.google.com/store/apps/developer?id=EMSPVT, but what it does was not confirmed.)
- [G6] Income Tax Department (India), "Tax treatment of gifts received by an individual or HUF": https://www.incometaxindia.gov.in/w/tax-treatment-of-gifts-received-by-an-individual-or-huf-1 (Primary. Listed in results; its text did not come through.)
- [G7] Business Standard, article on gifts received at a child's wedding: https://www.business-standard.com/finance/personal-finance/getting-gifts-at-your-children-s-wedding-it-could-trigger-a-tax-headache-125082801006_1.html (Secondary. Snippet.)
- [G8] Taxscan, "Gift taxation in India: section-wise guide under Income-tax Act 1961 and 2025": https://www.taxscan.in/top-stories/gift-taxation-in-india-sectionwise-guide-under-incometax-act-1961-and-2025-1445687 (Secondary. Snippet; the most likely page for "section 92(2)(m)"; the Act itself was not opened.)
- [G9] NerdWallet, "Gift Tax: How It Works, 2025 and 2026 Exclusions and Limits": https://www.nerdwallet.com/taxes/learn/gift-tax-rate (Secondary. Snippet.)
- [G10] GOV.UK, "Inheritance Tax: gifts": https://www.gov.uk/inheritance-tax/gifts (Primary. Opened.)
- [G11] PwC Worldwide Tax Summaries, "United Arab Emirates: Individual, other taxes": https://taxsummaries.pwc.com/united-arab-emirates/individual/other-taxes (Secondary. Snippet. No official Ministry of Finance page found.)
- [G12] ATO Community, "Tax on gifts and inheritances": https://community.ato.gov.au/s/article/a079s0000009GnFAAU/tax-on-gifts-and-inheritances (Site run by the Australian Taxation Office. Snippet.)

### 20. Everyday tracking and budgets (the baseline)

**Waves today: Yes.** Entry by hand, by voice and from a receipt; bank messages read on Android and pasted elsewhere (`packages/core/src/sms`); statement import (`packages/core/src/statement`); a monthly budget overall and per category (`packages/core/src/personal/types.ts:172-182`); reports and recaps (`apps/mobile/src/app/personal/spending.tsx`, `recap.tsx`). This is level with the manual trackers in the research and behind the bank-linked ones only on automatic import outside India.

**What leading apps offer.**

**1. Jobs**

1. Log a spend in seconds, by hand or automatically [E1][E2][E8].
2. See where the money went: categories, charts, month view [E1][E8].
3. Keep to a monthly budget [E1][E7][E8].

**2. Apps (with status)**

- **Money Manager, Realbyte (global)**: double-entry booking, a monthly budget per category, charts, receipt photos; its page lists no bank or SMS import [E1].
- **axio, formerly Walnut (IN)**: the store name is now "axio: Income & Expense Tracker"; reads bank SMS on the phone (carried from the earlier file; the listing could not be re-read) [E2]. Changed owner: Amazon completed its purchase of axio in 2025, after RBI approval [E3].
- **Fi (IN)**: changed model. Banking inside the app ended in March 2026; accounts stay with Federal Bank; a move to a business AI model is reported [E4].
- **Jupiter (IN)**: pots, savings account, UPI and expense tracking; accounts issued by Federal Bank [E5]. No 2026 change found (not verified).
- **Emma (UK)**: Open Banking links; the free plan connects two accounts; budgets by category [E6].
- **YNAB (US)**: $109 a year or $14.99 a month, 34-day trial; direct import for selected US, Canadian, UK and EU banks, file import elsewhere [E7].
- **Monarch (US)**: two budget styles (Flex, Category), custom reports, partner sharing at no extra cost; 7-day trial, then $14.99 a month or $99.99 a year [E8].
- **Copilot (US)**: iPhone, iPad, Mac and a limited web app; no Android; US institutions only; about $95 a year (reviews) [E9].
- **Mint (US)**: closed on 23 March 2024; users were sent to Credit Karma, which lacks Mint's budget [E10].

**3. Regional**

- IN: SMS reading on the phone [E2]; Account Aggregator, a consent-based data-sharing route licensed by RBI [E11].
- US: no single scheme found; apps link banks through data aggregators such as Plaid [T7]. Open-banking rule status: not verified.
- UK: Open Banking; since 2022 the app, not the bank, re-confirms consent about every 90 days [E12].
- UAE: Open Finance under the central bank's Al Tareq programme; the first banks went live around early 2026 [E14].
- AU: Consumer Data Right; opt-in; banking came first, in July 2020 [E13].

**4. Table stakes vs delighters**

- Table stakes: manual entry, categories, a monthly budget, charts.
- Delighters: automatic capture from SMS (axio) or a bank link (Monarch, YNAB, Emma, Copilot); partner sharing at no extra cost (Monarch); receipt photos (Money Manager).
- Warning: apps built on a bank or data partner are fragile. Mint closed, Fi stopped banking, axio changed owner.

**5. Simplest v1**

- One-tap manual entry (amount, category, note); a month view by category; one monthly budget with a "left to spend" number.
- Leave out: bank links, SMS reading, per-category budgets, double entry, rollover rules.

**Sources (Everyday expenses)**

- [E1] Realbyte, home page for Money Manager (primary; opened): https://realbyteapps.com/
- [E2] Google Play, "axio: Income & Expense Tracker" (primary; only the page title could be read in this run; the SMS claim is carried from web-c-wealth-tax-cards.md, source C2): https://play.google.com/store/apps/details?id=com.daamitt.walnut.app
- [E3] About Amazon India, "Amazon acquires axio" (primary; snippet): https://www.aboutamazon.in/news/company-news/amazon-acquires-axio ; Entrepreneur India, "Amazon Completes Acquisition of Axio", 4 September 2025 (secondary; snippet): https://www.entrepreneur.com/en-in/news-and-trends/amazon-completes-acquisition-of-axio/496724
- [E4] TechCrunch, "India neobank Fi winds down banking services on its platform", 11 March 2026 (secondary; snippet): https://techcrunch.com/2026/03/11/india-neobank-fi-winds-down-banking-services-on-its-platform
- [E5] UNSGSA, "Jupiter Money: an all-in-one app for better financial health" (secondary; snippet): https://www.unsgsa.org/stories/jupiter-money-all-one-app-better-financial-health ; App Store, "Jupiter Money" (primary; snippet): https://apps.apple.com/pl/app/jupiter-money/id1507748747?l=pl
- [E6] Finder UK, "Emma app review" (secondary; snippet): https://www.finder.com/uk/budgeting/emma-review ; Emma, "Compare plans" (primary; not reopened, carried from web-c-wealth-tax-cards.md, source C10): https://emma-app.com/plans/compare-emma-plans
- [E7] YNAB, "Pricing" (primary; snippet): https://www.ynab.com/pricing ; YNAB support, "Direct Import in Europe" (primary; snippet): https://support.ynab.com/en_us/direct-import-in-europe-Syae1z_A9.md
- [E8] App Store, "Monarch: Budget & Track Money" (primary; opened): https://apps.apple.com/us/app/monarch-budget-track-money/id1459319842
- [E9] Copilot, "FAQ" (primary; snippet): https://www.copilot.money/faq ; FinCompareLab, "Copilot Money pricing 2026" (secondary; snippet): https://www.fincomparelab.com/guides/copilot-money-pricing/
- [E10] CNBC Select, "Mint app shutting down: what users should do" (secondary; snippet): https://www.cnbc.com/select/mint-app-shutting-down-what-users-should-do/ ; Tiller, "Mint Has Shut Down: FAQ and Alternatives" (secondary; snippet): https://tiller.com/?p=273780
- [E11] Sahamati, "What is Account Aggregator" (industry body; opened): https://sahamati.org.in/what-is-account-aggregator/
- [E12] Open Banking Limited, "FCA publishes changes to 90 day reauthentication rules" (primary; snippet): https://www.openbanking.org.uk/news/fca-publishes-changes-to-90-day-reauthentication-rules/
- [E13] Australian Government, "What is CDR" (primary; snippet): https://cdr.gov.au/what-is-cdr
- [E14] ADIB, "UAE's Open Finance AlTareq initiative", April 2026 (bank press release; snippet): https://www.adib.ae/en/news/2026/apr/uaes-open-finance-altareq-initiative ; Gulf News, "FAB, Pay10 go live with UAE Open Finance initiative" (secondary; snippet): https://gulfnews.com/business/banking/fab-pay10-go-live-with-uae-open-finance-initiative-1.500394316
- Could not fetch: Google Play pages for axio and Money Manager (body truncated), App Store page for Money Manager (HTTP 429).

## Method and limits

- **Code.** "Waves today" comes from reading the code at `dd0811b55`, with file and line given for each claim. The open Vehicles PR was read from its description and its diff of the data model, not reviewed line by line.
- **Web research.** Done by sub-agents on 27 and 28 November 2026. Two runs were cut off by a usage limit and restarted, so the areas were researched in six batches. Many claims about apps rest on search-result summaries, not on opened pages; each section marks these. I did not open the cited pages myself. Treat a regional rule as a pointer to check before it is shown to users.
- **Mobbin.** Two searches (vehicle details, insurance policy details); the screens are linked in areas 1 and 2.
- **Not done.** No user interviews, no reading of store reviews, no usage data on which areas current users ask for. Those are the next step before building beyond the first three.
- **Old documents.** The claim that the life-area words are absent comes from a search of every file under `docs/` on 27 November.

**Claims the research could not verify: insurance, documents, warranties**

- **Insurance**: Ditto; the NSDL NIR and CAMS Bima Central apps; IRDAI's DigiLocker circular; any US policy-wallet app; Section 126 against the text of the Income-tax Act, 2025; whether the FCA renewal rules are unchanged in 2026 and the usual 12-month UK term; US state-exchange enrolment dates; the Australian surcharge figures and wording (the ATO page refused the fetch). Policybazaar and MyAviva features come from search summaries only.
- **Documents vault**: Google Wallet IDs; Apple's own list of states; the live gov.uk/wallet page (UK status rests on a third-party guide dated 18 September 2026); offline access in any app; Trustworthy prices and access after a death; DigiLocker family or nominee features; FidSafe.
- **Warranties and receipts**: India "no statutory minimum warranty"; the UK 30-day refund window; Magnuson-Moss by name; whether HomeZada tracks warranties; download figures for any warranty tracker; Centriq's features; Onsitego's current brand; the official text of the UAE law; any fixed period for Australian consumer guarantees.
- **Length**: each section runs about 400 words of prose, over the 250-word target, because five app lines and five regional lines did not fit in less.

**Claims the research could not verify: tax, investments, gold, loans, everyday tracking**

- Tax: India's new section and form numbers from 1 April 2026 rest on news reports, not the Act; 80D's new number; whether the ₹1 lakh landlord-PAN limit is per landlord or in total; the date W-2 and 1099 forms arrive; Keeper's price; UAE "no income tax" has no ministry page behind it; TurboTax and TaxBuddy not researched.
- Investments: how INDmoney imports outside holdings (email, CAS or Account Aggregator); any app that reminds about fixed-deposit maturity; PPF and NPS rules; IRA limit; SIPP; Australian super; UAE gratuity has no official page behind it.
- Gold: whether INDmoney takes weight and purity; Tanishq Golden Harvest terms (secondary only); whether the sovereign gold bond scheme is formally closed or only paused; Jar's own features; UK, UAE and Australian rules.
- Loans: CRED and INDmoney loan tracking; Splitwise reminders (review only); Australia.
- Everyday expenses: axio still reading SMS today (listing not re-read); Jupiter's current status; Copilot's price; the US open-banking rule.
- Most app claims marked "snippet" come from web-search summaries of the named page, not from opening the page.
