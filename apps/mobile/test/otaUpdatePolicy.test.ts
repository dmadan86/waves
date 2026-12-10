/**
 * The decisions behind the OTA "update ready" banner: when to ask the server,
 * which screens are calm enough to offer a restart on, and which saved place
 * may be reopened after it.
 */

import { describe, expect, it } from 'vitest';

import {
  buildResumeRecord,
  isCalmRoute,
  isTabRoot,
  OTA_FOREGROUND_THROTTLE_MS,
  OTA_RESUME_MAX_AGE_MS,
  resumeHref,
  shouldCheckForUpdate,
  shouldShowOtaBanner,
} from '../src/lib/otaUpdatePolicy';

const NOW = 1_800_000_000_000;

describe('shouldCheckForUpdate', () => {
  it('asks on the first launch and the first foreground of a process', () => {
    expect(shouldCheckForUpdate('launch', NOW, null)).toBe(true);
    expect(shouldCheckForUpdate('foreground', NOW, null)).toBe(true);
  });

  it('asks only once per launch', () => {
    expect(shouldCheckForUpdate('launch', NOW, NOW - 1000)).toBe(false);
  });

  it('spaces foreground checks by the throttle', () => {
    expect(shouldCheckForUpdate('foreground', NOW, NOW - 60_000)).toBe(false);
    expect(shouldCheckForUpdate('foreground', NOW, NOW - OTA_FOREGROUND_THROTTLE_MS + 1)).toBe(
      false,
    );
    expect(shouldCheckForUpdate('foreground', NOW, NOW - OTA_FOREGROUND_THROTTLE_MS)).toBe(true);
  });

  it('does not lock checks out when the clock went backwards', () => {
    expect(shouldCheckForUpdate('foreground', NOW, NOW + 3_600_000)).toBe(true);
  });
});

describe('isCalmRoute', () => {
  it.each([
    '/',
    '/me',
    '/friends',
    '/captures',
    '/group/abc',
    '/group/abc/expense/xyz',
    '/group/abc/insights',
    '/settings/app-updates',
    '/settings/theme',
    '/personal/transactions',
    '/friends/person/k1',
  ])('%s is calm', (path) => {
    expect(isCalmRoute(path)).toBe(true);
  });

  it.each([
    // forms and editors
    '/group/abc/add-expense',
    '/group/abc/settle',
    '/group/abc/income-edit',
    '/group/abc/company-client-add',
    '/personal/entry',
    '/personal/ask',
    '/new-group',
    '/dates/edit',
    // capture
    '/voice',
    '/scan',
    '/capture',
    '/captures/paste',
    // auth and one-time links
    '/sign-in',
    '/verify-email',
    '/welcome',
    '/join',
    '/r/ABC123',
    '/auth',
    // payment
    '/paywall',
    '/settle-up',
    '/friends/person/k1/settle',
    // a screen added later that reads like a form
    '/group/abc/thing-edit',
    '/widgets/add',
    // nonsense
    '/+not-found',
    '/group/../sign-in',
    'group/abc',
    '',
  ])('%s is not calm', (path) => {
    expect(isCalmRoute(path)).toBe(false);
  });

  it('is not fooled by a query string', () => {
    expect(isCalmRoute('/voice?heard=hello')).toBe(false);
    expect(isCalmRoute('/me?tab=1')).toBe(true);
  });

  it('answers false for a missing pathname', () => {
    expect(isCalmRoute(null)).toBe(false);
    expect(isCalmRoute(undefined)).toBe(false);
  });
});

