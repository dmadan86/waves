# Recurring, budget, loan and wage maths tests, 2026-11-30

Follow-up to the splits/balances pass (`test/core-money`). Scope: personal recurring dates, budgets, loans/EMI, company wages and advances.

## Added

- `packages/core/test/moneyRecurring.edge.test.ts` (36 tests): month-end clamping (31st, Feb 28/29, 1900/2000), yearly Feb 29, anchor-day memory over a year, every-N-months, twice-a-month with 31st and with second day before the anchor, catch-up cap, resume/skip, DST and leap-day day deltas, budget month boundaries, exactly-at-cap, zero cap, JPY (0 decimals) and BHD (3 decimals), loan EMI/early payoff/overpay/zero principal/values above 2^53, `allowanceAmount` half-up rounding and rejects, `wageLine` advance caps and carry, `outstandingAdvance` by date, `wagePaidInPeriod` adjacency, `buildWageRun` totals, `wageSiteSplit` conserves every minor unit.
- `apps/mobile/test/moneyHelpers.edge.test.ts` (14 tests): `repaid`, `loanTotals`, `loanPaymentDefaults`, `budgetsOverview` (rounding, unclamped percent, overall cap wins, cross-currency isolation), `advanceLeft`, `wageStatus` and `teamWorkingDays` period boundaries.

## Bugs found

None in behaviour; every case held on the first real run. One doc fix: `loanOutstanding` (`packages/core/src/personal/compute.ts`) said "floored at zero" but intentionally returns a negative for an overpayment (already pinned by `edgeMoneyLoan.test.ts`); the comment now says so.

## Noted, not changed

- `outstandingAdvance(..., through)` limits advances and cash returns by `through` but counts every wage-payment recovery regardless of date. Harmless today (wage runs use the current period end); would understate a historic balance if a later wage payment exists.
- `wagePaidInPeriod` blocks an earlier period once a later one is paid. Deliberate (mirrors the server).
