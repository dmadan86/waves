/**
 * Which questions that went to the model could have been answered on the phone.
 *
 * Every AI answer costs real money (the model) or the user's credits. A question
 * the phone already has the data for ("when is my car insurance due", "my EMIs")
 * should never reach the model, so this reads the AI rows of the Ask log the way
 * the phone's own readers would and says which reader could have taken each one.
 *
 * Two kinds of reader:
 *   - `parseSpendQuery` from `@waves/core`, the same parser the phone runs for
 *     spend totals, categories, biggest, counts and two-period comparisons.
 *     (Balance readers live in the mobile app, not core, so balances are read
 *     here by keyword instead.)
 *   - Keyword classes for the record readers Ask v2 adds on the phone: dates and
 *     renewals, loans, subscriptions, kids, export, upcoming bills, balances.
 *
 * The log is masked on the phone before it is sent: amounts read `[amount]`,
 * names `[person]`, groups `[group]`, shops `[merchant]`. The readers here work on
 * that masked text, which is fine: none of them needs the real value to decide.
 *
 * Pure: no clock (the caller passes `today`), no I/O.
 */

import { parseSpendQuery } from '@waves/core';

export const LOCAL_CLASSES = [
  'export',
  'kids',
  'loans',
  'subscriptions',
  'dates',
  'upcoming',
  'balances',
  'spend',
] as const;
export type LocalClass = (typeof LOCAL_CLASSES)[number];

export const LOCAL_CLASS_LABEL: Record<LocalClass, string> = {
  export: 'Export',
  kids: 'Kids',
  loans: 'Loans and EMIs',
  subscriptions: 'Subscriptions',
  dates: 'Dates and renewals',
  upcoming: 'Upcoming bills',
  balances: 'Balances',
  spend: 'Spend totals',
};

/**
 * Keyword classes, checked in `LOCAL_CLASSES` order so the narrowest wins:
 * "subscription renewal" is a subscription, "school fees due" is kids.
 */
const KEYWORDS: Record<Exclude<LocalClass, 'spend'>, RegExp> = {
  export:
    /\b(?:export|download|csv|excel|xlsx|spreadsheet|pdf)\b|\bsend (?:me )?(?:a |my )?(?:report|statement)\b/iu,
  kids: /\b(?:kids?|child(?:ren)?|son|daughter|school|tuition|term fees?|school fees?|creche|daycare)\b/iu,
  loans:
    /\b(?:loans?|emis?|mortgage|principal|outstanding|interest rate|repayments?|borrowed from (?:the )?bank)\b/iu,
  subscriptions:
    /\b(?:subscriptions?|subscribed|recurring|netflix|spotify|prime video|hotstar|youtube premium|apple music|icloud|memberships?)\b/iu,
  dates:
    /\b(?:renewals?|renew|insurance|policy|puc|pollution|service (?:due|date)|next service|expir(?:y|es|ed|ing)|licen[cs]e|passport|registration|fitness certificate|fc|birthdays?|anniversar(?:y|ies)|important dates?|deadline)\b/iu,
  upcoming:
    /\b(?:upcoming|due soon|bills? due|next bills?|coming up|dues|due (?:this|next) (?:week|month))\b/iu,
  balances: /\b(?:owes?|owed|owing|lent|borrowed|balances?|settle(?:d| up)?|pay (?:me )?back)\b/iu,
};

/** The phone reader that could have answered `question`, or null if none would. */
export function classifyLocalizable(question: string, today: string): LocalClass | null {
  const text = question.trim();
  if (!text) return null;
  for (const cls of LOCAL_CLASSES) {
    if (cls === 'spend') {
      // The masked placeholders are not words the parser knows; drop the brackets
      // so "[merchant]" reads as a plain word rather than punctuation.
      const plain = text.replace(/\[(\w+)\]/gu, '$1');
      if (parseSpendQuery(plain, today)) return 'spend';
      continue;
    }
    if (KEYWORDS[cls].test(text)) return cls;
  }
  return null;
}

/**
 * The cache key for a question: lowercase, every run of digits one `#`, spacing
 * collapsed, trailing punctuation dropped. "How much on Food in 2026?" and
 * "how much on food in 2025" are the same question to a cache.
 */
export function normalizeQuestion(question: string): string {
  return question
    .toLocaleLowerCase()
    .replace(/\p{N}+(?:[.,]\p{N}+)*/gu, '#')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[\s?!.]+$/u, '')
    .trim();
}

/** One AI row of the Ask log, as much of it as the classifier needs. */
export interface AiQuestion {
  question: string | null;
  created_at: string;
  /** Set once the ask v2 migration logs the model's cost per row. */
  cost_minor?: number | string | null;
}

/** A row's logged cost, or the fallback with `estimated` set when it has none. */
const minorOf = (row: AiQuestion, fallback: number): { cost: number; estimated: boolean } => {
  const n = Number(row.cost_minor);
  return row.cost_minor !== null && row.cost_minor !== undefined && Number.isFinite(n)
    ? { cost: n, estimated: false }
    : { cost: fallback, estimated: true };
};

