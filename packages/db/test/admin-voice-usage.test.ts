/**
 * Voice usage for the admin console: the waves_admin_voice_* functions read
 * voice_clip, voice_fix and feature_used(expense_voice) back out of app_events,
 * test accounts left out unless asked, service role only.
 *
 * The table is shared with other suites, so totals are compared as a delta
 * around this suite's own rows, and breakdowns use words unique to this run.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;
const tag = `v${randomUUID().slice(0, 8).replace(/[0-9]/g, 'x')}`;
// A language word no other run uses: two or three letters.
const lt = `q${tag.slice(1, 3).replace(/[0-9]/g, 'x')}`;
const real = randomUUID();
const test = randomUUID();

type Summary = Record<
  'clips' | 'people' | 'signed_in' | 'errors' | 'voice_expenses' | 'new_expenses' | 'fixes',
  number
>;

async function summary(includeTest = false): Promise<Summary> {
  const { rows } = await client.query(`SELECT * FROM public.waves_admin_voice_summary(7, $1)`, [
    includeTest,
  ]);
  return Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, Number(v)])) as Summary;
}

const diff = (a: Summary, b: Summary) =>
  Object.fromEntries(Object.keys(a).map((k) => [k, b[k as keyof Summary] - a[k as keyof Summary]]));

let before: Summary;
let beforeAll_: Summary;
const anonInstall = randomUUID();

beforeAll(async () => {
  client = await connect();
  before = await summary();
  beforeAll_ = await summary(true);
  for (const id of [real, test]) {
    await client.query(`INSERT INTO public.profiles (id, display_name) VALUES ($1, $2)`, [
      id,
      `voice ${tag}`,
    ]);
  }
  await client.query(`INSERT INTO public.test_accounts (user_id) VALUES ($1)`, [test]);
  const ins = (
    profile: string | null,
    name: string,
    props: object,
    platform = 'android',
    install: string = randomUUID(),
  ) =>
    client.query(
      `INSERT INTO public.app_events (install_id, profile_id, name, platform, props) VALUES ($1, $2, $3, $4, $5)`,
      [install, profile, name, platform, JSON.stringify(props)],
    );
  // The real person: three clips (one failed), two on the phone, one in the cloud.
  await ins(real, 'voice_clip', { engine: 'phone', service: tag, make: tag, ms: '400' });
  await ins(real, 'voice_clip', { engine: 'phone', service: tag, make: tag, ms: '800' });
  await ins(real, 'voice_clip', { engine: 'cloud-stream', make: tag, error: tag }, 'ios');
  await ins(real, 'feature_used', { what: 'expense_voice' });
  await ins(real, 'feature_used', { what: 'expense_group' });
  await ins(real, 'feature_used', { what: 'expense_personal' });
  await ins(real, 'voice_fix', { field: 'amount' });
  // Signed out: counts as a person by install, never in the top users.
  await ins(null, 'voice_clip', { engine: 'none', make: tag }, 'android', anonInstall);
  // A test account: left out unless asked.
  await ins(test, 'voice_clip', { engine: 'phone', service: tag, make: tag, ms: '100' });
  await ins(test, 'feature_used', { what: 'expense_voice' });
});

afterAll(async () => {
  await client?.query(
    `DELETE FROM public.app_events WHERE profile_id = ANY($1) OR install_id = $2`,
    [[real, test], anonInstall],
  );
  await client?.query(`DELETE FROM public.test_accounts WHERE user_id = $1`, [test]);
  await client?.query(`DELETE FROM public.profiles WHERE id = ANY($1)`, [[real, test]]);
  await client?.end();
});

describe('waves_admin_voice_summary', () => {
  it('counts clips, people, errors, voice and all new expenses, and fixes', async () => {
    expect(diff(before, await summary())).toEqual({
      clips: 4,
      people: 2,
      signed_in: 1,
      errors: 1,
      voice_expenses: 1,
      new_expenses: 2,
      fixes: 1,
    });
  });

  it('takes test accounts in only when asked', async () => {
    const d = diff(beforeAll_, await summary(true));
    expect({ clips: d.clips, people: d.people, voice_expenses: d.voice_expenses }).toEqual({
      clips: 5,
      people: 3,
      voice_expenses: 2,
    });
  });
});

describe('waves_admin_voice_daily', () => {
  it('has one row per day, today last, with zeros filled in', async () => {
    const { rows } = await client.query(`SELECT * FROM public.waves_admin_voice_daily(7)`);
    expect(rows).toHaveLength(7);
    const { rows: one } = await client.query(`SELECT * FROM public.waves_admin_voice_daily(0)`);
    expect(one).toHaveLength(1);
    const { rows: many } = await client.query(`SELECT * FROM public.waves_admin_voice_daily(9999)`);
    expect(many).toHaveLength(365);
    expect(Number(rows[6].clips)).toBeGreaterThanOrEqual(4);
    expect(Number(rows[6].voice_expenses)).toBeGreaterThanOrEqual(1);
  });
});

describe('waves_admin_voice_engines', () => {
  it('classes engines and gives median and p90 time to first word', async () => {
    const { rows } = await client.query(`SELECT * FROM public.waves_admin_voice_engines(7)`);
    const phone = rows.find((r) => r.engine === 'phone');
    expect(phone.engine_class).toBe('on_device');
    expect(rows.find((r) => r.engine === 'cloud-stream').engine_class).toBe('network');
    expect(rows.find((r) => r.engine === 'none').engine_class).toBe('other');
    // With the test account's 100 ms left out, this run's phone clips are 400 and 800.
    const { rows: mine } = await client.query(
      `SELECT * FROM public.waves_admin_voice_engines(7) WHERE engine = 'phone'`,
    );
    expect(mine[0].median_ms).toBeGreaterThan(0);
    expect(mine[0].p90_ms).toBeGreaterThanOrEqual(mine[0].median_ms);
  });
});

describe('waves_admin_voice_breakdown', () => {
  it('counts by make, service and error', async () => {
    const by = async (dim: string) =>
      (
        await client.query(`SELECT * FROM public.waves_admin_voice_breakdown($1, 7, false, 50)`, [
          dim,
        ])
      ).rows.find((r) => r.value === tag);
    const make = await by('make');
    expect({
      clips: Number(make.clips),
      people: Number(make.people),
      errors: Number(make.errors),
    }).toEqual({ clips: 4, people: 2, errors: 1 });
    expect(Number((await by('service')).clips)).toBe(2);
    expect(Number((await by('error')).clips)).toBe(1);
  });

  it('splits by platform and refuses an unknown dimension', async () => {
    const { rows } = await client.query(
      `SELECT * FROM public.waves_admin_voice_breakdown('platform', 7)`,
    );
    expect(rows.map((r) => r.value)).toEqual(expect.arrayContaining(['android', 'ios']));
    const { rows: none } = await client.query(
      `SELECT * FROM public.waves_admin_voice_breakdown('install_id', 7)`,
    );
    expect(none).toEqual([]);
  });
});

describe('waves_admin_voice_top_users', () => {
  it('lists signed-in people by clips, test accounts out', async () => {
    const { rows } = await client.query(
      `SELECT * FROM public.waves_admin_voice_top_users(7, false, 100)`,
    );
    const me = rows.find((r) => r.profile_id === real);
    expect({
      clips: Number(me.clips),
      voice_expenses: Number(me.voice_expenses),
      fixes: Number(me.fixes),
    }).toEqual({ clips: 3, voice_expenses: 1, fixes: 1 });
    expect(rows.some((r) => r.profile_id === test)).toBe(false);
    expect(rows.some((r) => r.profile_id === null)).toBe(false);
  });
});

describe('waves_admin_user_voice', () => {
  it("gives one person's clips, voice expenses, fixes and last use", async () => {
    const { rows } = await client.query(`SELECT public.waves_admin_user_voice($1, 7) AS v`, [real]);
    expect(rows[0].v).toMatchObject({ clips: 3, voice_expenses: 1, fixes: 1 });
    expect(rows[0].v.last_at).toBeTruthy();
    const { rows: none } = await client.query(`SELECT public.waves_admin_user_voice($1, 7) AS v`, [
      randomUUID(),
    ]);
    expect(none[0].v).toEqual({ clips: 0, voice_expenses: 0, fixes: 0, last_at: null });
  });
});

describe('access', () => {
  it('is for the service role only', async () => {
    const calls = [
      `SELECT * FROM public.waves_admin_voice_summary(7)`,
      `SELECT * FROM public.waves_admin_voice_daily(7)`,
      `SELECT * FROM public.waves_admin_voice_engines(7)`,
      `SELECT * FROM public.waves_admin_voice_breakdown('make', 7)`,
      `SELECT * FROM public.waves_admin_voice_error_langs(7)`,
      `SELECT * FROM public.waves_admin_voice_top_users(7)`,
      `SELECT public.waves_admin_user_voice('${real}', 7)`,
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

describe('language in the voice breakdowns', () => {
  // Inserted here, not above, so the earlier suites' counts stay as they are.
  beforeAll(async () => {
    await client.query(
      `INSERT INTO public.app_events (install_id, profile_id, name, platform, props) VALUES ($1, $2, 'voice_clip', 'ios', $3)`,
      [
        randomUUID(),
        real,
        JSON.stringify({ engine: 'phone', make: tag, error: tag, lang: `${lt}-cn` }),
      ],
    );
  });

  it('breaks clips down by lang, old clips as unknown', async () => {
    const { rows } = await client.query(
      `SELECT * FROM public.waves_admin_voice_breakdown('lang', 7, false, 50)`,
    );
    expect(rows.find((r) => r.value === `${lt}-cn`)).toMatchObject({ clips: '1', errors: '1' });
    expect(rows.find((r) => r.value === 'unknown')).toBeTruthy();
  });

  it('gives error by language, unknown when the clip had none', async () => {
    const { rows } = await client.query(
      `SELECT * FROM public.waves_admin_voice_error_langs(7, false, 100) WHERE error = $1`,
      [tag],
    );
    expect(rows.map((r) => [r.lang, Number(r.clips)]).sort()).toEqual(
      [
        [`${lt}-cn`, 1],
        ['unknown', 1],
      ].sort(),
    );
  });
});
