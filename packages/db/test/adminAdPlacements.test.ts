/** waves_admin_ad_placements: requests = shown + failed, and test accounts are left out unless asked for. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied, seedGroup } from './helpers';

let client: Client;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});

type Row = Record<string, string> | undefined;
const rowFor = async (placement: string, includeTest: boolean): Promise<Row> =>
  (
    await client.query(
      'SELECT * FROM public.waves_admin_ad_placements(30, $1) WHERE placement = $2',
      [includeTest, placement],
    )
  ).rows[0];
const diff = (a: Row, b: Row, key: string) => Number(a?.[key] ?? 0) - Number(b?.[key] ?? 0);

describe('waves_admin_ad_placements', () => {
  it('counts requests as shown + failed and hides test accounts by default', async () => {
    const { profileIds } = await seedGroup(client, { memberCount: 2 });
    const [real, test] = profileIds as [string, string];
    await client.query('INSERT INTO public.test_accounts(user_id) VALUES ($1)', [test]);
    const base = await rowFor('home_banner', false);
    const baseAll = await rowFor('home_banner', true);
    const insert = (profile: string, outcome: string) =>
      client.query(
        `INSERT INTO public.ad_events(profile_id, placement, outcome) VALUES ($1, 'home_banner', $2)`,
        [profile, outcome],
      );
    for (const outcome of ['shown', 'shown', 'failed', 'blocked_grace', 'completed'])
      await insert(real, outcome);
    await insert(test, 'shown');

    const after = await rowFor('home_banner', false);
    expect(diff(after, base, 'requests')).toBe(3);
    expect(diff(after, base, 'impressions')).toBe(2);
    expect(diff(after, base, 'failed')).toBe(1);
    expect(diff(after, base, 'completed')).toBe(1);
    expect(diff(await rowFor('home_banner', true), baseAll, 'impressions')).toBe(3);
  });

  it('is closed to signed-in users', async () => {
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL ROLE authenticated');
      const message = await expectDenied(
        client.query('SELECT * FROM public.waves_admin_ad_placements(30, false)'),
      );
      expect(message).toMatch(/permission denied/i);
    } finally {
      await client.query('ROLLBACK');
    }
  });
});
