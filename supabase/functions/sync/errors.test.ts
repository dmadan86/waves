import { describe, expect, it, vi } from 'vitest';

import { HttpError } from '../_shared/auth.ts';
import { SyncSession, dbRefusal } from './index.ts';

function setup() {
  const recorded = new Map<string, { result: unknown }>();
  let id = '';
  const query = {
    select: () => query,
    eq: (_col: string, value: string) => ((id = value), query),
    maybeSingle: async () => ({ data: recorded.get(id) ?? null, error: null }),
    insert: async (row: { client_mutation_id: string; result: unknown }) => {
      recorded.set(row.client_mutation_id, row);
      return { error: null };
    },
  };
  const session = new SyncSession({} as never, { from: () => query } as never, 'owner');
  const dispatch = vi.spyOn(session as unknown as { dispatch: () => Promise<unknown> }, 'dispatch');
  const mutation = {
    clientMutationId: 'retry-1',
    kind: 'group.update',
    groupId: 'group-1',
    payload: {},
  } as never;
  return { session, dispatch, mutation };
}

describe('mutation errors', () => {
  it.each([
    { code: '57014', message: 'statement timeout' },
    { code: '23505', message: 'duplicate key from overlapping replay' },
    new HttpError(503, 'UNAVAILABLE', 'try again'),
  ])(
    'answers transient for that mutation only and permits idempotent replay: %s',
    async (error) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { session, dispatch, mutation } = setup();
      dispatch.mockRejectedValueOnce(error).mockResolvedValue({ id: 'saved' });
      expect(await session.apply(mutation)).toMatchObject({
        status: 'rejected',
        code: 'RATE_LIMITED',
      });
      // Later changes to the same group wait, so per-group order holds.
      expect(await session.apply({ ...mutation, clientMutationId: 'next' } as never)).toMatchObject(
        {
          status: 'rejected',
          code: 'RATE_LIMITED',
        },
      );
      expect(dispatch).toHaveBeenCalledTimes(1);
      // A fresh request (new session) replays it and it lands once.
      const fresh = setup();
      fresh.dispatch.mockResolvedValue({ id: 'saved' });
      expect(await fresh.session.apply(fresh.mutation)).toMatchObject({ status: 'applied' });
    },
  );

  it('one failing mutation does not block another group', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { session, dispatch } = setup();
    dispatch.mockImplementation(async (m: never) => {
      if ((m as { groupId: string }).groupId === 'bad') throw { code: '57014', message: 'timeout' };
      return { ok: true };
    });
    const make = (id: string, groupId: string) =>
      ({ clientMutationId: id, kind: 'group.update', groupId, payload: {} }) as never;
    const out = [
      await session.apply(make('a', 'bad')),
      await session.apply(make('b', 'good')),
      await session.apply(make('c', 'bad')),
    ];
    expect(out.map((o) => o.status)).toEqual(['rejected', 'applied', 'rejected']);
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it.each([
    { code: 'P0001', message: 'BAD_AMOUNT: invalid amount' },
    { code: '23514', message: 'check constraint violated' },
    { code: '42501', message: 'permission denied' },
  ])('keeps deterministic errors rejected: %s', async (error) => {
    const { session, dispatch, mutation } = setup();
    dispatch.mockRejectedValue(error);
    expect(await session.apply(mutation)).toMatchObject({ status: 'rejected' });
  });

  it('records a refusal as code and kind only, and names bare raised codes', async () => {
    const inserts: { table: string; row: Record<string, unknown> }[] = [];
    const service = {
      from: (table: string) => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
        insert: async (row: Record<string, unknown>) => {
          inserts.push({ table, row });
          return { error: null };
        },
      }),
    };
    const session = new SyncSession({} as never, service as never, 'owner');
    vi.spyOn(
      session as unknown as { dispatch: () => Promise<unknown> },
      'dispatch',
    ).mockRejectedValue({
      code: 'P0001',
      message: 'ADMIN_ONLY',
    });
    const out = await session.apply({
      clientMutationId: 'm1',
      kind: 'company_member.rate_set',
      groupId: 'g1',
      payload: { note: 'secret' },
    } as never);
    expect(out).toMatchObject({ status: 'rejected', code: 'ADMIN_ONLY' });
    expect(inserts).toEqual([
      {
        table: 'sync_refusals',
        row: {
          profile_id: 'owner',
          group_id: 'g1',
          kind: 'company_member.rate_set',
          code: 'ADMIN_ONLY',
          sqlstate: 'P0001',
        },
      },
    ]);
  });
});

describe('4xx refusals hide raw database text', () => {
  const run = async (error: unknown) => {
    const { session, dispatch, mutation } = setup();
    dispatch.mockRejectedValue(error);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    return session.apply(mutation);
  };

  it('keeps only the raised code the app matches', async () => {
    expect(
      await run({ code: 'P0001', message: 'PHONE_NOT_VALID: bad "+9" in table members_phone_key' }),
    ).toMatchObject({ status: 'rejected', code: 'PHONE_NOT_VALID', message: 'PHONE_NOT_VALID' });
  });

  it('drops text from a constraint failure', async () => {
    const out = await run({
      code: '23514',
      message: 'new row for relation "expenses" violates check constraint "expenses_amount_check"',
    });
    expect(out).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'That change could not be saved',
    });
  });

  it('keeps the code of a database refusal wrapped in an HttpError', async () => {
    const out = await run(
      dbRefusal({ message: 'ERROR: PHONE_NEEDS_COUNTRY_CODE for members_phone_key' }),
    );
    expect(out).toMatchObject({ code: 'VALIDATION_FAILED', message: 'PHONE_NEEDS_COUNTRY_CODE' });
    expect(dbRefusal({ message: 'duplicate key "x_pkey"' }).message).toBe(
      'That change could not be saved',
    );
  });
});

describe('prefetchSeen', () => {
  it('reads idempotency rows once for the batch and replays from them', async () => {
    const selects: string[] = [];
    const service = {
      from: () => ({
        select: () => ({
          in: async (_col: string, ids: string[]) => {
            selects.push(...ids);
            return {
              data: [{ client_mutation_id: 'old', result: { id: 'r' }, profile_id: 'owner' }],
              error: null,
            };
          },
        }),
        insert: async () => ({ error: null }),
      }),
    };
    const session = new SyncSession({} as never, service as never, 'owner');
    const m = (id: string) =>
      ({ clientMutationId: id, kind: 'group.update', groupId: 'g' }) as never;
    await session.prefetchSeen([m('old'), m('new')]);
    expect(await session.apply(m('old'))).toMatchObject({
      status: 'duplicate',
      result: { id: 'r' },
    });
    expect(selects).toEqual(['old', 'new']);
  });
});
