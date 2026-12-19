/**
 * get_spending_summary: the arithmetic (pure) and what it reads (through a real MCP client).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { compare, MAX_EXPENSES, percentChange, summarize, type SpendRow } from './spending';
import { buildWavesServer } from './tools';

const ME = 'profile-me';
const TRIP = '7473b904-c06b-490b-97b5-12e4b166db8b';
const FLAT = '0b1e8a54-3d6f-4f3c-9a65-2a0f3c6b9d11';

const row = (p: Partial<SpendRow>): SpendRow => ({
  groupId: TRIP,
  date: '2026-12-05',
  currency: 'INR',
  amount: 1000n,
  category: 'food',
  yourShare: 500n,
  ...p,
});

describe('summarize', () => {
  it('keeps currencies apart and breaks down by category, group and month', () => {
    const names = new Map([
      [TRIP, 'Goa trip'],
      [FLAT, 'Flat 4B'],
    ]);
    const [eur, inr] = summarize(
      [
        row({ amount: 240000n, yourShare: 60000n }),
        row({
          groupId: FLAT,
          category: 'rent',
          amount: 3000000n,
          yourShare: 1500000n,
          date: '2026-11-30',
        }),
        row({ currency: 'EUR', amount: 5000n, yourShare: 2500n }),
      ],
      names,
    );
    expect(eur).toMatchObject({ currency: 'EUR', count: 1, groupTotal: '5000', yourShare: '2500' });
    expect(inr!).toMatchObject({
      currency: 'INR',
      count: 2,
      groupTotal: '3240000',
      yourShare: '1560000',
    });
    expect(inr!.byCategory.map((c) => c.category)).toEqual(['rent', 'food']);
    expect(inr!.byGroup[0]).toMatchObject({
      groupId: FLAT,
      groupName: 'Flat 4B',
      yourShare: '1500000',
    });
    expect(inr!.byMonth.map((m) => m.month)).toEqual(['2026-11', '2026-12']);
  });

  it('stays exact past the float range', () => {
    const big = 9007199254740993n; // 2^53 + 1
    const [inr] = summarize(
      [row({ amount: big, yourShare: big }), row({ amount: 1n, yourShare: 1n })],
      new Map(),
    );
    expect(inr!.groupTotal).toBe('9007199254740994');
  });
});

describe('percentChange', () => {
  it('rounds to the nearest tenth, half away from zero', () => {
    expect(percentChange(300n, 302n)).toBe(0.7);
    expect(percentChange(300n, 298n)).toBe(-0.7);
    expect(percentChange(1000n, 1005n)).toBe(0.5);
    expect(percentChange(2000n, 2001n)).toBe(0.1); // 0.05 rounds up
    expect(percentChange(100n, 50n)).toBe(-50);
  });
});

describe('compare', () => {
  it('gives the change overall and per category, largest move first', () => {
    const nov = summarize(
      [row({ category: 'food', yourShare: 1000n }), row({ category: 'fuel', yourShare: 200n })],
      new Map(),
    );
    const dec = summarize(
      [row({ category: 'food', yourShare: 1500n }), row({ category: 'rent', yourShare: 100n })],
      new Map(),
    );
    const [inr] = compare(nov, dec);
    expect(inr!).toMatchObject({
      yourShareBefore: '1200',
      yourShareAfter: '1600',
      yourShareChange: '400',
      yourShareChangePercent: 33.3,
    });
    expect(inr!.byCategory.map((c) => [c.category, c.change])).toEqual([
      ['food', '500'],
      ['fuel', '-200'],
      ['rent', '100'],
    ]);
  });

  it('has no percentage when the earlier period is zero', () => {
    const [inr] = compare([], summarize([row({})], new Map()));
    expect(inr!.yourShareChangePercent).toBeNull();
  });
});

type Filter = [string, ...unknown[]];

/** Answers each table with canned rows and records every filter, in order. */
function fakeSupabase(answers: Record<string, unknown[]>, groupTypes: Record<string, string> = {}) {
  const queries: { table: string; filters: Filter[] }[] = [];
  const client = {
    from(table: string) {
      const filters: Filter[] = [];
      let data: unknown[] = answers[table] ?? [];
      let window: [number, number] | null = null;
      const query: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({
            data: window ? data.slice(window[0], window[1] + 1) : data,
            error: null,
          }).then(resolve),
      };
      for (const m of [
        'select',
        'eq',
        'neq',
        'is',
        'in',
        'gte',
        'lte',
        'order',
        'range',
        'limit',
      ]) {
        query[m] = (...args: unknown[]) => {
          // The personal-group guard probes `select('type')`; answer it, keep it out of the record.
          if (m === 'select' && args[0] === 'type') {
            data = Object.entries(groupTypes).map(([id, type]) => ({ id, type }));
            return query;
          }
          if (m === 'select' && filters.length === 0) queries.push({ table, filters });
          if (m === 'range') window = [args[0] as number, args[1] as number];
          filters.push([m, ...args]);
          return query;
        };
      }
      return query;
    },
    auth: { getUser: async () => ({ data: { user: { email: 'me@example.test' } } }) },
  } as unknown as SupabaseClient;
  return { client, queries };
}

