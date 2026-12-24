import 'server-only';
import {
  validateCreditSettings,
  type AdPlacementRow,
  type CreditSettings,
  type CreditStat,
} from './ads';

import { PACK_STATUSES, parsePack, validatePlacements } from '@waves/core';

import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';

import type { AskCostDay, AskTopUser } from './askCosts';
import {
  parseDetail as parseImportReportDetail,
  parsePage as parseImportReportPage,
  validateTriage,
  type ImportReportDetail,
  type ImportReportPage,
} from './importReports';
import { countDevices, type DeviceSeen } from './deviceCounts';
import { adoption, type AdoptionRow } from './otaAdoption';
import type { OtaInstall } from './otaUpdates';
import { trialStats, type PaidSub, type TrialStats, type TrialSub } from './proTrials';
import { isValidToken, SESSION_COOKIE } from './session';
import type { SpeedReading, SpeedSnapshot, Strategy } from './psi';
import { normalise, type WebTraffic } from './webStats';

/**
 * The only place the service key is read.
 *
 * `server-only` at the top is not decoration: it makes the build fail if any of
 * this is ever imported from a client component, which is the single mistake
 * that would put a key that bypasses RLS on every table into a browser bundle
 * (ADR-013). It is cheaper to have the build refuse than to review for it.
 *
 * Every function here goes through `waves_admin_*`, which return aggregates and
 * are granted to `service_role` alone. Nothing in this app selects from a table
 * directly — not because it could not, but so that what the console is able to
 * see is one reviewable list in one migration rather than a habit spread over a
 * dozen pages.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function client() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set — see apps/admin/.env.example. ' +
        'Note these are not the NEXT_PUBLIC_ names the other apps use, on purpose: a ' +
        'NEXT_PUBLIC_ prefix is what would inline the key into the client bundle.',
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Defence in depth behind the middleware.
 *
 * A route the matcher misses, a middleware that is skipped by a future Next
 * change, a page rendered by something other than a request — all of them end
 * here, with no session and no data.
 */
async function requireSession(): Promise<void> {
  const jar = await cookies();
  if (!(await isValidToken(jar.get(SESSION_COOKIE)?.value))) {
    throw new Error('Not signed in');
  }
}

/**
 * PostgREST's code for "no such function". The overwhelmingly likely reason to
 * see it is that `20260808190000_admin_analytics` has not been deployed to this
 * project yet, which is a first-run state rather than a fault — so it degrades
 * to no rows and lets the page say so, instead of answering a fresh setup with
 * a stack trace.
 */
const FUNCTION_MISSING = 'PGRST202';

/** The same first-run state, for a table rather than a function. */
const TABLE_MISSING = 'PGRST205';

const missingFlag = cache(() => ({ hit: false }));

/**
 * True when the code is the given missing-function/table code. Remembers it for
 * this request so `<Empty migration=...>` can tell "not deployed" from "empty".
 */
function isMissing(code: string | undefined, missing: string): boolean {
  if (code !== missing) return false;
  missingFlag().hit = true;
  return true;
}

/** Did any read in this request hit a missing function or table? */
export function schemaMissing(): boolean {
  return missingFlag().hit;
}

/** PostgREST returns this when `.single()` matches no rows. */
const NO_ROWS = 'PGRST116';

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T[]> {
  await requireSession();
  const { data, error } = await client().rpc(fn, args);
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return [];
    // The message carries the function name: "permission denied for function"
    // on its own does not say which, and that is worth telling from a bug.
    throw new Error(`${fn} failed: ${error.message}`);
  }
  return (data ?? []) as T[];
}

export interface Overview {
  profiles_total: number;
  profiles_new_7d: number;
  profiles_new_30d: number;
  groups_total: number;
  groups_new_30d: number;
  groups_active_30d: number;
  expenses_total: number;
  expenses_new_30d: number;
  expenses_deleted: number;
  settlements_total: number;
  settlements_confirmed: number;
  active_profiles_7d: number;
  active_profiles_30d: number;
}

export interface DailyRow {
  day: string;
  new_profiles: number;
  new_groups: number;
  new_expenses: number;
  active_profiles: number;
}

/** One row, as Postgres returns it: bigint counts arrive as numbers or strings, ratios as numeric. */
export interface KpiRow {
  installs: number | string;
  registrations: number | string;
  install_to_registration: number | string | null;
  activation_cohort: number | string;
  activated: number | string;
  registration_to_activation: number | string | null;
  d1_cohort: number | string;
  d1_retained: number | string;
  d1: number | string | null;
  d7_cohort: number | string;
  d7_retained: number | string;
  d7: number | string | null;
  d30_cohort: number | string;
  d30_retained: number | string;
  d30: number | string | null;
  invites_sent: number | string;
  invite_registrations: number | string;
  invite_to_registration: number | string | null;
}

export interface RetentionCohortRow {
  week_start: string;
  size: number | string;
  activation_eligible: number | string;
  activated: number | string;
  d1_eligible: number | string;
  d1_retained: number | string;
  d7_eligible: number | string;
  d7_retained: number | string;
  d30_eligible: number | string;
  d30_retained: number | string;
}

/** One (source, medium, campaign) line of `waves_admin_campaigns`. */
export interface CampaignRow {
  source: string;
  medium: string;
  campaign: string;
  installs: number | string;
  registrations: number | string;
  activated: number | string;
  subscriptions: number | string;
}

export interface GeoRow {
  country_code: string | null;
  profile_count: number;
  group_count: number;
  expense_count: number;
}

export interface MoneyRow {
  currency: string;
  expense_count: number;
  /** Minor units. A string from PostgREST because numeric does not fit a double. */
  expense_minor: string;
  settlement_count: number;
  settlement_minor: string;
}

export interface AiCostRow {
  day: string;
  currency: string;
  events: number;
  input_tokens: number;
  output_tokens: number;
  cost_minor: string;
}

export interface LoginRow {
  day: string;
  sign_ins: number;
}

export async function overview(): Promise<Overview | null> {
  const rows = await call<Overview>('waves_admin_overview');
  return rows[0] ?? null;
}

export interface FlagRow {
  key: string;
  description: string;
  enabled: boolean;
  rollout_percent: number;
  variants: string[];
  updated_at: string;
}

export interface FlagResultRow {
  variant: string;
  people: number;
  expenses_created: number;
  active_30d: number;
}

/**
 * The one place this app reads a table rather than a function.
 *
 * `feature_flags` is configuration the console owns end to end — it is the
 * thing being edited, not an aggregate over somebody's data, and there is no
 * privacy question to keep at arm's length. The `waves_admin_*` functions
 * exist to bound what can be seen about *people*; this is a switchboard.
 */
export async function flags(): Promise<FlagRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('feature_flags')
    .select('key, description, enabled, rollout_percent, variants, updated_at')
    .order('key');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading feature_flags failed: ${error.message}`);
  }
  return (data ?? []) as FlagRow[];
}

/**
 * Who changed what, and when (`admin_audit`, service role only). The console has one shared login,
 * so "who" is the Cloudflare Access email when that sits in front of it, else "admin console".
 */
export async function recordAudit(action: string, detail: Record<string, unknown>): Promise<void> {
  await requireSession();
  const actor = (await headers()).get('cf-access-authenticated-user-email') || 'admin console';
  const { error } = await client().from('admin_audit').insert({ actor, action, detail });
  if (error) throw new Error(`saved, but writing the audit entry failed: ${error.message}`);
}

export async function saveFlag(input: {
  key: string;
  description: string;
  enabled: boolean;
  rolloutPercent: number;
  variants: string[];
}): Promise<void> {
  await requireSession();

  // Checked here as well as by the CHECK constraints, so a typo comes back as
  // a sentence rather than as a Postgres error string.
  if (!/^[a-z][a-z0-9_]{1,60}$/.test(input.key)) {
    throw new Error('A key is lowercase letters, digits and underscores, starting with a letter.');
  }
  if (input.rolloutPercent < 0 || input.rolloutPercent > 100) {
    throw new Error('Rollout is a percentage between 0 and 100.');
  }
  if (new Set(input.variants).size !== input.variants.length || input.variants.length < 2) {
    throw new Error('An experiment needs at least two distinct arms.');
  }

  const { error } = await client().from('feature_flags').upsert(
    {
      key: input.key,
      description: input.description,
      enabled: input.enabled,
      rollout_percent: input.rolloutPercent,
      variants: input.variants,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );
  if (error) throw new Error(`saving ${input.key} failed: ${error.message}`);
  await recordAudit('flag.save', {
    key: input.key,
    enabled: input.enabled,
    rollout_percent: input.rolloutPercent,
  });
}

export interface FlagAllowRow {
  flag_key: string;
  profile_id: string;
  email: string | null;
  display_name: string | null;
}

/**
 * Who is on each flag's tester allowlist (`feature_flag_allowlist`, service role only), with the
 * address resolved from `auth` so the console shows people, not ids. Small by nature: a handful
 * of testers per flag, so one `getUserById` each is fine.
 */
export async function flagAllowlist(): Promise<FlagAllowRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('feature_flag_allowlist')
    .select('flag_key, profile_id')
    .order('created_at');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading feature_flag_allowlist failed: ${error.message}`);
  }
  const rows = (data ?? []) as { flag_key: string; profile_id: string }[];
  const ids = [...new Set(rows.map((row) => row.profile_id))];
  const names = new Map<string, string | null>();
  if (ids.length > 0) {
    const { data: profiles } = await client()
      .from('profiles')
      .select('id, display_name')
      .in('id', ids);
    for (const p of profiles ?? []) names.set(p.id, (p.display_name as string | null) ?? null);
  }
  const emails = new Map<string, string | null>();
  await Promise.all(
    ids.map(async (id) => {
      const { data: user } = await client().auth.admin.getUserById(id);
      emails.set(id, user?.user?.email ?? null);
    }),
  );
  return rows.map((row) => ({
    ...row,
    email: emails.get(row.profile_id) ?? null,
    display_name: names.get(row.profile_id) ?? null,
  }));
}

/** Put the account with this exact email on a flag's allowlist (on for them whatever the rollout). */
export async function addFlagAllowlist(key: string, email: string): Promise<void> {
  await requireSession();
  const wanted = email.trim().toLowerCase();
  if (!wanted.includes('@')) throw new Error('Type the full email address of the tester.');
  const match = (await searchUsers(wanted)).find((u) => u.email?.toLowerCase() === wanted);
  if (!match) throw new Error(`No account has the email ${wanted}.`);
  const { error } = await client()
    .from('feature_flag_allowlist')
    .upsert({ flag_key: key, profile_id: match.id }, { onConflict: 'flag_key,profile_id' });
  if (error) throw new Error(`adding ${wanted} to ${key} failed: ${error.message}`);
}

export async function removeFlagAllowlist(key: string, profileId: string): Promise<void> {
  await requireSession();
  if (!UUID.test(profileId)) throw new Error('That is not a user id.');
  const { error } = await client()
    .from('feature_flag_allowlist')
    .delete()
    .eq('flag_key', key)
    .eq('profile_id', profileId);
  if (error) throw new Error(`removing from ${key} failed: ${error.message}`);
}

export interface AppConfigRow {
  key: string;
  value: number;
  description: string;
  updated_at: string;
}

/**
 * The numeric knobs — the receipt cap and any limit that joins it. Like
 * `feature_flags`, this is configuration the console owns, not an aggregate
 * over somebody's data, so it is read straight from the table.
 */
export async function appConfig(): Promise<AppConfigRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('app_config')
    .select('key, value, description, updated_at')
    .order('key');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading app_config failed: ${error.message}`);
  }
  return (data ?? []) as AppConfigRow[];
}

/**
 * Change a knob's value. An UPDATE, not an upsert: the keys are defined by the
 * migrations that read them, so the console turns existing knobs and cannot
 * invent one the code never looks at.
 */
export async function saveAppConfig(input: { key: string; value: number }): Promise<void> {
  await requireSession();

  if (!/^[a-z][a-z0-9_]{1,60}$/.test(input.key)) {
    throw new Error('A key is lowercase letters, digits and underscores, starting with a letter.');
  }
  if (!Number.isInteger(input.value) || input.value < 0) {
    throw new Error('A limit is a whole number, zero or more.');
  }

  const { error } = await client()
    .from('app_config')
    .update({ value: input.value, updated_at: new Date().toISOString() })
    .eq('key', input.key)
    .select()
    .single();
  if (error) {
    if (error.code === NO_ROWS) throw new Error(`no such config key "${input.key}"`);
    throw new Error(`saving ${input.key} failed: ${error.message}`);
  }
}

export interface CountrySettingRow {
  code: string;
  enabled: boolean;
}

/**
 * The per-country enable rows. Denylist: only countries an operator has touched
 * appear here, and a country with no row is offered. Like `app_config`, read
 * straight from the table — configuration the console owns, not data about a
 * person — and empty on a project the migration never reached.
 */
export async function countrySettings(): Promise<CountrySettingRow[]> {
  await requireSession();
  const { data, error } = await client().from('country_settings').select('code, enabled');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading country_settings failed: ${error.message}`);
  }
  return (data ?? []) as CountrySettingRow[];
}

