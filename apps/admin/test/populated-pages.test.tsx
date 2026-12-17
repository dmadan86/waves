import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fixtures, installMocks } from './support/adminMocks';
import { html } from './support/render';

beforeAll(installMocks);
beforeEach(() => {
  fixtures.error = undefined;
  fixtures.rows = {
    waves_admin_users: {
      total: 1,
      test_total: 0,
      rows: [
        {
          id: 'user-1',
          display_name: 'Riya Sample',
          email: 'riya@example.test',
          country: 'IN',
          is_anonymous: false,
          is_plus: true,
          trial_until: null,
          created_at: '2026-12-01T00:00:00Z',
          last_seen_at: '2026-12-16T00:00:00Z',
          app_version: '1.4.1',
          platform: 'android',
        },
      ],
    },
    feature_flags: [
      {
        key: 'new_dashboard',
        description: 'Dashboard experiment',
        enabled: true,
        rollout_percent: 25,
        variants: [],
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    campaigns: [
      {
        id: 'campaign-1',
        name: 'winter_launch',
        title: 'Winter launch',
        body: 'A winter update',
        cta_label: 'Explore',
        promo_code: null,
        starts_at: '2026-12-01T00:00:00Z',
        ends_at: '2026-12-31T00:00:00Z',
        audience_countries: ['IN'],
        holdout_percent: 0,
      },
    ],
    country_settings: [{ code: 'IN', enabled: true }],
    app_config: [
      {
        key: 'max_upload_mb',
        value: 25,
        description: 'Upload size',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    packs: [
      {
        id: 'pack-1',
        slug: 'starter',
        title: 'Starter guide',
        summary: 'Sample pack',
        entries: [],
        status: 'published',
        version: 1,
        install_count: 9,
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    app_notices: [
      {
        id: 'notice-1',
        kind: 'notice',
        starts_at: '2026-12-01T00:00:00Z',
        ends_at: null,
        visible_from: '2026-12-01T00:00:00Z',
        visible_until: '2027-01-01T00:00:00Z',
        platforms: ['android'],
        countries: ['IN'],
        body: { en: 'Scheduled maintenance' },
        note: 'December maintenance',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
  };
});

async function page(path: string, params: Record<string, string> = {}) {
  const mod = (await import(`../src/app/${path}/page`)) as { default: (p: unknown) => unknown };
  return html(
    (await mod.default({
      searchParams: Promise.resolve(params),
      params: Promise.resolve({ id: 'user-1' }),
    })) as never,
  );
}

describe('populated admin pages', () => {
  it('shows a populated user row and country/platform details', async () => {
    const out = await page('users');
    expect(out).toContain('Riya Sample');
    expect(out).toContain('riya@example.test');
    expect(out).toContain('Android');
  });
  it('shows campaign, flag, country, config, pack, and notice fixture data', async () => {
    const cases: [string, string][] = [
      ['campaigns', 'Winter launch'],
      ['flags', 'new_dashboard'],
      ['countries', 'India'],
      ['config', 'max_upload_mb'],
      ['packs', 'Starter guide'],
      ['notices', 'December maintenance'],
    ];
    for (const [route, text] of cases) expect(await page(route)).toContain(text);
  });
});
