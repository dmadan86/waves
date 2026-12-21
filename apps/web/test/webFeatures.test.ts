import { describe, expect, it, vi } from 'vitest';

const redirect = vi.fn();
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) }));

import { guardWebRoute, webHidden } from '../src/lib/webFeatures';

const off = { WEB_PERSONAL: false, WEB_SECURITY: false };
const on = { WEB_PERSONAL: true, WEB_SECURITY: true };

describe('web feature flags', () => {
  it('hides personal and security links, nothing else', () => {
    for (const href of ['/me', '/me/import', '/settings/two-step', '/settings/devices'])
      expect(webHidden(href, off)).toBe(true);
    for (const href of ['/', '/groups', '/settings', '/settings/plan', '/auth/two-step', '/menu'])
      expect(webHidden(href, off)).toBe(false);
  });

  it('shows everything when the flags are on', () => {
    expect(webHidden('/me', on)).toBe(false);
    expect(webHidden('/settings/devices', on)).toBe(false);
  });

  it('redirects hidden routes home with the shipped flags', () => {
    guardWebRoute('/me');
    guardWebRoute('/settings/two-step');
    guardWebRoute('/groups');
    expect(redirect.mock.calls).toEqual([['/'], ['/']]);
  });
});

it('hides the spending dashboard with the rest of Me', () => {
  expect(webHidden('/me/spending', { WEB_PERSONAL: false, WEB_SECURITY: false })).toBe(true);
  expect(webHidden('/me/spending', { WEB_PERSONAL: true, WEB_SECURITY: false })).toBe(false);
});
