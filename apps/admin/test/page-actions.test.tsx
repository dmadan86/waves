import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { html } from './support/render';
import {
  UID,
  actionsOf,
  arg,
  db,
  installSupa,
  pageTree,
  queriesOf,
  resetDb,
  submit,
} from './support/supa';

beforeAll(async () => {
  installSupa();
  // The first page import transforms the whole lib graph: pay for it once, outside a test.
  await import('../src/app/users/page.tsx');
}, 120_000);
beforeEach(resetDb);

const denied = { code: '42501', message: 'permission denied' };
const B = '22222222-2222-4222-8222-222222222222';

const pages = import.meta.glob('../src/app/**/page.tsx');

/** Render a page and harvest its server actions. */
async function open(path: string, sp: Record<string, string> = {}, id = UID) {
  const load = pages[`../src/app/${path}/page.tsx`];
  if (!load) throw new Error(`no page ${path}`);
  const tree = await pageTree(load, sp, { id });
  const out = (await html(tree as never)).replaceAll('<!-- -->', '');
  return { out, actions: await actionsOf(tree) };
}

describe('users', () => {
  const rows = [
    {
      id: UID,
      email: 'riya@example.test',
      phone: null,
      email_confirmed: false,
      is_anonymous: false,
      created_at: '2026-12-01T00:00:00Z',
      last_sign_in_at: null,
      display_name: 'Riya',
      country_code: 'IN',
      is_plus: true,
      app_version: '1.4.1',
      platform: 'ios 27.0',
      is_test: true,
    },
    {
      id: B,
      email: null,
      phone: '+911234',
      email_confirmed: false,
      is_anonymous: true,
      created_at: '2026-12-01T00:00:00Z',
      last_sign_in_at: '2026-12-02T00:00:00Z',
      display_name: null,
      country_code: null,
      is_plus: false,
      app_version: null,
      platform: null,
      is_test: false,
    },
  ];

  it('lists people with kind, platform, devices, companies and the guest funnel', async () => {
    db.rpc.waves_admin_users = { data: { total: 60, test_total: 3, rows } };
    db.rpc.waves_admin_guest_funnel = { data: { guests: 10, converted: 4 } };
    db.rpc.waves_admin_dead_push_users = { data: [{ profile_id: B, died_at: '2026-11-01' }] };
    db.tables.groups = { data: [{ created_by: UID }] };
    db.tables.app_events = [
      { data: [{ profile_id: B, app_version: '1.2', platform: 'android' }] },
      { data: [{ profile_id: UID, install_id: 'i1', platform: 'ios' }] },
    ];
    db.tables.subscriptions = {
      data: [{ profile_id: UID, store: 'trial', current_period_end: '2027-01-05T00:00:00Z' }],
    };
    const { out, actions } = await open('users', {
      name: 'Ri',
      country: 'IN',
      test: 'only',
      offset: '25',
    });
    expect(out).toContain('Riya');
    expect(out).toContain('riya@example.test');
    expect(out).toContain('unconfirmed');
    expect(out).toContain('pro trial');
    expect(out).toContain('iOS');
    expect(out).toContain('+911234');
    expect(out).toContain('guest');
    expect(out).toContain('40%');
    expect(db.rpcCalls[0]!.args).toMatchObject({
      p_name_prefix: 'Ri',
      p_country: 'IN',
      p_test: 'only',
      p_offset: 25,
    });
    expect(Object.keys(actions).sort()).toEqual(
      ['confirm', 'filter', 'markByEmail', 'toggleTest', 'upgrade'].sort(),
    );

    expect(await submit(actions.filter, { name: ' x ', country: 'ae', test: 'show' })).toBe(
      '/users?name=x&country=AE&test=show',
    );
    expect(await submit(actions.filter, {})).toBe('/users');
    db.headers.origin = 'https://evil.test';
    expect(await submit(actions.filter, {})).toMatch(/^threw:.*another site/);
    db.headers.origin = 'https://admin.test';

    expect(await submit(actions.confirm, { id: UID, back: '/users?name=x' })).toBe(
      '/users?name=x&done=Email confirmed.',
    );
    expect(db.updatedUsers[0]).toEqual({ id: UID, attrs: { email_confirm: true } });
    expect(await submit(actions.confirm, { id: 'bad', back: '//evil' })).toBe(
      '/users?error=That is not a user id.',
    );

    expect(await submit(actions.toggleTest, { id: UID, mark: '1' })).toBe(
      '/users?done=Marked as test.',
    );
    expect(await submit(actions.toggleTest, { id: UID, mark: '0' })).toBe('/users?done=Unmarked.');
    expect(await submit(actions.toggleTest, { id: 'x' })).toMatch('error=That is not a user id');

    db.rpc.waves_admin_mark_test_by_email = { data: 1 };
    expect(await submit(actions.markByEmail, { pattern: '%@x' })).toBe(
      '/users?done=Marked 1 account as test.',
    );
    db.rpc.waves_admin_mark_test_by_email = { data: 4 };
    expect(await submit(actions.markByEmail, { pattern: '%@x' })).toMatch('Marked 4 accounts');
    db.rpc.waves_admin_mark_test_by_email = { error: denied };
    expect(await submit(actions.markByEmail, { pattern: '%@x' })).toMatch('error=marking failed');

    db.rpc.waves_admin_grant_promo = { data: { ok: true } };
    expect(await submit(actions.upgrade, { id: UID, days: '30' })).toBe('/users?done=Granted.');
    expect(await submit(actions.upgrade, { id: 'x' })).toMatch('error=That is not a profile id');
    expect(db.revalidated).toContain('/users');
  });

  it('says when a filter matches nobody and when nobody has signed up', async () => {
    db.rpc.waves_admin_users = { data: { total: 0, rows: [] } };
    expect((await open('users', { name: 'zzz' })).out).toContain('Nothing matches that filter');
    expect((await open('users')).out).toContain('No signups yet');
  });
});

