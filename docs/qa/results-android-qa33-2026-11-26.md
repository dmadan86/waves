# Android QA results: emulator qa33 (emulator-5556), 2026-11-26

Tester: Sonnet agent. Preview build `app.waves.mobile.preview`, user U1 (QA One, test account 1). Android 13 AVD, rooted.
Test data: group "QA Groups 26Nov" (members You, Alice, Bob added by name), kept for the owner to inspect. "QA Empty 26Nov ..." was created and deleted. Evidence in `/private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-qa33/`.
The Supabase MCP returned "Unauthorized", so no server-side checks were made; everything below is from the app UI only.

Setup notes

- The Zscaler/Tesco CA was NOT installed on the freshly booted AVD (Chrome: ERR_CERT_AUTHORITY_INVALID, app: "Check your connection"). I added the Tesco Root CA through a tmpfs overlay on `/system/etc/security/cacerts`; it is lost on every emulator reboot.
- On first launch the app showed the signed-out welcome screen, then the "Bring your records back?" sheet. After the CA fix it was signed in as U1 again, but Home showed 0 groups and zeros for about 60 s, then data appeared. Taps made during that window landed on a screen that re-laid itself out. I could not tell whether the sign-out was caused by the TLS failure; a later test with TLS failing and a cold start stayed signed in.

## 1. Accounts (only 1.6, 1.7)

| #   | Result          | Note                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.6 | Blocked         | Sign-out and sign-in not run: needs an email code (and sign-out would risk the shared U1 session).                                                                                                                                                                                                                                                                                             |
| 1.7 | Pass (P2 notes) | Hindi, Tamil, Arabic all switch live; Arabic mirrors tabs, headers, chevrons. Switched back to English and restarted to restore LTR. Notes: "You" in Paid by and the payer line, "NOVEMBER 2026" month header and "Thu, Nov 26"/"Nov 26" dates stay English in all three languages; Tamil description placeholder and "Scan receipt" title are clipped mid-glyph; Arabic "₹80" shows as "80₹". |

## 2. Friends and groups

| #    | Result         | Note                                                                                                                                                                                                                                                                                                                 |
| ---- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1  | Pass (partial) | Trip group created with Alice and Bob by name. U1 already had 3 groups, so the "first 2 groups free" rule is untestable; the 4th group showed the ad gate (Watch ad, then created). Double-tap on Create made one group.                                                                                             |
| 2.2  | Needs device   | Invite screen shows link and QR; joining and the "joined" notification need a second person.                                                                                                                                                                                                                         |
| 2.3  | Needs device   | QR join.                                                                                                                                                                                                                                                                                                             |
| 2.4  | Pass (partial) | Equal split 100 over 3 gives 66.67 lent (33.33/33.34). Cross-device appearance and push: Needs device.                                                                                                                                                                                                               |
| 2.5  | Pass           | Exact 40/35/25 (0.01 left is blocked with "left to assign"), shares 1:2:4 of 70 = 10/20/40, percent 50/30/20 of 60 = 30/18/12. All sum to the bill.                                                                                                                                                                  |
| 2.6  | Pass           | Two payers 40+40 on 80: balances add up (Bob 26.66, Alice and You +13.33).                                                                                                                                                                                                                                           |
| 2.7  | Fail           | See Bug 3: History tab does not show the edit until the expense is reopened. Edit itself saves and the history is right after reopen.                                                                                                                                                                                |
| 2.8  | Pass           | Delete, Undo (restored), Activity lists created, edited, deleted, restored in order. First Undo attempt was missed because the toast expired; not a bug.                                                                                                                                                             |
| 2.9  | Pass (partial) | Comment posted once (double tap on Post comment did not duplicate). Web to app and push: Needs device.                                                                                                                                                                                                               |
| 2.10 | Pass           | $20 with rate 80 gives 1,600 INR; per-person amounts use per-currency rounding (6.67/6.67/6.66 USD x 80), totals consistent. Default "market rate" 92.24 INR per USD shown.                                                                                                                                          |
| 2.11 | Fail           | Receipt photo taken with the emulator camera shows "Didn't send / Try again"; Try again failed three times. Could be emulator or network only; needs a device check.                                                                                                                                                 |
| 2.12 | Pass           | Remove member warns "Alice still owes 540.27"; Archive toast with Undo, group shows in Settings > Archived groups, Unarchive works; Leave and Delete dialogs shown. Leave on a 1-member group gives no warning that nobody remains. Delete group works. Remove/Leave not confirmed on the other side (Needs device). |

## 3. Settling up

| #   | Result    | Note                                                                                                                                 |
| --- | --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 3.1 | Pass      | "Who pays whom" lists Bob 153.66 and Alice 109.67, which equal the totals. Other devices: Needs device.                              |
| 3.2 | Fail (UX) | See Bug 2: receiver recording "Yes, received" still creates a "pending confirmation" payment that has to be confirmed a second time. |
| 3.3 | Pass      | Confirm received cleared Alice's balance (263.33 down to 153.66), Activity shows "Settlement confirmed". No toast seen.              |
| 3.4 | Blocked   | No payee with a UPI ID in the test data ("no UPI ID yet"); stopped before any payment handoff.                                       |
| 3.5 | Pass      | Empty group: Balances shows "Nothing to settle yet. Add an expense and the balances show up here."                                   |