describe('buildResumeRecord / resumeHref', () => {
  it('round-trips a calm screen with its safe params', () => {
    const record = buildResumeRecord('/group/abc/insights', { id: 'abc', view: 'month' }, NOW);
    expect(record).toEqual({
      pathname: '/group/abc/insights',
      params: { view: 'month' },
      savedAt: NOW,
    });
    expect(resumeHref(record, NOW + 5_000)).toBe('/group/abc/insights?view=month');
  });

  it('keeps settings space so the page reopens in the same space', () => {
    const record = buildResumeRecord('/settings/app-updates', { space: 'company' }, NOW);
    expect(resumeHref(record, NOW + 1)).toBe('/settings/app-updates?space=company');
  });

  it('drops one-time and action params', () => {
    const record = buildResumeRecord(
      '/group/abc/expense/xyz',
      { new: '1', edited: '1', share: '1', resume: '1', token: 't', heard: 'lunch 200', tab: 'a' },
      NOW,
    );
    expect(resumeHref(record, NOW)).toBe('/group/abc/expense/xyz?tab=a');
  });

  it('drops array and over-long params', () => {
    const record = buildResumeRecord('/me', { tab: ['a', 'b'], q: 'x'.repeat(500) }, NOW);
    expect(resumeHref(record, NOW)).toBe('/me');
  });

  it('saves nothing for a busy screen', () => {
    expect(buildResumeRecord('/voice', { heard: 'coffee' }, NOW)).toBeNull();
    expect(buildResumeRecord('/join', { token: 'abc' }, NOW)).toBeNull();
    expect(buildResumeRecord('/sign-in', {}, NOW)).toBeNull();
    expect(buildResumeRecord(null, {}, NOW)).toBeNull();
  });

  it('ignores a stale record', () => {
    const record = buildResumeRecord('/me', {}, NOW);
    expect(resumeHref(record, NOW + OTA_RESUME_MAX_AGE_MS)).toBe('/me');
    expect(resumeHref(record, NOW + OTA_RESUME_MAX_AGE_MS + 1)).toBeNull();
  });

  it('ignores a record from the future', () => {
    expect(resumeHref({ pathname: '/me', params: {}, savedAt: NOW + 60_000 }, NOW)).toBeNull();
  });

  it('re-checks what comes out of storage', () => {
    expect(resumeHref(null, NOW)).toBeNull();
    expect(resumeHref('"/me"', NOW)).toBeNull();
    expect(resumeHref({ pathname: '/me' }, NOW)).toBeNull();
    expect(resumeHref({ pathname: '/voice', params: {}, savedAt: NOW }, NOW)).toBeNull();
    expect(resumeHref({ pathname: '/me?heard=x', params: {}, savedAt: NOW }, NOW)).toBeNull();
    expect(resumeHref({ pathname: '//evil.example', params: {}, savedAt: NOW }, NOW)).toBeNull();
    expect(resumeHref({ pathname: 'https://x.y/me', params: {}, savedAt: NOW }, NOW)).toBeNull();
    expect(
      resumeHref({ pathname: '/me', params: { resume: '1', tab: 'b' }, savedAt: NOW }, NOW),
    ).toBe('/me?tab=b');
  });

  it('encodes param values', () => {
    const record = buildResumeRecord('/friends', { q: 'a&b=c' }, NOW);
    expect(resumeHref(record, NOW)).toBe('/friends?q=a%26b%3Dc');
  });
});

describe('isTabRoot', () => {
  it('knows the tab roots', () => {
    expect(isTabRoot('/')).toBe(true);
    expect(isTabRoot('/me?tab=x')).toBe(true);
    expect(isTabRoot('/group/abc')).toBe(false);
  });
});

describe('shouldShowOtaBanner', () => {
  const base = {
    pending: true,
    dismissed: false,
    pathname: '/',
    queueClear: true,
    storeBarShowing: false,
  };

  it('shows on a calm screen with an update waiting', () => {
    expect(shouldShowOtaBanner(base)).toBe(true);
  });

  it('waits for an update', () => {
    expect(shouldShowOtaBanner({ ...base, pending: false })).toBe(false);
  });

  it('stays away after Not now', () => {
    expect(shouldShowOtaBanner({ ...base, dismissed: true })).toBe(false);
  });

  it('defers on a form and comes back on a calm screen', () => {
    expect(shouldShowOtaBanner({ ...base, pathname: '/group/a/add-expense' })).toBe(false);
    expect(shouldShowOtaBanner({ ...base, pathname: '/group/a' })).toBe(true);
  });

  it('stands aside for another prompt and for the store-update bar', () => {
    expect(shouldShowOtaBanner({ ...base, queueClear: false })).toBe(false);
    expect(shouldShowOtaBanner({ ...base, storeBarShowing: true })).toBe(false);
  });

  it('does not repeat the Restart button the settings screen already has', () => {
    expect(shouldShowOtaBanner({ ...base, pathname: '/settings/app-updates' })).toBe(false);
  });
});
