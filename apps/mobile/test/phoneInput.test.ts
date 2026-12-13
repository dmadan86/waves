import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));

import { shouldClearAuthError } from '../src/lib/authErrorResetPure';
import { friendlyError, rateLimitWaitSeconds } from '../src/lib/errors';
import { applyTypedPhone } from '../src/lib/phoneInput';

describe('applyTypedPhone', () => {
  it('leaves plain digits alone', () => {
    expect(applyTypedPhone('7700900123', 'GB')).toEqual({ country: 'GB', national: '7700900123' });
  });
  it('moves a typed +code to the picker and strips it from the field', () => {
    expect(applyTypedPhone('+44 7700 900123', 'US')).toEqual({
      country: 'GB',
      national: '7700900123',
    });
  });
  it('keeps Canada when +1 is typed with CA picked', () => {
    expect(applyTypedPhone('+14165550123', 'CA')).toEqual({
      country: 'CA',
      national: '4165550123',
    });
  });
  it('keeps a code still being typed', () => {
    expect(applyTypedPhone('+', 'FR').national).toBe('+');
  });
});

describe('rate-limit message', () => {
  const caught = {
    status: 429,
    message: 'For security purposes, you can only request this after 47 seconds.',
  };
  it('reads the wait the server names', () => {
    expect(rateLimitWaitSeconds(caught.message)).toBe(47);
    expect(rateLimitWaitSeconds('rate limit exceeded')).toBeNull();
  });
  it('shows the wait when named, a generic line otherwise', () => {
    expect(friendlyError(caught, 'x', 't', 'o', 'generic', 'wait {s}s')).toBe('wait 47s');
    expect(
      friendlyError({ status: 429, message: 'rate limit' }, 'x', 't', 'o', 'generic', 'wait {s}s'),
    ).toBe('generic');
  });
});

describe('stale sign-in error', () => {
  it('clears on foreground unless a sign-in is in flight', () => {
    expect(shouldClearAuthError('active', false)).toBe(true);
    expect(shouldClearAuthError('active', true)).toBe(false);
    expect(shouldClearAuthError('background', false)).toBe(false);
  });
});