describe('flags', () => {
  it('shows running flags with results and testers; saves, allows and disallows', async () => {
    db.tables.feature_flags = {
      data: [
        {
          key: 'new_dash',
          description: 'Dashboard',
          enabled: true,
          rollout_percent: 25,
          variants: ['control', 'treatment'],
          updated_at: '2026-12-01',
        },
        {
          key: 'idle',
          description: 'Off one',
          enabled: false,
          rollout_percent: 0,
          variants: ['a', 'b'],
          updated_at: '2026-12-01',
        },
      ],
    };
    db.tables.feature_flag_allowlist = { data: [{ flag_key: 'new_dash', profile_id: UID }] };
    db.tables.profiles = { data: [{ id: UID, display_name: 'Tess' }] };
    db.users = [{ id: UID, email: 'tess@example.test' }];
    db.rpc.waves_admin_flag_results = {
      data: [
        { variant: 'control', people: 10, expenses_created: 5, active_30d: 4 },
        { variant: 'treatment', people: 12, expenses_created: 9, active_30d: 7 },
      ],
    };
    const { out, actions } = await open('flags', { saved: '1' });
    expect(out).toContain('new_dash');
    expect(out).toContain('On · 25%');
    expect(out).toContain('tess@example.test');
    expect(out).toContain('Tess');
    expect(out).toContain('treatment');
    expect(out).toContain('1 running of 2');

    expect(
      await submit(actions.save, {
        key: 'new_dash',
        description: 'd',
        rollout: '50',
        variants: 'a, b',
        enabled: 'on',
      }),
    ).toBe('/flags?saved=1');
    expect(arg(queriesOf('feature_flags', 'upsert')[0], 'upsert')).toMatchObject({
      rollout_percent: 50,
      variants: ['a', 'b'],
      enabled: true,
    });
    expect(await submit(actions.save, { key: 'BAD', variants: 'a,b' })).toMatch(
      '/flags?error=A key is lowercase',
    );
    expect(await submit(actions.allow, { key: 'new_dash', email: 'tess@example.test' })).toBe(
      '/flags?saved=1',
    );
    expect(await submit(actions.allow, { key: 'new_dash', email: 'x' })).toMatch('error=Type');
    expect(await submit(actions.disallow, { key: 'new_dash', profile: UID })).toBe(
      '/flags?saved=1',
    );
    expect(await submit(actions.disallow, { key: 'new_dash', profile: 'x' })).toMatch(
      'error=That is not a user id',
    );
  });

  it('explains an empty switchboard', async () => {
    expect((await open('flags', { error: 'Broke' })).out).toContain('No flags yet');
  });
});

