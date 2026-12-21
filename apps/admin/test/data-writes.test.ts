import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { creditKnobs } from '../src/lib/ads';
import { UID, arg, db, installSupa, queriesOf, resetDb } from './support/supa';

beforeAll(installSupa);
beforeEach(resetDb);

const load = () => import('../src/lib/data');
const denied = { code: '42501', message: 'permission denied' };
const missingTable = { code: 'PGRST205', message: 'no table' };

describe('feature flags', () => {
  it('saveFlag validates, upserts by key and writes an audit row with the actor', async () => {
    const d = await load();
    const base = { key: 'new_dash', description: 'd', enabled: true, rolloutPercent: 25 };
    await expect(d.saveFlag({ ...base, key: 'Bad Key', variants: ['a', 'b'] })).rejects.toThrow(
      'lowercase letters',
    );
    await expect(
      d.saveFlag({ ...base, rolloutPercent: 101, variants: ['a', 'b'] }),
    ).rejects.toThrow('between 0 and 100');
    await expect(d.saveFlag({ ...base, variants: ['a', 'a'] })).rejects.toThrow('two distinct');

    db.headers['cf-access-authenticated-user-email'] = 'ops@example.test';
    await d.saveFlag({ ...base, variants: ['control', 'treatment'] });
    const up = queriesOf('feature_flags', 'upsert')[0];
    expect(arg(up, 'upsert')).toMatchObject({ key: 'new_dash', rollout_percent: 25 });
    expect(arg(up, 'upsert', 1)).toEqual({ onConflict: 'key' });
    expect(arg(queriesOf('admin_audit', 'insert')[0], 'insert')).toEqual({
      actor: 'ops@example.test',
      action: 'flag.save',
      detail: { key: 'new_dash', enabled: true, rollout_percent: 25 },
    });
  });

  it('saveFlag reports a failed upsert and a failed audit write', async () => {
    const d = await load();
    const input = { key: 'k_one', description: '', enabled: false, rolloutPercent: 0 };
    db.tables['feature_flags.upsert'] = { error: denied };
    await expect(d.saveFlag({ ...input, variants: ['a', 'b'] })).rejects.toThrow(
      'saving k_one failed: permission denied',
    );
    db.tables['feature_flags.upsert'] = {};
    db.tables['admin_audit.insert'] = { error: denied };
    await expect(d.saveFlag({ ...input, variants: ['a', 'b'] })).rejects.toThrow(
      'saved, but writing the audit entry failed',
    );
  });

  it('flags degrades on a missing table and names other failures', async () => {
    const d = await load();
    db.tables.feature_flags = { error: missingTable };
    expect(await d.flags()).toEqual([]);
    db.tables.feature_flags = { error: denied };
    await expect(d.flags()).rejects.toThrow('reading feature_flags failed');
  });

  it('flagAllowlist resolves names and emails for each tester', async () => {
    const d = await load();
    db.tables.feature_flag_allowlist = {
      data: [
        { flag_key: 'a', profile_id: UID },
        { flag_key: 'b', profile_id: UID },
      ],
    };
    db.tables.profiles = { data: [{ id: UID, display_name: 'Tess' }] };
    db.users = [{ id: UID, email: 'tess@example.test' }];
    expect(await d.flagAllowlist()).toEqual([
      { flag_key: 'a', profile_id: UID, email: 'tess@example.test', display_name: 'Tess' },
      { flag_key: 'b', profile_id: UID, email: 'tess@example.test', display_name: 'Tess' },
    ]);
    expect(arg(queriesOf('profiles')[0], 'in', 1)).toEqual([UID]);

    db.tables.feature_flag_allowlist = { error: missingTable };
    expect(await d.flagAllowlist()).toEqual([]);
    db.tables.feature_flag_allowlist = { error: denied };
    await expect(d.flagAllowlist()).rejects.toThrow('reading feature_flag_allowlist failed');
  });

  it('addFlagAllowlist needs an exact account match', async () => {
    const d = await load();
    await expect(d.addFlagAllowlist('k', 'nope')).rejects.toThrow('full email');
    db.users = [{ id: UID, email: 'Tess@Example.test', created_at: '2026-01-01' }];
    await expect(d.addFlagAllowlist('k', 'other@example.test')).rejects.toThrow('No account');
    await d.addFlagAllowlist('k', ' TESS@example.test ');
    expect(arg(queriesOf('feature_flag_allowlist', 'upsert')[0], 'upsert')).toEqual({
      flag_key: 'k',
      profile_id: UID,
    });
    db.tables['feature_flag_allowlist.upsert'] = { error: denied };
    await expect(d.addFlagAllowlist('k', 'tess@example.test')).rejects.toThrow(
      'adding tess@example.test to k failed',
    );
  });

  it('removeFlagAllowlist checks the id and deletes by both keys', async () => {
    const d = await load();
    await expect(d.removeFlagAllowlist('k', 'x')).rejects.toThrow('not a user id');
    await d.removeFlagAllowlist('k', UID);
    const q = queriesOf('feature_flag_allowlist', 'delete')[0]!;
    expect(q.calls.filter(([m]) => m === 'eq').map(([, a]) => a)).toEqual([
      ['flag_key', 'k'],
      ['profile_id', UID],
    ]);
    db.tables['feature_flag_allowlist.delete'] = { error: denied };
    await expect(d.removeFlagAllowlist('k', UID)).rejects.toThrow('removing from k failed');
  });
});