/**
 * Set which countries are offered, in one write. Upserts a row per country so
 * the table reflects the console's last full decision; every code is checked
 * against the same ISO-3166 shape the table constrains, so a bad one fails here
 * with a clear message rather than as a raw database error.
 */
export async function saveCountrySettings(
  entries: { code: string; enabled: boolean }[],
): Promise<void> {
  await requireSession();

  const rows = entries.map((entry) => {
    const code = entry.code.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      throw new Error(`"${entry.code}" is not an ISO-3166 alpha-2 country code.`);
    }
    return { code, enabled: entry.enabled, updated_at: new Date().toISOString() };
  });
  if (rows.length === 0) return;

  const { error } = await client().from('country_settings').upsert(rows, { onConflict: 'code' });
  if (error) throw new Error(`saving country_settings failed: ${error.message}`);
}

export interface PromoCodeRow {
  code: string;
  tier: string;
  days: number;
  max_redemptions: number;
  redeemed_count: number;
  expires_at: string | null;
  note: string;
  created_at: string;
}

export const promoCodes = () => call<PromoCodeRow>('waves_admin_promo_codes');

export interface ReferralRow {
  id: string;
  referrer_id: string;
  referrer_name: string;
  referee_id: string;
  referee_name: string;
  source: string;
  status: string;
  reject_reason: string | null;
  claimed_at: string;
  qualified_at: string | null;
  referrer_days: number;
  referee_days: number;
  referrer_credits: number;
  referee_credits: number;
}

export const referrals = (includeTest = false) =>
  call<ReferralRow>('waves_admin_referrals', { p_limit: 100, p_include_test: includeTest });

export async function createPromoCode(input: {
  code: string;
  days: number;
  maxRedemptions: number;
  note: string;
}): Promise<void> {
  await requireSession();

  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,24}$/.test(code)) {
    throw new Error('A code is 4–24 letters and digits. It gets read aloud and typed by hand.');
  }
  if (input.days < 1 || input.days > 3650) throw new Error('Days must be between 1 and 3650.');
  if (input.maxRedemptions < 1) throw new Error('A code has to be redeemable at least once.');

  const { error } = await client().from('promo_codes').insert({
    code,
    days: input.days,
    max_redemptions: input.maxRedemptions,
    note: input.note,
  });
  if (error) {
    if (error.code === '23505') throw new Error(`${code} already exists.`);
    throw new Error(`creating ${code} failed: ${error.message}`);
  }
}

/**
 * Comp one named account.
 *
 * The RPC is keyed on the profile and the day, so pressing this twice in one
 * support conversation is the same grant rather than two months — it reports
 * `ALREADY_GRANTED_TODAY` instead of silently doubling.
 */
export async function grantPromo(profileId: string, days: number): Promise<string> {
  await requireSession();

  if (!UUID.test(profileId.trim())) {
    throw new Error('That is not a profile id. Copy the uuid from the account you mean.');
  }

  const { data, error } = await client().rpc('waves_admin_grant_promo', {
    p_profile_id: profileId.trim(),
    p_days: days,
  });
  if (error) throw new Error(`granting failed: ${error.message}`);

  const verdict = data as { ok: boolean; reason?: string } | null;
  if (!verdict?.ok) {
    const reason = verdict?.reason ?? 'UNKNOWN';
    if (reason === 'NO_SUCH_PROFILE') throw new Error('No account has that id.');
    if (reason === 'ALREADY_GRANTED_TODAY') {
      throw new Error('That account already has a grant from today. Grant again tomorrow.');
    }
    throw new Error(reason);
  }
  return 'Granted.';
}

export interface CampaignRow {
  id: string;
  name: string;
  title: string;
  body: string;
  cta_label: string;
  promo_code: string | null;
  starts_at: string;
  ends_at: string;
  audience_countries: string[] | null;
  holdout_percent: number;
}

export interface FunnelRow {
  cohort: string;
  people: number;
  seen: number;
  redeemed: number;
  paid: number;
}

export interface CampaignRevenueRow {
  cohort: string;
  currency: string;
  payers: number;
  revenue_minor: string;
}

export async function campaigns(): Promise<CampaignRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('campaigns')
    .select(
      'id, name, title, body, cta_label, promo_code, starts_at, ends_at, audience_countries, holdout_percent',
    )
    .order('starts_at', { ascending: false });
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading campaigns failed: ${error.message}`);
  }
  return (data ?? []) as CampaignRow[];
}

export async function createCampaign(input: {
  name: string;
  title: string;
  body: string;
  ctaLabel: string;
  promoCode: string | null;
  endsAt: string;
  countries: string[] | null;
  holdoutPercent: number;
}): Promise<void> {
  await requireSession();

  if (!input.title.trim()) throw new Error('A campaign needs something to say.');
  if (!input.endsAt) throw new Error('A campaign needs an end date.');
  if (input.holdoutPercent < 0 || input.holdoutPercent > 90) {
    throw new Error('Holdout is between 0 and 90 percent.');
  }
  if (input.holdoutPercent === 0) {
    // Allowed, but the console says what it costs rather than quietly letting
    // the campaign become unmeasurable.
    throw new Error(
      'A 0% holdout leaves nothing to compare against, so the revenue impact cannot be ' +
        'computed. Use 5–10% unless you genuinely do not want to know.',
    );
  }

  const { error } = await client()
    .from('campaigns')
    .insert({
      name: input.name.trim() || input.title.trim(),
      title: input.title.trim(),
      body: input.body.trim(),
      cta_label: input.ctaLabel.trim(),
      promo_code: input.promoCode || null,
      ends_at: new Date(input.endsAt).toISOString(),
      audience_countries: input.countries,
      holdout_percent: input.holdoutPercent,
    });
  if (error) throw new Error(`creating the campaign failed: ${error.message}`);
}

export const campaignFunnel = (id: string) =>
  call<FunnelRow>('waves_admin_campaign_funnel', { p_campaign_id: id });

export const campaignRevenue = (id: string) =>
  call<CampaignRevenueRow>('waves_admin_campaign_revenue', { p_campaign_id: id });

export interface CampaignEmailStatRow {
  status: string;
  count: number;
}

/** How the broadcast is going: a count of queued/sent/failed rows for a campaign. */
export const campaignEmailStats = (id: string) =>
  call<CampaignEmailStatRow>('waves_admin_campaign_email_stats', { p_campaign_id: id });

export interface BroadcastResult {
  sent: number;
  failed: number;
  retry: number;
  /** True when a run hit its per-invocation cap — press again to send the rest. */
  more: boolean;
}

/**
 * Email a campaign to its targeted cohort.
 *
 * Resend is only ever called from an edge function (TDR §7.3), so this does not
 * send anything itself — it invokes `campaign-broadcast` with the service key,
 * which claims the audience, holds the holdout back, and sends. Bounded per
 * invocation, so a large audience is several presses rather than one request
 * that runs for minutes and times out.
 */
export async function broadcastCampaign(campaignId: string): Promise<BroadcastResult> {
  await requireSession();
  if (!UUID.test(campaignId.trim())) {
    throw new Error('That is not a campaign id.');
  }

  const { data, error } = await client().functions.invoke('campaign-broadcast', {
    body: { campaign_id: campaignId.trim() },
  });
  if (error) {
    // supabase-js hands back a generic message and keeps the real one on the
    // Response it carried. The edge function answers `{ code, message }`, and
    // that message — "Email is not configured", say — is the one worth showing.
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      const detail = (await context.json().catch(() => null)) as { message?: string } | null;
      if (detail?.message) throw new Error(detail.message);
    }
    throw new Error(`broadcast failed: ${error.message}`);
  }
  return data as BroadcastResult;
}

export interface FeedbackRow {
  id: string;
  kind: string;
  message: string;
  rating: number | null;
  app_version: string | null;
  platform: string | null;
  locale: string | null;
  country_code: string | null;
  /**
   * What the message is about, chosen from the app's card grid. Empty for
   * everything written before the cards existed, and for anybody who skipped
   * them — so it narrows a search, it never stands in for one. Null while the
   * console is newer than the database it is pointed at: the column arrives
   * with a migration, and a page that crashed until then would take the whole
   * feedback list down over a decoration.
   */
  topics: string[] | null;
  from_deleted_account: boolean;
  created_at: string;
}

/**
 * What people wrote. Note there is no author column and no way to ask for one:
 * knowing who complained is not needed in order to act on a complaint, and the
 * aggregates-only decision applies here too.
 */
export const feedback = (limit = 100, includeTest = false) =>
  call<FeedbackRow>('waves_admin_feedback', {
    p_limit: limit,
    p_include_test: includeTest,
  });

export interface VoiceAttemptRow {
  id: string;
  /** The person who spoke it, so the team can follow up — unlike feedback, this
   *  view keeps the author, because a transcript is only useful for improving
   *  parsing if you can reach who said it. */
  profile_id: string | null;
  transcript: string;
  locale: string | null;
  used_model: boolean;
  item_count: number;
  platform: string | null;
  app_version: string | null;
  client_at: string | null;
  created_at: string;
}

/**
 * The voice quick-add misses. The device only ever reports attempts that failed
 * to parse (item_count 0), so this is the list of things the parser could not
 * understand — the whole point of the view. Console-only, like `feedback`.
 */
export const voiceAttempts = (limit = 200, includeTest = false) =>
  call<VoiceAttemptRow>('waves_admin_voice_attempts', {
    p_limit: limit,
    p_include_test: includeTest,
  });

export interface VoiceOutcomeRow {
  day: string;
  path: string;
  outcome: string;
  n: number | string;
}

/** Counts of how each voice request ended, per UTC day (`voice_outcomes`): no text, no people. */
export const voiceOutcomes = (days = 30) =>
  call<VoiceOutcomeRow>('waves_admin_voice_outcomes', { p_days: days });

export const flagResults = (key: string) =>
  call<FlagResultRow>('waves_admin_flag_results', { p_key: key });

// ─────────────────────────────────────────────────── rate limiting ──
// The abuse limiter's numbers, made editable. `waves_rate_limit` reads these
// tables on every call; a bucket with no row falls back to the code default in
// `_shared/rateLimit.ts`, and the master switch exempts everything at once.

export interface RateLimitRuleRow {
  bucket: string;
  enabled: boolean;
  max_calls: number;
  window_seconds: number;
  updated_at: string;
}

/** The master switch. Defaults to on if the table is not deployed yet. */
export async function rateLimitEnabled(): Promise<boolean> {
  await requireSession();
  const { data, error } = await client()
    .from('rate_limit_settings')
    .select('enabled')
    .eq('id', true)
    .maybeSingle();
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return true;
    throw new Error(`reading rate_limit_settings failed: ${error.message}`);
  }
  return data?.enabled ?? true;
}

export async function rateLimitRules(): Promise<RateLimitRuleRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('rate_limit_rules')
    .select('bucket, enabled, max_calls, window_seconds, updated_at')
    .order('bucket');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading rate_limit_rules failed: ${error.message}`);
  }
  return (data ?? []) as RateLimitRuleRow[];
}

export async function setRateLimitEnabled(enabled: boolean): Promise<void> {
  await requireSession();
  const { error } = await client()
    .from('rate_limit_settings')
    .update({ enabled, updated_at: new Date().toISOString() })
    .eq('id', true);
  if (error) throw new Error(`saving the master switch failed: ${error.message}`);
}

export async function saveRateLimitRule(input: {
  bucket: string;
  enabled: boolean;
  maxCalls: number;
  windowSeconds: number;
}): Promise<void> {
  await requireSession();

  const bucket = input.bucket.trim();
  if (!bucket) throw new Error('A rule needs a bucket name.');
  if (!Number.isInteger(input.maxCalls) || input.maxCalls < 0) {
    throw new Error('Max calls is a whole number, zero or more.');
  }
  if (!Number.isInteger(input.windowSeconds) || input.windowSeconds < 1) {
    throw new Error('The window is a whole number of seconds, at least one.');
  }

  const { error } = await client().from('rate_limit_rules').upsert(
    {
      bucket,
      enabled: input.enabled,
      max_calls: input.maxCalls,
      window_seconds: input.windowSeconds,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'bucket' },
  );
  if (error) throw new Error(`saving ${bucket} failed: ${error.message}`);
}

// ─────────────────────────────────────────────────────── user admin ──
// The one place the console reaches into `auth`. Supabase owns that schema and
// grants it to nobody, so these go through the GoTrue admin API on the service
// client rather than a SQL read — searching, confirming an address by hand, and
// comping a paid grant for one named account.

export interface AdminUserRow {
  id: string;
  email: string | null;
  phone: string | null;
  email_confirmed: boolean;
  is_anonymous: boolean;
  created_at: string;
  last_sign_in_at: string | null;
  display_name: string | null;
}

/**
 * Find a handful of accounts matching a typed fragment.
 *
 * GoTrue has no server-side search, so this pages through the directory and
 * filters here. Fine at the scale a support console works at; capped so a large
 * project cannot turn one lookup into a walk of every user.
 */
