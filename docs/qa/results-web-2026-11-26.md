# Web QA results, 2026-11-26 (surface W, app.wavs.co.in, signed in as U2)

Screenshots: /private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-web/
Test group left behind: "QA web 26Nov b" (U2 is owed/owes, not square, so it cannot be deleted by the app; contains ghosts Pal A, Pal C). "QA web 26Nov empty" was created and deleted.
Supabase MCP returned Unauthorized, so no server-side checks were possible; all verification is through the web UI.

## 1. Accounts and first run

| #   | Result  | Note                                                                                                                                                                                                                                  |
| --- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.2 | Blocked | Needs a fresh email code. Saved U2 session loaded fine (refresh worked) and Overview rendered. Name prompt "What should friends call you?" shown on load; U2 has no display name, so the app shows "Guest" in split rows (see Bug 7). |

## 2. Friends and groups

| #    | Result        | Note                                                                                                                                                                                                                                                |
| ---- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.2  | Needs device  | Invite page (/invite) shows QR, link, Copy, Reset. Join by U1/U3 not done.                                                                                                                                                                          |
| 2.4  | Needs device  | W half passes: equal split 12.50 over 3 gives 4.17/4.17/4.16, balances agree. No A/I to compare.                                                                                                                                                    |
| 2.5  | Pass (W half) | Exact 33.34+33.34+33.33=100.01 saved; wrong sum (33.34 x3) blocks Save with "These shares do not add up yet". Percent 33.33/33.33/33.34 saved, shares 1/2/3 of 100.01 = 16.67+33.34+50.00=100.01. Group balances sum to 0. A compare: Needs device. |
| 2.6  | Needs device  | Web form has a single "Who paid" choice, no two-payer entry.                                                                                                                                                                                        |
| 2.7  | Pass (W half) | Edit 12.50 to 20.00 works; History shows "Amount 12.50 to 20.00" and "Your balance 8.33 to 13.33".                                                                                                                                                  |
| 2.8  | Needs device  | Delete works ("Tap again to delete"), Activity logs it. No Undo toast on web delete (Bug 6).                                                                                                                                                        |
| 2.9  | Pass (W half) | Comment posted and shown. Push/A side: Needs device. Not listed in Activity (Bug 5).                                                                                                                                                                |
| 2.10 | Needs device  | Web add form has no per-expense currency or rate field (only group default).                                                                                                                                                                        |
| 2.11 | Needs device  | No receipt photo control on the web add form; nothing to view.                                                                                                                                                                                      |
| 2.12 | Partial       | Remove member works (confirm shown) but no toast; archive works, stays on settings, "Bring it back" restores; Delete for everybody asks first. Leave group not run (U2 sole admin). Activity labels removal as "You left the group" (Bug 4).        |

## 3. Settling up

| #   | Result        | Note                                                                                                                                                                                                                            |
| --- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1 | Pass (W half) | /settle and group Balances show the same plan (You pay Pal A 769.98 then). Other devices: Needs device.                                                                                                                         |
| 3.2 | Pass (W half) | Settle up > Cash > Mark as paid shows "Waiting for Pal A to confirm" with Withdraw; Activity "You recorded a settlement"; Withdraw (confirm) cancels. Amount is not editable (full only). U1 confirm prompt/push: Needs device. |
| 3.3 | Needs device  | Confirmation is on the other side.                                                                                                                                                                                              |

## 4. Offline and sync

| #   | Result       | Note                              |
| --- | ------------ | --------------------------------- |
| 4.2 | Needs device | Needs A editing at the same time. |

## 5. Couples and families

No W journeys.

## 6. Personal money

| #   | Result       | Note                                                                                                                                            |
| --- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 6.7 | Needs device | U2 /me shows "No entries yet" and the other users' Personal data is not visible anywhere on web, but U1's entries were not created in this run. |

## 8. Notifications and activity

| #   | Result | Note                                                                                                                                                                                                             |
| --- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8.3 | Fail   | Activity (group tab and /activity) lists create/add/edit/delete/settlement/cancel/rename/currency, but not the comment; group_deleted is shown as a raw key; delete rows do not name the expense (Bugs 3, 4, 5). |

## 9. Settings, data and money

| #   | Result       | Note                                               |
| --- | ------------ | -------------------------------------------------- |
| 9.7 | Needs device | Not run: would destroy the shared U2 test account. |

## Layout and general checks

- 1280 and 390 wide: 10 top routes, 13 settings routes, group sub-pages (members, invite, settings, insights, recurring, plan, recap, itemize): no horizontal overflow, no clipped boxes, no console errors on any (only the expected 404 from a route I guessed).
- Split math: equal, exact, percent, shares all add to the cent (see 2.5). Pairwise Friends totals match group balances.
- Decimal comma: Fail (Bug 2). Currency switch: Fail with expenses (Bug 1); with an empty group the switch works and the add form shows "(USD)".

## Bugs

1. Group currency change fails silently when the group has expenses. P1. Steps: group with expenses > Group settings > Currency USD > Save. Expected: saved (page says existing expenses keep their currency) or a clear error. Actual: PATCH groups?id=...&updated_seq=eq.37 returns 400, form just shows USD again, reload shows INR, no message. Works on an empty group. Screenshot: /private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-web/24-settings-save.png. Console: "Failed to load resource: 400".
2. Decimal comma rejected on web amount field. P1. Steps: Add expense > How much "12,50". Expected: 12.50 (mobile accepts it, #1868). Actual: "That is not an amount." and Save disabled; "1,250.50" and "12,5" also rejected. Same in settle? Not testable (amount fixed). Screenshot: /private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-web/04-comma-rejected.png. Console: none.
3. Activity shows raw key "You group_deleted group". P2. Steps: delete a group, open /activity. Screenshot: none (text seen in /activity).
4. Activity says "You left the group" when you removed another member (Pal B). P2. Steps: People > Remove Pal B. Expected: "You removed Pal B". Also delete rows say "deleted an expense" without the name.
5. Comment posted on an expense is missing from Activity. P2. Steps: comment on expense, open group Activity tab. Screenshot: /private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-web/11-activity.png.
6. No Undo after deleting an expense on web (and no toast of any kind after delete/remove member). P2. Steps: expense > Delete > Tap again. Expected: toast with Undo (journey 2.8). Actual: returns to group list silently.
7. Save redirect stalls intermittently. P1 (risk of duplicate saves). Steps: Add expense and Create group right after a page load; button stays "Saving…" or form stays on /new for more than 6-9 s although the data saved (expense-write returned 200). Later saves redirected in about 1.4 s. Screenshot: /private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-web/05-after-save.png. Console: none.
8. Own name shows as "Guest" in split rows and balances when display name is unset, while Who paid says "You". P2. The name prompt appears on load but is easy to skip.
9. Add-expense helper text reads "Split equally. For exact shares or an itemised bill, use the app." even when Exact/Shares are selected. P2.
