/**
 * Ask Waves for a big list: "show all my expenses" over 10,000 rows must not
 * dump 10,000 rows into a chat bubble. Instead the card sums the list up — the
 * total, where it went (Personal and each group, or each category when every
 * row has one source), the latest few rows — and "See all" opens the results
 * screen, which filters and searches the whole list.
 *
 * Pure and node-testable: no hooks, no clock, no network. Money stays in minor
 * units as bigint and is never added across currencies; formatting (and with it
 * each currency's exponent) is the screen's job.
 */

import type { SpendPeriodKey, SpendQuery, SpendRow } from '@waves/core';

import type { AnswerGroupInput } from '@/lib/assistantAnswers';

import type { AskAmount, AskBucket, AskCard, AskCardLink, AskExpenseLine } from './types';

/** A list longer than this is summed up; a shorter one is shown row by row. */
export const SUMMARY_THRESHOLD = 8;
/** Named "By where" lines; the rest fold into one. */
export const BUCKET_LIMIT = 4;
/** Rows the card shows under the buckets. */
export const LATEST_LIMIT = 5;
export const RESULTS_PATH = '/ask/results';

export type SummaryListCard = Extract<AskCard, { kind: 'summaryList' }>;

/** Newer first: the later date, then the larger id so the order is stable. */
function newer(a: SpendRow, b: SpendRow): boolean {
  return a.date > b.date || (a.date === b.date && a.id > b.id);
}

/** A group row's key in {@link viewerShareKeys}. */
export const shareKey = (groupId: string, id: string): string => `${groupId}:${id}`;

/**
 * The group expenses where the viewer's share is not the whole bill: a list
 * row shows the share, the expense it opens shows the bill, so those rows say
 * "Your share". One pass over the shares.
 */
export function viewerShareKeys(groups: readonly AnswerGroupInput[]): Set<string> {
  const keys = new Set<string>();
  for (const group of groups) {
    const mine = new Set(group.myMemberIds);
    if (mine.size === 0) continue;
    for (const expense of group.expenses) {
      if (expense.deleted) continue;
      let total = 0n;
      let share = 0n;
      for (const s of expense.shares) {
        let amount: bigint;
        try {
          amount = BigInt(s.amount);
        } catch {
          continue;
        }
        total += amount;
        if (mine.has(s.memberId)) share += amount;
      }
      if (share > 0n && share !== total) keys.add(shareKey(group.id, expense.id));
    }
  }
  return keys;
}

const isShareOf = (row: SpendRow, shares: ReadonlySet<string> | undefined): boolean =>
  !!shares && !!row.groupId && shares.has(shareKey(row.groupId, row.id));

export function expenseLineOf(row: SpendRow, shares?: ReadonlySet<string>): AskExpenseLine {
  return {
    id: row.id,
    groupId: row.groupId ?? null,
    title: row.description,
    sub: row.groupName ?? null,
    date: row.date,
    minor: row.minor.toString(),
    currency: row.currency,
    ...(isShareOf(row, shares) ? { share: true } : null),
  };
}

/** Per-currency sums, the biggest first (ties by code). */
function sortedAmounts(byCurrency: ReadonlyMap<string, bigint>): AskAmount[] {
  return [...byCurrency]
    .sort(([ca, a], [cb, b]) => (a > b ? -1 : a < b ? 1 : ca < cb ? -1 : ca > cb ? 1 : 0))
    .map(([currency, minor]) => ({ currency, minor: minor.toString() }));
}

// ---------------------------------------------------------------------------
// The request in the "See all" link
// ---------------------------------------------------------------------------

const PERIOD_KEYS: ReadonlySet<string> = new Set<SpendPeriodKey>([
  'today',
  'yesterday',
  'thisWeek',
  'lastWeek',
  'thisMonth',
  'lastMonth',
  'thisYear',
  'lastYear',
  'last7',
  'last30',
  'month',
  'year',
  'range',
]);
/** A link param is user-reachable (a deep link), so it is bounded and checked. */
export const MAX_REQUEST_LENGTH = 1024;
const MAX_TEXT = 80;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function validDay(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = ISO_DAY.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

function cleanText(value: unknown): string | undefined | null {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v || v.length > MAX_TEXT || /[\u0000-\u001f\u007f]/.test(v)) return null;
  return v;
}

