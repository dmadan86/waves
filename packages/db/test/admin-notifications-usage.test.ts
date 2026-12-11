/**
 * Notifications for the admin console: the waves_admin_notif_* functions read
 * push_tokens, notifications and device_sessions, test accounts left out unless
 * asked, service role only, never a token.
 *
 * notify-fanout's two kinds of push failure are told apart by push_attempts:
 * the claim closes a row with no live token as failed without counting a try,
 * and waves_finish_push counts every real try. The seeds below write both.
 *
 * The tables are shared with other suites, so totals are compared as a delta
 * around this suite's own rows, and kinds use a word unique to this run.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;
const tag = `n${randomUUID().slice(0, 8)}`;
const on = randomUUID(); // a live token, active, two devices
const off = randomUUID(); // never had a token, active
const gone = randomUUID(); // token revoked as dead
const test = randomUUID(); // a test account with a token
const people = [on, off, gone, test];

type Summary = Record<
  | 'people_on'
  | 'active_people'
  | 'active_people_on'
  | 'created'
  | 'delivered'
  | 'failed_with_token'
  | 'no_token'
  | 'suppressed'
  | 'not_sent'
  | 'emails_sent',
  number
>;

async function summary(includeTest = false): Promise<Summary> {
  const { rows } = await client.query(`SELECT * FROM public.waves_admin_notif_summary(7, $1)`, [
    includeTest,
  ]);
  return Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, Number(v)])) as Summary;
}

const diff = (a: Summary, b: Summary) =>
  Object.fromEntries(Object.keys(a).map((k) => [k, b[k as keyof Summary] - a[k as keyof Summary]]));

let before: Summary;
let beforeAll_: Summary;

const notify = (
  profile: string,
  push: string | null,
  attempts = 0,
  email: string | null = null,
  kind = tag,
) =>
  client.query(
    `INSERT INTO public.notifications (profile_id, kind, title, body, push_status, push_attempts, email_status)
     VALUES ($1, $2, 't', 'b', $3::"DeliveryStatus", $4, $5::"DeliveryStatus")`,
    [profile, kind, push, attempts, email],
  );

const token = (profile: string, platform: string, name: string | null, dead = false) =>
  client.query(
    `INSERT INTO public.push_tokens (profile_id, expo_push_token, platform, device_name, revoked_at, invalidated_at)
     VALUES ($1, $2, $3::"DevicePlatform", $4, $5, $5)`,
    [profile, `ExponentPushToken[${randomUUID()}]`, platform, name, dead ? new Date() : null],
  );

const session = (profile: string, version: string, seen = new Date()) =>
  client.query(
    `INSERT INTO public.device_sessions (profile_id, device_id, platform, app_version, last_seen_at)
     VALUES ($1, $2, 'android', $3, $4)`,
    [profile, randomUUID(), version, seen],
  );

beforeAll(async () => {
  client = await connect();
  before = await summary();
  beforeAll_ = await summary(true);
  for (const id of people) {
    await client.query(`INSERT INTO public.profiles (id, display_name) VALUES ($1, $2)`, [
      id,
      `notif ${tag}`,
    ]);
  }
  await client.query(`INSERT INTO public.test_accounts (user_id) VALUES ($1)`, [test]);

  await token(on, 'android', `${tag}'s Pixel 7`);
  await token(on, 'ios', `iPhone de ${tag}`);
  await token(gone, 'android', 'Pixel 6', true);
  await token(test, 'android', 'Pixel 8');

  await session(on, `9.${tag.length}.1`);
  await session(off, '1.0.0');
  await session(gone, '1.0.0', new Date(Date.now() - 30 * 86_400_000));
  await session(test, '1.0.0');

  // The person with a token: two delivered, one real failure (Expo refused it
  // twice), one switched off by a setting, one not claimed yet.
  await notify(on, 'sent');
  await notify(on, 'sent', 0, 'sent');
  await notify(on, 'failed', 2);
  await notify(on, 'suppressed');
  await notify(on, null);
  // No device: closed by the claim without a try, the email went instead.
  await notify(off, 'failed', 0, 'sent');
  await notify(gone, 'failed', 0, 'suppressed');
  // A test account: left out unless asked.
  await notify(test, 'sent');
});

afterAll(async () => {
  await client?.query(`DELETE FROM public.notifications WHERE profile_id = ANY($1)`, [people]);
  await client?.query(`DELETE FROM public.push_tokens WHERE profile_id = ANY($1)`, [people]);
  await client?.query(`DELETE FROM public.device_sessions WHERE profile_id = ANY($1)`, [people]);
  await client?.query(`DELETE FROM public.test_accounts WHERE user_id = $1`, [test]);
  await client?.query(`DELETE FROM public.profiles WHERE id = ANY($1)`, [people]);
  await client?.end();
});

describe('waves_admin_notif_summary', () => {
  it('splits delivered, real failures and no-token rows by push_attempts', async () => {
    expect(diff(before, await summary())).toEqual({
      people_on: 1,
      active_people: 2,
      active_people_on: 1,
      created: 7,
      delivered: 2,
      failed_with_token: 1,
      no_token: 2,
      suppressed: 1,
      not_sent: 1,
      emails_sent: 2,
    });
  });

  it('takes test accounts in only when asked', async () => {
    const d = diff(beforeAll_, await summary(true));
    expect({ people_on: d.people_on, active_people: d.active_people, created: d.created }).toEqual({
      people_on: 2,
      active_people: 3,
      created: 8,
    });
  });
});

describe('waves_admin_notif_daily', () => {
  it('has one row per day, today last, clamped to 1..365', async () => {
    const { rows } = await client.query(`SELECT * FROM public.waves_admin_notif_daily(7)`);
    expect(rows).toHaveLength(7);
    expect(
      (await client.query(`SELECT * FROM public.waves_admin_notif_daily(0)`)).rows,
    ).toHaveLength(1);
    expect(
      (await client.query(`SELECT * FROM public.waves_admin_notif_daily(9999)`)).rows,
    ).toHaveLength(365);
    expect(Number(rows[6].delivered)).toBeGreaterThanOrEqual(2);
    expect(Number(rows[6].no_token)).toBeGreaterThanOrEqual(2);
    expect(Number(rows[6].failed_with_token)).toBeGreaterThanOrEqual(1);
  });
});

describe('waves_admin_notif_by_kind', () => {
  it('counts each kind the same way as the summary', async () => {
    const { rows } = await client.query(`SELECT * FROM public.waves_admin_notif_by_kind(7)`);
    const mine = rows.find((r) => r.kind === tag);
    expect(
      Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, k === 'kind' ? v : Number(v)])),
    ).toEqual({
      kind: tag,
      created: 7,
      people: 3,
      delivered: 2,
      failed_with_token: 1,
      no_token: 2,
      suppressed: 1,
      emails_sent: 2,
    });
  });
});

describe('waves_admin_notif_devices', () => {
  const by = async (dim: string, includeTest = false) =>
    (
      await client.query(`SELECT * FROM public.waves_admin_notif_devices($1, $2, 50)`, [
        dim,
        includeTest,
      ])
    ).rows;

  it('cuts device names to the model, never the owner', async () => {
    const values = (await by('model')).map((r) => r.value as string);
    expect(values).toEqual(expect.arrayContaining(['android · Pixel 7', 'ios · iPhone']));
    expect(values.some((v) => v.includes(tag))).toBe(false);
    // The dead token and the test account's token are not live devices here.
    expect(values).not.toContain('android · Pixel 6');
    expect(values).not.toContain('android · Pixel 8');
    expect((await by('model', true)).map((r) => r.value)).toContain('android · Pixel 8');
  });

  it('gives the app versions of people with a live token', async () => {
    const versions = await by('app_version');
    expect(versions.find((r) => r.value === `9.${tag.length}.1`)).toMatchObject({ devices: '1' });
  });

  it('splits by platform and refuses an unknown dimension', async () => {
    expect((await by('platform')).map((r) => r.value)).toEqual(
      expect.arrayContaining(['android', 'ios']),
    );
    expect(await by('expo_push_token')).toEqual([]);
  });

  it('never returns a token or install secret', async () => {
    const { rows } = await client.query(
      `SELECT string_agg(value, ' ') AS all FROM public.waves_admin_notif_devices('model', true, 50)`,
    );
    expect(rows[0].all).not.toMatch(/ExponentPushToken/);
  });
});

describe('waves_admin_user_notif', () => {
  it("gives one person's devices, counts and last delivered push", async () => {
    const { rows } = await client.query(`SELECT public.waves_admin_user_notif($1, 7) AS v`, [on]);
    const v = rows[0].v;
    expect(v).toMatchObject({ created: 5, delivered: 2, failed_with_token: 1, no_token: 0 });
    expect(v.last_delivered_at).toBeTruthy();
    expect(v.devices.map((d: { model: string }) => d.model).sort()).toEqual(['Pixel 7', 'iPhone']);
    expect(JSON.stringify(v)).not.toMatch(/ExponentPushToken|install_secret/);

    const { rows: none } = await client.query(`SELECT public.waves_admin_user_notif($1, 7) AS v`, [
      off,
    ]);
    expect(none[0].v).toMatchObject({ devices: [], no_token: 1, last_delivered_at: null });
  });
});

describe('access', () => {
  it('is for the service role only', async () => {
    const calls = [
      `SELECT * FROM public.waves_admin_notif_summary(7)`,
      `SELECT * FROM public.waves_admin_notif_daily(7)`,
      `SELECT * FROM public.waves_admin_notif_by_kind(7)`,
      `SELECT * FROM public.waves_admin_notif_devices('model')`,
      `SELECT public.waves_admin_user_notif('${on}', 7)`,
      `SELECT public.waves_admin_notif_model('x')`,
    ];
    for (const role of ['anon', 'authenticated']) {
      for (const sql of calls) {
        await client.query('BEGIN');
        try {
          await client.query(`SET LOCAL ROLE ${role}`);
          await expectDenied(client.query(sql));
        } finally {
          await client.query('ROLLBACK');
        }
      }
    }
  });
});
