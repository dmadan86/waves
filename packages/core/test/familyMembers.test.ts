/**
 * Family and Couple groups take only real Waves accounts with a verified phone
 * number. The shared half of the rule, used by both the phone and the web.
 */

import { describe, expect, it } from 'vitest';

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
  placeholderBlockers,
  readFamilyPhone,
} from '../src';

describe('which groups and which ways to add somebody', () => {
  it('Family (home) and Couple invite a phone number, never a name', () => {
    for (const type of ['home', 'couple']) {
      expect(isFamilyType(type)).toBe(true);
      expect(addOptionsFor(type)).toEqual({ byName: false, fromGroup: false, byPhone: true });
    }
  });

  it('every other group type is unchanged', () => {
    for (const type of ['trip', 'friends', 'event', 'other', 'company', '', null, undefined]) {
      expect(isFamilyType(type)).toBe(false);
      expect(addOptionsFor(type)).toEqual({ byName: true, fromGroup: true, byPhone: false });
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
      hasVerifiedPhone({ phone: '919876543210', phone_confirmed_at: 'x', is_anonymous: true }),
    ).toBe(false);
  });
});

describe('readFamilyPhone', () => {
  it('keeps a number with its country code, whatever the region', () => {
    expect(readFamilyPhone('+44 7700 900123', '+91')).toEqual({
      ok: true,
      phone: '+447700900123',
    });
  });

  it('reads a local number in the region given, dropping a trunk 0', () => {
    expect(readFamilyPhone('09876 543210', '+91')).toEqual({ ok: true, phone: '+919876543210' });
  });

  it('says empty for nothing typed', () => {
    expect(readFamilyPhone('  ', '+91')).toEqual({ ok: false, problem: FamilyPhoneProblem.Empty });
  });

  it('never guesses a region it was not given, and refuses a non-number', () => {
    expect(readFamilyPhone('98765 43210', null)).toEqual({
      ok: false,
      problem: FamilyPhoneProblem.NeedsCountryCode,
    });
    expect(readFamilyPhone('12', '+91').ok).toBe(false);
  });
});

describe('inviteOutcome', () => {
  it('on Waves: they see it in the app', () => {
    expect(inviteOutcome({ ok: true, on_waves: true })).toEqual({
      kind: 'on_waves',
      alreadyInvited: false,
    });
  });

  it('not on Waves: the group link is shared', () => {
    expect(inviteOutcome({ ok: true, on_waves: false, already_invited: true })).toEqual({
      kind: 'share',
      alreadyInvited: true,
    });
  });

  it('already in the group', () => {
    expect(inviteOutcome({ ok: true, already_member: true, on_waves: true })).toEqual({
      kind: 'already_member',
    });
  });

  it('names each refusal, and anything unknown as a failure', () => {
    const cases: [string | undefined, string][] = [
      ['NOT_FAMILY', 'notFamily'],
      ['SELF', 'self'],
      ['COUPLE_FULL', 'coupleFull'],
      ['TOO_MANY_PENDING', 'tooManyPending'],
      ['PHONE_NEEDS_COUNTRY_CODE', 'needsCountryCode'],
      ['SOMETHING_NEW', 'failed'],
      [undefined, 'failed'],
    ];
    for (const [reason, refusal] of cases) {
      expect(inviteOutcome({ ok: false, reason })).toEqual({ kind: 'refused', refusal });
    }
    expect(inviteOutcome(null)).toEqual({ kind: 'refused', refusal: 'failed' });
  });
});

describe('familyRefusalKind', () => {
  it('reads the database and join codes out of an error', () => {
    expect(familyRefusalKind(new Error('FAMILY_NEEDS_ACCOUNT: no placeholders here'))).toBe(
      'needsAccount',
    );
    expect(familyRefusalKind({ message: 'FAMILY_NEEDS_PHONE: verify first' })).toBe('needsPhone');
    expect(familyRefusalKind({ code: 'PHONE_REQUIRED', message: 'x' })).toBe('needsPhone');
    expect(familyRefusalKind(new Error('COUPLE_FULL'))).toBeNull();
    expect(familyRefusalKind(null)).toBeNull();
  });
});

describe('sharing and the couple cap', () => {
  it('fills the group, the link and the number to sign up with', () => {
    expect(
      familyShareMessage('Join {group}: {link} (use {phone})', {
        group: 'Home',
        link: 'https://x/j/abc',
        phone: '+919876543210',
      }),
    ).toBe('Join Home: https://x/j/abc (use +919876543210)');
  });

  it('a couple is two people, and a waiting invite holds a place', () => {
    expect(coupleRoomLeft(1, 0)).toBe(1);
    expect(coupleRoomLeft(1, 1)).toBe(0);
    expect(coupleRoomLeft(2, 0)).toBe(0);
    expect(coupleRoomLeft(3, 2)).toBe(0);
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
