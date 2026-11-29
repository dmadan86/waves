# Settle-up + remind-to-pay fixes (branch fix/settle-remind)

1. Stale cancel. Realtime already listens to every event (`*`) on settlements and the pull merges by `updated_seq`, so no listener change was needed; the live feed only runs while the group screen is open (not verified on device why 5+ min). Fixes: `useConfirmSettlement`/`useDisputeSettlement` pull the group first (3s cap) and, if the payment is cancelled, queue nothing and show "{name} withdrew this payment" (`PaymentWithdrawnError`). The Rs 633 vs 933 came from `materialiseSettlements` applying a queued confirm to a stale/refused row (optimistic "confirmed" counted Rs 300 the server never did); core now applies a transition only to a pending row and ignores refused mutations.
2. UPI never syncs. Members' profiles ride inside group_members rows, re-sent only when the row's `updated_seq` moves; saving a profile moved nothing. Migration 20261229090000 adds an AFTER UPDATE trigger on profiles that touches the person's memberships (stamps seq). Saver's phone also flushes after save. NOT APPLIED.
3. Wrong person can remind. `canRemindFromBalanceRow` now needs `owesViewer` (settle plan owesMe, same currency). Server `waves_nudge_to_settle` already refuses (NOTHING_OWED via pairwise_balances); no migration. Other entry points (person page, Home, Friends, inline) already only use owed-to-me data.
4. Cash stored as UPI. Confirm sheet now has Cash/UPI/Bank/Other chips (default Cash when only noted, UPI after a hand-off to a UPI payee), stored as the method; inline settle too.
5. Placeholder routing. NOT DONE: `simplify` has no knowledge of placeholders; threading it in is an algorithm change for the owner to call.
6. Screen-reader direction. Other people's rows now say "X is owed / owes N" (`spokenRowBalance`), never "you owe" on someone else's creditor row.
7. Payment details screen: tab bar and mic stand down; label reads "Your ..." (`ownRailHint`).
8. "Includes USD bills": caption uses ISO codes.
9. Emails: person page strips a co-member's email client-side (`withoutCoMemberEmail`). The RPC still returns it (server replacement of `waves_person_profile` not written); web does not use it.