export async function searchUsers(query: string): Promise<AdminUserRow[]> {
  await requireSession();
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const matches: AdminUserRow[] = [];
  for (let page = 1; page <= 10 && matches.length < 25; page += 1) {
    const { data, error } = await client().auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listing users failed: ${error.message}`);
    for (const u of data.users) {
      const hay = `${u.email ?? ''} ${u.phone ?? ''} ${u.id}`.toLowerCase();
      if (hay.includes(q)) {
        matches.push({
          id: u.id,
          email: u.email ?? null,
          phone: u.phone ?? null,
          email_confirmed: Boolean(u.email_confirmed_at),
          is_anonymous: (u as { is_anonymous?: boolean }).is_anonymous ?? false,
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at ?? null,
          display_name: null,
        });
      }
      if (matches.length >= 25) break;
    }
    if (data.users.length < 200) break;
  }

  // Names live in `profiles`, keyed by the same id. One round trip fills them.
  if (matches.length > 0) {
    const { data: profiles } = await client()
      .from('profiles')
      .select('id, display_name')
      .in(
        'id',
        matches.map((m) => m.id),
      );
    const names = new Map((profiles ?? []).map((p) => [p.id, p.display_name as string]));
    for (const row of matches) row.display_name = names.get(row.id) ?? null;
  }

  return matches;
}

export interface AdminUserListRow {
  id: string;
  email: string | null;
  phone: string | null;
  email_confirmed: boolean;
  is_anonymous: boolean;
  created_at: string;
  last_sign_in_at: string | null;
  display_name: string | null;
  country_code: string | null;
  is_plus: boolean;
  device_count: number;
  /** Platforms of those devices, e.g. ['iOS', 'Android']. */
  device_platforms?: string[];
  app_version: string | null;
  platform: string | null;
  /** Live companies this person created (groups of type company, not deleted). */
  companies_created: number;
  /** Marked as one of the owner's own test accounts. */
  is_test: boolean;
  /** End of the free Pro trial when Pro comes only from it (no paid or promo plan). */
  trial_until?: string | null;
}

export interface AdminUserList {
  total: number;
  /** Test accounts marked in all (not just this page or filter). */
  testTotal: number;
  rows: AdminUserListRow[];
}

/**
 * A page of the signup directory, filtered and sorted in SQL.
 *
 * Unlike `searchUsers`, which walks the GoTrue directory in Node because that
 * is all the admin API offers, this goes through `waves_admin_users` — a
 * SECURITY DEFINER function that can read `auth.users` and join it to profiles,
 * subscriptions and device_sessions in one query. That is what lets it filter
 * by name or country and return a real total for pagination. A missing function
 * (first run before the migration is deployed) degrades to an empty page.
 */
export async function listUsers(params: {
  limit: number;
  offset: number;
  namePrefix?: string;
  country?: string;
  /** 'only' = test accounts, 'hide' = real customers; omit for everybody. */
  test?: 'only' | 'hide';
}): Promise<AdminUserList> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_users', {
    p_limit: params.limit,
    p_offset: params.offset,
    p_name_prefix: params.namePrefix?.trim() || null,
    p_country: params.country?.trim() || null,
    p_test: params.test ?? null,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return { total: 0, testTotal: 0, rows: [] };
    throw new Error(`waves_admin_users failed: ${error.message}`);
  }
  const payload = (data ?? {}) as {
    total?: number | string;
    test_total?: number | string;
    rows?: AdminUserListRow[];
  };
  const rows = payload.rows ?? [];
  // Companies created per person on this page: one round trip, counted here.
  const created = new Map<string, number>();
  if (rows.length > 0) {
    const { data: groups, error: groupsError } = await client()
      .from('groups')
      .select('created_by')
      .eq('type', 'company')
      .is('deleted_at', null)
      .in(
        'created_by',
        rows.map((r) => r.id),
      );
    if (groupsError) throw new Error(`counting businesses failed: ${groupsError.message}`);
    for (const g of groups ?? []) {
      const by = g.created_by as string;
      created.set(by, (created.get(by) ?? 0) + 1);
    }
  }
  for (const row of rows) row.companies_created = created.get(row.id) ?? 0;
  // Version fallback: guests and most people have no device_sessions row, so take
  // their latest app_events row that names a version or platform. One batched query.
  const missing = rows.filter((r) => !r.app_version && !r.platform).map((r) => r.id);
  if (missing.length > 0) {
    const { data: events, error: eventsError } = await client()
      .from('app_events')
      .select('profile_id, app_version, platform')
      .in('profile_id', missing)
      .or('app_version.not.is.null,platform.not.is.null')
      .order('occurred_at', { ascending: false })
      .limit(1000); // shortcut: a very chatty page can push a quiet user past the cap and show "—"
    if (eventsError) throw new Error(`reading app events failed: ${eventsError.message}`);
    const seen = new Map<string, { app_version: string | null; platform: string | null }>();
    for (const e of events ?? []) {
      const id = e.profile_id as string;
      if (!seen.has(id)) {
        seen.set(id, {
          app_version: (e.app_version as string | null) ?? null,
          platform: (e.platform as string | null) ?? null,
        });
      }
    }
    for (const row of rows) {
      const hit = seen.get(row.id);
      if (hit) Object.assign(row, hit);
    }
  }
  // Devices seen in the last 90 days: distinct app_events.install_id plus active
  // device_sessions, in batched, paged queries (PostgREST caps a call at 1000 rows).
  if (rows.length > 0) {
    const ids = rows.map((r) => r.id);
    const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const seen: DeviceSeen[] = [];
    // shortcut: stops at 20k rows so a very chatty page cannot hang the list
    for (let from = 0; from < 20_000; from += 1000) {
      const { data, error: e } = await client()
        .from('app_events')
        .select('profile_id, install_id, platform')
        .in('profile_id', ids)
        .not('install_id', 'is', null)
        .gte('occurred_at', since)
        .order('occurred_at', { ascending: false })
        .range(from, from + 999);
      if (e) throw new Error(`counting devices failed: ${e.message}`);
      for (const d of data ?? [])
        seen.push({
          profile_id: d.profile_id as string,
          device: d.install_id as string | null,
          platform: d.platform as string | null,
        });
      if ((data ?? []).length < 1000) break;
    }
    const { data: sessions, error: sErr } = await client()
      .from('device_sessions')
      .select('profile_id, device_id, platform')
      .in('profile_id', ids)
      .is('revoked_at', null)
      .gte('last_seen_at', since);
    if (sErr) throw new Error(`counting devices failed: ${sErr.message}`);
    for (const d of sessions ?? [])
      seen.push({
        profile_id: d.profile_id as string,
        device: d.device_id as string | null,
        platform: d.platform as string | null,
      });
    const counts = countDevices(seen);
    for (const row of rows) {
      const c = counts.get(row.id);
      row.device_count = c?.count ?? 0;
      row.device_platforms = c?.platforms ?? [];
    }
  }
  // Pro that comes only from the automatic trial: show it as a trial, not as paid.
  const plus = rows.filter((r) => r.is_plus).map((r) => r.id);
  if (plus.length > 0) {
    const { data: subs, error: subsError } = await client()
      .from('subscriptions')
      .select('profile_id, store, current_period_end')
      .in('profile_id', plus)
      .in('tier', ['plus', 'pro'])
      .in('status', ['active', 'grace']);
    if (subsError) throw new Error(`reading plans failed: ${subsError.message}`);
    const paid = new Set<string>();
    const trial = new Map<string, string | null>();
    for (const s of subs ?? []) {
      const id = s.profile_id as string;
      if (s.store === 'trial') trial.set(id, (s.current_period_end as string | null) ?? null);
      else paid.add(id);
    }
    for (const row of rows) {
      if (trial.has(row.id) && !paid.has(row.id)) row.trial_until = trial.get(row.id) ?? null;
    }
  }
  return { total: Number(payload.total ?? 0), testTotal: Number(payload.test_total ?? 0), rows };
}

export interface GuestFunnel {
  guests: number;
  converted: number;
}

/** Guests who signed up in the last `days`, and how many later linked an email or phone. */
export async function guestFunnel(days = 30): Promise<GuestFunnel | null> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_guest_funnel', { p_days: days });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_guest_funnel failed: ${error.message}`);
  }
  const d = (data ?? {}) as { guests?: number | string; converted?: number | string };
  return { guests: Number(d.guests ?? 0), converted: Number(d.converted ?? 0) };
}

/** Mark or unmark one account as a test account. */
export async function setUserTest(userId: string, test: boolean): Promise<void> {
  await requireSession();
  if (!UUID.test(userId.trim())) throw new Error('That is not a user id.');
  const { error } = await client().rpc('waves_admin_set_test', {
    p_user: userId.trim(),
    p_test: test,
    p_note: null,
  });
  if (error) throw new Error(`marking failed: ${error.message}`);
}

/** Mark every account whose email matches an ILIKE pattern; returns the count. */
export async function markTestByEmail(pattern: string): Promise<number> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_mark_test_by_email', {
    p_pattern: pattern.trim(),
  });
  if (error) throw new Error(`marking failed: ${error.message}`);
  return Number(data ?? 0);
}

/** Mark an address confirmed by hand — the OTP a person never received. */
export async function confirmUserEmail(userId: string): Promise<void> {
  await requireSession();
  if (!UUID.test(userId.trim())) throw new Error('That is not a user id.');
  const { error } = await client().auth.admin.updateUserById(userId.trim(), {
    email_confirm: true,
  });
  if (error) throw new Error(`confirming failed: ${error.message}`);
}

/**
 * Comp a paid grant for one account. The same SECURITY DEFINER path the
 * promotions page uses, keyed on the profile and the day so pressing it twice
 * in one conversation is the same grant rather than two.
 */
export async function upgradeUser(userId: string, days: number): Promise<string> {
  return grantPromo(userId, days);
}

export const daily = (days = 30) => call<DailyRow>('waves_admin_daily', { p_days: days });
/** The activation and retention row for signups in the last `days` days. */
export const kpis = async (days = 30): Promise<KpiRow | null> =>
  (await call<KpiRow>('waves_admin_kpis', { p_days: days }))[0] ?? null;
export const retentionCohorts = (weeks = 8) =>
  call<RetentionCohortRow>('waves_admin_retention_cohorts', { p_weeks: weeks });
/** Installs, registrations, activations and paid plans per campaign tag. */
export const campaignStats = (days = 30) =>
  call<CampaignRow>('waves_admin_campaigns', { p_days: days });
/** One day (UTC) of `waves_admin_ads`: rewarded ads watched to the end and credited. */
export interface AdsDayRow {
  day: string;
  rewards: number | string;
  voice_rewards: number | string;
  scan_rewards: number | string;
  voice_units: number | string;
  scan_units: number | string;
  unique_users: number | string;
  cap_hits: number | string;
}
/** Rewarded ads credited per day, by kind, unique people and daily-cap hits. */
export const adRewards = (days = 30, includeTest = false) =>
  call<AdsDayRow>('waves_admin_ads', { p_days: days, p_include_test: includeTest });
export const geo = () => call<GeoRow>('waves_admin_geo');
export const money = () => call<MoneyRow>('waves_admin_money');
export const aiCost = (days = 30, includeTest = false) =>
  call<AiCostRow>('waves_admin_ai_cost', { p_days: days, p_include_test: includeTest });
export interface AiCostByUserRow {
  profile_id: string;
  display_name: string | null;
  email: string | null;
  currency: string;
  scans: number;
  input_tokens: number;
  output_tokens: number;
  cost_minor: string;
  last_used_at: string;
}
/** Who used how much: per person and currency, dearest first, top 100. */
export const aiCostByUser = (days = 30, includeTest = false) =>
  call<AiCostByUserRow>('waves_admin_ai_cost_by_user', {
    p_days: days,
    p_include_test: includeTest,
  });

