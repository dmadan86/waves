import { describe, expect, it } from 'vitest';

import { logoRefusal, twoStepBlocksGroup } from '@/lib/logoGate';

const G = 'g-1';

describe('logoRefusal', () => {
  it('names two-step when the company requires it and this session has not verified', () => {
    const status = { sessionVerified: false, requiring: [{ groupId: G }] };
    expect(twoStepBlocksGroup(status, G)).toBe(true);
    expect(logoRefusal(status, G)).toBe('twoStep');
  });

  it('falls back to the admin message once the session is verified', () => {
    expect(logoRefusal({ sessionVerified: true, requiring: [{ groupId: G }] }, G)).toBe('notAdmin');
  });

  it('falls back to the admin message when another company is the one asking', () => {
    expect(logoRefusal({ sessionVerified: false, requiring: [{ groupId: 'other' }] }, G)).toBe(
      'notAdmin',
    );
  });

  it('falls back to the admin message with no status (older server, offline)', () => {
    expect(logoRefusal(null, G)).toBe('notAdmin');
    expect(logoRefusal(undefined, G)).toBe('notAdmin');
  });
});
