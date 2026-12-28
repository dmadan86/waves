import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect } from './helpers';

/**
 * What the `business-*` edge functions rely on in the database: the names they call exist on the side they are sent
 * to, nothing they reach leads to a personal table, and files, mail and deletion stay on their own side.
 */

const FUNCTIONS = new URL('../../../supabase/functions/', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, FUNCTIONS), 'utf8');
const listed = (name: string) =>
  [
    ...new RegExp(`${name}[^=]*= new Set\\(\\[([^\\]]*)\\]`)
      .exec(source('_shared/business.ts'))![1]!
      .matchAll(/'([^']+)'/g),
  ].map((match) => match[1]!);
const SHARED_TABLES = listed('SHARED_TABLES');
const SHARED_RPCS = listed('SHARED_RPCS');

/**
 * Account infrastructure that shared functions reach on the way. Not personal records: the plan and its monthly
 * allowance (a bill scan counts against the person's own), blocked mail addresses, the store reviewers' accounts,
 * how an assistant may connect, and the request counters.
 */
const ACCOUNT = new Set([
  ...SHARED_TABLES,
  'profiles',
  'ad_rewards',
  'agent_client_modes',
  'ai_usage',
  'email_suppressions',
  'pro_trial_settings',
  'pro_trials',
  'public_demo_accounts',
  'rate_limit_hits',
  'rate_limit_rules',
  'rate_limit_settings',
  'subscriptions',
  'usage_carryover',
  'usage_restore_marks',
  'person_lookups',
  'voice_agent_allowlist',
  'voice_agent_usage',
  'voice_stream_reservations',
]);

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});
beforeEach(async () => {
  await db.query('BEGIN');
});
afterEach(async () => {
  await db.query('ROLLBACK');
});

const one = async <T>(sql: string, args: unknown[] = []) =>
  (await db.query(sql, args)).rows[0] as T;

async function company() {
  const [owner, group, member] = [randomUUID(), randomUUID(), randomUUID()];
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Owner','INR')",
    [owner],
  );
  await db.query("INSERT INTO business.groups(id,name,type) VALUES($1,'Ganesh','company')", [
    group,
  ]);
  await db.query(
    "INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')",
    [member, group, owner],
  );
  return { owner, group, member };
}

