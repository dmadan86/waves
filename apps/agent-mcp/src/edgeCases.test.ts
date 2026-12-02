/**
 * Agent-surface edge cases that no scenario covered: zero and negative amounts,
 * currencies, members who are not in the group, retry keys, oversized text,
 * non-Latin names, and the one thing an assistant must never be offered - a way
 * to mint credentials or erase an account (security audit 2026-11-29, H1/M1).
 */

import { randomUUID } from 'node:crypto';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { buildWavesServer } from './tools';

const ME = randomUUID();
const GROUP = randomUUID();
const MY_MEMBER = randomUUID();

function world(opts: { members?: string[]; edgeRefusal?: { code: string; message: string } } = {}) {
  const members = [
    { id: MY_MEMBER, profile_id: ME, ghost_name: null, profile: { display_name: 'Madan' } },
    ...(opts.members ?? []).map((n) => ({
      id: randomUUID(),
      profile_id: null,
      ghost_name: n,
      profile: null,
    })),
  ];
  const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
  const expenses: Record<string, unknown>[] = [];
  const table = (name: string) => {
    const rows = name === 'group_members' ? members : [];
    const q: Record<string, unknown> = {
      then: (r: (v: unknown) => unknown) => r({ data: rows, error: null }),
      maybeSingle: async () => ({ data: { default_currency: 'INR' }, error: null }),
      single: async () => ({ data: { default_currency: 'INR' }, error: null }),
    };
    for (const m of ['select', 'eq', 'neq', 'is', 'order', 'limit']) q[m] = () => q;
    return q;
  };
  const supabase = {
    from: table,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      if (fn === 'waves_my_member_id_for') return { data: MY_MEMBER, error: null };
      if (fn === 'waves_add_ghost_member') {
        const g = {
          id: randomUUID(),
          profile_id: null,
          ghost_name: String(args.p_name),
          profile: null,
        };
        members.push(g);
        return { data: g.id, error: null };
      }
      return { data: randomUUID(), error: null };
    },
    functions: {
      invoke: async (_fn: string, { body }: { body: Record<string, unknown> }) => {
        if (opts.edgeRefusal) {
          const error = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
            context: new Response(JSON.stringify(opts.edgeRefusal), { status: 409 }),
          });
          return { data: null, error };
        }
        expenses.push(body);
        return { data: { versionNo: 1 }, error: null };
      },
    },
    auth: { getUser: async () => ({ data: { user: { email: 'me@example.test' } } }) },
  } as unknown as SupabaseClient;

  async function open(readOnly = false, me = ME) {
    const server = buildWavesServer(supabase, me, readOnly);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(b), client.connect(a)]);
    return client;
  }
  const call = async (name: string, args: Record<string, unknown>, me = ME) => {
    const client = await open(false, me);
    const r = await client.callTool({ name, arguments: { groupId: GROUP, ...args } });
    await client.close();
    return { isError: Boolean(r.isError), text: (r.content as { text: string }[])[0]?.text ?? '' };
  };
  return { call, open, expenses, rpcs, members };
}

const base = { description: 'Dinner', people: ['Asha'] };
const ghosts = (w: ReturnType<typeof world>) =>
  w.rpcs.filter((x) => x.fn === 'waves_add_ghost_member');