## 4. Offline and sync

| #   | Result       | Note                                                                                                                                                                                              |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1 | Pass         | Airplane mode, 3 expenses added (cloud-pending icons, offline banner). After reconnect: all 3 present once, no error.                                                                             |
| 4.2 | Needs device | Concurrent edit with web.                                                                                                                                                                         |
| 4.3 | Pass         | Force-stop 0.6 s after Save: the expense saved once and was not doubled. A kill at ~0.1 s lost the save, but the form was restored as a draft; re-typing then merged into it. Nothing duplicated. |

## 8. Notifications and activity (in-app only)

| #   | Result          | Note                                                                                                                                                                                                                                                          |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8.1 | Skipped         | Emulator has no push token.                                                                                                                                                                                                                                   |
| 8.2 | Skipped         | Same.                                                                                                                                                                                                                                                         |
| 8.3 | Pass (P2 notes) | Group Activity and Home Activity list every action in order. Delete rows read "You deleted an expense" and show the category, not the title. Notification settings: toggles persist after leaving the screen. Reminders copy says "in the database" (jargon). |

## 9. Settings, data and money

| #   | Result         | Note                                                                                                                                                                                                                       |
| --- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9.1 | Pass           | With a device PIN set, the "Lock Waves" prompt appeared, App lock on, relaunch asks for the PIN, wrong PIN stays locked, right PIN opens. Lock turned off and the device PIN cleared afterwards.                           |
| 9.2 | Blocked        | Export CSV, all groups, behind an ad gate; after the ad the screen shows "Export ready: waves-export-2026-11-26.csv, 14 KB" but no share or save sheet opened and I could not find the file, so contents were not checked. |
| 9.3 | Blocked        | Needs a Google account for Drive.                                                                                                                                                                                          |
| 9.4 | Pass (partial) | Watch ad gives 6 credits via a 2-ad sequence, Home shows "6 credits". Create-group ad gate works online. Fail-closed does not hold offline: see Bug 1. 3rd-group credit path not run.                                      |
| 9.5 | Blocked        | Plans screen: "Plans could not be loaded" (emulator has no store billing); no purchase attempted.                                                                                                                          |
| 9.6 | Pass           | Contact us opens the mail app (Gmail welcome screen); recipient not verified.                                                                                                                                              |
| 9.7 | Not run        | Would destroy the shared U1 account.                                                                                                                                                                                       |

## Bugs

1. **Group-create ad gate fails open when offline** (P1). Steps: Home > Add a space > Create a group, fill name, tap Create group, ad sheet "Watch ad" appears, switch airplane mode on, tap Watch ad. Expected: blocked because the ad cannot load (per "ad gates fail closed"). Actual: group created in about 6 s with no ad (screenshot `fc1.png`). Not confirmed whether an ad was preloaded; no ad screen was shown.
2. **Receiver's "Yes, received" does not settle; creates a pending payment needing a second confirmation** (P1). Steps: Balances tab > Record on Alice (109.67) > "Got 109.67 from Alice?" > Yes, received. Expected: balance cleared. Actual: header shows "Alice says they paid you (7 days to confirm)" / "pending confirmation" and the balance stays 109.67 until "Confirm received" is tapped. For a not-yet-joined member nobody else could confirm. Screenshots `pay1.png`, `pay2.png`.
3. **Expense History tab stale after edit** (P2). Steps: open expense, edit amount 100 to 120, Save changes, open History. Expected: edit row with 100 to 120. Actual: only "Created by You 100" until the expense is closed and reopened (`hist.png`, then `hist2.png`).
4. **Person page shows the wrong direction** (P1, wording on money). Steps: group Settings > tap Bob (Bob owes You). Page shows "You owe 693.12" in red (`bob1.png`). Balances rows are right ("owes you"), but their accessibility labels also read "Bob. You owe 153.66" and "Alice. You owe 109.67".
5. **No upper limit on amount** (P2). Steps: Add expense, type 14 nines, Save. Expected: refuse or warn. Actual: saved 99,99,99,99,99,999 (about 1e14 rupees), group balance became 6,66,66,66,66,66,732.67; deleted afterwards. 14 digits is above 2^53 when stored in cents.
6. **Receipt photo upload fails** (P2, unconfirmed): see 2.11; shows "Didn't send" repeatedly.
7. **Fast typing into the amount field corrupts the value** (P2). `adb input text 99999999999999` produced ".99"; typing the same digits one by one worked. Probably only fast input, but a fast paste may do the same.
8. **Leave group has no last-member warning** (P2). 1-member group: "You step out, the group carries on" / "Your past expenses stay in the group history."
9. **Offline avatar initials and "Hi, You"-style fallback** (P2, already on the handoff list): a group created offline shows member avatar "S" instead of "QO".
10. **Notification settings copy** (P2): "Limited to one per person per day, in the database."
11. **Unexplained sign-out on first launch** (P1 if reproducible): signed-out welcome screen plus "nothing on this phone" restore prompt on first launch with no CA trust; Home empty for 60 s after sign-in returned. Could not reproduce with TLS failing on a normal cold start.

Crash log (`logcat -b crash`): only a Bluetooth stack abort (`libbluetooth_jni`, emulator system, not the app). No Waves crashes.