describe('what the functions call', () => {
  it('shared functions exist in public only', async () => {
    const { rows } = await db.query<{ name: string; schemas: string }>(
      `SELECT proname AS name, string_agg(DISTINCT pronamespace::regnamespace::text, ',') AS schemas
         FROM pg_proc WHERE proname = ANY($1) AND pronamespace::regnamespace::text IN ('public','business')
        GROUP BY 1`,
      [SHARED_RPCS],
    );
    expect(rows.map((row) => row.name).sort()).toEqual([...SHARED_RPCS].sort());
    expect(rows.filter((row) => row.schemas !== 'public')).toEqual([]);
  });

  it('every other database function they name exists in business', async () => {
    // sync and receipt-parse also name personal ones, which the business side refuses before calling.
    const files = [
      'export-data/handler.ts',
      'invite-mint/handler.ts',
      'market/handler.ts',
      'notify-fanout/handler.ts',
      'r2-sign/handler.ts',
      'r2-sign/companyFile.ts',
      'storage-recount/handler.ts',
      'two-step-authenticator/handler.ts',
      'two-step-trust/handler.ts',
      '_shared/twoStep.ts',
      '_shared/rateLimit.ts',
    ];
    const named = new Set(
      files.flatMap((f) => [...source(f).matchAll(/\.rpc\(\s*'(\w+)'/g)].map((m) => m[1]!)),
    );
    for (const m of source('sync/handler.ts').matchAll(/'(waves_company_\w+)'/g)) named.add(m[1]!);
    for (const m of source('revenuecat-webhook/handler.ts').matchAll(/'(waves_company_\w+)'/g))
      named.add(m[1]!);
    const { rows } = await db.query<{ name: string }>(
      "SELECT proname AS name FROM pg_proc WHERE pronamespace='business'::regnamespace",
    );
    const present = new Set([...rows.map((row) => row.name), ...SHARED_RPCS]);
    expect([...named].filter((name) => !present.has(name)).sort()).toEqual([]);
    expect(named.size).toBeGreaterThan(60);
  });

  it('nothing in business leads to a personal table, through any chain of calls or trigger', async () => {
    const functions = await db.query<{ name: string; body: string }>(
      `SELECT pronamespace::regnamespace::text||'.'||proname AS name, coalesce(prosrc,'') AS body
         FROM pg_proc WHERE pronamespace IN ('public'::regnamespace,'business'::regnamespace)`,
    );
    const tables = new Set(
      (
        await db.query<{ t: string }>("SELECT tablename t FROM pg_tables WHERE schemaname='public'")
      ).rows.map((row) => row.t),
    );
    const mentions = new Map<string, Set<string>>();
    for (const { name, body } of functions.rows) {
      const found = [...body.replace(/--.*/g, '').matchAll(/\b(?:public|business)\.\w+/g)];
      mentions.set(name, new Set([...(mentions.get(name) ?? []), ...found.map((m) => m[0])]));
    }
    const triggers = await db.query<{ name: string }>(
      `SELECT p.pronamespace::regnamespace::text||'.'||p.proname AS name
         FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_proc p ON p.oid=t.tgfoid
        WHERE c.relnamespace='business'::regnamespace AND NOT t.tgisinternal`,
    );
    const start = [
      ...functions.rows.map((row) => row.name).filter((name) => name.startsWith('business.')),
      ...triggers.rows.map((row) => row.name),
      ...SHARED_RPCS.map((name) => `public.${name}`),
    ];
    const from = new Map<string, string>(start.map((name) => [name, name]));
    const queue = [...from.keys()];
    const bad: string[] = [];
    for (let name = queue.pop(); name; name = queue.pop()) {
      for (const next of mentions.get(name) ?? []) {
        const table = next.startsWith('public.') ? next.slice(7) : '';
        if (tables.has(table) && !mentions.has(next)) {
          if (!ACCOUNT.has(table)) bad.push(`${from.get(name)} .. ${name} -> ${table}`);
        } else if (!from.has(next)) {
          from.set(next, from.get(name)!);
          queue.push(next);
        }
      }
    }
    expect([...new Set(bad)].sort()).toEqual([]);
    expect(from.size).toBeGreaterThan(300);
  });
});

describe('files', () => {
  it('a deleted business file waits in the business queue only', async () => {
    const { owner, group } = await company();
    const path = `${group}/bill.webp`;
    await db.query(
      `INSERT INTO business.storage_objects(logical_bucket,path,owner_profile_id,group_id,bytes,counted)
       VALUES('group-photos',$1,$2,$3,9,false)`,
      [path, owner, group],
    );
    await db.query('DELETE FROM business.storage_objects WHERE path=$1', [path]);
    expect(
      (await db.query('SELECT path FROM business.waves_storage_orphans(1000)')).rows,
    ).toContainEqual({ path });
    expect(
      (await db.query('SELECT 1 FROM public.storage_orphans WHERE path=$1', [path])).rowCount,
    ).toBe(0);
    await db.query("SELECT business.waves_storage_orphan_clear('group-photos',$1)", [path]);
    expect(
      (await db.query('SELECT 1 FROM business.storage_orphans WHERE path=$1', [path])).rowCount,
    ).toBe(0);
  });

  it('evidence stays queued until a late upload can no longer arrive', async () => {
    await db.query(
      "INSERT INTO business.storage_orphans(logical_bucket,path) VALUES('company-entry-images','late')",
    );
    const { rows } = await db.query('SELECT path FROM business.waves_storage_orphans(1000)');
    expect(rows).not.toContainEqual({ path: 'late' });
  });

  it('only the server may touch the queues and the sync record', async () => {
    const { rows } = await db.query(
      `SELECT r, t FROM unnest(ARRAY['anon','authenticated']) r,
              unnest(ARRAY['storage_orphans','sync_mutations','sync_refusals']) t
        WHERE has_table_privilege(r, 'business.'||t, 'SELECT,INSERT,UPDATE,DELETE')`,
    );
    expect(rows).toEqual([]);
    const calls = await db.query(
      `SELECT proname FROM pg_proc WHERE pronamespace='business'::regnamespace
          AND proname IN ('waves_storage_orphans','waves_storage_orphan_clear')
          AND (has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE'))`,
    );
    expect(calls.rows).toEqual([]);
  });
});

describe('notifications and mail', () => {
  it('a new notification wakes the business sender', async () => {
    const row = await one<{ body: string }>(
      `SELECT p.prosrc AS body FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
        WHERE t.tgrelid='business.notifications'::regclass AND t.tgname='waves_notify_fanout_on_insert'`,
    );
    expect(row.body).toContain("'/business-notify-fanout'");
  });

  it('a sent mail is recorded, and a bounce finds its business notification', async () => {
    const { owner } = await company();
    const id = randomUUID();
    await db.query(
      `INSERT INTO business.notifications(id,profile_id,kind,title,body)
       VALUES($1,$2,'x','t','b')`,
      [id, owner],
    );
    await db.query('SELECT business.waves_finish_email($1)', [
      JSON.stringify([{ id, status: 'sent', resend_email_id: `re-${id}`, template: 'x' }]),
    ]);
    await db.query("SELECT business.waves_record_email_event($1,'bounced','a@b.test','{}')", [
      `re-${id}`,
    ]);
    expect(
      await one('SELECT email_status::text s FROM business.notifications WHERE id=$1', [id]),
    ).toEqual({ s: 'bounced' });
  });
});

it('joining a business gives no personal referral', async () => {
  const { owner, group } = await company();
  const [guest, invite] = [randomUUID(), randomUUID()];
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'New','INR') ON CONFLICT DO NOTHING",
    [guest],
  );
  await db.query(
    `INSERT INTO business.invites(id,group_id,created_by,token_hash,expires_at)
     VALUES($1,$2,$3,$4,now()+interval '1 day')`,
    [invite, group, owner, randomUUID()],
  );
  const joined = await one<{ r: { ok: boolean } }>(
    'SELECT business.waves_join_via_invite($1,$2) AS r',
    [invite, guest],
  );
  expect(joined.r.ok).toBe(true);
  expect(
    (await db.query('SELECT 1 FROM public.referrals WHERE referee_id=$1', [guest])).rowCount,
  ).toBe(0);
});

