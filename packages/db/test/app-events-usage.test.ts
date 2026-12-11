/**
 * Usage analytics: `screen_viewed` and `feature_used` land in `app_events` with
 * route templates and fixed words only, and the admin functions read them back
 * with test accounts left out.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;
const tag = randomUUID().slice(0, 8);
// Unique per run, so the counts below are this suite's own whatever else is in the table.
const screen = `u${tag.replace(/[0-9]/g, 'x')}`;

beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client?.query(
    `DELETE FROM public.app_events WHERE props ->> 'screen' LIKE $1 OR props ->> 'from' LIKE $1`,
    [`${screen}%`],
  );
  await client?.end();
});

async function track(installId: string, name: string, props: unknown): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT public.waves_track_event($1, $2, 'ios', '1.4.0', $3) AS ok`,
    [installId, name, JSON.stringify(props)],
  );
  return rows[0].ok;
}

const stored = async (installId: string) =>
  (
    await client.query(
      'SELECT name, props FROM public.app_events WHERE install_id = $1 ORDER BY id',
      [installId],
    )
  ).rows;

describe('usage events in waves_track_event', () => {
  it('keeps a route template and the previous one', async () => {
    const id = randomUUID();
    expect(
      await track(id, 'screen_viewed', { screen: `${screen}/[id]/settings`, from: `${screen}-a` }),
    ).toBe(true);
    expect((await stored(id))[0].props).toEqual({
      screen: `${screen}/[id]/settings`,
      from: `${screen}-a`,
    });
  });

  it('drops a screen or from holding an id, a name, or a digit run', async () => {
    const id = randomUUID();
    await track(id, 'screen_viewed', {
      screen: `${screen}/${randomUUID()}`,
      from: `${screen}/Goa trip`,
    });
    await track(id, 'screen_viewed', { screen: `${screen}/12345` });
    await track(id, 'screen_viewed', { screen: `${screen}/[id]`, what: 'x y', amount: '500' });
    const rows = await stored(id);
    expect(rows[0].props).toEqual({});
    expect(rows[1].props).toEqual({});
    expect(rows[2].props).toEqual({ screen: `${screen}/[id]` });
  });

  it('takes feature_used with a fixed word', async () => {
    const id = randomUUID();
    expect(await track(id, 'feature_used', { what: 'settle_up' })).toBe(true);
    expect((await stored(id))[0].props).toEqual({ what: 'settle_up' });
  });
});

describe('usage admin functions', () => {
  const real = randomUUID();
  const test = randomUUID();

  beforeAll(async () => {
    for (const id of [real, test]) {
      await client.query(`INSERT INTO public.profiles (id, display_name) VALUES ($1, $2)`, [
        id,
        `usage ${tag}`,
      ]);
    }
    await client.query(`INSERT INTO public.test_accounts (user_id) VALUES ($1)`, [test]);
    const ins = (profile: string, name: string, props: object, platform = 'ios') =>
      client.query(
        `INSERT INTO public.app_events (install_id, profile_id, name, platform, props) VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), profile, name, platform, JSON.stringify(props)],
      );
    await ins(real, 'screen_viewed', { screen: `${screen}-home`, from: `${screen}-friends` });
    await ins(real, 'screen_viewed', { screen: `${screen}-home`, from: `${screen}-friends` });
    await ins(real, 'screen_viewed', { screen: `${screen}-friends` }, 'android');
    await ins(test, 'screen_viewed', { screen: `${screen}-home`, from: `${screen}-friends` });
    await ins(real, 'feature_used', { what: `${screen}-feat` });
    await ins(test, 'feature_used', { what: `${screen}-feat` });
  });
  afterAll(async () => {
    await client.query(`DELETE FROM public.app_events WHERE profile_id = ANY($1)`, [[real, test]]);
    await client.query(`DELETE FROM public.test_accounts WHERE user_id = $1`, [test]);
    await client.query(`DELETE FROM public.profiles WHERE id = ANY($1)`, [[real, test]]);
  });

  const mine = <T extends Record<string, unknown>>(rows: T[], key: keyof T) =>
    rows.filter((r) => String(r[key]).startsWith(screen));

  it('counts screens, leaving test accounts out unless asked', async () => {
    const out = await client.query(`SELECT * FROM public.waves_admin_usage_screens(7)`);
    const home = mine(out.rows, 'screen').find((r) => r.screen === `${screen}-home`);
    expect({ views: Number(home.views), users: Number(home.users) }).toEqual({
      views: 2,
      users: 1,
    });
    const all = await client.query(`SELECT * FROM public.waves_admin_usage_screens(7, true)`);
    expect(Number(all.rows.find((r) => r.screen === `${screen}-home`).views)).toBe(3);
  });

  it('counts features and paths', async () => {
    const f = await client.query(`SELECT * FROM public.waves_admin_usage_features(7)`);
    const feat = f.rows.find((r) => r.what === `${screen}-feat`);
    expect({ uses: Number(feat.uses), users: Number(feat.users) }).toEqual({ uses: 1, users: 1 });
    const p = await client.query(`SELECT * FROM public.waves_admin_usage_paths(7)`);
    const move = p.rows.find((r) => r.to_screen === `${screen}-home`);
    expect({ from: move.from_screen, moves: Number(move.moves) }).toEqual({
      from: `${screen}-friends`,
      moves: 2,
    });
  });

  it('splits by platform', async () => {
    const { rows } = await client.query(`SELECT * FROM public.waves_admin_usage_by_platform(7)`);
    expect(rows.map((r) => r.platform)).toEqual(expect.arrayContaining(['ios', 'android']));
  });

  it("gives one person's top screens and features", async () => {
    const { rows } = await client.query(`SELECT public.waves_admin_user_usage($1, 7) AS u`, [real]);
    expect(rows[0].u.screens[0]).toEqual({ screen: `${screen}-home`, views: 2 });
    expect(rows[0].u.features).toEqual([{ what: `${screen}-feat`, uses: 1 }]);
  });

  it('is for the service role only', async () => {
    for (const role of ['anon', 'authenticated']) {
      await client.query('BEGIN');
      try {
        await client.query(`SET LOCAL ROLE ${role}`);
        await expectDenied(client.query(`SELECT * FROM public.waves_admin_usage_screens(7)`));
      } finally {
        await client.query('ROLLBACK');
      }
    }
  });
});

describe('voice_clip lang in waves_track_event', () => {
  it('keeps a BCP-47 tag and drops junk', async () => {
    const good = randomUUID();
    await track(good, 'voice_clip', { engine: 'phone', lang: 'zh-hans-cn' });
    expect((await stored(good))[0].props).toEqual({ engine: 'phone', lang: 'zh-hans-cn' });
    for (const lang of ['EN-US', 'e', 'en_US', 'en-us-abcdefghij', 'en us', '12-34', 5]) {
      const id = randomUUID();
      await track(id, 'voice_clip', { engine: 'phone', lang });
      expect((await stored(id))[0].props).toEqual({ engine: 'phone' });
    }
  });
});
