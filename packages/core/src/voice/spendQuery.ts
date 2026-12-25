/** Pure on-device spend questions. Dates are inclusive calendar dates; money stays in minor units. */
import { CATEGORIES, guessCategory } from '../category/categories';
import { format } from '../money/format';
import { money } from '../money/money';
import { personalBudgetProgress } from '../personal/compute';
import { startOfWeek } from '../time/calendar';
import type { PersonalBudget, PersonalTxn } from '../personal/types';

export interface SpendPeriod {
  from: string;
  to: string;
}
export type SpendPeriodKey =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisYear'
  | 'lastYear'
  | 'last7'
  | 'last30'
  | 'month'
  | 'year'
  /** "last 3 months", "past 10 days": the dates are in `period`. */
  | 'range';
export interface SpendQuery {
  metric: 'sum' | 'max' | 'count' | 'budgetLeft';
  category?: string;
  period: SpendPeriod;
  periodKey: SpendPeriodKey;
  assumedPeriod: boolean;
  group?: string;
  merchant?: string;
  person?: string;
  /** A second period to answer the same question for ("... vs this month"). */
  compare?: { period: SpendPeriod; periodKey: SpendPeriodKey };
}
export interface SpendGroupExpense {
  id: string;
  groupId: string;
  groupName: string;
  description: string;
  note?: string | null;
  payee?: string | null;
  category: string | null;
  categoryLabel?: string | null;
  date: string;
  currency: string;
  myShareMinor: bigint;
  participantNames?: readonly string[];
}
export interface SpendCatalogEntry {
  key: string;
  label: string;
  builtinId: string | null;
}
export interface SpendLedger {
  txns: readonly PersonalTxn[];
  budgets: readonly PersonalBudget[];
}
export interface SpendOptions {
  catalog?: readonly SpendCatalogEntry[];
  viewerId?: string;
}
export interface SpendTotal {
  currency: string;
  minor: bigint;
  count: number;
}
export interface SpendBiggest {
  currency: string;
  minor: bigint;
  description: string;
  date: string;
  source: 'personal' | 'group';
  groupName?: string;
}
export interface SpendBudgetLine {
  currency: string;
  limit: bigint;
  spent: bigint;
  remaining: bigint;
}
export interface SpendAnswer {
  metric: SpendQuery['metric'];
  status: 'ok' | 'empty' | 'noBudget';
  totals: SpendTotal[];
  biggest: SpendBiggest | null;
  budgets: SpendBudgetLine[];
  categoryLabel: string | null;
  periodKey: SpendPeriodKey;
  assumedPeriod: boolean;
  period: SpendPeriod;
  text: string;
}

const DAY = 86_400_000;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const norm = (text: string): string =>
  text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}&-]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
