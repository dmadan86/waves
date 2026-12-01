/**
 * Second pass at money-maths gaps: recurring income/bill rules, the spending
 * digest, and the Splitwise / generic CSV importers. Not a duplicate of
 * moneyEdges.test.ts, which covers company/phase4, wealth, simplify, convert and
 * settlement/apply.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  ImportProblemKind,
  importSplitwiseCsv,
  parseCsvAmount,
  parseCsvRow,
} from '../src/index.js';
import { draftFromText, draftProblems } from '../src/import/draft.js';
import { canUndoImport } from '../src/import/batch.js';
import { addToDate, dayDelta, recurringCatchUp, stepOccurrence } from '../src/personal/compute.js';
import {
  answerAmountsAreGrounded,
  buildSpendingDigest,
  fallbackAnswer,
  monthlyEquivalentMinor,
  type PersonalTxn,
} from '../src/personal/index.js';
import { Frequency, frequencyOf, scheduleFor } from '../src/personal/frequency.js';
import {
  INCOME_SOURCES,
  incomeSource,
  isIncomeSourceId,
  isInvestmentCategory,
} from '../src/personal/sources.js';
import type { PersonalRecurring } from '../src/personal/types.js';
import {
  chunkPages,
  readStatementPages,
  STATEMENT_MAX_ROWS,
  tableToPages,
  transactionRows,
  type ParseCallResult,
  type ParseRequest,
  type StatementPageInput,
  type StatementRow,
} from '../src/statement/index.js';
import { carRentalSplit, ridersSplit, treatSplit } from '../src/split/travel.js';

const ymd = (y: number, m: number, d: number): string =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const rule = (over: Partial<PersonalRecurring> = {}): PersonalRecurring => ({
  id: 'r',
  txnKind: 'income',
  amount: 5000000n,
  currency: 'INR',
  category: 'inc.salary',
  note: null,
  ...scheduleFor(Frequency.Monthly),
  anchorDate: '2026-01-31',
  nextDate: '2026-01-31',
  endDate: null,
  autoPost: true,
  active: true,
  ...over,
});

const walk = (r: PersonalRecurring, count: number): string[] => {
  const out = [r.nextDate];
  while (out.length < count) out.push(stepOccurrence(r, out[out.length - 1]!));
  return out;
};

// ── income sources ──────────────────────────────────────────────────────────

describe('income sources', () => {
  it('looks a source up by id, and treats custom or absent ids as null', () => {
    expect(incomeSource('inc.salary')?.label).toBe('Salary');
    expect(incomeSource('my-side-gig')).toBeNull();
    expect(incomeSource(null)).toBeNull();
  });

  it('keeps income and spend vocabularies apart', () => {
    for (const s of INCOME_SOURCES) expect(isIncomeSourceId(s.id)).toBe(true);
    expect(isIncomeSourceId('food')).toBe(false);
    expect(isIncomeSourceId('inc.unknown')).toBe(false);
    expect(isIncomeSourceId(null)).toBe(false);
    expect(new Set(INCOME_SOURCES.map((s) => s.id)).size).toBe(INCOME_SOURCES.length);
  });

  it('recognises investment categories by prefix only', () => {
    expect(isInvestmentCategory('inv.sip')).toBe(true);
    expect(isInvestmentCategory('invoice')).toBe(false);
    expect(isInvestmentCategory(null)).toBe(false);
    expect(isInvestmentCategory(undefined)).toBe(false);
  });
});

// ── recurring rules ─────────────────────────────────────────────────────────

describe('frequency mapping', () => {
  it('round-trips every named pattern', () => {
    for (const f of [
      Frequency.Monthly,
      Frequency.TwiceAMonth,
      Frequency.Weekly,
      Frequency.Fortnightly,
      Frequency.Quarterly,
      Frequency.HalfYearly,
      Frequency.Yearly,
    ]) {
      expect(frequencyOf(scheduleFor(f))).toBe(f);
    }
  });

  it('keeps an unnamed month interval as every-N-months, never monthly', () => {
    expect(frequencyOf(scheduleFor(Frequency.EveryNMonths, { interval: 5 }))).toBe(
      Frequency.EveryNMonths,
    );
    expect(frequencyOf({ cadence: 'monthly', interval: 0 })).toBe(Frequency.Monthly);
  });

  it('falls back safely on a bad N or a missing second day', () => {
    expect(scheduleFor(Frequency.EveryNMonths, { interval: 0 }).interval).toBe(2);
    expect(scheduleFor(Frequency.EveryNMonths, { interval: 1.5 }).interval).toBe(2);
    expect(scheduleFor(Frequency.EveryNMonths).interval).toBe(2);
    expect(scheduleFor(Frequency.TwiceAMonth).secondDay).toBe(15);
    expect(scheduleFor(Frequency.TwiceAMonth, { secondDay: 28 }).secondDay).toBe(28);
    expect(scheduleFor('nonsense' as Frequency).cadence).toBe('monthly');
  });
});

describe('recurring dates', () => {
  it('weekly and fortnightly hop exactly 7 / 14 days across month and year ends', () => {
    expect(addToDate('2026-12-28', 'weekly', 1)).toBe('2027-01-04');
    expect(addToDate('2028-02-25', 'weekly', 1)).toBe('2028-03-03');
    expect(addToDate('2027-02-25', 'weekly', 2)).toBe('2027-03-11');
  });

  it('month-end rules remember the 31st instead of settling on 28', () => {
    expect(walk(rule(), 6)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
    ]);
  });

  it('leap years: Feb 29 yearly returns on leap years only, and Jan 31 hits the 29th', () => {
    const y = rule({
      ...scheduleFor(Frequency.Yearly),
      anchorDate: '2024-02-29',
      nextDate: '2024-02-29',
    });
    expect(walk(y, 5)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
    expect(addToDate('2024-01-31', 'monthly', 1)).toBe('2024-02-29');
    expect(addToDate('2023-01-31', 'monthly', 1)).toBe('2023-02-28');
    // century rule: 2100 is not a leap year
    expect(addToDate('2096-02-29', 'yearly', 4)).toBe('2100-02-28');
  });

  it('twice a month: 15th and the 31st fire on the 15th and the last day', () => {
    const r = rule({
      ...scheduleFor(Frequency.TwiceAMonth, { secondDay: 31 }),
      anchorDate: '2026-01-15',
      nextDate: '2026-01-15',
    });
    expect(walk(r, 7)).toEqual([
      '2026-01-15',
      '2026-01-31',
      '2026-02-15',
      '2026-02-28',
      '2026-03-15',
      '2026-03-31',
      '2026-04-15',
    ]);
  });

  it('twice a month: anchor on the later day, and December rolls the year', () => {
    const r = rule({
      ...scheduleFor(Frequency.TwiceAMonth, { secondDay: 1 }),
      anchorDate: '2026-12-16',
      nextDate: '2026-12-16',
    });
    expect(walk(r, 4)).toEqual(['2026-12-16', '2027-01-01', '2027-01-16', '2027-02-01']);
  });

  it('twice a month with both days equal fires once a month', () => {
    const r = rule({
      ...scheduleFor(Frequency.TwiceAMonth, { secondDay: 10 }),
      anchorDate: '2026-03-10',
      nextDate: '2026-03-10',
    });
    expect(walk(r, 3)).toEqual(['2026-03-10', '2026-04-10', '2026-05-10']);
  });

  it('malformed dates are returned unchanged rather than rolled', () => {
    expect(addToDate('2026-02-30', 'monthly', 1)).toBe('2026-02-30');
    expect(
      stepOccurrence(
        rule({ ...scheduleFor(Frequency.TwiceAMonth), anchorDate: 'bad' }),
        '2026-01-01',
      ),
    ).toBe('2026-01-01');
    expect(dayDelta('nope', '2026-01-01')).toBe(0);
  });

  it('a semimonthly rule with no second day steps like monthly', () => {
    const r = rule({
      cadence: 'semimonthly',
      interval: 1,
      secondDay: null,
      anchorDate: '2026-01-31',
      nextDate: '2026-01-31',
    });
    expect(stepOccurrence(r, '2026-01-31')).toBe('2026-02-28');
  });

  it('catch-up posts every owed date, honours endDate, and caps a far-past anchor', () => {
    const weekly = rule({
      ...scheduleFor(Frequency.Weekly),
      anchorDate: '2026-10-01',
      nextDate: '2026-10-01',
    });
    expect(recurringCatchUp(weekly, '2026-10-22')).toEqual({
      dates: ['2026-10-01', '2026-10-08', '2026-10-15', '2026-10-22'],
      nextDate: '2026-10-29',
    });
    expect(recurringCatchUp({ ...weekly, endDate: '2026-10-10' }, '2026-10-22').dates).toEqual([
      '2026-10-01',
      '2026-10-08',
    ]);
    const old = rule({
      ...scheduleFor(Frequency.Weekly),
      anchorDate: '2000-01-01',
      nextDate: '2000-01-01',
    });
    expect(recurringCatchUp(old, '2026-01-01').dates).toHaveLength(60);
  });

  it('is identical in DST-observing and fixed zones, across the spring and autumn changes', () => {
    const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } })
      .process.env;
    const previous = env.TZ;
    const results: string[] = [];
    try {
      for (const tz of [
        'America/New_York',
        'Europe/London',
        'Australia/Lord_Howe',
        'Asia/Kolkata',
        'Pacific/Apia',
      ]) {
        env.TZ = tz;
        const weekly = rule({
          ...scheduleFor(Frequency.Weekly),
          anchorDate: '2026-03-01',
          nextDate: '2026-03-01',
        });
        const monthly = rule({ anchorDate: '2026-03-31', nextDate: '2026-03-31' });
        results.push(
          JSON.stringify([
            recurringCatchUp(weekly, '2026-11-15', 100).dates,
            walk(monthly, 9),
            dayDelta('2026-03-01', '2026-11-01'),
          ]),
        );
      }
    } finally {
      if (previous === undefined) delete env.TZ;
      else env.TZ = previous;
    }
    expect(new Set(results).size).toBe(1);
    const [weeklyDates, , days] = JSON.parse(results[0]!) as [string[], string[], number];
    expect(days).toBe(245);
    // every hop is exactly 7 calendar days, even over the 8 Mar / 1 Nov US changes
    for (let i = 1; i < weeklyDates.length; i += 1) {
      expect(dayDelta(weeklyDates[i - 1]!, weeklyDates[i]!)).toBe(7);
    }
  });

  it('property: every cadence moves strictly forward and monthly never skips a month', () => {
    const day = fc.record({
      y: fc.integer({ min: 1990, max: 2099 }),
      m: fc.integer({ min: 1, max: 12 }),
      d: fc.integer({ min: 1, max: 28 }).chain((d) => fc.constant(d)),
    });
    fc.assert(
      fc.property(
        day,
        fc.integer({ min: 28, max: 31 }),
        fc.constantFrom(
          Frequency.Weekly,
          Frequency.Monthly,
          Frequency.Quarterly,
          Frequency.Yearly,
          Frequency.TwiceAMonth,
        ),
        (base, anchorDay, f) => {
          const dim = new Date(Date.UTC(base.y, base.m, 0)).getUTCDate();
          const anchor = ymd(base.y, base.m, Math.min(anchorDay, dim));
          const r = rule({
            ...scheduleFor(f, { secondDay: 15 }),
            anchorDate: anchor,
            nextDate: anchor,
          });
          const dates = walk(r, 30);
          for (let i = 1; i < dates.length; i += 1) expect(dates[i]! > dates[i - 1]!).toBe(true);
          if (f === Frequency.Monthly) {
            for (let i = 1; i < dates.length; i += 1) {
              const [py, pm] = dates[i - 1]!.split('-').map(Number) as [number, number];
              const [cy, cm] = dates[i]!.split('-').map(Number) as [number, number];
              expect((cy - py) * 12 + (cm - pm)).toBe(1);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ── spending digest ─────────────────────────────────────────────────────────

let n = 0;
const txn = (over: Partial<PersonalTxn>): PersonalTxn => ({
  id: `t${n++}`,
  kind: 'expense',
  amount: 0n,
  currency: 'INR',
  category: null,
  note: null,
  date: '2026-10-15',
  loanId: null,
  recurringId: null,
  ...over,
});
const opts = { from: '2026-10-01', to: '2026-10-31', currency: 'INR' as const };

describe('spending digest windows and totals', () => {
  it('the previous window is the same length ending the day before, in a leap February', () => {
    const d = buildSpendingDigest([], { from: '2024-03-01', to: '2024-03-31', currency: 'INR' });
    expect(d.previous).toEqual({ from: '2024-01-30', to: '2024-02-29' });
    const d2 = buildSpendingDigest([], { from: '2026-01-01', to: '2026-01-01', currency: 'INR' });
    expect(d2.previous).toEqual({ from: '2025-12-31', to: '2025-12-31' });
  });

  it('a reversed or malformed window still yields a one-day span and no crash', () => {
    const d = buildSpendingDigest([], { from: '2026-10-10', to: '2026-10-01', currency: 'INR' });
    expect(d.previous.to).toBe('2026-10-09');
    const bad = buildSpendingDigest([], { from: 'x', to: 'y', currency: 'INR' });
    expect(bad.previous).toEqual({ from: 'x', to: 'x' });
  });

  it('ignores other currencies and malformed dates, counts income only in the window', () => {
    const d = buildSpendingDigest(
      [
        txn({ amount: 1000n }),
        txn({ amount: 9999n, currency: 'USD' }),
        txn({ amount: 7777n, date: 'garbage' }),
        txn({ kind: 'income', amount: 50000n }),
        txn({ kind: 'income', amount: 40000n, date: '2026-09-15' }),
      ],
      opts,
    );
    expect(d.spentMinor).toBe('1000');
    expect(d.incomeMinor).toBe('50000');
  });

  it('rounds the percentage toward zero in both directions and is null with no prior spend', () => {
    const up = buildSpendingDigest(
      [txn({ amount: 1999n }), txn({ amount: 1000n, date: '2026-09-15' })],
      opts,
    );
    expect(up.deltaMinor).toBe('999');
    expect(up.deltaPercent).toBe(99);
    const down = buildSpendingDigest(
      [txn({ amount: 1n }), txn({ amount: 3n, date: '2026-09-15' })],
      opts,
    );
    expect(down.deltaPercent).toBe(-66);
    expect(buildSpendingDigest([txn({ amount: 5n })], opts).deltaPercent).toBeNull();
  });

  it('property: spent minus previous equals the delta, with no float drift on big amounts', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            amount: fc.bigInt({ min: 1n, max: 10n ** 15n }),
            day: fc.integer({ min: 1, max: 30 }),
            prev: fc.boolean(),
          }),
          { maxLength: 30 },
        ),
        (items) => {
          const entries = items.map((i) =>
            txn({ amount: i.amount, date: i.prev ? ymd(2026, 9, i.day) : ymd(2026, 10, i.day) }),
          );
          const d = buildSpendingDigest(entries, opts);
          const cur = items.filter((i) => !i.prev).reduce((s, i) => s + i.amount, 0n);
          const prev = items.filter((i) => i.prev).reduce((s, i) => s + i.amount, 0n);
          expect(d.spentMinor).toBe(cur.toString());
          expect(d.previousSpentMinor).toBe(prev.toString());
          expect(d.deltaMinor).toBe((cur - prev).toString());
          const catSum = d.byCategoryByMonth.reduce((s, r) => s + BigInt(r.totalMinor), 0n);
          expect(catSum).toBe(cur);
        },
      ),
    );
  });
});

describe('spending digest recurring detection', () => {
  const sub = (date: string, amount: bigint, note = 'Netflix'): PersonalTxn =>
    txn({ date, amount, note });

  it('finds a monthly charge, ignores same-day double taps, tolerates +-10% drift', () => {
    const d = buildSpendingDigest(
      [
        sub('2026-08-05', 64900n),
        sub('2026-09-05', 64900n),
        sub('2026-10-05', 64900n),
        sub('2026-10-05', 64900n),
      ],
      opts,
    );
    expect(d.recurring).toEqual([
      {
        merchant: 'netflix',
        amountMinor: '64900',
        cadence: 'monthly',
        lastDate: '2026-10-05',
        occurrences: 3,
      },
    ]);
    const drift = buildSpendingDigest(
      [sub('2026-08-05', 60000n), sub('2026-09-05', 65000n), sub('2026-10-05', 66000n)],
      opts,
    );
    expect(drift.recurring).toHaveLength(1);
    const jump = buildSpendingDigest(
      [sub('2026-08-05', 30000n), sub('2026-09-05', 65000n), sub('2026-10-05', 66000n)],
      opts,
    );
    // the old, very different amount is not part of the run, so only two remain
    expect(jump.recurring).toHaveLength(0);
  });

  it('detects weekly, and yearly with only two occurrences', () => {
    const weekly = buildSpendingDigest(
      [
        sub('2026-10-06', 5000n, 'Gym'),
        sub('2026-10-13', 5000n, 'Gym'),
        sub('2026-10-20', 5000n, 'Gym'),
      ],
      opts,
    );
    expect(weekly.recurring[0]?.cadence).toBe('weekly');
    const yearly = buildSpendingDigest(
      [sub('2025-10-10', 120000n, 'Domain'), sub('2026-10-10', 120000n, 'Domain')],
      opts,
    );
    expect(yearly.recurring[0]).toMatchObject({ cadence: 'yearly', occurrences: 2 });
  });

  it('drops a stale charge and an irregular gap', () => {
    const stale = buildSpendingDigest(
      [sub('2026-03-05', 100n), sub('2026-04-05', 100n), sub('2026-05-05', 100n)],
      opts,
    );
    expect(stale.recurring).toEqual([]);
    const irregular = buildSpendingDigest(
      [sub('2026-07-05', 100n), sub('2026-09-05', 100n), sub('2026-10-05', 100n)],
      opts,
    );
    expect(irregular.recurring).toEqual([]);
  });

  it('orders recurring by amount then merchant, and caps the list at 20', () => {
    const entries: PersonalTxn[] = [];
    for (let i = 0; i < 25; i += 1) {
      const name = `Shop${String.fromCharCode(97 + (i % 26))}`;
      for (const date of ['2026-08-05', '2026-09-05', '2026-10-05']) {
        entries.push(sub(date, BigInt(1000 + i), name));
      }
    }
    const d = buildSpendingDigest(entries, opts);
    expect(d.recurring).toHaveLength(20);
    expect(BigInt(d.recurring[0]!.amountMinor)).toBeGreaterThan(
      BigInt(d.recurring[19]!.amountMinor),
    );
  });

  it('monthly equivalents: weekly x52/12 and yearly /12, truncated', () => {
    const base = { merchant: 'm', lastDate: '2026-10-01', occurrences: 3 };
    expect(monthlyEquivalentMinor({ ...base, amountMinor: '1200', cadence: 'weekly' })).toBe(5200n);
    expect(monthlyEquivalentMinor({ ...base, amountMinor: '1000', cadence: 'weekly' })).toBe(4333n);
    expect(monthlyEquivalentMinor({ ...base, amountMinor: '1000', cadence: 'yearly' })).toBe(83n);
    expect(monthlyEquivalentMinor({ ...base, amountMinor: '777', cadence: 'monthly' })).toBe(777n);
  });
});

describe('spending digest answers', () => {
  const digest = buildSpendingDigest(
    [
      txn({ amount: 123456n, category: 'food' }),
      txn({ amount: 100000n, category: 'food', date: '2026-09-15' }),
      txn({ amount: 4000n, date: '2026-10-03', note: 'Netflix' }),
      txn({ amount: 4000n, date: '2026-09-03', note: 'Netflix' }),
      txn({ amount: 4000n, date: '2026-08-03', note: 'Netflix' }),
    ],
    opts,
  );

  it('writes a plain answer with signs, zero-decimal currencies and the same-as case', () => {
    expect(fallbackAnswer(digest)).toContain('INR 1274.56');
    expect(fallbackAnswer(digest)).toContain('more than');
    const jpy = buildSpendingDigest(
      [
        txn({ currency: 'JPY', amount: 5n }),
        txn({ currency: 'JPY', amount: 5n, date: '2026-09-20' }),
      ],
      { ...opts, currency: 'JPY' },
    );
    expect(fallbackAnswer(jpy)).toContain('JPY 5 ');
    expect(fallbackAnswer(jpy)).toContain('the same as');
    const less = buildSpendingDigest(
      [txn({ amount: 1n }), txn({ amount: 150n, date: '2026-09-20' })],
      opts,
    );
    expect(fallbackAnswer(less)).toContain('INR 1.49 less than');
  });

  it('accepts only numbers the digest holds', () => {
    expect(answerAmountsAreGrounded('You spent INR 1,274.56, up 22% on last time.', digest)).toBe(
      true,
    );
    expect(answerAmountsAreGrounded('You spent 1274.56 on 3 things in 2026-10.', digest)).toBe(
      true,
    );
    expect(answerAmountsAreGrounded('You spent INR 1,274.57.', digest)).toBe(false);
    expect(answerAmountsAreGrounded('Up 99%.', digest)).toBe(false);
    expect(answerAmountsAreGrounded('Spent ₹99 on it', digest)).toBe(false);
    expect(answerAmountsAreGrounded('about 2026 things', digest)).toBe(true);
    expect(answerAmountsAreGrounded('1.234 is too many decimals', digest)).toBe(false);
    expect(answerAmountsAreGrounded('no digits at all', digest)).toBe(true);
  });
});

// ── Splitwise importer ──────────────────────────────────────────────────────

const HEADER = 'Date,Description,Category,Cost,Currency,Asha,Bharath';
const sw = (...rows: string[]): string => [HEADER, ...rows].join('\n');

describe('parseCsvRow', () => {
  it('keeps commas and doubled quotes inside quoted fields and trims around them', () => {
    expect(parseCsvRow('"a,b","c""d",e')).toEqual(['a,b', 'c"d', 'e']);
    expect(parseCsvRow(' a , "x" ')).toEqual(['a', 'x']);
    expect(parseCsvRow('')).toEqual(['']);
    expect(parseCsvRow('a,,b')).toEqual(['a', '', 'b']);
  });
});

describe('parseCsvAmount edge cases', () => {
  it('reads thousands separators, plus and minus, and rejects non-numbers', () => {
    expect(parseCsvAmount('1,234.50', 'INR')).toBe(123450n);
    expect(parseCsvAmount('+12', 'INR')).toBe(1200n);
    expect(parseCsvAmount('-0', 'INR')).toBe(0n);
    for (const bad of ['.5', '12.', '1e3', '--1', '1.2.3', 'abc']) {
      expect(parseCsvAmount(bad, 'INR')).toBeNull();
    }
  });

  it('pads short fractions and uses the currency exponent', () => {
    expect(parseCsvAmount('1.5', 'KWD')).toBe(1500n);
    expect(parseCsvAmount('12.345', 'KWD')).toBe(12345n);
    expect(parseCsvAmount('-5', 'KWD')).toBe(-5000n);
    expect(parseCsvAmount('7', 'JPY')).toBe(7n);
  });

  it('truncates, never rounds, extra decimals (pinned: the importer itself refuses them)', () => {
    expect(parseCsvAmount('1.999', 'INR')).toBe(199n);
    expect(parseCsvAmount('-0.005', 'INR')).toBe(0n);
  });

  it('property: digit-by-digit parse is exact for any minor amount', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: -(10n ** 18n), max: 10n ** 18n }), (minor) => {
        const neg = minor < 0n;
        const abs = neg ? -minor : minor;
        const text = `${neg ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
        expect(parseCsvAmount(text, 'INR')).toBe(minor);
      }),
    );
  });
});

describe('Splitwise dates', () => {
  const date = (value: string, country?: string): string | undefined =>
    importSplitwiseCsv(sw(`${value},X,,100.00,INR,50.00,-50.00`), { country }).expenses[0]?.date;

  it('reads a day above 12 as the day, whichever order it is in', () => {
    expect(date('13/04/2026')).toBe('2026-04-13');
    expect(date('04/13/2026')).toBe('2026-04-13');
    expect(date('13/04/2026', 'US')).toBe('2026-04-13');
  });

  it('an ambiguous date follows the country: day-first in India, month-first in the US', () => {
    expect(date('03/04/2026', 'IN')).toBe('2026-04-03');
    expect(date('03/04/2026', 'US')).toBe('2026-03-04');
    expect(date('03/04/2026')).toBe('2026-04-03');
  });

  it('one unambiguous row settles every ambiguous row in the file', () => {
    const r = importSplitwiseCsv(
      sw('03/04/2026,A,,10.00,INR,5.00,-5.00', '04/13/2026,B,,10.00,INR,5.00,-5.00'),
      { country: 'IN' },
    );
    expect(r.expenses.map((e) => e.date)).toEqual(['2026-03-04', '2026-04-13']);
  });

  it('accepts ISO and named months, and honours leap days', () => {
    expect(date('2024-02-29')).toBe('2024-02-29');
    expect(date('3 Mar 2026')).toBe('2026-03-03');
  });

  it('refuses an impossible date and still imports the good rows', () => {
    const r = importSplitwiseCsv(
      sw(
        '2026-02-29,Bad,,10.00,INR,5.00,-5.00',
        '2026-03-01,Good,,10.00,INR,5.00,-5.00',
        '31/02/2026,Worse,,10.00,INR,5.00,-5.00',
      ),
    );
    expect(r.expenses.map((e) => e.description)).toEqual(['Good']);
    expect(r.problems.map((p) => p.row)).toEqual([2, 4]);
  });
});

describe('Splitwise amounts, currency and balances', () => {
  it('names zero, over-precise and unbalanced rows and keeps the rest', () => {
    const r = importSplitwiseCsv(
      sw(
        '2026-03-01,Good,,100.00,INR,50.00,-50.00',
        '2026-03-01,Zero,,0.00,INR,0,0',
        '2026-03-01,Fine,,100.001,INR,50,-50',
        '2026-03-01,Skewed,,100.00,INR,50.00,-40.00',
        '2026-03-01,Payment,Payment,100.00,INR,50.00,-50.00',
        '2026-03-01,Cur,,10.00,XX,5.00,-5.00',
      ),
    );
    expect(r.expenses.map((e) => e.description)).toEqual(['Good']);
    expect(r.problems.map((p) => p.kind)).toEqual([
      ImportProblemKind.NonPositiveCost,
      ImportProblemKind.TooManyDecimals,
      ImportProblemKind.RowDoesNotBalance,
      ImportProblemKind.UnexpectedSettlement,
      ImportProblemKind.UnknownCurrency,
    ]);
  });

  it('applies the currency exponent: JPY has no decimals, KWD has three', () => {
    const jpy = importSplitwiseCsv(sw('2026-03-01,Ramen,,1200,JPY,600,-600'));
    expect(jpy.expenses[0]?.amount).toBe(1200n);
    expect(jpy.currency).toBe('JPY');
    const jpyBad = importSplitwiseCsv(sw('2026-03-01,Ramen,,1200.5,JPY,600,-600'));
    expect(jpyBad.expenses).toHaveLength(0);
    const kwd = importSplitwiseCsv(sw('2026-03-01,Tea,,1.234,KWD,0.617,-0.617'));
    expect(kwd.expenses[0]?.amount).toBe(1234n);
  });

  it('carries the last currency forward when a row leaves it blank', () => {
    const r = importSplitwiseCsv(
      sw('2026-03-01,A,,10.00,USD,5.00,-5.00', '2026-03-02,B,,10.00,,5.00,-5.00'),
    );
    expect(r.expenses.map((e) => e.currency)).toEqual(['USD', 'USD']);
  });

  it('property: payers and shares sum to the cost and balances sum to zero', () => {
    const net = fc.bigInt({ min: -100000n, max: 100000n });
    fc.assert(
      fc.property(fc.array(fc.tuple(net, net), { minLength: 1, maxLength: 12 }), (rows) => {
        const text = sw(
          ...rows.map(([a, b], i) => {
            const c = -(a + b);
            const cost = [a, b, c].filter((v) => v > 0n).reduce((s, v) => s + v, 0n);
            const f = (v: bigint): string =>
              `${v < 0n ? '-' : ''}${(v < 0n ? -v : v) / 100n}.${String((v < 0n ? -v : v) % 100n).padStart(2, '0')}`;
            return `2026-03-${String((i % 28) + 1).padStart(2, '0')},Row${i},,${f(cost)},INR,${f(a)},${f(b)}`;
          }),
        ).replace(HEADER, `${HEADER},Chitra`);
        const r = importSplitwiseCsv(text);
        for (const e of r.expenses) {
          expect(Object.values(e.payers).reduce((s, v) => s + v, 0n)).toBe(e.amount);
          expect(Object.values(e.shares).reduce((s, v) => s + v, 0n)).toBe(e.amount);
        }
        expect(Object.values(r.balances).reduce((s, v) => s + v, 0n)).toBe(0n);
      }),
      { numRuns: 100 },
    );
  });
});

// ── generic CSV importer ────────────────────────────────────────────────────

const generic = (...rows: string[]) =>
  draftFromText(['Date,Description,Amount,Paid by,Split,Currency', ...rows].join('\n'), {
    members: ['Asha', 'Bharath', 'Chitra'],
  });
const row0 = (d: ReturnType<typeof generic>) => d.rows[0]!;

describe('generic CSV: split cells', () => {
  it('reads equal, shares-free names, exact amounts and percentages', () => {
    const eq = row0(generic('2026-03-01,Dinner,300,Asha,Asha; Bharath; Chitra,INR'));
    expect(eq.split).toEqual({ kind: 'equal', among: ['Asha', 'Bharath', 'Chitra'] });
    expect(row0(generic('2026-03-01,Dinner,300,Asha,everyone,INR')).split).toEqual({
      kind: 'equal',
      among: 'everyone',
    });
    const exact = row0(generic('2026-03-01,Dinner,300,Asha,Asha:100.50; Bharath:199.50,INR'));
    expect(exact.split).toEqual({ kind: 'exact', amounts: { Asha: 10050n, Bharath: 19950n } });
    const pct = row0(generic('2026-03-01,Dinner,300,Asha,Asha:33.33%; Bharath:66.67%,INR'));
    expect(pct.split).toEqual({ kind: 'percent', basisPoints: { Asha: 3333, Bharath: 6667 } });
  });

  it('refuses splits that do not add up, repeat a name or mix styles', () => {
    const kinds = (cell: string) =>
      draftProblems(generic(`2026-03-01,Dinner,300,Asha,${cell},INR`)).map((p) => p.kind);
    expect(kinds('Asha:-5; Bharath:305')).toEqual([ImportProblemKind.SplitDoesNotAddUp]);
    expect(kinds('Asha:0; Bharath:0')).toEqual([ImportProblemKind.SplitDoesNotAddUp]);
    expect(kinds('Asha:40%; Bharath:40%')).toEqual([ImportProblemKind.PercentNot100]);
    expect(kinds('Asha:abc%; Bharath:50%')).toEqual([ImportProblemKind.UnparseableRow]);
    expect(kinds('Asha; Asha')).toEqual([ImportProblemKind.UnparseableRow]);
    expect(kinds('Asha:100; Bharath')).toEqual([ImportProblemKind.UnparseableRow]);
  });
});

describe('generic CSV: amounts that miss the cost', () => {
  it('reads them as shares and says so with a warning, not an error', () => {
    const r = generic('2026-03-01,Dinner,300,Asha,Asha:100; Bharath:100,INR').rows[0]!;
    expect(r.split).toEqual({ kind: 'shares', weights: { Asha: 100, Bharath: 100 } });
    expect(r.issues.map((i) => [i.severity, i.code])).toEqual([
      ['warning', ImportProblemKind.SplitDoesNotAddUp],
    ]);
  });
});

describe('generic CSV: payers, settlements and amounts', () => {
  it('reads multiple payers and checks they sum to the cost', () => {
    const ok = row0(generic('2026-03-01,Dinner,300,Asha:200 + Bharath:100,everyone,INR'));
    expect(ok.payers).toEqual({ Asha: 20000n, Bharath: 10000n });
    const bad = draftProblems(generic('2026-03-01,Dinner,300,Asha:200 + Bharath:50,everyone,INR'));
    expect(bad.map((p) => p.kind)).toEqual([ImportProblemKind.SplitDoesNotAddUp]);
    const unreadable = draftProblems(
      generic('2026-03-01,Dinner,300,Asha:0 + Bharath:300,everyone,INR'),
    );
    expect(unreadable.map((p) => p.kind)).toEqual([ImportProblemKind.UnparseableRow]);
  });

  it('a settlement needs two different people', () => {
    const d = draftFromText(
      [
        'Date,Description,Amount,Paid by,Owed by,Type',
        '2026-03-01,Pay,100,Asha,Bharath,settlement',
        '2026-03-02,Pay,100,Asha,Asha,settlement',
      ].join('\n'),
    );
    expect(d.rows[0]?.kind).toBe('settlement');
    expect(d.rows[0]?.settlement).toEqual({ from: 'Asha', to: 'Bharath' });
    expect(draftProblems(d).map((p) => p.kind)).toEqual([ImportProblemKind.UnexpectedSettlement]);
  });

  it('refuses refunds, zero and unknown currencies by name', () => {
    const kinds = (amount: string, cur = 'INR') =>
      draftProblems(generic(`2026-03-01,Thing,${amount},Asha,everyone,${cur}`)).map((p) => p.kind);
    expect(kinds('-5')).toEqual([ImportProblemKind.RefundNotSupported]);
    expect(kinds('0')).toEqual([ImportProblemKind.NonPositiveCost]);
    expect(kinds('5', '12')).toEqual([ImportProblemKind.UnknownCurrency]);
    expect(kinds('5')).toEqual([]);
  });

  it('skips a trailing Total row', () => {
    const d = generic('2026-03-01,Thing,5,Asha,everyone,INR', ',Total,5,,,');
    expect(d.rows).toHaveLength(1);
  });

  it('reads European decimals when the whole column uses commas', () => {
    const d = draftFromText(
      [
        'Date;Description;Amount;Paid by;Split',
        '2026-03-01;A;"1.234,56";Asha;everyone',
        '2026-03-02;B;"7,50";Asha;everyone',
      ].join('\n'),
    );
    expect(d.rows.map((r) => r.amount)).toEqual([123456n, 750n]);
  });
});

// ── small leftovers ─────────────────────────────────────────────────────────

describe('import undo window', () => {
  it('allows undo up to the boundary, not past it', () => {
    const at = new Date('2026-03-01T00:00:00Z');
    expect(canUndoImport(at, at)).toBe(true);
    expect(canUndoImport(at, new Date(at.getTime() + 365 * 24 * 3600 * 1000))).toBe(false);
  });
});

describe('travel splits', () => {
  it('rejects an empty ride and a car rental with only the exempt driver', () => {
    expect(() => ridersSplit([])).toThrow();
    expect(ridersSplit(['a', 'a', 'b']).participants).toEqual(['a', 'b']);
    expect(() =>
      carRentalSplit({ participants: ['d'], exemptDriver: 'd', amountMinor: 100n } as never),
    ).toThrow();
    expect(() => treatSplit({ host: 'h', participants: ['a'], amountMinor: 100n })).toThrow();
    expect(() => treatSplit({ host: 'h', participants: ['h'], amountMinor: -1n })).toThrow();
  });
});

// ── statement reading ───────────────────────────────────────────────────────

const page = (n: number, chars = 10): StatementPageInput => ({
  kind: 'text',
  page: n,
  text: 'x'.repeat(chars),
});
const image = (n: number): StatementPageInput => ({
  kind: 'image',
  page: n,
  base64: 'AA',
  mimeType: 'image/png',
});
const srow = (
  amount: string,
  direction: 'debit' | 'credit',
  balance: string | null,
): StatementRow => ({
  index: 0,
  date: '2026-03-01',
  description: 'x',
  amount,
  direction,
  ref: null,
  balance,
  confidence: 1,
  warnings: [],
});
const okResult = (
  rows: StatementRow[],
  over: Partial<Extract<ParseCallResult, { kind: 'ok' }>> = {},
): ParseCallResult => ({
  kind: 'ok',
  rows,
  currency: 'INR',
  openingBalance: null,
  warnings: [],
  continuation: null,
  quota: null,
  ...over,
});
const hints = {
  currency: 'INR',
  today: '2026-03-01',
  locale: null,
  country: null,
  bank: null,
  dateOrder: null,
};

describe('statement chunking', () => {
  it('splits at 5 pages, 3 images and 60k characters', () => {
    expect(chunkPages([1, 2, 3, 4, 5, 6].map((i) => page(i))).map((c) => c.length)).toEqual([5, 1]);
    expect(chunkPages([1, 2, 3, 4, 5].map(image)).map((c) => c.length)).toEqual([3, 2]);
    expect(chunkPages([page(1, 40_000), page(2, 30_000)]).map((c) => c.length)).toEqual([1, 1]);
    // a single oversize page is still sent, alone
    expect(chunkPages([page(1, 70_000)]).map((c) => c.length)).toEqual([1]);
    expect(chunkPages([])).toEqual([]);
  });
});

describe('readStatementPages', () => {
  it('threads the continuation token, keeps the first quota and opening balance, and reports progress', async () => {
    const seen: (string | null)[] = [];
    const progress: [number, number][] = [];
    const replies = [
      okResult([srow('100', 'debit', '900')], {
        continuation: 'tok1',
        openingBalance: '1000',
        quota: { used: 1, limit: 3 },
      }),
      okResult([srow('50', 'credit', '950')], {
        openingBalance: '7',
        quota: { used: 2, limit: 3 },
        currency: 'USD',
      }),
    ];
    const out = await readStatementPages({
      pages: [1, 2, 3, 4, 5, 6].map((i) => page(i)),
      importId: 'i',
      hints,
      call: async (req: ParseRequest) => {
        seen.push(req.continuation);
        return replies.shift()!;
      },
      onProgress: (d, t) => progress.push([d, t]),
    });
    expect(seen).toEqual([null, 'tok1']);
    expect(progress).toEqual([
      [5, 6],
      [6, 6],
    ]);
    expect(out).toMatchObject({
      ok: true,
      currency: 'INR',
      openingBalance: '1000',
      quota: { used: 1, limit: 3 },
      truncated: false,
    });
    if (out.ok) {
      expect(out.rows.map((r) => r.index)).toEqual([0, 1]);
      // the balance check runs over the whole file, across the request boundary
      expect(out.rows.every((r) => r.warnings.length === 0)).toBe(true);
    }
  });

  it('flags a balance break that only shows across chunks, and reads newest-first files', async () => {
    const broken = await readStatementPages({
      pages: [1, 2, 3, 4, 5, 6].map((i) => page(i)),
      importId: 'i',
      hints,
      call: async (req) =>
        req.pages.length === 5
          ? okResult([srow('100', 'debit', '900')], { openingBalance: '1000' })
          : okResult([srow('50', 'credit', '999')]),
    });
    expect(broken.ok && broken.rows[1]?.warnings).toEqual(['balance_mismatch']);
    const newest = await readStatementPages({
      pages: [page(1)],
      importId: 'i',
      hints,
      call: async () =>
        okResult([srow('50', 'credit', '950'), srow('100', 'debit', '900')], {
          openingBalance: '1000',
        }),
    });
    expect(newest.ok && newest.rows.flatMap((r) => r.warnings)).toEqual([]);
  });

  it('splits a dense chunk in halves, and gives up on a single dense page', async () => {
    const sizes: number[] = [];
    const out = await readStatementPages({
      pages: [1, 2, 3, 4].map((i) => page(i)),
      importId: 'i',
      hints,
      call: async (req) => {
        sizes.push(req.pages.length);
        return req.pages.length > 2 ? { kind: 'dense' } : okResult([srow('1', 'debit', null)]);
      },
    });
    expect(sizes).toEqual([4, 2, 2]);
    expect(out.ok && out.rows).toHaveLength(2);
    const odd = await readStatementPages({
      pages: [1, 2, 3].map((i) => page(i)),
      importId: 'i',
      hints,
      call: async (req) => (req.pages.length > 1 ? { kind: 'dense' } : { kind: 'dense' }),
    });
    expect(odd).toEqual({ ok: false, reason: 'dense' });
  });

  it('stops at the first failure and names it', async () => {
    let calls = 0;
    const out = await readStatementPages({
      pages: [1, 2, 3, 4, 5, 6].map((i) => page(i)),
      importId: 'i',
      hints,
      call: async () => {
        calls += 1;
        return calls === 1 ? okResult([]) : { kind: 'quota', used: 3, limit: 3 };
      },
    });
    expect(out).toEqual({ ok: false, reason: 'quota' });
  });

  it('truncates past the row cap and renumbers', async () => {
    const rows = Array.from({ length: STATEMENT_MAX_ROWS + 3 }, () => srow('1', 'debit', null));
    const out = await readStatementPages({
      pages: [page(1)],
      importId: 'i',
      hints,
      call: async () => okResult(rows),
    });
    expect(out.ok && out.truncated).toBe(true);
    expect(out.ok && out.rows).toHaveLength(STATEMENT_MAX_ROWS);
    expect(out.ok && out.rows[STATEMENT_MAX_ROWS - 1]?.index).toBe(STATEMENT_MAX_ROWS - 1);
  });
});

describe('spreadsheet to statement pages', () => {
  const sheet = [
    ['Account holder', 'ASHA KUMAR', ''],
    ['Date', 'Narration', 'Amount', 'Balance'],
    ['01/03/2026', 'UPI Swiggy', '100.00', '900.00'],
    ['02-Mar-2026', 'ATM', '200.00', '700.00'],
  ];

  it('cuts the preamble, keeps the header, and repeats it on every page', () => {
    expect(transactionRows(sheet)[0]).toEqual(sheet[1]);
    expect(transactionRows(sheet)).toHaveLength(3);
    const many = [sheet[1]!, ...Array.from({ length: 250 }, () => sheet[2]!)];
    const pages = tableToPages(many);
    expect(pages.map((p) => p.page)).toEqual([1, 2, 3]);
    for (const p of pages) {
      expect(p.kind === 'text' && p.text.startsWith('Date | Narration')).toBe(true);
    }
    expect(pages[2]?.kind === 'text' && pages[2].text.split('\n')).toHaveLength(1 + 10);
  });

  it('returns nothing when no row has a date, and keeps rows when there is no header', () => {
    expect(tableToPages([['a', 'b', 'c']])).toEqual([]);
    expect(transactionRows([['2026-03-01', 'x']])).toEqual([['2026-03-01', 'x']]);
  });
});
