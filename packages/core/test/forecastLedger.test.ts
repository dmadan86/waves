import { describe, expect, it } from 'vitest';
import { bufferFor, buildLedger } from '../src/forecast/ledger.js';
import type { IncomeStream } from '../src/forecast/types.js';

const salary: IncomeStream = {
  id: 'salary',
  name: 'Salary',
  shape: 'fixed',
  currency: 'INR',
  amount: 1000n,
  cadence: 'weekly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-01-05',
  endDate: null,
  workDays: [],
  low: null,
  expected: null,
  source: 'declared',
};

describe('forecast ledger', () => {
  it('applies opening balance, costs, variable buffer, and picks earliest tight day', () => {
    const ledger = buildLedger({
      today: '2026-01-05',
      days: 3,
      streams: [salary],
      fixed: [
        {
          id: 'past',
          label: 'Past bill',
          date: '2026-01-01',
          amount: 100n,
          source: 'child',
          category: null,
        },
      ],
      variablePerDay: 100n,
      openingBalance: null,
    });
    // Day 0: 0 + 1000 − 100 fixed − 100 variable − 10 conservative pad = 790.
    expect(ledger.days.map((d) => d.low)).toEqual([790n, 680n, 570n]);
    expect(ledger.days.map((d) => d.expected)).toEqual([800n, 700n, 600n]);
    expect(ledger.tightest.date).toBe('2026-01-07');
    expect(ledger.openingKnown).toBe(false);
    // 5% of the one 1,000-unit conservative receipt in the first 30 days.
    expect(bufferFor(ledger)).toBe(50n);
  });
});
