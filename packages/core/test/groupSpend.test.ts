import { describe, expect, it } from 'vitest';

import { groupSpend, type ExpenseSnapshot } from '../src/balances';
import type { GroupUnits } from '../src/group/units';
import type { CurrencyCode } from '../src/money/currency';
import type { MemberId } from '../src/split/types';

const id = (value: string): MemberId => value as MemberId;
const [a, b, c] = [id('a'), id('b'), id('c')];

function bill(
  amount: bigint,
  shares: Record<string, bigint>,
  extra: Partial<ExpenseSnapshot> = {},
): ExpenseSnapshot {
  return {
    id: String(Math.random()),
    currency: 'INR' as CurrencyCode,
    amount,
    payers: { [a]: amount },
    shares,
    date: '2026-12-01',
    ...extra,
  };
}

describe('groupSpend', () => {
  it('totals live bills and the reader share in exact minor units', () => {
    const { spend, forFamily } = groupSpend(
      [
        bill(10001n, { [a]: 3334n, [b]: 3334n, [c]: 3333n }),
        bill(500n, { [a]: 250n, [b]: 250n }),
        bill(9999n, { [a]: 9999n }, { deletedAt: '2026-12-02T00:00:00Z' }),
      ],
      null,
      a,
    );
    expect(spend).toEqual([{ currency: 'INR', total: 10501n, share: 3584n }]);
    expect(forFamily).toBe(false);
  });

  it('never adds two currencies together', () => {
    const { spend } = groupSpend(
      [
        bill(100n, { [a]: 100n }),
        bill(900n, { [a]: 900n }, { currency: 'USD' as CurrencyCode }),
        bill(50n, { [a]: 50n }, { currency: 'USD' as CurrencyCode }),
      ],
      null,
      a,
    );
    expect(spend).toEqual([
      { currency: 'USD', total: 950n, share: 950n },
      { currency: 'INR', total: 100n, share: 100n },
    ]);
  });

  it('counts a family of two or more as one share, like the hero balance', () => {
    const units: GroupUnits = { f1: { name: 'Sharma', members: [a, b], head: a } };
    const { spend, forFamily } = groupSpend(
      [bill(300n, { [a]: 100n, [b]: 100n, [c]: 100n })],
      units,
      b,
    );
    expect(spend[0]?.share).toBe(200n);
    expect(forFamily).toBe(true);
  });

  it('keeps a one-person unit as a plain person and no member as no share', () => {
    const units: GroupUnits = { f1: { name: 'Solo', members: [a], head: a } };
    const rows = [bill(300n, { [a]: 100n, [b]: 200n })];
    expect(groupSpend(rows, units, a)).toEqual({
      spend: [{ currency: 'INR', total: 300n, share: 100n }],
      forFamily: false,
    });
    expect(groupSpend(rows, null, null).spend[0]?.share).toBe(0n);
    expect(groupSpend([], null, a).spend).toEqual([]);
  });
});