describe('config, countries, services', () => {
  it('saveAppConfig validates and maps a missing key', async () => {
    const d = await load();
    await expect(d.saveAppConfig({ key: 'X', value: 1 })).rejects.toThrow('lowercase');
    await expect(d.saveAppConfig({ key: 'cap', value: 1.5 })).rejects.toThrow('whole number');
    await d.saveAppConfig({ key: 'cap', value: 3 });
    expect(arg(queriesOf('app_config', 'update')[0], 'update')).toMatchObject({ value: 3 });
    db.tables['app_config.update'] = { error: { code: 'PGRST116', message: 'none' } };
    await expect(d.saveAppConfig({ key: 'cap', value: 3 })).rejects.toThrow(
      'no such config key "cap"',
    );
    db.tables['app_config.update'] = { error: denied };
    await expect(d.saveAppConfig({ key: 'cap', value: 3 })).rejects.toThrow('saving cap failed');
    db.tables.app_config = { error: denied };
    await expect(d.appConfig()).rejects.toThrow('reading app_config failed');
  });

  it('saveCountrySettings normalises codes, refuses bad ones, skips an empty write', async () => {
    const d = await load();
    await expect(d.saveCountrySettings([{ code: 'IND', enabled: true }])).rejects.toThrow(
      'not an ISO-3166',
    );
    await d.saveCountrySettings([]);
    expect(db.queries).toHaveLength(0);
    await d.saveCountrySettings([{ code: ' in ', enabled: false }]);
    expect(arg(queriesOf('country_settings', 'upsert')[0], 'upsert')).toMatchObject([
      { code: 'IN', enabled: false },
    ]);
    db.tables['country_settings.upsert'] = { error: denied };
    await expect(d.saveCountrySettings([{ code: 'AE', enabled: true }])).rejects.toThrow(
      'saving country_settings failed',
    );
    db.tables.country_settings = { error: denied };
    await expect(d.countrySettings()).rejects.toThrow('reading country_settings failed');
  });

  it('saveServiceConfig trims, caps the length and maps a missing key', async () => {
    const d = await load();
    await expect(d.saveServiceConfig({ key: '1x', value: '' })).rejects.toThrow('lowercase');
    await expect(d.saveServiceConfig({ key: 'stt', value: 'x'.repeat(201) })).rejects.toThrow(
      '200 characters',
    );
    await d.saveServiceConfig({ key: 'stt', value: '  whisper ' });
    expect(arg(queriesOf('service_config', 'update')[0], 'update')).toMatchObject({
      value: 'whisper',
    });
    db.tables['service_config.update'] = { error: { code: 'PGRST116', message: '' } };
    await expect(d.saveServiceConfig({ key: 'stt', value: '' })).rejects.toThrow('no such service');
    db.tables['service_config.update'] = { error: denied };
    await expect(d.saveServiceConfig({ key: 'stt', value: '' })).rejects.toThrow('saving stt');
    db.tables.service_config = { error: missingTable };
    expect(await d.serviceConfig()).toEqual([]);
    db.tables.service_config = { error: denied };
    await expect(d.serviceConfig()).rejects.toThrow('reading service_config failed');
  });
});

describe('promotions and campaigns', () => {
  it('createPromoCode validates and maps a duplicate', async () => {
    const d = await load();
    const ok = { code: ' spring26 ', days: 30, maxRedemptions: 5, note: 'n' };
    await expect(d.createPromoCode({ ...ok, code: 'a!' })).rejects.toThrow('4–24');
    await expect(d.createPromoCode({ ...ok, days: 0 })).rejects.toThrow('between 1 and 3650');
    await expect(d.createPromoCode({ ...ok, maxRedemptions: 0 })).rejects.toThrow('at least once');
    await d.createPromoCode(ok);
    expect(arg(queriesOf('promo_codes', 'insert')[0], 'insert')).toEqual({
      code: 'SPRING26',
      days: 30,
      max_redemptions: 5,
      note: 'n',
    });
    db.tables['promo_codes.insert'] = { error: { code: '23505', message: 'dup' } };
    await expect(d.createPromoCode(ok)).rejects.toThrow('SPRING26 already exists.');
    db.tables['promo_codes.insert'] = { error: denied };
    await expect(d.createPromoCode(ok)).rejects.toThrow('creating SPRING26 failed');
  });

  it('grantPromo turns each verdict into a sentence', async () => {
    const d = await load();
    await expect(d.grantPromo('nope', 30)).rejects.toThrow('not a profile id');
    db.rpc.waves_admin_grant_promo = { data: { ok: true } };
    expect(await d.upgradeUser(` ${UID} `, 30)).toBe('Granted.');
    expect(db.rpcCalls.at(-1)).toEqual({
      fn: 'waves_admin_grant_promo',
      args: { p_profile_id: UID, p_days: 30 },
    });
    for (const [reason, text] of [
      ['NO_SUCH_PROFILE', 'No account has that id.'],
      ['ALREADY_GRANTED_TODAY', 'Grant again tomorrow'],
      ['OTHER', 'OTHER'],
    ]) {
      db.rpc.waves_admin_grant_promo = { data: { ok: false, reason } };
      await expect(d.grantPromo(UID, 1)).rejects.toThrow(text);
    }
    db.rpc.waves_admin_grant_promo = { data: null };
    await expect(d.grantPromo(UID, 1)).rejects.toThrow('UNKNOWN');
    db.rpc.waves_admin_grant_promo = { error: denied };
    await expect(d.grantPromo(UID, 1)).rejects.toThrow('granting failed');
  });

  it('createCampaign refuses unmeasurable campaigns and writes a trimmed row', async () => {
    const d = await load();
    const ok = {
      name: ' ',
      title: ' Winter ',
      body: ' b ',
      ctaLabel: ' Go ',
      promoCode: '',
      endsAt: '2027-01-01T00:00:00Z',
      countries: ['IN'],
      holdoutPercent: 10,
    };
    await expect(d.createCampaign({ ...ok, title: ' ' })).rejects.toThrow('something to say');
    await expect(d.createCampaign({ ...ok, endsAt: '' })).rejects.toThrow('end date');
    await expect(d.createCampaign({ ...ok, holdoutPercent: 95 })).rejects.toThrow('0 and 90');
    await expect(d.createCampaign({ ...ok, holdoutPercent: 0 })).rejects.toThrow('0% holdout');
    await d.createCampaign(ok);
    expect(arg(queriesOf('campaigns', 'insert')[0], 'insert')).toEqual({
      name: 'Winter',
      title: 'Winter',
      body: 'b',
      cta_label: 'Go',
      promo_code: null,
      ends_at: '2027-01-01T00:00:00.000Z',
      audience_countries: ['IN'],
      holdout_percent: 10,
    });
    db.tables['campaigns.insert'] = { error: denied };
    await expect(d.createCampaign(ok)).rejects.toThrow('creating the campaign failed');
    db.tables.campaigns = { error: denied };
    await expect(d.campaigns()).rejects.toThrow('reading campaigns failed');
  });

  it('broadcastCampaign invokes the edge function and surfaces its own message', async () => {
    const d = await load();
    await expect(d.broadcastCampaign('x')).rejects.toThrow('not a campaign id');
    db.invoke = { data: { sent: 3, failed: 0, retry: 0, more: false }, error: null };
    expect(await d.broadcastCampaign(UID)).toEqual({ sent: 3, failed: 0, retry: 0, more: false });
    expect(db.invokes[0]).toEqual({
      name: 'campaign-broadcast',
      options: { body: { campaign_id: UID } },
    });
    db.invoke = {
      data: null,
      error: {
        message: 'non-2xx',
        context: new Response(JSON.stringify({ message: 'Email is not configured' })),
      },
    };
    await expect(d.broadcastCampaign(UID)).rejects.toThrow('Email is not configured');
    db.invoke = { data: null, error: { message: 'non-2xx', context: new Response('not json') } };
    await expect(d.broadcastCampaign(UID)).rejects.toThrow('broadcast failed: non-2xx');
  });
});