/**
 * Where the results screen opens: a source ('personal' or a group id) and a
 * category ('' for uncategorised) already picked. Null for none.
 */
export interface ResultsView {
  source: string | null;
  category: string | null;
}

/** The list question (and the view to open it at) as a short, JSON link param. */
export function encodeListRequest(query: SpendQuery, view?: Partial<ResultsView>): string {
  return JSON.stringify({
    v: 1,
    kind: 'list',
    from: query.period.from,
    to: query.period.to,
    periodKey: query.periodKey,
    ...(query.category ? { category: query.category } : null),
    ...(query.group ? { group: query.group } : null),
    ...(query.merchant ? { merchant: query.merchant } : null),
    ...(query.person ? { person: query.person } : null),
    ...(view?.source ? { src: view.source } : null),
    ...(view?.category != null ? { cat: view.category } : null),
  });
}

/**
 * The list question back from a link param, or null for anything that is not
 * exactly one: too long, not JSON, a wrong version or kind, a bad date, a
 * period that runs backwards, an unknown period key, an over-long filter.
 */
export function decodeListRequest(raw: unknown): SpendQuery | null {
  return decodeResultsRequest(raw)?.query ?? null;
}

/** {@link decodeListRequest}, with the view the link opens at (a bad view rejects the whole link). */
export function decodeResultsRequest(raw: unknown): ({ query: SpendQuery } & ResultsView) | null {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_REQUEST_LENGTH) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const o = parsed as Record<string, unknown>;
  if (o.v !== 1 || o.kind !== 'list') return null;
  if (!validDay(o.from) || !validDay(o.to) || o.from > o.to) return null;
  if (typeof o.periodKey !== 'string' || !PERIOD_KEYS.has(o.periodKey)) return null;
  const category = cleanText(o.category);
  const group = cleanText(o.group);
  const merchant = cleanText(o.merchant);
  const person = cleanText(o.person);
  if (category === null || group === null || merchant === null || person === null) return null;
  const source = cleanText(o.src);
  if (source === null) return null;
  // '' is a real category filter (uncategorised); anything else is checked like text.
  const cat = o.cat === '' ? '' : cleanText(o.cat);
  if (cat === null) return null;
  const query: SpendQuery = {
    metric: 'sum',
    period: { from: o.from, to: o.to },
    periodKey: o.periodKey as SpendPeriodKey,
    assumedPeriod: false,
    ...(category ? { category } : null),
    ...(group ? { group } : null),
    ...(merchant ? { merchant } : null),
    ...(person ? { person } : null),
  };
  return { query, source: source ?? null, category: cat ?? null };
}

export function seeAllLink(
  query: SpendQuery,
  label: string,
  view?: Partial<ResultsView>,
): AskCardLink {
  return { label, pathname: RESULTS_PATH, params: { req: encodeListRequest(query, view) } };
}

// ---------------------------------------------------------------------------
// The summary card
// ---------------------------------------------------------------------------

export interface SummaryListOptions {
  query: SpendQuery;
  /** The card's sentence ("42 expenses this month"). */
  text: string;
  /** The "See all" label; the card words it again with the count. */
  seeAllLabel: string;
  /**
   * The question's category as the ledger stores it (`storedCategoryKey`), or
   * null when it names none or one that resolves to nothing stored.
   */
  categoryKey: string | null;
  /** {@link viewerShareKeys}: group rows that are a share, not the whole bill. */
  shares?: ReadonlySet<string>;
  /** A category's display name (built-in, custom tag or snapshot). */
  labelFor: (category: string | null, snapshot: string | null) => string;
}

