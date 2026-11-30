# Web Ask AI on Home groups, production check, 2026-11-30

Deployed web app (app.wavs.co.in), signed in as the `+wavestest` test account (an existing browser session; no secrets used). Driven with Playwright. Covers PR #2136 (AskSpending `space` prop) and #2134 (spending-ask accepts `space`, membership check).

| #   | Step                                                         | Result          | Notes                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Create Home group "AskAI QA 30 Nov"                          | PASS            | Settings confirm type Home.                                                                                                                                                                                                                        |
| 2   | Add 2 expenses (Groceries 120, Electricity 80)               | PASS            | Group showed "1 person · 2 expenses".                                                                                                                                                                                                              |
| 3   | Recap link on the group page                                 | PASS            | "Recap" links to `/g/<id>/recap`.                                                                                                                                                                                                                  |
| 4   | Ask AI panel appears on the group page                       | BLOCKED (gated) | Not shown. Production `feature_flags.spending_ask` is `enabled=false, rollout_percent=0`, so `AskSpending` renders nothing (it also needs Pro).                                                                                                    |
| 5   | Ask "How much did we spend this month?" and check the answer | BLOCKED (gated) | Called the function directly with the session and `space=<groupId>`: 402 `SPENDING_ASK_PAID`. This account has no Pro or trial (older than 15 days), so `waves_spending_ask_enabled` is false. The answer was not seen.                            |
| 6   | Non-member gets 403 NOT_A_MEMBER                             | NOT TESTED      | In the handler the paid gate (402) runs before the membership check, so a second non-Pro account would also get 402. Needs a Pro or trial account, or the flag on, to reach it. Covered only by `supabase/functions/spending-ask/handler.test.ts`. |

Cleanup: both expenses and the group deleted for everybody; `/groups` shows "No groups yet".

## To finish the check

Enable `spending_ask` for a test profile and give a `+wavestest` account Pro or a fresh trial (a new account has 15 days), then repeat steps 4 to 6 with a second, non-member Pro account.