describe('rate limits', () => {
  it('reads the master switch with a default and validates rules', async () => {
    const d = await load();
    db.tables.rate_limit_settings = { data: { enabled: false } };
    expect(await d.rateLimitEnabled()).toBe(false);
    db.tables.rate_limit_settings = { data: null };
    expect(await d.rateLimitEnabled()).toBe(true);
    db.tables.rate_limit_settings = { error: missingTable };
    expect(await d.rateLimitEnabled()).toBe(true);
    db.tables.rate_limit_settings = { error: denied };
    await expect(d.rateLimitEnabled()).rejects.toThrow('reading rate_limit_settings');
    db.tables.rate_limit_rules = { error: denied };
    await expect(d.rateLimitRules()).rejects.toThrow('reading rate_limit_rules');
    db.tables.rate_limit_rules = { error: missingTable };
    expect(await d.rateLimitRules()).toEqual([]);
    delete db.tables.rate_limit_rules;

    db.tables['rate_limit_settings.update'] = { error: denied };
    await expect(d.setRateLimitEnabled(true)).rejects.toThrow('master switch');

    const rule = { bucket: ' ask ', enabled: true, maxCalls: 5, windowSeconds: 60 };
    await expect(d.saveRateLimitRule({ ...rule, bucket: ' ' })).rejects.toThrow('bucket name');
    await expect(d.saveRateLimitRule({ ...rule, maxCalls: -1 })).rejects.toThrow('Max calls');
    await expect(d.saveRateLimitRule({ ...rule, windowSeconds: 0 })).rejects.toThrow('window');
    await d.saveRateLimitRule(rule);
    expect(arg(queriesOf('rate_limit_rules', 'upsert')[0], 'upsert')).toMatchObject({
      bucket: 'ask',
      max_calls: 5,
      window_seconds: 60,
    });
    db.tables['rate_limit_rules.upsert'] = { error: denied };
    await expect(d.saveRateLimitRule(rule)).rejects.toThrow('saving ask failed');
  });
});

