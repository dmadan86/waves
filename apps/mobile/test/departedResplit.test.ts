import { describe, expect, it } from 'vitest';
import { computeShares, parseSplitParams, type SplitParams } from '@waves/core';
import {
  buildResplitItem,
  classifyDepartedExpenses,
  RESPLIT_MODES,
  type Expense,
} from '../src/lib/departedExpenses';

function bill(id: string, amount: bigint, params: SplitParams, participants: string[]): Expense {
  const shares = computeShares({ amount, currency: 'INR', params, participants, seed: id });
  return {
    id,
    group_id: 'g',
    deleted_at: null,
    created_at: '',
    currentVersion: {
      id: 'v',
      version_no: 3,
      description: '',
      category: null,
      expense_date: '',
      currency: 'INR',
      amount: String(amount),
      split_type: params.kind,
      split_params: params,
      payers: [{ member_id: 'payer', amount: String(amount) }],
      shares: [...shares].map(([member_id, a]) => ({ member_id, amount: String(a) })),
    },
  };
}

const first = (e: Expense, gone: string[] = []) => {
  const r = classifyDepartedExpenses([e], 'a', undefined, new Set(gone));
  return [...r.equal, ...r.custom][0]!;
};
const total = (i: { shares: { amount_minor: string }[] }) =>
  i.shares.reduce((s, x) => s + BigInt(x.amount_minor), 0n);

describe('two departures', () => {
  it('never counts an already departed member as a recipient', () => {
    const c = first(bill('b1', 10000n, { kind: 'equal' }, ['a', 'u2', 'c', 'd']), ['u2']);
    expect(c.remainingParticipants).toEqual(['c', 'd']);
    const item = buildResplitItem(c)!;
    expect(item.shares.map((s) => s.member_id).sort()).toEqual(['c', 'd']);
    expect(total(item)).toBe(10000n);
  });

  it('leaves nobody to receive when everyone else has gone', () => {
    expect(first(bill('b2', 100n, { kind: 'equal' }, ['a', 'u2']), ['u2']).noneRemaining).toBe(
      true,
    );
  });
});

describe('re-split modes', () => {
  const pct = bill('p', 10000n, { kind: 'percent', basisPoints: { a: 2000, b: 5000, c: 3000 } }, [
    'a',
    'b',
    'c',
  ]);

  it('proportional keeps the percentages: 50/30/20 with 20 gone is 62.5/37.5', () => {
    const item = buildResplitItem(first(pct), 'proportional')!;
    expect(item.split_type).toBe('percent');
    expect(item.split_params).toEqual({ kind: 'percent', basisPoints: { b: 6250, c: 3750 } });
    expect(item.shares).toEqual([
      { member_id: 'b', amount_minor: '6250' },
      { member_id: 'c', amount_minor: '3750' },
    ]);
  });

  it('proportional keeps shares as shares', () => {
    const item = buildResplitItem(
      first(bill('s', 101n, { kind: 'shares', weights: { a: 1, b: 2, c: 2 } }, ['a', 'b', 'c'])),
      'proportional',
    )!;
    expect(item.split_type).toBe('shares');
    expect(item.split_params).toEqual({ kind: 'shares', weights: { b: 2, c: 2 } });
    expect(total(item)).toBe(101n);
  });

  it('proportional on exact amounts stays exact and follows the ratio', () => {
    const item = buildResplitItem(
      first(
        bill('x', 101n, { kind: 'exact', amounts: { a: 21n, b: 30n, c: 50n } }, ['a', 'b', 'c']),
      ),
      'proportional',
    )!;
    expect(item.split_type).toBe('exact');
    expect(total(item)).toBe(101n);
    expect(BigInt(item.shares[1]!.amount_minor)).toBeGreaterThan(
      BigInt(item.shares[0]!.amount_minor),
    );
  });

  it('equal splits the whole bill among the rest, as an equal bill', () => {
    const item = buildResplitItem(
      first(
        bill('y', 101n, { kind: 'exact', amounts: { a: 21n, b: 30n, c: 50n } }, ['a', 'b', 'c']),
      ),
      'equal',
    )!;
    expect(item.split_type).toBe('equal');
    expect(item.shares.map((s) => s.amount_minor).sort()).toEqual(['50', '51']);
  });

  it('every mode but keep adds up to the bill, to the paisa', () => {
    for (const amount of [1n, 7n, 101n, 99999n]) {
      for (const params of [
        { kind: 'percent', basisPoints: { a: 3333, b: 3334, c: 3333 } },
        { kind: 'shares', weights: { a: 1, b: 1.5, c: 3 } },
        { kind: 'exact', amounts: { a: amount, b: 0n, c: 0n } },
      ] as SplitParams[]) {
        const e = bill('r', amount, params, ['a', 'b', 'c']);
        const c = first(e);
        if (!c) continue;
        for (const mode of RESPLIT_MODES) {
          const item = buildResplitItem(c, mode);
          if (mode === 'keep') expect(item).toBeNull();
          else if (item) expect(total(item)).toBe(amount);
        }
      }
    }
  });
});

