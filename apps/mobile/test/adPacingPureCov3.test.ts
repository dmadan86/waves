import { describe, expect, it } from 'vitest';
import {
  gateAllows,
  gateRequired,
  looksAdBlocked,
  paceExpense,
  initialPacing,
  AD_PACING_DEFAULTS,
} from '../src/lib/adPacingPure';

describe('ad pacing rules', () => {
  it('holds ineligible and grace-period saves without showing an ad', () => {
    const state = initialPacing(9);
    const base = {
      now: 2_000_000_000,
      createdAt: 0,
      sessionStartedAt: 0,
      enabled: true,
      paid: false,
      personal: false,
      saved: true,
      online: true,
      lastAdAt: 0,
      lastRewardedAt: 0,
      lastInterstitialAt: 0,
    };
    expect(paceExpense(state, { ...base, paid: true }).reason).toBe('ineligible');
    expect(paceExpense(state, { ...base, createdAt: base.now }).reason).toBe('blocked_grace');
  });
  it('deduplicates recent edits and consumes pacing budget on an eligible attempt', () => {
    const base = {
      now: 2_000_000_000,
      createdAt: 0,
      sessionStartedAt: 0,
      enabled: true,
      paid: false,
      personal: false,
      saved: true,
      online: true,
      lastAdAt: 0,
      lastRewardedAt: 0,
      lastInterstitialAt: 0,
    };
    const state = { ...initialPacing(1), total: 10, since: 20 };
    const edit = paceExpense(
      state,
      { ...base, editOf: 'e' },
      {
        ...AD_PACING_DEFAULTS,
        grace_days: 0,
        grace_expenses: 0,
        gap_min: 1,
        gap_max: 1,
        session_grace_seconds: 0,
        cooldown_seconds: 0,
      },
    );
    const again = paceExpense(edit.state, { ...base, now: base.now + 1, editOf: 'e' });
    expect(again.reason).toBe('recent_edit');
    expect(edit.state.edited?.e).toBe(base.now);
  });
  it('recognizes blocked ad DNS and applies group gate defaults', () => {
    expect(looksAdBlocked('Unable to resolve host pagead2.googlesyndication.com')).toBe(true);
    expect(looksAdBlocked('connection refused')).toBe(false);
    expect(
      gateRequired({
        enabled: true,
        paid: false,
        placement: 'group_create_rewarded',
        groupsCreated: 2,
      }),
    ).toBe(true);
    expect(gateAllows('failed')).toBe(false);
  });
});