export interface UserHistoryCost {
  currency: string;
  cost_minor: string;
}
export interface UserHistoryDay {
  day: string;
  sign_ins: number;
  scans: number;
  scan_costs: UserHistoryCost[];
  asks: number;
  ask_costs: UserHistoryCost[];
}
export interface UserHistory {
  person: {
    id: string;
    display_name: string | null;
    email: string | null;
    country_code: string | null;
    signed_up_at?: string;
    is_test: boolean;
  } | null;
  days: UserHistoryDay[];
}
/** One person's activity, a row per day with any (newest first). `null` when the function is not deployed. */
export async function userHistory(id: string, days = 30): Promise<UserHistory | null> {
  await requireSession();
  if (!UUID.test(id.trim())) return { person: null, days: [] };
  const { data, error } = await client().rpc('waves_admin_user_history', {
    p_user: id,
    p_days: days,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_user_history failed: ${error.message}`);
  }
  return (data ?? { person: null, days: [] }) as UserHistory;
}

/**
 * Sign-ins, and the one panel allowed to fail on its own.
 *
 * It is the only aggregate that reads outside `public` — Supabase owns
 * `auth.sessions` and may grant it to nobody — so it is the
 * one with a way to be unavailable that says nothing about the business. It
 * took the whole dashboard down once: `permission denied for table
 * audit_log_entries` reached the browser as "A server error occurred", with
 * five working panels behind it.
 *
 * Not folded into `call`, and not degraded to an empty array. Empty already
 * means "Supabase has pruned the window", which is a fact about retention; a
 * permission problem is a fact about deployment, and a panel that shows the
 * first when it means the second is worse than one that shows neither.
 */
export async function logins(days = 30): Promise<{ rows: LoginRow[]; unavailable?: string }> {
  try {
    return { rows: await call<LoginRow>('waves_admin_logins', { p_days: days }) };
  } catch (caught) {
    return { rows: [], unavailable: caught instanceof Error ? caught.message : String(caught) };
  }
}

export interface SignInPerson {
  id: string;
  display_name: string | null;
  email: string | null;
  is_anonymous: boolean;
  signed_up_at: string;
  /** Signed up inside the range being looked at. */
  is_new: boolean;
  country_code: string | null;
  first_in: string;
  last_in: string;
  sessions: number;
  /** Distinct days in the range with a sign-in. */
  days: number;
  is_test: boolean;
  platform: string | null;
  app_version: string | null;
}

export interface SignInPeople {
  total: number;
  new: number;
  guests: number;
  rows: SignInPerson[];
  unavailable?: string;
}

/**
 * The people behind the Sign-ins bars: everyone who started a session between
 * two days (inclusive, UTC dates), newest first. Same source as `logins`, so
 * the same floor: a sign-out deletes its session row.
 */
export async function signInPeople(params: {
  from: string;
  to: string;
  showTest?: boolean;
  limit?: number;
}): Promise<SignInPeople> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_sign_in_people', {
    p_from: params.from,
    p_to: params.to,
    p_test: params.showTest ? 'show' : null,
    p_limit: params.limit ?? 200,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) {
      return {
        total: 0,
        new: 0,
        guests: 0,
        rows: [],
        unavailable: 'waves_admin_sign_in_people is not deployed',
      };
    }
    return { total: 0, new: 0, guests: 0, rows: [], unavailable: error.message };
  }
  const payload = (data ?? {}) as Partial<SignInPeople>;
  return {
    total: Number(payload.total ?? 0),
    new: Number(payload.new ?? 0),
    guests: Number(payload.guests ?? 0),
    rows: payload.rows ?? [],
  };
}

// ─────────────────────────────────────────────────────────────── packs ──

export interface PackRow {
  id: string;
  slug: string;
  title: string;
  summary: string;
  entries: unknown;
  status: string;
  version: number;
  install_count: number;
  updated_at: string;
}

/**
 * Every pack, in every state — the console is the only place a draft or an
 * unlisted one is visible at all, since `packs` is readable by an app user only
 * where `status = 'published'`.
 */
export async function packs(): Promise<PackRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('packs')
    .select('id, slug, title, summary, entries, status, version, install_count, updated_at')
    .order('status')
    .order('slug');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading packs failed: ${error.message}`);
  }
  return (data ?? []) as PackRow[];
}

/**
 * Create or update one pack.
 *
 * `parsePack` is the same function the client runs on what it fetches, so a pack
 * that would be dropped on a phone cannot be saved here in the first place — the
 * author sees the refusal while they are still looking at what they wrote,
 * rather than discovering later that the shelf is one shorter than it should be.
 */
export async function savePack(input: {
  id?: string;
  slug: string;
  title: string;
  summary: string;
  entriesJson: string;
  status: string;
}): Promise<void> {
  await requireSession();

  if (!PACK_STATUSES.includes(input.status as (typeof PACK_STATUSES)[number])) {
    throw new Error(`Status must be one of ${PACK_STATUSES.join(', ')}.`);
  }

  let entries: unknown;
  try {
    entries = JSON.parse(input.entriesJson);
  } catch {
    throw new Error('The entries are not valid JSON.');
  }

  const parsed = parsePack({
    id: input.id ?? 'draft',
    slug: input.slug.trim(),
    title: input.title.trim(),
    summary: input.summary.trim(),
    entries,
    version: 1,
  });
  if (!parsed) {
    throw new Error(
      'Refused: every entry needs a key, a label of 40 characters or fewer, an icon from the ' +
        'curated set, one of the six tints, and an axis of expense or income. Keys must be ' +
        'unique within the pack.',
    );
  }

  const row = {
    slug: parsed.slug,
    title: parsed.title,
    summary: parsed.summary,
    entries: parsed.entries,
    status: input.status,
    updated_at: new Date().toISOString(),
  };

  const query = input.id
    ? client().from('packs').update(row).eq('id', input.id)
    : client().from('packs').insert(row);
  const { error } = await query;
  if (error) throw new Error(`saving the pack failed: ${error.message}`);
}

/** Publish or withdraw, without touching what is in the pack. Withdrawing stops
 *  it spreading and changes nothing for anybody who already installed it. */
export async function setPackStatus(id: string, status: string): Promise<void> {
  await requireSession();
  if (!PACK_STATUSES.includes(status as (typeof PACK_STATUSES)[number])) {
    throw new Error(`Status must be one of ${PACK_STATUSES.join(', ')}.`);
  }
  const { error } = await client()
    .from('packs')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(`changing the pack status failed: ${error.message}`);
}

export interface PackRequestRow {
  id: string;
  body: string;
  status: string;
  created_at: string;
}

/** What people have asked for. Open first, newest first within that. */
export async function packRequests(): Promise<PackRequestRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('pack_requests')
    .select('id, body, status, created_at')
    .order('status')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading pack_requests failed: ${error.message}`);
  }
  return (data ?? []) as PackRequestRow[];
}

/** Decide one request. The shape matches `member_claims`: an open row carries no
 *  decision stamp, and a decided one always does. */
export async function decidePackRequest(id: string, status: 'done' | 'declined'): Promise<void> {
  await requireSession();
  const { error } = await client()
    .from('pack_requests')
    .update({ status, decided_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(`deciding the request failed: ${error.message}`);
}

/* ══════════════════════════════════════════════════════════════════════════
 * Service settings, release policy, and the agent audit.
 *
 * The first two are configuration this console owns, so they are read from
 * their tables the way `app_config` and `country_settings` already are — not
 * through a `waves_admin_*` function. That exception is narrow and worth
 * naming: a function is the right shape for an *aggregate over somebody's
 * data*, because it fixes what the console can see in one reviewable
 * migration. A row that only ever held a setting the operator typed has
 * nothing to hide from the operator.
 *
 * `agent_writes` is the exception to the exception. It is a log of what an
 * automated client did on real people's ledgers, so what is selected here is
 * kept to what answers "which client, doing what, how often, how much" —
 * `profile_id`, `group_id` and `object_id` are deliberately left out, because
 * knowing *whose* expense an agent touched is not needed in order to decide
 * whether to stop trusting the agent.
 * ═══════════════════════════════════════════════════════════════════════ */

export interface ServiceConfigRow {
  key: string;
  value: string | null;
  description: string;
  updated_at: string;
}

/**
 * The string knobs — which speech provider and model the voice pipeline uses.
 * Generic in the same way `appConfig` is: the whole table, no key list, so a
 * setting a migration adds shows up here without a change to this file.
 */
export async function serviceConfig(): Promise<ServiceConfigRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('service_config')
    .select('key, value, description, updated_at')
    .order('key');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading service_config failed: ${error.message}`);
  }
  return (data ?? []) as ServiceConfigRow[];
}

/**
 * Change one service knob. An UPDATE for the same reason `saveAppConfig` is:
 * the keys are defined by the code that reads them, and a key nothing reads is
 * a setting with no effect.
 *
 * An empty string is a real value here and means "the provider's own default"
 * — that is what `voice_stt_model` ships as — so it is stored rather than
 * refused. The length cap is not a validation of meaning, only a refusal to
 * put an essay in a settings row.
 */
export async function saveServiceConfig(input: { key: string; value: string }): Promise<void> {
  await requireSession();

  if (!/^[a-z][a-z0-9_]{1,60}$/.test(input.key)) {
    throw new Error('A key is lowercase letters, digits and underscores, starting with a letter.');
  }
  const value = input.value.trim();
  if (value.length > 200) {
    throw new Error('A service setting is 200 characters or fewer.');
  }

  const { error } = await client()
    .from('service_config')
    .update({ value, updated_at: new Date().toISOString() })
    .eq('key', input.key)
    .select()
    .single();
  if (error) {
    if (error.code === NO_ROWS) throw new Error(`no such service key "${input.key}"`);
    throw new Error(`saving ${input.key} failed: ${error.message}`);
  }
}

export interface AppReleaseRow {
  platform: string;
  latest_version: string;
  minimum_version: string;
  store_url: string;
  message: string | null;
  updated_at: string;
}

/**
 * Devices seen in the last `days`, by platform, store version and OTA update
 * (`device_sessions`, not revoked). Paged: PostgREST returns at most 1000 rows a call.
 */
export async function otaAdoption(days = 30): Promise<AdoptionRow[]> {
  await requireSession();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows: { platform: string | null; app_version: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client()
      .from('device_sessions')
      .select('platform, app_version')
      .is('revoked_at', null)
      .gte('last_seen_at', since)
      .order('id')
      .range(from, from + 999);
    if (error) throw new Error(`reading device_sessions failed: ${error.message}`);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return adoption(rows);
}

/** The version policy each store is under. One row per platform, by primary key. */
export async function appReleases(): Promise<AppReleaseRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('app_releases')
    .select('platform, latest_version, minimum_version, store_url, message, updated_at')
    .order('platform');
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading app_releases failed: ${error.message}`);
  }
  return (data ?? []) as AppReleaseRow[];
}

/** The shape both version columns are constrained to, checked here as well. */
const VERSION = /^[0-9]+(\.[0-9]+){0,3}$/;

/** Dotted version as four numbers, shorter ones padded — `waves_version_key`. */
function versionKey(version: string): number[] {
  const parts = version.split('.').map(Number);
  while (parts.length < 4) parts.push(0);
  return parts;
}

function atMost(a: string, b: string): boolean {
  const left = versionKey(a);
  const right = versionKey(b);
  for (let i = 0; i < 4; i += 1) {
    if (left[i] !== right[i]) return left[i]! < right[i]!;
  }
  return true;
}

/**
 * Set a platform's version policy.
 *
 * `minimum_version` is the sharpest control in the whole database: the app
 * checks it before anybody signs in, so raising it past a build locks every
 * install on that build out of the product until the store has the new one.
 *
 * Three guards, because a single typo here strands the entire install base and
 * each one catches a different typo:
 *
 *   1. **Minimum may not exceed latest.** A CHECK in the database
 *      (`app_releases_minimum_not_above_latest`), repeated here so the refusal
 *      arrives as a sentence beside the field, and repeated a third time in
 *      `appState` so a policy that somehow got past both is ignored by the app
 *      rather than obeyed. This catches `minumum = 9.0.0` while the store has
 *      1.4.
 *   2. **Raising the minimum has to be retyped.** The accident the CHECK cannot
 *      see is raising *both* numbers together — `latest = 11.4.0` for a build
 *      called 1.4.0 passes every ordering test and locks out everybody, because
 *      the store has nothing above it to install. So a save that increases the
 *      minimum must carry the same version typed a second time by hand. It is a
 *      deliberately dull hurdle at the one moment somebody is moving fast.
 *   3. **A version that is not a version is refused.** Both fields are matched
 *      against the same shape the column is constrained to.
 *
 * Lowering a minimum, or leaving it alone, needs no confirmation: neither can
 * lock anybody out, and an operator undoing a mistake at 2am should not have to
 * type anything twice.
 *
 * An UPDATE, not an upsert: the two platform rows are seeded by the migration
 * and `app_releases_platform_check` allows no third.
 */
export async function saveAppRelease(input: {
  platform: string;
  latestVersion: string;
  minimumVersion: string;
  storeUrl: string;
  message: string;
  /** Retyped by hand when the minimum is going up. See below. */
  confirmMinimum: string;
}): Promise<void> {
  await requireSession();

  const platform = input.platform.trim();
  if (platform !== 'ios' && platform !== 'android') {
    throw new Error('Platform is ios or android.');
  }
  const latest = input.latestVersion.trim();
  const minimum = input.minimumVersion.trim();
  if (!VERSION.test(latest)) throw new Error(`"${latest}" is not a version like 1.4.2.`);
  if (!VERSION.test(minimum)) throw new Error(`"${minimum}" is not a version like 1.4.2.`);
  if (!atMost(minimum, latest)) {
    throw new Error(
      `The minimum (${minimum}) cannot be above the latest release (${latest}) — that would lock out everybody, including people already on the newest build.`,
    );
  }

  // Read the row we are about to overwrite, so "is this a raise?" is answered
  // against what is actually live rather than against whatever the form was
  // rendered from — two operators in two tabs during an incident is exactly
  // when this matters.
  const { data: current, error: readError } = await client()
    .from('app_releases')
    .select('minimum_version')
    .eq('platform', platform)
    .maybeSingle();
  if (readError) throw new Error(`reading the ${platform} release failed: ${readError.message}`);
  const live = (current as { minimum_version?: string } | null)?.minimum_version ?? '0.0.0';

  if (!atMost(minimum, live) && input.confirmMinimum.trim() !== minimum) {
    throw new Error(
      `Raising the minimum from ${live} to ${minimum} locks out every install below ${minimum}, ` +
        'and there is no way back for them until the store has a build at or above it. ' +
        `Type ${minimum} into the confirmation box to go ahead.`,
    );
  }

  const storeUrl = input.storeUrl.trim();
  if (!/^https:\/\/\S+$/.test(storeUrl)) {
    throw new Error('The store link must be an https:// URL.');
  }

  const message = input.message.trim();
  if (message.length > 300) {
    throw new Error('The upgrade message is 300 characters or fewer.');
  }

  const { error } = await client()
    .from('app_releases')
    .update({
      latest_version: latest,
      minimum_version: minimum,
      store_url: storeUrl,
      // Null rather than an empty string: the app reads absence as "use the
      // default wording", and an empty string is a message that says nothing.
      message: message === '' ? null : message,
      updated_at: new Date().toISOString(),
    })
    .eq('platform', platform)
    .select()
    .single();
  if (error) {
    if (error.code === NO_ROWS) throw new Error(`no release row for "${platform}"`);
    throw new Error(`saving the ${platform} release failed: ${error.message}`);
  }
}

export interface AgentWriteRow {
  id: string;
  client_id: string;
  action: string;
  amount_minor: string | null;
  currency: string | null;
  created_at: string;
}

/**
 * What automated clients have written, newest first.
 *
 * `agent_writes` was added as the audit half of letting an outside agent post
 * to somebody's ledger, and until now it had no reader at all: the two caps
 * that bound it (`agent_expense_cap_minor`, `agent_daily_cap_minor`) are
 * turnable on the Limits page while the writes they bound were invisible.
 * This is the reader.
 */
export async function agentWrites(limit = 200, includeTest = false): Promise<AgentWriteRow[]> {
  await requireSession();
  let query = client()
    .from('agent_writes')
    .select('id, client_id, action, amount_minor, currency, created_at')
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(1, limit), 500));
  if (!includeTest) {
    // The test list is a handful of rows; PostgREST has no subquery filter.
    const { data: tests } = await client().from('test_accounts').select('user_id');
    if (tests?.length)
      query = query.not('profile_id', 'in', `(${tests.map((t) => t.user_id).join(',')})`);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading agent_writes failed: ${error.message}`);
  }
  return (data ?? []) as AgentWriteRow[];
}