function stamp(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const y = Number(date.slice(0, 4));
  // Date.UTC treats years 0..99 specially; reject those rather than silently rolling centuries.
  if (y < 100) return NaN;
  const ms = Date.UTC(y, Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  return iso(ms) === date ? ms : NaN;
}
function monthPeriod(y: number, m: number): SpendPeriod {
  return { from: iso(Date.UTC(y, m, 1)), to: iso(Date.UTC(y, m + 1, 1) - DAY) };
}
function periodFor(key: SpendPeriodKey, today: string): SpendPeriod {
  const ms = stamp(today);
  if (!Number.isFinite(ms)) throw new RangeError('Invalid today date');
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const monday = Date.parse(startOfWeek(today));
  switch (key) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: iso(ms - DAY), to: iso(ms - DAY) };
    case 'thisWeek':
      return { from: iso(monday), to: iso(monday + 6 * DAY) };
    case 'lastWeek':
      return { from: iso(monday - 7 * DAY), to: iso(monday - DAY) };
    case 'last7':
    case 'last30':
      return { from: iso(ms - (key === 'last7' ? 6 : 29) * DAY), to: today };
    case 'lastMonth':
      return monthPeriod(y, m - 1);
    case 'thisYear':
    case 'year':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'lastYear':
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    default:
      return monthPeriod(y, m);
  }
}
/** Relative keys use today; explicit month/year keys retain the query's calendar anchor. */
export function withPeriod(
  query: SpendQuery,
  periodKey: SpendPeriodKey,
  today: string,
): SpendQuery {
  return {
    ...query,
    periodKey,
    period:
      periodKey === 'range'
        ? query.period
        : periodFor(
            periodKey,
            periodKey === 'month' || periodKey === 'year' ? query.period.from : today,
          ),
    assumedPeriod: false,
  };
}
export function lastMonthOf(query: SpendQuery, today: string): SpendQuery {
  return withPeriod(query, 'lastMonth', today);
}
const PERIODS: readonly (readonly [SpendPeriodKey, RegExp])[] = [
  ['last30', /\blast 30 days\b/],
  ['last7', /\blast 7 days\b/],
  [
    'lastMonth',
    /\b(?:last month|(?:pichhle|pichle|last) mahine|(?:kadantha|pona) maasam)\b|पिछले महीने|கடந்த மாதம்|போன மாதம்|போன மாசம்|الشهر الماضي|الشهر اللي فات/,
  ],
  [
    'thisMonth',
    /\b(?:this month|is mahine|iss mahine|indha maasam)\b|इस महीने|இந்த மாதம்|இந்த மாசம்|هذا الشهر|هالشهر/,
  ],
  [
    'lastWeek',
    /\b(?:last week|pichhle hafte|pichle hafte|(?:kadantha|pona) vaaram)\b|पिछले हफ्ते|पिछले सप्ताह|கடந்த வாரம்|போன வாரம்|الأسبوع الماضي|الاسبوع الماضي/,
  ],
  [
    'thisWeek',
    /\b(?:this week|is hafte|iss hafte|indha vaaram)\b|इस हफ्ते|इस सप्ताह|இந்த வாரம்|هذا الأسبوع|هذا الاسبوع/,
  ],
  [
    'lastYear',
    /\b(?:last year|pichhle saal|pichle saal|pona varusham)\b|पिछले साल|கடந்த வருடம்|السنة الماضية/,
  ],
  [
    'thisYear',
    /\b(?:this year|is saal|iss saal|indha varusham)\b|इस साल|இந்த வருடம்|هذه السنة|هذا العام/,
  ],
  ['yesterday', /\b(?:yesterday|kal|naetru|nethu)\b|कल|நேற்று|أمس|امس|البارحة/],
  ['today', /\b(?:today|aaj|inru|innaiku|inniku)\b|आज|இன்று|இன்னைக்கு|اليوم/],
];
const COUNT_WORDS = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
/** "last 3 months", "past ten days", "pichhle 2 mahine", "pona 3 maasam". */
const LAST_N = new RegExp(
  `\\b(?:last|past|previous|pichhle|pichle|kadantha|pona) (\\d{1,3}|${COUNT_WORDS.join('|')}) (days?|din|naal|weeks?|hafte|vaaram|months?|mahine|maasam)\\b`,
);
/**
 * N days run up to today (like "last 7 days"); N weeks and N months are the
 * full ones before the current one (like "last week" and "last month"), so
 * "last 3 months vs this month" compares two periods that do not overlap.
 */
