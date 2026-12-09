/**
 * A malformed stored or queued amount must drop its row, not throw: these run
 * inside render-time memos, so a throw unmounts the screen on every launch.
 */

import { describe, expect, it } from 'vitest';

import type { ExpenseRow } from '@/data/types';
import { departedExpenseTotals, sortDepartedExpenses } from '@/lib/departedExpenses';
import { groupExpensesByPayer } from '@/lib/expensesByPayer';
import { safeBig } from '@/lib/safeBig';
import { tripRecap } from '@/lib/tripRecap';
import { vendorCandidates } from '@/lib/vendorCandidates';

function row(id: string, amount: string, payerAmount = amount): ExpenseRow {
  return {
    id,
    deleted_at: null,
    created_at: '2026-12-01T00:00:00Z',
    currentVersion: {
      amount,
      currency: 'INR',
      description: id,
      category: 'food',
      expense_date: '2026-12-01',
      split_type: 'equal',
      payers: [{ member_id: 'm1', amount: payerAmount }],
      shares: [{ member_id: 'm1', amount }],
    },
  } as unknown as ExpenseRow;
}

const GOOD = row('good', '500');
const BAD = row('bad', '12.5');
const BAD_PAYER = row('bad-payer', '500', 'abc');

describe('safeBig', () => {
  it('parses integers and returns null for anything else', () => {
    expect(safeBig('42')).toBe(42n);
    expect(safeBig(7)).toBe(7n);
    for (const bad of ['12.5', 'abc', null, undefined, {}, 1.5]) expect(safeBig(bad)).toBeNull();
  });
});

describe('malformed amounts skip the row', () => {
  it('tripRecap', () => {
    const recap = tripRecap([GOOD, BAD, BAD_PAYER], null);
    expect(recap.expenseCount).toBe(1);
    expect(recap.byCurrency[0]!.totalMinor).toBe(500n);
  });

  it('vendorCandidates', () => {
    const labels = { subEvent: (id: string) => id, category: () => null };
    expect(vendorCandidates([GOOD, BAD, BAD_PAYER], labels).map((c) => c.expenseId)).toEqual([
      'good',
      'bad-payer',
    ]);
  });

  it('groupExpensesByPayer', () => {
    const sections = groupExpensesByPayer([GOOD, BAD, BAD_PAYER], 'INR');
    expect(sections[0]!.total).toBe(500n);
  });

  it('departed expense totals and sort', () => {
    const rows = [GOOD, BAD] as never[];
    expect(departedExpenseTotals(rows).get('INR')).toBe(500n);
    expect(() => sortDepartedExpenses(rows, 'amount')).not.toThrow();
  });
});
