/**
 * Database errors, said out loud in a way somebody can act on.
 *
 * Found by running the feedback screen on an emulator against a project the
 * migration had not reached: the screen showed
 *
 *   Could not find the function public.waves_submit_feedback(p_app_version,
 *   p_kind, p_message, p_platform) in the schema cache
 *
 * to a person who was in the middle of typing a complaint. PostgREST messages
 * are written for whoever wrote the query, and every one of them is a sentence
 * about the schema rather than about what the person just tried to do.
 *
 * The original is not thrown away — it goes to the crash reporter, which is
 * where a message naming a function signature is actually useful.
 */

import { markSessionError } from '@/lib/reviewPrompt/session';
import { companyErrorText } from '@waves/core';

import { familyByLanguage, familyEn } from '@/i18n/family';
import { errorLanguage } from '@/lib/errorLanguage';
import { reportHandled } from '@/lib/observability';

/** The shape supabase-js hands back on a failed rpc or auth call. */
interface Postgrestish {
  message?: string;
  code?: string;
  /** supabase-js AuthError carries the HTTP status — 429 on a rate limit. */
  status?: number;
}

/**
 * The wait a rate-limit refusal names, in seconds. Supabase Auth words it as
 * "...you can only request this after 47 seconds"; null when it names none.
 */
export function rateLimitWaitSeconds(message: string): number | null {
  const match = /(\d+)\s*(?:second|sec)/i.exec(message);
  const seconds = match ? Number(match[1]) : NaN;
  return seconds > 0 && seconds < 3600 ? seconds : null;
}

export function friendlyError(
  caught: unknown,
  fallback: string,
  where: string,
  offline?: string,
  tooMany?: string,
  /** The same sentence with `{s}` where the wait goes, used when the server names one. */
  tooManyWait?: string,
): string {
  markSessionError();
  const error = (caught ?? {}) as Postgrestish;
  const message =
    typeof error.message === 'string' ? error.message : typeof caught === 'string' ? caught : '';

  // A dropped connection is the phone's state, not a bug: don't report it.
  // Only transport failures that never reached a server (no HTTP status);
  // a 5xx or a database error mentioning "timeout" is still reported.
  const transport =
    error.status === undefined &&
    /network request failed|fetch failed|failed to fetch|failed to send a request/i.test(message);
  const network =
    transport ||
    /network request failed|fetch failed|timeout|offline|tls|secure connection/i.test(message);
  // Reported, then replaced. A build that reaches a project without the
  // migration is a deployment mistake somebody has to hear about.
  // A wrong password or an expired code is the person's typo, not a fault.
  const typo = error.code === 'invalid_credentials' || error.code === 'otp_expired';
  if (!transport && !typo) reportHandled(caught, where);

  // No such function or table: the server is older than this build.
  if (error.code === 'PGRST202' || error.code === 'PGRST205' || /schema cache/i.test(message)) {
    return fallback;
  }
  // Signed out mid-action, or a token that expired while the screen was open.
  if (/NOT_SIGNED_IN|JWT|not authenticated/i.test(message)) {
    // A revoked session is ended (and the door says so) instead of failing forever.
    // Loaded on demand: sessionLost reaches the backend client, which this pure helper must not.
    void import('@/lib/sessionLost').then((m) => m.endSessionIfRevoked()).catch(() => undefined);
    return fallback;
  }
  // A company refusal (wages, leave, ids...) has its own plain sentence: say what to fix.
  const own =
    companyErrorText(error.code, errorLanguage()) ?? companyErrorText(message, errorLanguage());
  if (own) return own;

  // Family and couple groups take only real accounts with a verified number
  // (20270408090000_family_verified_members). Said plainly wherever an add or a
  // join reaches one: voice, captures, the members screen.
  if (/FAMILY_NEEDS_ACCOUNT/.test(message))
    return (familyByLanguage[errorLanguage()] ?? familyEn).refusalNeedsAccount;
  if (/FAMILY_NEEDS_PHONE|PHONE_REQUIRED/.test(message) || error.code === 'PHONE_REQUIRED') {
    return (familyByLanguage[errorLanguage()] ?? familyEn).refusalNeedsPhone;
  }

  // Anything the database rejected by name is still not a sentence.
  if (/violates|constraint|permission denied|relation .* does not exist/i.test(message)) {
    return fallback;
  }

  // Too many requests in too short a window — the one-time-code buttons hit
  // Supabase's email send-rate limit if tapped repeatedly. "Could not sign in"
  // reads as a rejected credential here, which is wrong: the request was fine,
  // there were just too many. Say to wait, not to doubt what they typed.
  if (
    error.status === 429 ||
    /rate limit|too many requests|over_.*_rate_limit/i.test(message) ||
    /rate.?limit/i.test(typeof error.code === 'string' ? error.code : '')
  ) {
    const wait = rateLimitWaitSeconds(message);
    if (wait && tooManyWait) return tooManyWait.replace('{s}', String(wait));
    return tooMany ?? fallback;
  }

  // A network failure is worth naming — telling somebody their connection
  // dropped beats a generic apology. But the raw message is not safe to echo:
  // a native transport failure surfaces as internal noise, e.g. a TLS
  // handshake error arriving as "fetch failed: UnexpectedException: A TLS
  // error caused the secure connection to fail. (at
  // ExpoModulesCore/Promise.swift:56)". That names an exception class and a
  // Swift file:line to a person trying to sign in. So: recognise the network
  // case, but return the caller's clean connection sentence (or the generic
  // fallback), never the raw string. The original still goes to the crash
  // report via reportHandled above. Everything else is a sentence about the
  // schema, so it stays in the crash report only.
  if (network) return offline ?? fallback;
  return fallback;
}