function lastN(t: string, today: string): { period: SpendPeriod; match: string } | null {
  const m = LAST_N.exec(t);
  if (!m) return null;
  const word = COUNT_WORDS.indexOf(m[1]!);
  const count = word >= 0 ? word + 1 : Number(m[1]);
  const unit = m[2]!;
  const ms = stamp(today);
  if (/^(?:day|din|naal)/.test(unit)) {
    if (count < 1 || count > 366) return null;
    return { period: { from: iso(ms - (count - 1) * DAY), to: today }, match: m[0] };
  }
  if (/^(?:week|hafte|vaaram)/.test(unit)) {
    if (count < 1 || count > 52) return null;
    const monday = Date.parse(startOfWeek(today));
    return { period: { from: iso(monday - count * 7 * DAY), to: iso(monday - DAY) }, match: m[0] };
  }
  if (count < 1 || count > 36) return null;
  const y = Number(today.slice(0, 4));
  const mo = Number(today.slice(5, 7)) - 1;
  return {
    period: { from: iso(Date.UTC(y, mo - count, 1)), to: iso(Date.UTC(y, mo, 1) - DAY) },
    match: m[0],
  };
}
/** The first period the text names, and the text without it. */
function findPeriod(
  t: string,
  today: string,
): { periodKey: SpendPeriodKey; period: SpendPeriod; rest: string } | null {
  for (const [key, re] of PERIODS.slice(0, 2)) {
    if (re.test(t))
      return { periodKey: key, period: periodFor(key, today), rest: t.replace(re, ' ').trim() };
  }
  const n = lastN(t, today);
  if (n) return { periodKey: 'range', period: n.period, rest: t.replace(n.match, ' ').trim() };
  for (const [key, re] of PERIODS.slice(2)) {
    if (re.test(t))
      return { periodKey: key, period: periodFor(key, today), rest: t.replace(re, ' ').trim() };
  }
  return null;
}
const VERSUS = /\b(?:vs|versus|compared (?:to|with)|against|than)\b/;
function category(text: string): string | undefined {
  const t = norm(text);
  const label = CATEGORIES.find((c) =>
    [norm(c.label), c.id].some((word) => ` ${t} `.includes(` ${word} `)),
  );
  if (label) return label.id;
  if (/\b(?:khaana|khane|khana|khaane|saapadu|sappadu)\b|खाने/.test(t)) return 'food';
  if (/\b(?:cabs|safar)\b/.test(t)) return 'travel';
  if (/\bkapde\b/.test(t)) return 'shopping';
  return guessCategory(t) ?? undefined;
}
/** Merchant names must not become category clauses merely because the keyword table knows them. */
function categoryClause(text: string): string | undefined {
  const t = norm(text);
  if (
    /^(?:swiggy|starbucks|zomato|amazon|flipkart|myntra|bigbasket|dmart|blinkit|zepto|netflix|spotify)$/.test(
      t,
    )
  )
    return undefined;
  return category(t);
}
export function parseSpendQuery(text: string, today: string): SpendQuery | null {
  if (!Number.isFinite(stamp(today))) return null;
  let t = norm(text);
  if (
    /\b(?:owes?|settled|balance)\b/.test(t) ||
    /^(?:(?:please|i)\s+)?(?:add|paid|split|remind|record|create|mark|approve|reject)\b/.test(t)
  )
    return null;
  // "... last 3 months vs this month": the same question for a second period.
  let compare: SpendQuery['compare'];
  const versus = VERSUS.exec(t);
  if (versus) {
    const other = findPeriod(t.slice(versus.index + versus[0].length).trim(), today);
    if (other) {
      compare = { period: other.period, periodKey: other.periodKey };
      t = `${t.slice(0, versus.index)} ${other.rest}`.trim();
    }
  }
  // A figure in the sentence ("spent 500 on lunch", "chai pe 50 kharch hua") is an expense
  // being added, never a question about totals; only period numbers ("last 7 days", "2025") pass.
  const counted = lastN(t, today);
  if (
    /\p{N}/u.test((counted ? t.replace(counted.match, ' ') : t).replace(/\b(?:19|20)\d{2}\b/g, ' '))
  )
    return null;
  if (
    !/\b(?:spend|spent|spending|kharch|kharcha|selavu|expenses?|cost|gaya|hua|biggest|largest|highest|costliest|how many|sabse bada|budget|bachat|bacha)\b|खर्च|செலவ|صرف|[اأ]نفق|مصاريف/.test(
      t,
    )
  )
    return null;
  const metric: SpendQuery['metric'] =
    /\b(?:budget|bachat|bacha)\b/.test(t) && /\b(?:left|remaining|bacha|baaki|bachat)\b/.test(t)
      ? 'budgetLeft'
      : /\b(?:biggest|largest|highest|costliest|sabse bada)\b/.test(t)
        ? 'max'
        : /\bhow many\b/.test(t)
          ? 'count'
          : 'sum';
  let periodKey: SpendPeriodKey = 'thisMonth';
  let assumedPeriod = true;
  let period = periodFor(periodKey, today);
  const said = findPeriod(t, today);
  if (said) {
    ({ periodKey, period } = said);
    assumedPeriod = false;
    t = said.rest;
  }
  if (assumedPeriod) {
    const named = MONTHS.findIndex((m) => new RegExp(`\\b${m.toLowerCase()}\\b`).test(t));
    if (named >= 0) {
      const explicit = /\b(\d{4})\b/.exec(t);
      const y = explicit
        ? Number(explicit[1])
        : Number(today.slice(0, 4)) - (named + 1 > Number(today.slice(5, 7)) ? 1 : 0);
      periodKey = 'month';
      period = monthPeriod(y, named);
      assumedPeriod = false;
      t = t
        .replace(new RegExp(`\\b(?:in\\s+)?${MONTHS[named]!.toLowerCase()}(?:\\s+\\d{4})?\\b`), '')
        .trim();
    } else {
      const year = /\b(?:in\s+)?(\d{4})\b/.exec(t);
      if (year) {
        periodKey = 'year';
        period = { from: `${year[1]}-01-01`, to: `${year[1]}-12-31` };
        assumedPeriod = false;
        t = t.replace(year[0], '');
      }
    }
  }
  const query: SpendQuery = {
    metric,
    period,
    periodKey,
    assumedPeriod,
    ...(compare ? { compare } : {}),
  };
  // Capture clauses up to the next preposition; period words were removed above.
  // Walks words rather than using a lazy regex, which is polynomial on long input.
  const words = t.split(/\s+/).filter(Boolean);
  const isPrep = (w: string): boolean => CLAUSE_PREPS.has(w.replace(/[^\p{L}]/gu, ''));
  const kept: string[] = [];
  for (let i = 0; i < words.length;) {
    const prep = words[i]!.replace(/[^\p{L}]/gu, '');
    if (!isPrep(words[i]!) || i + 1 >= words.length || isPrep(words[i + 1]!)) {
      kept.push(words[i]!);
      i++;
      continue;
    }
    let j = i + 1;
    while (j < words.length && !isPrep(words[j]!)) j++;
    const value = words
      .slice(i + 1, j)
      .join(' ')
      .replace(/\b(?:my|the)\b/g, '')
      .replace(/\bbudget(?: left| remaining)?\b/g, '')
      .trim();
    i = j;
    if (!value) continue;
    if (prep === 'with') query.person = value;
    else if (prep === 'in' || prep === 'for') {
      const c = categoryClause(value);
      if (c && metric === 'budgetLeft') query.category = c;
      else query.group = value;
    } else {
      const c = categoryClause(value);
      if (c) query.category = c;
      else query.merchant = value;
    }
  }
  const residual = kept.join(' ');
  query.category ??= category(residual);
  if (!query.category && !query.merchant) {
    const raw = /\b(?:on|for)\s+([\p{L}\p{M}-]+)\b/u.exec(t);
    if (raw && !query.group) query.category = raw[1];
    const budgetTag = /\b([\p{L}\p{M}-]+)\s+budget\b/u.exec(t);
    if (budgetTag && !['my', 'the', 'much'].includes(budgetTag[1]!)) query.category = budgetTag[1];
  }
  return query;
}

