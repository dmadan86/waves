import { describe, expect, it, vi } from 'vitest';

import { friendlyError } from '@/lib/errors';
import { reportHandled } from '@/lib/observability';

// friendlyError reports the raw error to the crash reporter, which pulls the
// native Sentry pipeline — stub it so the pure string logic can be tested.
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));

const FALLBACK = 'Could not sign in.';
const OFFLINE = 'Check your connection.';
const TOO_MANY = 'Too many attempts. Wait a minute.';

const friendly = (caught: unknown): string =>
  friendlyError(caught, FALLBACK, 'test', OFFLINE, TOO_MANY);

describe('friendlyError', () => {
  it('maps a 429 status to the too-many-tries sentence', () => {
    // supabase-js AuthError shape on an email send-rate limit.
    expect(friendly({ status: 429, message: 'email rate limit exceeded' })).toBe(TOO_MANY);
  });

  it('maps a rate-limit message with no status to the too-many-tries sentence', () => {
    expect(friendly({ message: 'over_email_send_rate_limit' })).toBe(TOO_MANY);
  });

  it('returns the connection sentence for a network failure, never the raw string', () => {
    // The exact native-transport noise the offline branch exists to hide.
    const raw =
      'fetch failed: UnexpectedException: A TLS error caused the secure connection to fail. (at ExpoModulesCore/Promise.swift:56)';
    expect(friendly({ message: raw })).toBe(OFFLINE);
  });

  it('falls back for a schema-cache error rather than naming a function', () => {
    expect(friendly({ code: 'PGRST202', message: 'Could not find the function public.x' })).toBe(
      FALLBACK,
    );
  });

  it('falls back for anything unrecognised', () => {
    expect(friendly({ message: 'something odd' })).toBe(FALLBACK);
  });

  it('prefers the too-many sentence over the network branch when both could match', () => {
    // A 429 whose message also contains a network-ish word must still read as
    // rate-limited, because the rate-limit branch is checked first.
    expect(friendly({ status: 429, message: 'request failed: rate limit' })).toBe(TOO_MANY);
  });

  it('falls back when the session has gone mid-action', () => {
    expect(friendly({ message: 'JWT expired' })).toBe(FALLBACK);
    expect(friendly('NOT_SIGNED_IN')).toBe(FALLBACK);
  });

  it('falls back for anything the database rejected by name', () => {
    expect(friendly({ message: 'new row violates row-level security policy' })).toBe(FALLBACK);
    expect(friendly({ message: 'relation "groups" does not exist' })).toBe(FALLBACK);
  });

  it('reads a rate-limit error code even when the message says nothing', () => {
    expect(friendly({ code: 'over_request_rate_limit' })).toBe(TOO_MANY);
  });

  it('uses the fallback where the caller has no offline or too-many sentence', () => {
    expect(friendlyError({ status: 429 }, FALLBACK, 'test')).toBe(FALLBACK);
    expect(friendlyError({ message: 'Network request failed' }, FALLBACK, 'test')).toBe(FALLBACK);
  });

  it('does not report a dropped connection to the crash reporter, but does report the rest', () => {
    vi.mocked(reportHandled).mockClear();
    expect(friendly(new Error('Failed to send a request to the Edge Function'))).toBe(OFFLINE);
    expect(reportHandled).not.toHaveBeenCalled();
    friendly(new Error('something unexpected'));
    friendly({ status: 504, message: 'upstream timeout' });
    expect(reportHandled).toHaveBeenCalledTimes(2);
  });

  it('does not report a wrong password or an expired code', () => {
    vi.mocked(reportHandled).mockClear();
    friendly({ status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' });
    friendly({ status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' });
    expect(reportHandled).not.toHaveBeenCalled();
  });

  it('copes with nothing thrown at all', () => {
    expect(friendly(null)).toBe(FALLBACK);
    expect(friendly(undefined)).toBe(FALLBACK);
  });
});

describe('family and couple refusals', () => {
  it('says why a name-only member cannot be added', () => {
    expect(friendly({ message: 'FAMILY_NEEDS_ACCOUNT: family members need an account' })).toMatch(
      /own Waves account/,
    );
  });

  it('says a verified number is needed', () => {
    expect(friendly({ message: 'FAMILY_NEEDS_PHONE: verify a phone number first' })).toMatch(
      /verified phone number/,
    );
    expect(friendly({ code: 'PHONE_REQUIRED', message: 'x' })).toMatch(/verified phone number/);
  });
});
