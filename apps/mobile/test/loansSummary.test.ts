import { describe, expect, it } from 'vitest';

import {
  loanTotals,
  loanTotalsByCurrency,
  matchesLoanFilter,
  repaid,
} from '../src/lib/loansSummary';

describe('loans summary', () => {
  it('totals what you owe and are owed, with counts', () => {
    const t = loanTotals([
      { direction: 'borrowed', left: 200n },
      { direction: 'borrowed', left: 50n },
      { direction: 'lent', left: 30n },
    ]);
    expect(t).toMatchObject({ owe: 250n, owed: 30n, total: 280n });
    expect(t.counts).toEqual({ all: 3, owe: 2, owed: 1 });
  });

  it('nets owed minus owe, negative when you owe more', () => {
    const rows = [
      { direction: 'borrowed' as const, left: 200n },
      { direction: 'lent' as const, left: 30n },
      { direction: 'lent' as const, left: 500n, status: 'closed' as const },
    ];
    expect(loanTotals(rows).net).toBe(-170n);
    expect(loanTotals([{ direction: 'lent', left: 70n }]).net).toBe(70n);
    const [inr, usd] = loanTotalsByCurrency(
      [
        { direction: 'borrowed', left: 5n, currency: 'INR' },
        { direction: 'lent', left: 9n, currency: 'USD' },
      ],
      'INR',
    );
    expect([inr?.net, usd?.net]).toEqual([-5n, 9n]);
  });

  it('filters by direction', () => {
    expect(matchesLoanFilter('borrowed', 'owe')).toBe(true);
    expect(matchesLoanFilter('borrowed', 'owed')).toBe(false);
    expect(matchesLoanFilter('lent', 'owed')).toBe(true);
    expect(matchesLoanFilter('lent', 'all')).toBe(true);
  });

  it('excludes closed loans from totals and counts', () => {
    expect(
      loanTotals([
        { direction: 'borrowed', left: 120n },
        { direction: 'borrowed', left: 80n, status: 'closed' },
      ]),
    ).toMatchObject({ owe: 120n, total: 120n, counts: { all: 1, owe: 1, owed: 0 } });
  });

  it('computes repaid share, clamped', () => {
    expect(repaid(200n, 200n)).toEqual({ amount: 0n, percent: 0 });
    expect(repaid(200n, 50n)).toEqual({ amount: 150n, percent: 75 });
    expect(repaid(200n, 0n)).toEqual({ amount: 200n, percent: 100 });
    expect(repaid(200n, 300n).amount).toBe(0n);
    expect(repaid(0n, 0n).percent).toBe(0);
  });
});

describe('loanTotalsByCurrency', () => {
  it('never adds two currencies together; the default currency leads', () => {
    const totals = loanTotalsByCurrency(
      [
        { direction: 'borrowed', left: 500n, currency: 'USD' },
        { direction: 'borrowed', left: 200n, currency: 'INR' },
        { direction: 'lent', left: 30n, currency: 'INR' },
        { direction: 'lent', left: 70n, currency: 'AED' },
        { direction: 'lent', left: 999n, currency: 'GBP', status: 'closed' },
      ],
      'INR',
    );
    expect(totals.map((t) => [t.currency, t.owe, t.owed, t.total])).toEqual([
      ['INR', 200n, 30n, 230n],
      ['AED', 0n, 70n, 70n],
      ['USD', 500n, 0n, 500n],
    ]);
  });

  it('leads with the first currency by code when none is in the default one', () => {
    expect(
      loanTotalsByCurrency([{ direction: 'lent', left: 5n, currency: 'USD' }], 'INR').map(
        (t) => t.currency,
      ),
    ).toEqual(['USD']);
    expect(loanTotalsByCurrency([], 'INR')).toEqual([]);
  });
});
