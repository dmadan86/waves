import { randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';

import { connect } from './helpers';

/**
 * Waves Business lives in its own schema. These tests fail if business code ever
 * reads or writes a personal table, or if a business shows up in personal Waves.
 */

// Account-level tables both apps share. Adding one here is a decision, not a fix.
const SHARED = new Set([
  'api_authorization_codes',
  'api_tokens',
  'app_config',
  'device_sessions',
  'email_events',
  'feature_flags',
  'group_mutes',
  'profiles',
  'push_tokens',
  'revenuecat_events',
  'two_step_device_requests',
  'two_step_lockouts',
  'two_step_secrets',
  'two_step_sessions',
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

async function person(name: string): Promise<string> {
  const id = randomUUID();
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,$2,'INR')",
    [id, name],
  );
  return id;
}

async function member(groupId: string, profileId: string, role: string): Promise<string> {
  const id = randomUUID();
  await db.query(
    'INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)',
    [id, groupId, profileId, role],
  );
  return id;
}

async function as<T>(profileId: string, run: () => Promise<T>): Promise<T> {
  await db.query('SAVEPOINT who');
  await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  await db.query('SET LOCAL ROLE authenticated');
  try {
    return await run();
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT who');
  }
}

async function business() {
  const owner = await person('Owner');
  const worker = await person('Worker');
  const other = await person('Other worker');
  const id = randomUUID();
  await db.query("INSERT INTO business.groups(id,name,type) VALUES($1,'Ganesh','company')", [id]);
  await member(id, owner, 'admin');
  await member(id, worker, 'member');
  await member(id, other, 'member');
  return { id, owner, worker, other };
}

describe('the business schema stays apart from personal Waves', () => {
  it('no function, rule or link names a personal table', async () => {
    const { rows } = await db.query<{ owner: string; body: string }>(`
      SELECT proname AS owner, prosrc AS body FROM pg_proc
       WHERE pronamespace='business'::regnamespace
      UNION ALL
      SELECT tablename||'.'||policyname, coalesce(qual,'')||' '||coalesce(with_check,'')
        FROM pg_policies WHERE schemaname='business'`);
    expect(rows.length).toBeGreaterThan(300);
    const tables = new Set(
      (
        await db.query<{ t: string }>(
          "SELECT tablename AS t FROM pg_tables WHERE schemaname='public'",
        )
      ).rows.map((row) => row.t),
    );
    const bad = rows.flatMap(({ owner, body }) =>
      [...body.replace(/--.*/g, '').matchAll(/\bpublic\.(\w+)/g)]
        .map((match) => match[1]!)
        .filter((name) => tables.has(name) && !SHARED.has(name))
        .map((name) => `${owner} -> ${name}`),
    );
    expect(bad).toEqual([]);

    const links = await db.query(`
      SELECT conname FROM pg_constraint
       WHERE contype='f' AND connamespace='business'::regnamespace
         AND confrelid<>'public.profiles'::regclass
         AND (SELECT relnamespace FROM pg_class WHERE oid=confrelid)<>'business'::regnamespace`);
    expect(links.rows).toEqual([]);
  });

  it('every function looks in business first, and every table has access rules', async () => {
    const paths = await db.query(`
      SELECT proname FROM pg_proc WHERE pronamespace='business'::regnamespace
         AND NOT coalesce(proconfig,'{}') @> ARRAY['search_path=business, public, pg_temp']`);
    expect(paths.rows).toEqual([]);
    const open = await db.query(`
      SELECT relname FROM pg_class WHERE relnamespace='business'::regnamespace
         AND ((relkind='r' AND NOT relrowsecurity)
              OR (relkind IN ('r','v') AND has_table_privilege('anon',oid,'SELECT')))`);
    expect(open.rows).toEqual([]);
  });

  it('holds businesses only', async () => {
    await expect(
      db.query("INSERT INTO business.groups(id,name,type) VALUES($1,'Goa','trip')", [randomUUID()]),
    ).rejects.toThrow(/groups_business_only/);
  });

  it('a business never appears in personal Waves', async () => {
    const b = await business();
    await as(b.owner, async () => {
      expect((await db.query('SELECT id FROM business.groups')).rows).toEqual([{ id: b.id }]);
      expect((await db.query('SELECT id FROM public.groups')).rows).toEqual([]);
    });
    const spilled = await db.query(
      'SELECT 1 FROM public.groups WHERE id=$1 UNION ALL SELECT 1 FROM public.group_members WHERE group_id=$1 UNION ALL SELECT 1 FROM public.activity_log WHERE group_id=$1',
      [b.id],
    );
    expect(spilled.rowCount).toBe(0);
  });

  it('shows names by the staff rules, without private columns', async () => {
    const b = await business();
    const names = (who: string) =>
      as(who, async () =>
        (
          await db.query<{ display_name: string }>(
            'SELECT display_name FROM business.profiles ORDER BY 1',
          )
        ).rows.map((row) => row.display_name),
      );
    expect(await names(b.owner)).toEqual(['Other worker', 'Owner', 'Worker']);
    expect(await names(b.worker)).not.toContain('Other worker');
    expect(await names(await person('Stranger'))).toEqual(['Stranger']);
    const columns = await db.query<{ c: string }>(
      "SELECT column_name AS c FROM information_schema.columns WHERE table_schema='business' AND table_name='profiles'",
    );
    for (const hidden of ['address', 'notification_prefs', 'ui_prefs'])
      expect(columns.rows.map((row) => row.c)).not.toContain(hidden);
    await expect(
      as(b.owner, () => db.query("UPDATE business.profiles SET display_name='x'")),
    ).rejects.toThrow(/permission denied/);
  });

  it('deleting an account keeps the business record and drops the person', async () => {
    const b = await business();
    await db.query('DELETE FROM public.profiles WHERE id=$1', [b.worker]);
    const left = await db.query(
      "SELECT profile_id FROM business.group_members WHERE group_id=$1 AND ghost_name='Former member'",
      [b.id],
    );
    expect(left.rows).toEqual([{ profile_id: null }]);
  });
});
