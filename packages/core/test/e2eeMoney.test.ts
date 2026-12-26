import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeNetBalances, balanceSums } from '../src/balances/balances';
import type { ExpenseSnapshot } from '../src/balances/types';
import { computeShares } from '../src/split';
import { simplify } from '../src/simplify/simplify';
import {
  applyOps,
  balances,
  expenseRecordData,
  familyBalances,
  familySettleUp,
  memberClaimRecordData,
  payerField,
  settlementRecordData,
  shareField,
  storeToSnapshots,
  tick,
  upgradeOps,
  type MergeOp,
  type Store,
} from '../src/e2ee/index';
import { SettlementStatus } from '../src/balances/types';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';
const G = 'dddddddd-0000-4000-8000-000000000004';
const BASE = Date.now() - 60_000;
const stamp = (n: number, device = 'phone-a'): string => `${BASE + n}:0:${device}`;
const put = (
  id: string,
  kind: string,
  data: Record<string, unknown>,
  n: number,
  by = A,
  create = true,
): MergeOp => ({
  op: 'put',
  id,
  kind,
  createdBy: by,
  create: create ? true : undefined,
  fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, [value, stamp(n)]])),
});
const del = (id: string, n: number): MergeOp => ({ op: 'del', id, hlc: stamp(n) });
const receiveAll = (ops: MergeOp[]): Store => applyOps({}, ops, A, { trusted: true });
const mapsEqual = (
  a: ReturnType<typeof familyBalances>,
  b: ReturnType<typeof familyBalances>,
): void => {
  expect([...a].map(([c, m]) => [c, [...m].sort()]).sort()).toEqual(
    [...b].map(([c, m]) => [c, [...m].sort()]).sort(),
  );
};
const split = (
  amount: bigint,
  params: Parameters<typeof computeShares>[0]['params'],
  participants = [A, B, C],
) =>
  Object.fromEntries(
    computeShares({ amount, currency: 'INR', params, participants, seed: 'expense-vector' }),
  );
const expense = (
  id: string,
  amount: bigint,
  shares: Record<string, bigint>,
  payers: Record<string, bigint>,
  currency = 'INR',
) => ({
  id,
  description: id,
  amount,
  shares,
  payers,
  currency,
  date: '2026-12-20',
});
const toData = (e: ReturnType<typeof expense>) => expenseRecordData(e);

