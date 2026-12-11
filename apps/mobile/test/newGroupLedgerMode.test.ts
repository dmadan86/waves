/**
 * Family (home) and Couple groups are made like any other kind: Create makes the
 * group straight away on the split ledger, with no "how do you handle money"
 * question, and the household extras do not wait on choosing a shared pot.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { hasHouseholdHome, ledgerModeOf } from '@waves/core';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { GroupType } from '@/data/types';

vi.mock('react-native', () => ({}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const src = (p: string): string => readFileSync(p, 'utf8');
const newGroup = src('src/app/new-group.tsx');

describe('new group: type -> ledger mode', () => {
  it('asks no money question for any kind and creates on the first tap', () => {
    expect(newGroup).not.toMatch(/askingMode|setAskingMode|LedgerModeCards/);
    expect(newGroup).not.toMatch(/POOLABLE_GROUP_TYPES/);
    expect(newGroup).toMatch(/onPress=\{\(\) => void submit\(\)\}/);
  });

  it('never sends ledger_mode, so every kind gets the split column default', () => {
    expect(newGroup).not.toMatch(/ledger_mode/);
    // What a fresh Family or Couple row reads as: no ledger_mode, or the column default.
    for (const type of [GroupType.Home, GroupType.Couple]) {
      expect(ledgerModeOf({ type } as { ledger_mode?: string })).toBe('split');
      expect(ledgerModeOf({ type, ledger_mode: 'split' } as { ledger_mode?: string })).toBe(
        'split',
      );
    }
  });

  it('gives a split Family or Couple group the household home', () => {
    for (const type of [GroupType.Home, GroupType.Couple]) {
      expect(hasHouseholdHome({ type, ledger_mode: 'split' })).toBe(true);
      expect(hasHouseholdHome({ type })).toBe(true);
    }
  });

  it('reminds about and lists household bills in split households too', () => {
    for (const file of ['src/data/groupRecurring.ts', 'src/data/homeSpaces.ts']) {
      expect(src(file)).toMatch(/if \(!hasHouseholdHome\(group as never\)\) continue;/);
      expect(src(file)).not.toMatch(/if \(!isPoolGroup\(group as never\)\) continue;/);
    }
  });

  it('keeps the shared-pot switch only for groups already in pool mode', () => {
    const settings = src('src/app/group/[id]/settings.tsx');
    expect(settings).toMatch(/shows.sharedPot && isPoolGroup\(group\.data\) \?/);
  });

  it('drops the strings only the removed question used', () => {
    const household = STRINGS_BY_LANGUAGE.en.household as Record<string, unknown>;
    for (const key of ['askTitle', 'askTitleNoName', 'askSub', 'splitBody', 'continue'])
      expect(household[key]).toBeUndefined();
  });
});
