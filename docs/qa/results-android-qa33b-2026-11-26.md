# Android QA results: emulator qa33b (emulator-5558), 2026-11-26

Tester: Sonnet agent. Build: Waves preview, OTA 756b6e2a (2026-11-26), Android 13 rooted emulator, user U1. Screenshots: `/private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-qa33b/`. `adb logcat -b crash` was empty after every section (no native crash). Supabase MCP returned "Unauthorized", so no server-side SQL checks were possible; every result below is from the UI only.

Environment notes: after a cold boot the emulator had lost the Zscaler/Tesco CA (system store is tmpfs), so every HTTPS call failed ("Check your connection") and the app showed the signed-out welcome screen. I re-installed both CAs (bind into /system/etc/security/cacerts, restart zygote) and the session returned. The first four OTA relaunches loaded an older bundle (still "Move to {group}"); the bundle with #1869 arrived on the 5th to 8th relaunch.

## Part 1. Today's merged fixes

| Item                                                                     | Result    | Note                                                                                                                                         |
| ------------------------------------------------------------------------ | --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| #1869 Review: Personal chip reads "Just me (Personal)"                   | Fail (P2) | Review bottom bar and sheet say "Just me"; the "(Personal)" text was never seen                                                              |
| #1869 Quick expense Draft (Just me) -> Review -> Just me -> Personal     | Pass      | Draft appears in Review as "Which group?", Just me moved it to Personal Transactions, ₹120                                                   |
| #1869 Personal entry shows one "Split with friends..." row, no "{group}" | Pass      | Placeholder gone                                                                                                                             |
| #1869 (a) split with a friend 1:1 (new person "QA_Three")                | Pass      | Opened a 3rd+ group so an ad gate showed (test ad, reward granted); landed on the new group expense, 60/60 of ₹120                           |
| #1869 People tab lists existing friends                                  | Fail (P2) | "No people yet" although Friends tab has QA Three and Guest; only typing a name works (the 1:1 created just now appears on the second visit) |
| #1869 (b) existing group (QA Goa Trip)                                   | Pass      | ₹90 became 30/30/30, "You are owed ₹60", you paid                                                                                            |
| #1869 (c) new group inside the flow (QA_Three + new QAFriendB)           | Pass      | Group created, ₹60 split 20/20/20, original deleted                                                                                          |
| #1869 no double counting                                                 | Pass      | Personal Spent 538 -> 418 after ₹120 moved; Personal originals gone for all three                                                            |
| #1869 moved expense editable                                             | Pass      | Edit ₹120 -> ₹100: shares recomputed to 50/50                                                                                                |
| Personal setup prefill (#1863)                                           | Pass      | Salary 50000.00 and day 1 prefilled                                                                                                          |
| Me tab highlighted on Settings/Profile                                   | Pass      | Me highlighted, no round +                                                                                                                   |
| Me highlighted on Security                                               | Not run   | Could not find the Security row in time                                                                                                      |
| Round + hidden on setup, Budgets, Loans (empty)                          | Pass      | Header + only; empty Loans shows one button                                                                                                  |
| Round + hidden on Recurring, Upcoming                                    | Not run   |                                                                                                                                              |
| Back from Budgets "Spending this month" returns to Budgets (#1863/#1870) | Fail (P1) | Goes to Personal Home. See bug 1                                                                                                             |
| Back from Reports "Spending" drill-down returns to Reports               | Fail (P1) | Goes to Personal Home. See bug 1                                                                                                             |
| Closed loan not in Total outstanding / You owe                           | Pass      | Total 5,000 -> 0 after "Mark as closed"                                                                                                      |
| Loan card shows the name                                                 | Pass      | Card title is the name entered ("QABank26Nov")                                                                                               |
| Setup "about ₹X a day" equals Home                                       | Fail (P2) | Setup 6,880.20 (34,401 free) vs Home 6,716.40 (33,582 left of a 34,000 budget)                                                               |
| Recent Transactions not led by future rows                               | Pass      | Starts Nov 25 (earlier bundle showed Dec 25 first)                                                                                           |
| Recurring rent links to its property                                     | Not run   | Needs a tenancy                                                                                                                              |
| Quick sheet: selected/first category tile not taller than its row        | Fail (P2) | "Food & drink" tile is 23 px higher than the others because its label wraps to 2 lines; q1.png, qn1.png                                      |
| Quick sheet: 3rd group card not clipped                                  | Fail (P2) | Third card is cut at the right edge (311 px vs 360 px wide, title "QA_Three, QA..."); qn1.png                                                |
| Quick sheet: first tap with keyboard open works                          | Fail (P1) | First tap on "Just me" / currency pill only dismisses the keyboard; second tap needed; repeated 3 times                                      |
| Quick sheet: Review header right when a group is set                     | Fail (P2) | Draft with a group set still says "Saved expenses waiting for a group"                                                                       |
| Quick sheet chips +₹5..+₹100, header one line, wallet tile               | Pass      |                                                                                                                                              |
| Personal Add expense: Save hidden by keyboard                            | Fail (P2) | Save expense sits under the keyboard; taps land on keys and append "y" to the note until the keyboard is closed                              |
| Amount decimal comma "12,50"                                             | Pass      | 12.50 (Personal form); "1.234,50" -> 1234.50; "1,23,456.5" -> 123456.5                                                                       |
| Currency switch keeps value (Quick sheet INR 10.50 -> JPY)               | Fail (P0) | Becomes ¥1050 (x100). See bug 2                                                                                                              |
| New expense dated local day                                              | Pass      | Timezone Pacific/Kiritimati (UTC+14, UTC still 26 Nov): Personal Add expense default "Fri, Nov 27"                                           |
| Group Add expense default date at local day                              | Not run   |                                                                                                                                              |
| Home "Only me" in a Couple home stays out of totals (#1873)              | Pass      | ₹25 entry: Couple total stayed 1,872, Personal Spent 418 -> 443                                                                              |

## Part 2. docs/qa/e2e-journeys.md sections 5 and 6

| #                                              | Result        | Note                                                                         |
| ---------------------------------------------- | ------------- | ---------------------------------------------------------------------------- |
| 5.1 Couple group looks like Personal           | Pass          | Monthly view, Bills, Budget; "Spent ₹1,872.0" shows a stray ".0" (P2)        |
| 5.2 Household expense, Share it default        | Not run       | Needs a second user to compare pool totals (U3 not available on this device) |
| 5.3 "Only me" entry stays private              | Pass (A only) | Switch not under Save bar this time; U3 side not checked                     |
| 5.4 Household bill reminder                    | Not run       |                                                                              |
| 6.1 Income and expenses, monthly totals        | Pass          | Totals follow entries (538 -> 418 -> 443 as entries moved/added)             |
| 6.2 Recurring bill Mark paid / History         | Not run       |                                                                              |
| 6.3 Pause/resume recurring                     | Not run       |                                                                              |
| 6.4 Budget month switcher, Spending this month | Partial       | List opens; Back is wrong (bug 1)                                            |
| 6.5 Loan add, record EMI                       | Partial       | Add, close, delete work; EMI/edit payment not run                            |
| 6.6 Investment and rental                      | Not run       |                                                                              |
| 6.7 Personal privacy from U2/U3                | Needs device  | Needs another user                                                           |
| 6.8 Voice "Paid 450 for lunch, split with U2"  | Blocked       | See Part 4                                                                   |
| 6.9 Scan a receipt                             | Needs device  | Camera                                                                       |
| 6.10 Recap and Setup back navigation           | Partial       | Setup: Skip/Done work, no dead end                                           |

## Part 3. edge-cases.md P1 rows

| Row                                       | Result               | Note                                                                                                                                 |
| ----------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| E01 UTC expense day                       | Pass (Personal only) | See above                                                                                                                            |
| E02 currency switch x100                  | Fail (P0)            | Quick expense sheet; full Add expense form not tested                                                                                |
| E03 decimal comma / pasted                | Pass                 | `₹ 1 234` not tried                                                                                                                  |
| V01 clear amount saves unseen             | Pass (typed path)    | Typed "lunch 50 QA Goa Trip" went to a review card; "QAvoice fifty" (word number) became a draft with no amount. Live speech blocked |
| V02 Home hold-to-talk uses last group     | Blocked              | Needs speech input                                                                                                                   |
| V03 AI hold payer/split                   | Blocked              | Needs Pro and speech                                                                                                                 |
| V04 Personal voice never lands in a group | Blocked              | Personal tab has no mic entry reachable by touch here, and no speech                                                                 |
| P01 paused auto-post resume               | Needs device         | Needs clock moved 3 months                                                                                                           |
| P02 far-past start posts 60               | Not run              |                                                                                                                                      |
| A01 sign out offline                      | Not run              |                                                                                                                                      |
| M01 leave with second-currency debt       | Needs device         | Needs U2                                                                                                                             |
| S01 two devices edit same expense         | Needs device         |                                                                                                                                      |
| S02 server unreachable 10 min             | Needs device         |                                                                                                                                      |
| M02 leave with unsent changes             | Needs device         |                                                                                                                                      |
| C05 double tap save                       | Not run              |                                                                                                                                      |

## Part 4. Voice

Blocked. `adb emu avd hostmicon` returned OK, but the Google speech service fails: `SodaSpeechRecognizer: Failed to get language pack of required locale: error 13` then `NO_SPEECH_DETECTED`; the app shows "Couldn't hear that" for two `say` attempts. Only the typed ("Type instead") path was tested.

## Counts

Pass 19, Fail 14 (P0 1, P1 3, P2 10; some share a bug), Blocked 4, Needs device 7, Not run 13, Partial 3 (see tables).

## Bugs

1. **Android Back from Budgets / Reports drill-down goes to Personal Home** (P1). Steps: Personal > Planning > Budgets > "Spending this month" (or Reports > Spending) > press system Back. Expected: Budgets (or Reports). Actual: Personal Home ("Hi, QA"). No screenshot (state change only); crash log empty. Fix in #1863/#1870 is not working on the OTA 756b6e2a.
2. **Currency switch multiplies the amount by 100** (P0 money). Steps: Home > Add expense (Quick expense) > type 10.50 > currency pill > JPY. Expected: 10 or 11 JPY (value kept) or a clear conversion. Actual: 1050 (chips switch to +50/+100/+500/+1000). cur4.png.
3. **First tap with the keyboard open is swallowed** (P1). Steps: Quick expense, type an amount, tap "Just me" or the currency pill once. Expected: it selects. Actual: only the keyboard closes; the summary still reads "Split equally between 2". Needs a second tap. #1865 claim not met.
4. **Personal Add expense: Save is under the keyboard** (P2). Steps: Personal > Add expense, type amount and note. Actual: Save expense at y 1839 is hidden by the keyboard; taps type "y" into the note. Workaround: close the keyboard first.
5. **Quick sheet category row uneven** (P2): "Food & drink" tile 23 px above the rest (label wraps). q1.png, qn1.png.
6. **Quick sheet third group card clipped** (P2): card cut at the right edge. qn1.png.
7. **Review header wrong when a group is set** (P2): "Saved expenses waiting for a group" on a draft that has a group.
8. **Split sheet People tab empty** (P2): "No people yet" with existing friends; sp2.png.
9. **Review "Just me" label** (P2): no "(Personal)" text.
10. **Setup daily pace differs from Home** (P2): 6,880.20 vs 6,716.40.
11. **Couple Home total shows "₹1,872.0"** (P2): stray decimal.
12. **Date does not follow a timezone change until restart** (P2, known P10 class): after switching the time zone back the open form still said Fri, Nov 27.
13. **App blank after typed voice send** (P2, seen once): after sending a typed voice line and pressing Back, the next screen was an empty lavender page with no accessibility tree; a force-stop fixed it. Not reproduced.

## Leftovers created on the test account (not deleted)

Groups "QA_Three" (1:1) and "QA_Three, QAFriendB"; group expenses "QA_Split_26Nov" (₹100, in QA_Three), "QA_Move2_26Novyy | Y by" (₹90, in QA Goa Trip), "QA_Move3_26Novyyy" (₹60, in the new group). Deleted: my loan, ₹25 only-me entry, review draft.