export interface AgentWriteFilter {
  days: number;
  action?: string;
  clientId?: string;
  offset: number;
  limit: number;
  includeTest: boolean;
}

export interface AgentWritesView {
  /** Writes / distinct clients in the last 7 days, whatever the filters say. */
  week: { writes: number; clients: number };
  /** The period's rows, reduced to what the by-client table and the pickers need. */
  period: { client_id: string; action: string; created_at: string }[];
  total: number;
  page: AgentWriteRow[];
}

/** Rows read for the by-client roll-up; PostgREST would otherwise stop at 1,000. */
const PERIOD_ROWS = 10000;

/** Everything the Agent writes page shows, read with filters and paging (no SQL change). */
export async function agentWritesView(f: AgentWriteFilter): Promise<AgentWritesView> {
  await requireSession();
  let testIds: string[] = [];
  if (!f.includeTest) {
    const { data: tests } = await client().from('test_accounts').select('user_id');
    testIds = (tests ?? []).map((t) => t.user_id as string);
  }
  const since = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const base = (cols: string, opts?: { count: 'exact' }) => {
    const q = client().from('agent_writes').select(cols, opts);
    return testIds.length ? q.not('profile_id', 'in', `(${testIds.join(',')})`) : q;
  };

  let pageQuery = base('id, client_id, action, amount_minor, currency, created_at', {
    count: 'exact',
  }).gte('created_at', since(f.days));
  if (f.action) pageQuery = pageQuery.eq('action', f.action);
  if (f.clientId) pageQuery = pageQuery.eq('client_id', f.clientId);

  const [week, period, page] = await Promise.all([
    base('client_id').gte('created_at', since(7)).limit(PERIOD_ROWS),
    base('client_id, action, created_at').gte('created_at', since(f.days)).limit(PERIOD_ROWS),
    pageQuery.order('created_at', { ascending: false }).range(f.offset, f.offset + f.limit - 1),
  ]);
  for (const r of [week, period, page]) {
    if (r.error) {
      if (r.error.code === TABLE_MISSING) {
        return { week: { writes: 0, clients: 0 }, period: [], total: 0, page: [] };
      }
      throw new Error(`reading agent_writes failed: ${r.error.message}`);
    }
  }
  const weekRows = (week.data ?? []) as unknown as { client_id: string }[];
  return {
    week: { writes: weekRows.length, clients: new Set(weekRows.map((r) => r.client_id)).size },
    period: (period.data ?? []) as unknown as AgentWritesView['period'],
    total: page.count ?? 0,
    page: (page.data ?? []) as unknown as AgentWriteRow[],
  };
}

// ──────────────────────────── what the operator is telling every running app ──

export interface AppNoticeRow {
  id: string;
  kind: string;
  starts_at: string | null;
  ends_at: string | null;
  visible_from: string;
  visible_until: string | null;
  platforms: string[] | null;
  countries: string[] | null;
  body: Record<string, string>;
  note: string;
  updated_at: string;
  /** Whether the app is saying this right now. Derived here — see below. */
  live: boolean;
  /** Whether it ever started. A queued row is neither live nor over. */
  started: boolean;
}

/** The three kinds the app has wording for. A fourth would reach nobody. */
export const NOTICE_KINDS = ['maintenance', 'incident', 'notice'] as const;

/** The languages the app ships, and therefore the only keys `body` may carry. */
export const NOTICE_LANGUAGES = ['en', 'ta', 'hi', 'ar'] as const;

/**
 * Everything in the table, newest first — expired rows included.
 *
 * The dead ones are shown deliberately: the question an operator asks the
 * morning after an incident is "what did we tell people, and when did we stop",
 * and a list that silently drops anything answered cannot answer it.
 */
export async function appNotices(): Promise<AppNoticeRow[]> {
  await requireSession();
  const { data, error } = await client()
    .from('app_notices')
    .select(
      'id, kind, starts_at, ends_at, visible_from, visible_until, platforms, countries, body, note, updated_at',
    )
    .order('visible_from', { ascending: false })
    .limit(100);
  if (error) {
    if (isMissing(error.code, TABLE_MISSING)) return [];
    throw new Error(`reading app_notices failed: ${error.message}`);
  }

  // "Is this live" is answered here rather than in the page, because reading a
  // clock during a render is not something a component may do — and because the
  // question belongs beside the query anyway. It is the same test the app
  // applies: inside the visibility window, and not past the end of the window
  // it describes.
  const now = Date.now();
  return (data ?? []).map((raw) => {
    const row = raw as Omit<AppNoticeRow, 'live' | 'started'>;
    const started = Date.parse(row.visible_from) <= now;
    const stopped =
      (row.visible_until !== null && Date.parse(row.visible_until) <= now) ||
      (row.ends_at !== null && Date.parse(row.ends_at) <= now);
    return { ...row, started, live: started && !stopped };
  });
}

/** An ISO instant from a `datetime-local` field, or null for a blank one. */
function instantOrNull(value: string, field: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) throw new Error(`${field} is not a date and time.`);
  return parsed.toISOString();
}

/**
 * A scope list, or null for "everybody".
 *
 * Empty means the same as null, and that is the safe direction: a maintenance
 * notice that reaches everybody when it meant to reach Android is noise, and
 * one that reaches nobody because the box was left blank is an outage nobody
 * was told about.
 */
function scopeOrNull(
  values: string[],
  allowed: readonly string[] | null,
  field: string,
): string[] | null {
  const cleaned = values.map((value) => value.trim()).filter(Boolean);
  if (cleaned.length === 0) return null;
  for (const value of cleaned) {
    if (allowed && !allowed.includes(value)) throw new Error(`"${value}" is not a ${field}.`);
    if (!allowed && !/^[A-Z]{2}$/.test(value)) {
      throw new Error(`"${value}" is not a two-letter country code like IN or AE.`);
    }
  }
  return [...new Set(cleaned)];
}

/**
 * Post a notice to every running app.
 *
 * Validated here as well as in the database so a refusal arrives as a sentence
 * beside the field rather than as a constraint name. The rules worth stating:
 *
 *   * **Maintenance needs a window.** Without a start and an end there is
 *     nothing to say beyond "something, sometime" — which is what a plain
 *     announcement is for, and an announcement needs words instead.
 *   * **An announcement needs words.** The app composes maintenance and
 *     incident wording out of the structure alone, in all four languages, with
 *     no operator text at all; an announcement is *only* its text, and one with
 *     none is dropped silently by the client. Better refused here than
 *     published blank.
 *   * **English is required whenever there is any text.** It is the fallback
 *     every other language resolves to, so a notice written only in Tamil would
 *     reach a Hindi reader as Tamil. Writing the other three is encouraged and
 *     never required: the app labels what it had to fall back to rather than
 *     pretending the reader asked for it.
 *
 * What is deliberately *not* validated here: anything about blocking the app.
 * There is no field that could — see the migration header. The one control that
 * can gate Waves is `app_releases.minimum_version`, and it has its own guards.
 */
export async function createAppNotice(input: {
  kind: string;
  startsAt: string;
  endsAt: string;
  visibleFrom: string;
  visibleUntil: string;
  platforms: string[];
  countries: string[];
  body: Record<string, string>;
  note: string;
}): Promise<void> {
  await requireSession();

  const kind = input.kind.trim();
  if (!(NOTICE_KINDS as readonly string[]).includes(kind)) {
    throw new Error(`"${kind}" is not one of ${NOTICE_KINDS.join(', ')}.`);
  }

  const startsAt = instantOrNull(input.startsAt, 'The start');
  const endsAt = instantOrNull(input.endsAt, 'The end');
  const visibleUntil = instantOrNull(input.visibleUntil, 'The moment to stop showing it');
  const visibleFrom =
    instantOrNull(input.visibleFrom, 'The moment to start showing it') ?? new Date().toISOString();

  if (kind === 'maintenance' && (!startsAt || !endsAt)) {
    throw new Error('A maintenance notice needs both a start and an end — that is what it says.');
  }
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw new Error('The window has to end after it starts.');
  }
  if (visibleUntil && visibleUntil <= visibleFrom) {
    throw new Error('Stop showing it after you start showing it, not before.');
  }
  if (endsAt && visibleFrom >= endsAt) {
    throw new Error('This would only start being shown once the window it describes is over.');
  }

  const body: Record<string, string> = {};
  for (const language of NOTICE_LANGUAGES) {
    const text = (input.body[language] ?? '').trim();
    if (!text) continue;
    if (text.length > 500) throw new Error(`The ${language} text is 500 characters or fewer.`);
    body[language] = text;
  }
  if (Object.keys(body).length > 0 && !body.en) {
    throw new Error(
      'English is the fallback every other language resolves to, so a notice with any text needs it.',
    );
  }
  if (kind === 'notice' && !body.en) {
    throw new Error('An announcement is only its words. Write something for it to say.');
  }

  const { error } = await client()
    .from('app_notices')
    .insert({
      kind,
      starts_at: startsAt,
      ends_at: endsAt,
      visible_from: visibleFrom,
      visible_until: visibleUntil,
      platforms: scopeOrNull(input.platforms, ['ios', 'android', 'web'], 'platform'),
      countries: scopeOrNull(input.countries, null, 'country'),
      body,
      note: input.note.trim().slice(0, 500),
    });
  if (error) throw new Error(`posting the notice failed: ${error.message}`);
}

/**
 * Stop saying it, now.
 *
 * An update rather than a delete: `visible_until` moves to this instant, the
 * row stays, and the morning-after question still has an answer. Ending is also
 * the only edit the console offers — a notice is a short-lived statement, and
 * rewriting one in place would leave everybody who already read the old wording
 * with no way to know it changed.
 */
export async function endAppNotice(id: string): Promise<void> {
  await requireSession();
  if (!UUID.test(id.trim())) throw new Error('That is not a notice id.');

  const { error } = await client()
    .from('app_notices')
    .update({ visible_until: new Date().toISOString() })
    .eq('id', id.trim());
  if (error) throw new Error(`ending the notice failed: ${error.message}`);
}

export interface AdEventDay {
  day: string;
  placement: string;
  shown: number | string;
  completed: number | string;
  skipped: number | string;
  failed: number | string;
  blocked_grace: number | string;
  offline_allowed: number | string;
  owed_offered: number | string;
  owed_declined: number | string;
  blocked_adblock: number | string;
  credit_used: number | string;
  credit_earned: number | string;
  offline_capped: number | string;
  /** Absent until the ad-intelligence migration is deployed. */
  clicked?: number | string;
  paid?: number | string;
  paid_micros?: number | string;
}
export interface AdGateSettings extends CreditSettings {
  voice_per_ad?: number;
  scans_per_ad?: number;
  gap_min: number;
  gap_max: number;
  cooldown_seconds: number;
  interstitial_daily_cap: number;
  banner_min_account_age_days: number;
  native_daily_cap: number | null;
  grace_days: number;
  grace_expenses: number;
  rewarded_quiet_seconds: number;
  session_grace_seconds: number;
  session_cap: number;
  /** Absent until the ad-intelligence migration is deployed. */
  placements?: unknown;
}
/** Credit reporting is optional until the credits migration is deployed. */
export async function adCreditStats(days = 30, includeTest = false): Promise<CreditStat[] | null> {
  await requireSession();
  try {
    const { data, error } = await client().rpc('waves_admin_credit_stats', {
      p_days: days,
      p_include_test: includeTest,
    });
    return error ? null : ((data ?? []) as CreditStat[]);
  } catch {
    return null;
  }
}
export const adPlacements = (days = 30, includeTest = false) =>
  call<AdPlacementRow>('waves_admin_ad_placements', {
    p_days: days,
    p_include_test: includeTest,
  });
