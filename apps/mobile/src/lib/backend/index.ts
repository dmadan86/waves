/**
 * The one seam between the app and its backend.
 *
 * Historically every file reached for `supabase` directly — `supabase.rpc(...)`,
 * `supabase.from(...)`, `supabase.auth.*` — so the whole app knew the name of
 * its vendor. This module is the single place that name is allowed. Everything
 * else imports `backend` and talks to the `Backend` interface below; the
 * concrete Supabase client is injected here and nowhere else (see
 * `lib/supabase.ts`, the adapter).
 *
 * Why this shape (and not deeper domain ports): the `Backend` surface is the
 * exact slice of the client the app uses, typed as an allow-list — so a second
 * implementation only has to provide these members, and a rogue `supabase.xyz`
 * elsewhere no longer type-checks. The read methods (`from`) keep PostgREST's
 * shape on purpose: the escape-hatch stack (`infra/self-host`) and any managed
 * PostgREST are drop-in, so the reads move untouched. Shedding PostgREST itself
 * (a non-REST backend) is the deeper `DataPort` work called out in MIGRATION.md
 * — deliberately not done here.
 *
 * The auth surface, by contrast, IS fully behind this interface — it is the
 * stickiest lock-in (anonymous guests, in-place upgrade, id-token sign-in), so
 * pinning exactly which calls the app makes is what makes a future swap legible.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { functionsBaseUrl, peekStoredSession, supabase, supabaseConfigured } from '@/lib/supabase';

/**
 * The auth calls the app actually makes. `startAutoRefresh`/`stopAutoRefresh`
 * are intentionally absent: they are the adapter's own lifecycle concern
 * (`lib/supabase.ts`), not something a screen calls.
 */
type BackendAuth = Pick<
  SupabaseClient['auth'],
  | 'getSession'
  | 'onAuthStateChange'
  | 'signInAnonymously'
  | 'signInWithOtp'
  | 'verifyOtp'
  | 'signInWithPassword'
  | 'signUp'
  | 'updateUser'
  | 'signInWithOAuth'
  | 'linkIdentity'
  | 'signInWithIdToken'
  | 'exchangeCodeForSession'
  // Phone sign-in mints its session on the server — Firebase proves the number,
  // `phone-verify` trades that for a session — so the client is handed tokens
  // rather than earning them through a call here. Any adapter has to offer some
  // way to adopt a session it did not create.
  | 'setSession'
  // Attaching a phone changes the user *server-side*, so the copy in this
  // device's storage is stale until the access token next rolls — up to an
  // hour of the account screen still offering to add the number somebody just
  // added. `getSession` reads the cache; only this asks again.
  | 'refreshSession'
  | 'signOut'
  | 'resend'
  // The OAuth 2.1 server: the AI assistants this account has authorised (list, revoke).
  | 'oauth'
>;

/**
 * The backend surface the app is allowed to use. A structural subset of the
 * Supabase client today; a second adapter only needs to provide these members.
 */
export type Backend = Pick<
  SupabaseClient,
  'from' | 'rpc' | 'functions' | 'storage' | 'channel' | 'removeChannel'
> & {
  auth: BackendAuth;
};

/**
 * The injected backend. Swapping vendors means replacing this one binding with
 * a different `Backend` implementation — no call site changes.
 */
export const backend: Backend = supabase;

/** Whether the build shipped a usable backend config (see `lib/supabase.ts`). */
export const backendConfigured = supabaseConfigured;

/** Where the edge functions live, for a WebSocket to one (see `lib/supabase.ts`). */
export const functionsUrl = functionsBaseUrl;

/** The session saved on this phone, read without the network (see `lib/supabase.ts`). */
export const peekSession = peekStoredSession;

/**
 * Auth value types re-exported so no screen imports `@supabase/supabase-js`
 * directly. When the backend changes, these change here and only here.
 */
export type { Session, User } from '@supabase/supabase-js';

/** Returned in `error` when no session exists, so the RPC was never sent. */
export const NO_SESSION = { message: 'no session', code: 'NO_SESSION' } as const;

export async function hasSession(): Promise<boolean> {
  const { data } = await backend.auth.getSession();
  return Boolean(data.session);
}

/**
 * Per-user RPCs are granted to `authenticated` only (guests included), so with no session
 * (anon key) the server answers 42501 and logs noise. Skip the call instead.
 */
export async function authedRpc(
  name: string,
  args?: Record<string, unknown>,
): Promise<{ data: unknown; error: { message: string; code?: string } | null }> {
  if (!(await hasSession())) return { data: null, error: NO_SESSION };
  return backend.rpc(name, args);
}

type ProfileRow = { data: Record<string, unknown> | null; error: { message: string } | null };

/** `waves_my_profile` is a filterable set, so it cannot go through `authedRpc`. */
export async function authedMyProfile(
  columns: string,
  id: string,
  mode: 'single' | 'maybe',
): Promise<ProfileRow> {
  if (!(await hasSession())) return { data: null, error: NO_SESSION };
  const q = backend.rpc('waves_my_profile').select(columns).eq('id', id);
  return (mode === 'single' ? await q.single() : await q.maybeSingle()) as unknown as ProfileRow;
}
