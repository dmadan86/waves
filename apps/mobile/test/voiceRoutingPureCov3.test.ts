import { describe, expect, it } from 'vitest';
import { PlanTier } from '@waves/core';
import { streamsToCloud } from '../src/lib/voiceRoutingPure';

describe('voice cloud routing', () => {
  const now = new Date('2026-12-17T00:00:00Z');
  it('allows paid tiers, explicit trials and unexpired trial voice windows', () => {
    expect(streamsToCloud(null, PlanTier.Pro, now)).toBe(true);
    expect(streamsToCloud({ plan: 'free', trial: true }, PlanTier.Free, now)).toBe(true);
    expect(
      streamsToCloud({ plan: 'free', trialVoiceUntil: '2026-12-18T00:00:00Z' }, PlanTier.Free, now),
    ).toBe(true);
  });
  it('keeps free plans local when trial is absent, expired or invalid', () => {
    expect(streamsToCloud(null, PlanTier.Free, now)).toBe(false);
    expect(streamsToCloud({ plan: 'free', trialVoiceUntil: 'bad date' }, PlanTier.Free, now)).toBe(
      false,
    );
    expect(
      streamsToCloud({ plan: 'free', trialVoiceUntil: '2026-12-16T00:00:00Z' }, PlanTier.Free, now),
    ).toBe(false);
  });
});
