# 06 · Personal money, Plan, Reports, Money (assets) and reminders

Read-only audit, 2026-11-30, branch `release/1.3.4`. Paths are relative to `apps/mobile/src` unless they start with `packages/` or `docs/`. Findings come from reading the code, not from a device run; anything not confirmed in code is marked "unverified".

Scope: the Personal tab home, 14 screens under `app/personal/`, and the Money sub-screens (`investments`, `rentals`, `vehicles`, `dates`).

Note on sources: `docs/competitors/research.md` covers bill-splitting apps only (Splitwise, Tricount, Kittysplit, Splitkaro). It has nothing on YNAB, Monefy or Wallet, so the comparisons below with those apps are from general knowledge, not from that file.

## Status of the earlier roast (`docs/personal-screen-ux-roast.md`)

| #      | Roast point                    | Now                                                                                                                                                                                                             |
| ------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Tab called "Me"                | Fixed. Header pill says "Personal" (`components/personal/PersonalTabHeader.tsx:66`). The file is still `(tabs)/me.tsx` and its header comment still describes the old scenic screen (`app/(tabs)/me.tsx:1-23`). |
| 2      | Hero overloaded                | Fixed. One number plus a change line (`components/personal/PersonalToday.tsx:255-285`).                                                                                                                         |
| 3      | No first run                   | Fixed. `PersonalFirstRun` plus the setup flow (`app/(tabs)/me.tsx:169-182`).                                                                                                                                    |
| 4      | Too much in one tab            | Fixed in structure (Home, Transactions, Plan, Reports, Money). New problem: bills now appear on five surfaces, see Cross-screen patterns.                                                                       |
| 5      | Lock blocks discovery          | Changed. `PersonalGuard` is only a guest sign-in wall (`components/PersonalGuard.tsx:13-17`).                                                                                                                   |
| 6      | Red hero                       | Fixed. Red is only the change text (`PersonalToday.tsx:280`).                                                                                                                                                   |
| 7      | Two add buttons                | Fixed. One form with a kind switch (`app/personal/entry.tsx:420-429`).                                                                                                                                          |
| 8      | Month navigation too prominent | Still open, and stronger: the Day/Week/Month/Year switch is the first thing on Home (`PersonalToday.tsx:254`).                                                                                                  |
| 9      | Transactions buried            | Still open, worse: Week, Month and Year views list no entries at all (`PersonalToday.tsx:349-377`).                                                                                                             |
| 10     | Tools shelf is an inventory    | Moved, not solved: four tool rows on Money (`app/personal/accounts.tsx:172-193`).                                                                                                                               |
| 11     | Categories not actionable      | Still open: the top-category rows have no `onPress` (`PersonalToday.tsx:398-437`).                                                                                                                              |
| 12     | Privacy note too low           | Still open: last item on the page (`app/(tabs)/me.tsx:194-196`).                                                                                                                                                |
| 13, 14 | "Expected" line, savings rate  | Removed.                                                                                                                                                                                                        |
| 15, 16 | Row context, edit affordance   | Fixed: payment method, receipt icon, chevron (`app/personal/transactions.tsx:640-673`).                                                                                                                         |
| 17, 18 | Compact mode, Loans placement  | Fixed (calm look; Loans under Plan).                                                                                                                                                                            |
| 19     | Premium hook                   | Partly: Ask shows a Pro card (`app/personal/ask.tsx:259-265`).                                                                                                                                                  |
| 20     | Success loop                   | Partly: "paid" done line and "All set" (`PersonalToday.tsx:469-554`); no positive insight.                                                                                                                      |

---

## Personal tab and Plan

### (tabs)/me → `PersonalToday` — Personal home: what I spent this period and what needs me

- **Good:** One headline number with a plain change line. "Needs you" card has inline Mark paid / Remind / Mark received (`PersonalToday.tsx:489-546`). Blank ledger gets a first run, not zeroes (`me.tsx:169-182`). Everything follows the period.
- **Bad:**
  - Default view is Week, and only the Day view lists entries (`PersonalToday.tsx:138`, `349-377`). A person who just added an expense sees a bar move but not the expense.
  - Month view shows the same overall budget twice: a bar inside the summary card (`320-332`) and the "Overall budget" card below (`556-596`).
  - Top-category rows and the Day category chips are not tappable (`398-437`, `288-311`); the section's "Reports" link opens a screen with no category breakdown (`app/personal/spending.tsx:201-242`).
  - Rent and bills in another currency are dropped from "Needs you" without a word (`160-174`: `filter((r) => r.currency === currency)` and `billRows(..., currency, ...)`).
  - "All set" title plus help line always takes two lines when nothing is due (`547-553`).
  - Bell opens Upcoming and the ⋮ "Reminders" opens Dates: two different lists behind near-identical words (`PersonalTabHeader.tsx:48`, `67-71`).
  - `new Intl.NumberFormat` is built per category row per render (`412-415`).
- **Users will like / dislike:** Like the calm single number and the one-tap "Mark paid". Dislike not seeing their latest entries on Home (Monefy and Wallet both show the list on the first screen) and having to learn a four-way period switch before anything else.
- **Improve / add / remove:** Add "Latest" (3 rows, "See all") under the summary in every period. REMOVE the budget bar from the summary card when the Overall budget card shows. Make category rows open Transactions filtered to that category and period. Merge "All set" into the done line.
- **Priority fixes:**
  - P1 `components/personal/PersonalToday.tsx:349-377`: show the latest 3 entries in Week, Month and Year too.
  - P1 `components/personal/PersonalToday.tsx:320-332`: hide the summary's budget bar when `showCard` is true.
  - P1 `components/personal/PersonalToday.tsx:398-437`: give each category row an `onPress` to `/personal/transactions?category=…&month=…`.
  - P1 `components/personal/PersonalToday.tsx:160-174`: keep other-currency rent and bills in "Needs you", formatted in their own currency.
  - P2 `components/personal/PersonalTabHeader.tsx:48`: rename the menu row to "Birthdays and dates" (or point both at one screen).
  - P2 `app/(tabs)/me.tsx:194-196`: move the privacy line up under the summary for the first weeks of use.
  - P2 `components/personal/PersonalToday.tsx:547-553`: collapse "All set" to one line.
  - P2 `app/(tabs)/me.tsx:1-23,30,72`: delete the stale scenic comment, the empty `import {} from '@waves/core'` and the "hero" glyph note.

### personal/accounts — "Money" tab: what you hold, plus tools

- **Good:** Standard `ListCard` + `ListItem` rows with a live one-line summary each; other currencies are named on their own line instead of being added in (`accounts.tsx:122-132`).
- **Bad:**
  - Two unlabelled cards, no `SectionHeader` (`206-249`). The second is a tool list (Calendar, Big bills, Ask, All actions) that has nothing to do with "Money".
  - A tab called "Money" shows no total and no cash or bank balance. Wallet and YNAB users will look for accounts here.
  - "All actions" is a row that opens another menu of rows (`188-192`).
  - A raw `Intl.DateTimeFormat` is built on each call instead of `dateTimeFormat` (`114-117`).
- **Users will like / dislike:** Like the three plain rows. Dislike the name: "Money" that holds vehicles and reminders tools reads as a junk drawer.
- **Improve / add / remove:** Add two section titles ("What you hold", "Tools"). REMOVE the "All actions" row (it is already reachable elsewhere) or move it to the header ⋮.
- **Priority fixes:**
  - P1 `app/personal/accounts.tsx:206-249`: add a `SectionHeader` above each card.
  - P2 `app/personal/accounts.tsx:188-192`: remove the "All actions" row.
  - P2 `app/personal/accounts.tsx:114-117`: use `dateTimeFormat`.

### personal/ask — Ask one question about my spending (Pro)

