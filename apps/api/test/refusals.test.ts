/**
 * What a caller is told when something further down says no.
 *
 * The app, the token check, supabase-js and the api-client are the real ones and
 * only `fetch` is replaced, because the bugs pinned here lived in the hand-over
 * between them: supabase-js reports a refusal as a plain object, Hono wraps a
 * thrown plain object, and the api-client keeps the code beside the sentence.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app';
import { CredentialKind, mintCredential } from '../src/server/credentials';

const SECRET = 't'.repeat(40);
const [ME, GROUP, EXPENSE, ALICE, BOB] = Array.from({ length: 5 }, () => randomUUID());
const token = mintCredential(SECRET, CredentialKind.Personal, ME!).token;
const app = createApp();

type Answer = { status?: number; body?: unknown };
type Sent = { method: string; path: string; query: URLSearchParams; body: any };

/** Answers by the last part of the path: a table, an RPC or a function name. */
let answers: Record<string, (sent: Sent) => Answer>;
let calls: Sent[];

const allowed = () => ({
  body: {
    allowed: true,
    profileId: ME,
    appId: null,
    scopes: [],
    limit: 100,
    remaining: 99,
    retryAfter: 0,
    resetAt: new Date(Date.now() + 60_000).toISOString(),
  },
});

/** How PostgREST reports `RAISE EXCEPTION 'CODE: sentence' USING ERRCODE = …`. */
const raised =
  (message: string, code: string, status = 400) =>
  () => ({
    status,
    body: { code, message, details: null, hint: null },
  });

const row = (versionNo: number) => ({
  id: EXPENSE,
  group_id: GROUP,
  deleted_at: null,
  created_at: '2026-12-01T00:00:00Z',
  currentVersion: {
    version_no: versionNo,
    description: 'Tea',
    category: null,
    expense_date: '2026-12-01',
    currency: 'INR',
    amount: 100,
    split_type: 'equal',
    payers: [],
    shares: [],
    location: null,
  },
});

