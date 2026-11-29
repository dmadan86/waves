/** The cards: view-model mapping, and each tool advertising its UI while still answering in text. */

import { runInNewContext } from 'node:vm';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { balancesModel, confirmModel, planModel } from './cardModel';
import { CARD_SCRIPT, CARDS_HTML, CARDS_MIME, CARDS_URI } from './cardView';
import { buildWavesServer } from './tools';

const GROUP = '7473b904-c06b-490b-97b5-12e4b166db8b';
const M_ME = '11111111-1111-4111-8111-111111111111';

function fake(tables: Record<string, unknown>) {
  const writes: string[] = [];
  const client = {
    from(table: string) {
      const data = table in tables ? tables[table] : [];
      const result = { data, error: null };
      const q: Record<string, unknown> = {
        then: (res: (v: unknown) => unknown) => Promise.resolve(result).then(res),
        single: async () => result,
        maybeSingle: async () => result,
        insert: () => (writes.push(table), q),
        update: () => (writes.push(table), q),
      };
      for (const m of ['select', 'eq', 'neq', 'is', 'order', 'limit', 'in']) q[m] = () => q;
      return q;
    },
    rpc: async (name: string) => (writes.push(name), { data: null, error: null }),
    functions: { invoke: async () => (writes.push('expense-write'), { data: {}, error: null }) },
    auth: { getUser: async () => ({ data: { user: { email: 'me@example.test' } } }) },
  } as unknown as SupabaseClient;
  return { client, writes };
}

async function connect(supabase: SupabaseClient, readOnly = false) {
  const server = buildWavesServer(supabase, 'profile-me', readOnly);
  const [c, s] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(s), client.connect(c)]);
  return client;
}

const members = [
  { id: M_ME, ghost_name: null, profile_id: 'profile-me', profile: { display_name: 'Madan' } },
];

describe('view models', () => {
  it('balances: per currency, largest first, signed by direction, zeros dropped', () => {
    const card = balancesModel([
      { name: 'Matt', isYou: false, currency: 'inr', balance: '-5000' },
      { name: 'Me', isYou: true, currency: 'INR', balance: 15000 },
      { name: 'Zed', isYou: false, currency: 'INR', balance: '0' },
      { name: 'Ann', isYou: false, currency: 'USD', balance: '250' },
      { name: 'Bad', isYou: false, currency: 'USD', balance: 'x' },
    ]);
    expect(card.settled).toBe(false);
    expect(card.currencies.map((c) => c.currency)).toEqual(['INR', 'USD']);
    expect(card.currencies[0]!.rows).toEqual([
      { name: 'Me', isYou: true, minor: '15000', direction: 'owed' },
      { name: 'Matt', isYou: false, minor: '5000', direction: 'owes' },
    ]);
    expect(balancesModel([]).settled).toBe(true);
  });

  it('plan: keeps payments, rail only when known, drops empty ones', () => {
    const card = planModel(
      {
        transfers: [
          {
            from: { name: 'Me', isYou: true },
            to: { name: 'Matt', isYou: false, rail: 'upi', handle: 'matt@bank' },
            amount: '5000',
            currency: 'INR',
          },
          {
            from: { name: 'A' },
            to: { name: 'B', rail: 'cash', handle: 'x' },
            amount: '100',
            currency: 'usd',
          },
          { from: { name: 'A' }, to: { name: 'B' }, amount: '0', currency: 'USD' },
        ],
        pending: [{}],
      },
      GROUP,
    );
    expect(card.transfers).toHaveLength(2);
    expect(card.transfers[0]!.to).toMatchObject({ rail: 'upi', handle: 'matt@bank' });
    expect(card.transfers[1]).toMatchObject({ currency: 'USD', to: { rail: null, handle: null } });
    expect(card.pending).toBe(1);
    expect(planModel({ transfers: [] }).settled).toBe(true);
  });

  it('confirm: resolves names, defaults payer to you, carries args only while pending', () => {
    const input = { groupId: GROUP, description: 'Chai', amount: '20000', participants: [M_ME] };
    const ctx = { group: 'Goa', currency: 'inr', names: { [M_ME]: 'Madan' } };
    const pending = confirmModel(input, ctx, 'pending');
    expect(pending).toMatchObject({
      payer: 'You',
      people: ['Madan'],
      currency: 'INR',
      group: 'Goa',
    });
    expect(pending.args).toEqual(input);
    expect(confirmModel(input, ctx, 'added').args).toBeUndefined();
  });
});