async function call(supabase: SupabaseClient, args: Record<string, unknown>) {
  const server = buildWavesServer(supabase, ME, true);
  const [c, s] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(s), client.connect(c)]);
  const result = await client.callTool({ name: 'get_spending_summary', arguments: args });
  await client.close();
  const text = (result.content as { text: string }[])[0]?.text ?? '';
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* an error message */
  }
  return { isError: Boolean(result.isError), text, json };
}

const expense = (date: string, amount: string, shares: [string, string][], category = 'food') => ({
  id: `${date}-${amount}`,
  group_id: TRIP,
  current: {
    expense_date: date,
    currency: 'INR',
    amount,
    category,
    shares: shares.map(([member_id, a]) => ({ member_id, amount: a })),
  },
});

describe('get_spending_summary', () => {
  it("counts only the person's own shares, and reads live, shared, current versions in range", async () => {
    const { client, queries } = fakeSupabase({
      groups: [{ id: TRIP, name: 'Goa trip' }],
      group_members: [{ id: 'm-me' }, { id: 'm-me-old' }],
      expenses: [
        expense('2026-12-03', '240000', [
          ['m-me', '60000'],
          ['m-priya', '180000'],
        ]),
        expense(
          '2026-12-04',
          '1000',
          [
            ['m-me-old', '400'],
            ['m-rahul', '600'],
          ],
          '',
        ),
      ],
    });
    const { isError, json } = await call(client, { from: '2026-12-01', to: '2026-12-31' });
    expect(isError).toBe(false);
    expect(json).toMatchObject({
      period: { from: '2026-12-01', to: '2026-12-31' },
      truncated: false,
      currencies: [{ currency: 'INR', count: 2, groupTotal: '241000', yourShare: '60400' }],
    });
    const [inr] = (json as { currencies: { byCategory: { category: string }[] }[] }).currencies;
    expect(inr!.byCategory.map((c) => c.category)).toEqual(['food', 'uncategorized']);

    const groups = queries.find((q) => q.table === 'groups')!.filters;
    expect(groups).toContainEqual(['neq', 'type', 'company']);
    expect(groups).toContainEqual(['is', 'deleted_at', null]);
    const members = queries.find((q) => q.table === 'group_members')!.filters;
    expect(members).toContainEqual(['eq', 'profile_id', ME]);
    const expenses = queries.find((q) => q.table === 'expenses')!.filters;
    expect(String(expenses[0]![1])).toContain('expenses_current_version_id_fkey!inner');
    expect(expenses).toContainEqual(['is', 'deleted_at', null]);
    expect(expenses).toContainEqual(['gte', 'current.expense_date', '2026-12-01']);
    expect(expenses).toContainEqual(['lte', 'current.expense_date', '2026-12-31']);
  });

  it('keeps amounts past 2^53 exact (they are read as text)', async () => {
    const { client, queries } = fakeSupabase({
      groups: [{ id: TRIP, name: 'Goa trip' }],
      group_members: [{ id: 'm-me' }],
      expenses: [expense('2026-12-03', '9007199254740993', [['m-me', '9007199254740993']])],
    });
    const { json } = await call(client, { from: '2026-12-01', to: '2026-12-31' });
    expect(json).toMatchObject({
      currencies: [{ groupTotal: '9007199254740993', yourShare: '9007199254740993' }],
    });
    const select = String(queries.find((q) => q.table === 'expenses')!.filters[0]![1]);
    expect(select).toContain('amount:amount::text');
    expect(select).toContain('shares:expense_shares ( member_id, amount:amount::text )');
  });

  it('reads every group and membership past the 1000-row page', async () => {
    const groups = Array.from({ length: 1001 }, (_, i) => ({
      id: `g-${String(i).padStart(4, '0')}`,
      name: null,
    }));
    const { client, queries } = fakeSupabase({ groups, group_members: [{ id: 'm-me' }] });
    await call(client, { from: '2026-12-01', to: '2026-12-31' });
    expect(queries.filter((q) => q.table === 'groups')).toHaveLength(2);
    const members = queries.find((q) => q.table === 'group_members')!.filters;
    const inFilter = members.find((f) => f[0] === 'in')!;
    expect((inFilter[2] as string[]).length).toBe(1001);
  });

  it('is not truncated at exactly the cap, and is one past it', async () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        ...expense('2026-12-03', '1', [['m-me', '1']]),
        id: `e-${i}`,
      }));
    const base = { groups: [{ id: TRIP, name: 'Goa trip' }], group_members: [{ id: 'm-me' }] };
    const range = { from: '2026-12-01', to: '2026-12-31' };

    const exact = await call(fakeSupabase({ ...base, expenses: many(MAX_EXPENSES) }).client, range);
    expect(exact.json).toMatchObject({ truncated: false, currencies: [{ count: MAX_EXPENSES }] });

    const over = await call(
      fakeSupabase({ ...base, expenses: many(MAX_EXPENSES + 1) }).client,
      range,
    );
    expect(over.json).toMatchObject({ truncated: true, currencies: [{ count: MAX_EXPENSES }] });
  });

  it('compares two periods', async () => {
    const { client } = fakeSupabase({
      groups: [{ id: TRIP, name: 'Goa trip' }],
      group_members: [{ id: 'm-me' }],
      expenses: [expense('2026-12-03', '1000', [['m-me', '500']])],
    });
    // The fake answers both periods with the same rows; the dates filter the answer.
    const { json } = await call(client, {
      from: '2026-12-01',
      to: '2026-12-31',
      compareFrom: '2026-11-01',
      compareTo: '2026-11-30',
    });
    expect(json).toMatchObject({
      comparedWith: { from: '2026-11-01', to: '2026-11-30' },
      comparedCurrencies: [],
      change: [
        {
          currency: 'INR',
          yourShareBefore: '0',
          yourShareAfter: '500',
          yourShareChangePercent: null,
        },
      ],
    });
  });

  it('refuses a business id', async () => {
    const { client } = fakeSupabase({}, { [TRIP]: 'company' });
    const { isError, text } = await call(client, { from: '2026-12-01', groupId: TRIP });
    expect(isError).toBe(true);
    expect(text).toMatch(/business/i);
  });

  it('refuses a group it cannot see', async () => {
    const { client } = fakeSupabase({ groups: [] });
    const { isError, text } = await call(client, { from: '2026-12-01', groupId: FLAT });
    expect(isError).toBe(true);
    expect(text).toMatch(/list_groups/);
  });

  it('refuses half a comparison and reversed dates', async () => {
    const { client } = fakeSupabase({});
    expect((await call(client, { from: '2026-12-01', compareFrom: '2026-11-01' })).isError).toBe(
      true,
    );
    expect((await call(client, { from: '2026-12-31', to: '2026-12-01' })).isError).toBe(true);
    expect((await call(client, { from: '2026-13-45' })).isError).toBe(true);
  });
});

describe('personal finance stays off the connector', () => {
  it('the spending tool never reads the private Me ledger', () => {
    const source = readFileSync(fileURLToPath(new URL('./spending.ts', import.meta.url)), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/personal_records/);
  });
});
