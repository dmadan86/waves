import { describe, expect, it } from 'vitest';
import type { Expense } from '@waves/api-client';

import { buildResplitItem, classifyDepartedExpenses } from '../src/lib/departedResplit';

const BIG = 9007199254740993n; // 2^53 + 1
const gone = new Set(['gone']);

function bill(amount: bigint): Expense {
  const third = amount / 3n;
  return {
    id: 'e1',
    group_id: 'g',
    deleted_at: null,
    created_at: '2026-12-01T00:00:00Z',
    currentVersion: {
      id: 'v1',
      version_no: 1,
      description: 'Dinner',
      category: null,
      expense_date: '2026-12-01',
      currency: 'INR',
      amount: String(amount),
      split_type: 'equal',
      split_params: { kind: 'equal' },
      payers: [{ member_id: 'a', amount: String(amount) }],
      shares: [
        { member_id: 'a', amount: String(third) },
        { member_id: 'b', amount: String(third) },
        { member_id: 'gone', amount: String(amount - 2n * third) },
      ],
    },
  } as unknown as Expense;
}

const sum = (shares: { amount_minor: string }[]) =>
  shares.reduce((total, share) => total + BigInt(share.amount_minor), 0n);

describe('re-splitting a departed member', () => {
  it('moves the whole bill among who remains, exactly, above 2^53', () => {
    const { equal, custom } = classifyDepartedExpenses([bill(BIG)], 'gone', 'a', gone);
    const item = buildResplitItem([...equal, ...custom][0]!, 'equal')!;
    expect(item.shares.map((share) => share.member_id).sort()).toEqual(['a', 'b']);
    expect(sum(item.shares)).toBe(BIG);
  });

  it('writes nothing when the choice is to keep', () => {
    const { equal, custom } = classifyDepartedExpenses([bill(30000n)], 'gone', 'a', gone);
    expect(buildResplitItem([...equal, ...custom][0]!, 'keep')).toBeNull();
  });

  it('keeps shares adding up when only their part is shared', () => {
    const { equal, custom } = classifyDepartedExpenses([bill(10001n)], 'gone', 'a', gone);
    const item = buildResplitItem([...equal, ...custom][0]!, 'share_equally')!;
    expect(sum(item.shares)).toBe(10001n);
  });
});

/** An uneven bill; the phone's test pins the same figures, so the two write the same shares. */
function uneven(id: string): Expense {
  const base = bill(101n);
  const amounts = { a: '10', b: '10', gone: '81' };
  return {
    ...base,
    id,
    currentVersion: {
      ...base.currentVersion!,
      split_type: 'exact',
      split_params: { kind: 'exact', amounts },
      shares: Object.entries(amounts).map(([member_id, amount]) => ({ member_id, amount })),
    },
  } as Expense;
}

describe('matching the phone', () => {
  it('gives the odd paisa by the expense id, not always to the first member', () => {
    const got = ['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => {
      const { custom } = classifyDepartedExpenses([uneven(id)], 'gone', 'a', gone);
      const item = buildResplitItem(custom[0]!, 'proportional')!;
      expect(sum(item.shares)).toBe(101n);
      return item.shares.find((share) => share.member_id === 'a')!.amount_minor;
    });
    expect(got).toEqual(['50', '51', '50', '51', '50']);
  });

  it("moves an earlier leaver's part too, so an uneven bill still adds up", () => {
    const { custom } = classifyDepartedExpenses(
      [uneven('e1')],
      'gone',
      'a',
      new Set(['gone', 'b']),
    );
    const item = buildResplitItem(custom[0]!, 'share_equally')!;
    expect(item.shares).toEqual([{ member_id: 'a', amount_minor: '101' }]);
  });
});
