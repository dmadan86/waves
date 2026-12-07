/**
 * A bill never takes a share for someone who has left the group.
 *
 * Production: a phone whose mirror was behind a removal queued a new expense
 * split four ways, one of them the removed member, and the server stored it.
 * `expense.create` now re-splits an equal or shares bill among who remains
 * (and says who was dropped), sends hand-typed splits back with
 * SPLIT_MEMBER_REMOVED, and leaves an edit of a bill the member already holds
 * a share on alone.
 *
 * Driven with stubbed Supabase clients: no Deno, no network, no database.
 */

import { describe, expect, it, vi } from 'vitest';

import { SyncSession } from './index.ts';

const OWNER = 'owner-profile-id';
const GROUP_ID = '99999999-8888-7777-6666-555555555555';
const ME = 'a1111111-2222-3333-4444-555555555555';
const B = 'b1111111-2222-3333-4444-555555555555';
const C = 'c1111111-2222-3333-4444-555555555555';
const JOSEPH = 'd1111111-2222-3333-4444-555555555555';

function caller() {
  const rpc = vi.fn(() => Promise.resolve({ data: ME, error: null }));
  return { client: { rpc } as never };
}

/** `gone` answers the left/removed lookup; `held` is the edited bill's current shares. */
function service(gone: string[], held: string[] = [], editing = false) {
  const rpc = vi.fn((name: string) =>
    Promise.resolve({
      data: name === 'waves_apply_expense' ? { expenseId: 'e1', versionNo: 1 } : null,
      error: null,
    }),
  );
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = { insert: () => Promise.resolve({ error: null }) };
    builder.select = () => builder;
    builder.eq = () =>
      table === 'expense_shares' ? done(held.map((id) => ({ member_id: id }))) : builder;
    builder.in = () => builder;
    builder.or = () => done(gone.map((id) => ({ id })));
    builder.maybeSingle = () =>
      Promise.resolve({
        data: table === 'expenses' && editing ? { current_version_id: 'v1' } : null,
        error: null,
      });
    return builder;
  });
  return { client: { from, rpc } as never, rpc };
}

function done(data: unknown) {
  return Promise.resolve({ data, error: null });
}

function create(
  splitParams: Record<string, unknown>,
  participants: string[],
  extra: Record<string, unknown> = {},
) {
  return {
    clientMutationId: 'm-1',
    kind: 'expense.create',
    groupId: GROUP_ID,
    seq: 1,
    clientCreatedAt: '2026-12-07T07:11:27.000Z',
    payload: {
      description: 'Stay',
      expenseDate: '2026-12-07',
      currency: 'INR',
      amount: '899900',
      splitParams,
      participants,
      payers: { [ME]: '899900' },
      ...extra,
    },
  } as never;
}

const appliedShares = (rpc: ReturnType<typeof service>['rpc']) => {
  const args = rpc.mock.calls.find(
    (call) => (call as unknown[])[0] === 'waves_apply_expense',
  )?.[1] as { p_shares: { memberId: string; amount: string }[] } | undefined;
  return args?.p_shares;
};

describe('expense.create with someone who has left', () => {
  it('re-splits an equal bill among the remaining members and reports who was dropped', async () => {
    const db = service([JOSEPH]);
    const session = new SyncSession(caller().client, db.client, OWNER);

    // The phone still believed in four, and priced each at 224975.
    const outcome = await session.apply(
      create({ kind: 'equal' }, [ME, B, C, JOSEPH], {
        expectedShares: { [ME]: '224975', [B]: '224975', [C]: '224975', [JOSEPH]: '224975' },
      }),
    );

    expect(outcome).toMatchObject({
      status: 'applied',
      result: { droppedMemberIds: [JOSEPH] },
    });
    const shares = appliedShares(db.rpc)!;
    expect(shares.map((share) => share.memberId).sort()).toEqual([ME, B, C].sort());
    expect(shares.reduce((sum, share) => sum + BigInt(share.amount), 0n)).toBe(899900n);
  });

  it('forgets the weight of someone who left in a shares split', async () => {
    const db = service([JOSEPH]);
    const session = new SyncSession(caller().client, db.client, OWNER);

    await session.apply(
      create({ kind: 'shares', weights: { [ME]: 1, [B]: 1, [C]: 1, [JOSEPH]: 1 } }, [
        ME,
        B,
        C,
        JOSEPH,
      ]),
    );

    expect(appliedShares(db.rpc)?.map((share) => share.memberId)).not.toContain(JOSEPH);
  });

  it('sends an exact split back with a specific code, and writes nothing', async () => {
    const db = service([JOSEPH]);
    const session = new SyncSession(caller().client, db.client, OWNER);

    const outcome = await session.apply(
      create({ kind: 'exact', amounts: { [ME]: '449950', [JOSEPH]: '449950' } }, [ME, JOSEPH]),
    );

    expect(outcome).toMatchObject({ status: 'rejected', code: 'SPLIT_MEMBER_REMOVED' });
    expect(appliedShares(db.rpc)).toBeUndefined();
  });

  it('writes the bill as sent when everybody is still in', async () => {
    const db = service([]);
    const session = new SyncSession(caller().client, db.client, OWNER);

    const outcome = await session.apply(create({ kind: 'equal' }, [ME, B, C, JOSEPH]));

    expect(outcome).toMatchObject({ status: 'applied' });
    expect(appliedShares(db.rpc)).toHaveLength(4);
    expect((outcome as { result: object }).result).not.toHaveProperty('droppedMemberIds');
  });

  it('lets an edit keep the share a departed member already holds on that bill', async () => {
    const db = service([JOSEPH], [JOSEPH, ME, B, C], true);
    const session = new SyncSession(caller().client, db.client, OWNER);

    await session.apply({
      ...(create({ kind: 'equal' }, [ME, B, C, JOSEPH], { expenseId: 'e1' }) as object),
      kind: 'expense.update',
    } as never);

    expect(appliedShares(db.rpc)?.map((share) => share.memberId)).toContain(JOSEPH);
  });
});