interface Acc {
  key: string;
  kind: AskBucket['kind'];
  label: string | null;
  category: string | null;
  groupId: string | null;
  sums: Map<string, bigint>;
  count: number;
}

const sourceKey = (row: SpendRow): string =>
  row.source === 'group' && row.groupId ? `g:${row.groupId}` : 'personal';

function personalLink(
  query: SpendQuery,
  category: string | null,
  uncategorised = false,
): AskCardLink {
  return {
    label: '',
    pathname: '/personal/transactions',
    params: {
      kind: 'expense',
      // The question's rows never include loan repayments; the ledger hides them too.
      loans: 'none',
      from: query.period.from,
      to: query.period.to,
      ...(category ? { category } : uncategorised ? { uncategorized: '1' } : null),
    },
  };
}

/**
 * True when the Personal ledger can show exactly the question's personal rows:
 * it filters by dates and a stored category, but not by a merchant or a person
 * (and a group question has no personal rows).
 */
export function personalLedgerFits(query: SpendQuery, categoryKey: string | null): boolean {
  return !query.merchant && !query.person && !query.group && (!query.category || !!categoryKey);
}

/**
 * The summary card for a list's rows. One pass over the rows (buckets, totals,
 * the dates, and the latest five), then a sort of the buckets only, so it stays
 * linear in the rows. `rows` must not be empty.
 */
export function summaryList(rows: readonly SpendRow[], opts: SummaryListOptions): SummaryListCard {
  const { query } = opts;
  const totals = new Map<string, bigint>();
  const bySource = new Map<string, Acc>();
  const byCategory = new Map<string, Acc>();
  const latest: SpendRow[] = [];
  let first = rows[0]?.date ?? query.period.from;
  let last = first;
  for (const row of rows) {
    totals.set(row.currency, (totals.get(row.currency) ?? 0n) + row.minor);
    if (row.date < first) first = row.date;
    if (row.date > last) last = row.date;

    const sk = sourceKey(row);
    let src = bySource.get(sk);
    if (!src) {
      src = {
        key: sk,
        kind: sk === 'personal' ? 'personal' : 'group',
        label: sk === 'personal' ? null : (row.groupName ?? null),
        category: null,
        groupId: row.source === 'group' ? (row.groupId ?? null) : null,
        sums: new Map(),
        count: 0,
      };
      bySource.set(sk, src);
    }
    src.sums.set(row.currency, (src.sums.get(row.currency) ?? 0n) + row.minor);
    src.count++;

    const ck = `c:${row.category ?? ''}`;
    let cat = byCategory.get(ck);
    if (!cat) {
      cat = {
        key: ck,
        kind: 'category',
        label: opts.labelFor(row.category, row.categoryLabel ?? null),
        category: row.category,
        groupId: null,
        sums: new Map(),
        count: 0,
      };
      byCategory.set(ck, cat);
    }
    cat.sums.set(row.currency, (cat.sums.get(row.currency) ?? 0n) + row.minor);
    cat.count++;

    // The latest few, kept sorted as they come (insertion into at most five).
    if (latest.length < LATEST_LIMIT || newer(row, latest[latest.length - 1]!)) {
      let i = latest.length;
      while (i > 0 && newer(row, latest[i - 1]!)) i--;
      latest.splice(i, 0, row);
      if (latest.length > LATEST_LIMIT) latest.pop();
    }
  }

  const totalAmounts = sortedAmounts(totals);
  const primary = totalAmounts[0]?.currency ?? '';
  // One source and no category named: where it went is the categories.
  const single = bySource.size === 1 ? [...bySource.values()][0]! : null;
  const mode: 'source' | 'category' = single && !query.category ? 'category' : 'source';
  const accs = [...(mode === 'source' ? bySource : byCategory).values()].sort((a, b) => {
    const pa = a.sums.get(primary) ?? 0n;
    const pb = b.sums.get(primary) ?? 0n;
    if (pa !== pb) return pa > pb ? -1 : 1;
    if (a.count !== b.count) return b.count - a.count;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });

  const seeAll = seeAllLink(query, opts.seeAllLabel);
  // Go opens a ledger only where it shows exactly the bucket's rows. A group's
  // ledger cannot hold to the question's dates (only a household's can), and the
  // Personal one cannot filter a merchant or a person: those open the results
  // screen at that bucket instead, where "Open group" still leads into the group.
  const ledgerFits = personalLedgerFits(query, opts.categoryKey);
  const linkFor = (acc: Acc): AskCardLink => {
    if (acc.kind === 'personal')
      return ledgerFits
        ? personalLink(query, opts.categoryKey)
        : seeAllLink(query, '', { source: 'personal' });
    if (acc.kind === 'group') return seeAllLink(query, '', { source: acc.groupId ?? '' });
    // A category bucket: the one source, narrowed to that category.
    const source = single?.kind === 'group' ? (single.groupId ?? '') : 'personal';
    if (source === 'personal' && ledgerFits)
      return personalLink(query, acc.category, acc.category === null);
    return seeAllLink(query, '', { source, category: acc.category ?? '' });
  };
  const bucketOf = (acc: Acc): AskBucket => ({
    key: acc.key,
    kind: acc.kind,
    label: acc.label,
    category: acc.category,
    amounts: sortedAmounts(acc.sums),
    count: acc.count,
    folded: 0,
    link: linkFor(acc),
  });

  // Fold only when it saves a line: five buckets show as five.
  const fold = accs.length > BUCKET_LIMIT + 1;
  const shown = fold ? accs.slice(0, BUCKET_LIMIT) : accs;
  const buckets = shown.map(bucketOf);
  if (fold) {
    const rest = new Map<string, bigint>();
    let count = 0;
    for (const acc of accs.slice(BUCKET_LIMIT)) {
      count += acc.count;
      for (const [c, m] of acc.sums) rest.set(c, (rest.get(c) ?? 0n) + m);
    }
    buckets.push({
      key: '__rest',
      kind: 'rest',
      label: null,
      category: null,
      amounts: sortedAmounts(rest),
      count,
      folded: accs.length - BUCKET_LIMIT,
      link: seeAll,
    });
  }

  return {
    kind: 'summaryList',
    text: opts.text,
    totals: totalAmounts,
    count: rows.length,
    first,
    last,
    mode,
    buckets,
    latest: latest.map((row) => expenseLineOf(row, opts.shares)),
    seeAll,
  };
}