describe('the page', () => {
  it('formats minor units with Intl for any currency exponent', () => {
    const ctx: Record<string, unknown> = { Intl };
    runInNewContext(CARD_SCRIPT, ctx);
    const f = ctx.formatMinor as (m: string, c: string) => string;
    expect(f('12500', 'USD')).toBe('$125.00');
    expect(f('1000', 'JPY')).toMatch(/1,000/);
    expect(f('1234', 'KWD')).toMatch(/1\.234/);
    expect(f('-5', 'USD')).toMatch(/0\.05/);
  });

  it('is self-contained and never writes HTML from data', () => {
    expect(CARDS_HTML).not.toMatch(/https?:\/\//);
    expect(CARDS_HTML).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
  });
});

describe('over MCP', () => {
  const tables = {
    group_balances: [{ member_id: M_ME, currency: 'INR', balance: 10000 }],
    group_members: members,
    groups: { simplify_debts: true, name: 'Goa', default_currency: 'INR', units: {} },
  };

  it('serves the card as an MCP App resource', async () => {
    const client = await connect(fake(tables).client);
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toContain(CARDS_URI);
    const read = await client.readResource({ uri: CARDS_URI });
    expect(read.contents[0]).toMatchObject({ uri: CARDS_URI, mimeType: CARDS_MIME });
    expect((read.contents[0] as { text: string }).text).toContain('<main id="root"');
  });

  it('links each card tool to it and still answers in text', async () => {
    const client = await connect(fake(tables).client);
    const { tools } = await client.listTools();
    for (const name of ['get_balances', 'settlement_plan', 'add_expense', 'confirm_expense']) {
      const meta = tools.find((t) => t.name === name)?._meta as { ui?: { resourceUri?: string } };
      expect(meta?.ui?.resourceUri, name).toBe(CARDS_URI);
    }
    expect(tools.find((t) => t.name === 'list_groups')?._meta?.ui).toBeUndefined();

    const bal = await client.callTool({ name: 'get_balances', arguments: { groupId: GROUP } });
    expect(JSON.parse((bal.content as { text: string }[])[0]!.text)[0]).toMatchObject({
      name: 'Madan',
    });
    expect(bal.structuredContent).toMatchObject({ card: 'balances', settled: false });

    const plan = await client.callTool({ name: 'settlement_plan', arguments: { groupId: GROUP } });
    expect((plan.content as { text: string }[])[0]!.text).toContain('"settled"');
    expect(plan.structuredContent).toMatchObject({ card: 'plan', groupId: GROUP });
  });

  it('confirm_expense shows the card and writes nothing; add_expense then reports it added', async () => {
    const { client: db, writes } = fake(tables);
    const client = await connect(db);
    const args = {
      groupId: GROUP,
      description: 'Chai',
      amount: '20000',
      paidBy: M_ME,
      participants: [M_ME],
    };
    const res = await client.callTool({ name: 'confirm_expense', arguments: args });
    expect(writes).toEqual([]);
    expect(res.structuredContent).toMatchObject({
      card: 'confirm',
      status: 'pending',
      group: 'Goa',
      args,
    });
    expect((res.content as { text: string }[])[0]!.text).toContain('Not added yet');

    const added = await client.callTool({ name: 'add_expense', arguments: args });
    expect(added.isError).toBeFalsy();
    expect(added.structuredContent).toMatchObject({ card: 'confirm', status: 'added' });
    expect((added.structuredContent as { args?: unknown }).args).toBeUndefined();
  });

  it('confirm_expense refuses a company id, like add_expense', async () => {
    const { client: db, writes } = fake({
      ...tables,
      groups: { ...tables.groups, type: 'company' },
    });
    const client = await connect(db);
    const res = await client.callTool({
      name: 'confirm_expense',
      arguments: {
        groupId: GROUP,
        description: 'Chai',
        amount: '20000',
        paidBy: M_ME,
        participants: [M_ME],
      },
    });
    expect(res.isError).toBe(true);
    expect((res.content as { text: string }[])[0]!.text).toContain('company');
    expect(writes).toEqual([]);
  });

  it('refuses a group this assistant cannot see (an unlinked company)', async () => {
    const { client: db, writes } = fake({ ...tables, groups: null });
    const client = await connect(db);
    const res = await client.callTool({
      name: 'confirm_expense',
      arguments: {
        groupId: GROUP,
        description: 'Chai',
        amount: '20000',
        paidBy: M_ME,
        participants: [M_ME],
      },
    });
    expect(res.isError).toBe(true);
    expect((res.content as { text: string }[])[0]!.text).toContain(
      'not available to this assistant',
    );
    expect(writes).toEqual([]);
  });

  it('a read-only server offers the read cards and no confirm tool', async () => {
    const client = await connect(fake(tables).client, true);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain('get_balances');
    expect(names).not.toContain('confirm_expense');
  });
});
