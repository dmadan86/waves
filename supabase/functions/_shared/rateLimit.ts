/**
 * How often anybody may call these functions.
 *
 * Every limit in one file, because the alternative is a number per function and
 * no way to answer "what are we actually allowing" without reading seven of
 * them. Changing a limit should be a one-line diff somebody can review on its
 * own.
 *
 * The counting happens in Postgres (`waves_rate_limit`), not here. An in-memory
 * counter would be per-isolate, and Supabase runs as many isolates as it likes
 * and tears them down between requests — which makes an in-memory limiter a
 * limiter of roughly nothing, and worse, one that looks like it works in a
 * single-instance test.
 *
 * This is abuse control and not billing. `waves_receipt_scan_quota` is the one
 * that decides what somebody has paid for; it stays where it is and keeps its
 * own message, because "you have used this month's scans" and "you are going
 * too fast" send a person to do two completely different things.
 */

import { HttpError, type SupabaseClient } from './auth.ts';

/**
 * A window and an allowance per bucket.
 *
 * The numbers are set so that a person using the app normally never meets one.
 * `sync` is the loose one because the sync engine is entitled to be chatty —
 * it pushes on every mutation and pulls on every foreground. `exportData` is
 * the tight one because each call reads a whole group and builds a file.
 */
export const LIMITS = {
  /** The sync engine, which talks on every mutation and every foreground. */
  sync: { limit: 120, windowSeconds: 60 },
  /** Writing an expense. Far above any human, well below a script. */
  'expense-write': { limit: 60, windowSeconds: 60 },
  /** Reads an entire group and builds a file. Nobody needs this per minute. */
  'export-data': { limit: 10, windowSeconds: 3600 },
  /** Calls an upstream rate provider that has its own opinion about this. */
  'fx-rate': { limit: 60, windowSeconds: 60 },
  /** Minting is already capped at 5 live links per group; this caps the churn. */
  'invite-mint': { limit: 30, windowSeconds: 3600 },
  /**
   * The token oracle, and the reason this file exists. Keyed on address rather
   * than profile, because the preview answers before anybody has signed in.
   * Thirty an hour is more opening of links than any real person does and
   * roughly 10^-70 of the space needed to find a live token.
   */
  'invite-accept': { limit: 30, windowSeconds: 3600 },
  /**
   * The same for Waves Business, where a crew of fifty joins from one site's Wi-Fi and a mobile carrier puts
   * strangers behind one address. Opening a link and joining takes two or three requests. This one is about load;
   * guessing is held by the next one.
   */
  'business-invite-accept': { limit: 600, windowSeconds: 3600 },
  /** Codes nobody ever issued, per address: as strict as the personal limit. See `enforceInviteLimit`. */
  'business-invite-miss': { limit: 30, windowSeconds: 3600 },
  /**
   * On top of the monthly scan quota, not instead of it. The quota stops the
   * bill; this stops twenty scans being spent in four seconds by a stuck retry
   * loop before anybody notices.
   */
  'receipt-parse': { limit: 10, windowSeconds: 60 },
  /**
   * Pro advanced voice: each call is a speech-to-text request plus a model call.
   * The monthly quota (`waves_voice_agent_quota`) is the billing gate; this stops
   * a stuck retry loop spending a month of commands in seconds.
   */
  'voice-agent': { limit: 10, windowSeconds: 60 },
  /**
   * Screenshot import: each call is a vision-model request. The monthly quota
   * (`waves_screenshot_import_quota`) is the billing gate; this stops a stuck
   * retry loop spending a month of imports in seconds.
   */
  'import-screenshot': { limit: 10, windowSeconds: 60 },
  /**
   * Statement import: each call is a model request over a few pages, and a
   * 60-page file is twelve of them in a row. The monthly file quota
   * (`waves_statement_import_quota`) is the billing gate; this stops a stuck
   * retry loop spending a month of reads in seconds.
   */
  'parse-statement': { limit: 20, windowSeconds: 60 },
  /**
   * Ask about my spending: one model call per question. The monthly quota
   * (`waves_spending_ask_quota`) is the billing gate; this stops a stuck retry
   * loop spending a month of questions in seconds.
   */
  'spending-ask': { limit: 10, windowSeconds: 60 },
  'voice-stream-token': { limit: 12, windowSeconds: 60 },
  /**
   * Sending a failed import to the team. Opt-in and one tap per failure, so a
   * person sends a handful at most; five a day caps the R2 bytes one account
   * can put there (the same file twice is refused by hash on top of this).
   */
  'import-report': { limit: 5, windowSeconds: 86400 },
  /** One per mic press, like the token it replaces. */
  'voice-stream': { limit: 12, windowSeconds: 60 },
  /**
   * Erasing an account: rare, idempotent, and a caller only ever does it to
   * their own. The cap is a fuse on the admin API behind it, so a stuck
   * recovery retry backs off rather than hammering `deleteUser` all hour.
   */
  'account-delete': { limit: 5, windowSeconds: 3600 },
  /**
   * Taking a phone or email off the account. A person does this a handful of
   * times in the life of an account; the cap keeps a stuck retry from walking
   * the row lock on `auth.users` all hour.
   */
  'contact-unlink': { limit: 10, windowSeconds: 3600 },
  /**
   * Claiming the once-ever switcher bonus. The app asks after an import and
   * retries quietly while the entries sync; a few an hour is plenty, and the
   * database pays at most once per identity whatever this lets through.
   */
  'switcher-bonus': { limit: 12, windowSeconds: 3600 },
  /**
   * Sign-in codes, three to a number a day.
   *
   * Not enforced here any more, and the entry stays only so this file remains
   * the one list of every ceiling in the system. The counting moved into
   * `waves_phone_gate`, because a window that resets at midnight is no answer to
   * a number that spends its whole allowance every day and never once signs in —
   * that shape is SMS pumping, and the gate blocks it rather than letting it
   * start again tomorrow. The live number is the `otp_daily_cap` knob in
   * `app_config`; this is the value that ships.
   */
  'otp-send': { limit: 3, windowSeconds: 86400 },
  /**
   * Two-step codes (trust, verify, authenticator). Fails closed. With the 10-wrong-codes lock in
   * `waves_two_step_attempt`, guessing a 6-digit code is hopeless; this also caps a phone's launch-time trust calls.
   */
  'two-step': { limit: 10, windowSeconds: 600 },
  /** Buying through cnote. Each call is a few requests to another service, which allows 120 a minute per key. */
  market: { limit: 30, windowSeconds: 60 },
} as const;

