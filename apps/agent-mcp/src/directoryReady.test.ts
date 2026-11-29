/**
 * What the two assistant directories check, and what makes a stranger's assistant safe to let in:
 * titles + annotations on every tool, retry-safe writes, a per-connection limit, view-only connections.
 * (Per-currency caps are database behaviour: packages/db/test/agent-caps-currency.test.ts.)
 */

import { randomUUID } from 'node:crypto';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { keyedUuid } from './idempotency';
import { checkAgentSession, refusalResponse } from './session';
import { buildWavesServer } from './tools';

type Call = { fn: string; args: Record<string, unknown> };

function rpcRecorder(calls: Call[]): SupabaseClient {
  const rows = { data: [{ default_currency: 'INR', type: 'other' }], error: null };
  const query: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => resolve(rows),
    single: async () => ({ data: rows.data[0], error: null }),
    maybeSingle: async () => ({ data: rows.data[0], error: null }),
  };
  for (const m of ['select', 'eq', 'neq', 'is', 'in', 'order', 'limit']) query[m] = () => query;
  return {
    from: () => query,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return { data: randomUUID(), error: null };
    },
  } as unknown as SupabaseClient;
}

async function connect(supabase: SupabaseClient, readOnly: boolean) {
  const server = buildWavesServer(supabase, randomUUID(), readOnly);
  const [c, s] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(s), client.connect(c)]);
  return client;
}

describe('titles and annotations', () => {
  it('every tool has a title and explicit hints', async () => {
    const { tools } = await (await connect(rpcRecorder([]), false)).listTools();
    expect(tools.length).toBe(30);
    for (const t of tools) {
      expect(t.title?.trim(), `${t.name} title`).toBeTruthy();
      const a = t.annotations;
      expect(a?.title, `${t.name} annotations.title`).toBeTruthy();
      for (const hint of [
        'readOnlyHint',
        'destructiveHint',
        'idempotentHint',
        'openWorldHint',
      ] as const) {
        expect(typeof a?.[hint], `${t.name}.${hint}`).toBe('boolean');
      }
      expect(a?.openWorldHint, `${t.name} stays inside the account`).toBe(false);
      if (a?.readOnlyHint) expect(a.destructiveHint, `${t.name}`).toBe(false);
    }
  });

  it('marks delete, edit and settlement destructive, and adds non-destructive', async () => {
    const { tools } = await (await connect(rpcRecorder([]), false)).listTools();
    const by = Object.fromEntries(tools.map((t) => [t.name, t.annotations!]));
    for (const n of ['delete_expense', 'edit_expense', 'record_settlement']) {
      expect(by[n]!.destructiveHint).toBe(true);
    }
    for (const n of ['add_expense', 'create_group', 'add_people']) {
      expect(by[n]!.readOnlyHint).toBe(false);
      expect(by[n]!.destructiveHint).toBe(false);
    }
    expect(by.delete_expense!.idempotentHint).toBe(true);
  });
});

describe('view-only connection', () => {
  it('offers only read tools and refuses a write by name', async () => {
    const calls: Call[] = [];
    const client = await connect(rpcRecorder(calls), true);
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.map((t) => t.name)).not.toContain('confirm_expense');
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);

    const result = await client
      .callTool({ name: 'create_group', arguments: { name: 'x' } })
      .catch((e) => e);
    expect(result instanceof Error || (result as { isError?: boolean }).isError).toBeTruthy();
    expect(calls.filter((c) => c.fn === 'waves_create_group')).toHaveLength(0);
  });
});

describe('retry-safe writes', () => {
  it('derives the same ids from the same key, and different ones otherwise', () => {
    const me = randomUUID();
    expect(keyedUuid(me, 'add_expense', 'key-12345678')).toBe(
      keyedUuid(me, 'add_expense', 'key-12345678'),
    );
    expect(keyedUuid(me, 'add_expense', 'key-12345678')).not.toBe(
      keyedUuid(me, 'add_expense', 'key-87654321'),
    );
    expect(keyedUuid(me, 'add_expense', 'key-12345678')).not.toBe(
      keyedUuid(randomUUID(), 'add_expense', 'key-12345678'),
    );
    expect(keyedUuid(me, 'add_expense', undefined)).not.toBe(
      keyedUuid(me, 'add_expense', undefined),
    );
    expect(keyedUuid(me, 'x', 'key-12345678')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('a retried create_group and record_settlement send the same ids', async () => {
    const calls: Call[] = [];
    const client = await connect(rpcRecorder(calls), false);
    const group = randomUUID();
    const settle = {
      groupId: group,
      fromMemberId: randomUUID(),
      toMemberId: randomUUID(),
      amount: '500',
      idempotencyKey: 'retry-key-1',
    };
    for (let i = 0; i < 2; i++) {
      await client.callTool({
        name: 'create_group',
        arguments: { name: 'Trip', idempotencyKey: 'retry-key-1' },
      });
      await client.callTool({ name: 'record_settlement', arguments: settle });
    }
    const groups = calls.filter((c) => c.fn === 'waves_create_group').map((c) => c.args.p_group_id);
    const settles = calls
      .filter((c) => c.fn === 'waves_record_settlement')
      .map((c) => c.args.p_client_mutation_id);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toBe(groups[1]);
    expect(settles).toHaveLength(2);
    expect(settles[0]).toBe(settles[1]);

    await client.callTool({
      name: 'record_settlement',
      arguments: { ...settle, idempotencyKey: undefined },
    });
    const last = calls.filter((c) => c.fn === 'waves_record_settlement').at(-1)!.args
      .p_client_mutation_id;
    expect(last).not.toBe(settles[0]);
  });
});

describe('per-connection request limit', () => {
  const rpc = (data: unknown, error: { message: string } | null = null) =>
    ({ rpc: async () => ({ data, error }) }) as unknown as SupabaseClient;

  it('lets a request through and carries the view-only flag', async () => {
    expect(await checkAgentSession(rpc({ allowed: true, readOnly: true, retryAfter: 0 }))).toEqual({
      ok: true,
      readOnly: true,
    });
    expect(await checkAgentSession(rpc({ allowed: true, readOnly: false }))).toEqual({
      ok: true,
      readOnly: false,
    });
  });

  it('answers a request over the limit with 429, Retry-After and a clear message', async () => {
    const session = await checkAgentSession(rpc({ allowed: false, retryAfter: 17 }));
    expect(session.ok).toBe(false);
    if (session.ok) return;
    const res = refusalResponse(session);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('17');
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain('17 seconds');
  });

  it('fails closed when the limit cannot be checked', async () => {
    const session = await checkAgentSession(rpc(null, { message: 'down' }));
    expect(session).toMatchObject({ ok: false, status: 503 });
  });
});
