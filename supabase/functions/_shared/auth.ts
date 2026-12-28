/**
 * Shared edge-function plumbing (ADR-013).
 *
 * Two clients, on purpose:
 *  - `asCaller` runs with the caller's JWT, so RLS applies and membership is
 *    checked by the same policies the app is subject to.
 *  - `asService` bypasses RLS and is only ever used *after* an explicit
 *    authorization check.
 */

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { routeSharedToPublic, type AppSchema } from './business.ts';

// Re-exported so the version above is pinned in one place. `rateLimit.ts` needs
// the type and should not be a second file deciding which SDK major this is.
export type { AppSchema, SupabaseClient };

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/**
 * The origins allowed to read a response in a browser, from `ALLOWED_ORIGINS`
 * (comma-separated). Left empty the value is `*` — the historical default —
 * so nothing changes until the env var is set; every function goes through the
 * same list the moment it is.
 *
 * This only ever matters to a browser: these APIs authenticate on the
 * `Authorization` header, never a cookie, and set no `Allow-Credentials`, so a
 * permissive value cannot be turned into credentialed cross-origin theft. The
 * allowlist is defence in depth against a stray site scripting the API in a
 * signed-in user's browser, not the thing standing between an attacker and the
 * data. Native clients send no `Origin` and ignore CORS entirely.
 */
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

function allowedOrigin(request: Request): string {
  if (ALLOWED_ORIGINS.length === 0) return '*';
  const origin = request.headers.get('origin');
  if (origin && ALLOWED_ORIGINS.includes(origin)) return origin;
  // A configured origin the browser did not send: any real allowlisted value
  // works as a deliberate non-match, so an unlisted site's request fails the
  // browser's own origin check.
  return ALLOWED_ORIGINS[0];
}

/**
 * `Deno.serve` with CORS handled once, in one place: the preflight is answered
 * and every response leaves with the resolved `Access-Control-Allow-Origin`
 * (overriding the `*` that `json()` still carries for the no-allowlist case).
 * Functions call this instead of `Deno.serve` and drop their own OPTIONS line.
 */
export function serveWithCors(handler: (request: Request) => Promise<Response>): void {
  Deno.serve(async (request) => {
    if (request.method === 'OPTIONS') {
      return new Response('ok', {
        headers: { ...CORS_HEADERS, 'Access-Control-Allow-Origin': allowedOrigin(request) },
      });
    }
    const response = await handler(request);
    response.headers.set('Access-Control-Allow-Origin', allowedOrigin(request));
    // Cached by any proxy keyed on the origin it was resolved for, never reused
    // across origins.
    if (ALLOWED_ORIGINS.length > 0) response.headers.set('Vary', 'Origin');
    return response;
  });
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /**
     * Extra response headers. Only the rate limiter uses this so far, to send
     * `Retry-After` — a 429 that does not say how long to wait is one every
     * client has to guess at, and they guess "immediately".
     */
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** The JSON body of a request, refused with 413 past `maxBytes` (declared or actual); null when not JSON. */
export async function readBoundedJson(request: Request, maxBytes: number): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE', 'That request is too large');
  const raw = await request.text();
  if (raw.length > maxBytes)
    throw new HttpError(413, 'BODY_TOO_LARGE', 'That request is too large');
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Parse a minor-unit money string to BigInt, or fail with a 400 — never a 500.
 * A bare `BigInt(value)` on a malformed field throws a SyntaxError that escapes
 * as a generic 500 INTERNAL, which `/sync` then treats as retryable and replays.
 * Bad client input is a client error and must be reported as one.
 */
export function parseMinor(value: unknown, field: string): bigint {
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) {
    throw new HttpError(400, 'INVALID_AMOUNT', `${field} must be an integer in minor units`);
  }
  return BigInt(value);
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'content-type': 'application/json', ...headers },
  });
}

export async function errorResponse(
  error: unknown,
  context: Record<string, string> = {},
): Promise<Response> {
  if (error instanceof HttpError && error.status === 500) {
    // 500s wrap raw Postgres/PostgREST text (table and constraint names): log it,
    // keep the code the app branches on, send a fixed message.
    console.error(`edge error ${error.code}:`, error.message);
    return json({ code: error.code, message: 'Something went wrong' }, 500, error.headers);
  }
  if (error instanceof HttpError) {
    // A refusal the caller can act on. Not a crash, and not reported — burying
    // the real failures under thousands of `NOT_A_MEMBER` is how a crash
    // reporter stops being read.
    return json({ code: error.code, message: error.message }, error.status, error.headers);
  }
  const message = error instanceof Error ? error.message : String(error);
  // Never leak internals to the client; the detail stays in the function log.
  console.error('unhandled edge error:', message);

  // Loaded here rather than at the top of the file: the Sentry SDK costs an
  // npm module load on every cold start, and this path is by definition the
  // one that already went wrong.
  try {
    const { reportEdgeError, flushReports } = await import('./observability.ts');
    reportEdgeError(error, context);
    keepAlive(flushReports());
  } catch (reportingFailed) {
    // A broken reporter must never turn a 500 into a hang.
    console.error('could not report edge error:', reportingFailed);
  }

  return json({ code: 'INTERNAL', message: 'Something went wrong' }, 500);
}

/**
 * Deno may tear the isolate down the moment the response is returned, which
 * would drop a report still in flight. Supabase's runtime exposes `waitUntil`
 * for exactly this; elsewhere the promise is simply left to settle.
 */