describe('users', () => {
  const user = (n: number, extra: Record<string, unknown> = {}) => ({
    id: `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`,
    email: `p${n}@example.test`,
    phone: null,
    email_confirmed_at: n % 2 ? '2026-01-01' : null,
    created_at: '2026-01-01',
    ...extra,
  });

  it('searchUsers matches email, phone or id across pages and fills names', async () => {
    const d = await load();
    expect(await d.searchUsers('  ')).toEqual([]);
    db.users = Array.from({ length: 250 }, (_, i) => user(i));
    db.users.push(user(999, { email: 'needle@example.test', is_anonymous: true }));
    db.tables.profiles = { data: [{ id: user(999).id, display_name: 'Needle' }] };
    const found = await d.searchUsers('NEEDLE');
    expect(found).toEqual([
      expect.objectContaining({
        email: 'needle@example.test',
        email_confirmed: true,
        is_anonymous: true,
        display_name: 'Needle',
        last_sign_in_at: null,
      }),
    ]);
    // stops at 25 matches
    expect(await d.searchUsers('example')).toHaveLength(25);
    db.listUsersError = { message: 'down' };
    await expect(d.searchUsers('x')).rejects.toThrow('listing users failed: down');
  });

  it('listUsers joins companies, version fallback, devices and trial-only Pro', async () => {
    const d = await load();
    const a = UID;
    const b = '22222222-2222-4222-8222-222222222222';
    db.rpc.waves_admin_users = {
      data: {
        total: '2',
        test_total: 1,
        rows: [
          { id: a, is_plus: true, app_version: null, platform: null },
          { id: b, is_plus: true, app_version: '1.0', platform: 'ios' },
        ],
      },
    };
    db.tables.groups = { data: [{ created_by: a }, { created_by: a }] };
    db.tables.app_events = [
      {
        data: [
          { profile_id: a, app_version: '1.4.1', platform: 'android' },
          { profile_id: a, app_version: '1.3', platform: 'android' },
        ],
      },
      { data: [{ profile_id: a, install_id: 'i1', platform: 'android' }] },
    ];
    db.tables.device_sessions = { data: [{ profile_id: b, device_id: 'd1', platform: 'ios' }] };
    db.tables.subscriptions = {
      data: [
        { profile_id: a, store: 'trial', current_period_end: '2027-01-01' },
        { profile_id: b, store: 'trial', current_period_end: '2027-01-01' },
        { profile_id: b, store: 'play', current_period_end: null },
      ],
    };
    const out = await d.listUsers({ limit: 50, offset: 0, namePrefix: ' Ri ', country: '' });
    expect(db.rpcCalls[0]!.args).toEqual({
      p_limit: 50,
      p_offset: 0,
      p_name_prefix: 'Ri',
      p_country: null,
      p_test: null,
    });
    expect(out.total).toBe(2);
    expect(out.testTotal).toBe(1);
    const [ra, rb] = out.rows;
    expect(ra).toMatchObject({
      companies_created: 2,
      app_version: '1.4.1',
      platform: 'android',
      device_count: 1,
      trial_until: '2027-01-01',
    });
    expect(rb).toMatchObject({ companies_created: 0, device_count: 1, app_version: '1.0' });
    expect(rb!.trial_until).toBeUndefined();
  });

  it('listUsers degrades and names each failing step', async () => {
    const d = await load();
    db.rpc.waves_admin_users = { error: { code: 'PGRST202', message: 'x' } };
    expect(await d.listUsers({ limit: 1, offset: 0 })).toEqual({
      total: 0,
      testTotal: 0,
      rows: [],
    });
    db.rpc.waves_admin_users = { error: denied };
    await expect(d.listUsers({ limit: 1, offset: 0 })).rejects.toThrow('waves_admin_users failed');
    db.rpc.waves_admin_users = { data: { rows: [{ id: UID, is_plus: true }] } };
    db.tables.groups = { error: denied };
    await expect(d.listUsers({ limit: 1, offset: 0 })).rejects.toThrow('counting businesses');
    db.tables.groups = {};
    db.tables.app_events = { error: denied };
    await expect(d.listUsers({ limit: 1, offset: 0 })).rejects.toThrow('reading app events');
    db.tables.app_events = [{ data: [] }, { error: denied }];
    await expect(d.listUsers({ limit: 1, offset: 0 })).rejects.toThrow('counting devices');
    db.tables.app_events = {};
    db.tables.device_sessions = { error: denied };
    await expect(d.listUsers({ limit: 1, offset: 0 })).rejects.toThrow('counting devices');
    db.tables.device_sessions = {};
    db.tables.subscriptions = { error: denied };
    await expect(d.listUsers({ limit: 1, offset: 0 })).rejects.toThrow('reading plans');
  });

  it('guest funnel, test marking and email confirmation', async () => {
    const d = await load();
    db.rpc.waves_admin_guest_funnel = { data: { guests: '4', converted: 1 } };
    expect(await d.guestFunnel(7)).toEqual({ guests: 4, converted: 1 });
    db.rpc.waves_admin_guest_funnel = { error: { code: 'PGRST202', message: '' } };
    expect(await d.guestFunnel()).toBeNull();
    db.rpc.waves_admin_guest_funnel = { error: denied };
    await expect(d.guestFunnel()).rejects.toThrow('waves_admin_guest_funnel failed');

    await expect(d.setUserTest('x', true)).rejects.toThrow('not a user id');
    await d.setUserTest(UID, true);
    expect(db.rpcCalls.at(-1)).toEqual({
      fn: 'waves_admin_set_test',
      args: { p_user: UID, p_test: true, p_note: null },
    });
    db.rpc.waves_admin_set_test = { error: denied };
    await expect(d.setUserTest(UID, false)).rejects.toThrow('marking failed');

    db.rpc.waves_admin_mark_test_by_email = { data: 7 };
    expect(await d.markTestByEmail(' %@example.test ')).toBe(7);
    expect(db.rpcCalls.at(-1)!.args).toEqual({ p_pattern: '%@example.test' });
    db.rpc.waves_admin_mark_test_by_email = { error: denied };
    await expect(d.markTestByEmail('x')).rejects.toThrow('marking failed');

    await expect(d.confirmUserEmail('x')).rejects.toThrow('not a user id');
    await d.confirmUserEmail(UID);
    expect(db.updatedUsers).toEqual([{ id: UID, attrs: { email_confirm: true } }]);
    db.updateUserError = denied;
    await expect(d.confirmUserEmail(UID)).rejects.toThrow('confirming failed');
  });

  it('per-person readers refuse a non-id and degrade when undeployed', async () => {
    const d = await load();
    expect(await d.userHistory('x')).toEqual({ person: null, days: [] });
    expect(await d.userUsage('x')).toEqual({ screens: [], features: [] });
    db.rpc.waves_admin_user_history = { error: { code: 'PGRST202', message: '' } };
    expect(await d.userHistory(UID)).toBeNull();
    db.rpc.waves_admin_user_history = { error: denied };
    await expect(d.userHistory(UID)).rejects.toThrow('waves_admin_user_history failed');
    db.rpc.waves_admin_user_usage = { error: { code: 'PGRST202', message: '' } };
    expect(await d.userUsage(UID)).toBeNull();
    db.rpc.waves_admin_user_usage = { error: denied };
    await expect(d.userUsage(UID)).rejects.toThrow('waves_admin_user_usage failed');
    for (const fn of ['userVoice', 'userNotif'] as const) {
      db.rpc[`waves_admin_user_${fn === 'userVoice' ? 'voice' : 'notif'}`] = { error: denied };
      await expect(d[fn](UID)).rejects.toThrow('failed');
    }
  });

  it('signInPeople reports unavailability instead of throwing', async () => {
    const d = await load();
    db.rpc.waves_admin_sign_in_people = { data: { total: '3', new: 1, guests: 0, rows: [] } };
    expect(await d.signInPeople({ from: 'a', to: 'b', showTest: true })).toEqual({
      total: 3,
      new: 1,
      guests: 0,
      rows: [],
    });
    expect(db.rpcCalls.at(-1)!.args).toMatchObject({ p_test: 'show', p_limit: 200 });
    db.rpc.waves_admin_sign_in_people = { error: { code: 'PGRST202', message: '' } };
    expect((await d.signInPeople({ from: 'a', to: 'b' })).unavailable).toMatch('not deployed');
    db.rpc.waves_admin_sign_in_people = { error: denied };
    expect((await d.signInPeople({ from: 'a', to: 'b' })).unavailable).toBe('permission denied');
    db.rpc.waves_admin_logins = { error: denied };
    expect(await d.logins()).toEqual({
      rows: [],
      unavailable: 'waves_admin_logins failed: permission denied',
    });
  });
});