const CLAUSE_PREPS = new Set(['on', 'at', 'from', 'in', 'for', 'with']);

const amount = (minor: bigint, currency: string): string =>
  format(money(minor, currency)).replace(/\.0+(?=\D*$)/, '');
function phrase(query: SpendQuery): string {
  const phrases: Partial<Record<SpendPeriodKey, string>> = {
    today: 'today',
    yesterday: 'yesterday',
    thisWeek: 'this week',
    lastWeek: 'last week',
    thisMonth: 'this month',
    lastMonth: 'last month',
    thisYear: 'this year',
    lastYear: 'last year',
    last7: 'in the last 7 days',
    last30: 'in the last 30 days',
  };
  return (
    phrases[query.periodKey] ??
    (query.periodKey === 'year'
      ? `in ${query.period.from.slice(0, 4)}`
      : query.periodKey === 'range'
        ? `from ${query.period.from} to ${query.period.to}`
        : `in ${MONTHS[Number(query.period.from.slice(5, 7)) - 1]} ${query.period.from.slice(0, 4)}`)
  );
}
/** One expense a question matched: a personal entry, or my share of a group expense. */
export interface SpendRow extends SpendBiggest {
  id: string;
  /** The category key as stored (built-in id or custom tag key), or null. */
  category: string | null;
  /** A custom tag's label snapshot (group rows), when there is one. */
  categoryLabel?: string | null;
  groupId?: string;
}

interface CategoryMatch {
  categoryLabel: string | null;
  spokenCategory: string | undefined;
  matchesCategory: (key: string | null, label?: string | null) => boolean;
}