export interface LocalizableSummary {
  /** AI rows read (with a question). */
  total: number;
  /** Rows a phone reader could have taken. */
  matched: number;
  /** Their cost, in the cost currency's minor units. */
  costMinor: number;
  /** Matched rows with no logged cost, priced at the fallback instead. */
  estimated: number;
  byClass: { cls: LocalClass; label: string; n: number; costMinor: number; estimated: number }[];
  /** The newest matching rows, newest first. `estimated`: priced at the fallback. */
  recent: {
    question: string;
    cls: LocalClass;
    label: string;
    costMinor: number;
    estimated: boolean;
    at: string;
  }[];
}

/**
 * Classify every AI row. `fallbackCostMinor` stands in for rows that carry no
 * cost of their own (logged before the cost column existed): the period's
 * average cost per AI call.
 */
export function summarizeLocalizable(
  rows: readonly AiQuestion[],
  today: string,
  fallbackCostMinor = 0,
  recentLimit = 50,
): LocalizableSummary {
  const tally = new Map<LocalClass, { n: number; costMinor: number; estimated: number }>();
  const recent: LocalizableSummary['recent'] = [];
  let total = 0;
  let matched = 0;
  let costMinor = 0;
  let estimated = 0;
  const newestFirst = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const row of newestFirst) {
    if (!row.question?.trim()) continue;
    total += 1;
    const cls = classifyLocalizable(row.question, today);
    if (!cls) continue;
    const { cost, estimated: guessed } = minorOf(row, fallbackCostMinor);
    matched += 1;
    costMinor += cost;
    if (guessed) estimated += 1;
    const t = tally.get(cls) ?? { n: 0, costMinor: 0, estimated: 0 };
    t.n += 1;
    t.costMinor += cost;
    if (guessed) t.estimated += 1;
    tally.set(cls, t);
    if (recent.length < recentLimit)
      recent.push({
        question: row.question,
        cls,
        label: LOCAL_CLASS_LABEL[cls],
        costMinor: cost,
        estimated: guessed,
        at: row.created_at,
      });
  }
  const byClass = LOCAL_CLASSES.filter((cls) => tally.has(cls))
    .map((cls) => ({ cls, label: LOCAL_CLASS_LABEL[cls], ...tally.get(cls)! }))
    .sort((a, b) => b.n - a.n || LOCAL_CLASSES.indexOf(a.cls) - LOCAL_CLASSES.indexOf(b.cls));
  return { total, matched, costMinor, estimated, byClass, recent };
}

export interface RepeatedQuestion {
  /** The normalized text (the cache key). */
  key: string;
  /** The newest original wording, for reading. */
  example: string;
  n: number;
  costMinor: number;
  /** Rows in the group with no logged cost, priced at the fallback. */
  estimated: number;
  lastAt: string;
  cls: LocalClass | null;
}

/**
 * AI questions grouped by `normalizeQuestion`, most asked first: the answers a
 * cache would have served after the first time. Only groups asked at least
 * `minTimes` times.
 */
export function repeatedQuestions(
  rows: readonly AiQuestion[],
  today: string,
  fallbackCostMinor = 0,
  { minTimes = 2, limit = 25 }: { minTimes?: number; limit?: number } = {},
): RepeatedQuestion[] {
  const groups = new Map<string, RepeatedQuestion>();
  for (const row of rows) {
    if (!row.question?.trim()) continue;
    const key = normalizeQuestion(row.question);
    if (!key) continue;
    const { cost, estimated: guessed } = minorOf(row, fallbackCostMinor);
    const g = groups.get(key);
    if (!g) {
      groups.set(key, {
        key,
        example: row.question.trim(),
        n: 1,
        costMinor: cost,
        estimated: guessed ? 1 : 0,
        lastAt: row.created_at,
        cls: classifyLocalizable(row.question, today),
      });
      continue;
    }
    g.n += 1;
    g.costMinor += cost;
    if (guessed) g.estimated += 1;
    if (row.created_at > g.lastAt) {
      g.lastAt = row.created_at;
      g.example = row.question.trim();
    }
  }
  return [...groups.values()]
    .filter((g) => g.n >= minTimes)
    .sort((a, b) => b.n - a.n || b.costMinor - a.costMinor || a.key.localeCompare(b.key))
    .slice(0, limit);
}

/** A period's cost scaled to 30 days: what a month of the same traffic would cost. */
export function monthlyEstimate(costMinor: number, days: number): number {
  if (!(days > 0)) return 0;
  return Math.round((costMinor * 30) / days);
}

/**
 * How much to scale a sample's saving up to the whole period: AI questions in
 * the period over AI questions read (questions over questions, not model calls,
 * since one question can make several calls). 1 when the page held every row.
 */
export function savingScale({
  read,
  returned,
  total,
}: {
  /** AI rows read that had a question. */
  read: number;
  /** Rows the RPC returned (one page). */
  returned: number;
  /** AI rows in the period, by the RPC's count. */
  total: number;
}): number {
  return read > 0 && total > returned ? total / read : 1;
}
