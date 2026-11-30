# Production sanity test, 2026-11-30

Run after the DB migration and edge function deploy. Deployed web app (app.wavs.co.in), signed in by emailed 6-digit code as the +wavestest test account only (no password, no Google button). Driven with Playwright.

| #   | Step                                                             | Result                  | Notes                                                                                                                                                             |
| --- | ---------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Create group "Sanity 30 Nov" + 2 placeholder people (Asha, Ravi) | PASS                    | Group showed "3 people".                                                                                                                                          |
| 2a  | Equal split, 300.00                                              | PASS                    | 100.00 each.                                                                                                                                                      |
| 2b  | Exact split (100.00 as 50/30/20)                                 | PASS                    | Saved.                                                                                                                                                            |
| 2c  | 0.00 expense                                                     | PASS (client-side only) | Save button stays disabled; no message explains why. The server path was not exercised from the web (no way to bypass the disabled button without raw API calls). |
| 3   | Edit expense (300 -> 450)                                        | PASS                    | Balances: You +350, Ravi -180, Asha -170 (expected 150+30, 150+20). Sum is 0. History shows "You edited this".                                                    |
| 4   | Record settlement                                                | NOT TESTED              | The web app has no record-settlement UI. `/settle` lists "Owes you" with Nudge only, and `settlementActions.ts` is used only there. Needs the phone app or MCP.   |
| 5   | Invite link opens join page                                      | PASS                    | Page shows "You're invited to Sanity 30 Nov", "Which one are you?" with Asha / Ravi / None of these. Not joined.                                                  |
| 6   | Receipt upload (r2-sign)                                         | NOT TESTED              | The web add-expense form has no receipt control; the settings page says receipt scanning lives in the phone app.                                                  |
| 7   | No raw DB / "server refused" text                                | PASS                    | None seen on any screen visited. Console errors were only a Google FedCM AbortError and an aborted request while signed out.                                      |

Cleanup: both expenses deleted (delete needs a second tap to confirm), group deleted for everybody; /groups shows "No groups yet".

## Observations

- Web "Exact amounts" works even though the helper text still says "For exact shares or an itemised bill, use the app."
- Zero-amount feedback is a silent disabled Save (see 2c).