export function keepAlive(work: Promise<unknown>): void {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
    .EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(work);
  else void work;
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(500, 'MISCONFIGURED', `${name} is not set`);
  return value;
}

export function asCaller(request: Request, schema: AppSchema = 'public'): SupabaseClient {
  const authorization = request.headers.get('Authorization');
  if (!authorization) {
    throw new HttpError(401, 'NOT_AUTHENTICATED', 'Missing Authorization header');
  }
  return callerWithAuthorization(authorization, schema);
}

/**
 * The caller's client from a bare access token, for a request that cannot carry
 * an Authorization header (a WebSocket upgrade: see `voice-stream`).
 */
export function asCallerFromToken(
  accessToken: string,
  schema: AppSchema = 'public',
): SupabaseClient {
  return callerWithAuthorization(`Bearer ${accessToken}`, schema);
}

function callerWithAuthorization(
  authorization: string,
  schema: AppSchema = 'public',
): SupabaseClient {
  return clientOn(schema, requiredEnv('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
}

export function asService(schema: AppSchema = 'public'): SupabaseClient {
  return clientOn(schema, requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });
}

/** One client, made for one request. Personal Waves gets exactly the client it always had. */
function clientOn(
  schema: AppSchema,
  key: string,
  options: { auth: { persistSession: boolean }; global?: { headers: Record<string, string> } },
): SupabaseClient {
  const url = requiredEnv('SUPABASE_URL');
  if (schema === 'public') return createClient(url, key, options);
  const client = createClient(url, key, { ...options, db: { schema } });
  return routeSharedToPublic(client as unknown as SupabaseClient);
}

/** The two clients a handler takes, bound to one app's data. An entrypoint picks the app; a request never does. */
export interface AppClients {
  readonly schema: AppSchema;
  asCaller(request: Request): SupabaseClient;
  asCallerFromToken(accessToken: string): SupabaseClient;
  asService(): SupabaseClient;
}

export function clientsFor(schema: AppSchema): AppClients {
  return {
    schema,
    asCaller: (request) => asCaller(request, schema),
    asCallerFromToken: (accessToken) => asCallerFromToken(accessToken, schema),
    asService: () => asService(schema),
  };
}

/** The refusal for anything that belongs to personal Waves when it reaches a business function. */
export function personalOnly(what: string): HttpError {
  return new HttpError(
    403,
    'PERSONAL_ONLY',
    `${what} belongs to personal Waves, not Waves Business`,
  );
}

/** Throws unless the caller is a live member of the group. */
export async function requireMembership(
  caller: SupabaseClient,
  groupId: string,
): Promise<{ profileId: string; memberId: string }> {
  const { data: user, error: userError } = await caller.auth.getUser();
  if (userError || !user?.user) {
    throw new HttpError(401, 'NOT_AUTHENTICATED', 'Sign in first');
  }

  const { data: memberId, error } = await caller.rpc('waves_my_member_id', {
    p_group_id: groupId,
  });
  if (error) throw new HttpError(500, 'INTERNAL', error.message);
  if (!memberId) {
    // Say why when the only thing missing is two-step (the membership itself is refused either way).
    const gate = await caller.rpc('waves_two_step_ok', { p_group_id: groupId });
    if (!gate.error && gate.data === false) {
      throw new HttpError(
        403,
        'TWO_STEP_REQUIRED',
        'Verify two-step to keep working in this business',
      );
    }
    throw new HttpError(403, 'NOT_A_MEMBER', 'You are not a member of this group');
  }

  return { profileId: user.user.id, memberId: memberId as string };
}

/**
 * Throws TWO_STEP_REQUIRED when the group is a company that requires two-step login and this session has not
 * verified. Call it before any service-role read of a group's data (the service role passes every RLS check).
 */
export async function requireTwoStep(caller: SupabaseClient, groupId: string): Promise<void> {
  const { data, error } = await caller.rpc('waves_two_step_ok', { p_group_id: groupId });
  if (error) throw new HttpError(500, 'INTERNAL', error.message);
  if (data !== true) {
    throw new HttpError(
      403,
      'TWO_STEP_REQUIRED',
      'Verify two-step to keep working in this business',
    );
  }
}

/** receiptShareUrl is stored and later opened by other members: null or a bounded https URL only. */
export function validReceiptShareUrl(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== 'string' || value.length > 2048) {
    throw new HttpError(400, 'VALIDATION_FAILED', 'receiptShareUrl must be an https URL');
  }
  try {
    if (new URL(value).protocol === 'https:') return value;
  } catch {
    /* falls through to the refusal */
  }
  throw new HttpError(400, 'VALIDATION_FAILED', 'receiptShareUrl must be an https URL');
}
/**
 * Refuses a request whose GoTrue session was ended by "sign out other devices".
 * Fails open on anything unclear (no session_id claim, rpc error, function not
 * migrated yet): never lock somebody out of their data on a guess.
 */
export async function assertSessionLive(service: SupabaseClient, request: Request): Promise<void> {
  let sid: string | undefined;
  try {
    const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    sid = JSON.parse(atob(b64)).session_id; // already verified by auth.getUser()
  } catch {
    return;
  }
  if (!sid) return;
  const { data, error } = await service.rpc('waves_session_is_live', { p_session: sid });
  if (!error && data === false) {
    throw new HttpError(401, 'SESSION_REVOKED', 'This device was signed out from another device');
  }
}