export const adEventDays = (includeTest = false) =>
  call<AdEventDay>('waves_admin_ad_events', { p_days: 30, p_include_test: includeTest });
export const adGateSettings = async () =>
  (await call<AdGateSettings>('waves_admin_ad_settings'))[0] ?? null;
export async function saveAdPlacements(placements: unknown): Promise<void> {
  const problem = validatePlacements(placements);
  if (problem) throw new Error(problem);
  await requireSession();
  const { error } = await client().rpc('waves_admin_save_ad_settings', {
    p_settings: { placements },
  });
  if (error) throw new Error(error.message);
}
export async function saveAdGateSettings(settings: AdGateSettings): Promise<void> {
  validateCreditSettings(settings);
  if (settings.banner_min_account_age_days > 365)
    throw new Error('Banner minimum account age must not exceed 365 days.');
  if (settings.native_daily_cap != null && settings.native_daily_cap > 100)
    throw new Error('Native ads per day must not exceed 100.');
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'interstitial_video_enabled' || (key === 'native_daily_cap' && value === null))
      continue;
    if (!Number.isSafeInteger(value) || value < 0)
      throw new Error('Use non-negative whole numbers.');
  }
  if (settings.gap_min > settings.gap_max) throw new Error('Minimum gap must not exceed maximum.');
  await requireSession();
  const before = await adGateSettings();
  const { error } = await client().rpc('waves_admin_save_ad_settings', { p_settings: settings });
  if (error) throw new Error(error.message);
  const pick = (s: { group_cost?: number; free_groups?: number } | null) => ({
    group_cost: s?.group_cost ?? null,
    free_groups: s?.free_groups ?? null,
  });
  if (JSON.stringify(pick(before)) !== JSON.stringify(pick(settings)))
    await recordAudit('ad_settings.group_gate', { before: pick(before), after: pick(settings) });
}

// Company monitoring is metadata only. Content has a separate, logged access gate.
export interface CompanyFacts {
  id: string;
  name: string;
  created_at: string;
  suspended_at: string | null;
  currency: string;
  owner_name: string | null;
  owner_email: string | null;
  owner_phone: string | null;
  owners: number;
  managers: number;
  employees: number;
  vendors: number;
  last_activity: string | null;
  entries_30d: number;
  total_30d: number | string;
  open_complaints: number;
}
export type CompanyFilter = 'blocked' | 'complaints' | null;
export type CompanyComplaintStatus = 'open' | 'reviewing' | 'closed';
export type CompanyBlockCategory = 'complaint' | 'fraud' | 'spam' | 'other';
export interface CompanyComplaint {
  id: string;
  reporter_role: string;
  category: string;
  body: string;
  status: CompanyComplaintStatus;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}
export interface CompanyDetail {
  facts: CompanyFacts;
  members: { name: string; role: string }[];
  weeks: { week: string; entries: number }[];
  complaints: CompanyComplaint[];
  log: {
    id: number | string;
    actor: string;
    created_at: string;
    action: string;
    category: string | null;
    reason: string | null;
  }[];
}
export interface CompanyVendorEntry {
  id: string;
  vendor: string | null;
  kind: string;
  amount: number | string;
  occurred_on: string;
  status: string;
  note: string | null;
  deleted: boolean;
}
export interface CompanyEntry extends CompanyVendorEntry {
  category: string;
  currency: string;
  invoice_no: string | null;
  paid_by_company: boolean;
  person: string | null;
  photos: number;
}
export interface CompanyRecords {
  entries: CompanyEntry[];
  vendor_entries: CompanyVendorEntry[];
}
export interface CompanyModerationFile {
  generated_at: string;
  company: CompanyFacts;
  members: CompanyDetail['members'];
  complaints: CompanyComplaint[];
  moderation_log: CompanyDetail['log'];
  records_included: boolean;
  entries?: CompanyEntry[];
  vendor_entries?: CompanyVendorEntry[];
}

export function isCompanyId(id: string): boolean {
  return UUID.test(id);
}
function companyId(id: string): string {
  if (!isCompanyId(id)) throw new Error('That is not a business id.');
  return id;
}

// jsonb RPCs return an object, rather than the rows described by call<T>().
// Keep them on the same session-checked service-role client as listUsers.
async function companyJson<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  await requireSession();
  const { data, error } = await client().rpc(fn, args);
  if (error) throw new Error(`${fn} failed: ${error.message}`);
  return data as T | null;
}
export async function listCompanies(params: {
  search: string;
  filter: CompanyFilter;
  limit: number;
  offset: number;
}): Promise<{ total: number; rows: CompanyFacts[] }> {
  const payload = await companyJson<{ total: number | string; rows: CompanyFacts[] }>(
    'waves_admin_companies',
    {
      p_search: params.search.trim() || null,
      p_filter: params.filter,
      p_limit: params.limit,
      p_offset: params.offset,
    },
  );
  return { total: Number(payload?.total ?? 0), rows: payload?.rows ?? [] };
}
/**
 * Every business matching a search and filter, read through `waves_admin_companies`
 * at its 200-row page cap, so the Businesses page can sort and total across all of
 * them rather than one server page. `complete` is false only past the safety cap.
 */
export async function allCompanies(params: {
  search: string;
  filter: CompanyFilter;
}): Promise<{ rows: CompanyFacts[]; complete: boolean }> {
  const PAGE = 200;
  const MAX_PAGES = 50;
  const rows: CompanyFacts[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await listCompanies({ ...params, limit: PAGE, offset: page * PAGE });
    rows.push(...batch.rows);
    if (batch.rows.length < PAGE || rows.length >= batch.total) return { rows, complete: true };
  }
  return { rows, complete: false };
}
export async function companyDetail(id: string): Promise<CompanyDetail | null> {
  return companyJson<CompanyDetail>('waves_admin_company_detail', { p_group_id: companyId(id) });
}
export interface CompanyStorage {
  used_bytes: number;
  quota_bytes: number;
  /** The company's own figure (admin edit or pack); null means the free default applies. */
  override_bytes: number | null;
}
export async function companyStorage(id: string): Promise<CompanyStorage> {
  const row = await companyJson<CompanyStorage>('waves_admin_company_storage', {
    p_group_id: companyId(id),
  });
  if (!row) throw new Error('Business storage was not returned.');
  return row;
}
/** `megabytes` null resets the company to the free default. */
export async function setCompanyStorage(id: string, megabytes: number | null): Promise<void> {
  if (
    megabytes !== null &&
    (!Number.isInteger(megabytes) || megabytes < 0 || megabytes > 1_000_000)
  )
    throw new Error('Storage is a whole number of MB, zero or more.');
  await companyJson<null>('waves_admin_company_storage_set', {
    p_group_id: companyId(id),
    p_bytes: megabytes === null ? null : megabytes * 1024 * 1024,
  });
}
function companyReason(reason: string, minimum = 1): string {
  const value = reason.trim();
  if (value.length < minimum || value.length > 2000)
    throw new Error(`Write a reason of ${minimum}–2000 characters.`);
  return value;
}
export async function blockCompany(id: string, category: string, reason: string): Promise<void> {
  if (!['complaint', 'fraud', 'spam', 'other'].includes(category))
    throw new Error('Choose a block category.');
  await companyJson<null>('waves_admin_company_block', {
    p_group_id: companyId(id),
    p_category: category,
    p_reason: companyReason(reason),
  });
}
export async function unblockCompany(id: string, reason: string): Promise<void> {
  await companyJson<null>('waves_admin_company_unblock', {
    p_group_id: companyId(id),
    p_reason: companyReason(reason),
  });
}
export async function setCompanyComplaint(id: string, status: string, note: string): Promise<void> {
  if (!UUID.test(id)) throw new Error('That is not a complaint id.');
  if (!['open', 'reviewing', 'closed'].includes(status))
    throw new Error('Choose a complaint status.');
  if (note.length > 2000) throw new Error('Keep the admin note within 2000 characters.');
  await companyJson<null>('waves_admin_company_complaint_set', {
    p_id: id,
    p_status: status,
    p_note: note.trim(),
  });
}
export async function openCompanyRecords(id: string, reason: string): Promise<void> {
  await companyJson<null>('waves_admin_company_open_records', {
    p_group_id: companyId(id),
    p_reason: companyReason(reason, 5),
  });
}
export async function companyRecords(id: string): Promise<CompanyRecords> {
  const records = await companyJson<CompanyRecords>('waves_admin_company_records', {
    p_group_id: companyId(id),
  });
  if (!records) throw new Error('Business records were not returned.');
  return records;
}
export async function exportCompany(id: string): Promise<CompanyModerationFile> {
  await requireSession();
  const file = await companyJson<CompanyModerationFile>('waves_admin_company_export', {
    p_group_id: companyId(id),
  });
  if (!file) throw new Error('Business moderation file was not returned.');
  return file;
}

/**
 * The automatic 15-day Pro trial (`subscriptions.store = 'trial'`): running now, ended in the last
 * 30 days, and how many of those bought a store plan within 7 days. Test accounts left out.
 * Service-role reads, no migration. Paged: PostgREST returns at most 1000 rows a call.
 */
export async function proTrials(): Promise<TrialStats> {
  await requireSession();
  const now = Date.now();
  const since = new Date(now - 30 * 86_400_000).toISOString();
  const page = async <T>(
    read: (
      from: number,
      to: number,
    ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  ) => {
    const rows: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await read(from, from + 999);
      if (error) throw new Error(`reading trials failed: ${error.message}`);
      rows.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    return rows;
  };
  const [trials, paid, test] = await Promise.all([
    page<TrialSub>((a, b) =>
      client()
        .from('subscriptions')
        .select('profile_id, status, created_at, current_period_end')
        .eq('store', 'trial')
        .gte('current_period_end', since)
        .order('id')
        .range(a, b),
    ),
    // A purchase before the trial started cannot be a conversion; trials run 15 days.
    page<PaidSub>((a, b) =>
      client()
        .from('subscriptions')
        .select('profile_id, created_at')
        .in('store', ['play', 'appstore'])
        .gte('created_at', new Date(now - 50 * 86_400_000).toISOString())
        .order('id')
        .range(a, b),
    ),
    page<{ user_id: string }>((a, b) =>
      client().from('test_accounts').select('user_id').order('user_id').range(a, b),
    ),
  ]);
  return trialStats(trials, paid, new Set(test.map((t) => t.user_id)), now);
}

export interface WatchUsage {
  /** People who added at least one expense from the watch. */
  allTime: number;
  last30: number;
  last7: number;
  /** Expenses added from the watch in the last 30 days. */
  expenses30: number;
}

/**
 * Watch use, from the expenses the watch made: the phone tags those captures
 * `parsed.source = 'watch'` (shipped 2026-12-05, so nothing before then). Counts
 * people who used it, not people who merely own a watch. Test accounts excluded.
 */
export async function watchUsage(): Promise<WatchUsage> {
  await requireSession();
  const rows: { owner_user_id: string; created_at: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client()
      .from('captures')
      .select('owner_user_id, created_at')
      .eq('parsed->>source', 'watch')
      .order('id')
      .range(from, from + 999);
    if (error) throw new Error(`reading watch captures failed: ${error.message}`);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const skip = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client()
      .from('test_accounts')
      .select('user_id')
      .order('user_id')
      .range(from, from + 999);
    if (error) throw new Error(`reading test accounts failed: ${error.message}`);
    for (const t of data ?? []) skip.add(t.user_id);
    if ((data ?? []).length < 1000) break;
  }
  const real = rows.filter((r) => !skip.has(r.owner_user_id));
  const now = Date.now();
  const since = (days: number) =>
    real.filter((r) => now - Date.parse(r.created_at) <= days * 86_400_000);
  const people = (list: typeof real) => new Set(list.map((r) => r.owner_user_id)).size;
  return {
    allTime: people(real),
    last30: people(since(30)),
    last7: people(since(7)),
    expenses30: since(30).length,
  };
}

/**
 * People whose every push token is dead and who have not been seen since
 * (`waves_admin_dead_push_users`): profile id to when the last token died.
 * Degrades to nobody before the `push_token_invalidated_at` migration is live.
 */
export async function deadPushUsers(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await call<{ profile_id: string; died_at: string }>('waves_admin_dead_push_users', {
    p_ids: ids,
  });
  return new Map(rows.map((r) => [r.profile_id, r.died_at]));
}

/* ── website analytics (waves_admin_web_*) ─────────────────────────────── */

export async function webTraffic(days: number): Promise<WebTraffic> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_web_traffic', { p_days: days });
  // Before the migration is applied the function is missing: show an empty page, not an error.
  if (error && !isMissing(error.code, FUNCTION_MISSING)) {
    throw new Error(`waves_admin_web_traffic failed: ${error.message}`);
  }
  return normalise(error ? null : (data as Partial<WebTraffic>));
}