describe('packs', () => {
  const entries = JSON.stringify([
    { key: 'rent', label: 'Rent', icon: 'restaurant-outline', tint: 'mint', axis: 'expense' },
  ]);

  it('savePack checks status, JSON and the client parser before insert or update', async () => {
    const d = await load();
    const ok = { slug: 'starter', title: 'Starter', summary: 's', entriesJson: entries };
    await expect(d.savePack({ ...ok, status: 'bogus' })).rejects.toThrow('Status must be');
    await expect(d.savePack({ ...ok, status: 'draft', entriesJson: '{' })).rejects.toThrow(
      'not valid JSON',
    );
    await expect(d.savePack({ ...ok, status: 'draft', entriesJson: '[{}]' })).rejects.toThrow(
      'Refused',
    );
    db.tables['packs.update'] = { error: denied };
    await expect(d.savePack({ ...ok, id: UID, status: 'draft' })).rejects.toThrow(
      'saving the pack failed',
    );
    expect(arg(queriesOf('packs', 'update')[0], 'eq', 1)).toBe(UID);
    await d.savePack({ ...ok, slug: ' starter ', status: 'published' });
    expect(arg(queriesOf('packs', 'insert')[0], 'insert')).toMatchObject({
      slug: 'starter',
      status: 'published',
      entries: [
        { key: 'rent', label: 'Rent', icon: 'restaurant-outline', tint: 'mint', axis: 'expense' },
      ],
    });
  });

  it('setPackStatus, packRequests and decisions', async () => {
    const d = await load();
    await expect(d.setPackStatus(UID, 'nope')).rejects.toThrow('Status must be');
    await d.setPackStatus(UID, 'published');
    expect(arg(queriesOf('packs', 'update')[0], 'update')).toMatchObject({ status: 'published' });
    db.tables['packs.update'] = { error: denied };
    await expect(d.setPackStatus(UID, 'draft')).rejects.toThrow('changing the pack status');
    db.tables.packs = { error: denied };
    await expect(d.packs()).rejects.toThrow('reading packs failed');

    db.tables.pack_requests = { error: missingTable };
    expect(await d.packRequests()).toEqual([]);
    db.tables.pack_requests = { error: denied };
    await expect(d.packRequests()).rejects.toThrow('reading pack_requests');
    db.tables['pack_requests.update'] = { error: denied };
    await expect(d.decidePackRequest(UID, 'done')).rejects.toThrow('deciding the request');
  });
});

describe('releases', () => {
  const ok = {
    platform: 'android',
    latestVersion: '1.5.0',
    minimumVersion: '1.4',
    storeUrl: 'https://play.example/app',
    message: '',
    confirmMinimum: '',
  };

  it('refuses typos that would strand installs', async () => {
    const d = await load();
    await expect(d.saveAppRelease({ ...ok, platform: 'web' })).rejects.toThrow('ios or android');
    await expect(d.saveAppRelease({ ...ok, latestVersion: 'v1' })).rejects.toThrow('not a version');
    await expect(d.saveAppRelease({ ...ok, minimumVersion: 'x' })).rejects.toThrow('not a version');
    await expect(d.saveAppRelease({ ...ok, minimumVersion: '1.6' })).rejects.toThrow(
      'cannot be above',
    );
    db.tables['app_releases.select'] = { data: { minimum_version: '1.3' } };
    await expect(d.saveAppRelease(ok)).rejects.toThrow('Type 1.4 into the confirmation');
    await expect(
      d.saveAppRelease({ ...ok, confirmMinimum: '1.4', storeUrl: 'http://x' }),
    ).rejects.toThrow('https://');
    await expect(
      d.saveAppRelease({ ...ok, confirmMinimum: '1.4', message: 'm'.repeat(301) }),
    ).rejects.toThrow('300 characters');
    db.tables['app_releases.select'] = { error: denied };
    await expect(d.saveAppRelease(ok)).rejects.toThrow('reading the android release failed');
  });

  it('writes a lowered or equal minimum without confirmation, with a null message', async () => {
    const d = await load();
    db.tables['app_releases.select'] = { data: { minimum_version: '1.4.0' } };
    await d.saveAppRelease(ok);
    expect(arg(queriesOf('app_releases', 'update')[0], 'update')).toMatchObject({
      latest_version: '1.5.0',
      minimum_version: '1.4',
      message: null,
    });
    db.tables['app_releases.update'] = { error: { code: 'PGRST116', message: '' } };
    await expect(d.saveAppRelease({ ...ok, message: 'Update' })).rejects.toThrow('no release row');
    db.tables['app_releases.update'] = { error: denied };
    await expect(d.saveAppRelease(ok)).rejects.toThrow('saving the android release failed');
    delete db.tables['app_releases.select'];
    db.tables.app_releases = { error: denied };
    await expect(d.appReleases()).rejects.toThrow('reading app_releases failed');
  });

  it('otaAdoption pages device sessions and names a failure', async () => {
    const d = await load();
    db.tables.device_sessions = [
      { data: Array.from({ length: 1000 }, () => ({ platform: 'android', app_version: '1.4' })) },
      { data: [{ platform: 'ios', app_version: '1.4' }] },
    ];
    await d.otaAdoption(7);
    expect(queriesOf('device_sessions')).toHaveLength(2);
    db.tables.device_sessions = { error: denied };
    await expect(d.otaAdoption()).rejects.toThrow('reading device_sessions failed');
  });
});