// ---------------------------------------------------------------------------
// The results screen: rows, filters, search, day sections
// ---------------------------------------------------------------------------

export interface AskResultRow {
  /** Unique across sources: a personal id and a group expense id never collide. */
  key: string;
  id: string;
  groupId: string | null;
  groupName: string | null;
  title: string;
  /** The stored category key; '' for uncategorised (a filter value). */
  category: string;
  categoryName: string;
  date: string;
  minor: bigint;
  currency: string;
  /** The viewer's share of a bigger group bill (the expense it opens shows the bill). */
  share: boolean;
  /** Lower-cased title, group and category: what the search box matches. */
  haystack: string;
}

/** The rows as the results screen lists them, newest first. Built once per data change. */
export function toResultRows(
  rows: readonly SpendRow[],
  labelFor: (category: string | null, snapshot: string | null) => string,
  shares?: ReadonlySet<string>,
): AskResultRow[] {
  const names = new Map<string, string>();
  const out: AskResultRow[] = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const ck = row.category ?? '';
    let categoryName = names.get(ck);
    if (categoryName === undefined) {
      categoryName = labelFor(row.category, row.categoryLabel ?? null);
      names.set(ck, categoryName);
    }
    const groupName = row.groupName ?? null;
    out[i] = {
      key: `${row.groupId ?? 'me'}:${row.id}`,
      id: row.id,
      groupId: row.groupId ?? null,
      groupName,
      title: row.description,
      category: ck,
      categoryName,
      date: row.date,
      minor: row.minor,
      currency: row.currency,
      share: isShareOf(row, shares),
      haystack: `${row.description}\n${groupName ?? ''}\n${categoryName}`.toLocaleLowerCase(),
    };
  }
  return out.sort((a, b) =>
    a.date > b.date ? -1 : a.date < b.date ? 1 : a.key > b.key ? -1 : a.key < b.key ? 1 : 0,
  );
}