export async function webSpeed(days = 30): Promise<SpeedSnapshot[]> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_web_speed', { p_days: days });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return [];
    throw new Error(`waves_admin_web_speed failed: ${error.message}`);
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    day: String(r.day),
    strategy: r.strategy as Strategy,
    performance: r.performance as number | null,
    accessibility: r.accessibility as number | null,
    lcpMs: r.lcp_ms as number | null,
    cls: r.cls === null ? null : Number(r.cls),
  }));
}

/**
 * No session check of its own: it runs inside `after()`, where cookies are not
 * readable, and is only started by the Website page after that page's own check.
 */
export async function saveSpeed(strategy: Strategy, r: SpeedReading): Promise<void> {
  const { error } = await client().rpc('waves_admin_web_speed_put', {
    p_strategy: strategy,
    p_performance: r.performance,
    p_accessibility: r.accessibility,
    p_lcp_ms: r.lcpMs,
    p_cls: r.cls,
  });
  if (error) throw new Error(`waves_admin_web_speed_put failed: ${error.message}`);
}

/** Each install's latest manifest check in the last 30 days (`ota_checkins`). Empty before the migration. */
export async function otaInstalls(days = 30): Promise<OtaInstall[]> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_ota_installs', { p_days: days });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return [];
    throw new Error(`waves_admin_ota_installs failed: ${error.message}`);
  }
  return (data ?? []) as OtaInstall[];
}

/* ── Ask log ───────────────────────────────────────────────────────────── */

export const ASK_SOURCES = [
  'chip',
  'phone',
  'action',
  'export',
  'ai',
  'pro_prompt',
  'no_match',
] as const;
export type AskSource = (typeof ASK_SOURCES)[number];

/** One Ask exchange, masked on the phone. No account id: `chat_id` is random per conversation. */
export interface AskLogRow {
  id: number;
  chat_id: string;
  turn: number;
  question: string | null;
  chip: string | null;
  intent: string | null;
  source: AskSource;
  answer_kind: string | null;
  ai_reply: string | null;
  plan: 'free' | 'pro' | null;
  locale: string | null;
  app_version: string | null;
  feedback: 'up' | 'down' | null;
  created_at: string;
  /** Ask v2: the model's cost for this row (US cents); null on rows logged before it. */
  cost_minor?: number | string | null;
  cost_currency?: string | null;
  model?: string | null;
  /** Who paid for the model: Pro's allowance or the person's credits. */
  charge_source?: 'plan' | 'credits' | null;
}

export interface AskLogPage {
  total: number;
  rows: AskLogRow[];
}

export interface AskLogSummary {
  total: number;
  chats: number;
  up: number;
  down: number;
  by_source: Partial<Record<AskSource, number>>;
  by_intent: { intent: string; n: number }[];
  top_unanswered: { question: string; n: number; last_at: string }[];
}

export interface AskLogFilter {
  days: number;
  source?: string;
  intent?: string;
  /** 'up' | 'down' | 'none' (no thumb given); undefined for all. */
  feedback?: string;
  limit: number;
  offset: number;
  /** Include test accounts. Left out of the call when unset, so the RPC's default (hide) applies. */
  includeTest?: boolean;
}

/** Ask exchanges, grouped by chat (newest chat first, its turns in order). Empty before the migration. */
export async function askLog(f: AskLogFilter): Promise<AskLogPage> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_ask_log', {
    p_days: f.days,
    p_source: f.source ?? null,
    p_intent: f.intent ?? null,
    p_feedback: f.feedback ?? null,
    p_limit: f.limit,
    p_offset: f.offset,
    ...(f.includeTest === undefined ? {} : { p_include_test: f.includeTest }),
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return { total: 0, rows: [] };
    throw new Error(`waves_admin_ask_log failed: ${error.message}`);
  }
  const payload = (data ?? {}) as Partial<AskLogPage>;
  return { total: Number(payload.total ?? 0), rows: payload.rows ?? [] };
}

/** Totals by source and intent, thumbs, and the most-asked unanswered questions. */
export async function askLogSummary(days: number): Promise<AskLogSummary> {
  await requireSession();
  const empty: AskLogSummary = {
    total: 0,
    chats: 0,
    up: 0,
    down: 0,
    by_source: {},
    by_intent: [],
    top_unanswered: [],
  };
  const { data, error } = await client().rpc('waves_admin_ask_log_summary', { p_days: days });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return empty;
    throw new Error(`waves_admin_ask_log_summary failed: ${error.message}`);
  }
  const s = (data ?? {}) as Partial<AskLogSummary>;
  return {
    total: Number(s.total ?? 0),
    chats: Number(s.chats ?? 0),
    up: Number(s.up ?? 0),
    down: Number(s.down ?? 0),
    by_source: s.by_source ?? {},
    by_intent: (s.by_intent ?? []).map((i) => ({ intent: i.intent, n: Number(i.n) })),
    top_unanswered: (s.top_unanswered ?? []).map((u) => ({ ...u, n: Number(u.n) })),
  };
}

/* ── Ask usage and cost (Ask v2) ───────────────────────────────────────── */

/** Per UTC day: questions, counts per source, model calls, tokens, cost, credits, people. */
export const askCosts = (days: number, includeTest = false) =>
  call<AskCostDay>('waves_admin_ask_costs', { p_days: days, p_include_test: includeTest });

/** Switcher bonuses (free Ask questions for importing another app's history): the period and ever. */
export const switcherBonusStats = (days: number, includeTest = false) =>
  call<{
    grants: number | string;
    credits: number | string;
    grants_ever: number | string;
    credits_ever: number | string;
  }>('waves_admin_switcher_bonus_stats', { p_days: days, p_include_test: includeTest });

/** The people whose Ask questions cost the most in the period. */
export const askTopUsers = (days: number, includeTest = false, limit = 50) =>
  call<AskTopUser>('waves_admin_ask_top_users', {
    p_days: days,
    p_include_test: includeTest,
    p_limit: limit,
  });

/* ── Failed-import reports ─────────────────────────────────────────────── */

/**
 * Files people chose to send when an import failed. The list and the detail
 * come from `waves_admin_import_report*`; the file itself is in R2, which this
 * console holds no credential for — the download link and the immediate delete
 * are asked of the `import-report` edge function, authenticated with
 * `IMPORT_REPORT_ADMIN_SECRET` (or the service key when that is not set).
 */

export function isImportReportId(id: string): boolean {
  return UUID.test(id.trim());
}

export async function importReports(params: {
  source?: string;
  status?: string;
  days?: number;
  includeTest?: boolean;
  limit?: number;
  offset?: number;
}): Promise<ImportReportPage> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_import_reports', {
    p_source: params.source ?? null,
    p_status: params.status ?? null,
    p_days: params.days ?? 30,
    p_include_test: params.includeTest ?? false,
    p_limit: params.limit ?? 100,
    p_offset: params.offset ?? 0,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return { total: 0, rows: [] };
    throw new Error(`waves_admin_import_reports failed: ${error.message}`);
  }
  return parseImportReportPage(data);
}

export async function importReport(id: string): Promise<ImportReportDetail | null> {
  await requireSession();
  if (!isImportReportId(id)) return null;
  const { data, error } = await client().rpc('waves_admin_import_report', { p_id: id.trim() });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_import_report failed: ${error.message}`);
  }
  return parseImportReportDetail(data);
}

export async function updateImportReport(id: string, status: string, note: string): Promise<void> {
  await requireSession();
  if (!isImportReportId(id)) throw new Error('That is not a report id.');
  const checked = validateTriage(status, note);
  const { error } = await client().rpc('waves_admin_import_report_update', {
    p_id: id.trim(),
    p_status: checked.status,
    p_note: checked.note,
  });
  if (error) throw new Error(`updating the report failed: ${error.message}`);
}

/** The edge function's admin actions. Throws with its message on a refusal. */
async function importReportEdge<T>(body: Record<string, unknown>): Promise<T> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
  const bearer = process.env.IMPORT_REPORT_ADMIN_SECRET || key;
  const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/import-report`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${bearer}`,
      apikey: key,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const payload = (await response.json().catch(() => null)) as
    (T & { code?: string; message?: string }) | null;
  if (!response.ok || !payload) {
    throw new Error(
      `import-report ${String(body.action)} failed: ${payload?.message ?? `HTTP ${response.status}`}`,
    );
  }
  return payload;
}

/** A presigned link to the file, valid for five minutes. Minted on each click. */
export async function importReportDownloadUrl(id: string): Promise<string> {
  await requireSession();
  if (!isImportReportId(id)) throw new Error('That is not a report id.');
  const { url } = await importReportEdge<{ url?: string }>({ action: 'download', id: id.trim() });
  if (!url || !/^https:\/\//.test(url)) throw new Error('The download link came back empty.');
  return url;
}

/**
 * Delete a report and its file now. The edge function removes the R2 object and
 * the row; if it cannot be reached the row is deleted here instead, which queues
 * the key for storage-sweep — so the file still goes, just on the next sweep.
 */
export async function deleteImportReport(id: string): Promise<'now' | 'queued'> {
  await requireSession();
  if (!isImportReportId(id)) throw new Error('That is not a report id.');
  try {
    await importReportEdge<{ deleted?: boolean }>({ action: 'delete', id: id.trim() });
    return 'now';
  } catch (edgeFailed) {
    console.error('import-report delete via edge failed, deleting the row:', edgeFailed);
    const { error } = await client().rpc('waves_admin_import_report_delete', { p_id: id.trim() });
    if (error) throw new Error(`deleting the report failed: ${error.message}`);
    return 'queued';
  }
}

export interface UsageScreenRow {
  screen: string;
  views: number;
  users: number;
}
export interface UsageFeatureRow {
  what: string;
  uses: number;
  users: number;
}
export interface UsagePathRow {
  from_screen: string;
  to_screen: string;
  moves: number;
  users: number;
}
export interface UsagePlatformRow {
  platform: string;
  views: number;
  feature_uses: number;
  users: number;
}
/** Screens by views and people, from `screen_viewed` (route templates only). */
export const usageScreens = (days = 30, includeTest = false) =>
  call<UsageScreenRow>('waves_admin_usage_screens', { p_days: days, p_include_test: includeTest });
/** Key actions by uses and people, from `feature_used`. */
export const usageFeatures = (days = 30, includeTest = false) =>
  call<UsageFeatureRow>('waves_admin_usage_features', {
    p_days: days,
    p_include_test: includeTest,
  });
/** Top screen-to-screen moves. */
export const usagePaths = (days = 30, includeTest = false) =>
  call<UsagePathRow>('waves_admin_usage_paths', { p_days: days, p_include_test: includeTest });
export const usageByPlatform = (days = 30, includeTest = false) =>
  call<UsagePlatformRow>('waves_admin_usage_by_platform', {
    p_days: days,
    p_include_test: includeTest,
  });

export interface UserUsage {
  screens: { screen: string; views: number }[];
  features: { what: string; uses: number }[];
}
/** One person's top screens and features; `null` when the function is not deployed. */
export async function userUsage(id: string, days = 30): Promise<UserUsage | null> {
  await requireSession();
  if (!UUID.test(id.trim())) return { screens: [], features: [] };
  const { data, error } = await client().rpc('waves_admin_user_usage', {
    p_user: id,
    p_days: days,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_user_usage failed: ${error.message}`);
  }
  return (data ?? { screens: [], features: [] }) as UserUsage;
}

/* ── Voice usage (20270402090000_admin_voice_usage) ──────────────────── */

export interface VoiceSummaryRow {
  clips: number | string;
  people: number | string;
  signed_in: number | string;
  errors: number | string;
  voice_expenses: number | string;
  new_expenses: number | string;
  fixes: number | string;
}
export interface VoiceDailyRow {
  day: string;
  clips: number | string;
  people: number | string;
  voice_expenses: number | string;
}
export interface VoiceEngineRow {
  engine: string;
  engine_class: string;
  clips: number | string;
  people: number | string;
  errors: number | string;
  median_ms: number | null;
  p90_ms: number | null;
}
export interface VoiceBreakdownRow {
  value: string;
  clips: number | string;
  people: number | string;
  errors: number | string;
}
export interface VoiceTopUserRow {
  profile_id: string;
  display_name: string | null;
  clips: number | string;
  voice_expenses: number | string;
  fixes: number | string;
  last_at: string;
}
export type VoiceDimension = 'platform' | 'error' | 'service' | 'make' | 'lang';
export interface VoiceErrorLangRow {
  error: string;
  lang: string;
  clips: number | string;
  people: number | string;
}

const voiceArgs = (days: number, includeTest: boolean) => ({
  p_days: days,
  p_include_test: includeTest,
});

/** Headline counts: clips, people, errors, voice and all new expenses, fixes. `null` when none. */
export async function voiceSummary(
  days = 30,
  includeTest = false,
): Promise<VoiceSummaryRow | null> {
  const rows = await call<VoiceSummaryRow>(
    'waves_admin_voice_summary',
    voiceArgs(days, includeTest),
  );
  return rows[0] ?? null;
}
/** Clips, people and voice expenses per UTC day, zeros filled in. */
export const voiceDaily = (days = 30, includeTest = false) =>
  call<VoiceDailyRow>('waves_admin_voice_daily', voiceArgs(days, includeTest));
