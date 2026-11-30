import { describe, expect, it } from 'vitest';
import {
  companyEntryFromRow,
  nextWagePeriod,
  wagePaidInPeriod,
  type CompanyEntry,
} from '../src/company';

let n = 0;
const paid = (start: string, end: string, extra: object = {}): CompanyEntry =>
  companyEntryFromRow({
    id: `w${++n}`,
    group_id: 'g',
    member_id: 'emp',
    entry_kind: 'wage_payment',
    amount: 100,
    currency: 'INR',
    occurred_on: end,
    status: 'approved',
    created_at: '2026-11-01T00:00:00Z',
    period_start: start,
    period_end: end,
    ...extra,
  });

/** "This week" as the screen asks for it: the six days before `today`, and today. */
const week = (entries: readonly CompanyEntry[], today: string, firstStart: string) =>
  nextWagePeriod(entries, 'emp', firstStart, today);

describe('nextWagePeriod', () => {
  it('first pay: someone never paid starts on the first day asked for', () => {
    expect(week([], '2026-11-06', '2026-10-31')).toEqual({
      start: '2026-10-31',
      end: '2026-11-06',
    });
  });

  it('pay again a few days later: starts the day after the last paid day, not locked', () => {
    const friday = paid('2026-10-31', '2026-11-06');
    // The old rolling week (Nov 5 – 11) overlapped Friday's run and showed Paid.
    expect(wagePaidInPeriod([friday], 'emp', '2026-11-05', '2026-11-11')).toBe(true);
    const next = week([friday], '2026-11-11', '2026-11-05');
    expect(next).toEqual({ start: '2026-11-07', end: '2026-11-11' });
    // The server refuses an overlap or an out-of-order period; this one is neither.
    expect(wagePaidInPeriod([friday], 'emp', next!.start, next!.end)).toBe(false);
  });

  it('a gap: paying late still covers every day since the last paid day', () => {
    const first = paid('2026-10-31', '2026-11-06');
    // Day 8 after the last run: the old rolling week (Nov 8 – 14) left Nov 7 unpaid for ever.
    expect(week([first], '2026-11-14', '2026-11-08')).toEqual({
      start: '2026-11-07',
      end: '2026-11-14',
    });
    // Three weeks away, then back: one period from the last paid day, across the month end.
    expect(week([first], '2026-12-02', '2026-11-26')).toEqual({
      start: '2026-11-07',
      end: '2026-12-02',
    });
  });

  it('periods chain with no day skipped or paid twice', () => {
    const runs: CompanyEntry[] = [];
    const covered: string[] = [];
    for (const today of ['2026-11-06', '2026-11-11', '2026-11-11', '2026-11-20', '2026-12-01']) {
      const p = week(runs, today, '2026-10-31');
      if (!p) continue;
      expect(wagePaidInPeriod(runs, 'emp', p.start, p.end)).toBe(false);
      covered.push(`${p.start}..${p.end}`);
      runs.push(paid(p.start, p.end));
    }
    expect(covered).toEqual([
      '2026-10-31..2026-11-06',
      '2026-11-07..2026-11-11',
      '2026-11-12..2026-11-20',
      '2026-11-21..2026-12-01',
    ]);
  });

  it('already paid through the end asked for: nothing to pay', () => {
    const run = paid('2026-11-01', '2026-11-10');
    expect(week([run], '2026-11-10', '2026-11-04')).toBeNull();
    // "Last week" ending before the last paid day is not offered either.
    expect(week([run], '2026-11-03', '2026-10-28')).toBeNull();
  });

  it('counts only this person, and ignores deleted payments and legacy wages with no period', () => {
    const entries = [
      paid('2026-11-01', '2026-11-07', { member_id: 'other' }),
      paid('2026-11-01', '2026-11-07', { deleted_at: '2026-11-08T00:00:00Z' }),
      paid('2026-11-01', '2026-11-07', { period_start: null, period_end: null }),
    ];
    expect(week(entries, '2026-11-10', '2026-11-04')).toEqual({
      start: '2026-11-04',
      end: '2026-11-10',
    });
  });
});
