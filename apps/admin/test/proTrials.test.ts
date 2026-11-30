import { describe, expect, it } from 'vitest';
import { trialStats } from '../src/lib/proTrials';

const now = Date.parse('2026-12-01T00:00:00Z');
const day = (n: number) => new Date(now + n * 86_400_000).toISOString();

describe('trialStats', () => {
  it('counts active, ended in 30 days, and conversions within 7 days of the end', () => {
    const trials = [
      { profile_id: 'a', status: 'active', created_at: day(-10), current_period_end: day(5) },
      { profile_id: 'b', status: 'expired', created_at: day(-25), current_period_end: day(-10) },
      { profile_id: 'c', status: 'expired', created_at: day(-25), current_period_end: day(-10) },
      { profile_id: 'd', status: 'expired', created_at: day(-55), current_period_end: day(-40) },
      { profile_id: 't', status: 'active', created_at: day(-12), current_period_end: day(3) },
    ];
    const paid = [
      { profile_id: 'b', created_at: day(-4) },
      { profile_id: 'c', created_at: day(-1) },
    ];
    expect(trialStats(trials, paid, new Set(['t']), now)).toEqual({
      active: 1,
      ended: 2,
      converted: 1,
    });
  });

  it('does not count a purchase more than 7 days after the trial ended', () => {
    const trials = [
      { profile_id: 'b', status: 'expired', created_at: day(-35), current_period_end: day(-20) },
    ];
    const paid = [{ profile_id: 'b', created_at: day(-5) }];
    expect(trialStats(trials, paid, new Set(), now).converted).toBe(0);
  });

  it('does not count a purchase made before the trial began', () => {
    const trials = [
      { profile_id: 'b', status: 'expired', created_at: day(-25), current_period_end: day(-10) },
    ];
    const paid = [{ profile_id: 'b', created_at: day(-30) }];
    expect(trialStats(trials, paid, new Set(), now).converted).toBe(0);
  });
});
