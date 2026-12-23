/**
 * expense-write, the one door an expense takes into the ledger when it does not
 * come through /sync. What must hold: the server's shares win, the same key
 * never writes twice, and an assistant's allowance is given back on failure.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import {
  edgeBackend,
  invoke,
  PEOPLE,
  SERVICE_KEY,
  testUuid,
  WORLD,
  type FakeSupabase,
} from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import './index.ts';

const handler = lastServeHandler();
const { trip } = WORLD;
const { aiko, fatima, kavin } = trip.m;
const EXPENSE = testUuid(0xe1, 1);
const KEY = testUuid(0xe2, 1);

/** 4001 yen for three: no half yen exists, so who pays the odd one is the server's call. */
const bill = {
  groupId: trip.id,
  expenseId: EXPENSE,
  description: 'ラーメン',
  expenseDate: '2026-11-02',
  currency: 'JPY',
  amount: '4001',
  splitParams: { kind: 'equal' },
  participants: [aiko, fatima, kavin],
  payers: { [kavin]: '4001' },
  clientMutationId: KEY,
};

let backend: FakeSupabase;
let applied: { versionNo: number; replayed: boolean };
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  backend = edgeBackend();
  applied = { versionNo: 1, replayed: false };
  backend.rpcs.waves_my_member_id = () => ({ data: aiko });
  backend.rpcs.waves_two_step_ok = () => ({ data: true });
  backend.rpcs.waves_agent_is_read_only = () => ({ data: false });
  backend.rpcs.waves_company_agent_allowed = () => ({ data: true });
  backend.rpcs.waves_agent_reserve_write = () => ({ data: 'reservation-1' });
  backend.rpcs.waves_agent_finish_write = () => ({ data: null });
  backend.rpcs.waves_apply_expense = () => ({
    data: { expenseId: EXPENSE, versionId: testUuid(0xe3, 1), ...applied },
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const write = (over: Record<string, unknown> = {}) =>
  invoke(handler, { as: PEOPLE.aiko, body: { ...bill, ...over } });
const finishes = () => backend.callsTo('waves_agent_finish_write').map((c) => c.body);
const ledgerWrites = () => backend.callsTo('waves_apply_expense');

it('works the shares out itself and writes them, as strings that add up', async () => {
  const { status, body } = await write();
  expect(status).toBe(200);
  const shares = Object.values(body.shares as Record<string, string>);
  expect(shares.map(Number).sort()).toEqual([1333, 1334, 1334]);
  const [call] = ledgerWrites();
  expect(call!.authorization).toBe(`Bearer ${SERVICE_KEY}`);
  expect(call!.body).toMatchObject({
    p_group_id: trip.id,
    p_expense_id: EXPENSE,
    p_author_member_id: aiko,
    p_client_mutation_id: KEY,
  });
});

it('keeps three-decimal dinars whole', async () => {
  const { body } = await write({
    currency: 'KWD',
    amount: '10000',
    payers: { [fatima]: '10000' },
  });
  const shares = Object.values(body.shares as Record<string, string>).map(BigInt);
  expect(shares.reduce((a, b) => a + b, 0n)).toBe(10_000n);
});

it('refuses a client whose shares differ by one yen, and writes nothing', async () => {
  const { body } = await write();
  const right = body.shares as Record<string, string>;
  expect((await write({ expectedShares: right })).status).toBe(200);

  const wrong = {
    ...right,
    [aiko]: String(BigInt(right[aiko]!) + 1n),
    [fatima]: String(BigInt(right[fatima]!) - 1n),
  };
  const before = ledgerWrites().length;
  const refused = await write({ expectedShares: wrong });
  expect(refused.status).toBe(409);
  expect(refused.body.code).toBe('SHARE_MISMATCH');
  expect(ledgerWrites()).toHaveLength(before);
});

describe('who may write', () => {
  it('needs a session, a membership and an ordinary group', async () => {
    expect((await invoke(handler, { body: bill })).status).toBe(401);

    backend.rpcs.waves_my_member_id = () => ({ data: null });
    const outsider = await write();
    expect(outsider.status).toBe(403);
    expect(outsider.body.code).toBe('NOT_A_MEMBER');

    backend.rpcs.waves_my_member_id = () => ({ data: aiko });
    backend.tables.groups!.find((g) => g.id === trip.id)!.type = 'company';
    expect((await write()).body.code).toBe('COMPANY_GROUP');
    expect(ledgerWrites()).toHaveLength(0);
  });

  it('stops an assistant that was set to view only', async () => {
    backend.rpcs.waves_agent_is_read_only = () => ({ data: true });
    const { status, body } = await write();
    expect(status).toBe(403);
    expect(body.code).toBe('READ_ONLY_CONNECTION');
    expect(ledgerWrites()).toHaveLength(0);
  });

  it('refuses when the assistant check itself fails', async () => {
    backend.rpcs.waves_agent_is_read_only = () => ({ error: { message: 'down' } });
    expect((await write()).status).toBe(500);
    expect(ledgerWrites()).toHaveLength(0);
  });
});

describe('the same key twice', () => {
  const stored = (over = {}) => ({
    id: testUuid(0xe3, 9),
    expense_id: EXPENSE,
    version_no: 4,
    author_member_id: aiko,
    amount: 4001,
    description: bill.description,
    client_mutation_id: KEY,
    ...over,
  });

  it('answers with what was written before, and spends no allowance', async () => {
    backend.tables.expense_versions = [stored()];
    const { status, body } = await write();
    expect(status).toBe(200);
    expect(body).toMatchObject({ expenseId: EXPENSE, versionNo: 4, replayed: true });
    expect(ledgerWrites()).toHaveLength(0);
    expect(backend.callsTo('waves_agent_reserve_write')).toHaveLength(0);
  });

  it('refuses the key for a different bill, or from a different person', async () => {
    backend.tables.expense_versions = [stored({ amount: 9999 })];
    expect((await write()).body.code).toBe('IDEMPOTENCY_KEY_REUSED');

    backend.tables.expense_versions = [stored({ author_member_id: fatima })];
    const theirs = await write();
    expect(theirs.body.code).toBe('MUTATION_ID_CONFLICT');
    expect(theirs.text).not.toContain(EXPENSE);
    expect(ledgerWrites()).toHaveLength(0);
  });
});

describe('an assistant allowance', () => {
  it.each([
    ['payers short by one', { payers: { [kavin]: '4000' } }, 'PAYER_MISMATCH'],
    [
      'a fractional share',
      { splitParams: { kind: 'exact', amounts: { [aiko]: '1.5' } } },
      'INVALID_SPLIT_PARAMS',
    ],
  ])('is given back after %s', async (_what, over, code) => {
    const { status, body } = await write(over);
    expect(status).toBe(400);
    expect(body.code).toBe(code);
    expect(finishes()).toEqual([
      expect.objectContaining({ p_id: 'reservation-1', p_action: null }),
    ]);
    expect(ledgerWrites()).toHaveLength(0);
  });

  it('is given back when the ledger refuses, whose reason is passed on', async () => {
    backend.rpcs.waves_apply_expense = () => ({
      error: { code: 'P0001', message: 'UNKNOWN_MEMBER: not in this group' },
    });
    const { status, body } = await write();
    expect(status).toBe(400);
    expect(body.code).toBe('UNKNOWN_MEMBER');
    expect(finishes()).toEqual([expect.objectContaining({ p_action: null })]);
  });

  it('is spent once, as an add or an edit', async () => {
    await write();
    applied = { versionNo: 2, replayed: false };
    await write();
    expect(finishes()).toEqual([
      expect.objectContaining({ p_action: 'expense.add', p_object_id: EXPENSE }),
      expect.objectContaining({ p_action: 'expense.edit', p_object_id: EXPENSE }),
    ]);
  });

  it('is given back to the loser of two identical requests', async () => {
    applied = { versionNo: 1, replayed: true };
    const { body } = await write();
    expect(body.replayed).toBe(true);
    expect(body).not.toHaveProperty('shares');
    expect(finishes()).toEqual([expect.objectContaining({ p_action: null })]);
  });

  it.each([
    ['other details', { amount: '1' }, 'IDEMPOTENCY_KEY_REUSED'],
    ['another member', { author_member_id: fatima }, 'MUTATION_ID_CONFLICT'],
  ])(
    'is given back when the winner of the race had %s, and that is a 409',
    async (_, won, code) => {
      // Nothing is stored at the first look; the other request lands during the write.
      backend.rpcs.waves_apply_expense = () => {
        backend.tables.expense_versions!.push({
          id: testUuid(0xe3, 1),
          expense_id: EXPENSE,
          version_no: 1,
          author_member_id: aiko,
          amount: bill.amount,
          description: bill.description,
          client_mutation_id: KEY,
          ...won,
        });
        return {
          data: { expenseId: EXPENSE, versionId: testUuid(0xe3, 1), versionNo: 1, replayed: true },
        };
      };
      const { status, body } = await write();
      expect(status).toBe(409);
      expect(body.code).toBe(code);
      expect(finishes()).toEqual([expect.objectContaining({ p_action: null })]);
    },
  );

  it('stops the write when it is used up', async () => {
    backend.rpcs.waves_agent_reserve_write = () => ({
      error: { message: 'AGENT_CAP_DAILY: Daily limit reached' },
    });
    const { status, body } = await write();
    expect(status).toBe(403);
    expect(body).toMatchObject({ code: 'AGENT_CAP_DAILY', message: 'Daily limit reached' });
    expect(ledgerWrites()).toHaveLength(0);
  });
});

describe('an edit that must not replace a newer one', () => {
  const AT_VERSION = 'waves_apply_expense_at_version';
  const strict = { baseVersionNo: 3, refuseStaleBase: true };
  const landed = () => ({
    data: { expenseId: EXPENSE, versionId: testUuid(0xe3, 1), versionNo: 4, replayed: false },
  });

  it('is written by the function that checks, and by nothing else', async () => {
    backend.rpcs[AT_VERSION] = landed;
    expect((await write(strict)).body).toMatchObject({ versionNo: 4 });
    expect(backend.callsTo(AT_VERSION).map((c) => c.body)).toEqual([
      expect.objectContaining({ p_expense_id: EXPENSE, p_base_version_no: 3 }),
    ]);
    expect(ledgerWrites()).toHaveLength(0);
  });

  it('is a 409 when another edit landed first, and gives the allowance back', async () => {
    backend.rpcs[AT_VERSION] = () => ({
      error: { code: '23514', message: 'STALE_REVISION: The expense changed since you read it.' },
    });
    const { status, body } = await write(strict);
    expect(status).toBe(409);
    expect(body.code).toBe('STALE_REVISION');
    expect(ledgerWrites()).toHaveLength(0);
    expect(finishes()).toEqual([expect.objectContaining({ p_action: null })]);
  });

  it('is written the old way while the database does not have that function', async () => {
    backend.rpcs[AT_VERSION] = () => ({
      error: {
        code: 'PGRST202',
        message: `Could not find the function public.${AT_VERSION}(p_amount, p_base_version_no) in the schema cache`,
      },
    });
    expect((await write(strict)).status).toBe(200);
    expect(ledgerWrites().map((c) => c.body)).toEqual([
      expect.objectContaining({ p_base_version_no: 3 }),
    ]);
  });

  it.each([
    ['PGRST202', 'Could not find the function public.something_else(p_x) in the schema cache'],
    ['42883', 'function public.waves_apply_expense(p_group_id => uuid) does not exist'],
    ['42501', `permission denied for function ${AT_VERSION}`],
  ])('is not written the old way for any other failure (%s: %s)', async (code, message) => {
    backend.rpcs[AT_VERSION] = () => ({ error: { code, message } });
    expect((await write(strict)).status).toBe(500);
    expect(ledgerWrites()).toHaveLength(0);
  });

  it('has to say which version it means', async () => {
    const { status, body } = await write({ refuseStaleBase: true });
    expect(status).toBe(400);
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(ledgerWrites()).toHaveLength(0);
  });

  it('leaves an app edit alone: with a base and no such request, the later edit wins', async () => {
    backend.rpcs[AT_VERSION] = landed;
    expect((await write({ baseVersionNo: 3 })).status).toBe(200);
    expect(backend.callsTo(AT_VERSION)).toHaveLength(0);
    expect(ledgerWrites()).toHaveLength(1);
  });
});

it.each(['0', '-4001', '40.01', 'lots'])('refuses the amount %s', async (amount) => {
  expect((await write({ amount })).status).toBe(400);
  expect(backend.callsTo('waves_agent_reserve_write')).toHaveLength(0);
});

it('splits a bill among who is left, and says who was taken off', async () => {
  const gone = backend.tables.group_members!.find((m) => m.id === kavin)!;
  gone.left_at = '2026-11-01T00:00:00.000Z';
  const { body } = await write({ payers: { [aiko]: '4001' } });
  expect(body.droppedMemberIds).toEqual([kavin]);
  expect(Object.keys(body.shares).sort()).toEqual([aiko, fatima].sort());
  expect(backend.tables.activity_log).toEqual([
    expect.objectContaining({ verb: 'left_out', group_id: trip.id }),
  ]);
});
