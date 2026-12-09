/**
 * Ask Waves routing: phone first, AI last.
 *
 * Every question is read here first, with no network: a chip carries its
 * request directly, typed text goes through the same on-device readers voice
 * uses (`parseSpendQuery`, `detectBalanceQuery`, `detectOwedDirection`). Only
 * what none of them understands is a "no match", and only then does the plan
 * matter: Pro asks the model, free gets the nearest free chips and the upsell.
 *
 * Pure: no React Native, no clock, no storage. The caller passes `today`.
 */

import { parseSpendQuery, withPeriod, type SpendPeriodKey, type SpendQuery } from '@waves/core';

import { detectBalanceQuery, detectOwedDirection } from '@/lib/voiceExpense';

import type { AskChipSpec, AskIntent, AskRequest } from './types';

export type AskRoute =
  | { source: 'phone'; request: AskRequest; intent: AskIntent }
  /** A Pro intent asked on the free plan: shown the upsell, never answered. */
  | { source: 'pro_prompt'; intent: AskIntent }
  /** Nothing on the phone understood it, and this is Pro: ask the model. */
  | { source: 'ai' }
  /** Nothing on the phone understood it, on the free plan. */
  | { source: 'no_match' };

const UPCOMING = /\b(?:upcoming|dues?|due soon|coming up|next bills?|bills? due|to pay)\b/iu;
const LIST =
  /\b(?:show (?:me )?(?:all|every)|list (?:all |my )?(?:expenses|spends?)|all (?:my )?expenses)\b/iu;
const WHERE =
  /\bwhere\b.*\b(?:money|spend|spent|spending|go|gone|went)\b|\bbreak ?down\b|\bby categor(?:y|ies)\b|\bwhich categor(?:y|ies)\b|\bspending split\b/iu;
const VERSUS = /\b(?:vs|versus|compared? (?:to|with)?|against)\b/iu;

/** A query for the default period, built without parsing words. */
export function baseQuery(today: string, periodKey: SpendPeriodKey = 'thisMonth'): SpendQuery {
  return withPeriod(
    { metric: 'sum', period: { from: today, to: today }, periodKey: 'today', assumedPeriod: false },
    periodKey,
    today,
  );
}

