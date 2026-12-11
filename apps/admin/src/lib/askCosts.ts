/**
 * Pure folds over the Ask usage and cost RPCs (`waves_admin_ask_costs`,
 * `waves_admin_ask_top_users`). Postgres bigints arrive as strings and a day
 * with no rows of a kind may omit it, so everything is read through `count`.
 */

import { isCurrencyCode, minorUnitExponent } from '@waves/core';

/** Every source an Ask exchange can be logged with. */
export const ASK_COST_SOURCES = [
  'chip',
  'phone',
  'action',
  'export',
  'ai',
  'no_match',
  'pro_prompt',
] as const;
export type AskCostSource = (typeof ASK_COST_SOURCES)[number];

/** Sources answered on the phone, at no model cost. */
export const PHONE_SOURCES: readonly AskCostSource[] = ['chip', 'phone', 'action', 'export'];

type Num = number | string | null | undefined;

/** One UTC day of `waves_admin_ask_costs`. */
export interface AskCostDay {
  day: string;
  questions: Num;
  /** Counts per source, as one object. Some builds return them as columns instead. */
  by_source?: Partial<Record<AskCostSource, Num>> | null;
  ai_calls: Num;
  input_tokens: Num;
  output_tokens: Num;
  cost_minor: Num;
  /** The currency `cost_minor` is in; USD when the RPC does not say. */
  cost_currency?: string | null;
  credits_spent: Num;
  users: Num;
  [column: string]: unknown;
}

/** One person of `waves_admin_ask_top_users`. */
export interface AskTopUser {
  profile_id: string;
  /** profiles.display_name (20270328090000); null for a person with no profile row. */
  display_name: string | null;
  questions: Num;
  ai_calls: Num;
  cost_minor: Num;
  credits_spent: Num;
  last_at: string | null;
}

export const count = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** A day's count for one source, from `by_source` or a column of the same name. */
export function sourceCount(row: AskCostDay, source: AskCostSource): number {
  const nested = row.by_source?.[source];
  if (nested !== undefined && nested !== null) return count(nested);
  return count(row[source]);
}

export interface AskCostTotals {
  questions: number;
  bySource: Record<AskCostSource, number>;
  phone: number;
  aiCalls: number;
  inputTokens: number;
  outputTokens: number;
  costMinor: number;
  creditsSpent: number;
  /** Sum of each day's distinct users: a person active on 3 days counts 3 times. */
  userDays: number;
  currency: string;
}

export function askCostTotals(rows: readonly AskCostDay[]): AskCostTotals {
  const bySource = Object.fromEntries(ASK_COST_SOURCES.map((s) => [s, 0])) as Record<
    AskCostSource,
    number
  >;
  const t: AskCostTotals = {
    questions: 0,
    bySource,
    phone: 0,
    aiCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    costMinor: 0,
    creditsSpent: 0,
    userDays: 0,
    currency: 'USD',
  };
  for (const row of rows) {
    t.questions += count(row.questions);
    for (const s of ASK_COST_SOURCES) bySource[s] += sourceCount(row, s);
    t.aiCalls += count(row.ai_calls);
    t.inputTokens += count(row.input_tokens);
    t.outputTokens += count(row.output_tokens);
    t.costMinor += count(row.cost_minor);
    t.creditsSpent += count(row.credits_spent);
    t.userDays += count(row.users);
    if (row.cost_currency) t.currency = row.cost_currency;
  }
  t.phone = PHONE_SOURCES.reduce((sum, s) => sum + bySource[s], 0);
  return t;
}

/** `n / of`, or null when there is nothing to divide by. */
export const ratio = (n: number, of: number): number | null => (of > 0 ? n / of : null);

/**
 * Distinct people who asked in the period. Exact when the top-users list came
 * back shorter than the limit asked for (it is then everyone); otherwise the
 * list is a floor and the sum of daily users the best figure there is.
 */
export function activeUsers(
  top: readonly AskTopUser[],
  limit: number,
  totals: Pick<AskCostTotals, 'userDays'>,
): { n: number; exact: boolean } {
  if (top.length < limit) return { n: top.length, exact: true };
  return { n: Math.max(top.length, totals.userDays), exact: false };
}

export interface AskCostPoint {
  day: string;
  costMinor: number;
  /** Share of the day's questions answered by the model, 0..1; null on a quiet day. */
  aiShare: number | null;
  questions: number;
}

/** One point per day of the window, oldest first, zero-filled so gaps read as zero. */
export function askCostSeries(
  rows: readonly AskCostDay[],
  days: number,
  today: string,
): AskCostPoint[] {
  const byDay = new Map(rows.map((r) => [r.day.slice(0, 10), r]));
  const end = Date.parse(`${today}T00:00:00Z`);
  const out: AskCostPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    const row = byDay.get(day);
    const questions = row ? count(row.questions) : 0;
    const ai = row ? sourceCount(row, 'ai') || count(row.ai_calls) : 0;
    out.push({
      day,
      costMinor: row ? count(row.cost_minor) : 0,
      aiShare: ratio(ai, questions),
      questions,
    });
  }
  return out;
}

export interface TopUserRow {
  profileId: string;
  name: string | null;
  questions: number;
  aiCalls: number;
  aiShare: number | null;
  costMinor: number;
  creditsSpent: number;
  lastAt: string | null;
}

/** Top users with numbers read, most costly first. */
export function topUserRows(rows: readonly AskTopUser[]): TopUserRow[] {
  return rows
    .map((r) => {
      const questions = count(r.questions);
      const aiCalls = count(r.ai_calls);
      return {
        profileId: r.profile_id,
        name: r.display_name?.trim() || null,
        questions,
        aiCalls,
        aiShare: ratio(aiCalls, questions),
        costMinor: count(r.cost_minor),
        creditsSpent: count(r.credits_spent),
        lastAt: r.last_at,
      };
    })
    .sort((a, b) => b.costMinor - a.costMinor || b.questions - a.questions);
}

/**
 * Rewarded ads finished for Ask: placements named for it (`ask`, `ask_rewarded`,
 * `credit_ask`...). Null when no placement mentions Ask, so the tile can say
 * "not tracked" instead of a misleading zero.
 */
export function askAdsWatched(
  rows: readonly { placement: string; completed: number | string }[],
): number | null {
  const mine = rows.filter((r) => /(?:^|_)ask(?:_|$)/u.test(r.placement));
  return mine.length === 0 ? null : mine.reduce((sum, r) => sum + count(r.completed), 0);
}

/** The currency's minor-unit exponent (JPY 0, KWD 3), 2 for a code core does not know. */
export function exponentOf(currency: string): number {
  return isCurrencyCode(currency) ? minorUnitExponent(currency) : 2;
}

/** Minor units to a major-unit number, for charts. */
export const toMajor = (minor: number, currency: string): number =>
  minor / 10 ** exponentOf(currency);

/**
 * A cost for a tile or table. Model costs are often a fraction of a cent per
 * call, so a small amount keeps two more places than the currency has rather
 * than rounding every answer to zero.
 */
export function formatCost(minor: number, currency: string): string {
  const exp = exponentOf(currency);
  const major = minor / 10 ** exp;
  const places = major !== 0 && Math.abs(major) < 1 ? exp + 2 : exp;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: exp,
      maximumFractionDigits: places,
    }).format(major);
  } catch {
    return `${major.toFixed(places)} ${currency}`;
  }
}
