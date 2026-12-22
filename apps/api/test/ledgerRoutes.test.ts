/**
 * `/v1` groups, expenses, settlements and profile, end to end but for the
 * database. The groups are the shared fictional ones: yen, dinars, euros.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { expenseRow, generateExpenses, PEOPLE, testUuid, WORLD } from '@waves/core/testing';

import { developerApi, ME, resetDeployment } from './support';

const { trip, flat, couple } = WORLD;
const NOBODY = testUuid(0xdead, 1);

let api: Awaited<ReturnType<typeof developerApi>>;
beforeEach(async () => {
  api = await developerApi();
});
afterEach(resetDeployment);

const written = (table: string) =>
  api.backend.calls.filter((c) => c.kind === 'table' && c.name === table && c.method !== 'GET');

describe('reading groups', () => {
  it('leaves out archived groups until asked, and deleted ones always', async () => {
    const [first, second] = api.backend.tables.groups!;
    first!.archived_at = '2026-12-01T00:00:00.000Z';
    second!.deleted_at = '2026-12-01T00:00:00.000Z';

    const plain = await api.call('GET', '/v1/groups');
    expect(plain.body.data.map((g: { id: string }) => g.id).sort()).toEqual(
      [couple.id, WORLD.dinner.id].sort(),
    );
    const all = await api.call('GET', '/v1/groups?include_archived=yes');
    expect(all.body.data.map((g: { id: string }) => g.id)).toContain(trip.id);
    expect(all.body.data.map((g: { id: string }) => g.id)).not.toContain(flat.id);
    expect((await api.call('GET', `/v1/groups/${flat.id}`)).status).toBe(404);
  });

  it('names a ghost by the name it was given and marks it as one', async () => {
    const { body } = await api.call('GET', `/v1/groups/${trip.id}/members`);
    expect(body.data.map((m: { name: string }) => m.name)).toEqual(trip.members.map((m) => m.name));
    expect(body.data.find((m: { id: string }) => m.id === trip.m.maya)).toMatchObject({
      is_ghost: true,
      user_id: null,
    });
  });

  it('gives balances in minor units per currency, each currency summing to zero', async () => {
    const { body } = await api.call('GET', `/v1/groups/${trip.id}/balances`);
    const totals = new Map<string, bigint>();
    for (const row of body.data as { currency: string; amount: string }[]) {
      expect(typeof row.amount).toBe('string');
      totals.set(row.currency, (totals.get(row.currency) ?? 0n) + BigInt(row.amount));
    }
    expect([...totals].sort()).toEqual([
      ['JPY', 0n],
      ['KWD', 0n],
      ['USD', 0n],
    ]);
    expect((await api.call('GET', `/v1/groups/${trip.id}/balances?by=person`)).status).toBe(400);
  });
});

describe('changing a group', () => {
  it('gives back the member already there when the phone or email matches', async () => {
    api.backend.rpcs.waves_add_ghost_member = () => ({ data: trip.m.maya });
    const { status, body } = await api.call('POST', `/v1/groups/${trip.id}/members`, {
      name: 'Maya',
      email: 'maya@example.com',
    });
    expect(status).toBe(201);
    expect(body.id).toBe(trip.m.maya);
  });

  it('makes one group for a retried create', async () => {
    api.backend.rpcs.waves_create_group = (args) => {
      const groups = api.backend.tables.groups!;
      if (!groups.some((g) => g.id === args.p_group_id)) {
        groups.push({ ...groups[0], id: args.p_group_id, name: args.p_name });
      }
      return { data: args.p_group_id };
    };
    const send = (key: string) =>
      api.call(
        'POST',
        '/v1/groups',
        { name: 'शादी', default_currency: 'INR' },
        { 'idempotency-key': key },
      );
    const first = await send('wedding-2026');
    const retry = await send('wedding-2026');
    const other = await send('wedding-2027');
    expect(first.status).toBe(201);
    expect(first.body.name).toBe('शादी');
    expect(retry.body.id).toBe(first.body.id);
    expect(other.body.id).not.toBe(first.body.id);
  });

  it('will not overwrite a group that moved on since it was read', async () => {
    const path = `/v1/groups/${trip.id}`;
    const stale = await api.call('PATCH', path, { name: 'Kyoto', if_revision: 6 });
    expect(stale.status).toBe(409);
    expect((await api.call('GET', path)).body.name).toBe(trip.name);

    const fresh = await api.call('PATCH', path, { name: 'Kyoto', if_revision: 7 });
    expect(fresh.status).toBe(200);
    expect(fresh.body.name).toBe('Kyoto');
  });

  it('writes only the fields it names', async () => {
    const path = `/v1/groups/${trip.id}`;
    await api.call('PATCH', path, { simplify_debts: false, join_token: 'x', deleted_at: null });
    expect(written('groups').map((c) => c.body)).toEqual([{ simplify_debts: false }]);
    expect((await api.call('PATCH', path, { join_token: 'x' })).status).toBe(400);
    expect((await api.call('PATCH', path, { default_currency: 'yen' })).status).toBe(400);
    expect(written('groups')).toHaveLength(1);
  });

  it('will not change a member through another group', async () => {
    api.backend.rpcs.waves_set_member_role = () => ({ data: null });
    const wrong = `/v1/groups/${flat.id}/members/${trip.m.fatima}`;
    expect((await api.call('PATCH', wrong, { role: 'admin' })).status).toBe(404);
    expect((await api.call('DELETE', wrong)).status).toBe(404);
    expect(api.backend.callsTo('waves_set_member_role')).toHaveLength(0);

    const right = `/v1/groups/${trip.id}/members/${trip.m.fatima}`;
    expect((await api.call('PATCH', right, { role: 'owner' })).status).toBe(400);
    expect((await api.call('PATCH', right, { role: 'admin' })).status).toBe(200);
    expect(api.backend.callsTo('waves_set_member_role')[0]!.body).toEqual({
      p_member_id: trip.m.fatima,
      p_role: 'admin',
    });
  });

  it('takes someone out by marking them left, once', async () => {
    const path = `/v1/groups/${trip.id}/members/${trip.m.kavin}`;
    expect((await api.call('DELETE', path)).status).toBe(204);
    expect((await api.call('DELETE', path)).status).toBe(404);
    const now = await api.call('GET', `/v1/groups/${trip.id}/members`);
    expect(now.body.data).toHaveLength(3);
    const ever = await api.call('GET', `/v1/groups/${trip.id}/members?include_left=1`);
    expect(ever.body.data).toHaveLength(4);
  });
});

describe('reading expenses', () => {
  it('pages through every expense exactly once, ties included', async () => {
    const bills = generateExpenses(trip, { seed: 7, count: 23 });
    // Several rows share a timestamp, which is what a one-column cursor loses.
    api.backend.tables.expenses = bills.map((bill, i) =>
      expenseRow(bill, `2026-12-0${1 + (i % 3)}T10:00:00.000Z`),
    );
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await api.call(
        'GET',
        `/v1/expenses?limit=5${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      );
      seen.push(...page.body.data.map((e: { id: string }) => e.id));
      cursor = page.body.next_cursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(5);
    expect(seen).toHaveLength(23);
    expect(new Set(seen).size).toBe(23);
  });

  it('keeps going past a row that has no readable version', async () => {
    const rows = api.backend.tables.expenses!;
    rows.sort((a, b) => (String(a.created_at) < String(b.created_at) ? 1 : -1));
    rows[1]!.currentVersion = null;
    const page = await api.call('GET', '/v1/expenses?limit=2&include_deleted=true');
    expect(page.body.data).toHaveLength(1);
    expect(page.body.next_cursor).not.toBeNull();
  });

  it('hides deleted bills unless asked, and keeps to one group', async () => {
    const live = await api.call('GET', `/v1/expenses?group_id=${trip.id}`);
    expect(live.body.data).toHaveLength(4);
    const all = await api.call('GET', `/v1/expenses?group_id=${trip.id}&include_deleted=true`);
    expect(all.body.data).toHaveLength(5);
  });

  it('reports three-decimal money as whole minor units', async () => {
    const taxi = trip.expenses.find((e) => e.currency === 'KWD')!;
    const { body } = await api.call('GET', `/v1/expenses/${taxi.id}`);
    expect(body).toMatchObject({ currency: 'KWD', amount: '12345', description: 'تاكسي المطار' });
    const shares = (body.shares as { amount: string }[]).map((s) => BigInt(s.amount));
    expect(shares.reduce((a, b) => a + b, 0n)).toBe(12_345n);
  });
});

describe('writing expenses', () => {
  const bill = {
    group_id: flat.id,
    description: 'Müllabfuhr',
    amount: '4550',
    currency: 'EUR',
    expense_date: '2026-10-20',
    payers: { [flat.m.lena]: '4550' },
    participants: Object.values(flat.m),
  };
  beforeEach(() => {
    api.backend.functions['expense-write'] = () => ({
      body: { expenseId: flat.expenses[0]!.id, versionNo: 1, shares: {} },
    });
  });

  it('sends money as strings and the same mutation id on a retry', async () => {
    const key = { 'idempotency-key': 'bins-october' };
    expect((await api.call('POST', '/v1/expenses', bill, key)).status).toBe(201);
    await api.call('POST', '/v1/expenses', bill, key);
    const [first, retry] = api.backend.callsTo('expense-write').map((c) => c.body as never);
    expect(first).toMatchObject({
      groupId: flat.id,
      amount: '4550',
      payers: { [flat.m.lena]: '4550' },
      splitParams: { kind: 'equal' },
    });
    expect((retry as { clientMutationId: string }).clientMutationId).toBe(
      (first as { clientMutationId: string }).clientMutationId,
    );
  });

  it.each([
    ['a JSON number', { amount: 45.5 }],
    ['a decimal', { amount: '45.50' }],
    ['a negative', { amount: '-4550' }],
    ['no payer', { payers: {} }],
    ['nobody sharing', { participants: [] }],
    ['a lower-case currency', { currency: 'eur' }],
    ['no date', { expense_date: null }],
  ])('refuses %s before writing', async (_what, wrong) => {
    const { status, body } = await api.call('POST', '/v1/expenses', { ...bill, ...wrong });
    expect(status).toBe(400);
    expect(body.error.code).toBe('invalid_request');
    expect(api.backend.callsTo('expense-write')).toHaveLength(0);
  });

  it('edits in the group the expense is in, whatever the body says', async () => {
    const edited = flat.expenses[1]!;
    const { status } = await api.call('PATCH', `/v1/expenses/${edited.id}`, {
      ...bill,
      group_id: trip.id,
      base_version_no: 1,
    });
    expect(status).toBe(200);
    expect(api.backend.callsTo('expense-write')[0]!.body).toMatchObject({
      groupId: flat.id,
      expenseId: edited.id,
      baseVersionNo: 1,
    });
  });

  it('will not edit a deleted or invisible expense', async () => {
    const deleted = trip.expenses.find((e) => e.deletedAt)!;
    expect((await api.call('PATCH', `/v1/expenses/${deleted.id}`, bill)).status).toBe(404);
    expect((await api.call('PATCH', `/v1/expenses/${NOBODY}`, bill)).status).toBe(404);
    expect(api.backend.callsTo('expense-write')).toHaveLength(0);
  });
});

describe('settlements', () => {
  const payment = {
    group_id: trip.id,
    from_member_id: trip.m.kavin,
    to_member_id: trip.m.aiko,
    amount: '10000',
    currency: 'JPY',
  };
  beforeEach(() => {
    api.backend.rpcs.waves_record_settlement = () => ({ data: trip.settlements[1]!.id });
  });

  it('insists on an idempotency key and repeats the mutation id on a retry', async () => {
    const missing = await api.call('POST', '/v1/settlements', payment);
    expect(missing.status).toBe(400);
    expect(missing.body.error.details).toEqual({ header: 'Idempotency-Key' });

    const key = { 'idempotency-key': 'kavin-pays-aiko' };
    const first = await api.call('POST', '/v1/settlements', payment, key);
    await api.call('POST', '/v1/settlements', payment, key);
    await api.call('POST', '/v1/settlements', payment, { 'idempotency-key': 'a second payment' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ amount: '10000', currency: 'JPY', status: 'initiated' });

    const ids = api.backend
      .callsTo('waves_record_settlement')
      .map((c) => (c.body as { p_client_mutation_id: string }).p_client_mutation_id);
    expect(ids).toHaveLength(3);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it.each([
    ['paying yourself', { to_member_id: trip.m.kavin }],
    ['nothing', { amount: '0' }],
    ['a number', { amount: 10_000 }],
    ['nobody', { to_member_id: undefined }],
  ])('refuses %s', async (_what, wrong) => {
    const key = { 'idempotency-key': 'some-payment' };
    const { status } = await api.call('POST', '/v1/settlements', { ...payment, ...wrong }, key);
    expect(status).toBe(400);
    expect(api.backend.callsTo('waves_record_settlement')).toHaveLength(0);
  });

  it('passes on why the ledger refused a payment', async () => {
    api.backend.rpcs.waves_record_settlement = () => ({
      error: { code: 'P0001', message: 'NOT_A_MEMBER: You are not in that group' },
    });
    const key = { 'idempotency-key': 'some-payment' };
    const { status, body } = await api.call('POST', '/v1/settlements', payment, key);
    expect(status).toBe(403);
    expect(body.error).toMatchObject({ code: 'forbidden', message: 'You are not in that group' });
  });

  it('confirms through the ledger and returns the settlement as it now stands', async () => {
    const pending = trip.settlements[1]!.id;
    api.backend.rpcs.waves_confirm_settlement = (args) => {
      const row = api.backend.tables.settlements!.find((s) => s.id === args.p_settlement_id)!;
      row.status = 'confirmed';
      return { data: null };
    };
    const { status, body } = await api.call('POST', `/v1/settlements/${pending}/confirm`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: pending, status: 'confirmed' });
    expect(written('settlements')).toHaveLength(0);
  });

  it('filters by status and refuses one that does not exist', async () => {
    const open = await api.call('GET', `/v1/settlements?group_id=${trip.id}&status=initiated`);
    expect(open.body.data.map((s: { id: string }) => s.id)).toEqual([trip.settlements[1]!.id]);
    expect((await api.call('GET', '/v1/settlements?status=paid')).status).toBe(400);
    expect((await api.call('GET', `/v1/settlements/${NOBODY}`)).status).toBe(404);
  });
});

describe('the profile', () => {
  beforeEach(() => {
    api.backend.rpcs.waves_my_profile = () => ({ data: api.backend.tables.profiles });
  });

  it('is the token owner, not somebody they can also see', async () => {
    const { body } = await api.call('GET', '/v1/me');
    expect(body).toMatchObject({ id: ME.id, display_name: ME.name, default_currency: 'JPY' });
  });

  it('changes only the allowed fields, and only on the owner', async () => {
    const { status } = await api.call('PATCH', '/v1/me', {
      default_currency: 'KWD',
      id: PEOPLE.omar.id,
      notification_prefs: {},
    });
    expect(status).toBe(200);
    const [write] = written('profiles');
    expect(write!.body).toEqual({ default_currency: 'KWD' });
    expect(write!.query.get('id')).toBe(`eq.${ME.id}`);
    expect((await api.call('PATCH', '/v1/me', { id: PEOPLE.omar.id })).status).toBe(400);
  });
});

describe('categories', () => {
  beforeEach(() => {
    api.backend.tables.category_tags = [];
  });

  it('files a new tag under the token owner', async () => {
    const { status, body } = await api.call('POST', '/v1/categories', {
      label: 'चाय',
      tint: 'mint',
      owner_user_id: PEOPLE.omar.id,
    });
    expect(status).toBe(201);
    expect(body).toMatchObject({ label: 'चाय', tint: 'mint', axis: 'expense', builtin_id: null });
    expect(api.backend.tables.category_tags![0]!.owner_user_id).toBe(ME.id);
  });

  it.each([
    [{}],
    [{ label: 'Both', builtin_id: 'food' }],
    [{ builtin_id: 'no-such-category' }],
    [{ label: 'x', tint: 'beige' }],
    [{ label: 'x', sort_order: 1.5 }],
    [{ label: 'x'.repeat(41) }],
  ])('refuses %j', async (body) => {
    expect((await api.call('POST', '/v1/categories', body)).status).toBe(400);
    expect(api.backend.tables.category_tags).toHaveLength(0);
  });

  it('clears a field on null, and deletes to a tombstone once', async () => {
    const made = await api.call('POST', '/v1/categories', { label: 'Tea', tint: 'mint' });
    const path = `/v1/categories/${made.body.id}`;
    expect((await api.call('PATCH', path, { tint: null })).body.tint).toBeNull();
    expect((await api.call('DELETE', path)).status).toBe(204);
    expect((await api.call('DELETE', path)).status).toBe(404);
    expect(api.backend.tables.category_tags![0]!.deleted_at).toEqual(expect.any(String));
    expect((await api.call('GET', '/v1/categories')).body.data).toEqual([]);
  });
});

describe('the gate in front of every route', () => {
  it('asks for the scope the route needs, and stops when it is missing', async () => {
    api.backend.rpcs.waves_api_authorize_call = () => ({
      error: { code: 'P0001', message: 'INSUFFICIENT_SCOPE: That token cannot write expenses' },
    });
    const { status, body, headers } = await api.call('DELETE', `/v1/expenses/${NOBODY}`);
    expect(status).toBe(403);
    expect(body.error.code).toBe('insufficient_scope');
    expect(headers.get('www-authenticate')).toContain('Bearer');
    expect(api.backend.calls.map((c) => c.name)).toEqual(['waves_api_authorize_call']);
    expect(api.backend.calls[0]!.body).toMatchObject({ p_scope: 'expenses.write' });
  });

  it('stops a caller who is out of budget and says when to return', async () => {
    api.backend.rpcs.waves_api_authorize_call = () => ({
      data: {
        allowed: false,
        profileId: ME.id,
        appId: null,
        scopes: [],
        limit: 100,
        remaining: 0,
        retryAfter: 17,
        resetAt: new Date(Date.now() + 17_000).toISOString(),
      },
    });
    const { status, headers } = await api.call('GET', '/v1/groups');
    expect(status).toBe(429);
    expect(headers.get('retry-after')).toBe('17');
    expect(headers.get('ratelimit-remaining')).toBe('0');
    expect(api.backend.callsTo('groups')).toHaveLength(0);
  });

  it('refuses a session where a token belongs', async () => {
    const { status } = await api.call('GET', '/v1/groups', undefined, {
      authorization: 'Bearer session-of-aiko',
    });
    expect(status).toBe(401);
    expect(api.backend.calls).toHaveLength(0);
  });

  it('never repeats what the database said about its own insides', async () => {
    api.backend.refuse.groups = {
      error: { code: '42P01', message: 'relation "private.secret_table" does not exist' },
    };
    const { status, text } = await api.call('GET', '/v1/groups');
    expect(status).toBe(500);
    expect(text).not.toContain('secret_table');
  });
});
