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

  it('an unsubscribe, or the email switch, stops the next business mail', async () => {
    // The local database has no GoTrue; the address is looked up there.
    await db.query('CREATE SCHEMA IF NOT EXISTS auth');
    await db.query(
      'CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz)',
    );
    const added = async (stop?: (owner: string, address: string) => Promise<unknown>) => {
      const { owner, group } = await company();
      const address = `${owner}@b.test`;
      await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [
        owner,
        address,
      ]);
      await stop?.(owner, address);
      const id = randomUUID();
      await db.query(
        `INSERT INTO business.notifications(id,profile_id,group_id,kind,title,body,push_status)
         VALUES($1,$2,$3,'group_added','t','b','failed')`,
        [id, owner, group],
      );
      const { rows } = await db.query<{ id: string; address: string; group_name: string }>(
        'SELECT id, address, group_name FROM business.waves_claim_email_notifications(100)',
      );
      const { s } = await one<{ s: string }>(
        'SELECT email_status::text s FROM business.notifications WHERE id=$1',
        [id],
      );
      return { claimed: rows.filter((r) => r.id === id).length, status: s };
    };
    expect(await added()).toEqual({ claimed: 1, status: 'queued' });
    expect(
      await added((_owner, address) =>
        // What the shared email-unsubscribe function calls.
        db.query("SELECT public.waves_suppress_email($1,'unsubscribed','{}')", [address]),
      ),
    ).toEqual({ claimed: 0, status: 'suppressed' });
    expect(
      await added((owner) =>
        db.query(
          `UPDATE public.profiles SET notification_prefs = notification_prefs || '{"email":false}' WHERE id=$1`,
          [owner],
        ),
      ),
    ).toEqual({ claimed: 0, status: 'suppressed' });
  });

  it('no text written for the Business app sends people to Waves', async () => {
    const { rows } = await db.query<{ proname: string }>(
      `SELECT proname FROM pg_proc WHERE pronamespace='business'::regnamespace
          AND prosrc ~ '(Open|Update) Waves(?! Business)'`,
    );
    expect(rows).toEqual([]);
  });
});

describe('how an advance was paid', () => {
  it('is optional, one of the ways a payment has, and read back by the owner', async () => {
    const { owner, group } = await company();
    const vendor = randomUUID();
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: owner, role: 'authenticated' }),
    ]);
    await db.query('SELECT business.waves_company_vendor_set($1,$2,$3)', [
      group,
      vendor,
      JSON.stringify({ name: 'Cement Depot' }),
    ]);
    const add = async (kind: string, extra: object) => {
      const id = randomUUID();
      await db.query('SAVEPOINT s');
      try {
        await db.query(
          `SELECT business.waves_company_vendor_entry_create($1,$2,$3,$4,
             jsonb_build_object('amount','5000','occurredOn',current_date::text)||$5::jsonb)`,
          [group, id, vendor, kind, JSON.stringify(extra)],
        );
      } catch (error) {
        await db.query('ROLLBACK TO SAVEPOINT s');
        return (error as Error).message;
      }
      await db.query('SET LOCAL ROLE authenticated');
      const row = await one<{ method: string | null }>(
        'SELECT * FROM business.company_vendor_entries WHERE id=$1',
        [id],
      );
      await db.query('RESET ROLE');
      return row.method;
    };
    for (const method of ['upi', 'bank', 'cash', 'other'])
      expect(await add('advance', { method })).toBe(method);
    expect(await add('advance', {})).toBeNull();
    expect(await add('advance', { method: 'card' })).toBe('INVALID_DATA');
    // Still a payment's or nobody's.
    expect(await add('advance', { reference: 'UTR 1' })).toBe('INVALID_DATA');
    expect(await add('bill', { method: 'bank' })).toBe('INVALID_DATA');
  });
});