- **Good:** Consent is asked before anything leaves the phone (`ask.tsx:175-178`). Figures come from the server, not the model, and are shown under the answer. A failed ask keeps the typed text. Errors are specific (quota, rate, unavailable) and the client catches network failures (`lib/spendingAsk/client.ts:114`).
- **Bad:**
  - Free users see the paywall card and also three live suggestion rows and an input whose send button is disabled (`259-305`, `343`). Tapping a suggestion fills the box and then nothing can happen.
  - The period is fixed to the month so far (`156-157`). On the 1st that is one day, and "compare with last month" style questions have no data to stand on.
  - Subscription rows print the raw ISO date (`497`: `sub.lastDate`), although `dayLabel` exists (`158-164`).
  - Declining consent shows a red error callout (`176`, `374`), as if something broke.
  - A suggestion tap only fills the box; the person must also press send (`282`).
  - `textTransform: 'capitalize'` rewrites merchant names (`492`).
  - `Card` from `@waves/ui` and hand-drawn rows instead of `StandardCard` / `ListItem` (`260`, `378`, `475-504`).
- **Users will like / dislike:** Like the plain answer with numbers under it. Dislike being teased with buttons that do nothing on Free, and not being able to ask about last month.
- **Improve / add / remove:** On Free, make a suggestion tap open the paywall, or hide the input. Add a `SegmentedPills` period (This month / Last month / 3 months). Send on suggestion tap.
- **Priority fixes:**
  - P1 `app/personal/ask.tsx:269-357`: on Free, route suggestion taps and send to `/paywall` instead of leaving dead controls.
  - P1 `app/personal/ask.tsx:156-157`: add a period choice; default to last month in the first week of a month.
  - P1 `app/personal/ask.tsx:497`: format `sub.lastDate` with `dayLabel`.
  - P2 `app/personal/ask.tsx:282`: call `ask()` on suggestion tap.
  - P2 `app/personal/ask.tsx:176`: show a neutral note, not a negative callout, when consent is declined.
  - P2 `app/personal/ask.tsx:492`: drop `capitalize`.
  - P2 `app/personal/ask.tsx:260,378,475`: use `StandardCard` and `ListItem`.

### personal/bigbills → `components/home/BigBills.tsx` — Yearly and quarterly bills, and a monthly amount to set aside

- **Good:** A useful idea competitors charge for (YNAB "true expenses"): next 12 months total, a per-month figure, a month chart with accessible labels. Empty state uses `EmptyCard`.
- **Bad:**
  - "Start saving" writes a recurring expense rule with no confirmation, no explanation of what it created and no error handling: `try/finally` with no `catch` (`BigBills.tsx:49-74`). A failed write is an unhandled rejection and the button just re-enables.
  - Once started, the screen shows only the words "Saving on" (`118-124`). There is no way from here to change the amount or stop.
  - The one-off threshold is `BIG_ONE_OFF_UNITS * 100n` (`38`; the constant is `10000n` in `components/home/ComingUpHome.tsx:32`). That is 10,000 units with a hardcoded two-decimal scale: an India-sized number that is far too high in USD, GBP, AED or AUD and wrong for JPY or KWD.
  - Hand-drawn rows with an initials disc, raw sizes, not tappable (`186-222`).
- **Users will like / dislike:** Like seeing the year's lumpy bills in one figure. Dislike that "Start saving" does something invisible they cannot undo here.
- **Improve / add / remove:** After starting, show "Set aside {amount} each month · Change" linking to the rule. Use `ListCard` + `ListItem` and let a row open its bill.
- **Priority fixes:**
  - P1 `components/home/BigBills.tsx:49-74`: add a `catch` with the standard "could not save" toast and a success toast with Undo.
  - P1 `components/home/BigBills.tsx:38`: take the threshold from the currency (`minorUnitScale` and a per-currency amount), not `10000 * 100`.
  - P1 `components/home/BigBills.tsx:118-124`: link "Saving on" to `/personal/source/{ruleId}`.
  - P2 `components/home/BigBills.tsx:186-222`: replace with `ListCard` + `ListItem`, `onPress` to the source.

### personal/budgets — Monthly spending limits, overall and per category

- **Good:** The editor helps choose a number: a stepper sized to the amount and "what the last six months cost" (`budgets.tsx:399-434`). Save failure shows a plain toast (`471`). Rows are standard `ListItem` with a bar, sorted by pressure.
- **Bad:**
  - Nothing stops a second Overall budget or a second budget for the same category. A new sheet opens on Overall even when one exists (`372-383`), and `canSave` does not check (`383`).
  - Delete confirmation is built with `.replace('this entry', 'this budget')` (`688`). It only works in English; every other language says "entry".
  - Three add controls when budgets exist: header + (`121`), "Add" beside the section title (`240-249`) and "Add limit" (`263-272`). The standard allows one.
  - The editor is off-standard: hex literals (`673`, `711`, `749`, `786`), a capsule Save button in a second purple (`654-678`), a 36dp close button (`504-520`), a hand-made Overall/Category switch (`718-763`).
  - The "Spending" nudge card (`211-220`) is a navigation link sitting between the ring and the list.
  - The overall card is tappable to edit but has no chevron or label saying so (`135-147`).
  - Editing while browsing a past month changes the limit for every month with no hint (`133`, `334-342`).
  - Delete has no error path (`692`).
- **Users will like / dislike:** Like the ring and the six-month hint. Dislike monthly-only limits (no weekly, no rollover control although `carried` is stored), and landing in a pastel sheet that looks like a different app.
- **Improve / add / remove:** REMOVE the two extra add links and the Spending nudge card. When Overall exists, open the new sheet on Category and disable Overall.
- **Priority fixes:**
  - P1 `app/personal/budgets.tsx:372-383`: block a duplicate Overall or category budget (open the existing one instead).
  - P1 `app/personal/budgets.tsx:688`: add a real "Delete this budget?" string.
  - P1 `app/personal/budgets.tsx:240-249,263-272`: remove both; keep the header +.
  - P1 `app/personal/budgets.tsx:654-678,718-763`: use `Button`, `SegmentedPills` and theme tokens in the editor.
  - P2 `app/personal/budgets.tsx:211-220`: remove the Spending nudge card.
  - P2 `app/personal/budgets.tsx:135-147`: add a chevron to the overall card.
  - P2 `app/personal/budgets.tsx:692`: add `onError` with the save toast.
  - P2 `app/personal/budgets.tsx:93-94`: resolve the linked category after the ledger has loaded, not once at mount.

### personal/calendar → `components/home/MoneyCalendar.tsx` — Month grid of what is due

- **Good:** A real month grid with a per-day total and an inline action per item. Past months are disabled, which keeps it about what is coming.
- **Bad:**
  - Amounts are formatted in the default currency whatever the item's own currency is: `fmt = useDueMoney(dc)` (`MoneyCalendar.tsx:75`, used at `369`, `413`), while items keep `s.currency` (`lib/moneyCalendar.ts:91`) and the sources are not filtered by currency (`data/useComingUp.ts`). A 100 USD bill shows as ₹100 for an INR user.
  - Overdue items dated before this month are counted in "All (N)" (`83-88`, `129`) but the list shows only the selected day (`97`), so they cannot be reached.
  - The screen draws its own header, chips and per-row bordered cards (`153-208`, `305-336`, `366-379`), all three against the standard. The chip row scrolls sideways.
  - The file comment promises coloured dots; every dot is brand blue (`287-292`).
  - Day cells announce "14, 2 Calendar" (`258`).
  - "Remind" and "Pay" only open the item, the same as tapping the row (`110-121`).
- **Users will like / dislike:** Like seeing the month at a glance. Dislike a "Pay" button that does not pay and a count that does not match what they can see.
- **Improve / add / remove:** Add an "Overdue" group above the day list. REMOVE the "Pay" and "Remind" chips until they do something; keep "Mark paid".
- **Priority fixes:**
  - P0 `components/home/MoneyCalendar.tsx:369,413`: format each item with `item.currency`.
  - P1 `components/home/MoneyCalendar.tsx:83-97`: list overdue items from earlier months in their own group.
  - P1 `components/home/MoneyCalendar.tsx:153-208`: replace with `PlainHeader` and one `trailing` +.
  - P1 `components/home/MoneyCalendar.tsx:436-463`: show the action chip only for `markPaid` and `renew`.
  - P2 `components/home/MoneyCalendar.tsx:258`: label cells with the full date and "2 due".
  - P2 `components/home/MoneyCalendar.tsx:305-336,366-379`: use `SegmentedPills` (or three chips that fit) and `ListCard` + `ListItem`.

