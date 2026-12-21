import { describe, expect, it } from 'vitest';

import { formatHoldTime, holdPlan } from '@/lib/holdVoicePure';

const ready = {
  recognition: true,
  micGranted: true,
  statusReady: true,
  consentReady: true,
  agentServerOn: true,
  consent: 'granted' as const,
};

describe('holdPlan', () => {
  it('holds on the spot when everything is granted', () => {
    expect(holdPlan(ready)).toBe('overlay');
    expect(holdPlan({ ...ready, agentServerOn: false, consent: 'needed' })).toBe('overlay');
    expect(holdPlan({ ...ready, consent: 'revoked' })).toBe('overlay');
  });
  it('opens the screen when consent is still to be asked', () => {
    expect(holdPlan({ ...ready, consent: 'needed' })).toBe('screen');
  });
  it('opens the screen without mic permission, recogniser or known status', () => {
    expect(holdPlan({ ...ready, micGranted: false })).toBe('screen');
    expect(holdPlan({ ...ready, recognition: false })).toBe('screen');
    expect(holdPlan({ ...ready, statusReady: false })).toBe('screen');
    expect(holdPlan({ ...ready, consentReady: false })).toBe('screen');
  });
});

describe('formatHoldTime', () => {
  it('reads minutes and seconds', () => {
    expect(formatHoldTime(0)).toBe('0:00');
    expect(formatHoldTime(3400)).toBe('0:03');
    expect(formatHoldTime(65000)).toBe('1:05');
  });
});

describe('an empty hold', () => {
  it('files nothing, so a hold that never got the mic ends quietly', async () => {
    const { worthFiling } = await import('@/lib/voiceDraftPure');
    expect(worthFiling('')).toBe(false);
  });
});