/** Buckets where a broken limiter must not block the person (saving their own data). */
const FAIL_OPEN: ReadonlySet<string> = new Set(['sync']);

export type Bucket = keyof typeof LIMITS;

/**
 * Who to count this call against.
 *
 * A profile when there is one. Otherwise the client address, prefixed so it can
 * never be mistaken for — or collide with — a profile id.
 *
 * `x-forwarded-for` is a list; the client controls everything but the last
 * entry, which Supabase's gateway appends. Using the last one means forging
 * the header cannot mint a fresh allowance per request.
 */
export function subjectFor(request: Request, profileId?: string | null): string {
  if (profileId) return profileId;
  // The LAST x-forwarded-for entry is the one Supabase's gateway appended; earlier ones are client-supplied and forgeable.
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  const last = forwarded.split(',').pop()?.trim();
  return `ip:${last || 'unknown'}`;
}

interface Decision {
  allowed: boolean;
  retryAfter: number;
  limit: number;
  remaining: number;
}

/**
 * Counts this call and throws a 429 if it is one too many.
 *
 * `service` and not the caller's client: `waves_rate_limit` is granted to
 * `service_role` alone. It takes the subject as an argument, so a client able
 * to call it could spend somebody else's allowance for them.
 *
 * Fails open for `sync` only. If the count cannot be taken the request proceeds, because the
 * only way that happens is the database being unreachable — and every one of
 * these functions is about to talk to that same database anyway. A limiter that
 * turns a database blip into a total outage has done more damage than the abuse
 * it was watching for. Every other bucket fronts a paid model or a heavy job,
 * so there a failed count is a 503 (retryable) rather than free unmetered use.
 */
export async function enforceRateLimit(
  service: SupabaseClient,
  request: Request,
  bucket: Bucket,
  profileId?: string | null,
): Promise<void> {
  const { limit, windowSeconds } = LIMITS[bucket];
  const subject = subjectFor(request, profileId);

  const { data, error } = await service.rpc('waves_rate_limit', {
    p_subject: subject,
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  refuseIfOver(bucket, data, error);
}

/**
 * Waves Business: counts one opening of an invite link per address. The database looks the code up while it counts
 * (`business.waves_invite_attempt`), so only a code nobody issued spends the small allowance.
 */
export async function enforceInviteLimit(
  service: SupabaseClient,
  request: Request,
  tokenHash: string,
): Promise<void> {
  const { limit, windowSeconds } = LIMITS['business-invite-accept'];
  const { data, error } = await service.rpc('waves_invite_attempt', {
    p_subject: subjectFor(request),
    p_token_hash: tokenHash,
    p_limit: limit,
    p_miss_limit: LIMITS['business-invite-miss'].limit,
    p_window_seconds: windowSeconds,
  });
  refuseIfOver('business-invite-accept', data, error);
}

function refuseIfOver(bucket: Bucket, data: unknown, error: { message: string } | null): void {
  if (error) {
    if (FAIL_OPEN.has(bucket)) {
      console.error(`rate limit check failed for ${bucket}, allowing:`, error.message);
      return;
    }
    console.error(`rate limit check failed for ${bucket}, refusing:`, error.message);
    throw new HttpError(503, 'RATE_LIMIT_UNAVAILABLE', 'Please try again in a moment.', {
      'Retry-After': '5',
    });
  }

  const decision = data as Decision | null;
  if (!decision || decision.allowed) return;

  const retryAfter = Math.max(Number(decision.retryAfter) || 1, 1);
  throw new HttpError(429, 'RATE_LIMITED', tooFast(retryAfter), {
    'Retry-After': String(retryAfter),
  });
}

/**
 * English, and left that way on purpose.
 *
 * The app ships in four languages (TDR §11) and an edge function has no idea
 * which one the caller reads — the language lives in the app, not in the JWT.
 * The client matches on the `RATE_LIMITED` code and says this in the right
 * language; this text is the fallback for anything that does not, which in
 * practice means a log line or a curl.
 */
function tooFast(retryAfter: number): string {
  const wait =
    retryAfter < 60
      ? `${retryAfter} seconds`
      : `${Math.ceil(retryAfter / 60)} minute${retryAfter >= 120 ? 's' : ''}`;
  return `Too many requests. Try again in about ${wait}.`;
}