describe('E2EE money snapshots', () => {
  it('matches server balances for split vectors, edits, deletes, settlements, and claims', () => {
    const equal = expense('equal', 1001n, split(1001n, { kind: 'equal' }), { [A]: 1001n });
    const exact = expense(
      'exact',
      900n,
      split(900n, { kind: 'exact', amounts: { [A]: 100n, [B]: 300n, [C]: 500n } }),
      { [B]: 900n },
    );
    const percent = expense(
      'percent',
      777n,
      split(777n, { kind: 'percent', basisPoints: { [A]: 2000, [B]: 3000, [C]: 5000 } }),
      { [A]: 300n, [C]: 477n },
    );
    const shares = expense(
      'shares',
      1000n,
      split(1000n, { kind: 'shares', weights: { [A]: 2, [B]: 1, [C]: 1 } }),
      { [A]: 500n, [B]: 500n },
    );
    const initial = [equal, exact, percent, shares];
    const ops: MergeOp[] = initial.map((e, i) => put(e.id, 'expense', toData(e), 10 + i));
    ops.push(
      put(
        'edited',
        'expense',
        toData(expense('edited', 600n, { [A]: 300n, [B]: 300n }, { [A]: 600n })),
        20,
      ),
      put(
        'edited',
        'expense',
        { amount: 700n, [shareField(A)]: 700n, [shareField(B)]: null, [payerField(A)]: 700n },
        21,
        A,
        false,
      ),
      put(
        'deleted',
        'expense',
        toData(expense('deleted', 500n, { [A]: 250n, [B]: 250n }, { [A]: 500n })),
        22,
      ),
      del('deleted', 23),
      put(
        'settle-pending',
        'settlement',
        settlementRecordData({
          from_member_id: B,
          to_member_id: A,
          currency: 'INR',
          amount: 100n,
          date: '2026-12-20',
          status: SettlementStatus.Initiated,
        }),
        24,
      ),
      put(
        'settle-confirmed',
        'settlement',
        {
          ...settlementRecordData({
            from_member_id: C,
            to_member_id: A,
            currency: 'INR',
            amount: 75n,
            date: '2026-12-20',
          }),
          st_confirmed: true,
        },
        25,
      ),
      put(
        'claim-g',
        'member_claim',
        memberClaimRecordData({ ghostId: G, account: C, displayName: 'Casey' }),
        26,
        C,
      ),
      put(
        'ghost-expense',
        'expense',
        toData(
          expense(
            'ghost-expense',
            300n,
            { [G]: 100n, [C]: 100n, [A]: 100n },
            { [G]: 150n, [C]: 150n },
          ),
        ),
        27,
      ),
      put(
        'ghost-settlement',
        'settlement',
        settlementRecordData({
          from_member_id: G,
          to_member_id: B,
          currency: 'INR',
          amount: 25n,
          date: '2026-12-20',
          status: SettlementStatus.Confirmed,
        }),
        28,
      ),
    );
    const store = receiveAll(ops);
    const snapshots = storeToSnapshots(store);
    const edited = snapshots.expenses.find((e) => e.id === 'edited')!;
    expect(edited.shares).toEqual({ [A]: 700n });
    expect(snapshots.expenses.some((e) => e.id === 'deleted')).toBe(false);
    expect(edited.shares[A]).toBeDefined();
    const serverExpenses: ExpenseSnapshot[] = [
      ...initial,
      expense('edited', 700n, { [A]: 700n }, { [A]: 700n }),
      expense('ghost-expense', 300n, { [C]: 200n, [A]: 100n }, { [C]: 300n }),
    ];
    const serverSettlements = [
      {
        id: 'settle-pending',
        from: B,
        to: A,
        currency: 'INR',
        amount: 100n,
        status: SettlementStatus.Initiated,
        at: '2026-12-20T00:00:00.000Z',
      },
      {
        id: 'settle-confirmed',
        from: C,
        to: A,
        currency: 'INR',
        amount: 75n,
        status: SettlementStatus.Confirmed,
        at: '2026-12-20T00:00:00.000Z',
      },
      {
        id: 'ghost-settlement',
        from: C,
        to: B,
        currency: 'INR',
        amount: 25n,
        status: SettlementStatus.Confirmed,
        at: '2026-12-20T00:00:00.000Z',
      },
    ];
    const expected = computeNetBalances(serverExpenses, serverSettlements);
    mapsEqual(familyBalances(store), expected);
    for (const sum of balanceSums(expected).values()) expect(sum).toBe(0n);
    expect([...familySettleUp(store)]).toEqual(simplify(expected));
    const settled = familySettleUp(store).map((t, i) =>
      put(
        `suggestion-${i}`,
        'settlement',
        settlementRecordData({
          from_member_id: t.from,
          to_member_id: t.to,
          currency: t.currency,
          amount: t.amount,
          date: '2026-12-20',
          status: SettlementStatus.Confirmed,
        }),
        40 + i,
      ),
    );
    for (const sum of balanceSums(familyBalances(applyOps(store, settled, A))).values())
      expect(sum).toBe(0n);
    expect(
      balances(receiveAll(initial.map((e, i) => put(e.id, 'expense', toData(e), 10 + i)))),
    ).toEqual(
      Object.fromEntries(
        [
          ...familyBalances(
            receiveAll(initial.map((e, i) => put(e.id, 'expense', toData(e), 10 + i))),
          ).get('INR')!,
        ].sort(),
      ),
    );
  });

  it('encodes integer minor units, omits zero maps, and rejects mismatched totals', () => {
    expect(expenseRecordData(expense('e', 5n, { [A]: 5n, [B]: 0n }, { [A]: 5n }))).toMatchObject({
      amount: 5n,
      [shareField(A)]: 5n,
      [payerField(A)]: 5n,
    });
    expect(() => expenseRecordData(expense('e', 5n, { [A]: 4n }, { [A]: 5n }))).toThrow(RangeError);
  });

  it('ignores malformed records, reads v1 maps through upgradeOps, and keeps currencies separate', () => {
    let store = receiveAll([
      put('bad', 'expense', { currency: 'INR', amount: 'oops', expenseDate: 'bad' }, 1),
      put(
        'v1',
        'expense',
        {
          v: 1,
          currency: 'INR',
          amount: 100,
          expenseDate: '2026-12-20',
          shares: { [B]: 100 },
          payers: { [A]: 100 },
        },
        2,
      ),
      put('usd', 'expense', toData(expense('usd', 200n, { [B]: 200n }, { [A]: 200n }, 'USD')), 3),
    ]);
    expect(
      storeToSnapshots(store)
        .expenses.map((e) => e.id)
        .sort(),
    ).toEqual(['usd', 'v1']);
    const upgrade = upgradeOps(store.v1!);
    expect(upgrade).not.toBeNull();
    store = applyOps(store, [upgrade!], A);
    expect(familyBalances(store).has('USD')).toBe(true);
    expect(familyBalances(store).has('INR')).toBe(true);
  });

  it('converges across delivery order, duplicate messages, skewed clocks, and concurrent claims', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 50 }), { minLength: 4, maxLength: 20 }),
        (numbers) => {
          const ops: MergeOp[] = [];
          let clockA: string | null = null;
          let clockB: string | null = null;
          const expenseId = 'random-expense';
          const initial = expenseRecordData(
            expense(expenseId, 100n, { [A]: 50n, [B]: 50n }, { [A]: 100n }),
          );
          ops.push({
            op: 'put',
            id: expenseId,
            kind: 'expense',
            createdBy: A,
            create: true,
            fields: Object.fromEntries(
              Object.entries(initial).map(([k, v]) => [k, [v, tick(clockA, BASE + 1, 'a')]]),
            ),
          });
          clockA = tick(clockA, BASE + 1, 'a');
          numbers.forEach((n, i) => {
            const device = i % 2 ? 'b' : 'a';
            if (device === 'a') clockA = tick(clockA, BASE + n * 1000, device);
            else clockB = tick(clockB, BASE + n * 1000 + 3_600_000, device);
            const clock = device === 'a' ? clockA! : clockB!;
            if (i % 5 === 0) ops.push({ op: 'del', id: 'never-created', hlc: clock });
            else if (i % 4 === 0)
              ops.push({
                op: 'put',
                id: `claim-${i}`,
                kind: 'member_claim',
                createdBy: i % 2 ? B : C,
                fields: Object.fromEntries(
                  Object.entries(
                    memberClaimRecordData({
                      ghostId: G,
                      account: i % 2 ? B : C,
                      displayName: 'Guest',
                    }),
                  ).map(([k, v]) => [k, [v, clock]]),
                ),
              });
            else if (i % 3 === 0)
              ops.push({
                op: 'put',
                id: `settle-${i}`,
                kind: 'settlement',
                createdBy: A,
                create: true,
                fields: Object.fromEntries(
                  Object.entries(
                    settlementRecordData({
                      from_member_id: B,
                      to_member_id: A,
                      amount: BigInt(n),
                      currency: 'INR',
                      date: '2026-12-20',
                      status: i % 2 ? SettlementStatus.Confirmed : SettlementStatus.Initiated,
                    }),
                  ).map(([k, v]) => [k, [v, clock]]),
                ),
              });
            else
              ops.push({
                op: 'put',
                id: expenseId,
                kind: 'expense',
                createdBy: A,
                fields: {
                  amount: [100n + BigInt(n), clock],
                  [shareField(A)]: [BigInt(n), clock],
                  [shareField(B)]: [100n, clock],
                  [payerField(A)]: [100n + BigInt(n), clock],
                },
              });
          });
          const one = applyOps({}, ops, A, { trusted: true });
          const two = applyOps(
            {},
            [...ops].reverse().flatMap((op) => [op, op]),
            A,
            { trusted: true },
          );
          expect(one).toEqual(two);
          mapsEqual(familyBalances(one), familyBalances(two));
          for (const sum of balanceSums(familyBalances(one)).values()) expect(sum).toBe(0n);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('refuses negative shares on write and ignores a bill whose shares do not add up on read', () => {
    expect(() =>
      expenseRecordData(expense('n', 100n, { [A]: 110n, [B]: -10n }, { [A]: 100n })),
    ).toThrow(RangeError);
    // Two phones each moved the whole share: both entries survive, total is 200 for a 100 bill.
    const store = receiveAll([
      put('c', 'expense', toData(expense('c', 100n, { [A]: 100n }, { [A]: 100n })), 1),
      put('c', 'expense', { [shareField(B)]: 100n }, 2, A, false),
    ]);
    expect(storeToSnapshots(store).expenses).toEqual([]);
  });
});
