/**
 * The web's own half of the family rule: which region a bare number is read
 * in, and the server's family refusals said as sentences on the page. The
 * shared rule is tested in packages/core/test/familyMembers.test.ts.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { FamilyPhoneProblem } from '@waves/core';

import { groupsFamilyEn } from '../src/i18n-groups-family';
import { friendlyError } from '../src/lib/errors';
import { normaliseFamilyPhone } from '../src/lib/familyMembers';

describe('reading a typed number on the web', () => {
  it('reads a bare number in the account country', () => {
    expect(normaliseFamilyPhone('09876543210', 'IN')).toEqual({ ok: true, phone: '+919876543210' });
  });

  it('asks for the country code when the account names no country', () => {
    expect(normaliseFamilyPhone('9876543210', null)).toEqual({
      ok: false,
      problem: FamilyPhoneProblem.NeedsCountryCode,
    });
  });
});

describe('the server’s family refusals on the page', () => {
  const words = { fallback: 'fallback', offline: 'offline' };

  it('never shows the code, only a plain sentence', () => {
    expect(friendlyError({ message: 'FAMILY_NEEDS_ACCOUNT: x' }, 'test', words)).toBe(
      groupsFamilyEn.refusalNeedsAccount,
    );
    expect(friendlyError({ message: 'FAMILY_NEEDS_PHONE: x' }, 'test', words)).toBe(
      groupsFamilyEn.refusalNeedsPhone,
    );
    expect(friendlyError({ code: 'PHONE_REQUIRED' }, 'test', words)).toBe(
      groupsFamilyEn.refusalNeedsPhone,
    );
    expect(groupsFamilyEn.refusalNeedsPhone).toMatch(/verified phone/);
  });
});
