/**
 * Coverage for switcher-bonus — the once-ever free Ask questions for importing
 * another app's history.
 *
 * The rules (not a guest, enough synced imported entries, once per identity,
 * the amount) live in Postgres and are covered in
 * `packages/db/test/switcher-bonus.test.ts`. Pinned here:
 *
 *   * the account is the caller's, from their session, never the body;
 *   * the call is rate limited before the database is asked;
 *   * each answer becomes the shape the app reads, and anything unexpected is a
 *     plain 500, never a grant.
 */

import { describe, expect, it, vi } from 'vitest';

import { handleSwitcherBonus, type SwitcherBonusDeps } from './handler.ts';

function request(method = 'POST', body: unknown = {}): Request {
  return new Request('https://edge.test/switcher-bonus', {
    method,
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
}

function deps(
  overrides: {
    callerId?: string | null;
    claim?: { data?: unknown; error?: { message: string } | null };
    rateAllowed?: boolean;
  } = {},
): SwitcherBonusDeps & { rpc: ReturnType<typeof vi.fn> } {
  const rpc = vi.fn((name: string) => {
    if (name === 'waves_rate_limit') {
      return Promise.resolve({
        data: { allowed: overrides.rateAllowed ?? true, retryAfter: 60, limit: 12, remaining: 0 },
        error: null,
      });
    }
    if (name === 'waves_switcher_bonus_claim') {
      return Promise.resolve({
        data: overrides.claim?.data ?? {
          ok: true,
          granted: true,
          credits: 20,
          questions: 20,
          balance: 26,
        },
        error: overrides.claim?.error ?? null,
      });
    }
    return Promise.resolve({ data: null, error: null });
  });
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    service: () => ({ rpc }) as any,
    callerId: () =>
      Promise.resolve(overrides.callerId === undefined ? 'user-1' : overrides.callerId),
    rpc,
  };
}

describe('handleSwitcherBonus', () => {
  it('pays the caller, never an account named in the body', async () => {
    const d = deps();
    const response = await handleSwitcherBonus(request('POST', { profile: 'someone-else' }), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      granted: true,
      credits: 20,
      questions: 20,
      balance: 26,
    });
    expect(d.rpc).toHaveBeenCalledWith('waves_switcher_bonus_claim', { p_profile: 'user-1' });
  });

  it('refuses without a session, before touching the database', async () => {
    const d = deps({ callerId: null });
    const response = await handleSwitcherBonus(request(), d);
    expect(response.status).toBe(401);
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it('only answers POST', async () => {
    expect((await handleSwitcherBonus(request('GET'), deps())).status).toBe(405);
  });

  it('is rate limited before the claim', async () => {
    const d = deps({ rateAllowed: false });
    const response = await handleSwitcherBonus(request(), d);
    expect(response.status).toBe(429);
    expect((await response.json()).code).toBe('RATE_LIMITED');
    expect(d.rpc).not.toHaveBeenCalledWith('waves_switcher_bonus_claim', expect.anything());
  });

  it.each(['ALREADY_GRANTED', 'NOT_ELIGIBLE', 'NOT_ENOUGH', 'OFF'])(
    'passes %s through as a quiet refusal',
    async (reason) => {
      const response = await handleSwitcherBonus(
        request(),
        deps({ claim: { data: { ok: false, reason, found: 3, needed: 20 } } }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ granted: false, reason, found: 3, needed: 20 });
    },
  );

  it('keeps the date-spread figures on a NOT_ENOUGH', async () => {
    const response = await handleSwitcherBonus(
      request(),
      deps({
        claim: {
          data: { ok: false, reason: 'NOT_ENOUGH', found: 25, needed: 20, days: 2, days_needed: 5 },
        },
      }),
    );
    expect(await response.json()).toEqual({
      granted: false,
      reason: 'NOT_ENOUGH',
      found: 25,
      needed: 20,
      days: 2,
      daysNeeded: 5,
    });
  });

  it('a database error or an unknown answer is a 500, never a grant', async () => {
    const failed = await handleSwitcherBonus(
      request(),
      deps({ claim: { data: null, error: { message: 'boom' } } }),
    );
    expect(failed.status).toBe(500);
    const odd = await handleSwitcherBonus(
      request(),
      deps({ claim: { data: { ok: false, reason: 'SOMETHING_NEW' } } }),
    );
    expect(odd.status).toBe(500);
    const half = await handleSwitcherBonus(request(), deps({ claim: { data: { ok: true } } }));
    expect(half.status).toBe(500);
  });
});
