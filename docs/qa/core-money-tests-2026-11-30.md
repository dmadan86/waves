# Core money-maths tests, 2026-11-30

Scope: `packages/core` (money, split, balances, simplify, settlement).

## Coverage (vitest --coverage, v8)

|                                           | Before                        | After                         |
| ----------------------------------------- | ----------------------------- | ----------------------------- |
| Tests                                     | 3422                          | 3443                          |
| All files, stmts / branch / funcs / lines | 91.66 / 84.34 / 91.68 / 94.01 | 91.77 / 84.41 / 91.96 / 94.13 |
| `money/money.ts` stmts / branch           | 71.18 / 64.28                 | 100 / 95.23                   |
| `split/remainder.ts` branch               | 73.07                         | 76.92                         |

## Added: `packages/core/test/moneyCore.property.test.ts`

- Money value type: construction guards, arithmetic, currency-mismatch errors, no negative zero.
- Round half away from zero on both signs, zero divisor.
- `parseMajor` / `toMajorString` round-trip for every known currency (0-decimal JPY/KRW, 3-decimal KWD/BHD), huge and negative amounts.
- Equal split: sum equals total, spread at most 1 minor unit, order-independent, 1 minor unit across 3 people, zero amount.
- Shares and percent splits: sum equals total, zero weights pay nothing; `distributeProportionally` with negative amounts and zero weights.
- Balances sum to zero per currency (removed bills ignored), simplified plan settles every member and is deterministic.

## Bugs found

None. Every property held on the first run. Rounding is idempotent and the existing code handled all edge cases.

## Still thin (not touched)

`split/remainder.ts` hash/rotation branches, `simplify.ts` `explainTransfer`, `personal/wealth.ts`, `balances/convert.ts` 180-185, `personal/sources.ts`, `split/travel.ts`.
