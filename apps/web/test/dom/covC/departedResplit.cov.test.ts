import { describe, expect, it } from 'vitest';
import type { Expense } from '@waves/api-client';

import { computeShares, parseSplitParams } from '@waves/core';

import { buildResplitItem, classifyDepartedExpenses } from '../../../src/lib/departedResplit';

function bill(splitType: string, params: Record<string, unknown>, id = 'e1'): Expense {
  const shares = computeShares({
    amount: 10000n,
    currency: 'INR',
    params: parseSplitParams(params),
    participants: ['a', 'b', 'gone'],
    seed: id,
  });
  return {
    id,
    group_id: 'g',
    deleted_at: null,
    created_at: '2026-12-01T00:00:00Z',
    currentVersion: {
      id: 'v1',
      version_no: 3,
      description: 'Dinner',
      category: null,
      expense_date: '2026-12-01',
      currency: 'INR',
      amount: '10000',
      split_type: splitType,
      split_params: params,
      payers: [{ member_id: 'a', amount: '10000' }],
      shares: [...shares].map(([member_id, amount]) => ({ member_id, amount: String(amount) })),
    },
  } as unknown as Expense;
}

const total = (shares: { amount_minor: string }[]) =>
  shares.reduce((sum, share) => sum + BigInt(share.amount_minor), 0n);
const byId = (shares: { member_id: string; amount_minor: string }[]) =>
  Object.fromEntries(shares.map((share) => [share.member_id, share.amount_minor]));

function only(expense: Expense) {
  const { equal, custom } = classifyDepartedExpenses([expense], 'gone', 'a');
  return [...equal, ...custom][0]!;
}

describe('re-splitting a departed member, by kind', () => {
  it('keeps a percent bill a percent bill, in the rest’s ratio', () => {
    const candidate = only(
      bill('percent', { kind: 'percent', basisPoints: { a: 2000, b: 6000, gone: 2000 } }),
    );
    expect(candidate.memberShare).toBe(2000n);
    const item = buildResplitItem(candidate, 'proportional')!;
    expect(item.split_type).toBe('percent');
    expect(item.base_version_no).toBe(3);
    expect(byId(item.shares)).toEqual({ a: '2500', b: '7500' });
  });

  it('keeps a shares bill a shares bill', () => {
    const candidate = only(bill('shares', { kind: 'shares', weights: { a: 1, b: 3, gone: 4 } }));
    const item = buildResplitItem(candidate, 'proportional')!;
    expect(item.split_type).toBe('shares');
    expect(item.split_params).toMatchObject({ kind: 'shares', weights: { a: 1, b: 3 } });
    expect(total(item.shares)).toBe(10000n);
  });

  it('spreads an exact bill in proportion to what each kept', () => {
    const candidate = only(
      bill('exact', { kind: 'exact', amounts: { a: '1000', b: '3000', gone: '6000' } }),
    );
    const item = buildResplitItem(candidate, 'proportional')!;
    expect(item.split_type).toBe('exact');
    expect(byId(item.shares)).toEqual({ a: '2500', b: '7500' });
  });

  it('adds only their part equally on share_equally', () => {
    const candidate = only(
      bill('exact', { kind: 'exact', amounts: { a: '1000', b: '3000', gone: '6000' } }),
    );
    const item = buildResplitItem(candidate, 'share_equally')!;
    expect(byId(item.shares)).toEqual({ a: '4000', b: '6000' });
  });

  it('marks a bill only they were on as having nobody left', () => {
    const expense = bill('exact', { kind: 'exact', amounts: { a: '0', b: '0', gone: '10000' } });
    const { custom } = classifyDepartedExpenses([expense], 'gone', 'a');
    expect(custom[0]!.noneRemaining).toBe(true);
    expect(buildResplitItem(custom[0]!, 'equal')).toBeNull();
  });

  it('sets aside a bill they paid', () => {
    const expense = bill('equal', { kind: 'equal' });
    (expense.currentVersion as { payers: unknown }).payers = [
      { member_id: 'gone', amount: '10000' },
    ];
    expect(classifyDepartedExpenses([expense], 'gone').paid).toHaveLength(1);
  });
});