describe('agent writes', () => {
  it('agentWrites excludes test accounts unless asked', async () => {
    const d = await load();
    db.tables.test_accounts = { data: [{ user_id: 'a' }, { user_id: 'b' }] };
    db.tables.agent_writes = { data: [{ id: '1' }] };
    expect(await d.agentWrites(9999)).toEqual([{ id: '1' }]);
    const q = queriesOf('agent_writes')[0]!;
    expect(arg(q, 'limit')).toBe(500);
    expect(q.calls.find(([m]) => m === 'not')![1]).toEqual(['profile_id', 'in', '(a,b)']);
    await d.agentWrites(10, true);
    expect(queriesOf('test_accounts')).toHaveLength(1);
    db.tables.agent_writes = { error: missingTable };
    expect(await d.agentWrites()).toEqual([]);
    db.tables.agent_writes = { error: denied };
    await expect(d.agentWrites()).rejects.toThrow('reading agent_writes failed');
  });

  it('agentWritesView counts the week, filters the page and degrades', async () => {
    const d = await load();
    db.tables.test_accounts = { data: [{ user_id: 't' }] };
    db.tables.agent_writes = [
      { data: [{ client_id: 'c1' }, { client_id: 'c1' }, { client_id: 'c2' }] },
      { data: [{ client_id: 'c1', action: 'add', created_at: 'x' }] },
      { data: [{ id: '1' }], count: 42 },
    ];
    const view = await d.agentWritesView({
      days: 30,
      action: 'add',
      clientId: 'c1',
      offset: 20,
      limit: 10,
      includeTest: false,
    });
    expect(view.week).toEqual({ writes: 3, clients: 2 });
    expect(view.total).toBe(42);
    expect(view.page).toEqual([{ id: '1' }]);
    const pageQ = queriesOf('agent_writes')[0]!;
    expect(pageQ.calls.filter(([m]) => m === 'eq').map(([, a]) => a)).toEqual([
      ['action', 'add'],
      ['client_id', 'c1'],
    ]);
    db.tables.agent_writes = { error: missingTable };
    expect(await d.agentWritesView({ days: 7, offset: 0, limit: 10, includeTest: true })).toEqual({
      week: { writes: 0, clients: 0 },
      period: [],
      total: 0,
      page: [],
    });
    db.tables.agent_writes = { error: denied };
    await expect(
      d.agentWritesView({ days: 7, offset: 0, limit: 10, includeTest: true }),
    ).rejects.toThrow('reading agent_writes failed');
  });
});

describe('notices', () => {
  // A blank visibleFrom means "now", and the fixture's window ends 2027-01-01 12:00, so the
  // valid notice is only valid before then. Pin the clock (Date only) to keep it valid forever.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const ok = {
    kind: 'maintenance',
    startsAt: '2027-01-01T10:00',
    endsAt: '2027-01-01T12:00',
    visibleFrom: '',
    visibleUntil: '',
    platforms: ['android', ' android '],
    countries: ['IN'],
    body: { en: ' Down for an hour ', ta: '' },
    note: ' note ',
  };

  it('works out started and live from the windows', async () => {
    const d = await load();
    db.tables.app_notices = {
      data: [
        { visible_from: '2000-01-01', visible_until: null, ends_at: null },
        { visible_from: '2000-01-01', visible_until: '2001-01-01', ends_at: null },
        { visible_from: '2000-01-01', visible_until: null, ends_at: '2001-01-01' },
        { visible_from: '2999-01-01', visible_until: null, ends_at: null },
      ],
    };
    expect((await d.appNotices()).map((n) => [n.started, n.live])).toEqual([
      [true, true],
      [true, false],
      [true, false],
      [false, false],
    ]);
    db.tables.app_notices = { error: missingTable };
    expect(await d.appNotices()).toEqual([]);
    db.tables.app_notices = { error: denied };
    await expect(d.appNotices()).rejects.toThrow('reading app_notices failed');
  });

  it('createAppNotice refuses each malformed notice with its own sentence', async () => {
    const d = await load();
    const cases: [Partial<typeof ok>, string][] = [
      [{ kind: 'banner' }, 'is not one of'],
      [{ startsAt: 'garbage' }, 'The start is not a date'],
      [{ endsAt: '' }, 'needs both a start and an end'],
      [{ endsAt: '2027-01-01T09:00' }, 'end after it starts'],
      [{ visibleFrom: '2027-01-01T08:00', visibleUntil: '2027-01-01T07:00' }, 'Stop showing it'],
      [{ visibleFrom: '2027-01-01T13:00' }, 'only start being shown'],
      [{ body: { en: 'x'.repeat(501) } }, 'The en text is 500'],
      [{ body: { ta: 'வணக்கம்' } }, 'English is the fallback'],
      [{ kind: 'notice', startsAt: '', endsAt: '', body: {} }, 'only its words'],
      [{ platforms: ['windows'] }, '"windows" is not a platform'],
      [{ countries: ['India'] }, 'two-letter country code'],
    ];
    for (const [patch, message] of cases) {
      await expect(d.createAppNotice({ ...ok, ...patch })).rejects.toThrow(message);
    }
  });

  it('createAppNotice writes a de-duplicated, trimmed row; endAppNotice moves visible_until', async () => {
    const d = await load();
    await d.createAppNotice(ok);
    const row = arg(queriesOf('app_notices', 'insert')[0], 'insert') as Record<string, unknown>;
    expect(row).toMatchObject({
      kind: 'maintenance',
      platforms: ['android'],
      countries: ['IN'],
      body: { en: 'Down for an hour' },
      note: 'note',
      visible_until: null,
    });
    await d.createAppNotice({ ...ok, platforms: [], countries: [' '] });
    const row2 = arg(queriesOf('app_notices', 'insert')[1], 'insert') as Record<string, unknown>;
    expect(row2.platforms).toBeNull();
    expect(row2.countries).toBeNull();
    db.tables['app_notices.insert'] = { error: denied };
    await expect(d.createAppNotice(ok)).rejects.toThrow('posting the notice failed');

    await expect(d.endAppNotice('x')).rejects.toThrow('not a notice id');
    await d.endAppNotice(` ${UID} `);
    expect(arg(queriesOf('app_notices', 'update')[0], 'eq', 1)).toBe(UID);
    db.tables['app_notices.update'] = { error: denied };
    await expect(d.endAppNotice(UID)).rejects.toThrow('ending the notice failed');
  });
});

