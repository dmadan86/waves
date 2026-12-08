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

// Paid events get their own row per currency, so a placement can span several rows.
type Row = Record<string, string>[];
const rowFor = async (placement: string, includeTest: boolean): Promise<Row> =>
  (
    await client.query(
      'SELECT * FROM public.waves_admin_ad_placements(30, $1) WHERE placement = $2',
      [includeTest, placement],
    )
  ).rows;
const total = (rows: Row, key: string, currency?: string) =>
  rows
    .filter((r) => currency === undefined || r.currency === currency)
    .reduce((s, r) => s + Number(r[key] ?? 0), 0);
const diff = (a: Row, b: Row, key: string, currency?: string) =>
  total(a, key, currency) - total(b, key, currency);

describe('waves_admin_ad_placements', () => {
  it('counts requests as shown + failed and hides test accounts by default', async () => {
    const { profileIds } = await seedGroup(client, { memberCount: 2 });
    const [real, test] = profileIds as [string, string];
    await client.query('INSERT INTO public.test_accounts(user_id) VALUES ($1)', [test]);
    const base = await rowFor('home_banner', false);
    const baseAll = await rowFor('home_banner', true);
    const insert = (profile: string, outcome: string, detail: string | null = null) =>
      client.query(
        `INSERT INTO public.ad_events(profile_id, placement, outcome, detail) VALUES ($1, 'home_banner', $2, $3)`,
        [profile, outcome, detail],
      );
    for (const outcome of ['shown', 'shown', 'failed', 'blocked_grace', 'completed', 'clicked'])
      await insert(real, outcome);
    await insert(real, 'paid', 'micros=1500000;cur=USD;prec=1');
    await insert(real, 'paid', 'micros=500000;cur=USD;prec=1');
    await insert(real, 'paid', 'micros=2000000;cur=INR;prec=1');
    await insert(test, 'shown');
    await insert(test, 'clicked');
    await insert(test, 'paid', 'micros=9000000;cur=USD');

    const after = await rowFor('home_banner', false);
    expect(diff(after, base, 'requests')).toBe(3);
    expect(diff(after, base, 'impressions')).toBe(2);
    expect(diff(after, base, 'failed')).toBe(1);
    expect(diff(after, base, 'completed')).toBe(1);
    expect(diff(after, base, 'clicks')).toBe(1);
    expect(diff(after, base, 'revenue_micros', 'USD')).toBe(2_000_000);
    expect(diff(after, base, 'revenue_micros', 'INR')).toBe(2_000_000);
    const withTest = await rowFor('home_banner', true);
    expect(diff(withTest, baseAll, 'impressions')).toBe(3);
    expect(diff(withTest, baseAll, 'clicks')).toBe(2);
    expect(diff(withTest, baseAll, 'revenue_micros', 'USD')).toBe(11_000_000);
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
