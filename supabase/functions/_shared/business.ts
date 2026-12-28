/**
 * Waves Business keeps its data in its own database area, the schema `business` (migration 20270501090000).
 * The `business-*` functions are the personal ones run against that area: same handlers, another client.
 *
 * Which area a request uses is decided by which function was deployed (`clientsFor('business')` in its
 * `index.ts`). It is never read from a request, an environment variable or module state.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/** Which app's data a function works on. `public` is personal Waves. */
export type AppSchema = 'public' | 'business';

/**
 * Where a person's own company or group rows are read with `*`. A business login may not read the default daily wage
 * on `business.groups`; the view answers with it, or with null for somebody it does not apply to.
 */
export const ownGroupRows = (app: AppSchema | undefined) =>
  app === 'business' ? 'groups_for_me' : 'groups';

/**
 * Account tables both apps share. They live in `public` and a business client reaches them there. Kept equal to
 * SHARED in packages/db/test/business-schema.test.ts, less `profiles`: a business reads names from the view
 * `business.profiles`, which has no private columns. Push devices and mutes are not here: each app has its own.
 */
export const SHARED_TABLES: ReadonlySet<string> = new Set([
  'api_authorization_codes',
  'api_tokens',
  'app_config',
  'device_sessions',
  'email_events',
  'feature_flags',
  'revenuecat_events',
  'two_step_device_requests',
  'two_step_lockouts',
  'two_step_secrets',
  'two_step_sessions',
]);

/**
 * Account functions that exist only in `public`: the session, two-step codes, rate limits and the person's
 * monthly scan and voice allowances. packages/db/test/business-functions.test.ts checks that none of them reaches a
 * personal table and that none also exists in `business`.
 */
export const SHARED_RPCS: ReadonlySet<string> = new Set([
  'waves_agent_is_read_only',
  'waves_my_profile',
  'waves_rate_limit',
  'waves_receipt_scan_reserve',
  'waves_session_is_live',
  'waves_two_step_attempt',
  'waves_voice_agent_enabled',
  'waves_voice_stream_mint',
  'waves_voice_stream_seconds',
  'waves_voice_stream_settle',
]);

/**
 * Send the shared names to `public` and leave everything else on the client's own schema, `business`. A personal
 * name is therefore looked up in `business`, where it does not exist, and fails: it can never reach personal data.
 */
export function routeSharedToPublic(client: SupabaseClient): SupabaseClient {
  const shared = client.schema('public');
  const from = client.from.bind(client);
  const rpc = client.rpc.bind(client);
  client.from = ((table: string) =>
    SHARED_TABLES.has(table) ? shared.from(table) : from(table)) as typeof client.from;
  client.rpc = ((name: string, ...rest: unknown[]) =>
    SHARED_RPCS.has(name)
      ? (shared.rpc as (...args: unknown[]) => unknown)(name, ...rest)
      : (rpc as (...args: unknown[]) => unknown)(name, ...rest)) as typeof client.rpc;
  return client;
}