describe('ads', () => {
  it('adCreditStats is null on an error or a throw', async () => {
    const d = await load();
    db.rpc.waves_admin_credit_stats = { data: [{ a: 1 }] };
    expect(await d.adCreditStats()).toEqual([{ a: 1 }]);
    db.rpc.waves_admin_credit_stats = { error: denied };
    expect(await d.adCreditStats()).toBeNull();
    db.rpc.waves_admin_credit_stats = () => {
      throw new Error('boom');
    };
    expect(await d.adCreditStats()).toBeNull();
  });

  it('saveAdPlacements validates before writing', async () => {
    const d = await load();
    await expect(d.saveAdPlacements('nope')).rejects.toThrow();
    expect(db.rpcCalls).toHaveLength(0);
  });

  it('saveAdGateSettings validates every number and audits a group-gate change', async () => {
    const d = await load();
    db.rpc.waves_admin_ad_settings = { data: [] };
    const current = (await d.adGateSettings()) as unknown;
    expect(current).toBeNull();
    const base = {
      ...Object.fromEntries(creditKnobs.map((k) => [k.key, k.defaultValue])),
      interstitial_video_enabled: false,
      gap_min: 1,
      gap_max: 3,
      cooldown_seconds: 60,
      interstitial_daily_cap: 4,
      banner_min_account_age_days: 3,
      native_daily_cap: null,
      grace_days: 3,
      grace_expenses: 5,
      rewarded_quiet_seconds: 30,
      session_grace_seconds: 60,
      session_cap: 3,
    } as unknown as Parameters<typeof d.saveAdGateSettings>[0];
    const attempt = (patch: Record<string, unknown>) =>
      d.saveAdGateSettings({ ...base, ...patch } as typeof base);
    await expect(attempt({ banner_min_account_age_days: 400 })).rejects.toThrow('365 days');
    await expect(attempt({ native_daily_cap: 101 })).rejects.toThrow('100');
    await expect(attempt({ grace_days: -1 })).rejects.toThrow('non-negative whole');
    await expect(attempt({ gap_min: 5 })).rejects.toThrow('Minimum gap');
    await attempt({});
    const saved = db.rpcCalls.find((c) => c.fn === 'waves_admin_save_ad_settings');
    expect(saved!.args.p_settings).toMatchObject({ gap_min: 1, gap_max: 3 });
    // the group gate moved from nothing to a value: audited with before and after
    const audit = arg(queriesOf('admin_audit', 'insert')[0], 'insert') as { action: string };
    expect(audit.action).toBe('ad_settings.group_gate');
    db.rpc.waves_admin_save_ad_settings = { error: denied };
    await expect(attempt({})).rejects.toThrow('permission denied');
  });
});

