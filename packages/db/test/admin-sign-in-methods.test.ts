/**
 * Sign-in methods for the admin console: waves_admin_sign_in_methods reads
 * auth.identities per provider and leaves out guests, deleted users and, unless
 * asked, test accounts. (Service-role-only is covered in adminAnalytics.test.ts.)
 *
 * The plain-Postgres test database has no GoTrue schema, so this suite stands
 * up the few auth columns the function reads. Totals are compared as a delta
 * around this suite's own people, because the tables are shared.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect } from './helpers';

let client: Client;
const a = randomUUID(); // google + phone, new, signed in an hour ago
const b = randomUUID(); // apple only, old, last sign-in 20 days ago
const guest = randomUUID();
const gone = randomUUID();
const test = randomUUID();
const people = [a, b, guest, gone, test];

interface Row {
  users: number;
  new_users: number;
  active_7d: number;
  active_30d: number;
}
interface Methods {
  total: number;
  multi: number;
  providers: (Row & { provider: string })[];
  weekly: { week: string; provider: string; users: number }[];
}
const read = async (includeTest = false): Promise<Methods> =>
  (await client.query(`SELECT public.waves_admin_sign_in_methods(30, $1) AS r`, [includeTest]))
    .rows[0].r;
const of = (m: Methods, provider: string): Row =>
  m.providers.find((p) => p.provider === provider) ?? {
    users: 0,
    new_users: 0,
    active_7d: 0,
    active_30d: 0,
  };

let before: Methods;

beforeAll(async () => {
  client = await connect();
  await client.query(`CREATE SCHEMA IF NOT EXISTS auth`);
  await client.query(`CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)`);
  await client.query(`
    ALTER TABLE auth.users
      ADD COLUMN IF NOT EXISTS is_anonymous boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS deleted_at timestamptz`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS auth.identities (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      provider text NOT NULL,
      identity_data jsonb NOT NULL DEFAULT '{}'::jsonb)`);
  await client.query(`
    ALTER TABLE auth.identities
      ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
      ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz`);
  before = await read();

  for (const id of people) await client.query(`INSERT INTO auth.users (id) VALUES ($1)`, [id]);
  await client.query(`UPDATE auth.users SET is_anonymous = true WHERE id = $1`, [guest]);
  await client.query(`UPDATE auth.users SET deleted_at = now() WHERE id = $1`, [gone]);
  await client.query(`INSERT INTO public.test_accounts (user_id) VALUES ($1)`, [test]);
  const ident = (u: string, p: string, created: string, last: string) =>
    client.query(
      `INSERT INTO auth.identities (user_id, provider, created_at, last_sign_in_at)
       VALUES ($1, $2, now() - $3::interval, now() - $4::interval)`,
      [u, p, created, last],
    );
  await ident(a, 'google', '1 day', '1 hour');
  await ident(a, 'phone', '1 day', '1 day');
  await ident(b, 'apple', '90 days', '20 days');
  for (const u of [guest, gone, test]) await ident(u, 'google', '1 day', '1 hour');
});

afterAll(async () => {
  if (client) {
    await client.query(`DELETE FROM auth.identities WHERE user_id = ANY($1)`, [people]);
    await client.query(`DELETE FROM auth.users WHERE id = ANY($1)`, [people]);
    await client.query(`DELETE FROM public.test_accounts WHERE user_id = ANY($1)`, [people]);
    await client.end();
  }
});

describe('waves_admin_sign_in_methods', () => {
  it('counts people per provider, leaving out guests, deleted users and test accounts', async () => {
    const m = await read();
    expect(of(m, 'google').users - of(before, 'google').users).toBe(1);
    expect(of(m, 'google').new_users - of(before, 'google').new_users).toBe(1);
    expect(of(m, 'apple').users - of(before, 'apple').users).toBe(1);
    expect(of(m, 'apple').new_users - of(before, 'apple').new_users).toBe(0);
    expect(m.total - before.total).toBe(2);
  });

  it('reads the last 7 and 30 days from the last sign-in', async () => {
    const m = await read();
    expect(of(m, 'google').active_7d - of(before, 'google').active_7d).toBe(1);
    expect(of(m, 'apple').active_7d - of(before, 'apple').active_7d).toBe(0);
    expect(of(m, 'apple').active_30d - of(before, 'apple').active_30d).toBe(1);
  });

  it('counts people with more than one provider, and lists weekly sign-ups', async () => {
    const m = await read();
    expect(m.multi - before.multi).toBe(1);
    expect(m.weekly.some((w) => w.provider === 'phone')).toBe(true);
  });

  it('counts test accounts only when asked', async () => {
    const all = await read(true);
    expect(of(all, 'google').users - of(before, 'google').users).toBe(2);
  });
});