describe('config, services, countries', () => {
  it('config saves a whole number and refuses others', async () => {
    db.tables.app_config = {
      data: [{ key: 'receipt_cap', value: 25, description: 'Cap', updated_at: '2026-12-01' }],
    };
    const { out, actions } = await open('config', { saved: '1' });
    expect(out).toContain('receipt_cap');
    expect(await submit(actions.save, { key: 'receipt_cap', value: '30' })).toBe('/config?saved=1');
    expect(arg(queriesOf('app_config', 'update')[0], 'update')).toMatchObject({ value: 30 });
    expect(await submit(actions.save, { key: 'receipt_cap', value: '' })).toMatch('/config?error=');
    expect(await submit(actions.save, { key: 'receipt_cap', value: '2.5' })).toMatch(
      '/config?error=',
    );
    expect((await open('config')).out.length).toBeGreaterThan(100);
  });

  it('services saves a string knob', async () => {
    db.tables.service_config = {
      data: [
        { key: 'voice_stt_model', value: '', description: 'Model', updated_at: '2026-12-01' },
        { key: 'voice_provider', value: 'groq', description: 'Who', updated_at: '2026-12-01' },
      ],
    };
    const { out, actions } = await open('services', { error: 'x' });
    expect(out).toContain('voice_provider');
    expect(await submit(actions.save, { key: 'voice_provider', value: 'openai' })).toBe(
      '/services?saved=1',
    );
    expect(await submit(actions.save, { key: 'Nope', value: '' })).toMatch('/services?error=');
  });

  it('countries saves every listed country from the checkboxes', async () => {
    db.tables.country_settings = { data: [{ code: 'IN', enabled: false }] };
    const { out, actions } = await open('countries', { saved: '1' });
    expect(out).toContain('India');
    expect(await submit(actions.save, { IN: 'on' })).toBe('/countries?saved=1');
    const rows = arg(queriesOf('country_settings', 'upsert')[0], 'upsert') as {
      code: string;
      enabled: boolean;
    }[];
    expect(rows.find((r) => r.code === 'IN')!.enabled).toBe(true);
    expect(rows.find((r) => r.code !== 'IN')!.enabled).toBe(false);
    db.tables['country_settings.upsert'] = { error: denied };
    expect(await submit(actions.save, {})).toMatch('/countries?error=saving country_settings');
  });
});

describe('rate limits', () => {
  it('shows rules and the master switch; toggles and saves', async () => {
    db.tables.rate_limit_settings = { data: { enabled: false } };
    db.tables.rate_limit_rules = {
      data: [
        {
          bucket: 'ask',
          enabled: true,
          max_calls: 5,
          window_seconds: 60,
          updated_at: '2026-12-01',
        },
        {
          bucket: 'sync',
          enabled: false,
          max_calls: 100,
          window_seconds: 3600,
          updated_at: '2026-12-01',
        },
      ],
    };
    const { out, actions } = await open('rate-limits', { saved: '1' });
    expect(out).toContain('ask');
    expect(out).toContain('sync');
    expect(await submit(actions.toggleMaster, { enabled: 'on' })).toBe('/rate-limits?saved=1');
    expect(arg(queriesOf('rate_limit_settings', 'update')[0], 'update')).toMatchObject({
      enabled: true,
    });
    db.tables['rate_limit_settings.update'] = { error: denied };
    expect(await submit(actions.toggleMaster, {})).toMatch('error=saving the master switch');
    expect(
      await submit(actions.saveRule, {
        bucket: 'ask',
        enabled: 'on',
        max_calls: '9',
        window_seconds: '30',
      }),
    ).toBe('/rate-limits?saved=1');
    expect(await submit(actions.saveRule, { bucket: '' })).toMatch('error=A rule needs a bucket');
  });
});

