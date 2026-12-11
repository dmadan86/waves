import { describe, expect, it, vi } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { groupsFamilyEn } from '../src/i18n-groups-family';
import { friendlyError } from '../src/lib/errors';
import {
  addOptionsFor,
  becomesFamily,
  coupleRoomLeft,
  familyRefusalKind,
  familyShareMessage,
  FamilyPhoneProblem,
  hasVerifiedPhone,
  inviteOutcome,
  isFamilyType,
  normaliseFamilyPhone,
  placeholderBlockers,
} from '../src/lib/familyMembers';

describe('which ways to add somebody a group offers', () => {
  it('Family and Couple invite a phone number, never a name', () => {
    for (const type of ['home', 'couple']) {
      expect(isFamilyType(type)).toBe(true);
      expect(addOptionsFor(type)).toEqual({ byName: false, fromGroup: false, byPhone: true });
    }
  });

  it('every other group type is unchanged', () => {
    for (const type of ['trip', 'friends', 'event', 'other', 'company', null, undefined]) {
      expect(isFamilyType(type)).toBe(false);
      expect(addOptionsFor(type)).toEqual({ byName: true, fromGroup: true, byPhone: false });
    }
  });
});

describe('a verified phone', () => {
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
      hasVerifiedPhone({ phone: '919876543210', phone_confirmed_at: 'x', is_anonymous: true }),
    ).toBe(false);
  });
});

describe('reading a typed number', () => {
  it('keeps a number that has its country code', () => {
    expect(normaliseFamilyPhone('+91 98765 43210', null)).toEqual({
      ok: true,
      phone: '+919876543210',
    });
  });

  it('reads a bare number in the account country', () => {
    expect(normaliseFamilyPhone('09876543210', 'IN')).toEqual({ ok: true, phone: '+919876543210' });
  });

  it('never guesses a country it was not given', () => {
    expect(normaliseFamilyPhone('9876543210', null)).toEqual({
      ok: false,
      problem: FamilyPhoneProblem.NeedsCountryCode,
    });
    expect(normaliseFamilyPhone('  ', 'IN')).toEqual({
      ok: false,
      problem: FamilyPhoneProblem.Empty,
    });
  });
});

describe('what an invite answered', () => {
  it('an account on Waves sees it in the app', () => {
    expect(inviteOutcome({ ok: true, on_waves: true })).toEqual({
      kind: 'on_waves',
      alreadyInvited: false,
    });
  });

  it('otherwise the group link is shown to send', () => {
    expect(inviteOutcome({ ok: true, on_waves: false, already_invited: true })).toEqual({
      kind: 'share',
      alreadyInvited: true,
    });
  });

  it('already in the group', () => {
    expect(inviteOutcome({ ok: true, on_waves: true, already_member: true })).toEqual({
      kind: 'already_member',
    });
  });

  it('words each refusal, and anything unknown as a failure', () => {
    const cases: [string | undefined, string][] = [
      ['NOT_FAMILY', 'notFamily'],
      ['SELF', 'self'],
      ['COUPLE_FULL', 'coupleFull'],
      ['TOO_MANY_PENDING', 'tooManyPending'],
      ['PHONE_NEEDS_COUNTRY_CODE', 'needsCountryCode'],
      ['NOT_A_MEMBER', 'failed'],
      [undefined, 'failed'],
    ];
    for (const [reason, refusal] of cases) {
      expect(inviteOutcome({ ok: false, reason })).toEqual({ kind: 'refused', refusal });
    }
    expect(inviteOutcome(null)).toEqual({ kind: 'refused', refusal: 'failed' });
  });
});

describe('a couple is two people', () => {
  it('a waiting invite holds the second place', () => {
    expect(coupleRoomLeft(1, 0)).toBe(1);
    expect(coupleRoomLeft(1, 1)).toBe(0);
    expect(coupleRoomLeft(2, 0)).toBe(0);
    expect(coupleRoomLeft(2, 3)).toBe(0);
  });
});

describe('the share message', () => {
  it('fills the group, the link and the number', () => {
    expect(
      familyShareMessage(groupsFamilyEn.shareMessage, {
        group: 'Home',
        link: 'https://x/join#t',
        phone: '+919876543210',
      }),
    ).toBe(
      'Join Home on Waves: https://x/join#t\nSign up with your phone number (+919876543210) and you can join.',
    );
  });
});

describe('turning a group into a Family or Couple', () => {
  it('names the live placeholders that block it', () => {
    expect(
      placeholderBlockers([
        { profile_id: null, ghost_name: 'Ravi' },
        { profile_id: 'p1', ghost_name: null },
        { profile_id: null, ghost_name: 'Gone', left_at: '2026-01-01' },
        { profile_id: null, ghost_name: 'Merged', merged_into_member_id: 'm1' },
        { profile_id: null, ghost_name: ' Asha ' },
      ]),
    ).toEqual(['Ravi', 'Asha']);
  });

  it('only a move into Family or Couple is checked', () => {
    expect(becomesFamily('trip', 'home')).toBe(true);
    expect(becomesFamily('friends', 'couple')).toBe(true);
    expect(becomesFamily('home', 'couple')).toBe(false);
    expect(becomesFamily('home', 'trip')).toBe(false);
  });
});

describe('the server’s family refusals', () => {
  const words = { fallback: 'fallback', offline: 'offline' };

  it('recognises the trigger codes and the join code', () => {
    expect(familyRefusalKind({ message: 'FAMILY_NEEDS_ACCOUNT: family members join…' })).toBe(
      'needsAccount',
    );
    expect(familyRefusalKind({ message: 'FAMILY_NEEDS_PHONE: add and verify…' })).toBe(
      'needsPhone',
    );
    expect(familyRefusalKind({ code: 'PHONE_REQUIRED', message: 'whatever' })).toBe('needsPhone');
    expect(familyRefusalKind({ message: 'something else' })).toBeNull();
    expect(familyRefusalKind(null)).toBeNull();
  });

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
    expect(groupsFamilyEn.refusalNeedsPhone).not.toMatch(/[A-Z]{2,}_[A-Z]/);
  });
});