function categoryMatch(
  query: SpendQuery,
  mirror: readonly SpendGroupExpense[],
  options: SpendOptions,
): CategoryMatch {
  const catalog = [...(options.catalog ?? [])].sort(
    (a, b) => cmp(a.key, b.key) || cmp(a.label, b.label),
  );
  const requested = query.category ? norm(query.category) : null;
  const entry = catalog.find((c) =>
    [c.key, c.label, c.builtinId].some((v) => v !== null && norm(v) === requested),
  );
  const builtin = CATEGORIES.find(
    (c) => c.id === requested || norm(c.label) === requested || c.id === entry?.builtinId,
  );
  const aliases = new Set(
    [requested, entry?.key, entry?.label, entry?.builtinId, builtin?.id, builtin?.label]
      .filter((v): v is string => typeof v === 'string')
      .map(norm),
  );
  const matchesCategory = (key: string | null, label?: string | null): boolean =>
    !requested || [key, label].some((v) => v != null && aliases.has(norm(v)));
  const snapshot = [...mirror]
    .filter((e) => matchesCategory(e.category, e.categoryLabel) && e.categoryLabel)
    .sort((a, b) => cmp(a.id, b.id))[0]?.categoryLabel;
  const categoryLabel = requested
    ? (entry?.label ?? builtin?.label ?? snapshot ?? query.category!)
    : null;
  return {
    categoryLabel,
    spokenCategory: builtin?.id ?? categoryLabel?.toLowerCase(),
    matchesCategory,
  };
}

function collectRows(
  query: SpendQuery,
  ledger: SpendLedger,
  mirror: readonly SpendGroupExpense[],
  matchesCategory: CategoryMatch['matchesCategory'],
): SpendRow[] {
  const rows: SpendRow[] = [];
  const inPeriod = (date: string): boolean => date >= query.period.from && date <= query.period.to;
  const merchantMatch = (text: string): boolean =>
    !query.merchant || norm(text).includes(norm(query.merchant));
  if (!query.group && !query.person)
    for (const txn of ledger.txns) {
      if (
        txn.kind !== 'expense' ||
        txn.loanId !== null ||
        !inPeriod(txn.date) ||
        !matchesCategory(txn.category) ||
        !merchantMatch(txn.note ?? '')
      )
        continue;
      rows.push({
        id: txn.id,
        currency: txn.currency,
        minor: txn.amount,
        description: txn.note ?? 'Expense',
        date: txn.date,
        source: 'personal',
        category: txn.category,
      });
    }
  for (const e of mirror) {
    if (e.myShareMinor <= 0n || !inPeriod(e.date) || !matchesCategory(e.category, e.categoryLabel))
      continue;
    if (query.group && !norm(e.groupName).includes(norm(query.group))) continue;
    if (query.person && !e.participantNames?.some((p) => norm(p).includes(norm(query.person!))))
      continue;
    if (!merchantMatch([e.description, e.note, e.payee].filter(Boolean).join(' '))) continue;
    rows.push({
      id: e.id,
      currency: e.currency,
      minor: e.myShareMinor,
      description: e.description,
      date: e.date,
      source: 'group',
      groupName: e.groupName,
      groupId: e.groupId,
      category: e.category,
      categoryLabel: e.categoryLabel ?? null,
    });
  }
  rows.sort((a, b) =>
    a.minor > b.minor
      ? -1
      : a.minor < b.minor
        ? 1
        : cmp(a.currency, b.currency) ||
          cmp(a.id, b.id) ||
          cmp(a.source, b.source) ||
          cmp(a.groupName ?? '', b.groupName ?? '') ||
          cmp(a.date, b.date) ||
          cmp(a.description, b.description),
  );
  return rows;
}

/**
 * Every expense the question matches (the same rules {@link answerSpendQuery}
 * sums), biggest first. The budget metric has no rows of its own.
 */
export function spendRows(
  query: SpendQuery,
  ledger: SpendLedger,
  mirror: readonly SpendGroupExpense[],
  options: SpendOptions = {},
): SpendRow[] {
  return collectRows(query, ledger, mirror, categoryMatch(query, mirror, options).matchesCategory);
}

export interface SpendCategorySlice {
  /** The stored category key, or null for uncategorised. */
  category: string | null;
  /** A custom tag's label snapshot, when a group row carried one. */
  label: string | null;
  minor: bigint;
  count: number;
}
export interface SpendByCategory {
  currency: string;
  total: bigint;
  slices: SpendCategorySlice[];
}

/**
 * "Where did my money go": the matched rows summed per category, one block per
 * currency (amounts in different currencies never mix), the biggest currency
 * first. A zero slice never appears; slices are biggest first.
 */