/** The period (and group/person) a question names, with "spent" lent so the parser reads it. */
function framed(text: string, today: string): SpendQuery {
  const stripped = text
    .replace(WHERE, ' ')
    .replace(LIST, ' ')
    .replace(/\b(?:my|did|does|the|money|what|is|are)\b/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const parsed = parseSpendQuery(`spent ${stripped}`, today);
  if (!parsed) return baseQuery(today);
  return {
    metric: 'sum',
    period: parsed.period,
    periodKey: parsed.periodKey,
    assumedPeriod: parsed.assumedPeriod,
    ...(parsed.group ? { group: parsed.group } : {}),
    ...(parsed.person ? { person: parsed.person } : {}),
    ...(parsed.category ? { category: parsed.category } : {}),
  };
}

/** A known group named in the text, longest name first, whole words, any case. */
export function findGroupName(text: string, groupNames: readonly string[]): string | null {
  const hay = ` ${text.toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')} `;
  const names = [...groupNames]
    .map((n) => n.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const name of names) {
    const needle = name
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim();
    if (needle && hay.includes(` ${needle} `)) return name;
  }
  return null;
}

/** The intent a request answers, for logging and for choosing the card. */
export function intentOf(request: AskRequest): AskIntent {
  switch (request.kind) {
    case 'where':
      return 'where';
    case 'list':
      return 'list';
    case 'owed':
      return request.direction === 'owed'
        ? 'whoOwesMe'
        : request.direction === 'owe'
          ? 'whoIOwe'
          : 'balances';
    case 'person':
      return 'doIOwe';
    case 'groupBalance':
      return 'groupBalance';
    case 'upcoming':
      return 'upcoming';
    case 'addExpense':
      return 'addExpense';
    case 'spend': {
      const q = request.query;
      if (q.metric === 'budgetLeft') return 'budgetLeft';
      if (q.metric === 'max') return 'biggest';
      if (q.metric === 'count') return 'count';
      if (q.group) return 'groupSpend';
      if (q.person) return 'withPerson';
      if (q.merchant) return 'merchant';
      if (q.category) return 'category';
      if (q.periodKey === 'today' || q.periodKey === 'yesterday') return 'day';
      return 'total';
    }
  }
}

/**
 * What the phone makes of typed text: a request it can answer, `'compare'` for
 * a two-period question (Pro), or null when nothing here understands it.
 */
export function readQuestion(
  text: string,
  today: string,
  groupNames: readonly string[] = [],
): AskRequest | 'compare' | null {
  const said = text.trim();
  if (!said) return null;

  // Balances first: "who owes me" has no spend word and must never read as a total.
  const direction = detectOwedDirection(said);
  if (direction) return { kind: 'owed', direction };
  const balance = detectBalanceQuery(said);
  if (balance?.kind === 'person') {
    const group = findGroupName(balance.who, groupNames);
    return group ? { kind: 'groupBalance', group } : { kind: 'person', who: balance.who };
  }
  if (balance?.kind === 'balance') {
    const group = findGroupName(said, groupNames);
    return group ? { kind: 'groupBalance', group } : { kind: 'owed', direction: 'all' };
  }

  if (UPCOMING.test(said) && !/\bbudget\b/iu.test(said)) return { kind: 'upcoming' };

  const query = parseSpendQuery(said, today);
  if (query?.compare) return 'compare';
  if (!query && VERSUS.test(said) && parseSpendQuery(`spent ${said}`, today)?.compare) {
    return 'compare';
  }
  if (LIST.test(said)) return { kind: 'list', query: query ?? framed(said, today) };
  if (WHERE.test(said)) {
    const { category: _category, ...where } = framed(said, today);
    return { kind: 'where', query: where };
  }
  return query ? { kind: 'spend', query } : null;
}

/** Phone first; the plan only decides what happens when the phone has no answer. */
export function routeAsk(
  text: string,
  ctx: { today: string; isPro: boolean; groupNames?: readonly string[] },
): AskRoute {
  const read = readQuestion(text, ctx.today, ctx.groupNames);
  if (read === 'compare')
    return ctx.isPro ? { source: 'ai' } : { source: 'pro_prompt', intent: 'compare' };
  if (read) return { source: 'phone', request: read, intent: intentOf(read) };
  return ctx.isPro ? { source: 'ai' } : { source: 'no_match' };
}

const WORDS: Readonly<Record<string, readonly string[]>> = {
  month: ['spend', 'spent', 'spending', 'total', 'month', 'much', 'expenses', 'cost'],
  where: ['where', 'category', 'categories', 'breakdown', 'went', 'go', 'gone', 'split'],
  owed: ['owe', 'owes', 'owed', 'lent', 'borrowed', 'friends', 'back', 'balance'],
  dues: [
    'due',
    'dues',
    'bill',
    'bills',
    'upcoming',
    'rent',
    'subscription',
    'subscriptions',
    'pay',
  ],
  budget: ['budget', 'left', 'limit', 'save', 'saving', 'savings'],
  biggest: ['biggest', 'largest', 'expensive', 'big', 'most', 'top'],
  today: ['today', 'yesterday', 'day', 'daily'],
};

/**
 * The two free chips closest to a question the phone could not answer: the
 * ones sharing the most words with it, in catalog order on a tie.
 */
export function nearestChips(
  text: string,
  catalog: readonly AskChipSpec[],
  count = 2,
): AskChipSpec[] {
  const words = new Set(
    text
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter(Boolean),
  );
  return catalog
    .map((chip, index) => ({
      chip,
      index,
      score: (WORDS[chip.id] ?? []).filter((w) => words.has(w)).length,
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, count)
    .map((entry) => entry.chip);
}
