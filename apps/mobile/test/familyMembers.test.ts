/**
 * Family and couple groups take only real Waves accounts with a verified phone
 * number: the type test, the number normalisation, the invite path chosen from
 * the server's answer, and the refusals said as sentences.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  coupleRoomLeft,
  familyRefusalKind,
  familyRefusalText,
  familyShareMessage,
  FamilyPhoneProblem,
  hasVerifiedPhone,
  inviteOutcome,
  isFamilyType,
  normaliseFamilyPhone,
  phoneChangeOpensAt,
  PHONE_CHANGE_LOCK_MS,
} from '../src/lib/familyMembers';

const device = vi.hoisted(() => ({ country: 'IN' as string | null }));

vi.mock('@/i18n', () => ({ deviceCountry: () => device.country }));

beforeEach(() => {
  device.country = 'IN';
});

describe('isFamilyType', () => {
  it('is Family (home) and Couple only', () => {
    expect(isFamilyType('home')).toBe(true);
    expect(isFamilyType('couple')).toBe(true);
    for (const other of ['trip', 'friends', 'event', 'other', 'company', '', null, undefined]) {
      expect(isFamilyType(other)).toBe(false);
    }
  });
});

describe('hasVerifiedPhone', () => {
  it('needs a number and its confirmation', () => {
    expect(hasVerifiedPhone({ phone: '919876543210', phone_confirmed_at: '2026-12-01' })).toBe(
      true,
    );
    expect(hasVerifiedPhone({ phone: '919876543210', phone_confirmed_at: null })).toBe(false);
    expect(hasVerifiedPhone({ phone: '', phone_confirmed_at: '2026-12-01' })).toBe(false);
    expect(hasVerifiedPhone(null)).toBe(false);
  });

  it('never counts a guest', () => {
    expect(
      hasVerifiedPhone({
        phone: '919876543210',
        phone_confirmed_at: '2026-12-01',
        is_anonymous: true,
      }),
    ).toBe(false);
  });
});

describe('normaliseFamilyPhone', () => {
  it('keeps a number with its country code', () => {
    expect(normaliseFamilyPhone('+44 7700 900123')).toEqual({ ok: true, phone: '+447700900123' });
  });

  it('reads a local number in the account country', () => {
    expect(normaliseFamilyPhone('98765 43210', 'IN')).toEqual({ ok: true, phone: '+919876543210' });
  });

  it('says empty for nothing typed', () => {
    expect(normaliseFamilyPhone('  ')).toEqual({ ok: false, problem: FamilyPhoneProblem.Empty });
  });

  it('asks for the country code when there is no region to read it in', () => {
    device.country = null;
    expect(normaliseFamilyPhone('98765 43210', null)).toEqual({
      ok: false,
      problem: FamilyPhoneProblem.NeedsCountryCode,
    });
  });

  it('refuses something that is not a number', () => {
    expect(normaliseFamilyPhone('12', 'IN').ok).toBe(false);
  });
});

describe('inviteOutcome', () => {
  it('says they will see it when they are on Waves', () => {
    expect(inviteOutcome({ ok: true, on_waves: true })).toEqual({
      kind: 'on_waves',
      alreadyInvited: false,
    });
  });

  it('offers the share sheet when nobody on Waves holds the number', () => {
    expect(inviteOutcome({ ok: true, on_waves: false, already_invited: true })).toEqual({
      kind: 'share',
      alreadyInvited: true,
    });
  });

  it('does nothing for somebody already in the group', () => {
    expect(inviteOutcome({ ok: true, already_member: true, on_waves: true })).toEqual({
      kind: 'already_member',
    });
  });

  it('names each refusal', () => {
    expect(inviteOutcome({ ok: false, reason: 'COUPLE_FULL' })).toEqual({
      kind: 'refused',
      refusal: 'coupleFull',
    });
    expect(inviteOutcome({ ok: false, reason: 'SELF' })).toEqual({
      kind: 'refused',
      refusal: 'self',
    });
    expect(inviteOutcome({ ok: false, reason: 'NOT_FAMILY' })).toEqual({
      kind: 'refused',
      refusal: 'notFamily',
    });
    expect(inviteOutcome({ ok: false, reason: 'TOO_MANY_PENDING' })).toEqual({
      kind: 'refused',
      refusal: 'tooManyPending',
    });
    expect(inviteOutcome({ ok: false, reason: 'PHONE_NEEDS_COUNTRY_CODE' })).toEqual({
      kind: 'refused',
      refusal: 'needsCountryCode',
    });
    expect(inviteOutcome({ ok: false, reason: 'SOMETHING_NEW' })).toEqual({
      kind: 'refused',
      refusal: 'failed',
    });
    expect(inviteOutcome(null)).toEqual({ kind: 'refused', refusal: 'failed' });
  });
});

describe('family refusals', () => {
  const strings = { refusalNeedsAccount: 'ACCOUNT', refusalNeedsPhone: 'PHONE' };

  it('reads the database codes out of the message', () => {
    expect(familyRefusalKind(new Error('FAMILY_NEEDS_ACCOUNT: no placeholders here'))).toBe(
      'needsAccount',
    );
    expect(familyRefusalKind({ message: 'FAMILY_NEEDS_PHONE: verify first' })).toBe('needsPhone');
    expect(familyRefusalKind({ code: 'PHONE_REQUIRED', message: 'x' })).toBe('needsPhone');
    expect(familyRefusalKind(new Error('COUPLE_FULL'))).toBeNull();
  });

  it('gives the sentence, or null for anything else', () => {
    expect(familyRefusalText(new Error('FAMILY_NEEDS_ACCOUNT: x'), strings)).toBe('ACCOUNT');
    expect(familyRefusalText(new Error('FAMILY_NEEDS_PHONE: x'), strings)).toBe('PHONE');
    expect(familyRefusalText(new Error('boom'), strings)).toBeNull();
  });
});

describe('familyShareMessage', () => {
  it('fills the group, the link and the number to sign up with', () => {
    expect(
      familyShareMessage('Join {group}: {link} (use {phone})', {
        group: 'Home',
        link: 'https://x/j/abc',
        phone: '+919876543210',
      }),
    ).toBe('Join Home: https://x/j/abc (use +919876543210)');
  });
});

describe('coupleRoomLeft', () => {
  it('is two people, counting waiting invites', () => {
    expect(coupleRoomLeft(1, 0)).toBe(1);
    expect(coupleRoomLeft(1, 1)).toBe(0);
    expect(coupleRoomLeft(2, 0)).toBe(0);
    expect(coupleRoomLeft(3, 0)).toBe(0);
  });
});

describe('phoneChangeOpensAt', () => {
  it('is a week after the number was confirmed', () => {
    const at = '2026-12-01T00:00:00.000Z';
    expect(phoneChangeOpensAt(at)).toBe(Date.parse(at) + PHONE_CHANGE_LOCK_MS);
  });

  it('is open at once with no confirmation date', () => {
    expect(phoneChangeOpensAt(null)).toBe(0);
  });
});
