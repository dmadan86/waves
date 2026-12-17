/**
 * Ask Waves routing: phone first, AI last.
 *
 * Every question is read here first, with no network: a chip carries its
 * request directly, typed text goes through the same on-device readers voice
 * uses (`parseSpendQuery`, `detectBalanceQuery`, `detectOwedDirection`) and the
 * record readers (vehicles, licence, loans, subscriptions, dates, kids). What
 * the phone answers is free on every plan. Only what none of them understands
 * goes to the model, on every plan: the server charges it (the Pro allowance,
 * else credits) and says so when there is nothing left to pay with.
 * A command ("create group Goa trip with Ravi", "lunch 500") is read the same
 * way, by the voice screen's readers, once no question reader took the text.
 *
 * Pure: no React Native, no clock, no storage. The caller passes `today`.
 */

import {
  detectPersonalRecord,
  isQuestionPhrase,
  parseSpendQuery,
  spokenCurrencyOf,
  withPeriod,
  type SpendPeriodKey,
  type SpendQuery,
} from '@waves/core';

import {
  detectAddMember,
  detectBalanceQuery,
  detectCreateGroup,
  detectMoneyIntent,
  detectOwedDirection,
  detectRelativeGroup,
  parseVoiceExpenses,
  toVoiceMinorUnits,
} from '@/lib/voiceExpense';

import { readExport } from './exportAsk';
import { readRecordQuestion } from './records';
import type { AskAction, AskChipSpec, AskExportAsk, AskIntent, AskRequest } from './types';

export type AskRoute =
  | { source: 'phone'; request: AskRequest; intent: AskIntent }
  /** A command, read on the phone on any plan: answered with a way to review it, never written. */
  | { source: 'action'; action: AskAction; intent: AskIntent }
  /** "Give me this in Excel": a file made on the phone, any plan (the export gate applies). */
  | { source: 'export'; ask: AskExportAsk; intent: 'export' }
  /** Nothing on the phone understood it: ask the model, on any plan. */
  | { source: 'ai' };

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
    case 'renewals':
    case 'licence':
    case 'loans':
    case 'subscriptions':
    case 'dates':
    case 'kids':
      return request.kind;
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

  // Vehicles, licence, loans, subscriptions, dates, kids: before dues, so
  // "when is my car insurance due" is the car's renewal, not the bills list.
  const record = readRecordQuestion(said);
  if (record) return record;

  // "electricity 2400 due on the 10th" is a bill to add, not a question about dues.
  if (
    UPCOMING.test(said) &&
    !/\bbudget\b/iu.test(said) &&
    (isQuestionPhrase(said) || !detectPersonalRecord(said, today))
  )
    return { kind: 'upcoming' };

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
  if (query) return { kind: 'spend', query };
  return null;
}

/**
 * A bare category typed alone ("Rent", "food", "cab rides"): the spend on it
 * this month, as "how much did I spend on rent" answers. Only a short phrase
 * with no figure that names a category; a group, a person or an unknown word
 * stays with the other readers and the model. Read after the action readers,
 * so "create group food" stays a group to make.
 */
function bareCategory(said: string, today: string): AskRequest | null {
  const words = said.split(/\s+/).filter(Boolean);
  if (words.length > 3 || /\p{N}/u.test(said) || isQuestionPhrase(said)) return null;
  const query = parseSpendQuery(`spent on ${said}`, today);
  if (!query?.category || query.merchant || query.group || query.person || query.compare)
    return null;
  return { kind: 'spend', query };
}

/**
 * A command typed into the chat, read by the voice screen's own on-device
 * readers: make a group, add people to a known group, settle up, remind, money
 * that came in, a bill due later, or an expense with an amount. Null for
 * anything phrased as a question. An amount the sentence gives no currency for
 * is scaled by `currency`, the reader's default (JPY has no minor units).
 */