### personal/entry — Add or edit an expense or income, once or repeating

- **Good:** One form for every case; the not-found and still-loading cases are handled separately (`entry.tsx:156-181`). Save is pinned and lifts with the keyboard. Delete is optimistic with a toast on failure. Quick category tiles adapt to narrow phones (`908`).
- **Bad:**
  - `'Save payment'` is a hardcoded English string (`640`).
  - Editing an entry titles the screen "Transactions" (`379`).
  - No currency choice: the form uses the default or the record's (`197`). A traveller or expat cannot log a spend in another currency here.
  - iOS date picker never closes: it is hidden only on Android (`549-559`), and it renders below the facts card, away from the Date row.
  - New entries default to Cash (`268-270`). In the US, UK and Australia card is the usual answer.
  - Reimbursable is a row that flips Yes/No on tap (`530-535`) while Auto-add and Active are switches (`604-620`).
  - Own header (`742-789`), own `FormCard` (`1106-1124`) plus `Card` (`459`, `569`), and a second purple from `SPEC_ACCENT` (`729-733`): three card styles on one screen.
  - Leaving with unsaved changes asks nothing.
- **Users will like / dislike:** Like the big amount, five quick categories and voice note. Dislike that it is a full page for what Monefy does in two taps, and that the currency cannot change.
- **Improve / add / remove:** Add a currency row (hidden until tapped on the symbol). Remember the last payment method. Use a `Toggle` for Reimbursable.
- **Priority fixes:**
  - P1 `app/personal/entry.tsx:640`: move "Save payment" to i18n.
  - P1 `app/personal/entry.tsx:379`: title an edit "Edit expense" / "Edit income".
  - P1 `app/personal/entry.tsx:549-559`: on iOS show the picker in a sheet with Done.
  - P1 `app/personal/entry.tsx:832-834`: make the currency symbol open a currency picker.
  - P2 `app/personal/entry.tsx:268-270`: default to the last method used, not Cash.
  - P2 `app/personal/entry.tsx:530-535`: use `Toggle`.
  - P2 `app/personal/entry.tsx:742-789,1106-1124`: use `PlainHeader` and the shared `FormCard`.

### personal/loans — Money I owe and am owed, with repayments

- **Good:** Shared loans lock the fields the other person also sees (`loans.tsx:771-773`). Empty state hides the header +. ⋮ uses `OverflowMenu` with sections. Amounts respect the hide switch.
- **Bad:**
  - Totals add loans of different currencies and print the result in the default currency: `loanTotals` receives no currency (`149-151`, `lib/loansSummary.ts:14-35`) and `heroShow` formats in `dc` (`147-148`).
  - "Total Outstanding" is what you owe plus what you are owed (`lib/loansSummary.ts:32`). Those cancel, they do not add.
  - "You owe" is passed as `money` (green, down arrow) and "You are owed" as `expense` (red, up arrow) (`201-202`; `components/standard/SummaryCard.tsx:140-141`). The colours say the opposite of the words.
  - Delete confirmation is hardcoded English (`719-720`). The delete loop has no `try/catch` (`723-730`): if one payment fails to delete, the loan is left half-deleted and the menu stays open. The close/reopen action has no catch either (`682-690`).
  - The repayment field is labelled "EMI" (`941`; `i18n/index.ts:17834`), an India-only word, for every region.
  - A save failure shows the "could not share" message (`823`).
  - Each loan is a tall card with four action tiles, a ⋮, a progress bar and a share row (`333-552`). "Edit details" duplicates tapping the card (`341`, `313`), and "Share" (system share sheet, `316-330`) sits beside "Share with {name}" (link the loan, `517-551`).
  - Recording a payment jumps to the entry screen for Personal (`292-300`) but opens a sheet for a household (`288-290`).
  - Hand-drawn filter chips in a sideways scroll (`205-260`), hex literals in the editor (`906`, `927`, `1287`), a 24dp close icon with 6dp slop (`857-864`).
  - The ⋮ anchor is measured after the menu opens (`405-410`), so the first frame can use the previous row's position.
  - Editor shows five payments in ledger order, not the latest five (`765`).
- **Users will like / dislike:** Like the simple borrowed/lent switch and the progress bar. Dislike a headline that adds debts to receivables, and cards so tall that three loans fill two screens.
- **Improve / add / remove:** One compact `ListItem` per loan (name, "Borrowed · left of total", amount, ⋮); move Remind, Share and Edit into the ⋮; keep one inline "Record payment". REMOVE the "Total" headline or show the net.
- **Priority fixes:**
  - P0 `app/personal/loans.tsx:149-151`: total per currency (default currency only, others named in a footnote).
  - P0 `app/personal/loans.tsx:723-730`: wrap the delete in `try/catch`, delete the loan record first or all-or-nothing, toast on failure.
  - P1 `app/personal/loans.tsx:201-202`: swap the figures so "You are owed" is green and "You owe" is red.
  - P1 `lib/loansSummary.ts:32`: show net (owed minus owe) or drop the headline.
  - P1 `app/personal/loans.tsx:719-720`: move both strings to i18n.
  - P1 `app/personal/loans.tsx:941`: label it "Regular payment"; keep "EMI" as an India hint.
  - P1 `app/personal/loans.tsx:292-300`: use the in-place `PaymentSheet` for Personal too.
  - P1 `app/personal/loans.tsx:333-552`: move Remind / Edit / Share into the ⋮ and drop the action bar.
  - P2 `app/personal/loans.tsx:823`: use `t.couldNotSave` unless the share step failed.
  - P2 `app/personal/loans.tsx:405-410`: use `useRowAnchors`.
  - P2 `app/personal/loans.tsx:765`: sort payments by date before `slice(0, 5)`.
  - P2 `app/personal/loans.tsx:205-260`: use `SegmentedPills`.

### personal/recap — Four-page story of last week or last month

- **Good:** One screen, one line per page, tap anywhere to advance. Works for a household. Amounts respect the hide switch. Empty ledger gets an add button that goes to the right space.
- **Bad:**
  - The Back button appears from page 2, so the Next button moves up between page 1 and 2 (`recap.tsx:285-293`).
  - "You spent" + amount is glued with a space (`103`, `146`); the word order cannot be translated.
  - The trend page has an empty headline, so a screen reader hears "Trend. . " and the bars have no values (`154`, `235`, `249-264`).
  - A week with no spending still plays four pages of "0" and "no spend" (only a fully empty ledger is caught, `165`).
  - No way to share a page.
- **Users will like / dislike:** Like the short, friendly story. Dislike four taps to learn nothing in an empty week.
- **Improve / add / remove:** Always render the Back button (disabled on page 1). For a zero week show one page.
- **Priority fixes:**
  - P1 `app/personal/recap.tsx:286-293`: keep Back mounted and disabled on the first page.
  - P1 `app/personal/recap.tsx:103,146`: use one string with `{amount}`.
  - P2 `app/personal/recap.tsx:235,249-264`: give the trend page a headline and each bar an `accessibilityLabel` with its amount.
  - P2 `app/personal/recap.tsx:165`: collapse to one page when the period has no entries.

### personal/recurring — Plan tab: repeating bills and income for a month

- **Good:** Sections fold, long lists collapse to "Show more", each row's ⋮ is an anchored `OverflowMenu`. Resuming a paused rule skips the dates it missed (`recurring.tsx:120`). Empty state is the only add control.
- **Bad:**
  - Totals mix currencies. `sumOf(list)` adds every rule (`175`, `284`; `lib/planMonth.ts` never reads a currency) and the result is printed in the first rule's currency, with a hardcoded fallback: `recurrings[0]?.currency ?? 'INR'` (`80-82`).
  - Marking a due bill paid is hidden in the ⋮ as "Add now" (`89-100`; `i18n/index.ts:18066`). Home does it inline.
  - Hand-drawn capsule chips for Upcoming / All (`219-245`).
  - The add label is produced by stripping a "+" from another string (`250`, `317`); a literal "✓" is glued to a title (`283`).
  - One `OverflowMenu` is mounted per row (`426-431`).
  - A month with nothing planned shows a bare line of text (`268-270`).
