import { describe, expect, it } from 'vitest';
import type { PersonalTxn } from '../src/personal/types';
import {
  parseSpendQuery,
  spendCategoryBlocks,
  spendRows,
  type SpendGroupExpense,
  type SpendQuery,
} from '../src/voice/spendQuery';

const TODAY = '2026-10-19';
const parse = (text: string): SpendQuery => parseSpendQuery(text, TODAY)!;
const txn = (over: Partial<PersonalTxn> = {}): PersonalTxn => ({
  id: 'p1',
  kind: 'expense',
  amount: 10000n,
  currency: 'INR',
  category: 'food',
  note: 'Lunch',
  date: TODAY,
  loanId: null,
  recurringId: null,
  ...over,
});
const group = (over: Partial<SpendGroupExpense> = {}): SpendGroupExpense => ({
  id: 'g1',
  groupId: 'goa',
  groupName: 'Goa trip',
  description: 'Cab',
  category: 'travel',
  date: TODAY,
  currency: 'INR',
  myShareMinor: 20000n,
  participantNames: ['Anu'],
  ...over,
});

describe('spendRows', () => {
  it('returns the rows a sum adds up, biggest first, with their category and group', () => {
    const rows = spendRows(
      parse('how much did I spend this month'),
      {
        txns: [
          txn(),
          txn({ id: 'p2', amount: 5000n, category: 'shopping' }),
          txn({ id: 'old', date: '2026-09-01' }),
          txn({ id: 'inc', kind: 'income' }),
        ],
        budgets: [],
      },
      [group()],
    );
    expect(rows.map((r) => r.id)).toEqual(['g1', 'p1', 'p2']);
    expect(rows[0]).toMatchObject({ groupId: 'goa', category: 'travel', source: 'group' });
  });
  it('filters by the category the question names', () => {
    const rows = spendRows(
      parse('how much did I spend on food this month'),
      { txns: [txn(), txn({ id: 'p2', category: 'shopping' })], budgets: [] },
      [group()],
    );
    expect(rows.map((r) => r.id)).toEqual(['p1']);
  });
});

describe('spendCategoryBlocks', () => {
  it('sums per category, biggest first, and drops zero rows', () => {
    const rows = spendRows(
      parse('how much did I spend this month'),
      {
        txns: [txn(), txn({ id: 'p2', amount: 15000n }), txn({ id: 'p3', category: null })],
        budgets: [],
      },
      [group(), group({ id: 'g2', myShareMinor: 0n })],
    );
    const [block] = spendCategoryBlocks(rows);
    expect(block!.currency).toBe('INR');
    expect(block!.total).toBe(55000n);
    expect(block!.slices.map((s) => [s.category, s.minor, s.count])).toEqual([
      ['food', 25000n, 2],
      ['travel', 20000n, 1],
      [null, 10000n, 1],
    ]);
  });
  it('never mixes currencies', () => {
    const rows = spendRows(
      parse('how much did I spend this month'),
      { txns: [txn(), txn({ id: 'usd', currency: 'USD', amount: 900n })], budgets: [] },
      [],
    );
    const blocks = spendCategoryBlocks(rows);
    expect(blocks.map((b) => [b.currency, b.total])).toEqual([
      ['INR', 10000n],
      ['USD', 900n],
    ]);
  });
  it('is empty with nothing spent', () => {
    expect(spendCategoryBlocks([])).toEqual([]);
  });
});
