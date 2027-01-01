import { createHash, randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect } from './helpers';

/** Waves Business has no guests: creating a business and joining one need an account. Personal Waves keeps its guests. */

const REFUSED = /^ACCOUNT_REQUIRED/;

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});
beforeEach(async () => {
  await db.query('BEGIN');
  // In the transaction: the suite's `auth.users` has no `is_anonymous`, and later suites rely on that.
  await db.query('CREATE SCHEMA IF NOT EXISTS auth');
  await db.query('CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)');
  await db.query(
    `ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_anonymous boolean NOT NULL DEFAULT false,
       ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now()`,
  );
});
afterEach(async () => {
  await db.query('ROLLBACK');
});

async function person(anonymous: boolean, daysOld = 0): Promise<string> {
  const id = randomUUID();
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Someone','INR')",
    [id],
  );
  await db.query(
    "INSERT INTO auth.users(id,is_anonymous,created_at) VALUES($1,$2,now()-$3*interval '1 day')",
    [id, anonymous, daysOld],
  );
  return id;
}

/** Runs as the signed-in person, the way the API does, and undoes a refusal so that the test can go on. */
async function as<T>(id: string, sql: string, args: unknown[] = []): Promise<T> {
  await db.query('SAVEPOINT caller');
  try {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: id, role: 'authenticated' }),
    ]);
    await db.query('SET LOCAL ROLE authenticated');
    const { rows } = await db.query(sql, args);
    await db.query('RESET ROLE');
    return rows[0] as T;
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT caller');
    throw error;
  }
}
const refusal = (work: Promise<unknown>) =>
  work.then(
    () => 'allowed',
    (error: Error) => error.message,
  );

const create = (id: string, schema: 'business' | 'public') =>
  as<{ id: string }>(
    id,
    `SELECT ${schema}.waves_create_group(p_name => 'Ganesh', p_type => $1) AS id`,
    [schema === 'business' ? 'company' : 'trip'],
  );
const count = async (sql: string, args: unknown[]) =>
  Number((await db.query(`SELECT count(*) AS n FROM ${sql}`, args)).rows[0].n);

async function business() {
  const owner = await person(false);
  const { id: group } = await create(owner, 'business');
  const invite = randomUUID();
  await db.query(
    `INSERT INTO business.invites(id,group_id,created_by,token_hash,expires_at,max_uses)
     VALUES($1,$2,$3,$4,now()+interval '1 day',10)`,
    [invite, group, owner, createHash('sha256').update(invite).digest('hex')],
  );
  return { owner, group, invite };
}
const join = async (invite: string, id: string) =>
  (await db.query('SELECT business.waves_join_via_invite($1,$2) AS r', [invite, id])).rows[0].r as {
    ok: boolean;
    reason?: string;
  };

describe('creating a business', () => {
  // Day 11 is past the trial that personal Waves gives a guest: the answer is the same.
  it.each([0, 11])('refuses a guest, %i days old, and leaves nothing', async (days) => {
    const guest = await person(true, days);
    expect(await refusal(create(guest, 'business'))).toMatch(REFUSED);
    expect(await count('business.groups WHERE created_by=$1', [guest])).toBe(0);
    expect(await count('business.group_members WHERE profile_id=$1', [guest])).toBe(0);
  });

  it('refuses a guest who writes the row without the function', async () => {
    const guest = await person(true);
    const insert =
      "INSERT INTO business.groups(id,name,type,created_by) VALUES($1,'G','company',$2)";
    expect(await refusal(as(guest, insert, [randomUUID(), guest]))).toMatch(REFUSED);
  });

  it('allows an account, and the owner is in it', async () => {
    const owner = await person(false);
    const { id } = await create(owner, 'business');
    expect(
      await count("business.group_members WHERE group_id=$1 AND profile_id=$2 AND role='admin'", [
        id,
        owner,
      ]),
    ).toBe(1);
  });

  it('allows a guest who has made an account since', async () => {
    const guest = await person(true, 30);
    await db.query('UPDATE auth.users SET is_anonymous=false WHERE id=$1', [guest]);
    expect((await create(guest, 'business')).id).toBeTruthy();
  });
});

describe('joining a business', () => {
  it('refuses a guest with a link and spends no use of it', async () => {
    const { group, invite } = await business();
    const guest = await person(true);
    expect(await join(invite, guest)).toMatchObject({ ok: false, reason: 'ACCOUNT_REQUIRED' });
    expect(await count('business.group_members WHERE group_id=$1', [group])).toBe(1);
    expect(await count('business.invites WHERE id=$1 AND use_count=0', [invite])).toBe(1);
  });

  it('allows an account with the same link', async () => {
    const { invite } = await business();
    expect(await join(invite, await person(false))).toMatchObject({ ok: true });
  });

  it.each(['creator', 'ghost', 'phone', 'self_claim'])(
    'refuses a guest on a member row that says %s',
    async (via) => {
      const { group } = await business();
      const guest = await person(true);
      const add =
        'INSERT INTO business.group_members(id,group_id,profile_id,joined_via) VALUES(gen_random_uuid(),$1,$2,$3)';
      expect(await refusal(db.query(add, [group, guest, via]))).toMatch(REFUSED);
    },
  );

  it('keeps people without a login, who can be linked to an account but not to a guest', async () => {
    const { owner, group } = await business();
    const worker = randomUUID();
    await as(owner, 'SELECT business.waves_add_ghost_member($1,$2,$3)', [group, 'Kavin', worker]);
    const link = 'UPDATE business.group_members SET profile_id=$1,ghost_name=NULL WHERE id=$2';
    const guest = await person(true);
    await db.query('SAVEPOINT link');
    expect(await refusal(db.query(link, [guest, worker]))).toMatch(REFUSED);
    await db.query('ROLLBACK TO SAVEPOINT link');
    await db.query(link, [await person(false), worker]);
    expect(
      await count('business.group_members WHERE id=$1 AND profile_id IS NOT NULL', [worker]),
    ).toBe(1);
  });
});

describe('personal Waves', () => {
  it('still gives a guest one group and ten days', async () => {
    const guest = await person(true);
    expect((await create(guest, 'public')).id).toBeTruthy();
    expect(await refusal(create(guest, 'public'))).toMatch(/^GUEST_GROUP_LIMIT/);
    expect(await refusal(create(await person(true, 11), 'public'))).toMatch(/^GUEST_TRIAL_EXPIRED/);
  });

  it('has no trigger of this rule', async () => {
    const { rows } = await db.query(
      `SELECT c.oid::regclass::text AS t FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid
        WHERE g.tgfoid='business.waves_guard_no_guests'::regproc ORDER BY 1`,
    );
    expect(rows.map((r) => r.t)).toEqual(['business.group_members', 'business.groups']);
  });
});
