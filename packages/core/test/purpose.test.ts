import { describe, expect, it } from 'vitest';

import {
  NO_PURPOSES,
  prefsWithPurposes,
  purposesFromPrefs,
  showsBusiness,
  togglePurpose,
} from '../src/purpose/index';

describe('what a person uses Waves for', () => {
  it('reads nothing when the question was never answered', () => {
    for (const prefs of [null, undefined, {}, { intent: 'work' }])
      expect(purposesFromPrefs(prefs)).toEqual(NO_PURPOSES);
  });

  it('tells a skipped question from one never asked', () => {
    expect(purposesFromPrefs({ intent: [], intentAt: 5 })).toEqual({ picks: [], at: 5 });
  });

  it('keeps answers saved before the date existed, and drops unknown or repeated ones', () => {
    expect(purposesFromPrefs({ intent: ['work', 'x', 'work', 'trip'] })).toEqual({
      picks: ['work', 'trip'],
      at: 1,
    });
  });

  it('writes the answer without losing other preferences', () => {
    const next = prefsWithPurposes({ dollarMeans: 'USD' }, { picks: ['own'], at: 9 });
    expect(next).toEqual({ dollarMeans: 'USD', intent: ['own'], intentAt: 9 });
    expect(purposesFromPrefs(next)).toEqual({ picks: ['own'], at: 9 });
  });

  it('adds a pick at the end and removes it on a second tap', () => {
    expect(togglePurpose(['trip'], 'work')).toEqual(['trip', 'work']);
    expect(togglePurpose(['trip', 'work'], 'trip')).toEqual(['work']);
  });

  it('offers business only to people who chose it or are in one', () => {
    expect(showsBusiness([], false)).toBe(false);
    expect(showsBusiness(['trip', 'own'], false)).toBe(false);
    expect(showsBusiness(['trip', 'work'], false)).toBe(true);
    expect(showsBusiness([], true)).toBe(true);
  });
});