describe('vendor order notices', () => {
  async function shop(vendorHasLogin: boolean) {
    const { owner, group, member } = await company();
    const join = async (name: string, role: string) => {
      const [profile, id] = [randomUUID(), randomUUID()];
      await db.query(
        "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,$2,'INR')",
        [profile, name],
      );
      await db.query(
        'INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)',
        [id, group, profile, role],
      );
      return { profile, id };
    };
    const manager = await join('Ravi', 'manager');
    const login = vendorHasLogin ? await join('Sri', 'vendor') : null;
    const [vendor, order] = [randomUUID(), randomUUID()];
    await db.query(
      `INSERT INTO business.company_vendors(id,group_id,name,added_by,member_id)
       VALUES($1,$2,'Sri Steels',$3,$4)`,
      [vendor, group, manager.id, login?.id ?? null],
    );
    await db.query(
      `INSERT INTO business.company_vendor_orders(id,group_id,vendor_id,order_no,created_by)
       VALUES($1,$2,$3,1,$4)`,
      [order, group, vendor, member],
    );
    await db.query('DELETE FROM business.notifications WHERE group_id=$1', [group]);
    const set = async (who: string, to: string) => {
      await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: who, role: 'authenticated' }),
      ]);
      await db.query('SELECT business.waves_company_vendor_order_status($1,$2)', [order, to]);
      await db.query("SELECT set_config('request.jwt.claims','',true)");
    };
    const heard = async () =>
      (
        await db.query(
          `SELECT profile_id AS who, kind, title, payload->>'name' AS name
             FROM business.notifications WHERE group_id=$1 ORDER BY kind`,
          [group],
        )
      ).rows;
    return { owner, manager: manager.profile, login: login?.profile, set, heard };
  }

  it('names the manager who marked it received, not the vendor', async () => {
    const s = await shop(false);
    await s.set(s.manager, 'delivered');
    expect(await s.heard()).toEqual([
      {
        who: s.owner,
        kind: 'company_vendor_order_received',
        title: 'Ravi marked your order as received',
        name: 'Ravi',
      },
    ]);
  });

  it('says nothing to the person who marked it received', async () => {
    const s = await shop(false);
    await s.set(s.owner, 'delivered');
    expect(await s.heard()).toEqual([]);
  });

  it("still names the vendor for the vendor's own answers", async () => {
    const s = await shop(true);
    await s.set(s.login!, 'accepted');
    await s.set(s.login!, 'delivered');
    expect(await s.heard()).toEqual(
      ['accepted', 'delivered'].map((status) => ({
        who: s.owner,
        kind: `company_vendor_order_${status}`,
        title: 'Sri Steels updated your order',
        name: 'Sri Steels',
      })),
    );
  });

  it('the company updates switch covers the new kind', async () => {
    expect(
      await one(
        `SELECT business.waves_pref_key_for_kind('company_vendor_order_received') AS received,
                business.waves_pref_key_for_kind('company_vendor_order_delivered') AS delivered`,
      ),
    ).toEqual({ received: 'companyUpdates', delivered: 'companyUpdates' });
  });
});