/** `source`: 'all', 'personal' or a group id. `category`: null for all, '' for uncategorised. */
export interface ResultFilter {
  source: string;
  category: string | null;
  needle: string;
}

export const NO_FILTER: ResultFilter = { source: 'all', category: null, needle: '' };

/** One pass; the order (newest first) is kept. Returns the input itself when nothing filters. */
export function filterResults(
  rows: readonly AskResultRow[],
  filter: ResultFilter,
): readonly AskResultRow[] {
  const needle = filter.needle.trim().toLocaleLowerCase();
  const { source, category } = filter;
  if (source === 'all' && category === null && !needle) return rows;
  const out: AskResultRow[] = [];
  for (const row of rows) {
    if (source !== 'all' && (source === 'personal' ? row.groupId !== null : row.groupId !== source))
      continue;
    if (category !== null && row.category !== category) continue;
    if (needle && !row.haystack.includes(needle)) continue;
    out.push(row);
  }
  return out;
}

/** Per-currency totals of the rows, the biggest first. */
export function resultTotals(rows: readonly AskResultRow[]): AskAmount[] {
  const sums = new Map<string, bigint>();
  for (const row of rows) sums.set(row.currency, (sums.get(row.currency) ?? 0n) + row.minor);
  return sortedAmounts(sums);
}

export type AskResultItem =
  | { kind: 'day'; key: string; date: string; amounts: AskAmount[] }
  | { kind: 'row'; key: string; row: AskResultRow; first: boolean };

/** Rows (already newest first) with a heading where the day changes, carrying that day's total. */
export function resultItems(rows: readonly AskResultRow[]): AskResultItem[] {
  const items: AskResultItem[] = [];
  let day: string | null = null;
  let sums: Map<string, bigint> | null = null;
  let header: Extract<AskResultItem, { kind: 'day' }> | null = null;
  const close = (): void => {
    if (header && sums) header.amounts = sortedAmounts(sums);
  };
  for (const row of rows) {
    const first = row.date !== day;
    if (first) {
      close();
      day = row.date;
      sums = new Map();
      header = { kind: 'day', key: `d:${row.date}`, date: row.date, amounts: [] };
      items.push(header);
    }
    sums!.set(row.currency, (sums!.get(row.currency) ?? 0n) + row.minor);
    items.push({ kind: 'row', key: row.key, row, first });
  }
  close();
  return items;
}

export interface ResultOption {
  key: string;
  /** null for Personal (the screen words it). */
  label: string | null;
  count: number;
}

/** The source chips: Personal first when present, then groups by how many rows they hold. */
export function sourceOptions(rows: readonly AskResultRow[]): ResultOption[] {
  const map = new Map<string, ResultOption>();
  for (const row of rows) {
    const key = row.groupId ?? 'personal';
    const opt = map.get(key);
    if (opt) opt.count++;
    else map.set(key, { key, label: row.groupId ? (row.groupName ?? '') : null, count: 1 });
  }
  return [...map.values()].sort((a, b) =>
    a.key === 'personal'
      ? -1
      : b.key === 'personal'
        ? 1
        : b.count - a.count || (a.label ?? '').localeCompare(b.label ?? ''),
  );
}

/** The category chips, the most used first. */
export function categoryOptions(rows: readonly AskResultRow[]): ResultOption[] {
  const map = new Map<string, ResultOption>();
  for (const row of rows) {
    const opt = map.get(row.category);
    if (opt) opt.count++;
    else map.set(row.category, { key: row.category, label: row.categoryName, count: 1 });
  }
  return [...map.values()].sort(
    (a, b) => b.count - a.count || (a.label ?? '').localeCompare(b.label ?? ''),
  );
}