it('the delete-account preview names the businesses that would refuse it', async () => {
  const { owner, group } = await company();
  const [worker, trip] = [randomUUID(), randomUUID()];
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Worker','INR')",
    [worker],
  );
  // A personal group must not be counted.
  await db.query("INSERT INTO public.groups(id,name,type) VALUES($1,'Goa','trip')", [trip]);
  await db.query(
    "INSERT INTO public.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')",
    [randomUUID(), trip, owner],
  );
  const preview = async (who: string) => {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: who, role: 'authenticated' }),
    ]);
    return one('SELECT * FROM business.waves_my_erasure_preview()');
  };
  expect(await preview(owner)).toEqual({
    businesses_count: '1',
    owned_count: '1',
    must_hand_over: [],
  });
  await db.query("SELECT set_config('request.jwt.claims','',true)");
  await db.query(
    "INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'member')",
    [randomUUID(), group, worker],
  );
  expect(await preview(owner)).toMatchObject({ must_hand_over: [group] });
  expect(await preview(worker)).toEqual({
    businesses_count: '1',
    owned_count: '0',
    must_hand_over: [],
  });
});

it('the server can read staff names', async () => {
  const { owner } = await company();
  await db.query('SET LOCAL ROLE service_role');
  expect(await one('SELECT display_name FROM business.profiles WHERE id=$1', [owner])).toEqual({
    display_name: 'Owner',
  });
});

it('purging a deleted business leaves nothing behind', async () => {
  const { owner, group } = await company();
  await db.query(
    'INSERT INTO business.sync_mutations(client_mutation_id,profile_id,group_id,kind) VALUES($1,$2,$3,$4)',
    [randomUUID(), owner, group, 'company_work.set'],
  );
  await db.query(
    "INSERT INTO business.sync_refusals(profile_id,group_id,kind,code) VALUES($1,$2,'x','y')",
    [owner, group],
  );
  await db.query("UPDATE business.groups SET deleted_at=now()-interval '400 days' WHERE id=$1", [
    group,
  ]);
  await db.query('SELECT business.waves_purge_deleted_groups()');
  const left = await db.query(
    `SELECT 'group' FROM business.groups WHERE id=$1 UNION ALL
     SELECT 'mutation' FROM business.sync_mutations WHERE group_id=$1 UNION ALL
     SELECT 'refusal' FROM business.sync_refusals WHERE group_id=$1`,
    [group],
  );
  expect(left.rows).toEqual([]);
});

it('one account deletion covers both apps and refuses the only owner of a business', async () => {
  const { owner, group } = await company();
  const [worker, staff, trip] = [randomUUID(), randomUUID(), randomUUID()];
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Worker','INR')",
    [worker],
  );
  await db.query(
    "INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'member')",
    [staff, group, worker],
  );
  await db.query("INSERT INTO public.groups(id,name,type) VALUES($1,'Goa','trip')", [trip]);
  await db.query(
    "INSERT INTO public.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')",
    [randomUUID(), trip, worker],
  );
  const erase = async (who: string) => {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: who, role: 'authenticated' }),
    ]);
    await db.query('SELECT public.waves_delete_my_account(NULL)');
  };
  await erase(worker);
  expect(await one('SELECT profile_id FROM business.group_members WHERE id=$1', [staff])).toEqual({
    profile_id: null,
  });
  expect(
    (await db.query('SELECT 1 FROM public.group_members WHERE profile_id=$1', [worker])).rowCount,
  ).toBe(0);
  expect((await db.query('SELECT 1 FROM public.profiles WHERE id=$1', [worker])).rowCount).toBe(0);

  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Two','INR')",
    [worker],
  );
  await db.query(
    "INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'member')",
    [randomUUID(), group, worker],
  );
  await expect(erase(owner)).rejects.toThrow(new RegExp(`LAST_OWNER_COMPANY: ?${group}`));
});
