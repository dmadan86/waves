/**
 * Ask Waves for a big list: the summary card (buckets, folding, totals, the
 * latest rows), the "See all" request round trip, and the results screen's pure
 * filters at 10,000 rows.
 */

import { describe, expect, it, vi } from 'vitest';

import type { PersonalTxn, SpendQuery, SpendRow } from '@waves/core';

import { STRINGS_BY_LANGUAGE } from '../src/i18n';
import { answerRequest, type AskData } from '../src/lib/ask/answer';
import {
  BUCKET_LIMIT,
  categoryOptions,
  decodeListRequest,
  decodeResultsRequest,
  encodeListRequest,
  filterResults,
  LATEST_LIMIT,
  MAX_REQUEST_LENGTH,
  NO_FILTER,
  resultItems,
  resultTotals,
  sourceOptions,
  SUMMARY_THRESHOLD,
  summaryList,
  toResultRows,
  viewerShareKeys,
  type SummaryListCard,
} from '../src/lib/ask/bigList';
import { baseQuery } from '../src/lib/ask/route';
import {
  catalogKeyFor,
  compactMoney,
  storedCategoryKey,
  type AnswerGroupInput,
} from '../src/lib/assistantAnswers';

vi.mock('react-native', () => ({}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const TODAY = '2026-10-19';
const t = STRINGS_BY_LANGUAGE.en;
const query: SpendQuery = {
  metric: 'sum',
  period: { from: '2026-10-01', to: '2026-10-31' },
  periodKey: 'thisMonth',
  assumedPeriod: false,
};
const labelFor = (c: string | null, snap: string | null): string => snap ?? c ?? 'Uncategorised';

function row(over: Partial<SpendRow> & { id: string }): SpendRow {
  return {
    currency: 'INR',
    minor: 10000n,
    description: `Row ${over.id}`,
    date: '2026-10-10',
    source: 'personal',
    category: 'food',
    ...over,
  };
}

function groupRow(id: string, groupId: string, minor: bigint, over: Partial<SpendRow> = {}) {
  return row({ id, groupId, groupName: `Group ${groupId}`, source: 'group', minor, ...over });
}

const build = (rows: SpendRow[], q: SpendQuery = query): SummaryListCard =>
  summaryList(rows, { query: q, text: 'x', seeAllLabel: 'See', categoryKey: null, labelFor });

const sumOf = (card: SummaryListCard, currency: string): bigint =>
  card.buckets.reduce(
    (s, b) => s + BigInt(b.amounts.find((a) => a.currency === currency)?.minor ?? '0'),
    0n,
  );

describe('summaryList: the big-list card', () => {
  it('buckets by source: Personal and each group, biggest first, with Go links', () => {
    const card = build([
      row({ id: 'p1', minor: 5000n }),
      row({ id: 'p2', minor: 7000n }),
      groupRow('e1', 'g1', 30000n),
      groupRow('e2', 'g2', 1000n),
    ]);
    expect(card.mode).toBe('source');
    expect(card.buckets.map((b) => [b.key, b.amounts[0]!.minor, b.count])).toEqual([
      ['g:g1', '30000', 1],
      ['personal', '12000', 2],
      ['g:g2', '1000', 1],
    ]);
    // A group's ledger cannot hold to the question's dates: Go opens the results at that group.
    expect(card.buckets[0]!.link.pathname).toBe('/ask/results');
    expect(decodeResultsRequest(card.buckets[0]!.link.params.req)).toMatchObject({
      query: { period: query.period },
      source: 'g1',
      category: null,
    });
    // Personal with only dates: the ledger shows exactly these rows.
    expect(card.buckets[1]!.link).toEqual({
      label: '',
      pathname: '/personal/transactions',
      params: { kind: 'expense', loans: 'none', from: '2026-10-01', to: '2026-10-31' },
    });
    expect(card.buckets[1]!.label).toBeNull();
    expect(card.buckets[0]!.label).toBe('Group g1');
  });

  it('folds everything past the top four into "Other groups (n)", totals unchanged', () => {
    const rows = [row({ id: 'p', minor: 100n })];
    for (let g = 1; g <= 8; g++) rows.push(groupRow(`e${g}`, `g${g}`, BigInt(g * 1000)));
    const card = build(rows);
    expect(card.buckets).toHaveLength(BUCKET_LIMIT + 1);
    const rest = card.buckets[BUCKET_LIMIT]!;
    expect(rest).toMatchObject({ kind: 'rest', folded: 5, count: 5 });
    expect(rest.link.pathname).toBe('/ask/results');
    expect(card.buckets.slice(0, 4).map((b) => b.key)).toEqual(['g:g8', 'g:g7', 'g:g6', 'g:g5']);
    expect(sumOf(card, 'INR')).toBe(BigInt(card.totals[0]!.minor));
    expect(card.totals[0]!.minor).toBe(String(100 + 36000));
    expect(card.count).toBe(9);
  });

  it('five buckets show as five (folding one would save nothing)', () => {
    const rows = [1, 2, 3, 4, 5].map((g) => groupRow(`e${g}`, `g${g}`, BigInt(g)));
    expect(build(rows).buckets.every((b) => b.kind === 'group')).toBe(true);
  });

  it('one source and no category named: buckets by category, Go opens that slice', () => {
    const rows = [
      groupRow('e1', 'g1', 500n, { category: 'food' }),
      groupRow('e2', 'g1', 900n, { category: 'travel' }),
      groupRow('e3', 'g1', 100n, { category: null }),
    ];
    const card = build(rows);
    expect(card.mode).toBe('category');
    expect(card.buckets.map((b) => b.key)).toEqual(['c:travel', 'c:food', 'c:']);
    expect(card.buckets[0]!.link.pathname).toBe('/ask/results');
    expect(decodeResultsRequest(card.buckets[0]!.link.params.req)).toMatchObject({
      source: 'g1',
      category: 'travel',
    });
    expect(decodeResultsRequest(card.buckets[2]!.link.params.req)).toMatchObject({
      source: 'g1',
      category: '',
    });
    // Personal only: the ledger, narrowed to the stored category (or uncategorised).
    const mine = build([
      row({ id: 'p1', category: 'food' }),
      row({ id: 'p2', category: null, minor: 1n }),
    ]);
    expect(mine.buckets[0]!.link).toMatchObject({
      pathname: '/personal/transactions',
      params: { category: 'food', loans: 'none' },
    });
    expect(mine.buckets[1]!.link.params).toMatchObject({ uncategorized: '1' });
    // A category was named: stay by source.
    expect(build(rows, { ...query, category: 'food' }).mode).toBe('source');
  });

  it('a filter the ledger cannot apply sends Go to the results at that bucket', () => {
    const rows = [row({ id: 'p1' }), groupRow('e1', 'g1', 500n)];
    for (const extra of [{ merchant: 'Swiggy' }, { person: 'Ravi' }] as const) {
      const card = build(rows, { ...query, ...extra });
      const personal = card.buckets.find((b) => b.kind === 'personal')!;
      expect(personal.link.pathname).toBe('/ask/results');
      expect(decodeResultsRequest(personal.link.params.req)).toMatchObject({
        query: extra,
        source: 'personal',
      });
    }
    // A category the ledger does not store (unresolved): results, not a wrong ledger filter.
    const unresolved = summaryList(rows, {
      query: { ...query, category: 'gizmos' },
      text: 'x',
      seeAllLabel: 'See',
      categoryKey: null,
      labelFor,
    });
    expect(unresolved.buckets.find((b) => b.kind === 'personal')!.link.pathname).toBe(
      '/ask/results',
    );
    // A resolved one: the ledger, with the stored key.
    const resolved = summaryList(rows, {
      query: { ...query, category: 'Food & drink' },
      text: 'x',
      seeAllLabel: 'See',
      categoryKey: 'food',
      labelFor,
    });
    expect(resolved.buckets.find((b) => b.kind === 'personal')!.link).toMatchObject({
      pathname: '/personal/transactions',
      params: { category: 'food' },
    });
  });

  it('marks group rows that are my share of a bigger bill', () => {
    const groups: AnswerGroupInput[] = [
      {
        id: 'g1',
        name: 'Goa',
        archived: false,
        myMemberIds: ['me'],
        expenses: [
          {
            id: 'split',
            deleted: false,
            description: 'Dinner',
            notes: null,
            payee: null,
            category: 'food',
            categoryLabel: null,
            date: '2026-10-10',
            currency: 'INR',
            shares: [
              { memberId: 'me', amount: '500' },
              { memberId: 'ann', amount: '500' },
            ],
            memberNames: [],
          },
          {
            id: 'solo',
            deleted: false,
            description: 'Taxi',
            notes: null,
            payee: null,
            category: 'travel',
            categoryLabel: null,
            date: '2026-10-11',
            currency: 'INR',
            shares: [{ memberId: 'me', amount: '300' }],
            memberNames: [],
          },
        ],
      },
    ];
    const shares = viewerShareKeys(groups);
    expect([...shares]).toEqual(['g1:split']);
    const rows = [groupRow('split', 'g1', 500n), groupRow('solo', 'g1', 300n), row({ id: 'p' })];
    const card = summaryList(rows, {
      query,
      text: 'x',
      seeAllLabel: 'See',
      categoryKey: null,
      labelFor,
      shares,
    });
    const byId = new Map(card.latest.map((l) => [l.id, l]));
    expect(byId.get('split')!.share).toBe(true);
    expect(byId.get('solo')!.share).toBeUndefined();
    expect(byId.get('p')!.share).toBeUndefined();
    const results = toResultRows(rows, labelFor, shares);
    expect(results.filter((r) => r.share).map((r) => r.id)).toEqual(['split']);
  });

  it('never adds across currencies; each currency keeps its own exponent', () => {
    const card = build([
      row({ id: 'a', minor: 1500n, currency: 'JPY' }),
      row({ id: 'b', minor: 250n, currency: 'JPY' }),
      groupRow('c', 'g1', 12345n, { currency: 'KWD' }),
      groupRow('d', 'g1', 99n, { currency: 'USD' }),
    ]);
    expect(card.totals).toEqual([
      { currency: 'KWD', minor: '12345' },
      { currency: 'JPY', minor: '1750' },
      { currency: 'USD', minor: '99' },
    ]);
    for (const c of ['JPY', 'KWD', 'USD']) {
      expect(sumOf(card, c)).toBe(BigInt(card.totals.find((x) => x.currency === c)!.minor));
    }
    // Minor units stay minor: ¥1,750 (exponent 0), KWD 12.345 (exponent 3).
    expect(compactMoney(1750n, 'JPY', 'en-US')).toContain('1,750');
    expect(compactMoney(12345n, 'KWD', 'en-US')).toContain('12.345');
  });

  it('keeps the latest five, newest first, and the date range', () => {
    const rows = Array.from({ length: 30 }, (_, i) =>
      row({
        id: `r${String(i).padStart(2, '0')}`,
        date: `2026-10-${String(1 + (i % 28)).padStart(2, '0')}`,
      }),
    );
    const card = build(rows);
    expect(card.latest).toHaveLength(LATEST_LIMIT);
    expect(card.latest.map((l) => l.date)).toEqual([
      '2026-10-28',
      '2026-10-27',
      '2026-10-26',
      '2026-10-25',
      '2026-10-24',
    ]);
    expect(card.latest[0]).toMatchObject({ id: 'r27', groupId: null });
    expect([card.first, card.last]).toEqual(['2026-10-01', '2026-10-28']);
  });

  it('the "See all" link carries the question', () => {
    const card = build([row({ id: 'a' })], { ...query, category: 'food' });
    expect(card.seeAll.pathname).toBe('/ask/results');
    expect(decodeListRequest(card.seeAll.params.req)).toMatchObject({
      period: query.period,
      category: 'food',
    });
  });
});

describe('the list card picks rows or a summary by size', () => {
  const txn = (i: number): PersonalTxn => ({
    id: `t${i}`,
    kind: 'expense',
    amount: BigInt(1000 + i),
    date: `2026-10-${String(1 + (i % 19)).padStart(2, '0')}`,
    currency: 'INR',
    category: 'food',
    note: `Lunch ${i}`,
    loanId: null,
    recurringId: null,
  });
  const data = (n: number): AskData => ({
    answer: {
      today: TODAY,
      locale: 'en-IN',
      strings: t.voice,
      categoryNames: t.categories,
      data: {
        txns: Array.from({ length: n }, (_, i) => txn(i)),
        budgets: [],
        groups: [],
        catalog: [],
      },
    },
    people: [],
    groupNets: [],
    groupNames: [],
    bills: [],
    strings: t.askChat,
  });

  it(`up to ${SUMMARY_THRESHOLD} rows: the rows themselves`, () => {
    const card = answerRequest({ kind: 'list', query: baseQuery(TODAY) }, data(SUMMARY_THRESHOLD));
    expect(card.kind).toBe('rows');
  });

  it('more: the summary card, with every row counted', () => {
    const card = answerRequest(
      { kind: 'list', query: baseQuery(TODAY) },
      data(SUMMARY_THRESHOLD + 1),
    );
    expect(card.kind).toBe('summaryList');
    if (card.kind !== 'summaryList') return;
    expect(card.count).toBe(SUMMARY_THRESHOLD + 1);
    // One source (Personal), no category named: by category.
    expect(card.mode).toBe('category');
    expect(card.buckets[0]!.label).toBe(t.categories.food);
    expect(card.buckets[0]!.link.params).toMatchObject({ category: 'food' });
  });
});

describe('the "See all" request', () => {
  it('round-trips', () => {
    const q: SpendQuery = {
      ...query,
      periodKey: 'range',
      category: 'food',
      group: 'Goa trip',
      merchant: 'Swiggy',
      person: 'Ravi',
    };
    expect(decodeListRequest(encodeListRequest(q))).toEqual(q);
    expect(decodeListRequest(encodeListRequest(query))).toEqual(query);
  });

  it('rejects anything that is not exactly a list question', () => {
    const good = JSON.parse(encodeListRequest(query)) as Record<string, unknown>;
    const bad: unknown[] = [
      undefined,
      '',
      'not json',
      '[]',
      'null',
      '42',
      JSON.stringify({ ...good, v: 2 }),
      JSON.stringify({ ...good, kind: 'spend' }),
      JSON.stringify({ ...good, from: '2026-02-30' }),
      JSON.stringify({ ...good, from: '2026-11-01' }),
      JSON.stringify({ ...good, to: 'tomorrow' }),
      JSON.stringify({ ...good, periodKey: 'forever' }),
      JSON.stringify({ ...good, category: 7 }),
      JSON.stringify({ ...good, group: '' }),
      JSON.stringify({ ...good, merchant: 'x'.repeat(81) }),
      JSON.stringify({ ...good, person: 'a\u0000b' }),
      JSON.stringify({ ...good, pad: 'x'.repeat(MAX_REQUEST_LENGTH) }),
      ['array'],
    ];
    for (const raw of bad) expect(decodeListRequest(raw), String(raw)).toBeNull();
  });

  it('carries the view a Go opens at, and rejects a bad one', () => {
    const raw = encodeListRequest(query, { source: 'g1', category: '' });
    expect(decodeResultsRequest(raw)).toEqual({ query, source: 'g1', category: '' });
    expect(decodeResultsRequest(encodeListRequest(query))).toEqual({
      query,
      source: null,
      category: null,
    });
    const good = JSON.parse(raw) as Record<string, unknown>;
    for (const bad of [{ src: 5 }, { src: '' }, { src: 'x'.repeat(81) }, { cat: 3 }]) {
      expect(
        decodeResultsRequest(JSON.stringify({ ...good, ...bad })),
        JSON.stringify(bad),
      ).toBeNull();
    }
  });

  it('ignores unknown keys and never trusts a metric from the link', () => {
    const raw = JSON.stringify({ ...JSON.parse(encodeListRequest(query)), metric: 'max', x: 1 });
    expect(decodeListRequest(raw)).toEqual(query);
  });
});

describe('the results screen at 10,000 rows', () => {
  const N = 10_000;
  const cats = ['food', 'travel', 'shopping', null, 'bills'];
  const rows: SpendRow[] = Array.from({ length: N }, (_, i) => {
    const day = `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`;
    const base = {
      id: `x${i}`,
      minor: BigInt(100 + (i % 997)),
      description: i % 50 === 0 ? `Coffee at Blue Tokai ${i}` : `Expense ${i}`,
      date: day,
      category: cats[i % cats.length]!,
      currency: i % 100 === 0 ? 'USD' : 'INR',
    };
    return i % 3 === 0
      ? row({ ...base, source: 'personal' })
      : row({ ...base, source: 'group', groupId: `g${i % 7}`, groupName: `Trip ${i % 7}` });
  });

  it('shapes, filters and searches correctly and fast', () => {
    const start = performance.now();
    const shaped = toResultRows(rows, labelFor);
    const all = filterResults(shaped, NO_FILTER);
    const personal = filterResults(shaped, { source: 'personal', category: null, needle: '' });
    const g3food = filterResults(shaped, { source: 'g3', category: 'food', needle: '' });
    const uncategorised = filterResults(shaped, { source: 'all', category: '', needle: '' });
    const coffee = filterResults(shaped, {
      source: 'all',
      category: null,
      needle: '  BLUE tokai ',
    });
    const items = resultItems(personal);
    const totals = resultTotals(shaped);
    const sources = sourceOptions(shaped);
    const categories = categoryOptions(shaped);
    const elapsed = performance.now() - start;

    expect(shaped).toHaveLength(N);
    expect(all).toBe(shaped);
    // Newest first, stable.
    for (let i = 1; i < shaped.length; i++)
      expect(shaped[i - 1]!.date >= shaped[i]!.date).toBe(true);
    expect(new Set(shaped.map((r) => r.key)).size).toBe(N);

    expect(personal).toHaveLength(rows.filter((r) => r.source === 'personal').length);
    expect(personal.every((r) => r.groupId === null)).toBe(true);
    expect(g3food.every((r) => r.groupId === 'g3' && r.category === 'food')).toBe(true);
    expect(g3food).toHaveLength(
      rows.filter((r) => r.groupId === 'g3' && r.category === 'food').length,
    );
    expect(uncategorised).toHaveLength(rows.filter((r) => r.category === null).length);
    expect(uncategorised[0]!.categoryName).toBe('Uncategorised');
    expect(coffee).toHaveLength(N / 50);

    // Day headings: one per distinct day, each before its rows, with that day's total.
    const days = items.filter((i) => i.kind === 'day');
    expect(days).toHaveLength(new Set(personal.map((r) => r.date)).size);
    expect(items).toHaveLength(personal.length + days.length);
    expect(items[0]!.kind).toBe('day');
    const firstDay = items[0]!.kind === 'day' ? items[0] : null;
    const dayRows = personal.filter((r) => r.date === firstDay!.date);
    expect(firstDay!.amounts.reduce((s, a) => s + BigInt(a.minor), 0n)).toBe(
      dayRows.reduce((s, r) => s + r.minor, 0n),
    );

    const want = (c: string) =>
      rows.filter((r) => r.currency === c).reduce((s, r) => s + r.minor, 0n);
    expect(totals).toEqual([
      { currency: 'INR', minor: want('INR').toString() },
      { currency: 'USD', minor: want('USD').toString() },
    ]);
    expect(sources[0]!.key).toBe('personal');
    expect(sources).toHaveLength(8);
    expect(sources.reduce((s, o) => s + o.count, 0)).toBe(N);
    expect(categories.reduce((s, o) => s + o.count, 0)).toBe(N);

    expect(elapsed).toBeLessThan(200);
  });

  it('the summary card over 10,000 rows stays linear', () => {
    const start = performance.now();
    const card = build(rows);
    const elapsed = performance.now() - start;
    expect(card.count).toBe(N);
    expect(card.buckets).toHaveLength(BUCKET_LIMIT + 1);
    expect(sumOf(card, 'INR')).toBe(BigInt(card.totals.find((a) => a.currency === 'INR')!.minor));
    expect(card.latest).toHaveLength(LATEST_LIMIT);
    expect(elapsed).toBeLessThan(200);
  });
});

describe('the category the ledger stores', () => {
  const custom = [{ key: 'tag-pets', label: 'Pets', builtinId: null }];

  it('resolves a built-in by id or by label, and a custom tag by label', () => {
    expect(storedCategoryKey({ ...query, category: 'food' }, [])).toBe('food');
    expect(storedCategoryKey({ ...query, category: 'Food & drink' }, [])).toBe('food');
    expect(storedCategoryKey({ ...query, category: 'food & DRINK' }, [])).toBe('food');
    expect(storedCategoryKey({ ...query, category: 'pets' }, custom)).toBe('tag-pets');
    expect(storedCategoryKey(query, [])).toBeNull();
  });

  it('is null for words that match nothing stored; the Spending link keeps the words', () => {
    expect(storedCategoryKey({ ...query, category: 'gizmos' }, custom)).toBeNull();
    expect(catalogKeyFor({ ...query, category: 'gizmos' }, custom)).toBe('gizmos');
    expect(catalogKeyFor({ ...query, category: 'Food & drink' }, [])).toBe('food');
  });
});
