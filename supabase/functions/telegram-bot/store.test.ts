/**
 * The bot's database half. It runs as the service role, so nothing but these
 * queries keeps one chat out of another chat's group.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import {
  balanceRows,
  expenseRow,
  fakeSupabase,
  groupRow,
  memberRows,
  testUuid,
  WORLD,
  type FakeSupabase,
} from '../_shared/test/backend.ts';
import { createClient } from '../_shared/test/realSupabase.ts';
import { realStore } from './store.ts';

const { flat, dinner } = WORLD;
const CHAT = -1001;

let backend: FakeSupabase;
let store: ReturnType<typeof realStore>;
beforeEach(() => {
  backend = fakeSupabase();
  store = realStore(
    createClient(backend.url, 'service', { global: { fetch: backend.fetch } }) as never,
  );
  backend.tables = {
    groups: [groupRow(flat), groupRow(dinner)],
    group_members: [...memberRows(flat), ...memberRows(dinner)],
    group_balances: [...balanceRows(flat), ...balanceRows(dinner)],
    pairwise_balances: [],
    telegram_chats: [],
    telegram_links: [],
    expenses: [],
  };
});

const bill = (g: typeof flat | typeof dinner, by: string, minute: number) => ({
  ...expenseRow(g.expenses[0]!, `2026-11-02T10:0${minute}:00.000Z`),
  created_by: by,
  current: {
    description: g.expenses[0]!.description,
    amount: g.expenses[0]!.amount.toString(),
    currency: `${g.currency} `,
  },
});

describe('two first messages at the same moment', () => {
  it('share one group, and the loser’s empty one is gone', async () => {
    backend.unique.telegram_chats = 'chat_id';
    backend.tables.telegram_chats = [{ chat_id: CHAT, group_id: flat.id }];
    expect(await store.createChat(CHAT, 'WG', 'EUR', null)).toBe(flat.id);
    expect(backend.tables.groups!.map((g) => g.id)).toEqual([flat.id, dinner.id]);
  });

  it('share one member, and the loser’s ghost is gone', async () => {
    const before = backend.tables.group_members!.length;
    backend.unique.telegram_links = 'tg_user_id';
    backend.tables.telegram_links = [{ chat_id: CHAT, tg_user_id: 7, member_id: flat.m.lena }];
    expect(await store.addGhost(CHAT, flat.id, 7, 'Lena')).toBe(flat.m.lena);
    expect(backend.tables.group_members).toHaveLength(before);
  });
});

it('reads the balances of its own group, as exact whole amounts', async () => {
  backend.tables.pairwise_balances = [
    [flat, flat.m.tomas, flat.m.lena, '9007199254740993'],
    [flat, flat.m.lena, flat.m.tomas, '0'],
    [dinner, dinner.m.maya, dinner.m.grace, '5'],
  ].map(([g, from, to, amount]) => ({
    group_id: (g as typeof flat).id,
    from_member_id: from,
    to_member_id: to,
    currency: 'EUR',
    amount,
  }));
  const { net, edges } = await store.balances(flat.id);
  expect([...net.keys()]).toEqual(['EUR']);
  const total = [...net.get('EUR' as never)!.values()].reduce((a, b) => a + b, 0n);
  expect(total).toBe(0n);
  expect(edges).toEqual([
    { from: flat.m.tomas, to: flat.m.lena, currency: 'EUR', amount: 9_007_199_254_740_993n },
  ]);
});

it('lists who is still here, and never a profile’s own payment details', async () => {
  const rows = backend.tables.group_members!.filter((m) => m.group_id === flat.id);
  rows[0]!.left_at = '2026-10-01T00:00:00.000Z';
  Object.assign(rows[1]!.profile as object, { default_vpa: 'private@upi' });
  const members = await store.members(flat.id);
  expect(members.map((m) => m.id)).toEqual(rows.slice(1).map((r) => r.id));
  expect(members[0]).toMatchObject({ rail: null, handle: null, isGhost: false });
});

describe('undoing the last bill', () => {
  it('finds the newest one this person made that is still there', async () => {
    backend.tables.expenses = [
      { ...bill(flat, flat.m.lena, 1), id: testUuid(0x61, 1) },
      { ...bill(flat, flat.m.lena, 2), id: testUuid(0x61, 2) },
      { ...bill(flat, flat.m.lena, 3), id: testUuid(0x61, 3), deleted_at: '2026-11-02' },
      { ...bill(flat, flat.m.tomas, 4), id: testUuid(0x61, 4) },
    ];
    expect(await store.lastExpense(flat.id, flat.m.lena)).toEqual({
      id: testUuid(0x61, 2),
      description: flat.expenses[0]!.description,
      amount: flat.expenses[0]!.amount,
      currency: 'EUR',
    });
  });

  it('cannot delete a bill of another group', async () => {
    const theirs = bill(dinner, dinner.m.grace, 1);
    backend.tables.expenses = [theirs];
    await store.deleteExpense(flat.id, theirs.id, flat.m.lena);
    expect(backend.tables.expenses[0]!.deleted_at).toBeNull();
    await store.deleteExpense(dinner.id, theirs.id, dinner.m.grace);
    expect(backend.tables.expenses[0]).toMatchObject({
      deleted_at: expect.any(String),
      deleted_by: dinner.m.grace,
    });
  });
});

it('writes a bill through the ledger’s own function, and tells a replay from a new one', async () => {
  const [first] = flat.expenses;
  const input = {
    groupId: flat.id,
    expenseId: first!.id,
    authorMemberId: flat.m.lena,
    payerId: flat.m.lena,
    description: first!.description,
    expenseDate: first!.date,
    currency: 'EUR',
    amount: first!.amount,
    shares: new Map(Object.entries(first!.shares)),
    clientMutationId: testUuid(0x62, 1),
  };
  backend.rpcs.waves_apply_expense = () => ({ data: { replayed: false } });
  expect(await store.applyExpense(input as never)).toBe(true);
  backend.rpcs.waves_apply_expense = () => ({ data: { replayed: true } });
  expect(await store.applyExpense(input as never)).toBe(false);
  backend.rpcs.waves_apply_expense = () => ({
    error: { message: 'GROUP_ARCHIVED: "Lena’s flat"' },
  });
  await expect(store.applyExpense(input as never)).rejects.toMatchObject({
    code: 'GROUP_ARCHIVED',
    message: 'db',
  });
});

it('counts only its own group’s recent bills for the daily limit', async () => {
  backend.tables.expenses = [
    bill(flat, flat.m.lena, 1),
    { ...bill(flat, flat.m.lena, 5), id: testUuid(0x61, 5) },
    bill(dinner, dinner.m.grace, 6),
  ];
  expect(await store.expensesSince(flat.id, '2026-11-02T10:03:00.000Z')).toBe(1);
});
