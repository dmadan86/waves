import { describe, expect, it } from 'vitest';
import { detectIncomeStreams, incomeByDay, resolveStreams } from '../src/forecast/income.js';
import type { IncomeStream } from '../src/forecast/types.js';
import type { PersonalRecurring, PersonalTxn } from '../src/personal/types.js';

const txn = (
  id: string,
  date: string,
  amount: bigint,
  extra: Partial<PersonalTxn> = {},
): PersonalTxn => ({
  id,
  kind: 'income',
  amount,
  currency: 'INR',
  category: null,
  note: null,
  date,
  loanId: null,
  recurringId: null,
  ...extra,
});
const rule = (o: Partial<PersonalRecurring> = {}): PersonalRecurring => ({
  id: 'salary',
  txnKind: 'income',
  amount: 100_000n,
  currency: 'INR',
  category: null,
  note: 'Salary',
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-01-31',
  nextDate: '2026-02-28',
  endDate: null,
  autoPost: true,
  active: true,
  ...o,
});
const stream = (o: Partial<IncomeStream>): IncomeStream => ({
  id: 'x',
  name: 'x',
  shape: 'fixed',
  currency: 'INR',
  amount: 100n,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-01-01',
  endDate: null,
  workDays: [],
  low: null,
  expected: null,
  source: 'detected',
  ...o,
});

describe('forecast income', () => {
  it('projects monthly salary and quarterly lump on clamped calendar dates', () => {
    const rows = incomeByDay(
      [
        stream({ anchorDate: '2026-01-31', amount: 10n }),
        stream({ id: 'q', shape: 'periodic', amount: 50n, interval: 3, anchorDate: '2026-01-31' }),
      ],
      '2026-02-27',
      5,
    );
    // Jan 31 + one month clamps to Feb 28; quarterly also lands Feb 28 only if cadence step interval=3 so it does not.
    expect(rows.map((x) => x.low)).toEqual([0n, 10n, 0n, 0n, 0n]);
  });

  it('stops rental low band at lease end while expected assumes renewal', () => {
    const rows = incomeByDay(
      [
        stream({
          shape: 'rental',
          cadence: 'weekly',
          anchorDate: '2026-02-01',
          endDate: '2026-02-08',
          amount: 100n,
        }),
      ],
      '2026-02-08',
      8,
    );
    expect(rows[0]).toEqual({ low: 100n, expected: 100n });
    expect(rows[7]).toEqual({ low: 0n, expected: 100n });
  });

  it('spreads a six day wage week exactly and resolves declared overlap', () => {
    const daily = stream({
      shape: 'daily',
      amount: 100n,
      workDays: [0, 1, 2, 3, 4, 5],
      low: 600n,
      expected: 600n,
    });
    const rows = incomeByDay([daily], '2026-02-02', 7);
    expect(rows.reduce((s, x) => s + x.low, 0n)).toBe(600n);
    expect(rows[6]).toEqual({ low: 0n, expected: 0n });
    const declared = stream({ id: 'decl', source: 'declared', shape: 'fixed', amount: 100n });
    expect(
      resolveStreams([declared], [stream({ id: 'det', amount: 105n })]).map((x) => x.id),
    ).toEqual(['decl']);
  });

  it('detects a monthly rule and ignores other currencies', () => {
    const rows = detectIncomeStreams(
      [txn('a', '2026-01-01', 5n, { currency: 'USD' })],
      [rule()],
      '2026-02-01',
      'INR',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe('rule:salary');
  });

  it('uses repeated notes as detected evidence deterministically', () => {
    const txns = [
      txn('a', '2026-01-01', 500n, { note: 'Acme' }),
      txn('b', '2026-02-01', 500n, { note: 'Acme' }),
      txn('c', '2026-03-01', 500n, { note: 'Acme' }),
    ];
    expect(detectIncomeStreams(txns, [], '2026-03-02', 'INR')).toEqual(
      detectIncomeStreams([...txns].reverse(), [], '2026-03-02', 'INR'),
    );
  });

  it('computes irregular monthly percentile and trimmed mean with zero months included', () => {
    const amounts = [20_000n, 55_000n, 90_000n, 30_000n, 45_000n];
    const dates = ['2026-01-05', '2026-02-05', '2026-04-05', '2026-05-05', '2026-06-05'];
    const found = detectIncomeStreams(
      amounts.map((amount, i) => txn(`m${i}`, dates[i]!, amount)),
      [],
      '2026-07-01',
      'INR',
    );
    // Month totals [20k, 55k, 0, 90k, 30k, 45k]: p25 is 22.5k;
    // trimmed mean drops 0 and 90k, leaving (20+55+30+45)/4 = 37.5k.
    expect(found.find((x) => x.id === 'det:irregular')).toMatchObject({
      low: 22_500n,
      expected: 37_500n,
    });
  });

  it('excludes a single residual transaction above three times the median as a windfall', () => {
    const txns = [
      txn('a', '2026-01-05', 10_000n),
      txn('b', '2026-02-05', 20_000n),
      txn('c', '2026-03-05', 30_000n),
      txn('windfall', '2026-04-05', 1_000_000n),
      txn('e', '2026-05-05', 40_000n),
    ];
    const found = detectIncomeStreams(txns, [], '2026-06-01', 'INR');
    // Remaining month totals are [10k, 20k, 30k, 0, 40k]: p25 = 10k;
    // trimmed mean = (10k + 20k + 30k) / 3 = 20k.
    expect(found.find((x) => x.id === 'det:irregular')).toMatchObject({
      low: 10_000n,
      expected: 20_000n,
    });
  });
});