describe('a re-split bill stays readable', () => {
  /** The bill as it comes back after the write. */
  const saved = (e: Expense, item: NonNullable<ReturnType<typeof buildResplitItem>>): Expense =>
    ({
      ...e,
      currentVersion: {
        ...e.currentVersion!,
        split_type: item.split_type,
        split_params: item.split_params,
        shares: item.shares.map((s) => ({ member_id: s.member_id, amount: s.amount_minor })),
      },
    }) as unknown as Expense;

  it('keeps a member whose part rounds to nothing, so the bill recomputes', () => {
    // 4 paise by weight 1 : 1 : 100 : 100. b holds a leftover paisa, which may go to c or d once a is out.
    let zeroes = 0;
    for (let n = 0; n < 20; n += 1) {
      const e = bill(`tiny-${n}`, 4n, { kind: 'shares', weights: { a: 1, b: 1, c: 100, d: 100 } }, [
        'a',
        'b',
        'c',
        'd',
      ]);
      const c = first(e);
      if (!c) continue;
      const item = buildResplitItem(c, 'proportional')!;
      if (item.shares.some((s) => s.amount_minor === '0')) zeroes += 1;
      const after = saved(e, item).currentVersion!;
      expect(() =>
        computeShares({
          amount: 4n,
          currency: 'INR',
          params: parseSplitParams(after.split_params),
          participants: after.shares.map((s) => s.member_id),
          seed: e.id,
        }),
      ).not.toThrow();
      expect(() => classifyDepartedExpenses([saved(e, item)], 'b')).not.toThrow();
    }
    expect(zeroes).toBeGreaterThan(0);
  });

  it('opens a bill already saved with a member missing from its shares', () => {
    const e = bill('old', 100n, { kind: 'shares', weights: { a: 1, b: 1 } }, ['a', 'b']);
    e.currentVersion!.split_params = { kind: 'shares', weights: { a: 1, b: 1, dropped: 1 } };
    expect(classifyDepartedExpenses([e], 'a').custom[0]!.memberShare).toBe(50n);
  });
});

it("moves an earlier leaver's part too, so an uneven bill still adds up", () => {
  const e = bill(
    'two',
    10000n,
    { kind: 'exact', amounts: { a: 1000n, u2: 2000n, c: 3000n, d: 4000n } },
    ['a', 'u2', 'c', 'd'],
  );
  const item = buildResplitItem(first(e, ['u2']), 'share_equally')!;
  expect(item.shares).toEqual([
    { member_id: 'c', amount_minor: '4500' },
    { member_id: 'd', amount_minor: '5500' },
  ]);
});

it('gives the odd paisa by the expense id, the same as the web', () => {
  const got = ['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => {
    const e = bill(id, 101n, { kind: 'exact', amounts: { a: 10n, b: 10n, gone: 81n } }, [
      'a',
      'b',
      'gone',
    ]);
    const { custom } = classifyDepartedExpenses([e], 'gone', 'a', new Set(['gone']));
    const item = buildResplitItem(custom[0]!, 'proportional')!;
    return item.shares.find((share) => share.member_id === 'a')!.amount_minor;
  });
  expect(got).toEqual(['50', '51', '50', '51', '50']);
});