describe('zero and negative amounts', () => {
  it.each(['0', '00', '-100', '-0', '', '1.5', '₹100'])(
    'add_expense refuses %j and writes nothing',
    async (amount) => {
      const w = world();
      const r = await w.call('add_expense', { ...base, amount });
      expect(r.isError).toBe(true);
      expect(w.expenses).toHaveLength(0);
      expect(ghosts(w)).toHaveLength(0);
    },
  );

  it('edit_expense refuses a zero amount', async () => {
    const w = world();
    const r = await w.call('edit_expense', {
      expenseId: randomUUID(),
      description: 'Dinner',
      amount: '0',
      paidBy: MY_MEMBER,
      participants: [MY_MEMBER],
      baseVersionNo: 1,
    });
    expect(r.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
  });

  it('add_expense_with_person refuses a zero amount', async () => {
    const w = world();
    const r = await w.call('add_expense_with_person', {
      person: 'Asha',
      description: 'Tea',
      amount: '0',
    });
    expect(r.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
  });

  it('record_settlement refuses a negative amount before any RPC', async () => {
    const w = world({ members: ['Asha'] });
    const r = await w.call('record_settlement', { from: 'Asha', to: 'me', amount: '-5' });
    expect(r.isError).toBe(true);
    expect(w.rpcs.some((x) => x.fn === 'waves_record_settlement')).toBe(false);
  });

  it('record_settlement refuses zero before any RPC', async () => {
    const w = world({ members: ['Asha'] });
    const r = await w.call('record_settlement', { from: 'Asha', to: 'me', amount: '0' });
    expect(r.isError).toBe(true);
    expect(w.rpcs.some((x) => x.fn === 'waves_record_settlement')).toBe(false);
  });
});

describe('currencies', () => {
  it('upper-cases a lower-case currency and keeps it when it differs from the group', async () => {
    const w = world();
    await w.call('add_expense', { ...base, amount: '3000', currency: 'usd' });
    expect(w.expenses[0]).toMatchObject({ currency: 'USD' });
  });

  it.each(['XYZ', 'US', 'INRR', '123', 'ZZZ'])('refuses the currency %j', async (currency) => {
    const w = world();
    const r = await w.call('add_expense', { ...base, amount: '100', currency });
    expect(r.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
  });

  it('refuses a made-up currency on a settlement', async () => {
    const w = world({ members: ['Asha'] });
    const r = await w.call('record_settlement', {
      from: 'Asha',
      to: 'me',
      amount: '100',
      currency: 'XYZ',
    });
    expect(r.isError).toBe(true);
    expect(w.rpcs.some((x) => x.fn === 'waves_record_settlement')).toBe(false);
  });
});

describe('members who are not in the group', () => {
  it('refuses participants that are not member ids', async () => {
    const w = world();
    const r = await w.call('add_expense', {
      description: 'Dinner',
      amount: '100',
      participants: ['Asha'],
    });
    expect(r.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
  });

  it('hands an unknown member id to the server and returns its refusal verbatim', async () => {
    const w = world({
      edgeRefusal: { code: 'UNKNOWN_MEMBER', message: 'Unknown member in split' },
    });
    const r = await w.call('add_expense', {
      description: 'Dinner',
      amount: '100',
      participants: [randomUUID()],
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('Unknown member in split');
  });

  it('sends an exact split keyed by a name to the server unchanged, for it to refuse', async () => {
    const w = world({ members: ['Asha'] });
    const r = await w.call('add_expense', {
      ...base,
      amount: '100',
      split: { kind: 'exact', amounts: { Asha: '100' } },
    });
    expect(r.isError).toBe(false);
    expect((w.expenses[0] as { splitParams: unknown }).splitParams).toEqual({
      kind: 'exact',
      amounts: { Asha: '100' },
    });
  });
});

describe('retry keys', () => {
  const key = 'retry-key-0001';

  it('the same key gives the same expense and mutation ids, so a retry cannot write twice', async () => {
    const w = world();
    await w.call('add_expense', { ...base, amount: '100', idempotencyKey: key });
    await w.call('add_expense', { ...base, amount: '100', idempotencyKey: key });
    const [a, b] = w.expenses as { expenseId: string; clientMutationId: string }[];
    expect(a!.expenseId).toBe(b!.expenseId);
    expect(a!.clientMutationId).toBe(b!.clientMutationId);
  });

  it('a different amount under the same key keeps the same ids, so the server can refuse it', async () => {
    const w = world();
    await w.call('add_expense', { ...base, amount: '100', idempotencyKey: key });
    await w.call('add_expense', { ...base, amount: '999', idempotencyKey: key });
    const [a, b] = w.expenses as { clientMutationId: string }[];
    expect(a!.clientMutationId).toBe(b!.clientMutationId);
  });

  it("surfaces the server's IDEMPOTENCY_KEY_REUSED refusal", async () => {
    const w = world({
      edgeRefusal: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'That retry key was already used' },
    });
    const r = await w.call('add_expense', { ...base, amount: '999', idempotencyKey: key });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('retry key');
  });

  it('two people using the same key never collide, and two tools never share one', async () => {
    const w = world();
    await w.call('add_expense', { ...base, amount: '100', idempotencyKey: key });
    await w.call('add_expense', { ...base, amount: '100', idempotencyKey: key }, randomUUID());
    await w.call('add_expense_with_person', {
      person: 'Asha',
      description: 'Tea',
      amount: '100',
      idempotencyKey: key,
    });
    const ids = (w.expenses as { expenseId: string }[]).map((e) => e.expenseId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(['short', 'x'.repeat(65)])('refuses a key of the wrong length (%#)', async (k) => {
    const w = world();
    const r = await w.call('add_expense', { ...base, amount: '100', idempotencyKey: k });
    expect(r.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
  });

  it('create_group with the same key asks for the same group id', async () => {
    const w = world();
    await w.call('create_group', { name: 'Goa', idempotencyKey: key });
    await w.call('create_group', { name: 'Goa', idempotencyKey: key });
    const ids = w.rpcs.filter((x) => x.fn === 'waves_create_group').map((x) => x.args.p_group_id);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).toBe(ids[1]);
  });
});

describe('an assistant can never mint credentials or erase anything', () => {
  it('offers no tool that creates tokens, registers apps, deletes a group or the account, or signs devices out', async () => {
    const w = world();
    const client = await w.open();
    const names = (await client.listTools()).tools.map((t) => t.name);
    await client.close();
    expect(names.length).toBeGreaterThan(20);
    expect(
      names.filter((n) =>
        /token|api_key|register|account|sign_out|erase|wipe|delete_group|remove_group/i.test(n),
      ),
    ).toEqual([]);
    // The only deletion on offer is one expense, by id.
    expect(names.filter((n) => /^delete/.test(n))).toEqual(['delete_expense']);
  });

  it.each([
    'waves_api_create_token',
    'waves_delete_my_account',
    'waves_delete_group',
    'waves_sign_out_other_devices',
  ])('cannot be talked into calling %s', async (name) => {
    const w = world();
    const client = await w.open();
    const r = await client
      .callTool({ name, arguments: {} })
      .catch(() => ({ isError: true }) as { isError: boolean });
    await client.close();
    expect(r.isError).toBe(true);
    expect(w.rpcs.some((x) => x.fn === name)).toBe(false);
  });

  it('a view-only connection is offered no write tool at all', async () => {
    const w = world();
    const client = await w.open(true);
    const tools = (await client.listTools()).tools;
    await client.close();
    expect(tools.filter((t) => t.annotations?.readOnlyHint !== true)).toEqual([]);
  });
});

describe('long text and non-Latin names', () => {
  it('refuses a description or note too long to be an expense', async () => {
    const w = world();
    const long = await w.call('add_expense', {
      ...base,
      amount: '100',
      description: 'a'.repeat(201),
    });
    const notes = await w.call('add_expense', { ...base, amount: '100', notes: 'n'.repeat(5001) });
    expect(long.isError).toBe(true);
    expect(notes.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
  });

  it('refuses an oversized description on edit and on a one-to-one expense', async () => {
    const w = world();
    const edit = await w.call('edit_expense', {
      expenseId: randomUUID(),
      description: 'a'.repeat(201),
      amount: '100',
      paidBy: MY_MEMBER,
      participants: [MY_MEMBER],
      baseVersionNo: 1,
    });
    const pair = await w.call('add_expense_with_person', {
      person: 'Asha',
      description: 'a'.repeat(201),
      amount: '100',
    });
    expect(edit.isError).toBe(true);
    expect(pair.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
  });

  it('refuses an oversized category, settlement note or person name before any write', async () => {
    const w = world();
    const category = await w.call('add_expense', {
      ...base,
      amount: '100',
      category: 'c'.repeat(61),
    });
    const note = await w.call('record_settlement', {
      from: 'me',
      to: 'me',
      amount: '100',
      note: 'n'.repeat(501),
    });
    const person = await w.call('add_people', { groupId: GROUP, names: ['p'.repeat(101)] });
    for (const r of [category, note, person]) expect(r.isError).toBe(true);
    expect(w.expenses).toHaveLength(0);
    expect(w.rpcs).toHaveLength(0);
  });

  it('accepts a 200-character description exactly', async () => {
    const w = world();
    const r = await w.call('add_expense', { ...base, amount: '100', description: 'a'.repeat(200) });
    expect(r.isError).toBe(false);
  });

  it('counts a description in characters, not bytes (Tamil and emoji)', async () => {
    const w = world();
    const r = await w.call('add_expense', {
      ...base,
      amount: '100',
      description: 'இரவு உணவு '.repeat(15),
    });
    expect(r.isError).toBe(false);
  });

  it.each(['आशा', 'أحمد', '李雷', 'அருண்', 'Zoë'])('adds %s as a person, once', async (name) => {
    const w = world();
    await w.call('add_expense', { description: 'Chai', amount: '100', people: [name] });
    const again = await w.call('add_expense', {
      description: 'Chai',
      amount: '100',
      people: [name],
    });
    expect(again.isError).toBe(false);
    expect(ghosts(w).map((x) => x.args.p_name)).toEqual([name]);
  });

  it('matches a name however it is cased, spaced or accented', async () => {
    const w = world({ members: ['Élise  Dupont'] });
    await w.call('add_expense', { description: 'Chai', amount: '100', people: ['elise dupont'] });
    expect(ghosts(w)).toHaveLength(0);
  });

  it('does not merge two different Devanagari names that differ only by a vowel sign', async () => {
    const w = world({ members: ['सीता'] });
    await w.call('add_expense', { description: 'Chai', amount: '100', people: ['सता'] });
    expect(ghosts(w).map((x) => x.args.p_name)).toEqual(['सता']);
  });
});