describe('website, OTA and ask readers', () => {
  it('maps web speed rows and degrades undeployed functions', async () => {
    const d = await load();
    db.rpc.waves_admin_web_speed = {
      data: [
        {
          day: '2026-12-01',
          strategy: 'mobile',
          performance: 90,
          accessibility: 100,
          lcp_ms: 1200,
          cls: '0.01',
        },
        { day: '2026-12-02', strategy: 'desktop', performance: null, cls: null },
      ],
    };
    const rows = await d.webSpeed();
    expect(rows[0]).toEqual({
      day: '2026-12-01',
      strategy: 'mobile',
      performance: 90,
      accessibility: 100,
      lcpMs: 1200,
      cls: 0.01,
    });
    expect(rows[1]!.cls).toBeNull();
    for (const [fn, call] of [
      ['waves_admin_web_speed', () => d.webSpeed()],
      ['waves_admin_web_traffic', () => d.webTraffic(7)],
      ['waves_admin_ota_installs', () => d.otaInstalls()],
      ['waves_admin_ask_log', () => d.askLog({ days: 7, limit: 10, offset: 0 })],
      ['waves_admin_ask_log_summary', () => d.askLogSummary(7)],
      ['waves_admin_import_reports', () => d.importReports({})],
      ['waves_admin_import_report', () => d.importReport(UID)],
    ] as [string, () => Promise<unknown>][]) {
      db.rpc[fn] = { error: { code: 'PGRST202', message: '' } };
      await expect(call()).resolves.toBeDefined();
      db.rpc[fn] = { error: denied };
      await expect(call()).rejects.toThrow(`${fn} failed`);
    }
  });

  it('saveSpeed writes a reading and names a failure', async () => {
    const d = await load();
    await d.saveSpeed('mobile', { performance: 1, accessibility: 2, lcpMs: 3, cls: 0.1 });
    expect(db.rpcCalls[0]).toEqual({
      fn: 'waves_admin_web_speed_put',
      args: { p_strategy: 'mobile', p_performance: 1, p_accessibility: 2, p_lcp_ms: 3, p_cls: 0.1 },
    });
    db.rpc.waves_admin_web_speed_put = { error: denied };
    await expect(
      d.saveSpeed('desktop', { performance: 1, accessibility: 2, lcpMs: 3, cls: 0 }),
    ).rejects.toThrow('waves_admin_web_speed_put failed');
  });

  it('askLog passes the filter and askLogSummary coerces counts', async () => {
    const d = await load();
    db.rpc.waves_admin_ask_log = { data: { total: '5', rows: [{ id: 'q' }] } };
    expect(
      await d.askLog({
        days: 7,
        source: 'chip',
        limit: 10,
        offset: 0,
        includeTest: true,
      } as Parameters<typeof d.askLog>[0]),
    ).toEqual({ total: 5, rows: [{ id: 'q' }] });
    expect(db.rpcCalls[0]!.args).toMatchObject({ p_source: 'chip', p_include_test: true });
    db.rpc.waves_admin_ask_log_summary = {
      data: {
        total: '9',
        up: 2,
        by_intent: [{ intent: 'balance', n: '3' }],
        top_unanswered: [{ q: 'why', n: '2' }],
      },
    };
    expect(await d.askLogSummary(7)).toEqual({
      total: 9,
      chats: 0,
      up: 2,
      down: 0,
      by_source: {},
      by_intent: [{ intent: 'balance', n: 3 }],
      top_unanswered: [{ q: 'why', n: 2 }],
    });
  });

  it('deadPushUsers maps rows and skips the call for nobody', async () => {
    const d = await load();
    expect((await d.deadPushUsers([])).size).toBe(0);
    expect(db.rpcCalls).toHaveLength(0);
    db.rpc.waves_admin_dead_push_users = { data: [{ profile_id: 'a', died_at: 'x' }] };
    expect((await d.deadPushUsers(['a'])).get('a')).toBe('x');
  });
});

describe('import reports', () => {
  it('updateImportReport validates the id and the triage', async () => {
    const d = await load();
    await expect(d.updateImportReport('x', 'open', '')).rejects.toThrow('not a report id');
    expect(await d.importReport('x')).toBeNull();
    db.rpc.waves_admin_import_report_update = { error: denied };
    await expect(d.updateImportReport(UID, 'bogus-status', '')).rejects.toThrow();
  });

  it('download link and delete go through the edge function, delete falls back to the row', async () => {
    const d = await load();
    await expect(d.importReportDownloadUrl('x')).rejects.toThrow('not a report id');
    await expect(d.deleteImportReport('x')).rejects.toThrow('not a report id');
    const sent: { url: string; body: unknown; auth: string | null }[] = [];
    let reply: () => Response = () =>
      new Response(JSON.stringify({ url: 'https://r2.example/f' }), { status: 200 });
    db.fetch = async (url, init) => {
      sent.push({
        url,
        body: JSON.parse(String(init?.body)),
        auth: new Headers(init?.headers).get('authorization'),
      });
      return reply();
    };
    expect(await d.importReportDownloadUrl(UID)).toBe('https://r2.example/f');
    expect(sent[0]).toEqual({
      url: 'http://localhost/functions/v1/import-report',
      body: { action: 'download', id: UID },
      auth: 'Bearer test-key',
    });
    reply = () => new Response(JSON.stringify({ url: 'http://insecure' }), { status: 200 });
    await expect(d.importReportDownloadUrl(UID)).rejects.toThrow('came back empty');
    reply = () => new Response(JSON.stringify({ message: 'gone' }), { status: 404 });
    await expect(d.importReportDownloadUrl(UID)).rejects.toThrow(
      'import-report download failed: gone',
    );
    reply = () => new Response('oops', { status: 500 });
    await expect(d.importReportDownloadUrl(UID)).rejects.toThrow('HTTP 500');

    reply = () => new Response(JSON.stringify({ deleted: true }), { status: 200 });
    expect(await d.deleteImportReport(UID)).toBe('now');
    const quiet = console.error;
    console.error = () => {};
    try {
      reply = () => new Response('{}', { status: 503 });
      expect(await d.deleteImportReport(UID)).toBe('queued');
      expect(db.rpcCalls.at(-1)).toEqual({
        fn: 'waves_admin_import_report_delete',
        args: { p_id: UID },
      });
      db.rpc.waves_admin_import_report_delete = { error: denied };
      await expect(d.deleteImportReport(UID)).rejects.toThrow('deleting the report failed');
    } finally {
      console.error = quiet;
    }
  });
});

describe('session and configuration guards', () => {
  it('refuses to build a client without credentials', async () => {
    const d = await load();
    const url = process.env.SUPABASE_URL;
    delete process.env.SUPABASE_URL;
    try {
      await expect(d.daily()).rejects.toThrow('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
      await expect(d.importReportDownloadUrl(UID)).rejects.toThrow('must be set');
    } finally {
      process.env.SUPABASE_URL = url;
    }
  });
});