- **Users will like / dislike:** Like seeing the month's fixed costs with a total. Dislike hunting in a menu for "paid", and a total that is wrong as soon as one bill is in another currency.
- **Improve / add / remove:** Put "Mark paid" on due rows. Total only the default currency and name the others.
- **Priority fixes:**
  - P0 `app/personal/recurring.tsx:80-82,175,284`: sum per currency; remove the `'INR'` fallback.
  - P1 `app/personal/recurring.tsx:89-100`: show an inline "Mark paid" on due rows, as `NeedRow` does on Home.
  - P1 `app/personal/recurring.tsx:219-245`: use `SegmentedPills`.
  - P2 `app/personal/recurring.tsx:250,317`: add a proper "Add recurring" string.
  - P2 `app/personal/recurring.tsx:426-431`: one menu for the list via `useRowAnchors`.
  - P2 `app/personal/recurring.tsx:268-270`: use `EmptyCard`.

### personal/setup — First-run questions: income, home, bills, loans, eating out, savings, cap

- **Good:** Each answer is saved as given, every step can be skipped, prefilled from existing rules, ends on a clear "Your {month}" summary. Failed writes are swallowed and retried, never shown as a refusal (`setup.tsx:928-932`). Eat-out presets follow the currency.
- **Bad:**
  - Two progress indicators: a bar (`145-165`) and a "Step n of 7" header (`176-181`).
  - Steps hide sub-questions (Income 2, Loans 3, Eating out 3). Progress does not move between them, and Back returns to the previous step, not the previous question (`949`). Once an income kind is chosen, or prefilled, it cannot be changed (`305`, `293`).
  - `save` awaits its writes and then runs `setIndex(i + 1)` with no in-flight flag (`917-936`). The shared `Button` swallows a fast double tap (`packages/ui/src/useSingleAction.ts`), but a second tap during a slow save still skips a step.
  - "EMI" appears in the question title and in the names of the rules it creates ("Car EMI") for every region (`908-912`; `i18n/index.ts:17829`, `17834`).
  - Pay is "day of the month" only (`286`); weekly and fortnightly pay (US, UK, Australia) cannot be entered.
  - Only one loan can be entered (`566-655`).
  - The bills page stacks one amount card per bill on one page (`544-558`).
  - The flow runs with the tab bar visible (`125-126`).
- **Users will like / dislike:** Like big tappable answers and the "free to spend, about X a day" ending. Dislike a bar that sticks while they answer three screens, and Back that throws them a step away.
- **Improve / add / remove:** REMOVE the "Step n of 7" text (keep the bar). Count sub-questions in the bar and make Back step through them.
- **Priority fixes:**
  - P1 `app/personal/setup.tsx:176-181`: drop the step label; keep one indicator.
  - P1 `app/personal/setup.tsx:949`: Back goes to the previous question inside a step first.
  - P1 `app/personal/setup.tsx:908-912`: name rules "Car loan payment"; add "EMI" only as an India hint.
  - P2 `app/personal/setup.tsx:286`: offer Monthly / Every 2 weeks / Weekly for income.
  - P2 `app/personal/setup.tsx:566-655`: add "Add another loan" before Continue.
  - P2 `app/personal/setup.tsx:917-936`: ignore `save` while one is running.

### personal/source/[id] — One recurring rule, period by period

- **Good:** Answers "did July get paid?" directly. Missed periods can be filled with the right date and amount prefilled; a deterministic id stops double entries (`source/[id].tsx:431`). Virtualised list.
- **Bad:**
  - Weekly and twice-a-month rules break the row label. The period key is a full date for weekly rules and `YYYY-MM.1` for twice-a-month (`packages/core/src/personal/compute.ts:429-437`), and the row builds `new Date(`${periodKey}-01T00:00:00Z`)` (`350-352`). That is an invalid date; `Intl.DateTimeFormat.format` throws on it, so the screen crashes or prints "Invalid Date" for those rules. Unverified on a device.
  - Raw ISO dates in the record sheet: "Expected on 2026-12-05" (`459`) and the date button (`479`).
  - Resume here flips `active` without skipping missed dates (`229`), unlike the list (`app/personal/recurring.tsx:120`). A rule paused for months comes back "overdue" with red missed rows.
  - No error path: `post(rule).then(...)` has no catch (`196`) and the record sheet has only `onSuccess` (`444`).
  - Own header (`270-297`), one `Card` per row (`341`), `Card` instead of `StandardCard` (`149`).
  - Three equal buttons in a row (Mark paid, Edit, Pause) (`187-234`).
  - Row labels for screen readers read "2026-11 · Received" (`336`).
  - While the ledger loads the screen says the entry is missing (`110-119`); the entry form handles this properly.
- **Users will like / dislike:** Like the month-by-month ticks; landlords will use it. Dislike machine dates and a crash on weekly rules.
- **Improve / add / remove:** Move Edit and Pause to a header ⋮, keep one "Mark paid" button.
- **Priority fixes:**
  - P0 `app/personal/source/[id].tsx:350-352`: label the row from `occurrence.dueDate`, not from `periodKey`.
  - P1 `app/personal/source/[id].tsx:229`: use `skipOverdueOccurrences` when resuming.
  - P1 `app/personal/source/[id].tsx:459,479`: format both with `longDate`.
  - P1 `app/personal/source/[id].tsx:196,444`: add failure toasts.
  - P2 `app/personal/source/[id].tsx:270-297,341`: use `PlainHeader` and `ListItem` with `position`.
  - P2 `app/personal/source/[id].tsx:110-119`: show a spinner until `hydrated`.
  - P2 `app/personal/source/[id].tsx:336`: use the formatted month in the label.

### personal/spending — "Reports" tab: six months earned and spent, and this month's split

- **Good:** Honest wording ("Left over", not "Saved"). Says which currencies are left out (`spending.tsx:264-268`). Empty ledger gets a first run. Chart bars carry full accessible labels.
- **Bad:**
  - "Bills & subscriptions" always reads zero: the comment says there is no classifier yet (`98-101`). So the "Include bills" switch changes nothing (`244-262`, `328`), and the Bills and Everyday rows open the same list (`217`, `225`).
  - No category breakdown anywhere on Reports, although Home's "Top categories → Reports" link lands here (`components/personal/PersonalToday.tsx:392-395`). Monefy, Wallet and Spendee lead with exactly that.
  - Gradient bars and hex colours (`279-281`, `481-484`, `425`, `232`, `495`) on the screen the design standard calls its reference; the calm rules say no gradients and theme tokens only.
  - The chart's floating tag shows what was earned, not what was spent (`410-437`).
  - Fixed six-month window with its own month stepper (`74`, `191-199`); Home has Day/Week/Month/Year.
- **Users will like / dislike:** Like the clean earned-versus-spent chart. Dislike a report with no "where did it go" and a switch that does nothing.
- **Improve / add / remove:** REMOVE the Bills row and the "Include bills" switch until bills can be told apart. Add a category list (all categories, share bar, tap to open the entries).
- **Priority fixes:**
  - P1 `app/personal/spending.tsx:211-218,244-262`: remove the Bills row and the switch (or classify rules with a `recurringId` as bills).
  - P1 `app/personal/spending.tsx:201-242`: add a "By category" `ListCard` for the selected month.
  - P2 `app/personal/spending.tsx:410-437`: tag the spent figure.
  - P2 `app/personal/spending.tsx:279-281,481-484`: flat theme colours instead of gradients and hex.

### personal/transactions — Every entry by day, with search and filters

