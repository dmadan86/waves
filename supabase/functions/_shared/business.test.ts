/**
 * Waves Business runs the personal handlers on its own schema. These tests fail if a `business-*` function can reach
 * a personal table, if a personal function starts asking for business data, or if a personal command gets through.
 */

import { readdirSync, readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('./test/realSupabase.ts'));

import { AwsClient } from 'npm:aws4fetch@1';

import { clientsFor } from './auth.ts';
import { SHARED_RPCS, SHARED_TABLES } from './business.ts';
import {
  edgeBackend,
  invoke,
  PEOPLE,
  SERVICE_KEY,
  sessionFor,
  testUuid,
  type FakeSupabase,
} from './test/backend.ts';
import { lastServeHandler, type DenoServeHandler } from './test/setup.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
// `business-ota` reads files and has no database client at all; its own tests cover it.
const names = readdirSync(new URL('../', import.meta.url)).filter(
  (n) => n.startsWith('business-') && n !== 'business-ota',
);

const handlers: Record<string, DenoServeHandler> = {};
for (const name of [...names, ...names.map((n) => n.slice('business-'.length))]) {
  await import(`../${name}/index.ts`);
  handlers[name] = lastServeHandler();
}

const ME = PEOPLE.fatima;
const COMPANY = testUuid(0xb1, 1);
const cron = { Authorization: `Bearer ${SERVICE_KEY}` };

