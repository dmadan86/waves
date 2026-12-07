/**
 * A bill never takes a share for someone who left BEFORE it was made.
 *
 * Production: a phone whose mirror was behind a removal queued a new expense
 * split four ways, one of them the removed member, and the server stored it.
 * `expense.create` now re-splits an equal or shares bill among who remains
 * (naming who was dropped), refuses a typed split only when the leaver would
 * carry money, keeps the shares of a bill made before the removal, and retries
 * once when a removal lands between the read and the write.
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
const REMOVED_AT = '2026-12-07T07:08:57.000Z';
const AFTER = '2026-12-07T07:11:27.000Z';
const BEFORE = '2026-12-07T07:00:00.000Z';

const leaver = (id = JOSEPH) => ({
  id,
  left_at: REMOVED_AT,
  removed_at: REMOVED_AT,
  ghost_name: 'Joseph',
  profiles: null,
});

function caller() {
  const rpc = vi.fn(() => Promise.resolve({ data: ME, error: null }));
  return { client: { rpc } as never };
}

/**
 * `lookups` answers each successive "who has left" read; `held` is the edited
 * bill's current shares; `applyErrors` is what the successive writes answer.
 */
function service(options: {
  lookups?: unknown[][];
  held?: string[];
  editing?: boolean;
  applyErrors?: (string | null)[];
}) {
  const lookups = [...(options.lookups ?? [[]])];
  const errors = [...(options.applyErrors ?? [])];
  const activity = vi.fn(() => Promise.resolve({ error: null }));
  const rpc = vi.fn((name: string) => {
    const message = name === 'waves_apply_expense' ? errors.shift() : null;
    return Promise.resolve(
      message
        ? { data: null, error: { message } }
        : {
            data: name === 'waves_apply_expense' ? { expenseId: 'e1', versionNo: 1 } : null,
            error: null,
          },
    );
  });
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {
      insert: table === 'activity_log' ? activity : () => Promise.resolve({ error: null }),
    };
    builder.select = () => builder;
    builder.eq = () =>
      table === 'expense_shares'
        ? Promise.resolve({
            data: (options.held ?? []).map((id) => ({ member_id: id })),
            error: null,
          })
        : builder;
    builder.in = () => builder;
    builder.or = () =>
      Promise.resolve({ data: lookups.length > 1 ? lookups.shift() : lookups[0], error: null });
    builder.maybeSingle = () =>
      Promise.resolve({
        data: table === 'expenses' && options.editing ? { current_version_id: 'v1' } : null,
        error: null,
      });
    return builder;
  });
  return { client: { from, rpc } as never, rpc, activity };
}

