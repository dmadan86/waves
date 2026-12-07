/**
 * The shared rule behind `expense-write` (web Duplicate, agents, the API) and
 * `/sync`: equal and shares splits drop whoever left, so MEMBER_REMOVED never
 * reaches those callers. `expense-write` sends no creation time, so "now" is
 * the bill's moment.
 */
import { describe, expect, it, vi } from 'vitest';

import { applyReconciled, reconcileShares } from './removedMembers.ts';

const ME = 'a1';
const B = 'b1';
const JOSEPH = 'd1';

function service(rows: unknown[]) {
  const builder: Record<string, unknown> = {};
  builder.select = () => builder;
  builder.eq = () => builder;
  builder.in = () => builder;
  builder.or = () => Promise.resolve({ data: rows, error: null });
  return { from: vi.fn(() => builder) } as never;
}

const gone = [
  {
    id: JOSEPH,
    left_at: '2026-12-07T07:08:57Z',
    removed_at: '2026-12-07T07:08:57Z',
    ghost_name: 'Joseph',
    profiles: { display_name: null },
  },
];
const input = {
  groupId: 'g',
  amount: 1000n,
  currency: 'INR',
  params: { kind: 'equal' } as const,
  participants: [ME, B, JOSEPH],
  seed: 'e',
};

describe('reconcileShares', () => {
  it('re-splits an equal bill without the leaver (the expense-write case)', async () => {
    const out = await reconcileShares(service(gone), input);
    expect([...out.shares.keys()].sort()).toEqual([ME, B]);
    expect(out.moved).toMatchObject([{ id: JOSEPH, name: 'Joseph' }]);
  });

  it('is a no-op when nobody has left', async () => {
    const out = await reconcileShares(service([]), input);
    expect(out.shares.size).toBe(3);
    expect(out.dropped).toEqual([]);
  });

  it('hands the write the corrected shares', async () => {
    const write = vi.fn((resolved: { shares: Map<string, bigint> }) =>
      Promise.resolve({ data: { n: resolved.shares.size }, error: null }),
    );
    const out = await applyReconciled(service(gone), input, write);
    expect(out.data).toEqual({ n: 2 });
  });

  it('stops the write when the expense-head read fails', async () => {
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.in = () => builder;
    builder.or = () => Promise.resolve({ data: gone, error: null });
    builder.maybeSingle = () => Promise.resolve({ data: null, error: { message: 'boom' } });
    const svc = { from: vi.fn(() => builder) } as never;
    await expect(reconcileShares(svc, { ...input, expenseId: 'e1' })).rejects.toMatchObject({
      status: 500,
    });
  });

  it('refuses a percent split whose recomputed shares would move', async () => {
    const params = {
      kind: 'percent',
      basisPoints: { [ME]: 5000, [B]: 4000, [JOSEPH]: 1000 },
    } as const;
    // Joseph carries money (10% of 1000), so it is a refusal, not a silent drop.
    await expect(
      reconcileShares(service(gone), { ...input, params, participants: [ME, B, JOSEPH] }),
    ).rejects.toMatchObject({ code: 'SPLIT_MEMBER_REMOVED' });
  });
});
