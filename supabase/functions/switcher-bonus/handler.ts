/**
 * switcher-bonus — free Ask Waves questions, once, for bringing your history
 * from another money app.
 *
 * Every rule lives in `waves_switcher_bonus_claim` (migration
 * 20270330090000_switcher_bonus): a signed-in account that is not a guest, enough
 * imported ledger entries already synced to the server, once per account and
 * per identity ever, paid into the one credit wallet. The amount is the
 * `switcher_bonus_questions` knob in `ad_reward_settings`, never a number the
 * app sends.
 *
 * What this function adds is *who*: the account is read off the caller's own
 * JWT, never the body (there is no body), and the call is rate limited. The
 * database function takes the profile as an argument, which is why it is
 * service role only.
 *
 * A refusal is data, not an error: 200 with `{ granted: false, reason }`, so the
 * app can stay quiet about it.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { HttpError } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';

export interface SwitcherBonusDeps {
  /** Service-role client: `waves_switcher_bonus_claim` refuses any other caller. */
  service: () => SupabaseClient;
  /** The caller's own profile id, from their Supabase session, or null. */
  callerId: (request: Request) => Promise<string | null>;
}

/** Every refusal the app knows how to word (or stay quiet about). */
export type SwitcherBonusReason = 'ALREADY_GRANTED' | 'NOT_ELIGIBLE' | 'NOT_ENOUGH' | 'OFF';
const REASONS: ReadonlySet<string> = new Set([
  'ALREADY_GRANTED',
  'NOT_ELIGIBLE',
  'NOT_ENOUGH',
  'OFF',
]);

interface ClaimResult {
  ok?: boolean;
  granted?: boolean;
  reason?: string;
  credits?: number;
  questions?: number;
  balance?: number;
  found?: number;
  needed?: number;
  days?: number;
  days_needed?: number;
}

function reply(
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

const whole = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;

export async function handleSwitcherBonus(
  request: Request,
  deps: SwitcherBonusDeps,
): Promise<Response> {
  if (request.method !== 'POST') {
    return reply(405, { code: 'METHOD_NOT_ALLOWED', message: 'Use POST' });
  }

  const caller = await deps.callerId(request);
  if (!caller) return reply(401, { code: 'NOT_AUTHENTICATED', message: 'Sign in first' });

  const service = deps.service();
  try {
    await enforceRateLimit(service, request, 'switcher-bonus', caller);
  } catch (error) {
    if (error instanceof HttpError) {
      return reply(error.status, { code: error.code, message: error.message }, error.headers);
    }
    console.error('switcher-bonus rate limit check threw:', error);
    return reply(503, { code: 'FAILED', message: 'Try again later.' });
  }

  let data: unknown;
  try {
    const answer = await service.rpc('waves_switcher_bonus_claim', { p_profile: caller });
    if (answer.error) {
      console.error('switcher-bonus claim failed:', answer.error.message);
      return reply(500, { code: 'FAILED', message: 'Try again later.' });
    }
    data = answer.data;
  } catch (error) {
    console.error('switcher-bonus could not reach the database:', error);
    return reply(500, { code: 'FAILED', message: 'Try again later.' });
  }

  const result = (data ?? {}) as ClaimResult;
  if (result.ok === true && result.granted === true) {
    return reply(200, {
      granted: true,
      credits: whole(result.credits) ?? 0,
      questions: whole(result.questions) ?? 0,
      balance: whole(result.balance) ?? null,
    });
  }
  if (result.ok === false && typeof result.reason === 'string' && REASONS.has(result.reason)) {
    return reply(200, {
      granted: false,
      reason: result.reason,
      ...(whole(result.questions) !== undefined ? { questions: whole(result.questions) } : {}),
      ...(whole(result.found) !== undefined ? { found: whole(result.found) } : {}),
      ...(whole(result.needed) !== undefined ? { needed: whole(result.needed) } : {}),
      ...(whole(result.days) !== undefined ? { days: whole(result.days) } : {}),
      ...(whole(result.days_needed) !== undefined ? { daysNeeded: whole(result.days_needed) } : {}),
    });
  }

  console.error('switcher-bonus got an answer it does not know:', JSON.stringify(data));
  return reply(500, { code: 'FAILED', message: 'Try again later.' });
}