beforeEach(() => {
  vi.stubEnv('WAVES_API_SUPABASE_URL', 'https://backend.example.test');
  vi.stubEnv('WAVES_API_SUPABASE_ANON_KEY', 'anon-key');
  vi.stubEnv('WAVES_API_JWT_SECRET', 'j'.repeat(40));
  vi.stubEnv('WAVES_API_TOKEN_SECRET', SECRET);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  calls = [];
  answers = {
    waves_api_authorize_call: allowed,
    expenses: () => ({ body: [row(3)] }),
    expense_versions: () => ({ body: [] }),
    'expense-write': () => ({ body: { expenseId: EXPENSE, versionId: 'v', versionNo: 4 } }),
  };
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const text = await request.text();
    const sent = {
      method: request.method,
      path: url.pathname.split('/').at(-1)!,
      query: url.searchParams,
      body: text ? JSON.parse(text) : null,
    };
    calls.push(sent);
    const { status = 200, body = null } = answers[sent.path]?.(sent) ?? { status: 599 };
    return Response.json(body, { status });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function call(method: string, path: string, body?: unknown, headers = {}) {
  const response = await app.request(path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    text,
    error: (text ? JSON.parse(text) : {}).error as { code: string; message: string },
  };
}

const writes = () =>
  calls.filter((c) => c.method !== 'GET' && c.path !== 'waves_api_authorize_call');

const bill = {
  group_id: GROUP,
  description: 'Tea',
  amount: '100',
  currency: 'INR',
  expense_date: '2026-12-01',
  payers: { [ALICE!]: '100' },
  participants: [ALICE, BOB],
};

describe('a token the database refuses', () => {
  it.each([
    ['INVALID_TOKEN', 401, 'invalid_token'],
    ['TOKEN_REVOKED', 401, 'invalid_token'],
    ['TOKEN_EXPIRED', 401, 'invalid_token'],
    ['WRONG_TOKEN_KIND', 401, 'invalid_token'],
    ['APP_DISABLED', 401, 'invalid_token'],
    ['INSUFFICIENT_SCOPE', 403, 'insufficient_scope'],
  ])('%s answers %i', async (code, status, expected) => {
    // Every one of these is raised with the same SQLSTATE.
    answers.waves_api_authorize_call = raised(`${code}: why it was refused`, '42501', 403);
    const refused = await call('GET', '/v1/expenses');
    expect(refused.status).toBe(status);
    expect(refused.error).toMatchObject({ code: expected, message: 'why it was refused' });
  });
});

describe('a refusal thrown from a route', () => {
  it.each([
    ['NOT_FOUND: no such expense', 'P0002', 404, 'not_found'],
    ['NOT_A_MEMBER: you are not in this group', '42501', 403, 'forbidden'],
  ])('%s', async (message, sqlstate, status, code) => {
    answers.waves_delete_expense = raised(message, sqlstate);
    const refused = await call('DELETE', `/v1/expenses/${EXPENSE}`);
    expect(refused.status).toBe(status);
    expect(refused.error.code).toBe(code);
  });

  it('a settlement in the wrong currency, or under a used key', async () => {
    const pay = () =>
      call(
        'POST',
        '/v1/settlements',
        {
          group_id: GROUP,
          from_member_id: ALICE,
          to_member_id: BOB,
          amount: '100',
          currency: 'USD',
        },
        { 'idempotency-key': 'one-payment' },
      );
    answers.waves_record_settlement = raised(
      'UPDATE_APP_TO_SETTLE: this group settles in INR, not USD',
      '23514',
    );
    expect(await pay()).toMatchObject({
      status: 422,
      error: { code: 'unprocessable', message: 'this group settles in INR, not USD' },
    });
    answers.waves_record_settlement = raised(
      'IDEMPOTENCY_KEY_REUSED: this request id was used for a different payment',
      '23505',
    );
    expect(await pay()).toMatchObject({ status: 409, error: { code: 'conflict' } });
  });

  it('a malformed id is a 400, by its SQLSTATE', async () => {
    answers.expenses = raised('invalid input syntax for type uuid: "x"', '22P02');
    expect((await call('GET', '/v1/expenses/x')).status).toBe(400);
  });

  it('anything unplanned is a 500 that repeats nothing', async () => {
    answers.expenses = raised('relation "private.secret_table" does not exist', '42P01', 404);
    const failed = await call('GET', '/v1/expenses');
    expect(failed.status).toBe(500);
    expect(failed.text).not.toContain('secret_table');
  });
});

describe('a refusal from expense-write', () => {
  it.each([
    [409, 'SHARE_MISMATCH', 409],
    [409, 'IDEMPOTENCY_KEY_REUSED', 409],
    [409, 'SPLIT_MEMBER_REMOVED', 409],
    [400, 'PAYER_MISMATCH', 400],
    [400, 'EXACT_SUM_MISMATCH', 400],
    [400, 'COMPANY_GROUP', 400],
    [403, 'NOT_A_MEMBER', 403],
    [429, 'RATE_LIMITED', 429],
  ])('%i %s answers %i in its own words', async (from, code, status) => {
    answers['expense-write'] = () => ({ status: from, body: { code, message: 'Its own words' } });
    const refused = await call('POST', '/v1/expenses', bill);
    expect(refused.status).toBe(status);
    expect(refused.error.message).toBe('Its own words');
  });

  it('drops the database prefix when the message still carries it', async () => {
    answers['expense-write'] = () => ({
      status: 400,
      body: {
        code: 'UNKNOWN_MEMBER',
        message: 'UNKNOWN_MEMBER: 1 member(s) are not in this group',
      },
    });
    expect((await call('POST', '/v1/expenses', bill)).error).toMatchObject({
      code: 'invalid_request',
      message: '1 member(s) are not in this group',
    });
  });

  it('a fault on its side stays a 500', async () => {
    answers['expense-write'] = () => ({
      status: 500,
      body: { code: 'INTERNAL', message: 'Something went wrong' },
    });
    expect((await call('POST', '/v1/expenses', bill)).status).toBe(500);
  });
});

it('an expense id nobody can see is a 404', async () => {
  answers.expenses = () => ({ body: [] });
  answers.waves_restore_expense = () => ({ body: null });
  expect((await call('GET', `/v1/expenses/${EXPENSE}`)).status).toBe(404);
  expect((await call('POST', `/v1/expenses/${EXPENSE}/restore`)).status).toBe(404);
});

describe('editing from a version that is no longer current', () => {
  const edit = (base: number, headers = {}) =>
    call('PATCH', `/v1/expenses/${EXPENSE}`, { ...bill, base_version_no: base }, headers);

  it.each([2, 4])('version %i against a current 3 is a conflict, and writes nothing', async (n) => {
    expect(await edit(n)).toMatchObject({ status: 409, error: { code: 'conflict' } });
    expect(writes()).toEqual([]);
  });

  it('goes through from the current version, and without one', async () => {
    expect((await edit(3)).status).toBe(200);
    expect((await call('PATCH', `/v1/expenses/${EXPENSE}`, bill)).status).toBe(200);
    expect(writes().map((c) => c.body.baseVersionNo ?? null)).toEqual([3, null]);
  });

  it('is still a conflict when the other edit lands after the check', async () => {
    // The read above the write saw 3; by the time of the write the expense is at 4.
    answers['expense-write'] = ({ body }) =>
      body.refuseStaleBase
        ? {
            status: 409,
            body: {
              code: 'STALE_REVISION',
              message: 'STALE_REVISION: The expense changed since you read it.',
            },
          }
        : { body: { expenseId: EXPENSE, versionId: 'v', versionNo: 5 } };
    expect(await edit(3)).toMatchObject({
      status: 409,
      error: { code: 'conflict', message: 'The expense changed since you read it.' },
    });
    // Without a base the caller accepted replacing it.
    expect((await call('PATCH', `/v1/expenses/${EXPENSE}`, bill)).status).toBe(200);
  });

  it('lets a retry of the edit that made it stale through', async () => {
    const key = { 'idempotency-key': 'edit-once' };
    await edit(3, key);
    const sent = writes()[0]!.body.clientMutationId;
    // The first attempt landed: the expense is at 4, and version 4 is ours.
    answers.expenses = () => ({ body: [row(4)] });
    answers.expense_versions = ({ query }) => ({
      body: query.get('client_mutation_id') === `eq.${sent}` ? [{ id: 'v4' }] : [],
    });
    expect((await edit(3, key)).status).toBe(200);
    expect((await edit(3, { 'idempotency-key': 'another-edit' })).status).toBe(409);
  });
});

describe('PATCH a member with a role and a name', () => {
  const path = `/v1/groups/${GROUP}/members/${BOB}`;
  beforeEach(() => {
    answers.group_members = () => ({ body: [{ id: BOB, group_id: GROUP, role: 'admin' }] });
    answers.waves_set_member_role = () => ({ body: null });
  });

  it.each([
    [{ role: 'admin', name: '' }],
    [{ role: 'admin', name: 'x'.repeat(81) }],
    [{ role: 'owner', name: 'Bob' }],
  ])('changes nothing when one of them is wrong: %j', async (body) => {
    expect((await call('PATCH', path, body)).status).toBe(400);
    expect(writes()).toEqual([]);
  });

  it('changes both when both are right', async () => {
    expect((await call('PATCH', path, { role: 'admin', name: ' Bob ' })).status).toBe(200);
    expect(writes().map((c) => [c.path, c.body])).toEqual([
      ['waves_set_member_role', { p_member_id: BOB, p_role: 'admin' }],
      ['group_members', { ghost_name: 'Bob' }],
    ]);
  });
});

describe('the token endpoint', () => {
  const code = mintCredential(SECRET, CredentialKind.Code, ME!).token;
  const exchange = (fields = {}, headers = {}) =>
    app.request('/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'client',
        code,
        redirect_uri: 'https://app.example.com/cb',
        code_verifier: 'v'.repeat(43),
        ...fields,
      }).toString(),
    });

  it.each([
    ['UNKNOWN_CLIENT', 'P0002', 401, 'invalid_client'],
    ['BAD_CLIENT_SECRET', '42501', 401, 'invalid_client'],
    ['INVALID_GRANT', '42501', 400, 'invalid_grant'],
  ])('%s from the database', async (raise, sqlstate, status, error) => {
    answers.waves_api_consume_code = raised(`${raise}: why`, sqlstate);
    const response = await exchange();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error, error_description: 'why' });
  });

  it.each(['100%:secret', 'client:50%', 'no-colon', ':no-client'])(
    'Basic auth of %j is an invalid client, not a fault',
    async (pair) => {
      const response = await exchange(
        {},
        { authorization: `Basic ${Buffer.from(pair).toString('base64')}` },
      );
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: 'invalid_client' });
    },
  );
});