describe('promotions', () => {
  it('lists codes and referrals; creates codes and grants', async () => {
    db.rpc.waves_admin_promo_codes = {
      data: [
        {
          code: 'SPRING26',
          days: 30,
          max_redemptions: 10,
          redeemed: 3,
          note: 'Spring',
          created_at: '2026-12-01',
        },
      ],
    };
    db.rpc.waves_admin_referrals = {
      data: [
        {
          referrer: 'Asha',
          referee: 'Ben',
          created_at: '2026-12-01',
          referrer_days: 7,
          referee_days: 7,
          referrer_credits: 1,
          referee_credits: 1,
        },
      ],
    };
    const { out, actions } = await open('promotions', { done: 'Code created' });
    expect(out).toContain('SPRING26');
    expect(await submit(actions.create, { code: 'winter', days: '10', max: '2', note: 'n' })).toBe(
      '/promotions?done=Code+created',
    );
    expect(arg(queriesOf('promo_codes', 'insert')[0], 'insert')).toMatchObject({
      code: 'WINTER',
      days: 10,
      max_redemptions: 2,
    });
    expect(await submit(actions.create, { code: '!' })).toMatch('/promotions?error=A code is');
    db.rpc.waves_admin_grant_promo = { data: { ok: true } };
    expect(await submit(actions.grant, { profile: UID, days: '30' })).toBe(
      '/promotions?done=Granted.',
    );
    expect(await submit(actions.grant, { profile: 'x' })).toMatch('/promotions?error=');
  });
});

describe('packs and pack requests', () => {
  const entries = [
    { key: 'rent', label: 'Rent', icon: 'restaurant-outline', tint: 'mint', axis: 'expense' },
  ];

  it('packs: lists, saves new and existing, publishes', async () => {
    db.tables.packs = {
      data: [
        {
          id: UID,
          slug: 'starter',
          title: 'Starter guide',
          summary: 'Sample',
          entries,
          status: 'published',
          version: 2,
          install_count: 9,
          updated_at: '2026-12-01',
        },
        {
          id: B,
          slug: 'draft-one',
          title: 'Draft one',
          summary: 'Wip',
          entries: [],
          status: 'draft',
          version: 1,
          install_count: 0,
          updated_at: '2026-12-01',
        },
      ],
    };
    const { out, actions } = await open('packs', { saved: '1' });
    expect(out).toContain('Starter guide');
    expect(out).toContain('Draft one');
    const fields = {
      slug: 'fresh',
      title: 'Fresh',
      summary: 'New',
      entries: JSON.stringify(entries),
      status: 'draft',
    };
    expect(await submit(actions.save, fields)).toBe('/packs?saved=1');
    expect(queriesOf('packs', 'insert')).toHaveLength(1);
    expect(await submit(actions.save, { ...fields, id: UID })).toBe('/packs?saved=1');
    expect(queriesOf('packs', 'update')).toHaveLength(1);
    expect(await submit(actions.save, { ...fields, entries: '{' })).toMatch('error=The entries');
    expect(await submit(actions.publish, { id: UID, status: 'unlisted' })).toBe('/packs?saved=1');
    const statusUpdate = queriesOf('packs', 'update')[1];
    expect(arg(statusUpdate, 'update')).toMatchObject({ status: 'unlisted' });
    expect(arg(statusUpdate, 'eq', 1)).toBe(UID);
    expect(await submit(actions.publish, { id: UID, status: 'bogus' })).toMatch('error=Status');
    expect(queriesOf('packs', 'update')).toHaveLength(2);
  });

  it('pack requests: lists and decides', async () => {
    db.tables.pack_requests = {
      data: [
        { id: UID, body: 'A pack for weddings', status: 'open', created_at: '2026-12-01' },
        { id: B, body: 'Done one', status: 'done', created_at: '2026-11-01' },
      ],
    };
    const { out, actions } = await open('pack-requests', { saved: '1' });
    expect(out).toContain('A pack for weddings');
    expect(await submit(actions.decide, { id: UID, status: 'done' })).toBe(
      '/pack-requests?saved=1',
    );
    expect(arg(queriesOf('pack_requests', 'update')[0], 'update')).toMatchObject({
      status: 'done',
    });
    expect(await submit(actions.decide, { id: UID, status: 'maybe' })).toMatch(
      '/pack-requests?error=',
    );
    expect((await open('pack-requests', { error: 'e' })).out).toContain('e');
  });
});

