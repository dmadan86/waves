import { describe, expect, it } from 'vitest';

import { poolExpensePayload } from '../src/group/ledgerMode';
import {
  enqueue,
  liveExpenses,
  MutationKind,
  overlayPending,
  type MirrorExpense,
} from '../src/sync/index.js';

const GROUP = 'family-b';

// A Share-it household's offline add, exactly as the queue stores it: pooled into an
// exact split, then JSON round-tripped so every minor unit is a string.
const queuedPayload = JSON.parse(
  JSON.stringify(
    poolExpensePayload({
      expenseId: 'e-milk',
      description: 'Milk',
      expenseDate: '2026-12-05',
      currency: 'USD',
      amount: '1200',
      splitParams: { kind: 'equal' },
      participants: ['m-a', 'm-b'],
      payers: { 'm-a': '1200' },
    }),
  ),
) as Record<string, unknown>;

const queue = enqueue([], {
  clientMutationId: 'cm-milk',
  kind: MutationKind.ExpenseCreate,
  groupId: GROUP,
  clientCreatedAt: '2026-12-05T07:38:00.000Z',
  payload: queuedPayload,
});

const total = (rows: readonly MirrorExpense[]) =>
  liveExpenses(rows).reduce((sum, row) => sum + BigInt(row.currentVersion!.amount), 0n);

describe('a queued Share-it expense', () => {
  it('shows at once, marked pending, with the pool shares', () => {
    expect(queuedPayload.splitParams).toEqual({ kind: 'exact', amounts: { 'm-a': '1200' } });

    const rows = overlayPending([], queue, { groupId: GROUP });

    expect(rows.map((row) => [row.id, row.pending])).toEqual([['e-milk', true]]);
    expect(rows[0]?.currentVersion?.shares).toEqual([{ member_id: 'm-a', amount: '1200' }]);
    expect(total(rows)).toBe(1200n);
  });

  it('is counted once when the server row lands, queued or drained', () => {
    const [pending] = overlayPending([], queue, { groupId: GROUP });
    const server = { ...pending!, pending: undefined } as MirrorExpense;

    expect(total(overlayPending([server], queue, { groupId: GROUP }))).toBe(1200n);
    expect(total(overlayPending([server], [], { groupId: GROUP }))).toBe(1200n);
  });
});
