/**
 * Switcher bonus (20270330090000): free Ask questions, once, for importing another app's
 * history. The server counts synced, tagged ledger entries itself; guests, repeats and thin
 * imports earn nothing. Every test runs in a transaction that is rolled back.
 */
import { randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect, expectDenied } from './helpers';

let client: Client;
let me: string;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client?.end();
});
beforeEach(async () => {
  await client.query('BEGIN');
  // A stub auth.users, as pro-trial.test.ts uses: identities come from confirmed contacts.
  await client.query(`CREATE SCHEMA IF NOT EXISTS auth`);
  await client.query(`CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)`);
  for (const column of [
    'is_anonymous boolean NOT NULL DEFAULT false',
    'phone text',
    'phone_confirmed_at timestamptz',
    'email text',
    'email_confirmed_at timestamptz',
  ]) {
    await client.query(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS ${column}`);
  }
  await client.query(
    `UPDATE ad_reward_settings SET ask_cost=1, switcher_bonus_questions=20,
            switcher_bonus_min_entries=20, switcher_bonus_min_days=5`,
  );
  me = await newProfile();
});
afterEach(async () => {
  await client.query('ROLLBACK');
});

/** A signed-in account with a confirmed email (or phone, or neither). */
async function newProfile(
  contact: { email?: string | null; phone?: string | null } = {},
): Promise<string> {
  const id = randomUUID();
  const email = contact.email === undefined ? `${id}@example.com` : contact.email;
  const phone = contact.phone ?? null;
  await client.query(
    `INSERT INTO profiles(id,display_name,default_currency) VALUES($1,'Switcher','INR')`,
    [id],
  );
  await client.query(
    `INSERT INTO auth.users(id,email,email_confirmed_at,phone,phone_confirmed_at)
     VALUES($1,$2,CASE WHEN $2::text IS NULL THEN NULL ELSE now() END,
            $3,CASE WHEN $3::text IS NULL THEN NULL ELSE now() END)`,
    [id, email, phone],
  );
  return id;
}

async function rpc<T = Record<string, unknown>>(name: string, args: unknown[] = []): Promise<T> {
  return (
    await client.query(
      `SELECT public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) AS value`,
      args,
    )
  ).rows[0].value as T;
}
const claim = (profile = me) => rpc('waves_switcher_bonus_claim', [profile]);
const balance = (profile = me) => rpc<number>('waves_credit_balance', [profile]);

/** `n` ledger entries over `days` different dates, tagged as imported unless told otherwise. */
async function entries(
  n: number,
  options: { days?: number; source?: string | null; owner?: string; kind?: string } = {},
): Promise<string[]> {
  const { days = 10, source = 'money_manager', owner = me, kind = 'txn' } = options;
  const ids: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const id = randomUUID();
    const date = `2025-01-${String((i % days) + 1).padStart(2, '0')}`;
    const data: Record<string, unknown> = {
      kind: 'expense',
      amount: '120',
      currency: 'INR',
      category: 'food',
      date,
    };
    if (source !== null) data.importSource = source;
    await client.query(
      `INSERT INTO personal_records(id,owner_user_id,record_kind,data) VALUES($1,$2,$3,$4)`,
      [id, owner, kind, JSON.stringify(data)],
    );
    ids.push(id);
  }
  return ids;
}

describe('waves_switcher_bonus_claim', () => {
  it('pays 20 Ask questions once for a real import, into the one credit wallet', async () => {
    await entries(25);
    expect(await claim()).toMatchObject({
      ok: true,
      granted: true,
      credits: 20,
      questions: 20,
      balance: 20,
    });
    expect(await balance()).toBe(20);
    const ledger = await client.query(
      `SELECT delta, reason, ref FROM credit_ledger WHERE profile_id=$1`,
      [me],
    );
    expect(ledger.rows).toEqual([
      { delta: 20, reason: 'switcher_bonus', ref: `switcher_bonus:${me}` },
    ]);
    const grant = await client.query(
      `SELECT source, entries, credits FROM switcher_bonus_grants WHERE profile_id=$1`,
      [me],
    );
    expect(grant.rows).toEqual([{ source: 'money_manager', entries: 25, credits: 20 }]);
  });

  it('a retry is idempotent: ALREADY_GRANTED, no second payment', async () => {
    await entries(20);
    expect(await claim()).toMatchObject({ ok: true, granted: true });
    expect(await claim()).toEqual({
      ok: false,
      reason: 'ALREADY_GRANTED',
      credits: 20,
      questions: 20,
    });
    expect(await balance()).toBe(20);
  });

  it('undo then re-import never pays again', async () => {
    const ids = await entries(20);
    await claim();
    await client.query(`UPDATE personal_records SET deleted_at=now() WHERE id = ANY($1::uuid[])`, [
      ids,
    ]);
    await entries(30);
    expect(await claim()).toMatchObject({ ok: false, reason: 'ALREADY_GRANTED' });
    expect(await balance()).toBe(20);
  });

  it('counts only synced, live, tagged ledger entries', async () => {
    await entries(19);
    await entries(10, { source: null }); // typed by hand
    await entries(5, { kind: 'budget' }); // not a ledger entry
    const deleted = await entries(3);
    await client.query(`UPDATE personal_records SET deleted_at=now() WHERE id = ANY($1::uuid[])`, [
      deleted,
    ]);
    const other = await newProfile();
    await entries(30, { owner: other }); // somebody else's
    expect(await claim()).toEqual({
      ok: false,
      reason: 'NOT_ENOUGH',
      found: 19,
      needed: 20,
      days: 10,
      days_needed: 5,
    });
    expect(await balance()).toBe(0);
    // One more entry syncs: now it pays.
    await entries(1);
    expect(await claim()).toMatchObject({ ok: true, granted: true });
  });

  it('counts a spreadsheet import, but never Waves’ own export', async () => {
    await entries(25, { source: 'waves' });
    expect(await claim()).toMatchObject({ ok: false, reason: 'NOT_ENOUGH', found: 0 });
    await entries(20, { source: 'ynab' });
    expect(await claim()).toMatchObject({ ok: true, granted: true });
    const grant = await client.query(
      `SELECT source FROM switcher_bonus_grants WHERE profile_id=$1`,
      [me],
    );
    expect(grant.rows).toEqual([{ source: 'ynab' }]);
  });

  it('refuses a pile of entries on too few dates', async () => {
    await entries(40, { days: 2 });
    expect(await claim()).toMatchObject({ ok: false, reason: 'NOT_ENOUGH', found: 40, days: 2 });
  });

  it('refuses a guest', async () => {
    await client.query(`UPDATE auth.users SET is_anonymous=true WHERE id=$1`, [me]);
    await entries(30);
    expect(await claim()).toEqual({ ok: false, reason: 'NOT_ELIGIBLE' });
    expect(await balance()).toBe(0);
  });

  it('refuses an unknown profile', async () => {
    expect(await claim(randomUUID())).toEqual({ ok: false, reason: 'NOT_ELIGIBLE' });
  });

  it('is off when the questions knob is 0, and scales with ask_cost', async () => {
    await entries(25);
    await client.query(`UPDATE ad_reward_settings SET switcher_bonus_questions=0`);
    expect(await claim()).toEqual({ ok: false, reason: 'OFF' });
    await client.query(`UPDATE ad_reward_settings SET switcher_bonus_questions=10, ask_cost=2`);
    expect(await claim()).toMatchObject({ ok: true, credits: 20, questions: 10 });
  });

  it('an identity already paid on another (deleted) account is not paid again', async () => {
    const email = `${randomUUID()}@example.com`;
    const first = await newProfile({ email });
    await entries(25, { owner: first });
    expect(await claim(first)).toMatchObject({ ok: true, granted: true });

    const again = await newProfile({ email: email.toUpperCase() });
    await entries(25, { owner: again });
    expect(await claim(again)).toEqual({ ok: false, reason: 'ALREADY_GRANTED' });
    expect(await balance(again)).toBe(0);
  });

  it('refuses an account with no verified phone or email (nothing to hold "once" against)', async () => {
    const bare = await newProfile({ email: null });
    await entries(25, { owner: bare });
    expect(await claim(bare)).toEqual({ ok: false, reason: 'NOT_ELIGIBLE' });
    // Once granted, an unlink afterwards still reads as already granted, not as a refusal.
    await entries(25);
    await claim();
    await client.query(`UPDATE auth.users SET email=NULL, email_confirmed_at=NULL WHERE id=$1`, [
      me,
    ]);
    expect(await claim()).toMatchObject({ ok: false, reason: 'ALREADY_GRANTED' });
  });

  for (const path of ['waves_identity_after_verify', 'waves_usage_snapshot'] as const) {
    it(`a phone verified after the grant is held against a new account (${path})`, async () => {
      await entries(25);
      expect(await claim()).toMatchObject({ ok: true, granted: true });
      const phone = `9199${String(Date.now()).slice(-8)}`;
      await client.query(`UPDATE auth.users SET phone=$2, phone_confirmed_at=now() WHERE id=$1`, [
        me,
        phone,
      ]);
      await client.query(`SELECT public.${path}($1)`, [me]);

      // The account is deleted (the grant row outlives it), and the phone signs up alone.
      const next = await newProfile({ email: null, phone });
      await entries(25, { owner: next });
      expect(await claim(next)).toEqual({ ok: false, reason: 'ALREADY_GRANTED' });
    });
  }
});

describe('who may call it', () => {
  async function as(role: 'anon' | 'authenticated', sql: string): Promise<string> {
    await client.query('SAVEPOINT r');
    try {
      await client.query(`SET LOCAL ROLE ${role}`);
      return await expectDenied(client.query(sql));
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT r');
    }
  }

  for (const role of ['anon', 'authenticated'] as const) {
    it(`${role} cannot claim, read the grants or the admin stats`, async () => {
      expect(await as(role, `SELECT public.waves_switcher_bonus_claim('${me}'::uuid)`)).toMatch(
        /permission denied/,
      );
      expect(await as(role, `SELECT * FROM public.switcher_bonus_grants`)).toMatch(
        /permission denied/,
      );
      expect(
        await as(role, `SELECT * FROM public.waves_admin_switcher_bonus_stats(30, true)`),
      ).toMatch(/permission denied/);
    });
  }
});

describe('waves_admin_switcher_bonus_stats', () => {
  it('counts the period and all time, test accounts hidden by default', async () => {
    const before = (
      await client.query(`SELECT * FROM public.waves_admin_switcher_bonus_stats(30, true)`)
    ).rows[0];
    await entries(25);
    await claim();
    await client.query(
      `INSERT INTO switcher_bonus_grants(profile_id,source,entries,credits,granted_at)
       VALUES($1,'money_manager',30,20,now() - interval '90 days')`,
      [randomUUID()],
    );
    const after = (
      await client.query(`SELECT * FROM public.waves_admin_switcher_bonus_stats(30, true)`)
    ).rows[0];
    expect(Number(after.grants) - Number(before.grants)).toBe(1);
    expect(Number(after.credits) - Number(before.credits)).toBe(20);
    expect(Number(after.grants_ever) - Number(before.grants_ever)).toBe(2);
    expect(Number(after.credits_ever) - Number(before.credits_ever)).toBe(40);

    await client.query(`INSERT INTO test_accounts(user_id) VALUES($1)`, [me]);
    const hidden = (
      await client.query(`SELECT * FROM public.waves_admin_switcher_bonus_stats(30, false)`)
    ).rows[0];
    const shown = (
      await client.query(`SELECT * FROM public.waves_admin_switcher_bonus_stats(30, true)`)
    ).rows[0];
    expect(Number(shown.grants) - Number(hidden.grants)).toBe(1);
  });
});
