import { describe, expect, it } from 'vitest';
import { computeShares, type SplitParams } from '@waves/core';
import {
  buildResplitItem,
  classifyDepartedExpenses,
  departedBalanceAfter,
  groupExpensesByDate,
  resplitRowFigures,
  RESPLIT_SEARCH_MIN,
  showResplitSearch,
  viewerShareDelta,
  type Expense,
} from '../src/lib/departedExpenses';

function bill(
  id: string,
  date: string,
  params: SplitParams = { kind: 'equal' },
  participants = ['gone', 'me', 'x'],
): Expense {
  const shares = computeShares({ amount: 900n, currency: 'INR', params, participants, seed: id });
  return {
    id,
    group_id: 'g',
    deleted_at: null,
    created_at: '',
    currentVersion: {
      id: 'v',
      version_no: 1,
      description: id,
      category: null,
      expense_date: date,
      currency: 'INR',
      amount: '900',
      split_type: params.kind,
      split_params: params,
      payers: [{ member_id: 'x', amount: '900' }],
      shares: [...shares].map(([member_id, amount]) => ({ member_id, amount: String(amount) })),
    },
  };
}

describe('departed re-split sheet helpers', () => {
  it('groups bills by date, newest group first', () => {
    const groups = groupExpensesByDate([
      bill('a', '2026-12-05'),
      bill('b', '2026-12-07'),
      bill('c', '2026-12-05'),
    ]);
    expect(groups.map((g) => [g.date, g.rows.length])).toEqual([
      ['2026-12-07', 1],
      ['2026-12-05', 2],
    ]);
  });

  it('shows search only above 20 bills', () => {
    expect(showResplitSearch(RESPLIT_SEARCH_MIN)).toBe(false);
    expect(showResplitSearch(RESPLIT_SEARCH_MIN + 1)).toBe(true);
  });

  it('works out the viewer share per bill and the total rise', () => {
    const equal = bill('eq', '2026-12-07');
    const custom = bill('cu', '2026-12-07', {
      kind: 'exact',
      amounts: { gone: 300n, me: 300n, x: 300n },
    });
    const { equal: eq, custom: cu } = classifyDepartedExpenses([equal, custom], 'gone', 'me');
    const rows = [...eq, ...cu].map((c) => {
      const item = buildResplitItem(c, 'gone')!;
      return { currency: 'INR', ...resplitRowFigures(c, item, 'me') };
    });
    // Equal bill: 900 over me + x = 450 each (up from 300). Custom: their 300 split 150/150.
    expect(rows[0]).toMatchObject({ each: 450n, yours: 450n, delta: 150n });
    expect(rows[1]).toMatchObject({ each: null, yours: 450n, delta: 150n });
    expect(viewerShareDelta(rows).get('INR')).toBe(300n);
  });

  it('is settled only when nothing is left, so a bill they paid keeps the banner honest', () => {
    const net = (gone: bigint) => new Map([['INR', new Map([['gone', gone]])]]);
    const settled = (map: Map<string, bigint>) => [...map.values()].every((a) => a === 0n);
    // Owes 300, all of it from bills being re-split: nothing left.
    expect(settled(departedBalanceAfter(net(-300n), 'gone', new Map([['INR', 300n]])))).toBe(true);
    // They also paid a bill worth 100 to them: moving 300 of shares leaves them owed 100.
    const after = departedBalanceAfter(net(-200n), 'gone', new Map([['INR', 300n]]));
    expect(settled(after)).toBe(false);
    expect(after.get('INR')).toBe(100n);
    // A currency only in the moved shares still counts.
    expect(settled(departedBalanceAfter(new Map(), 'gone', new Map([['USD', 5n]])))).toBe(false);
  });
});
