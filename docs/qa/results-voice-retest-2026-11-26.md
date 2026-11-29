# Voice re-check after OTA (PR #1879): emulator qa33 (emulator-5556), 2026-11-26

Tester: Sonnet agent. App: Waves preview, U1 (QA One), typed path (voice screen, "Type instead"). OTA loaded after 3 relaunches (4-card result on the first two, single card on the third). Zscaler CA was still mounted. Screenshots: `/private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-voice2/`.

| ID      | Where                     | Result | What the card showed                                                                                                                                                                                                                                                                                                                       |
| ------- | ------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1      | Personal                  | Pass   | ONE card "food 20, tea 30, dress 1000, shoes 800", ₹1,850. "food 20, tea 30 and dress 1000": one card, ₹1,050, same note style.                                                                                                                                                                                                            |
| M1      | QA Goa Trip               | Pass   | Same single ₹1,850 card (Paid by You, Equally 3 people); ₹1,050 for the 3-item text.                                                                                                                                                                                                                                                       |
| M1 save | Personal                  | Pass   | Add expense saved ONE expense "₹1,850.00 food 20, tea 30, dress 1000, shoes 800 · Personal"; removed with Undo ("Removed ...").                                                                                                                                                                                                            |
| M2      | Personal                  | Pass   | "$10 for dress, 16 rupees for tea": asks "US or Australian dollars?" then two cards ($10 dress, ₹16 tea). "10 dollars dress, 16 rupees tea, 5 dollars cab": same question, then "$15 dress 10, cab 5" + "₹16 tea".                                                                                                                         |
| M2      | QA Goa Trip               | Pass   | Same two cards each; group also shows "= ₹922.40 in the group's money, 1 $ = ₹92.24" and "= ₹1,383.60" (15 x 92.24, correct).                                                                                                                                                                                                              |
| D       | Home mic, Personal, group | Pass   | Review badge 4 at start (these were 4 old drafts from my own pre-OTA runs, all "20 rupees for food..." ₹1,850). Then 13 typed parses closed unsaved (Close X, Android Back, Close; Personal, Home mic and group, including M1/M2/lunch/lakh/amount 0): badge stayed 4, also after a force-stop relaunch. Group close x3 (tea 5x): still 4. |
| P       | Goa Trip, QA Groups 26Nov | Pass   | Paid by QA Three / Alice: "Paid by" label on one line, value shows the name (no UUID).                                                                                                                                                                                                                                                     |
| A1      | Personal, Goa             | Pass   | "lunch fifty" = lunch, ₹50.                                                                                                                                                                                                                                                                                                                |
| A2      | QA Groups 26Nov           | Pass   | "I paid 900, Alice owes 300" = ONE card "an expense" ₹900, Paid by You, Split by amounts 2 people: You ₹600, Alice ₹300 (Bob not included).                                                                                                                                                                                                |
| A3      | Personal, Goa             | Pass   | "one lakh twenty" asks "Was that ₹1,00,020.00 or ₹1,20,000.00?" with two buttons.                                                                                                                                                                                                                                                          |
| Z       | Personal, Goa             | Pass   | Amount 0: "Enter an amount" message on the card; Add expense saves nothing.                                                                                                                                                                                                                                                                |

## Observations (not in the brief)

- B7 reproduced: after saving then "Add another" (Personal), tapping "Type instead", typing and sending left a blank lavender screen with an empty UI dump (keyboard up). Back, then force-stop and relaunch recovered. Avoid in retests; the "Edit text" pencil on the card is a reliable way to enter another sentence.
- No stray expenses left. The 4 Review drafts were deleted (Review shows "All caught up"). Only one expense was saved (M1 in Personal) and it was removed.
- At card load the Review row still shows drafts created before the fix (old drafts persist; the fix only stops new ones).
- adb text typing right after the keyboard opens can drop the first characters (once "20 rupee" was lost); test artifact.

## Blank screen re-check (after OTA, PR #1881), emulator qa33, 2026-11-26

5 force-stop/relaunches (~20 s apart) before testing. Screenshots: `/private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-voice3/`.

Sequence: voice screen, Type instead, "coffee 120", Save (Change > QA One / Personal), Add another, Type instead, "tea 30".

| Run | Where                    | Result                                                                                                                                                         |
| --- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Home mic, Personal       | Pass: not blank; "tea 30" reviewed (tea, ₹30) and saved                                                                                                        |
| 2   | Home mic, Personal       | Pass: same                                                                                                                                                     |
| 3   | Home mic, Personal       | Pass: same                                                                                                                                                     |
| 4   | Inside QA Goa Trip (mic) | Pass: after Add another the typed field is already shown (no Type instead button, keyboard closed); tapping it and typing "tea 30" reviewed and saved normally |
| 5   | Home mic (Groups space)  | Pass: same as runs 1-3                                                                                                                                         |

Cleanup: all coffee (4 Personal, 1 Goa; Goa balance back to ₹85.66) and tea entries deleted/undone; pre-existing QA data untouched.
Logs: `logcat -b crash` empty. ReactNativeJS shows only RevenueCat BILLING_UNAVAILABLE (emulator) and the InteractionManager deprecation warning, no other JS errors.
Note: in the group voice screen, "Type instead" is not offered after Add another (input field is shown directly); likely intended.
