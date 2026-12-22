/**
 * /sync end to end: the real handler and the real supabase-js over the
 * in-memory project. A phone replays its queue against this, so what is asked is
 * what a phone depends on: nothing written twice, nothing silently dropped,
 * nobody writing under somebody else's name, no change skipped by a cursor.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import {
  edgeBackend,
  invoke,
  PEOPLE,
  SERVICE_KEY,
  sessionFor,
  testUuid,
  WORLD,
  type FakeSupabase,
} from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import './index.ts';

const handler = lastServeHandler();
const ME = PEOPLE.fatima;
const { trip, dinner, couple } = WORLD;
const RECORD = testUuid(0x51, 1);

type Outcome = { clientMutationId: string; status: string; code?: string; message?: string };
type Change = { table: string; groupId: string; seq: number; row: Record<string, unknown> };

let backend: FakeSupabase;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  backend = edgeBackend();
  backend.rpcs.waves_two_step_status = () => ({ data: { sessionVerified: true } });
  backend.rpcs.waves_my_member_id = (args) => ({
    data:
      backend.tables.group_members!.find(
        (m) => m.group_id === args.p_group_id && m.profile_id === ME.id,
      )?.id ?? null,
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const sync = (body: Record<string, unknown> = {}) => invoke(handler, { as: ME, body });

let sequence = 0;
const mutation = (kind: string, groupId: string, payload: Record<string, unknown>) => ({
  clientMutationId: testUuid(0x50, (sequence += 1)),
  kind,
  groupId,
  clientCreatedAt: '2026-11-02T09:00:00.000Z',
  payload,
});
async function apply(...mutations: ReturnType<typeof mutation>[]): Promise<Outcome[]> {
  const { status, body } = await sync({ mutations });
  expect(status).toBe(200);
  return body.outcomes;
}

describe('the request', () => {
  it('needs a session and takes at most 200 mutations', async () => {
    expect((await invoke(handler, { body: {} })).status).toBe(401);
    const many = Array.from({ length: 201 }, () => mutation('group.update', trip.id, {}));
    const { status, body } = await sync({ mutations: many });
    expect(status).toBe(413);
    expect(body.code).toBe('BATCH_TOO_LARGE');
  });

  it('after the guest trial it still hands over the data, and takes nothing', async () => {
    backend.userOf = (token) =>
      token === sessionFor(ME)
        ? { id: ME.id, is_anonymous: true, created_at: '2020-01-01T00:00:00.000Z' }
        : null;
    const { body } = await sync({ mutations: [mutation('group.update', trip.id, { name: 'x' })] });
    expect(body.outcomes[0]).toMatchObject({ status: 'rejected', code: 'GUEST_TRIAL_EXPIRED' });
    expect(backend.tables.groups!.find((g) => g.id === trip.id)!.name).toBe(trip.name);
    expect(body.changes.some((c: Change) => c.table === 'groups')).toBe(true);
  });
});

describe('an expense from the queue', () => {
  const [aiko, fatima, kavin] = [trip.m.aiko, trip.m.fatima, trip.m.kavin];
  const bill = {
    expenseId: testUuid(0x52, 1),
    description: 'عشاء',
    expenseDate: '2026-11-02',
    currency: 'KWD',
    amount: '10001',
    splitParams: { kind: 'equal' },
    participants: [aiko, fatima, kavin],
    payers: { [fatima]: '10001' },
  };

  it('is written with the server’s shares, under my own membership', async () => {
    backend.rpcs.waves_apply_expense = () => ({ data: { versionNo: 1, replayed: false } });
    const sent = mutation('expense.create', trip.id, bill);
    expect((await apply(sent))[0]!.status).toBe('applied');
    const [call] = backend.callsTo('waves_apply_expense');
    expect(call!.authorization).toBe(`Bearer ${SERVICE_KEY}`);
    expect(call!.body).toMatchObject({
      p_author_member_id: fatima,
      p_client_mutation_id: sent.clientMutationId,
    });
  });

  it('is written once, however often the phone sends it', async () => {
    backend.rpcs.waves_apply_expense = () => ({ data: { versionNo: 1 } });
    const sent = mutation('expense.create', trip.id, bill);
    await apply(sent);
    expect((await apply(sent))[0]).toMatchObject({ status: 'duplicate', result: { versionNo: 1 } });
    expect((await apply(sent, sent)).map((o) => o.status)).toEqual(['duplicate', 'duplicate']);
    expect(backend.callsTo('waves_apply_expense')).toHaveLength(1);
  });

  it.each([
    ['payers one fils short', { payers: { [fatima]: '10000' } }, 'PAYER_MISMATCH'],
    ['nothing spent', { amount: '0', payers: {} }, 'INVALID_AMOUNT'],
    [
      'shares the server does not agree with',
      { expectedShares: { [aiko]: '1', [fatima]: '1', [kavin]: '9999' } },
      'SHARE_MISMATCH',
    ],
  ])('is refused with %s', async (_what, over, code) => {
    const [outcome] = await apply(mutation('expense.create', trip.id, { ...bill, ...over }));
    expect(outcome).toMatchObject({ status: 'rejected', code });
    expect(backend.callsTo('waves_apply_expense')).toHaveLength(0);
  });

  it('is refused in a group I am not in', async () => {
    const [outcome] = await apply(mutation('expense.create', dinner.id, bill));
    expect(outcome).toMatchObject({ status: 'rejected', code: 'NOT_A_MEMBER' });
  });
});

it('an id somebody else already used is refused, and their result not shown', async () => {
  const sent = mutation('group.update', trip.id, { name: 'Mine now' });
  backend.tables.sync_mutations = [
    {
      client_mutation_id: sent.clientMutationId,
      profile_id: PEOPLE.lena.id,
      result: { secret: 'theirs' },
    },
  ];
  const { body, text } = await sync({ mutations: [sent] });
  expect(body.outcomes[0]).toMatchObject({ status: 'rejected', code: 'MUTATION_ID_CONFLICT' });
  expect(text).not.toContain('theirs');
});

it('a database hiccup holds back that group only, and later writes do not overtake it', async () => {
  backend.rpcs.waves_delete_expense = () => ({
    error: { code: '40P01', message: 'deadlock detected' },
    status: 500,
  });
  const outcomes = await apply(
    mutation('expense.delete', trip.id, { expenseId: testUuid(0x52, 2) }),
    mutation('group.update', trip.id, { name: 'Too early' }),
    mutation('group.update', couple.id, { name: 'بيتنا' }),
  );
  expect(outcomes.map((o) => o.code ?? o.status)).toEqual([
    'RATE_LIMITED',
    'RATE_LIMITED',
    'applied',
  ]);
  expect(backend.tables.groups!.find((g) => g.id === trip.id)!.name).toBe(trip.name);
  expect(backend.tables.sync_mutations).toHaveLength(1);
});

it('a settlement passes its money on untouched, in the caller’s name', async () => {
  backend.rpcs.waves_record_settlement = () => ({ data: 'settlement-1' });
  const sent = mutation('settlement.create', trip.id, {
    from: trip.m.fatima,
    to: trip.m.aiko,
    amount: '12345',
    method: 'cash',
    currency: 'KWD',
  });
  await apply(sent);
  const [call] = backend.callsTo('waves_record_settlement');
  expect(call!.authorization).toBe(`Bearer ${sessionFor(ME)}`);
  expect(call!.body).toMatchObject({
    p_from_member_id: trip.m.fatima,
    p_to_member_id: trip.m.aiko,
    p_amount: '12345',
    p_currency: 'KWD',
    p_client_mutation_id: sent.clientMutationId,
  });
});

it('a settlement moves only to a state that exists', async () => {
  for (const name of ['confirm', 'cancel', 'dispute']) {
    backend.rpcs[`waves_${name}_settlement`] = () => ({ data: null });
  }
  const to = (state?: string) =>
    mutation('settlement.transition', trip.id, { settlementId: testUuid(0x53, 1), to: state });
  const outcomes = await apply(to(), to('cancelled'), to('disputed'), to('forgiven'));
  expect(outcomes.map((o) => o.code ?? o.status)).toEqual([
    'applied',
    'applied',
    'applied',
    'INVALID_TRANSITION',
  ]);
  for (const name of ['confirm', 'cancel', 'dispute']) {
    expect(backend.callsTo(`waves_${name}_settlement`)).toHaveLength(1);
  }
});

describe('renaming a group', () => {
  const row = () => backend.tables.groups!.find((g) => g.id === trip.id)!;

  it('writes only the fields a client may set', async () => {
    await apply(
      mutation('group.update', trip.id, {
        name: '  京都  ',
        cover_color: 'TEAL',
        updated_seq: 999,
        deleted_at: '2026-01-01',
        join_token: 'stolen',
      }),
    );
    expect(row()).toMatchObject({
      name: '京都',
      cover_color: 'teal',
      updated_seq: 7,
      deleted_at: null,
    });
    expect(row()).not.toHaveProperty('join_token');
  });

  it('a blank name clears it; a name that is not text is refused', async () => {
    const outcomes = await apply(
      mutation('group.update', trip.id, { name: '   ' }),
      mutation('group.update', trip.id, { name: { $: 1 } }),
      mutation('group.update', trip.id, { updated_seq: 1 }),
      mutation('group.update', trip.id, { ledger_mode: 'casino' }),
    );
    expect(outcomes.map((o) => o.code ?? o.status)).toEqual([
      'applied',
      'VALIDATION_FAILED',
      'VALIDATION_FAILED',
      'VALIDATION_FAILED',
    ]);
    expect(row().name).toBeNull();
  });
});

describe('a captured expense', () => {
  const capture = (over = {}) => ({
    captureId: RECORD,
    description: 'டீ',
    expenseDate: '2026-11-02',
    currency: 'inr',
    amount: '1500',
    ...over,
  });
  const stored = () => backend.tables.captures!.find((c) => c.id === RECORD)!;

  it('is edited while open, then leaves a tombstone', async () => {
    await apply(
      mutation('capture.create', ME.id, capture({ paymentMethod: 'seashells' })),
      mutation('capture.update', ME.id, { captureId: RECORD, amount: '1750', currency: 'kwd' }),
    );
    expect(stored()).toMatchObject({
      owner_user_id: ME.id,
      amount: '1750',
      currency: 'KWD',
      description: 'டீ',
      payment_method: null,
    });
    await apply(mutation('capture.delete', ME.id, { captureId: RECORD }));
    expect(stored().deleted_at).toEqual(expect.any(String));
  });

  it('is not edited any more once it is in a group', async () => {
    backend.tables.captures = [{ id: RECORD, status: 'assigned', amount: '1500' }];
    await apply(mutation('capture.update', ME.id, { captureId: RECORD, amount: '9' }));
    expect(stored().amount).toBe('1500');
  });

  it('cannot be written for somebody else, or with an amount below nothing', async () => {
    backend.tables.captures = [{ id: RECORD, status: 'open', amount: '1500' }];
    const outcomes = await apply(
      mutation('capture.create', PEOPLE.lena.id, capture()),
      mutation('capture.update', ME.id, { captureId: RECORD, amount: '-1' }),
      mutation('capture.update', ME.id, { captureId: RECORD, status: 'assigned' }),
    );
    expect(outcomes.map((o) => o.code)).toEqual([
      'NOT_OWNER',
      'INVALID_AMOUNT',
      'VALIDATION_FAILED',
    ]);
    expect(stored()).toEqual({ id: RECORD, status: 'open', amount: '1500' });
  });
});

it.each([
  ['pin', 'group_pins'],
  ['mute', 'group_mutes'],
])('a %s is set, cleared and set again as one row, only under its owner', async (what, table) => {
  const id = { [`${what}Id`]: RECORD };
  const mine = `${ME.id}:${table}`;
  const set = () => mutation(`group_${what}.set`, mine, { ...id, groupId: trip.id });
  await apply(set(), mutation(`group_${what}.clear`, mine, id));
  expect(backend.tables[table]).toEqual([
    expect.objectContaining({ owner_user_id: ME.id, deleted_at: expect.any(String) }),
  ]);
  await apply(set());
  expect(backend.tables[table]).toEqual([expect.objectContaining({ deleted_at: null })]);

  const theirs = `${PEOPLE.lena.id}:${table}`;
  const [refused] = await apply(mutation(`group_${what}.set`, theirs, { ...id, groupId: trip.id }));
  expect(refused!.code).toBe('NOT_OWNER');
});

describe('a personal record edited on two phones', () => {
  beforeEach(() => {
    backend.sequenced = ['personal_records'];
  });
  const scope = `${ME.id}:personal`;
  const upsert = (data: Record<string, unknown>, over = {}) =>
    mutation('personal.upsert', scope, {
      recordId: RECORD,
      recordKind: 'loan',
      data,
      ...over,
    });
  const stored = () =>
    backend.tables.personal_records!.find((r) => r.id === RECORD)!.data as Record<string, unknown>;

  it('keeps both edits when they touched different fields', async () => {
    // The app sends the whole record back with the stamps it last saw.
    await apply(upsert({ name: 'Car', amount: '500', note: '' }));
    const before = stored();
    await apply(upsert({ ...before, amount: '450' }));
    await apply(upsert({ ...before, note: 'paid in March' }));
    expect(stored()).toMatchObject({ name: 'Car', amount: '450', note: 'paid in March' });
  });

  it('merges again when the other phone wrote in between', async () => {
    backend.tables.personal_records = [
      {
        id: RECORD,
        owner_user_id: ME.id,
        updated_seq: 1,
        data: { amount: '500', note: '' },
      },
    ];
    let raced = false;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      if (!raced && init.method === 'PATCH' && url.includes('personal_records')) {
        raced = true;
        Object.assign(backend.tables.personal_records![0]!, {
          updated_seq: 2,
          data: { amount: '500', note: 'from the other phone' },
        });
      }
      return backend.fetch(url, init);
    });
    const [outcome] = await apply(upsert({ amount: '450' }));
    expect(raced).toBe(true);
    expect(outcome!.status).toBe('applied');
    expect(stored()).toMatchObject({ amount: '450', note: 'from the other phone' });
  });

  it('never touches a record of another person, whatever the id', async () => {
    const theirs = { id: RECORD, owner_user_id: PEOPLE.lena.id, updated_seq: 1, data: { a: 1 } };
    backend.tables.personal_records = [structuredClone(theirs)];
    const outcomes = await apply(
      upsert({ a: 2 }),
      mutation('personal.upsert', `${PEOPLE.lena.id}:personal`, { recordId: RECORD }),
      upsert({}, { recordKind: 'spell' }),
    );
    expect(outcomes.map((o) => o.code)).toEqual(['NOT_OWNER', 'NOT_OWNER', 'VALIDATION_FAILED']);
    expect(backend.tables.personal_records).toEqual([theirs]);
  });
});

describe('the pull', () => {
  const settlements = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: testUuid(0x54, i + 1),
      group_id: trip.id,
      updated_seq: i + 1,
    }));

  it('does not skip rows when a table has more than a page', async () => {
    backend.tables.groups!.find((g) => g.id === trip.id)!.updated_seq = 700;
    backend.tables.settlements = settlements(700);
    const seen = new Set<string>();
    let cursors: Record<string, number> = {};
    let rounds = 0;
    let hasMore = true;
    while (hasMore && rounds < 5) {
      const { body } = await sync({ cursors });
      for (const c of body.changes as Change[]) {
        if (c.table === 'settlements') seen.add(String(c.row.id));
      }
      ({ cursors, hasMore } = body);
      rounds += 1;
      if (rounds === 1) expect(cursors[trip.id]).toBe(500);
    }
    expect(seen.size).toBe(700);
    expect(rounds).toBe(2);
    expect(cursors[trip.id]).toBe(700);
  });

  it('fails as a whole when one table cannot be read, so no cursor moves past it', async () => {
    backend.refuse.settlements = { error: { code: '57014', message: 'timeout' }, status: 500 };
    const { status, body } = await sync();
    expect(status).toBe(500);
    expect(body).not.toHaveProperty('cursors');
  });

  it('keeps a scoped cursor of another account away from the database', async () => {
    const stale = `${PEOPLE.lena.id}:ghost_merges`;
    const { status, body } = await sync({ cursors: { [stale]: 4 } });
    expect(status).toBe(200);
    expect(body.cursors).not.toHaveProperty([stale]);
    for (const call of backend.callsTo('groups'))
      expect(call.query.toString()).not.toContain('ghost');
  });

  it('hands over my own private rows only', async () => {
    const row = (n: number, owner: string) => ({
      id: testUuid(0x55, n),
      owner_user_id: owner,
      updated_seq: n,
    });
    backend.tables.captures = [row(1, ME.id), row(2, PEOPLE.lena.id), row(3, ME.id)];
    const { body } = await sync({ cursors: { [ME.id]: 1 } });
    const captures = (body.changes as Change[]).filter((c) => c.table === 'captures');
    expect(captures.map((c) => c.seq)).toEqual([3]);
    expect(body.cursors[ME.id]).toBe(3);
  });
});
