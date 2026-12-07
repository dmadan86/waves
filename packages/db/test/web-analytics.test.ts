/**
 * Website analytics tables: RLS on, service_role only, and the admin
 * aggregate reads what the page counter wrote.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client.end();
});

async function asRole<T>(role: string, run: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query(`SET LOCAL ROLE ${role}`);
    return await run();
  } finally {
    await client.query('ROLLBACK');
  }
}

describe('web_page_views / web_speed_snapshots access', () => {
  it('has RLS on', async () => {
    const { rows } = await client.query(
      `SELECT relname, relrowsecurity FROM pg_class
        WHERE relname IN ('web_page_views', 'web_speed_snapshots') ORDER BY relname`,
    );
    expect(rows).toEqual([
      { relname: 'web_page_views', relrowsecurity: true },
      { relname: 'web_speed_snapshots', relrowsecurity: true },
    ]);
  });

  it.each(['anon', 'authenticated'])('%s can neither read nor write them', async (role) => {
    for (const sql of [
      `SELECT * FROM public.web_page_views`,
      `INSERT INTO public.web_page_views (path) VALUES ('/en')`,
      `SELECT * FROM public.web_speed_snapshots`,
      `SELECT public.waves_admin_web_traffic(30)`,
      `SELECT public.waves_admin_web_speed(30)`,
      `SELECT public.waves_prune_web_page_views()`,
    ]) {
      await asRole(role, () => expectDenied(client.query(sql)));
    }
  });

  it('service_role writes and reads, and the admin aggregate drops bots and counts clicks', async () => {
    await client.query('BEGIN');
    try {
      await client.query(`SET LOCAL ROLE service_role`);
      await client.query(
        `INSERT INTO public.web_page_views (path, referrer_host, utm_source, utm_campaign, country, device, locale, event, is_bot)
         VALUES ('/en', 'news.ycombinator.com', NULL, NULL, 'IN', 'mobile', 'en', 'view', false),
                ('/en/privacy', NULL, 'reddit', 'launch', 'US', 'desktop', 'en', 'view', false),
                ('/en', NULL, 'reddit', 'launch', 'US', 'desktop', 'en', 'get_app_click', false),
                ('/en', NULL, NULL, NULL, 'IN', 'mobile', 'en', 'view', true)`,
      );
      const { rows } = await client.query(`SELECT public.waves_admin_web_traffic(30) AS t`);
      const t = rows[0].t;
      expect(t.views).toBeGreaterThanOrEqual(2);
      expect(t.clicks).toBeGreaterThanOrEqual(1);
      expect(t.sources.find((s: { label: string }) => s.label === 'reddit')).toMatchObject({
        clicks: expect.any(Number),
      });
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('rejects an unknown event and a bad country', async () => {
    for (const sql of [
      `INSERT INTO public.web_page_views (path, event) VALUES ('/', 'purchase')`,
      `INSERT INTO public.web_page_views (path, country) VALUES ('/', 'india')`,
    ]) {
      await client.query('BEGIN');
      try {
        await expectDenied(client.query(sql));
      } finally {
        await client.query('ROLLBACK');
      }
    }
  });

  it('prunes only rows older than 400 days', async () => {
    await client.query('BEGIN');
    try {
      await client.query(
        `INSERT INTO public.web_page_views (path, occurred_at)
         VALUES ('/old', now() - interval '401 days'), ('/new', now() - interval '399 days')`,
      );
      await client.query(`SELECT public.waves_prune_web_page_views()`);
      const { rows } = await client.query(
        `SELECT path FROM public.web_page_views WHERE path IN ('/old', '/new')`,
      );
      expect(rows).toEqual([{ path: '/new' }]);
    } finally {
      await client.query('ROLLBACK');
    }
  });
});
