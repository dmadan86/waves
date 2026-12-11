import { describe, expect, it } from 'vitest';

import { groupSettingsRows } from '@/lib/groupSettingsRows';

describe('groupSettingsRows', () => {
  it('shows Families only for multi-household split groups', () => {
    for (const type of ['trip', 'event', 'friends', 'other']) {
      expect(groupSettingsRows({ type }).families).toBe(true);
    }
    for (const type of ['home', 'couple', 'company']) {
      expect(groupSettingsRows({ type }).families).toBe(false);
    }
    expect(groupSettingsRows({ type: 'other', ledger_mode: 'pool' }).families).toBe(false);
  });

  it('hides tag, shared pot, fewer repayments and duplicate for Family and Couple', () => {
    for (const type of ['home', 'couple']) {
      const rows = groupSettingsRows({ type });
      expect([rows.tag, rows.sharedPot, rows.simplify, rows.duplicate]).toEqual([
        false,
        false,
        false,
        false,
      ]);
      expect(groupSettingsRows({ type, ledger_mode: 'pool' }).sharedPot).toBe(true);
    }
    const trip = groupSettingsRows({ type: 'trip' });
    expect([trip.tag, trip.simplify, trip.duplicate]).toEqual([true, true, true]);
  });
});