export function spendCategoryBlocks(rows: readonly SpendRow[]): SpendByCategory[] {
  const byCurrency = new Map<string, Map<string, SpendCategorySlice>>();
  for (const row of rows) {
    if (row.minor <= 0n) continue;
    const slices = byCurrency.get(row.currency) ?? new Map<string, SpendCategorySlice>();
    const key = row.category ?? '';
    const slice = slices.get(key) ?? {
      category: row.category,
      label: row.categoryLabel ?? null,
      minor: 0n,
      count: 0,
    };
    slice.minor += row.minor;
    slice.count++;
    slice.label ??= row.categoryLabel ?? null;
    slices.set(key, slice);
    byCurrency.set(row.currency, slices);
  }
  return [...byCurrency.entries()]
    .map(([currency, slices]) => {
      const list = [...slices.values()].sort((a, b) =>
        a.minor > b.minor ? -1 : a.minor < b.minor ? 1 : cmp(a.category ?? '', b.category ?? ''),
      );
      return { currency, total: list.reduce((sum, s) => sum + s.minor, 0n), slices: list };
    })
    .sort((a, b) => (a.total > b.total ? -1 : a.total < b.total ? 1 : cmp(a.currency, b.currency)));
}

export function answerSpendQuery(
  query: SpendQuery,
  ledger: SpendLedger,
  mirror: readonly SpendGroupExpense[],
  options: SpendOptions = {},
): SpendAnswer {
  const { categoryLabel, spokenCategory, matchesCategory } = categoryMatch(query, mirror, options);
  const requested = query.category ? norm(query.category) : null;
  const suffix = `${spokenCategory ? ` on ${spokenCategory}` : ''}${query.merchant ? ` at ${query.merchant}` : ''}${query.group ? ` in ${query.group}` : ''}${query.person ? ` with ${query.person}` : ''} ${phrase(query)}`;
  const answer: SpendAnswer = {
    metric: query.metric,
    status: 'empty',
    totals: [],
    biggest: null,
    budgets: [],
    categoryLabel,
    periodKey: query.periodKey,
    assumedPeriod: query.assumedPeriod,
    period: { ...query.period },
    text: `Nothing${suffix}`,
  };
  if (query.metric === 'budgetLeft') {
    const budgets = ledger.budgets
      .filter((b) => (requested ? matchesCategory(b.category) : b.category === null))
      .sort((a, b) => cmp(a.currency, b.currency) || cmp(a.id, b.id));
    answer.budgets = budgets.map((b) => {
      const { limit, spent, remaining } = personalBudgetProgress(
        b,
        ledger.txns,
        query.period.from.slice(0, 7),
      );
      return { currency: b.currency, limit, spent, remaining };
    });
    answer.status = budgets.length ? 'ok' : 'noBudget';
    const name = spokenCategory ? `${spokenCategory} budget` : 'budget';
    answer.text = budgets.length
      ? answer.budgets
          .map((b) =>
            b.remaining < 0n
              ? `${amount(-b.remaining, b.currency)} over your ${amount(b.limit, b.currency)} ${name}`
              : `${amount(b.remaining, b.currency)} left of ${amount(b.limit, b.currency)} ${name} ${phrase({ ...query, periodKey: query.periodKey === 'thisMonth' || query.periodKey === 'lastMonth' ? query.periodKey : 'month' })}`,
          )
          .join(' and ')
      : `No ${name} set · Set one`;
    return answer;
  }
  const rows = collectRows(query, ledger, mirror, matchesCategory);
  if (!rows.length) return answer;
  answer.status = 'ok';
  if (query.metric === 'max') {
    const first = rows[0]!;
    answer.biggest = {
      currency: first.currency,
      minor: first.minor,
      description: first.description,
      date: first.date,
      source: first.source,
      ...(first.groupName !== undefined ? { groupName: first.groupName } : {}),
    };
    answer.text = `Biggest: ${amount(first.minor, first.currency)} ${first.description} on ${Number(first.date.slice(8, 10))} ${MONTHS[Number(first.date.slice(5, 7)) - 1]!.slice(0, 3)}`;
    return answer;
  }
  const totals = new Map<string, SpendTotal>();
  for (const row of rows) {
    const total = totals.get(row.currency) ?? { currency: row.currency, minor: 0n, count: 0 };
    total.minor += row.minor;
    total.count++;
    totals.set(row.currency, total);
  }
  answer.totals = [...totals.values()].sort((a, b) =>
    a.minor > b.minor ? -1 : a.minor < b.minor ? 1 : cmp(a.currency, b.currency),
  );
  answer.text =
    query.metric === 'count'
      ? `You had ${rows.length} expenses${suffix}`
      : `You spent ${answer.totals.map((t) => amount(t.minor, t.currency)).join(' and ')}${suffix}`;
  return answer;
}