- **Good:** Virtualised list, debounced search, filters arriving from other screens show as removable chips, "Clear filters" in the empty state, add button hidden when the ledger is empty.
- **Bad:**
  - The summary card ignores the filters: it is always the whole month (`transactions.tsx:322`). Filter to Food and the card still shows total income and expense; the filtered total is shown nowhere.
  - The assistant's date range is printed as raw ISO in the subtitle (`369-370`).
  - Tab root has a + in the header (`419-421`); the standard says tab roots use the bar's add button only.
  - The month sheet is a plain column of at least 12 rows plus every older month with entries, with no scroll view (`679-711`). After a statement import of two years it can run off the screen. Unverified on a device.
  - Two filter buttons with different icons and labels open the same sheet (`175-213`); the chip one is 36dp with no hit slop.
  - Hand-drawn type chips in a sideways scroll (`454-497`), white hex on icons (`191`, `211`, `353`, `482`, `488`).
  - "Transfers" means loan repayments (`319`); in Wallet or Monefy it means moving money between accounts.
  - Every day is a collapsible tinted card header (`575-633`); "All months" leaves an empty blue card with only a title (`428-451`).
  - - always opens an expense, even on the Income tab (`157-158`).
  - Before the ledger loads the screen shows "No entries".
- **Users will like / dislike:** Like fast search and day totals. Dislike five different controls above the list and a total that does not match what is listed.
- **Improve / add / remove:** REMOVE day collapsing. Make the summary follow the filters ("Food · November · total"). Rename Transfers to "Loan payments".
- **Priority fixes:**
  - P1 `app/personal/transactions.tsx:322`: compute the summary from the filtered rows.
  - P1 `app/personal/transactions.tsx:369-370`: format the range with `dateTimeFormat`.
  - P1 `app/personal/transactions.tsx:679-711`: put the months in a scroll view (or reuse Home's month grid picker).
  - P1 `app/personal/transactions.tsx:419-421`: remove the header + on the tab root.
  - P1 `app/personal/transactions.tsx:196-213`: one filter button, 40dp.
  - P2 `app/personal/transactions.tsx:319`: rename the tab.
  - P2 `app/personal/transactions.tsx:157-158`: open income when the Income tab is selected.
  - P2 `app/personal/transactions.tsx:575-633`: plain day headings, no collapse.

### personal/upcoming — Bell: bills, income and reminders coming up

- **Good:** Grouped by Overdue / This week / Later this month / Next month. Paid rows fade out and the rest glide, with reduced motion respected. Empty state has add and "Clear filters".
- **Bad:**
  - Anything due after next month is dropped (`lib/personalUpcoming.ts:341-342`), but the empty state tests the unfiltered rows (`upcoming.tsx:307`). A person whose only item is a yearly insurance in three months sees a blank page: no rows and no empty state.
  - The only `personal/` screen with no `PersonalGuard` (`63`); every sibling has it. A guest who lands here by link sees the ledger shell.
  - Tapping a bill opens a bottom sheet of three buttons (`319-387`); the calm rules ask for the action on the row.
  - Two row components in one card: `TxnRow` for bills and `GroupRow` for the rest (`171-201`).
  - Hand-drawn capsule tabs with a brand fill (`229-291`) and caption-style group titles (`295-302`) instead of `SegmentedPills` and `SectionHeader`.
  - Two header icons (calendar to Dates, + to add) (`211-220`), on top of Home's bell and ⋮ "Reminders".
  - "Due" + date is glued with a space (`131`).
- **Users will like / dislike:** Like one list of what is coming. Dislike an extra sheet to say "paid", and not knowing how this differs from Calendar, Recurring and Dates.
- **Improve / add / remove:** Add a "Later" group. Put "Mark paid" on bill rows; keep the sheet for Edit and History behind a ⋮. REMOVE the calendar icon.
- **Priority fixes:**
  - P1 `lib/personalUpcoming.ts:341-350`: add a `later` group (and test emptiness on what is drawn).
  - P1 `app/personal/upcoming.tsx:171-185`: inline "Mark paid" on due bill rows.
  - P1 `app/personal/upcoming.tsx:229-291`: use `SegmentedPills`.
  - P2 `app/personal/upcoming.tsx:63`: wrap in `PersonalGuard`.
  - P2 `app/personal/upcoming.tsx:295-302`: use `SectionHeader`.
  - P2 `app/personal/upcoming.tsx:186-200`: one row component for both kinds.

---

## Money: investments, rentals, vehicles, dates

These 13 screens were read by a second pass and the P0 items re-checked against the code. One thing applies to all the forms: the shared `Button` already swallows a fast double tap (`packages/ui/src/useSingleAction.ts`), so "no saving flag" is a P2 here (a tap during a slow save can still repeat), not a duplicate-record bug.

### investments — What goes in each month, invested so far, one row per holding

- **Good:** Standard header, `ListCard` rows, `SectionHeader`. One header +, replaced by the empty state when there is nothing (`app/investments/index.tsx:86-111`). The Free limit goes to the paywall before the form.
- **Bad:**
  - Both totals count only holdings in the default currency (`55-62`). Others are listed but left out, with no note. The Money tab does say it (`app/personal/accounts.tsx:122-132`).
  - A closed row says "Closed" twice, in the subtitle and in a pill (`149-157`).
  - `nextLabel` walks up to 800 steps per row on every render (`65-76`) and prints a date with no year (`71`).
  - No value column: the value the person entered shows only on the detail screen.
- **Users will like / dislike:** Like two plain lines at the top. Dislike a total that quietly leaves a holding out.
- **Improve / add / remove:** Say "Totals in {currency}" when rows are left out. REMOVE the duplicate "Closed". Fold closed holdings into "Show closed (N)".
- **Priority fixes:**
  - P1 `app/investments/index.tsx:55-62`: name the currency and the ones left out, as Money does.
  - P1 `app/investments/index.tsx:149-157`: keep the pill, drop the subtitle word.
  - P2 `app/investments/index.tsx:65-76`: memoise; show the year when the date is more than 11 months away.

### investments/add — One form to add an investment or a plain insurance bill

- **Good:** Shows only the fields that apply (`lib/investmentForm.ts`). Minimum is type, name, amount. Free limit checked before the write (`app/investments/add.tsx:77-80`).
- **Bad:**
  - On a failed save that is not the Free limit, the code logs it and then closes the form anyway (`84-93`). The person sees a closed form as if it saved. `app/rentals/add.tsx:104-107` keeps the form and shows the error for the same case. Unverified whether a throw here can mean nothing was stored.
  - Type hints are English strings in code (`lib/wealthPlan.ts:42-54`: "SIP", "PPF, EPF, NPS", "Chit fund") joined as `type (hint)` (`67`).
  - "Which day" is a sheet of 31 rows (`292-301`); `DayStepper` exists.
  - Option rows in the sheets are hand-drawn (`96-111`), copied in `app/rentals/add.tsx:111` and `app/vehicles/add.tsx:93`.
- **Users will like / dislike:** Like a short form. Dislike a 31-row list for a day.
- **Improve / add / remove:** One shared option-row component for the three add forms.
- **Priority fixes:**
  - P0 `app/investments/add.tsx:84-93`: on failure keep the form and show the inline error, as rentals does.
  - P1 `lib/wealthPlan.ts:42-54`: move hints to i18n and use one `{type} ({hint})` string.
  - P2 `app/investments/add.tsx:292-301`: use `DayStepper`.
  - P2 `app/investments/add.tsx:259-264`: disable Save while saving.

### investments/[id] — One holding: money in, money out, value

- **Good:** Delete asks first and removes linked entries, the schedule and the record (`app/investments/[id].tsx:204-216`). Closing pauses the schedule. ⋮ is an `OverflowMenu`. Value copy stays factual.
- **Bad:**
  - The delete loop has no `try/catch` (`212-216`): a failure midway leaves the holding with some entries gone.
  - Delete removes one rule only (`53`, `214`); a holding with two schedules keeps an orphan.
  - The confirmation says "entries" without saying they leave Transactions and budgets too.
  - `AmountSheet` takes `initial` once and sets the amount to 0 after each save (`components/wealth/parts.tsx:417`, `444-448`). The second "Update value" in one visit opens at 0.
  - Writes are `void` with no catch (`62`, `146`, `187`); the sheet closes whatever happens.
  - Unknown id and still loading both show a bare header (`45-51`).
  - Glued strings (`90`, `94`, `126`). Entries are never capped.
- **Users will like / dislike:** Like three plain verbs (Add money, Took money out, Update value). Dislike a blank page on a bad link.
- **Improve / add / remove:** Cap entries at 8 with "Show all". Say how many entries a delete removes.
- **Priority fixes:**
  - P0 `app/investments/[id].tsx:204-217`: catch failures, tell the person, stop on the first error.
  - P1 `components/wealth/parts.tsx:417-448`: seed the amount from `initial` each time the sheet opens.
  - P1 `app/investments/[id].tsx:62,146,187`: catch write errors and keep the sheet open.
  - P1 `app/investments/[id].tsx:45-51`: spinner until loaded, then "not found" with Back.
  - P1 `app/investments/[id].tsx:53,214`: delete every rule of the holding.
  - P2 `app/investments/[id].tsx:114-130`: cap the entries list.

### rentals — Rent this month, who owes now, properties

- **Good:** The calm rules done properly: one summary, one "Needs you" card with Remind and Mark paid on the row, a done line, "Show more" past three properties. Uses `summaryCurrency` (`app/rentals/index.tsx:69`).
- **Bad:**
  - The "Due now" total is default-currency only (`lib/calm/rentSummary.ts:17`) while the rows under it include other currencies (`226-260`).
  - Hand-drawn header + (`187-201`); investments uses `IconButton` and vehicles a text button: three versions of one control.
  - "today" is made with `t.personal.today.toLowerCase()` (`240`).
  - Hand-drawn property tile and a local `Avatar` (`298-313`, `344-362`); section title is a bare `Text` (`287`).
  - The lease nudge says "Renew" but only opens the property (`283`).
  - `rentItems` runs twice per render (`135`, `147`).
- **Users will like / dislike:** Like marking rent paid from the list. Dislike a total that does not match the rows.
- **Improve / add / remove:** One shared header add button for the three Money lists.
- **Priority fixes:**
  - P1 `app/rentals/index.tsx:226-260`: show a second total, or a note, for rows the total leaves out.
  - P1 `app/rentals/index.tsx:187-201`: use the standard header button.
  - P1 `app/rentals/index.tsx:240`: use a translated string, not `toLowerCase()`.
  - P2 `app/rentals/index.tsx:298-313,344-362`: use `RowTile`.
  - P2 `app/rentals/index.tsx:135-156`: compute `rentItems` once.

### rentals/add — Add a property, with a tenant if rented

- **Good:** Tenant fields appear only when rented. Waits for the member id and says "Loading" (`app/rentals/add.tsx:249`). A failed save keeps the form and shows the error (`104-107`).
- **Bad:**
  - Rent day saves as 1 when the field still shows "Select day" (`84`, `201`).
  - A tenant added here is always monthly, starts today, no yearly increase (`78-90`). The tenant wizard asks all of those, so the two paths create different tenancies.
  - Deposit label is generic (`193`) although `depositTerm(region)` gives the local word elsewhere.
  - Free-limit check is written again here (`74`) instead of `atPropertyLimit`.
- **Users will like / dislike:** Like one short form. Dislike finding later that the start date and increase were never asked.
- **Improve / add / remove:** REMOVE the tenant fields here; after saving the property, offer "Add tenant" (the wizard), so there is one tenant flow.
- **Priority fixes:**
  - P1 `app/rentals/add.tsx:84`: require the day or show 1 as the chosen value.
  - P1 `app/rentals/add.tsx:78-90`: reuse `TenantFlow`.
  - P1 `app/rentals/add.tsx:193`: use `depositTerm(region)`.
  - P2 `app/rentals/add.tsx:74`: use `atPropertyLimit`.
  - P2 `app/rentals/add.tsx:248-253`: disable Save while saving.

### rentals/tenant — Add a tenant to a vacant property, one question at a time

- **Good:** One question per step with one progress bar; reuses `TenantFlow`; waits for the member id.
- **Bad:**
  - A failed save is only logged (`app/rentals/tenant.tsx:33-37`). The wizard sits on its last step with nothing said.
  - Wrong id or still loading returns nothing: a blank screen (`24`).
  - The flow never names the property being edited.
- **Users will like / dislike:** Like the granny-simple steps. Dislike a last step that does nothing when it fails.
- **Improve / add / remove:** Show the property name under the bar.
- **Priority fixes:**
  - P1 `app/rentals/tenant.tsx:33-37`: show the save error on the last step.
  - P1 `app/rentals/tenant.tsx:24`: loading state, then "not found" with Back.
  - P2 `app/rentals/tenant.tsx:26-32`: pass the property name to the flow.

### rentals/[id] — One property: tenant, rent due, records, papers

- **Good:** One big "rent due" number, a 12-month strip with labelled cells, the deposit word follows the region, read-only mode hides every write, money always in the property's currency.
- **Bad:**
  - The delete chain has no `try/catch` (`app/rentals/[id].tsx:359-377`, `386-402`): a failure midway leaves a property with some records gone.
  - Delete removes the active tenancy only (`369-370`); earlier tenancies, with names and phone numbers, stay stored. The vacant path skips tenancies entirely (`397-401`). Unverified against stored data.
  - Record-rent failures are swallowed (`292`); other writes are `void` (`740-807`).
  - Up to three header icons (`422-441`); the receipt icon repeats the ⋮ "Share receipt" (`346-351`). "Record rent" (`502`) and the "Yes, received" card (`572`) do the same thing.
  - Hex colours and raw sizes (`84-85`, `152`, `177-190`, `664-700`); a decorative `PropertyArt` illustration in a calm screen (`538`).
  - Unknown id shows a bare header (`240-246`).
- **Users will like / dislike:** Like one tap to say rent arrived. Dislike a busy header and a picture taking room on a small phone.
- **Improve / add / remove:** REMOVE the header receipt icon, the illustration, and one of the two "received" controls.
- **Priority fixes:**
  - P0 `app/rentals/[id].tsx:359-377`: catch failures and tell the person.
  - P1 `app/rentals/[id].tsx:369-370,397-401`: delete every tenancy and rule of the property.
  - P1 `app/rentals/[id].tsx:292`: show a failed record-rent write.
  - P1 `app/rentals/[id].tsx:430-434`: drop the duplicate receipt icon.
  - P1 `app/rentals/[id].tsx:84-85,664-700`: theme tokens instead of hex and raw sizes.
  - P2 `app/rentals/[id].tsx:538`: remove `PropertyArt`.
  - P2 `app/rentals/[id].tsx:240-246`: loading and not-found states.

### vehicles — Licence, this month's spend, one card per vehicle

- **Good:** One add control; empty state when there are none; per-vehicle totals in the vehicle's currency; due pill has words as well as colour.
- **Bad:**
  - Sold vehicles disappear: the list shows only active ones (`app/vehicles/index.tsx:48`) and "Mark active" lives on the detail screen (`app/vehicles/[id].tsx:210`), which can no longer be reached. They cannot be deleted either.
  - The top total is default-currency only (`53`).
  - One bordered card per vehicle (`169-210`) instead of `ListCard` rows; "This month" repeats on each.
  - Only the first licence is shown (`54`).
- **Users will like / dislike:** Like the licence reminder on top. Dislike a sold car vanishing for good.
- **Improve / add / remove:** Add "Show sold (N)". REMOVE the per-row "This month".
- **Priority fixes:**
  - P1 `app/vehicles/index.tsx:48`: add a collapsed "Sold" group.
  - P1 `app/vehicles/index.tsx:53`: name the currency, or total per currency.
  - P1 `app/vehicles/index.tsx:169-210`: `ListCard` + `ListItem`.
  - P2 `app/vehicles/index.tsx:54`: handle more than one licence.

### vehicles/add — Add a vehicle

- **Good:** Everything except the type is optional. Pinned Save that lifts with the keyboard. A failed save keeps the form and shows the error. Year is range-checked.
- **Bad:**
  - The two renewal dates are "Insurance expires" and "Emission test due" for every region (`app/vehicles/add.tsx:184-195`). The UK expects MOT, Australia rego; many places have no emission test. `renewalHint` exists and is not used here.
  - Fuel type is always asked (`177-183`).
  - Date fields look different from the select fields above them (`components/wealth/parts.tsx:321-332`).
- **Users will like / dislike:** Like how quick it is. Dislike a field that does not exist where they live.
- **Improve / add / remove:** Replace "Emission test" with the region's main renewal.
- **Priority fixes:**
  - P1 `app/vehicles/add.tsx:184-195`: label and choose the second renewal by region.
  - P2 `app/vehicles/add.tsx:177-183`: hide fuel when it does not apply.
  - P2 `app/vehicles/add.tsx:205-210`: disable Save while saving.

### vehicles/[id] — One vehicle: spend, what is due, details, renewals, papers

- **Good:** Delete asks first with honest copy ("Past expenses stay in your transactions"). Distance unit follows the country. Moving a vehicle to another space can resume and reports failure (`app/vehicles/[id].tsx:624-627`).
- **Bad:**
  - "Mark sold" has no confirmation and then the vehicle is unreachable (`210-213`).
  - Delete has no catch and leaves the id in the licence's `vehicleIds` (`228-230`).
  - Two add controls for renewals: header + (`424`) and the empty-card button (`436`).
  - The spend strip counts one currency (`168`) while the list under it shows all (`502`).
  - Odometer input strips every non-digit, so "12.5" becomes 125 (`580`); a bad year is dropped silently (`582`).
  - "Documents" tile only scrolls the page (`258-299`). Raw sizes in the bars (`331-362`). Unknown id shows a bare header (`155-161`).
- **Users will like / dislike:** Like due-soon on top and a place for papers. Dislike a "sold" tap they cannot undo.
- **Improve / add / remove:** REMOVE the header renewal + when the list is empty and the Documents shortcut tile.
- **Priority fixes:**
  - P1 `app/vehicles/[id].tsx:210-213`: confirm "Mark sold" and keep sold vehicles reachable.
  - P1 `app/vehicles/[id].tsx:228-230`: catch the delete; remove the id from the licence.
  - P1 `app/vehicles/[id].tsx:424-441`: one renewal add control.
  - P1 `app/vehicles/[id].tsx:168,502`: same currency set for the strip and the list.
  - P2 `app/vehicles/[id].tsx:580`: parse the odometer as a number.
  - P2 `app/vehicles/[id].tsx:258-299`: remove the Documents tile.
  - P2 `app/vehicles/[id].tsx:331-362`: tokens instead of raw sizes.

### vehicles/licence — My driving licence and its expiry

- **Good:** One short form, optional fields, accessible checklist rows, papers card once saved.
- **Bad:**
  - Delete has no confirmation and no catch (`app/vehicles/licence.tsx:152-162`): one tap removes the licence and its stored papers.
  - Fields are filled once at mount (`37-41`). If the licence loads after the first render the form stays empty, and Save then writes over the stored record (`46`: `existing?.id ?? newId`).
  - Save has no catch (`45-56`).
  - Holder name is required (`167`) but its placeholder shows the profile name (`73`), so the field looks filled while Save is disabled.
- **Users will like / dislike:** Like an expiry reminder. Dislike losing the licence to one stray tap.
- **Improve / add / remove:** Prefill the holder name from the profile.
- **Priority fixes:**
  - P0 `app/vehicles/licence.tsx:152-162`: confirm before delete and catch failures.
  - P1 `app/vehicles/licence.tsx:37-41`: fill the form when the record arrives, as `app/dates/edit.tsx:52-62` does.
  - P1 `app/vehicles/licence.tsx:45-56`: catch save errors and show them.
  - P1 `app/vehicles/licence.tsx:73,167`: prefill the name or make it optional.

### dates — Birthdays, anniversaries and festival reminders

- **Good:** Day and month only, formatted by locale. Festivals come per country and start off. Standard card and rows.
- **Bad:**
  - Two add controls when empty: header + (`app/dates/index.tsx:41`) and "Add date" (`73`), and the empty state is a caption in a card (`68-75`), not the standard one.
  - Sorted by calendar order (`data/personalDates.ts:19`): in December, January's dates are last even though they are next. No "in N days".
  - Festival switches are stored on the phone only (`lib/dateReminders/store.ts:16-20`) and do nothing if tapped before the owner has loaded (`59`).
  - Name and kind are glued (`34`). No guest wall here, unlike the other Money screens.
- **Users will like / dislike:** Like a plain list with switches. Dislike not seeing whose birthday is next.
- **Improve / add / remove:** Sort by next occurrence and show "in 12 days".
- **Priority fixes:**
  - P1 `app/dates/index.tsx:41,68-75`: hide the header + when empty; use `PersonalEmpty`.
  - P1 `data/personalDates.ts:19`: sort by next occurrence.
  - P2 `app/dates/index.tsx:34`: one string with placeholders.
  - P2 `lib/dateReminders/store.ts:59`: apply the switch once the owner loads.
  - P2 `app/dates/index.tsx:25`: add the guest wall.

### dates/edit — Add or edit one date

- **Good:** Fills the form when the record arrives and blocks Save until it has (`app/dates/edit.tsx:52-69`). Save failure shows a toast. Delete asks first. Day and month only.
- **Bad:**
  - An id that no longer exists gives a blank "new" form with Save disabled for good and no message (`68`, `124`).
  - A "Share" switch is drawn but disabled, "coming soon" (`195-211`).
  - Day and month are two tiles that open the same picker (`164-165`); the picker shows a year that is ignored.
  - "Not now" repeats the back arrow (`241`). The delete dialog's body is just the word "Remove" (`228`).
  - Hand-drawn inputs and tiles with raw sizes (`105-115`, `145-160`, `177-192`).
- **Users will like / dislike:** Like big tiles and no typing. Dislike a Save that is grey with no reason.
- **Improve / add / remove:** REMOVE the Share card and "Not now". One tappable date line.
- **Priority fixes:**
  - P1 `app/dates/edit.tsx:68,124`: say the date no longer exists and go back.
  - P1 `app/dates/edit.tsx:195-211`: remove the disabled Share card.
  - P1 `app/dates/edit.tsx:164-165`: one date control.
  - P2 `app/dates/edit.tsx:145-160`: use `TextAnswer`.
  - P2 `app/dates/edit.tsx:241`: remove "Not now".
  - P2 `app/dates/edit.tsx:228`: a real confirmation sentence.

---

## Top 10 across this slice

1. **Recurring history breaks for weekly and twice-a-month rules (P0).** `app/personal/source/[id].tsx:350-352` builds a date from a period key that is only `YYYY-MM` for monthly rules (`packages/core/src/personal/compute.ts:429-437`). Label from `dueDate`.
2. **Totals that mix currencies (P0).** Recurring sums every rule and prints in the first rule's currency with an `'INR'` fallback (`app/personal/recurring.tsx:80-82`); Loans sums every loan in the default currency (`app/personal/loans.tsx:149-151`); Calendar prints every amount with the default symbol (`components/home/MoneyCalendar.tsx:369,413`).
3. **Deletes that can stop halfway, or happen in one tap (P0).** No `try/catch` around multi-record deletes in `app/personal/loans.tsx:723-730`, `app/investments/[id].tsx:204-217`, `app/rentals/[id].tsx:359-377`; no confirmation on `app/vehicles/licence.tsx:152-162`.
4. **Add investment closes as if saved when the save failed (P0).** `app/investments/add.tsx:84-93`.
5. **Loans headline is wrong twice.** "Total Outstanding" adds what you owe to what you are owed (`lib/loansSummary.ts:32`), and the colours are swapped (`app/personal/loans.tsx:201-202`).
6. **Reports has a row that is always zero and a switch that does nothing, and no categories.** `app/personal/spending.tsx:98-101`, `211-218`, `244-262`.
7. **Home hides the entries.** Default Week view lists none (`components/personal/PersonalToday.tsx:138`, `349-377`) and category rows do not open anything (`398-437`).
8. **Things that are due can be invisible.** Upcoming drops everything past next month and then shows neither rows nor an empty state (`lib/personalUpcoming.ts:341-342`, `app/personal/upcoming.tsx:307`); Calendar counts older overdue items it cannot show (`components/home/MoneyCalendar.tsx:83-97`); sold vehicles cannot be reached (`app/vehicles/index.tsx:48`).
9. **India-shaped defaults shown worldwide.** "EMI" in Loans and Setup (`app/personal/loans.tsx:941`, `app/personal/setup.tsx:908-912`), big-bill threshold of 10,000 × 100 (`components/home/BigBills.tsx:38`), "Emission test" for every region (`app/vehicles/add.tsx:184-195`), Cash as the default method (`app/personal/entry.tsx:268-270`), pay day as day-of-month only (`app/personal/setup.tsx:286`), no currency choice on an entry (`app/personal/entry.tsx:197`).
10. **Machine dates and English left in the UI.** Raw ISO dates at `app/personal/ask.tsx:497`, `app/personal/source/[id].tsx:459,479`, `app/personal/transactions.tsx:369-370`; hardcoded English at `app/personal/entry.tsx:640`, `app/personal/loans.tsx:719-720`, `app/personal/budgets.tsx:688`, `lib/wealthPlan.ts:42-54`.

## Cross-screen patterns

- **Bills live on five surfaces, each with its own "paid" gesture.** Home: button on the row (`components/personal/PersonalToday.tsx:528-534`). Upcoming: tap, then a sheet (`app/personal/upcoming.tsx:319-362`). Recurring: ⋮, "Add now" (`app/personal/recurring.tsx:89-100`). Calendar: chip on the row (`components/home/MoneyCalendar.tsx:436-463`). Rule history: a button (`app/personal/source/[id].tsx:190-204`). Pick the Home pattern and use it everywhere; consider folding Upcoming and Calendar into one screen with a list/month switch.
- **Five different month or period pickers.** `PeriodSwitch` on Home, the `SummaryCard` title that opens a month list on Transactions (`app/personal/transactions.tsx:679-711`), `MonthSwitcher` on Reports (`app/personal/spending.tsx:191-199`) and Calendar, `PlanMonthRow` on Budgets and Recurring. One component would do.
- **Hand-drawn chips and segmented controls instead of `SegmentedPills`:** `app/personal/recurring.tsx:219-245`, `app/personal/loans.tsx:205-260` and `876-919`, `app/personal/upcoming.tsx:229-291`, `app/personal/transactions.tsx:454-497`, `components/home/MoneyCalendar.tsx:305-336`, `app/personal/budgets.tsx:718-763`. Several scroll sideways, which the standard forbids.
- **Screens that draw their own header:** `components/home/MoneyCalendar.tsx:153-208`, `app/personal/entry.tsx:742-789`, `app/personal/source/[id].tsx:270-297`, and three different header + buttons on the Money lists (`app/investments/index.tsx:107`, `app/rentals/index.tsx:187-201`, `app/vehicles/index.tsx:56-69`).
- **A second purple and hex colours.** `SPEC_ACCENT` / `SPEC_INK` replace the theme in light mode in Budgets, Loans, Entry, Transactions and Spending; hex literals at `app/personal/budgets.tsx:673,711,749,786`, `app/personal/loans.tsx:906,927,1287`, `app/personal/spending.tsx:279-281`, `app/personal/transactions.tsx:191,211,353`, `app/rentals/[id].tsx:84-85`.
- **Every screen has its own rule for more than one currency.** Sum everything (Recurring, Loans), default currency only and say nothing (Home "Needs you", Investments, Vehicles, Calendar total), or default currency and name the rest (Money tab, Reports, Transactions). The third is right; make it one helper.
- **Writes with no failure path.** `void mutate` or `.then` with no catch at `app/personal/source/[id].tsx:196,444`, `app/personal/loans.tsx:682-690`, `app/personal/budgets.tsx:692`, `components/home/BigBills.tsx:49-74`, `app/investments/[id].tsx:62,146,187`, `app/rentals/[id].tsx:292,740-807`, `app/vehicles/[id].tsx:171,514`, `app/vehicles/licence.tsx:45-56`. None of these shows a "server refused" message, which is the rule, but most show nothing at all; a plain "Could not save. Try again." toast is the house pattern (`app/personal/budgets.tsx:471`).
- **Loading and "not found" look the same.** Only the entry form tells them apart (`app/personal/entry.tsx:156-181`). Bare header or blank at `app/personal/source/[id].tsx:110-119`, `app/investments/[id].tsx:45-51`, `app/rentals/[id].tsx:240-246`, `app/vehicles/[id].tsx:155-161`, `app/rentals/tenant.tsx:24`, `app/dates/edit.tsx:68`.
- **iOS date picker that never closes.** The same block (`if (Platform.OS !== 'ios') setShow(false)`) at `app/personal/entry.tsx:549-559`, `app/personal/loans.tsx:1069-1078`, `app/personal/source/[id].tsx:482-491`.
- **Two controls for one action, or controls that do nothing.** Budgets has three adds (`app/personal/budgets.tsx:121,240,263`); Transactions has two filter buttons (`175-213`); Loans has "Edit details" plus tap-to-edit; Reports has the bills switch; Calendar has "Pay" and "Remind"; `app/rentals/[id].tsx:502,572`; `app/vehicles/[id].tsx:424,436`; `app/dates/index.tsx:41,73`; `app/dates/edit.tsx:164-165,195-211`.
- **Strings built in code.** Glued word order at `app/personal/recap.tsx:103,146`, `app/personal/upcoming.tsx:131`, `app/investments/[id].tsx:90,94`, `app/dates/index.tsx:34`; string surgery at `app/personal/budgets.tsx:688`, `app/personal/recurring.tsx:250`, `app/rentals/index.tsx:240`.
- **The design standard contradicts itself in three places, and the code follows both.** `SummaryCard` is a "brand-blue gradient" that Budgets and Loans must use, while the calm rules say no gradients and "lead with a one-line summary instead of a hero card". Spending is named the reference screen but uses gradient bars and hex colours. The add-control rule says tab roots use the bar's add button, while calm rule 9 says "no FAB". Settle these in `docs/design-standard.md` before fixing screens.

Not checked: nothing was run on a device; `uiStandardGuard` LEGACY lists were not compared with these findings; `PeriodSwitch`, `AddReminderSheet`, `TenantFlow` internals, `RentalExtras` and `VehicleSheets` were not read in full.

## Status (1 Dec 2026, re-checked)

66 of 83 P1s fixed, 0 owner decisions, 17 still open.

- `components/personal/PersonalToday.tsx:332`: summary budget bar still shows with the budget card on the current month
- `components/personal/PersonalToday.tsx:173`: other-currency rent is still dropped from "Needs you"
- `app/personal/entry.tsx:379`: editing an entry is still titled "Transactions", not Edit expense/income
- `app/personal/entry.tsx:550`: iOS date picker is still inline with no sheet or Done
- `app/personal/entry.tsx:833`: currency symbol is still static text, no currency picker
- `app/personal/loans.tsx:503`: Remind / Edit / Share are still an action bar on each card, not in the menu
- `app/personal/loans.tsx:303`: Personal still opens the full entry screen to record a payment, not PaymentSheet
- `app/personal/setup.tsx:198`: step label text still shown beside the progress bar (two indicators)
- `app/personal/transactions.tsx:326`: summary still comes from the month, not the filtered rows
- `app/personal/transactions.tsx:691`: month list in the sheet is still an unbounded plain list
- `app/personal/transactions.tsx:428`: header + still on the tab root
- `app/personal/transactions.tsx:200`: two filter buttons (44dp and 36dp) instead of one 40dp
- `app/rentals/add.tsx:78`: still its own tenant fields, does not reuse TenantFlow
- `app/rentals/[id].tsx:450`: receipt icon in the header still duplicates the menu's Share receipt
- `app/vehicles/index.tsx:58`: monthly total is default currency only, other currencies not named
- `app/vehicles/index.tsx:91`: vehicle rows are still StandardCard per row, not ListCard + ListItem
- `app/dates/edit.tsx:33`: no "date no longer exists" state when the id is missing