describe('phones and mutes', () => {
  const token = () => `ExponentPushToken[${randomUUID()}]`;
  const signIn = async (who: string) => {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: who, role: 'authenticated' }),
    ]);
    await db.query('SET LOCAL ROLE authenticated');
  };
  const register = (schema: string, value: string, secret = 's'.repeat(32)) =>
    db.query(`SELECT ${schema}.waves_register_push_token($1,'android','Phone',$2)`, [
      value,
      secret,
    ]);
  const notify = async (schema: string, who: string, group: string | null = null) => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO ${schema}.notifications(id,profile_id,group_id,kind,title,body)
       VALUES($1,$2,$3,'x','t','b')`,
      [id, who, group],
    );
    return id;
  };
  const claimed = async (schema: string, id: string) =>
    (
      await one<{ tokens: string[] } | undefined>(
        `SELECT tokens FROM ${schema}.waves_claim_push_notifications(100000) WHERE id=$1`,
        [id],
      )
    )?.tokens;

  it('each app sends only to its own phones', async () => {
    const { owner } = await company();
    const [personal, business] = [token(), token()];
    await signIn(owner);
    await register('public', personal);
    await register('business', business);
    await db.query('RESET ROLE');
    const ids = {
      public: await notify('public', owner),
      business: await notify('business', owner),
    };
    expect(await claimed('public', ids.public)).toEqual([personal]);
    expect(await claimed('business', ids.business)).toEqual([business]);
  });

  it('someone with only the other app gets no push', async () => {
    const { owner } = await company();
    await signIn(owner);
    await register('public', token());
    await db.query('RESET ROLE');
    const id = await notify('business', owner);
    expect(await claimed('business', id)).toBeUndefined();
    expect(
      await one('SELECT push_status::text s FROM business.notifications WHERE id=$1', [id]),
    ).toEqual({ s: 'failed' });
  });

  it('dead phones and delivery checks stay on their own side', async () => {
    const { owner } = await company();
    // Never happens for real (a token belongs to one app); it is the strictest way to see which table is touched.
    const same = token();
    await signIn(owner);
    await register('public', same);
    await register('business', same);
    await db.query('RESET ROLE');
    const row = (schema: string) =>
      one<{ ticket: string | null; revoked: boolean }>(
        `SELECT last_ticket_id AS ticket, revoked_at IS NOT NULL AS revoked
           FROM ${schema}.push_tokens WHERE expo_push_token=$1`,
        [same],
      );
    await db.query('SELECT business.waves_record_push_tickets($1)', [
      JSON.stringify([{ token: same, ticket_id: `t-${same}` }]),
    ]);
    expect(await row('public')).toEqual({ ticket: null, revoked: false });
    await db.query(
      "UPDATE business.push_tokens SET last_ticket_at=now()-interval '1 hour' WHERE expo_push_token=$1",
      [same],
    );
    const due = (schema: string) =>
      db.query(`SELECT ticket_id FROM ${schema}.waves_claim_push_receipts(100000)`);
    expect((await due('public')).rows).not.toContainEqual({ ticket_id: `t-${same}` });
    expect((await due('business')).rows).toContainEqual({ ticket_id: `t-${same}` });
    await db.query('SELECT business.waves_clear_push_receipts($1)', [[`t-${same}`]]);
    expect((await row('business')).ticket).toBeNull();
    await db.query('SELECT business.waves_finish_push(p_revoke => $1)', [[same]]);
    expect((await row('business')).revoked).toBe(true);
    expect((await row('public')).revoked).toBe(false);
  });

  it('a phone follows who is signed in, is released on sign-out, and is hidden from others', async () => {
    const { owner } = await company();
    const other = (await company()).owner;
    const phone = token();
    await signIn(owner);
    await register('business', phone);
    await db.query('RESET ROLE');
    await signIn(other);
    expect((await db.query('SELECT 1 FROM business.push_tokens')).rowCount).toBe(0);
    // Without the phone's own secret the token cannot be taken over.
    await db.query('SAVEPOINT s');
    await expect(register('business', phone, 'x'.repeat(32))).rejects.toThrow(/DEVICE_MISMATCH/);
    await db.query('ROLLBACK TO SAVEPOINT s');
    await register('business', phone);
    const { rowCount } = await db.query(
      'UPDATE business.push_tokens SET revoked_at=now() WHERE expo_push_token=$1',
      [phone],
    );
    expect(rowCount).toBe(1);
    await db.query('RESET ROLE');
    expect(
      await one(
        'SELECT profile_id, revoked_at IS NOT NULL AS revoked FROM business.push_tokens WHERE expo_push_token=$1',
        [phone],
      ),
    ).toEqual({ profile_id: other, revoked: true });
  });

  it('a mute silences that business only, and writes nothing personal', async () => {
    const { owner, group } = await company();
    const quiet = async (id: string) =>
      db.query(
        'INSERT INTO business.group_mutes(id,owner_user_id,group_id) VALUES($1,$2,$3) RETURNING updated_seq',
        [randomUUID(), owner, id],
      );
    await signIn(owner);
    await register('business', token());
    const first = await quiet(group);
    const second = await quiet(randomUUID());
    const again = await db.query(
      'UPDATE business.group_mutes SET updated_at=now() WHERE group_id=$1 RETURNING updated_seq',
      [group],
    );
    expect([first, second, again].map((r) => r.rows[0].updated_seq)).toEqual(['1', '2', '3']);
    await db.query('RESET ROLE');
    expect(await one('SELECT group_mutes_seq n FROM public.profiles WHERE id=$1', [owner])).toEqual(
      { n: '0' },
    );
    expect(await claimed('business', await notify('business', owner, group))).toBeUndefined();
    await db.query('UPDATE business.group_mutes SET deleted_at=now() WHERE group_id=$1', [group]);
    expect(await claimed('business', await notify('business', owner, group))).toHaveLength(1);
  });

  it("have the personal tables' columns, indexes, rules and triggers", async () => {
    const shape = (schema: string) =>
      db
        .query(
          `SELECT 'column '||table_name||'.'||column_name||' '||udt_name||' '||is_nullable AS x
             FROM information_schema.columns WHERE table_schema=$1 AND table_name IN ('push_tokens','group_mutes')
           UNION ALL SELECT 'index '||replace(indexdef,$1||'.','') FROM pg_indexes
            WHERE schemaname=$1 AND tablename IN ('push_tokens','group_mutes')
           UNION ALL SELECT 'policy '||tablename||' '||policyname||roles::text||cmd||qual||with_check FROM pg_policies
            WHERE schemaname=$1 AND tablename IN ('push_tokens','group_mutes')
           UNION ALL SELECT 'trigger '||c.relname||' '||t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
            WHERE NOT t.tgisinternal AND c.relnamespace=$1::regnamespace AND c.relname IN ('push_tokens','group_mutes')
           UNION ALL SELECT 'link '||conname||' '||pg_get_constraintdef(oid) FROM pg_constraint
            WHERE contype='f' AND connamespace=$1::regnamespace
              AND conrelid IN (($1||'.push_tokens')::regclass,($1||'.group_mutes')::regclass)
           ORDER BY 1`,
          [schema],
        )
        .then((r) => r.rows.map((row) => row.x));
    expect(await shape('business')).toEqual(await shape('public'));
    for (const role of ['anon', 'authenticated'])
      expect(
        await one(
          `SELECT has_table_privilege($1,'business.push_tokens','DELETE') AS remove,
                  has_table_privilege($1,'business.push_tokens','SELECT') AS read,
                  has_function_privilege($1,'business.waves_register_push_token(text,text,text,text)','EXECUTE') AS register,
                  has_function_privilege($1,'business.waves_claim_push_receipts(integer)','EXECUTE') AS claim`,
          [role],
        ),
      ).toEqual({
        remove: false,
        read: role === 'authenticated',
        register: role === 'authenticated',
        claim: false,
      });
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

describe('the join link', () => {
  it('admits at once whoever holds it, so only the owner can read it', async () => {
    const { owner, group } = await company();
    const people = { manager: randomUUID(), member: randomUUID(), vendor: randomUUID() };
    const newcomer = randomUUID();
    for (const id of [...Object.values(people), newcomer])
      await db.query(
        "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'P','INR')",
        [id],
      );
    for (const [role, id] of Object.entries(people))
      await db.query(
        'INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)',
        [randomUUID(), group, id, role],
      );
    const as = async <T>(who: string, sql: string): Promise<T[] | string> => {
      await db.query('SAVEPOINT s');
      await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: who, role: 'authenticated' }),
      ]);
      await db.query('SET LOCAL ROLE authenticated');
      try {
        return (await db.query(sql, sql.includes('$1') ? [group] : [])).rows as T[];
      } catch (error) {
        await db.query('ROLLBACK TO SAVEPOINT s');
        return (error as Error).message;
      } finally {
        await db.query('RESET ROLE');
      }
    };
    const [{ token }] = (await as<{ token: string }>(
      owner,
      'SELECT business.waves_ensure_group_join_token($1) AS token',
    )) as [{ token: string }];
    expect(token).toMatch(/^[0-9a-f]{64}$/);

    for (const who of [owner, ...Object.values(people)]) {
      for (const from of ['groups', 'groups_for_me'])
        expect(await as(who, `SELECT join_token FROM business.${from} WHERE id=$1`)).toEqual([
          { join_token: null },
        ]);
      expect(await as(who, 'SELECT join_token FROM business.company_plans')).toMatch(
        /permission denied/,
      );
    }
    for (const who of Object.values(people))
      expect(await as(who, 'SELECT business.waves_ensure_group_join_token($1) AS token')).toMatch(
        /NOT_ALLOWED/,
      );

    const { id } = await one<{ id: string }>(
      "SELECT id FROM business.invites WHERE token_hash=encode(sha256($1::text::bytea),'hex')",
      [token],
    );
    expect(
      (
        await one<{ r: Record<string, unknown> }>(
          'SELECT business.waves_join_via_invite($1,$2) AS r',
          [id, newcomer],
        )
      ).r,
    ).toMatchObject({ ok: true, group_id: group });
  });
});

describe('the default daily wage', () => {
  const RATE = 'company_default_daily_rate_minor';

  it('reaches owners, managers and employees without a rate of their own, and nobody else', async () => {
    const { owner, group } = await company();
    await db.query(`UPDATE business.groups SET ${RATE}=55555 WHERE id=$1`, [group]);
    const people: Record<string, string> = { owner };
    const roles = [
      ['manager', 'manager', 70000],
      ['employee', 'member', null],
      ['employee paid their own rate', 'member', 60000],
      ['vendor', 'vendor', null],
      ['outsider', null, null],
    ] as const;
    for (const [name, role, rate] of roles) {
      const id = (people[name] = randomUUID());
      await db.query(
        'INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,$2,$3)',
        [id, name, 'INR'],
      );
      if (role)
        await db.query(
          `INSERT INTO business.group_members(id,group_id,profile_id,role,daily_rate_minor)
           VALUES($1,$2,$3,$4,$5)`,
          [randomUUID(), group, id, role, rate],
        );
    }
    const seen: Record<string, unknown> = {};
    for (const [name, id] of Object.entries(people)) {
      await db.query('SAVEPOINT person');
      await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: id, role: 'authenticated' }),
      ]);
      await db.query('SET LOCAL ROLE authenticated');
      await db.query('SAVEPOINT direct');
      await expect(db.query(`SELECT ${RATE} FROM business.groups`)).rejects.toThrow(
        /permission denied/,
      );
      await db.query('ROLLBACK TO direct');
      const { rows } = await db.query(
        `SELECT id, name, ${RATE} AS rate FROM business.groups_for_me`,
      );
      seen[name] = rows.length === 0 ? 'no company' : rows[0].rate;
      await db.query('ROLLBACK TO person');
    }
    expect(seen).toEqual({
      owner: '55555',
      manager: '55555',
      employee: '55555',
      'employee paid their own rate': null,
      vendor: null,
      outsider: 'no company',
    });
  });

  it('is the only company column hidden, and the view carries every column', async () => {
    const { rows } = await db.query<{ c: string; readable: boolean; viewed: boolean }>(
      `SELECT attname AS c, has_column_privilege('authenticated',attrelid,attnum,'SELECT') AS readable,
              EXISTS (SELECT 1 FROM pg_attribute v WHERE v.attrelid='business.groups_for_me'::regclass
                       AND v.attname=a.attname AND v.atttypid=a.atttypid) AS viewed
         FROM pg_attribute a
        WHERE attrelid='business.groups'::regclass AND attnum>0 AND NOT attisdropped`,
    );
    expect(rows.filter((row) => !row.readable).map((row) => row.c)).toEqual([RATE]);
    expect(rows.filter((row) => !row.viewed)).toEqual([]);
  });
});

it('a manager of one business cannot make invites for another they only work in', async () => {
  const [own, other] = [await company(), await company()];
  const person = randomUUID();
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Manager','INR')",
    [person],
  );
  await db.query(
    `INSERT INTO business.group_members(id,group_id,profile_id,role)
     VALUES($1,$2,$5,'manager'),($3,$4,$5,'member')`,
    [randomUUID(), own.group, randomUUID(), other.group, person],
  );
  await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: person, role: 'authenticated' }),
  ]);
  await db.query('SET LOCAL ROLE authenticated');
  const invite = (group: string) =>
    db.query(
      "INSERT INTO business.invites(group_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')",
      [group, randomUUID()],
    );
  expect((await invite(own.group)).rowCount).toBe(1);
  await expect(invite(other.group)).rejects.toThrow(/row-level security/);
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
  await db.query(
    "INSERT INTO business.push_tokens(profile_id,expo_push_token,platform) VALUES($1,$2,'ios')",
    [worker, `ExponentPushToken[${worker}]`],
  );
  await db.query('INSERT INTO business.group_mutes(id,owner_user_id,group_id) VALUES($1,$2,$3)', [
    randomUUID(),
    worker,
    group,
  ]);
  await erase(worker);
  expect(
    await one(
      `SELECT (SELECT count(*)::int FROM business.push_tokens WHERE profile_id=$1) AS phones,
              (SELECT count(*)::int FROM business.group_mutes WHERE owner_user_id=$1) AS mutes`,
      [worker],
    ),
  ).toEqual({ phones: 0, mutes: 0 });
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