describe('notices', () => {
  it('lists live and ended notices; posts and ends', async () => {
    db.tables.app_notices = {
      data: [
        {
          id: UID,
          kind: 'maintenance',
          starts_at: '2026-12-01T10:00:00Z',
          ends_at: '2999-12-01T12:00:00Z',
          visible_from: '2026-11-30T00:00:00Z',
          visible_until: null,
          platforms: ['android'],
          countries: ['IN'],
          body: { en: 'Scheduled maintenance', ta: 'பராமரிப்பு' },
          note: 'December window',
          updated_at: '2026-12-01',
        },
        {
          id: B,
          kind: 'notice',
          starts_at: null,
          ends_at: null,
          visible_from: '2026-01-01T00:00:00Z',
          visible_until: '2026-02-01T00:00:00Z',
          platforms: null,
          countries: null,
          body: { en: 'Old news' },
          note: '',
          updated_at: '2026-02-01',
        },
      ],
    };
    const { out, actions } = await open('notices', { saved: '1' });
    expect(out).toContain('December window');
    expect(out).toContain('Old news');
    expect(
      await submit(actions.post, {
        kind: 'notice',
        body_en: 'Hello',
        platform: ['ios', 'android'],
        countries: 'in, ae',
        note: 'n',
      }),
    ).toBe('/notices?saved=1');
    expect(arg(queriesOf('app_notices', 'insert')[0], 'insert')).toMatchObject({
      kind: 'notice',
      platforms: ['ios', 'android'],
      countries: ['IN', 'AE'],
      body: { en: 'Hello' },
    });
    expect(await submit(actions.post, { kind: 'notice' })).toMatch(
      '/notices?error=An announcement',
    );
    expect(await submit(actions.end, { id: UID })).toBe('/notices?saved=1');
    expect(await submit(actions.end, { id: 'x' })).toMatch('/notices?error=That is not a notice');
  });
});

describe('releases', () => {
  it('shows each platform policy and saves through the guards', async () => {
    db.tables.app_releases = {
      data: [
        {
          platform: 'android',
          latest_version: '1.5.0',
          minimum_version: '1.4.0',
          store_url: 'https://play.example',
          message: 'Please update',
          updated_at: '2026-12-01',
        },
        {
          platform: 'ios',
          latest_version: '1.5.0',
          minimum_version: '1.0',
          store_url: 'https://apps.example',
          message: null,
          updated_at: '2026-12-01',
        },
      ],
    };
    db.tables.device_sessions = {
      data: [
        { platform: 'android', app_version: '1.3.0' },
        { platform: 'android', app_version: '1.5.0' },
        { platform: 'ios', app_version: '1.5.0' },
      ],
    };
    const { out, actions } = await open('releases', { saved: '1' });
    expect(out).toContain('1.5.0');
    expect(out).toContain('Please update');
    db.tables['app_releases.select'] = { data: { minimum_version: '1.4.0' } };
    const fields = {
      platform: 'android',
      latest: '1.5.0',
      minimum: '1.4.0',
      store_url: 'https://play.example',
      message: '',
      confirm_minimum: '',
    };
    expect(await submit(actions.save, fields)).toBe('/releases?saved=1');
    expect(await submit(actions.save, { ...fields, minimum: '1.5.0' })).toMatch(
      '/releases?error=Raising the minimum',
    );
  });
});

