/** Public demo accounts: a shared, published login must not reach real people. */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect } from './helpers.js';

let client: Client;
const tag = randomUUID().slice(0, 8);
const made: string[] = [];

async function profile(demo = false): Promise<string> {
  const id = randomUUID();
  made.push(id);
  await client.query(`INSERT INTO profiles (id, display_name) VALUES ($1, 'P')`, [id]);
  if (demo) await client.query(`INSERT INTO public_demo_accounts (profile_id) VALUES ($1)`, [id]);
  return id;
}

async function group(owner: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO groups (id, name, type, default_currency, created_by) VALUES ($1, 'G', 'trip', 'INR', $2)`,
    [id, owner],
  );
  await client.query(
    `INSERT INTO group_members (group_id, profile_id, role) VALUES ($1, $2, 'admin')`,
    [id, owner],
  );
  return id;
}

const join = (g: string, p: string) =>
  client.query(`INSERT INTO group_members (group_id, profile_id) VALUES ($1, $2)`, [g, p]);

beforeAll(async () => {
  client = await connect();
  await client.query(`CREATE SCHEMA IF NOT EXISTS auth`);
  await client.query(`CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text)`);
  for (const col of [
    'phone text',
    'encrypted_password text',
    'email_change text',
    'phone_change text',
    'last_sign_in_at timestamptz',
  ]) {
    await client.query(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS ${col}`);
  }
  await client.query(`SELECT public.waves_attach_demo_auth_guard()`);
});

afterAll(async () => {
  await client?.query(`DELETE FROM public_demo_accounts WHERE profile_id = ANY($1)`, [made]);
  await client?.query(`DELETE FROM auth.users WHERE id = ANY($1)`, [made]);
  await client?.query(`DELETE FROM groups WHERE created_by = ANY($1)`, [made]);
  await client?.query(`DELETE FROM profiles WHERE id = ANY($1)`, [made]);
  await client?.end();
});

describe('public demo guard', () => {
  it('keeps real and demo accounts out of each other groups', async () => {
    const demo = await profile(true);
    const demo2 = await profile(true);
    const real = await profile();
    const demoGroup = await group(demo);
    const realGroup = await group(real);

    await join(demoGroup, demo2); // two demos together is fine
    await expect(join(demoGroup, real)).rejects.toThrow(/PUBLIC_DEMO/);
    await expect(join(realGroup, demo)).rejects.toThrow(/PUBLIC_DEMO/);
    await client.query(`INSERT INTO group_members (group_id, ghost_name) VALUES ($1, 'Ghost')`, [
      demoGroup,
    ]); // a ghost is nobody
  });

  it('refuses invite links for a demo group, and allows them elsewhere', async () => {
    const demo = await profile(true);
    const real = await profile();
    const demoGroup = await group(demo);
    const realGroup = await group(real);
    const insert = (g: string, by: string) =>
      client.query(
        `INSERT INTO invites (group_id, token_hash, created_by, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')`,
        [g, randomUUID(), by],
      );
    await expect(insert(demoGroup, demo)).rejects.toThrow(/PUBLIC_DEMO/);
    await expect(insert(demoGroup, real)).rejects.toThrow(/PUBLIC_DEMO/);
    await insert(realGroup, real);
  });

  it('refuses profile delete, two-step and app registration for a demo', async () => {
    const demo = await profile(true);
    const real = await profile();
    await expect(client.query(`DELETE FROM profiles WHERE id = $1`, [demo])).rejects.toThrow(
      /PUBLIC_DEMO/,
    );
    const step = (p: string) =>
      client.query(
        `INSERT INTO two_step_secrets (profile_id, kind, secret_enc) VALUES ($1, 'authenticator', repeat('x', 30))`,
        [p],
      );
    await expect(step(demo)).rejects.toThrow(/PUBLIC_DEMO/);
    await step(real);
    const app = (p: string) =>
      client.query(
        `INSERT INTO api_apps (owner_profile_id, name, client_id, redirect_uris, scopes)
         VALUES ($1, 'x', $2, ARRAY['https://x.test/cb'], ARRAY['groups.read'])`,
        [p, 'wavs_app_' + randomUUID().replaceAll('-', '')],
      );
    await expect(app(demo)).rejects.toThrow(/PUBLIC_DEMO/);
    await app(real);
    // Unflagging is the only way back, and only the service role can do it.
    await client.query(`DELETE FROM public_demo_accounts WHERE profile_id = $1`, [demo]);
    await client.query(`DELETE FROM profiles WHERE id = $1`, [demo]);
  });

  it('freezes email, phone and password on auth.users, but not a normal sign-in', async () => {
    const demo = await profile(true);
    const real = await profile();
    for (const id of [demo, real]) {
      await client.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [
        id,
        `${id}@x.test`,
      ]);
    }
    const upd = (id: string, set: string) =>
      client.query(`UPDATE auth.users SET ${set} WHERE id = $1`, [id]);

    await upd(demo, `last_sign_in_at = now()`);
    for (const set of [
      `email = 'new@x.test'`,
      `email_change = 'new@x.test'`,
      `phone = '+919999999999'`,
      `phone_change = '+919999999999'`,
      `encrypted_password = 'hash'`,
    ]) {
      await expect(upd(demo, set)).rejects.toThrow(/PUBLIC_DEMO/);
      await upd(real, set);
    }
    await expect(client.query(`DELETE FROM auth.users WHERE id = $1`, [demo])).rejects.toThrow(
      /PUBLIC_DEMO/,
    );
  });

  it('is writable by nobody but the service role', async () => {
    const { rows } = await client.query(
      `SELECT has_table_privilege('authenticated', 'public.public_demo_accounts', 'INSERT') AS i,
              has_table_privilege('anon', 'public.public_demo_accounts', 'SELECT') AS s`,
    );
    expect(rows[0]).toEqual({ i: false, s: false });
  });
});