let backend: FakeSupabase;
let r2: string[];
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  backend = edgeBackend();
  for (const name of ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'])
    vi.stubEnv(name, name.toLowerCase());
  r2 = [];
  vi.spyOn(AwsClient.prototype, 'fetch').mockImplementation((url: string, init?: unknown) => {
    r2.push(`${(init as RequestInit).method} ${new URL(url).pathname}`);
    return Promise.resolve(new Response(null, { status: 200, headers: { 'content-length': '9' } }));
  });
  vi.spyOn(AwsClient.prototype, 'sign').mockImplementation((url: unknown) =>
    Promise.resolve({ url: String(url) } as never),
  );
  const userOf = backend.userOf;
  backend.userOf = (token) => (token.startsWith('x.') ? { id: ME.id } : userOf(token));
  backend.rpcs.waves_invite_attempt = () => ({ data: { allowed: true } });
  backend.tables.group_members = [
    { id: testUuid(0xb2, 1), group_id: COMPANY, profile_id: ME.id, role: 'admin', left_at: null },
  ];
  const row = { id: COMPANY, name: 'Ganesh', type: 'company', updated_seq: 1 };
  backend.tables.groups = [{ ...row, company_default_daily_rate_minor: '55555' }];
  // What the database view answers for somebody the default wage does not apply to.
  backend.tables.groups_for_me = [{ ...row, company_default_daily_rate_minor: null }];
  backend.rpcs.waves_two_step_status = () => ({ data: { sessionVerified: true } });
  backend.rpcs.waves_my_member_id = () => ({ data: testUuid(0xb2, 1) });
  backend.rpcs.waves_storage_expire_pending = () => ({ data: 0 });
  backend.rpcs.waves_company_expire_unattached = () => ({ data: 0 });
  backend.rpcs.waves_import_report_orphans = () => ({ data: [] });
  backend.rpcs.waves_storage_orphans = () => ({
    data: [{ logical_bucket: 'company-entry-images', path: `${COMPANY}/a.webp` }],
  });
  for (const name of [
    'waves_storage_orphan_clear',
    'waves_storage_recount',
    'waves_company_file_expire_unattached',
    'waves_import_report_orphan_clear',
    'waves_import_reports_expire',
  ])
    backend.rpcs[name] = () => ({ data: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let sequence = 0;
const mutation = (kind: string, payload: Record<string, unknown> = {}, groupId = COMPANY) => ({
  clientMutationId: testUuid(0xb0, (sequence += 1)),
  kind,
  groupId,
  clientCreatedAt: '2026-11-02T09:00:00.000Z',
  payload,
});

/** Data requests that left the schema they belong to. Empty is the only right answer. */
const strays = () =>
  backend.calls
    .filter((call) => call.kind === 'table' || call.kind === 'rpc')
    .filter((call) => {
      const shared = (call.kind === 'table' ? SHARED_TABLES : SHARED_RPCS).has(call.name);
      return call.schema !== (shared ? 'public' : 'business');
    })
    .map((call) => `${call.schema}.${call.name}`);

/** A token shaped like Supabase's, which the two-step functions read the session from. */
const session = {
  Authorization: `Bearer x.${btoa(JSON.stringify({ session_id: testUuid(0xb3, 1) }))}.x`,
};

/** These only reach account data in this request; their business calls are checked against the real database. */
const ACCOUNT_ONLY = new Set(['receipt-parse', 'two-step-authenticator', 'two-step-trust']);

/** One request per function that gets past its checks and on to the database. */
const REQUESTS: Record<string, Parameters<typeof invoke>[1]> = {
  sync: {
    as: ME,
    body: {
      mutations: [mutation('company_work.set', { id: testUuid(1, 1), title: 'Tiles' })],
      cursors: { [COMPANY]: 0 },
    },
  },
  'export-data': { as: ME, body: { groupId: COMPANY, format: 'json' } },
  'invite-mint': { as: ME, body: { groupId: COMPANY } },
  'invite-accept': { as: ME, body: { token: 'a'.repeat(43), preview: true } },
  market: { as: ME, body: { action: 'status', groupId: COMPANY } },
  'notify-fanout': { headers: cron, body: {} },
  'r2-sign': {
    as: ME,
    body: { action: 'get', bucket: 'group-photos', path: `${COMPANY}/photo.webp` },
  },
  'receipt-parse': { as: ME, body: { rawText: 'Cement 400', currency: 'INR' } },
  'revenuecat-webhook': {
    headers: { Authorization: 'x' },
    body: {
      event: {
        id: 'evt-1',
        type: 'INITIAL_PURCHASE',
        app_user_id: ME.id,
        product_id: 'waves_company_slot_monthly',
        entitlement_ids: ['company_slot'],
        event_timestamp_ms: 1_790_000_000_000,
        store: 'PLAY_STORE',
        environment: 'PRODUCTION',
        transaction_id: 'GPA.1',
      },
    },
  },
  'storage-recount': {
    headers: cron,
    body: { bucket: 'company-entry-images', path: `${COMPANY}/a.webp` },
  },
  'storage-sweep': { headers: cron, body: {} },
  'two-step-authenticator': { headers: session, body: { action: 'start' } },
  'voice-stream': { method: 'GET', headers: { upgrade: 'websocket' } },
  'two-step-trust': { headers: session, body: { deviceId: 'phone-1' } },
};

describe('the clients', () => {
  it('sends shared account names to public and everything else to business', async () => {
    const service = clientsFor('business').asService();
    for (const table of [...SHARED_TABLES, 'profiles', 'expenses', 'company_entries'])
      await service.from(table).select('*');
    for (const rpc of [...SHARED_RPCS, 'waves_company_tag_add']) await service.rpc(rpc, {});
    expect(strays()).toEqual([]);
    expect(backend.callsTo('expenses')[0]!.schema).toBe('business');
    expect(backend.callsTo('profiles')[0]!.schema).toBe('business');
    expect(backend.callsTo('device_sessions')[0]!.schema).toBe('public');
  });

  it('keeps the two apps apart when their requests run at the same time', async () => {
    const [personal, business] = [clientsFor('public'), clientsFor('business')];
    await Promise.all([
      business.asService().from('groups').select('id'),
      personal.asService().from('groups').select('id'),
      business.asService().from('groups').insert({ name: 'x' }),
    ]);
    expect(backend.callsTo('groups').map((c) => `${c.method} ${c.schema}`)).toEqual([
      'GET business',
      'GET public',
      'POST business',
    ]);
  });
});

describe('every business function', () => {
  it('has a request in this file', () => {
    expect(names.map((n) => n.slice('business-'.length)).sort()).toEqual(
      Object.keys(REQUESTS).sort(),
    );
  });

  it.each(names)('%s picks its schema in the entrypoint and nowhere else', (name) => {
    const source = read(`../${name}/index.ts`);
    expect(source.match(/clientsFor\('business'\)/g)).toHaveLength(1);
    expect(source).not.toMatch(/createClient|clientsFor\('public'\)|\.schema\(/);
  });

  it('only _shared/business.ts may switch the schema of a client', () => {
    const root = new URL('../', import.meta.url);
    const files = (readdirSync(root, { recursive: true }) as string[])
      .map((f) => f.replaceAll('\\', '/'))
      .filter((f) => f.endsWith('.ts') && !/\.test\.ts$|_shared\/test\//.test(f));
    const found = files.filter((f) =>
      /\.schema\('|db: \{ schema/.test(readFileSync(new URL(f, root), 'utf8')),
    );
    expect(found.sort()).toEqual(['_shared/auth.ts', '_shared/business.ts']);
  });

  it.each(Object.keys(REQUESTS))('business-%s never leaves the business schema', async (name) => {
    vi.stubEnv('REVENUECAT_WEBHOOK_SECRET', 'x');
    vi.stubEnv('OPENROUTER_API_KEY', 'x');
    vi.stubEnv('MARKET_API_URL', 'https://market.example.test');
    vi.stubEnv('MARKET_KEY', 'x');
    await invoke(handlers[`business-${name}`]!, REQUESTS[name]);
    expect(strays()).toEqual([]);
    // Not vacuous: the request got as far as the database.
    const used = new Set(
      backend.calls.filter((c) => c.kind === 'table' || c.kind === 'rpc').map((c) => c.schema),
    );
    // A socket cannot be opened here; what the relay reads is tested below, by its context.
    if (name === 'voice-stream') return;
    expect(used.has(ACCOUNT_ONLY.has(name) ? 'public' : 'business')).toBe(true);
  });

  it.each(Object.keys(REQUESTS))('%s stays on public', async (name) => {
    vi.stubEnv('REVENUECAT_WEBHOOK_SECRET', 'x');
    await invoke(handlers[name]!, REQUESTS[name]);
    expect(backend.calls.filter((call) => call.schema !== 'public')).toEqual([]);
  });

  it('business-sync takes nothing from a guest, however new; personal sync does', async () => {
    const guest = { id: ME.id, is_anonymous: true, created_at: new Date().toISOString() };
    backend.userOf = () => guest;
    const refused = await invoke(handlers['business-sync']!, REQUESTS.sync);
    expect(refused.status).toBe(200);
    expect(refused.body.outcomes).toMatchObject([{ status: 'rejected', code: 'ACCOUNT_REQUIRED' }]);
    expect(backend.callsTo('waves_company_work_set')).toEqual([]);

    const personal = await invoke(handlers.sync!, REQUESTS.sync);
    expect(personal.body.outcomes[0].code).not.toBe('ACCOUNT_REQUIRED');
  });

  it('ignores a schema named in the request', async () => {
    await invoke(handlers.sync!, {
      as: ME,
      body: { schema: 'business', app: 'business', cursors: {} },
      headers: { 'content-profile': 'business', 'accept-profile': 'business' },
    });
    expect(backend.calls.length).toBeGreaterThan(0);
    expect(backend.calls.filter((call) => call.schema !== 'public')).toEqual([]);
  });
});

describe('business-sync', () => {
  const sync = (mutations: unknown[]) =>
    invoke(handlers['business-sync']!, { as: ME, body: { mutations, cursors: {} } });

  it.each([
    'expense.create',
    'settlement.create',
    'capture.create',
    'personal.upsert',
    'group_recurring.create',
    'group_pin.set',
    'pack.install',
    'plan_item.create',
    'trip_photo.add',
    'made.up',
  ])('refuses %s and writes nothing', async (kind) => {
    const { body } = await sync([mutation(kind)]);
    expect(body.outcomes[0]).toMatchObject({ status: 'rejected', code: 'PERSONAL_ONLY' });
    const written = backend.calls.filter(
      (c) => c.kind === 'table' && c.method !== 'GET' && c.name !== 'sync_refusals',
    );
    expect(written).toEqual([]);
  });

  it('refuses a group that is not a business', async () => {
    const { body } = await sync([mutation('group.create', { name: 'Goa', type: 'trip' })]);
    expect(body.outcomes[0]).toMatchObject({ status: 'rejected', code: 'PERSONAL_ONLY' });
  });

  it('reads no personal table in the pull', async () => {
    const { status } = await sync([]);
    expect(status).toBe(200);
    const tables = new Set(backend.calls.filter((c) => c.kind === 'table').map((c) => c.name));
    expect([...tables].filter((t) => !t.startsWith('company_')).sort()).toEqual([
      'activity_log',
      'group_members',
      'group_mutes',
      'groups',
      'groups_for_me',
    ]);
  });

  it('sends the company row as the person may see it, on the same table name', async () => {
    const rowOf = async (name: string) => {
      const { body } = await invoke(handlers[name]!, {
        as: ME,
        body: { mutations: [], cursors: { [COMPANY]: 0 } },
      });
      return (body as { changes: { table: string; row: Record<string, unknown> }[] }).changes.find(
        (change) => change.table === 'groups',
      )?.row;
    };
    expect(await rowOf('business-sync')).toMatchObject({
      id: COMPANY,
      company_default_daily_rate_minor: null,
    });
    expect((await rowOf('sync'))?.company_default_daily_rate_minor).toBe('55555');
  });
});

describe('business files', () => {
  const sign = (body: Record<string, unknown>) =>
    invoke(handlers['business-r2-sign']!, { as: ME, body });

  it('are swept under their own prefix, and only from their own queue', async () => {
    await invoke(handlers['business-storage-sweep']!, { headers: cron, body: {} });
    expect(r2).toEqual([`DELETE /r2_bucket/business/company-entry-images/${COMPANY}/a.webp`]);
    expect(backend.callsTo('waves_import_report_orphans')).toEqual([]);

    r2.length = 0;
    await invoke(handlers['storage-sweep']!, { headers: cron, body: {} });
    expect(r2).toEqual([`DELETE /r2_bucket/company-entry-images/${COMPANY}/a.webp`]);
  });

  it('refuses personal kinds of file', async () => {
    const receipt = await sign({ action: 'get', bucket: 'receipts', path: `${COMPANY}/a.webp` });
    expect(receipt).toMatchObject({ status: 403, body: { code: 'PERSONAL_ONLY' } });
    const avatar = await sign({
      action: 'put',
      bucket: 'avatars',
      path: `${ME.id}/a.webp`,
      contentType: 'image/webp',
      bytes: 9,
    });
    expect(avatar).toMatchObject({ status: 403, body: { code: 'ACCOUNT_PHOTO' } });
  });
});

describe('business-revenuecat-webhook', () => {
  it('never applies a personal plan', async () => {
    vi.stubEnv('REVENUECAT_WEBHOOK_SECRET', 'x');
    const event = {
      id: 'evt-2',
      type: 'INITIAL_PURCHASE',
      app_user_id: ME.id,
      product_id: 'waves_pro_monthly',
      entitlement_ids: ['pro'],
      event_timestamp_ms: 1_790_000_000_000,
      expiration_at_ms: 1_792_600_000_000,
      store: 'PLAY_STORE',
      environment: 'PRODUCTION',
      transaction_id: 'GPA.2',
    };
    const { body } = await invoke(handlers['business-revenuecat-webhook']!, {
      headers: { Authorization: 'x' },
      body: { event },
    });
    expect(body).toEqual({ ok: true, outcome: 'not_business' });
    expect(backend.calls).toEqual([]);
  });
});

describe('invite links', () => {
  const open = (name: string) =>
    invoke(handlers[name]!, {
      body: { token: 'abc', mode: 'preview' },
      headers: { 'x-forwarded-for': 'forged, 203.0.113.7' },
    });
  const counted = () =>
    backend.calls
      .filter((c) => c.kind === 'rpc' && /rate_limit|invite_attempt/.test(c.name))
      .map((c) => [c.name, c.body]);

  it('the business one is counted by address and code, before the link is looked up', async () => {
    backend.rpcs.waves_invite_attempt = () => ({ data: { allowed: false, retryAfter: 90 } });
    const { status, body } = await open('business-invite-accept');
    expect({ status, code: body.code }).toEqual({ status: 429, code: 'RATE_LIMITED' });
    expect(counted()).toEqual([
      [
        'waves_invite_attempt',
        {
          p_subject: 'ip:203.0.113.7',
          p_token_hash: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
          p_limit: 600,
          p_miss_limit: 30,
          p_window_seconds: 3600,
        },
      ],
    ]);
    expect(backend.callsTo('invites')).toEqual([]);
  });

  it('is refused when it cannot be counted', async () => {
    backend.rpcs.waves_invite_attempt = () => ({ error: { message: 'down' } });
    const { status, body } = await open('business-invite-accept');
    expect({ status, code: body.code }).toEqual({ status: 503, code: 'RATE_LIMIT_UNAVAILABLE' });
  });

  it('the personal one keeps its own limit', async () => {
    await open('invite-accept');
    expect(counted()).toEqual([
      [
        'waves_rate_limit',
        {
          p_subject: 'ip:203.0.113.7',
          p_bucket: 'invite-accept',
          p_limit: 30,
          p_window_seconds: 3600,
        },
      ],
    ]);
  });
});

describe('business-receipt-parse', () => {
  it('refuses to keep a receipt', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'x');
    const { status, body } = await invoke(handlers['business-receipt-parse']!, {
      as: ME,
      body: { groupId: COMPANY, storagePath: `${COMPANY}/a.webp` },
    });
    expect({ status, code: body.code }).toEqual({ status: 403, code: 'PERSONAL_ONLY' });
  });
});

it('voice hints come from the business, not from personal groups', async () => {
  const { loadContext } = await import('../voice-agent/handler.ts');
  const caller = clientsFor('business').asCallerFromToken(sessionFor(ME));
  await loadContext(caller, ME.id, {
    schemaVersion: 1,
    locale: 'en',
    today: '2026-11-02',
    groupId: null,
  });
  expect(backend.callsTo('groups').map((c) => c.schema)).toEqual(['business']);
  expect(strays()).toEqual([]);
});

it('SHARED_TABLES is the list the database test allows', () => {
  const source = read('../../../packages/db/test/business-schema.test.ts');
  const block = /const SHARED = new Set\(\[([^\]]*)\]/.exec(source)![1]!;
  const allowed = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
  expect([...SHARED_TABLES, 'profiles'].sort()).toEqual(allowed.sort());
});