export function readAction(
  text: string,
  today: string,
  groupNames: readonly string[] = [],
  currency: string | null = null,
): AskAction | null {
  const said = text.trim();
  if (!said || isQuestionPhrase(said)) return null;
  const base = { text: said, group: null, names: [], amount: null, note: null };

  const created = detectCreateGroup(said);
  if (created?.name.trim())
    return {
      ...base,
      kind: 'createGroup',
      group: created.name.trim(),
      names: created.members ?? [],
    };

  const added = detectAddMember(said);
  if (added) {
    // Only a group the voice screen can find: a known one by name, or "the latest group".
    const group = findGroupName(said, groupNames);
    if (!group && !(groupNames.length > 0 && detectRelativeGroup(said))) return null;
    return { ...base, kind: 'addMember', group, names: added.names };
  }

  const money = detectMoneyIntent(said);
  if (money) {
    if (money.kind !== 'settle' || money.amount === null || money.amount <= 0)
      return { ...base, kind: money.kind, names: [money.who] };
    // "settle 200 USD with Ravi": the spoken currency, scaled by its own minor units.
    const spoken = spokenCurrencyOf(said)?.code ?? null;
    const minor = toVoiceMinorUnits(money.amount, spoken ?? currency);
    // Too small for the currency to hold ("settle 0.1" in JPY): no amount to show.
    return {
      ...base,
      kind: money.kind,
      names: [money.who],
      amount: minor > 0n ? { minor: minor.toString(), currency: spoken } : null,
    };
  }

  const record = detectPersonalRecord(said, today);
  if (record) {
    const minor = toVoiceMinorUnits(record.amountMajor, record.currency ?? currency);
    // "got 0.1 salary" in JPY is nothing to record (as `personalRecordResponse` refuses it).
    if (minor <= 0n) return null;
    return {
      ...base,
      kind: record.kind,
      amount: { minor: minor.toString(), currency: record.currency },
      note: record.note,
      ...(record.kind === 'bill' ? { due: record.dueDate } : {}),
    };
  }

  const parsed = parseVoiceExpenses(
    said,
    groupNames.map((name) => ({ id: name, name })),
  );
  const item = parsed.items[0];
  if (!item) return null;
  // Read at two decimals when no currency was heard: convert the spoken amount
  // with the default's own exponent instead, so KWD keeps "1.234" whole.
  const minor =
    item.currency || !currency ? item.amountMinor : toVoiceMinorUnits(item.amountMajor, currency);
  if (minor <= 0n) return null;
  return {
    ...base,
    kind: 'addExpense',
    group: parsed.group?.kind === 'existing' ? parsed.group.groupId : null,
    amount: { minor: minor.toString(), currency: item.currency },
    note: item.note.trim() || null,
  };
}

/**
 * Phone first, the model last, the same on every plan. An export ("…in
 * Excel") is read before anything, since its rest is itself a question;
 * questions win over commands; a compare ("this month vs last") and anything
 * else the phone cannot read go to the model, which the server charges.
 */
export function routeAsk(
  text: string,
  ctx: { today: string; isPro?: boolean; groupNames?: readonly string[]; currency?: string },
): AskRoute {
  const exported = readExport(text, (rest) => {
    const r = readQuestion(rest, ctx.today, ctx.groupNames);
    return r === 'compare' ? null : (r ?? bareCategory(rest.trim(), ctx.today));
  });
  if (exported) return { source: 'export', ask: exported, intent: 'export' };
  const read = readQuestion(text, ctx.today, ctx.groupNames);
  if (read === 'compare') return { source: 'ai' };
  if (read) return { source: 'phone', request: read, intent: intentOf(read) };
  const action = readAction(text, ctx.today, ctx.groupNames, ctx.currency ?? null);
  if (action) return { source: 'action', action, intent: `action:${action.kind}` };
  const bare = bareCategory(text.trim(), ctx.today);
  if (bare) return { source: 'phone', request: bare, intent: intentOf(bare) };
  return { source: 'ai' };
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
