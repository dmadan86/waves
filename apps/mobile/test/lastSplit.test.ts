import { describe, expect, it } from 'vitest';

import type { ExpenseRow, ExpenseVersionRow } from '../src/data/types';
import { lastSplitSeed } from '../src/lib/lastSplit';
import { SplitKind } from '../src/lib/split';

const version = (overrides: Partial<ExpenseVersionRow> = {}): ExpenseVersionRow => ({
  id: 'version',
  version_no: 1,
  description: 'Dinner',
  category: null,
  category_meta: null,
  expense_date: '2026-01-01',
  currency: 'INR',
  amount: '1000',
  split_type: 'shares',
  split_params: { kind: 'shares', weights: { a: 2, b: 1 } },
  author_member_id: 'a',
  notes: null,
  payment_method: null,
  receipt_share_url: null,
  location: null,
  created_at: '2026-01-01T00:00:00Z',
  payers: [{ member_id: 'b', amount: '1000' }],
  shares: [
    { member_id: 'a', amount: '667' },
    { member_id: 'b', amount: '333' },
  ],
  ...overrides,
});

const row = (
  id: string,
  created_at: string,
  currentVersion: ExpenseVersionRow | null = version({ id: `${id}-version` }),
  deleted_at: string | null = null,
): ExpenseRow => ({ id, group_id: 'g', deleted_at, created_at, currentVersion });

describe('lastSplitSeed', () => {
  it('uses the newest expense', () => {
    const old = row('old', '2026-01-01T00:00:00Z');
    const recent = row(
      'recent',
      '2026-02-01T00:00:00Z',
      version({
        split_type: 'percent',
        split_params: { kind: 'percent', basisPoints: { a: 7000, b: 3000 } },
      }),
    );
    expect(lastSplitSeed([old, recent], ['a', 'b'], 'a')).toMatchObject({
      splitKind: SplitKind.Percent,
      percents: { a: '70', b: '30' },
    });
  });

  it('skips deleted expenses', () => {
    const deleted = row('deleted', '2026-03-01T00:00:00Z', version(), '2026-03-02T00:00:00Z');
    expect(
      lastSplitSeed([row('live', '2026-02-01T00:00:00Z'), deleted], ['a', 'b'], 'a')?.participants,
    ).toEqual(['a', 'b']);
  });

  it('keeps the sole payer', () => {
    expect(lastSplitSeed([row('x', '2026-01-01T00:00:00Z')], ['a', 'b'], 'a')?.payer).toBe('b');
  });

  it('uses me when the expense had multiple payers', () => {
    const multi = version({
      payers: [
        { member_id: 'a', amount: '500' },
        { member_id: 'b', amount: '500' },
      ],
    });
    expect(lastSplitSeed([row('x', '2026-01-01T00:00:00Z', multi)], ['a', 'b'], 'a')?.payer).toBe(
      'a',
    );
  });

  it('drops participants who left', () => {
    expect(lastSplitSeed([row('x', '2026-01-01T00:00:00Z')], ['b'], 'b')?.participants).toEqual([
      'b',
    ]);
  });

  it('uses me when the saved payer left', () => {
    expect(lastSplitSeed([row('x', '2026-01-01T00:00:00Z')], ['a'], 'a')?.payer).toBe('a');
  });

  it('reopens exact as equal and clears money text', () => {
    const exact = version({
      split_type: 'exact',
      split_params: { kind: 'exact', amounts: { a: 400n, b: 600n } },
    });
    expect(lastSplitSeed([row('x', '2026-01-01T00:00:00Z', exact)], ['a', 'b'], 'a')).toMatchObject(
      {
        splitKind: SplitKind.Equal,
        participants: ['a', 'b'],
        weights: {},
        percents: {},
      },
    );
  });

  it('returns null when there are no expenses', () => {
    expect(lastSplitSeed([], ['a'], 'a')).toBeNull();
  });
});