describe('campaigns', () => {
  it('shows a campaign with funnel, revenue lift and email stats; creates and broadcasts', async () => {
    db.tables.campaigns = {
      data: [
        {
          id: UID,
          name: 'winter_launch',
          title: 'Winter launch',
          body: 'A winter update',
          cta_label: 'Explore',
          promo_code: 'WINTER',
          starts_at: '2026-01-01T00:00:00Z',
          ends_at: '2999-01-01T00:00:00Z',
          audience_countries: ['IN'],
          holdout_percent: 10,
        },
        {
          id: B,
          name: 'old',
          title: 'Old one',
          body: '',
          cta_label: '',
          promo_code: null,
          starts_at: '2025-01-01T00:00:00Z',
          ends_at: '2025-02-01T00:00:00Z',
          audience_countries: null,
          holdout_percent: 5,
        },
      ],
    };
    db.rpc.waves_admin_promo_codes = { data: [{ code: 'WINTER', days: 30 }] };
    db.rpc.waves_admin_campaign_funnel = {
      data: [
        { cohort: 'targeted', people: 90, seen: 60, redeemed: 10, paid: 5 },
        { cohort: 'holdout', people: 10, seen: 0, redeemed: 0, paid: 0 },
      ],
    };
    db.rpc.waves_admin_campaign_revenue = {
      data: [
        { cohort: 'targeted', currency: 'INR', payers: 5, revenue_minor: '50000' },
        { cohort: 'holdout', currency: 'INR', payers: 1, revenue_minor: '1000' },
      ],
    };
    db.rpc.waves_admin_campaign_email_stats = {
      data: [
        { status: 'sent', count: 40 },
        { status: 'failed', count: 2 },
      ],
    };
    const { out, actions } = await open('campaigns', { done: 'ok' });
    expect(out).toContain('Winter launch');
    expect(out).toContain('Old one');
    expect(out).toContain('WINTER');

    expect(
      await submit(actions.create, {
        name: 'n',
        title: 'T',
        body: 'b',
        cta: 'Go',
        code: '',
        ends: '2027-01-01',
        countries: 'in, ae',
        holdout: '10',
      }),
    ).toBe('/campaigns?done=Campaign+created');
    expect(arg(queriesOf('campaigns', 'insert')[0], 'insert')).toMatchObject({
      audience_countries: ['IN', 'AE'],
      promo_code: null,
    });
    expect(await submit(actions.create, { title: 'T', ends: '2027-01-01', holdout: '0' })).toMatch(
      '/campaigns?error=A 0% holdout',
    );

    db.invoke = { data: { sent: 4, failed: 1, retry: 0, more: true }, error: null };
    expect(await submit(actions.broadcast, { id: UID })).toBe(
      '/campaigns?done=Sent 4, 1 failed · more to send, press again',
    );
    db.invoke = { data: { sent: 4, failed: 0, retry: 0, more: false }, error: null };
    expect(await submit(actions.broadcast, { id: UID })).toBe('/campaigns?done=Sent 4, 0 failed');
    expect(await submit(actions.broadcast, { id: 'x' })).toBe(
      '/campaigns?error=That is not a campaign id.',
    );
  });

  it('explains an empty campaign list', async () => {
    expect((await open('campaigns', { error: 'nope' })).out).toContain('nope');
  });
});