function create(
  splitParams: Record<string, unknown>,
  participants: string[],
  extra: Record<string, unknown> = {},
  clientCreatedAt = AFTER,
) {
  return {
    clientMutationId: 'm-1',
    kind: 'expense.create',
    groupId: GROUP_ID,
    seq: 1,
    clientCreatedAt,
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

type Db = ReturnType<typeof service>;
const applyCalls = (db: Db) =>
  db.rpc.mock.calls.filter(
    (call) => (call as unknown[])[0] === 'waves_apply_expense',
  ) as unknown as [
    string,
    { p_shares: { memberId: string; amount: string }[]; p_created_at?: string },
  ][];
const appliedShares = (db: Db) => applyCalls(db).at(-1)?.[1].p_shares;
const run = (db: Db, mutation: unknown) =>
  new SyncSession(caller().client, db.client, OWNER).apply(mutation as never);

describe('expense.create with someone who left before the bill was made', () => {
  it('re-splits an equal bill among the remaining members and says who was left out', async () => {
    const db = service({ lookups: [[leaver()]] });

    // The phone still believed in four, and priced each at 224975.
    const outcome = await run(
      db,
      create({ kind: 'equal' }, [ME, B, C, JOSEPH], {
        expectedShares: { [ME]: '224975', [B]: '224975', [C]: '224975', [JOSEPH]: '224975' },
      }),
    );

    expect(outcome).toMatchObject({ status: 'applied', result: { droppedMemberIds: [JOSEPH] } });
    const shares = appliedShares(db)!;
    expect(shares.map((share) => share.memberId).sort()).toEqual([ME, B, C].sort());
    expect(shares.reduce((sum, share) => sum + BigInt(share.amount), 0n)).toBe(899900n);
    // The history names who was left off the bill.
    expect(db.activity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: 'left_out',
        payload: expect.objectContaining({ names: ['Joseph'], droppedMemberIds: [JOSEPH] }),
      }),
    );
  });

  it('forgets the weight of someone who left in a shares split', async () => {
    const db = service({ lookups: [[leaver()]] });
    await run(
      db,
      create({ kind: 'shares', weights: { [ME]: 1, [B]: 1, [C]: 1, [JOSEPH]: 1 } }, [
        ME,
        B,
        C,
        JOSEPH,
      ]),
    );
    expect(appliedShares(db)?.map((share) => share.memberId)).not.toContain(JOSEPH);
  });

  it('gives a specific refusal when only the leaver had any weight', async () => {
    const db = service({ lookups: [[leaver()]] });
    const outcome = await run(
      db,
      create({ kind: 'shares', weights: { [ME]: 0, [JOSEPH]: 2 } }, [ME, JOSEPH]),
    );
    expect(outcome).toMatchObject({ status: 'rejected', code: 'SPLIT_MEMBER_REMOVED' });
    expect(applyCalls(db)).toHaveLength(0);
  });

  it('refuses an exact split when the leaver would carry money, and writes nothing', async () => {
    const db = service({ lookups: [[leaver()]] });
    const outcome = await run(
      db,
      create({ kind: 'exact', amounts: { [ME]: '449950', [JOSEPH]: '449950' } }, [ME, JOSEPH]),
    );
    expect(outcome).toMatchObject({ status: 'rejected', code: 'SPLIT_MEMBER_REMOVED' });
    expect(applyCalls(db)).toHaveLength(0);
  });

  it('quietly leaves off a leaver who is on a typed split for nothing', async () => {
    // What an old build sends: everyone ticked, the person who left at zero.
    const db = service({ lookups: [[leaver()]] });
    const outcome = await run(
      db,
      create({ kind: 'exact', amounts: { [ME]: '449950', [B]: '449950', [JOSEPH]: '0' } }, [
        ME,
        B,
        JOSEPH,
      ]),
    );
    expect(outcome).toMatchObject({ status: 'applied' });
    expect((outcome as { result: object }).result).not.toHaveProperty('droppedMemberIds');
    expect(
      appliedShares(db)
        ?.map((share) => share.memberId)
        .sort(),
    ).toEqual([ME, B].sort());
    expect(db.activity).not.toHaveBeenCalled();
  });

  it('keeps the shares of a bill made before the person left', async () => {
    const db = service({ lookups: [[leaver()]] });
    const outcome = await run(db, create({ kind: 'equal' }, [ME, B, C, JOSEPH], {}, BEFORE));
    expect(outcome).toMatchObject({ status: 'applied' });
    expect(appliedShares(db)).toHaveLength(4);
    // The database is told when the bill was made so it keeps them too.
    expect(applyCalls(db)[0]![1].p_created_at).toBe(BEFORE);
  });

  it('writes the bill as sent when everybody is still in', async () => {
    const db = service({ lookups: [[]] });
    const outcome = await run(db, create({ kind: 'equal' }, [ME, B, C, JOSEPH]));
    expect(outcome).toMatchObject({ status: 'applied' });
    expect(appliedShares(db)).toHaveLength(4);
    expect((outcome as { result: object }).result).not.toHaveProperty('droppedMemberIds');
  });

  it('lets an edit keep the share a departed member already holds on that bill', async () => {
    const db = service({ lookups: [[leaver()]], held: [JOSEPH, ME, B, C], editing: true });
    await run(db, {
      ...(create({ kind: 'equal' }, [ME, B, C, JOSEPH], { expenseId: 'e1' }) as object),
      kind: 'expense.update',
    });
    expect(appliedShares(db)?.map((share) => share.memberId)).toContain(JOSEPH);
  });

  it('reads who has left again and retries once when a removal lands mid-write', async () => {
    // First read: nobody has left. The database then refuses; the second read sees Joseph.
    const db = service({
      lookups: [[], [leaver()]],
      applyErrors: ['MEMBER_REMOVED: 1 member(s) have left this group and cannot take a share'],
    });
    const outcome = await run(db, create({ kind: 'equal' }, [ME, B, C, JOSEPH]));
    expect(outcome).toMatchObject({ status: 'applied', result: { droppedMemberIds: [JOSEPH] } });
    expect(applyCalls(db)).toHaveLength(2);
    expect(appliedShares(db)?.map((share) => share.memberId)).not.toContain(JOSEPH);
  });

  it('does not retry forever: a second MEMBER_REMOVED is a refusal', async () => {
    const db = service({
      lookups: [[]],
      applyErrors: ['MEMBER_REMOVED: x', 'MEMBER_REMOVED: x'],
    });
    const outcome = await run(db, create({ kind: 'equal' }, [ME, B, C, JOSEPH]));
    expect(outcome).toMatchObject({ status: 'rejected', code: 'MEMBER_REMOVED' });
    expect(applyCalls(db)).toHaveLength(2);
  });

  it('writes no second history row or notice when the write was a replay', async () => {
    const db = service({ lookups: [[leaver()]] });
    (db.rpc as unknown as { mockImplementation: (f: unknown) => void }).mockImplementation(() =>
      Promise.resolve({ data: { expenseId: 'e1', versionNo: 1, replayed: true }, error: null }),
    );
    const outcome = await run(db, create({ kind: 'equal' }, [ME, B, C, JOSEPH]));
    expect(outcome).toMatchObject({ status: 'applied' });
    expect(db.activity).not.toHaveBeenCalled();
    expect((outcome as { result: object }).result).not.toHaveProperty('droppedMemberIds');
  });
});
