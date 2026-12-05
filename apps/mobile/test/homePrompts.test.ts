import { describe, expect, it } from 'vitest';

import {
  backupWorthAsking,
  daysUsed,
  pickPromptRow,
  tourDue,
  wantsGuestRow,
  wantsLockRow,
  wantsTipRow,
} from '../src/lib/homePrompts';

const none = { restore: false, backup: false, lock: false, tip: false, guest: false };

describe('lock row', () => {
  const base = { supported: true, enabled: false, expenses: 3, dismissed: false };
  it('waits for the third expense', () => {
    expect(wantsLockRow({ ...base, expenses: 2 })).toBe(false);
    expect(wantsLockRow(base)).toBe(true);
  });
  it('stays quiet when on, dismissed or unsupported', () => {
    expect(wantsLockRow({ ...base, enabled: true })).toBe(false);
    expect(wantsLockRow({ ...base, dismissed: true })).toBe(false);
    expect(wantsLockRow({ ...base, supported: false })).toBe(false);
  });
});

describe('backup row trigger', () => {
  it('needs 10 records or day 7', () => {
    expect(backupWorthAsking(9, 6)).toBe(false);
    expect(backupWorthAsking(10, 0)).toBe(true);
    expect(backupWorthAsking(1, 7)).toBe(true);
  });
  it('counts days since the account was created', () => {
    const now = Date.UTC(2026, 11, 10);
    expect(daysUsed('2026-12-03T00:00:00Z', now)).toBe(7);
    expect(daysUsed(undefined, now)).toBe(0);
  });
});

describe('tip row', () => {
  const base = { daysUsed: 3, hasTip: true, hiddenOn: null, today: '2026-12-05' };
  it('starts on day 3 with a tip to show', () => {
    expect(wantsTipRow({ ...base, daysUsed: 2 })).toBe(false);
    expect(wantsTipRow(base)).toBe(true);
    expect(wantsTipRow({ ...base, hasTip: false })).toBe(false);
  });
  it('rests for the day once closed', () => {
    expect(wantsTipRow({ ...base, hiddenOn: '2026-12-05' })).toBe(false);
    expect(wantsTipRow({ ...base, hiddenOn: '2026-12-04' })).toBe(true);
  });
});

describe('guest row', () => {
  const base = { isGuest: true, expenses: 3, hiddenOn: null, today: '2026-12-05' };
  it('shows after the guest third expense, only to guests', () => {
    expect(wantsGuestRow({ ...base, expenses: 2 })).toBe(false);
    expect(wantsGuestRow(base)).toBe(true);
    expect(wantsGuestRow({ ...base, isGuest: false })).toBe(false);
    expect(wantsGuestRow({ ...base, hiddenOn: '2026-12-05' })).toBe(false);
  });
});

describe('home tour', () => {
  it('only from the second Home visit', () => {
    expect(tourDue(null)).toBe(false);
    expect(tourDue(1)).toBe(false);
    expect(tourDue(2)).toBe(true);
  });
});

describe('pickPromptRow', () => {
  it('shows one row, restore first and the tip last', () => {
    expect(pickPromptRow(none)).toBeNull();
    expect(pickPromptRow({ ...none, tip: true, lock: true })).toBe('lock');
    expect(pickPromptRow({ ...none, tip: true, backup: true, restore: true })).toBe('restore');
    expect(pickPromptRow({ ...none, tip: true })).toBe('tip');
  });
});