describe('import report detail', () => {
  const report = {
    id: UID,
    profile_id: B,
    created_at: '2026-12-01T10:00:00Z',
    source: 'statement',
    file_name: 'stmt.csv',
    mime: 'text/csv',
    size_bytes: '2048',
    redacted: true,
    error_stage: 'parse',
    error_code: 'errUnknown',
    error_message: 'unknown layout',
    app_version: '1.2.3',
    platform: 'android',
    locale: 'en',
    status: 'investigating',
    admin_note: 'looking',
    expires_at: '2999-01-01T00:00:00Z',
    sha256: 'a'.repeat(64),
    r2_key: 'import-reports/p1/r1.csv',
    updated_at: '2026-12-02T00:00:00Z',
  };

  it('is a 404 for a bad id or a missing report', async () => {
    await expect(open('import-reports/[id]', {}, 'nope')).rejects.toThrow('notFound');
    db.rpc.waves_admin_import_report = { data: null };
    await expect(open('import-reports/[id]')).rejects.toThrow('notFound');
  });

  it('shows the report and runs download, triage and delete', async () => {
    db.rpc.waves_admin_import_report = { data: report };
    const { out, actions } = await open('import-reports/[id]', { saved: '1' });
    expect(out).toContain('stmt.csv');
    expect(out).toContain('unknown layout');
    expect(out).toContain('2 KB');
    expect(out).toContain('looking');
    expect(Object.keys(actions).sort()).toEqual(['download', 'remove', 'triage']);

    let reply = () => new Response(JSON.stringify({ url: 'https://r2.example/f' }));
    db.fetch = async () => reply();
    expect(await submit(actions.download, {})).toBe('https://r2.example/f');
    reply = () => new Response('{}', { status: 500 });
    expect(await submit(actions.download, {})).toMatch(
      `/import-reports/${UID}?error=import-report download failed`,
    );

    expect(await submit(actions.triage, { status: 'fixed', note: ' done ' })).toBe(
      `/import-reports/${UID}?saved=1`,
    );
    expect(db.rpcCalls.at(-1)).toEqual({
      fn: 'waves_admin_import_report_update',
      args: { p_id: UID, p_status: 'fixed', p_note: 'done' },
    });
    expect(await submit(actions.triage, { status: 'nah' })).toMatch(
      `/import-reports/${UID}?error=`,
    );

    expect(await submit(actions.remove, {})).toBe(
      `/import-reports/${UID}?error=Tick the box to confirm the delete.`,
    );
    reply = () => new Response(JSON.stringify({ deleted: true }));
    expect(await submit(actions.remove, { confirm: 'yes' })).toBe('/import-reports');
  });
});

describe('feedback board', () => {
  it('lists posts and entries; changes status, deletes and publishes', async () => {
    db.rpc.waves_admin_feedback_list = {
      data: {
        total: 1,
        items: [
          {
            id: UID,
            title: 'Dark mode please',
            body: '',
            category: 'feature',
            status: 'under_review',
            vote_count: 7,
            comment_count: 2,
            created_at: '2026-12-01T00:00:00Z',
            author: 'Riya',
          },
        ],
      },
    };
    db.rpc.waves_admin_changelog_list = {
      data: {
        total: 1,
        items: [
          {
            id: B,
            title: 'Voice fixes',
            body: '',
            published_at: '2026-12-02T00:00:00Z',
            posts: [],
          },
        ],
      },
    };
    const { out, actions } = await open('board', { saved: '1' });
    expect(out).toContain('Dark mode please');
    expect(out).toContain('Voice fixes');
    expect(await submit(actions.status, { id: UID, status: 'planned' })).toBe('/board?saved=1');
    expect(db.rpcCalls.find((c) => c.fn === 'waves_admin_feedback_set_status')?.args).toEqual({
      p_id: UID,
      p_status: 'planned',
    });
    expect(await submit(actions.status, { id: UID, status: 'bogus' })).toMatch(
      '/board?error=Unknown',
    );
    expect(await submit(actions.removePost, { id: UID })).toBe('/board?saved=1');
    expect(await submit(actions.publish, { title: 'Hi', body: '- a', post_ids: UID })).toBe(
      '/board?saved=1',
    );
    expect(await submit(actions.publish, { title: '', body: '' })).toMatch('/board?error=A title');
    expect(await submit(actions.removeEntry, { id: B })).toBe('/board?saved=1');
  });
});