/** Per engine: clips, people, errors, median and p90 time to the first word. */
export const voiceEngines = (days = 30, includeTest = false) =>
  call<VoiceEngineRow>('waves_admin_voice_engines', voiceArgs(days, includeTest));
/** Clips by platform, error, Android speech service or device make. */
export const voiceBreakdown = (dim: VoiceDimension, days = 30, includeTest = false, limit = 10) =>
  call<VoiceBreakdownRow>('waves_admin_voice_breakdown', {
    p_dim: dim,
    ...voiceArgs(days, includeTest),
    p_limit: limit,
  });
/** Failed clips by error and requested language (20270407090000_voice_clip_lang). */
export const voiceErrorLangs = (days = 30, includeTest = false, limit = 10) =>
  call<VoiceErrorLangRow>('waves_admin_voice_error_langs', {
    ...voiceArgs(days, includeTest),
    p_limit: limit,
  });
/** Signed-in people who use voice most; counts only, never what they said. */
export const voiceTopUsers = (days = 30, includeTest = false, limit = 20) =>
  call<VoiceTopUserRow>('waves_admin_voice_top_users', {
    ...voiceArgs(days, includeTest),
    p_limit: limit,
  });

/* ── Watch and widget usage (20270403090000_admin_watch_usage) ────────── */

export type CaptureSourceName = 'watch' | 'widget';
export interface SourceSummaryRow {
  signal_people: number | string;
  signal_people_all: number | string;
  signal_events: number | string;
  senders: number | string;
  senders_all: number | string;
  entries: number | string;
  voice_entries: number | string;
  made_expense: number | string;
}
export interface SourceDailyRow {
  day: string;
  signal_people: number | string;
  senders: number | string;
  entries: number | string;
  voice_entries: number | string;
}
export interface SourceBreakdownRow {
  value: string;
  signal_people: number | string;
  signal_events: number | string;
  senders: number | string;
  entries: number | string;
}
export type SourceDimension = 'platform' | 'version' | 'kind';

/** Headline watch or widget counts; `null` when the function is not deployed or returned none. */
export async function sourceSummary(
  source: CaptureSourceName,
  days = 30,
  includeTest = false,
): Promise<SourceSummaryRow | null> {
  const rows = await call<SourceSummaryRow>('waves_admin_source_summary', {
    p_source: source,
    ...voiceArgs(days, includeTest),
  });
  return rows[0] ?? null;
}
/** Per UTC day: signal people, people with an entry, entries, voice entries. */
export const sourceDaily = (source: CaptureSourceName, days = 30, includeTest = false) =>
  call<SourceDailyRow>('waves_admin_source_daily', {
    p_source: source,
    ...voiceArgs(days, includeTest),
  });
/** People and entries by platform, app version or (widget taps) kind. */
export const sourceBreakdown = (
  source: CaptureSourceName,
  dim: SourceDimension,
  days = 30,
  includeTest = false,
  limit = 10,
) =>
  call<SourceBreakdownRow>('waves_admin_source_breakdown', {
    p_source: source,
    p_dim: dim,
    ...voiceArgs(days, includeTest),
    p_limit: limit,
  });

export interface UserVoice {
  clips: number;
  voice_expenses: number;
  fixes: number;
  last_at: string | null;
}
const NO_VOICE: UserVoice = { clips: 0, voice_expenses: 0, fixes: 0, last_at: null };
/** One person's voice use; `null` when the function is not deployed. */
export async function userVoice(id: string, days = 30): Promise<UserVoice | null> {
  await requireSession();
  if (!UUID.test(id.trim())) return NO_VOICE;
  const { data, error } = await client().rpc('waves_admin_user_voice', {
    p_user: id,
    p_days: days,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_user_voice failed: ${error.message}`);
  }
  return (data ?? NO_VOICE) as UserVoice;
}

/* ── Notifications (20270404090000_admin_notifications_usage) ─────────── */

export interface NotifSummaryRow {
  people_on: number | string;
  active_people: number | string;
  active_people_on: number | string;
  created: number | string;
  delivered: number | string;
  failed_with_token: number | string;
  no_token: number | string;
  suppressed: number | string;
  not_sent: number | string;
  emails_sent: number | string;
}
export interface NotifDailyRow {
  day: string;
  created: number | string;
  delivered: number | string;
  failed_with_token: number | string;
  no_token: number | string;
}
export interface NotifKindRow {
  kind: string;
  created: number | string;
  people: number | string;
  delivered: number | string;
  failed_with_token: number | string;
  no_token: number | string;
  suppressed: number | string;
  emails_sent: number | string;
}
export interface NotifDeviceRow {
  value: string;
  devices: number | string;
  people: number | string;
}
export type NotifDeviceDimension = 'platform' | 'model' | 'app_version';

const notifArgs = (days: number, includeTest: boolean) => ({
  p_days: days,
  p_include_test: includeTest,
});

/** Headline counts: people with notifications on, and what happened to each push. */
export async function notifSummary(
  days = 30,
  includeTest = false,
): Promise<NotifSummaryRow | null> {
  const rows = await call<NotifSummaryRow>(
    'waves_admin_notif_summary',
    notifArgs(days, includeTest),
  );
  return rows[0] ?? null;
}
/** Delivered, failed with a token and no token per UTC day, zeros filled in. */
export const notifDaily = (days = 30, includeTest = false) =>
  call<NotifDailyRow>('waves_admin_notif_daily', notifArgs(days, includeTest));
/** The same split per notification kind. */
export const notifByKind = (days = 30, includeTest = false) =>
  call<NotifKindRow>('waves_admin_notif_by_kind', notifArgs(days, includeTest));
/** Live tokens now by platform, device model (no owner names) or app version. */
export const notifDevices = (dim: NotifDeviceDimension, includeTest = false, limit = 15) =>
  call<NotifDeviceRow>('waves_admin_notif_devices', {
    p_dim: dim,
    p_include_test: includeTest,
    p_limit: limit,
  });

export interface UserNotif {
  devices: { platform: string; model: string; last_seen_at: string }[];
  created: number;
  delivered: number;
  failed_with_token: number;
  no_token: number;
  last_delivered_at: string | null;
}
const NO_NOTIF: UserNotif = {
  devices: [],
  created: 0,
  delivered: 0,
  failed_with_token: 0,
  no_token: 0,
  last_delivered_at: null,
};
/** One person's devices with a live token and their pushes; `null` when not deployed. */
export async function userNotif(id: string, days = 30): Promise<UserNotif | null> {
  await requireSession();
  if (!UUID.test(id.trim())) return NO_NOTIF;
  const { data, error } = await client().rpc('waves_admin_user_notif', {
    p_user: id,
    p_days: days,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_user_notif failed: ${error.message}`);
  }
  return (data ?? NO_NOTIF) as UserNotif;
}

/* ── Sign-in methods (20270406090000_admin_sign_in_methods) ───────────── */

export interface SignInProviderRow {
  provider: string;
  users: number;
  new_users: number;
  active_7d: number;
  active_30d: number;
  share: number | string;
}
export interface SignInMethods {
  /** People with at least one sign-in method. */
  total: number;
  /** People with more than one provider linked. */
  multi: number;
  providers: SignInProviderRow[];
  /** New identities per week (Monday, UTC) and provider; weeks with none are absent. */
  weekly: { week: string; provider: string; users: number }[];
}
/** Who signs in how, from auth.identities; `null` when the function is not deployed. */
export async function signInMethods(days = 30, includeTest = false): Promise<SignInMethods | null> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_sign_in_methods', {
    p_days: days,
    p_include_test: includeTest,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_sign_in_methods failed: ${error.message}`);
  }
  return data as SignInMethods;
}

/* ── Usage & sync (20270412090000_admin_usage_sync) ───────────────────── */

export interface Counted {
  value: string;
  devices: number;
  people: number;
}
/** Aggregates only: counts, buckets and words, never a person, space or device. */
export interface UsageSync {
  users: {
    total: number;
    new_7d: number;
    new_30d: number;
    active_7d: number;
    active_30d: number;
    signups_daily: { day: string; count: number }[];
    by_platform: Counted[];
    by_version: (Counted & { below_minimum: boolean })[];
    devices_per_user: { bucket: string; people: number }[];
    min_version: {
      platform: string;
      latest: string;
      minimum: string;
      active_people: number;
      people_below_minimum: number;
    }[];
  };
  spaces: {
    created_daily: { day: string; group: number; family: number; company: number }[];
    created_total: { group: number; family: number; company: number };
    active_30d: number;
    members_distribution: { bucket: string; spaces: number }[];
  };
  sync: {
    pushes_daily: { day: string; pushes: number; people: number }[];
    refusals: { code: string; count: number }[];
  };
  mailbox: {
    devices_registered: number;
    people_with_device: number;
    sent_daily: { day: string; sent: number }[];
    sent: number;
    pending: number;
    pending_bytes: number;
    oldest_pending_days: number | null;
  };
}
/** Usage and sync counts; `null` when the function is not deployed. */
export async function usageSync(days = 30, includeTest = false): Promise<UsageSync | null> {
  await requireSession();
  const { data, error } = await client().rpc('waves_admin_usage_sync', {
    p_days: days,
    p_include_test: includeTest,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return null;
    throw new Error(`waves_admin_usage_sync failed: ${error.message}`);
  }
  return data as UsageSync;
}

/* ── Feedback board (website /feedback, /roadmap, /changelog) ────────────── */

export const BOARD_STATUSES = [
  'under_review',
  'planned',
  'in_progress',
  'shipped',
  'closed',
] as const;

export interface BoardPost {
  id: string;
  title: string;
  body: string;
  category: string;
  status: string;
  vote_count: number;
  comment_count: number;
  created_at: string;
  author: string;
}

export interface BoardChangelogEntry {
  id: string;
  title: string;
  body: string;
  published_at: string;
  posts: { id: string; title: string }[];
}

export async function boardPosts(): Promise<BoardPost[]> {
  await requireSession();
  const { data, error } = await client().rpc('waves_feedback_list', {
    p_sort: 'new',
    p_limit: 50,
  });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return [];
    throw new Error(`waves_feedback_list failed: ${error.message}`);
  }
  return ((data as { items?: BoardPost[] } | null)?.items ?? []) as BoardPost[];
}

export async function boardChangelog(): Promise<BoardChangelogEntry[]> {
  await requireSession();
  const { data, error } = await client().rpc('waves_changelog_list', { p_limit: 50 });
  if (error) {
    if (isMissing(error.code, FUNCTION_MISSING)) return [];
    throw new Error(`waves_changelog_list failed: ${error.message}`);
  }
  return ((data as { items?: BoardChangelogEntry[] } | null)?.items ?? []) as BoardChangelogEntry[];
}

export async function setBoardPostStatus(id: string, status: string): Promise<void> {
  await requireSession();
  if (!UUID.test(id.trim())) throw new Error('That is not a post id.');
  if (!(BOARD_STATUSES as readonly string[]).includes(status)) throw new Error('Unknown status.');
  const { error } = await client().rpc('waves_admin_feedback_set_status', {
    p_id: id.trim(),
    p_status: status,
  });
  if (error) throw new Error(`changing the status failed: ${error.message}`);
}

/** Removes a post, with its votes and comments. */
export async function deleteBoardPost(id: string): Promise<void> {
  await requireSession();
  if (!UUID.test(id.trim())) throw new Error('That is not a post id.');
  const { error } = await client().rpc('waves_admin_feedback_delete', { p_id: id.trim() });
  if (error) throw new Error(`deleting the post failed: ${error.message}`);
}

/** Creates a changelog entry. `postIds` are the feedback posts it shipped (optional). */
export async function saveChangelogEntry(input: {
  title: string;
  body: string;
  publishedAt: string;
  postIds: string[];
}): Promise<void> {
  await requireSession();
  const title = input.title.trim();
  if (!title || title.length > 160) throw new Error('A title of 1–160 characters is needed.');
  if (input.body.length > 20000)
    throw new Error('The text is too long (20,000 characters at most).');
  const ids = input.postIds.map((id) => id.trim()).filter(Boolean);
  if (ids.some((id) => !UUID.test(id))) throw new Error('A linked post id is not valid.');
  const when = input.publishedAt ? new Date(input.publishedAt) : null;
  if (when && Number.isNaN(when.getTime())) throw new Error('That date is not valid.');
  const { error } = await client().rpc('waves_admin_changelog_put', {
    p_id: null,
    p_title: title,
    p_body: input.body,
    p_published_at: when ? when.toISOString() : null,
    p_post_ids: ids,
  });
  if (error) throw new Error(`saving the entry failed: ${error.message}`);
}

export async function deleteChangelogEntry(id: string): Promise<void> {
  await requireSession();
  if (!UUID.test(id.trim())) throw new Error('That is not an entry id.');
  const { error } = await client().rpc('waves_admin_changelog_delete', { p_id: id.trim() });
  if (error) throw new Error(`deleting the entry failed: ${error.message}`);
}
