# Rules: invariants, money and monetization

## The invariants

These are the product promise, so they are tests, and CI blocks a merge if any
of them break:

| Invariant                                              | Where                                          |
| ------------------------------------------------------ | ---------------------------------------------- |
| Σ shares === expense total, for every split type       | `packages/core/test/split.property.test.ts`    |
| Σ balances === 0, per group per currency               | `packages/core/test/balances.property.test.ts` |
| Simplification never changes anyone's net position     | `packages/core/test/simplify.property.test.ts` |
| FX conversions are exactly reproducible                | `packages/core/test/money.test.ts`             |
| Stored balances === the ground-truth aggregate         | `packages/db/test/invariants.test.ts`          |
| Non-members can read nothing; guests only their group  | `packages/db/test/rls.test.ts`                 |
| Expense history cannot be rewritten or hard-deleted    | `packages/db/test/invariants.test.ts`          |
| Only a group member can create, delete or settle in it | `packages/db/test/m1-rpcs.test.ts`             |
| Only the payee can confirm a settlement                | `packages/db/test/m1-rpcs.test.ts`             |
| Replaying a mutation id never double-posts             | `packages/db/test/m1-rpcs.test.ts`             |
| A crash report carries no ledger                       | `apps/web/test/reporting.test.ts`              |

The client also recomputes each group's balances with `@waves/core` and compares
them against the server's `group_balances`. If they ever disagree, the group
screen says so rather than showing a number that might be wrong.

## Money rules

- Amounts are **`BIGINT` minor units** plus an ISO-4217 code. No float, no
  decimal, anywhere (ADR-003).
- Balances are **always derived**, never stored as a mutable running total
  (ADR-004). The Postgres tables are a cache that CI proves equal to the
  aggregate.
- The remainder of an uneven split rotates by expense id, so the same person
  does not always absorb the extra paisa (ADR-009).
- Waves **never moves money**. Settlement opens a UPI intent in the payer's own
  app and records the outcome (ADR-007).

## Monetization guardrail (ADR-011)

Manual expense entry, groups, all split types, balances, and settlement recording
are **unlimited and free, forever**. Export is a paid extra on Free: it costs 6
credits (`export_cost` in migration `20261029120000_credits`) or needs Pro. No daily caps, no ads in a money
flow. Convenience is what gets monetized: exports, AI scan volume beyond the free quota,
deeper analytics, trip passes, themes. Treat this as a review checklist item.

