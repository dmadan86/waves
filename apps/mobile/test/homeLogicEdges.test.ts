import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PersonalBudget, PersonalTxn } from '@waves/core';

import { collectPay } from '../src/lib/homeCollectPay';
import { homeSpending } from '../src/lib/homeSpending';
import {
  attentionNeeds,
  NEEDS_LIMIT,
  rankNeeds,
  type BillNeed,
  type PersonNeed,
} from '../src/lib/homeToday';

const row = (key: string, currency: string, net: string | bigint, is_demo?: boolean) => ({
  person_key: key,
  currency,
  net,
  is_demo,
});

describe('collectPay edges', () => {
  it('is all zero for empty data', () => {
    expect(collectPay([], 'INR')).toEqual({
      collect: { amount: 0n, people: 0 },
      pay: { amount: 0n, people: 0 },
      others: [],
    });
  });

  it('matches the headline currency case-insensitively, both ways', () => {
    const r = collectPay([row('a', 'inr', 500n), row('b', 'Inr', '-200')], 'INR');
    expect(r.collect).toEqual({ amount: 500n, people: 1 });
    expect(r.pay).toEqual({ amount: 200n, people: 1 });
    expect(r.others).toEqual([]);
    expect(collectPay([row('a', 'INR', 500n)], 'inr').collect.amount).toBe(500n);
  });

  it('skips zero nets and demo rows', () => {
    const r = collectPay(
      [row('a', 'INR', 0n), row('b', 'INR', '0'), row('c', 'INR', 900n, true)],
      'INR',
    );
    expect(r.collect.people + r.pay.people).toBe(0);
    expect(r.others).toEqual([]);
  });

  it('never sums other currencies into the headline tiles, and merges mixed-case codes', () => {
    const r = collectPay(
      [row('a', 'INR', 100n), row('b', 'usd', 50n), row('c', 'USD', -20n), row('d', 'Usd', 5n)],
      'INR',
    );
    expect(r.collect).toEqual({ amount: 100n, people: 1 });
    expect(r.pay).toEqual({ amount: 0n, people: 0 });
    expect(r.others).toEqual([{ currency: 'USD', owed: 55n, owing: 20n }]);
  });

  it('keeps each other currency on its own line, all amounts positive', () => {
    const r = collectPay([row('a', 'usd', -10n), row('b', 'EUR', 7n), row('c', 'gbp', 3n)], 'INR');
    expect(r.others.map((o) => o.currency)).toEqual(['EUR', 'GBP', 'USD']);
    for (const o of r.others) {
      expect(o.owed).toBeGreaterThanOrEqual(0n);
      expect(o.owing).toBeGreaterThanOrEqual(0n);
    }
    expect(r.collect.amount + r.pay.amount).toBe(0n);
  });

  it('counts people, not rows, per side of the headline currency', () => {
    const r = collectPay([row('a', 'INR', 10n), row('b', 'INR', 20n), row('c', 'INR', -5n)], 'INR');
    expect(r.collect).toEqual({ amount: 30n, people: 2 });
    expect(r.pay).toEqual({ amount: 5n, people: 1 });
  });
});

const txn = (
  id: string,
  amount: bigint,
  category: string | null,
  date: string,
  over: Record<string, unknown> = {},
): PersonalTxn =>
  ({
    id,
    kind: 'expense',
    amount,
    currency: 'INR',
    category,
    note: null,
    date,
    loanId: null,
    recurringId: null,
    ...over,
  }) as PersonalTxn;
const budget = (limit: bigint, over: Partial<PersonalBudget> = {}): PersonalBudget => ({
  id: 'b',
  category: null,
  limit,
  currency: 'INR',
  ...over,
});

describe('homeSpending edges', () => {
  const nov = (amount: bigint) => [txn('n', amount, 'food', '2026-11-05')];

  it('is empty and null-safe with no data', () => {
    expect(homeSpending([], [], '2026-11', 'INR')).toEqual({
      delta: null,
      budget: null,
      top: [],
      more: false,
    });
  });

  it('draws no ring for a zero (or negative) overall budget', () => {
    expect(homeSpending(nov(500n), [budget(0n)], '2026-11', 'INR').budget).toBeNull();
    expect(homeSpending(nov(500n), [budget(-100n)], '2026-11', 'INR').budget).toBeNull();
  });

  it('ignores category budgets and other-currency budgets', () => {
    const bs = [budget(1000n, { category: 'food' }), budget(1000n, { currency: 'USD' })];
    expect(homeSpending(nov(500n), bs, '2026-11', 'INR').budget).toBeNull();
  });

  it('within budget: rounded percent, nothing over', () => {
    const r = homeSpending(nov(333n), [budget(1000n)], '2026-11', 'INR').budget;
    expect(r).toEqual({ limit: 1000n, percent: 33, over: 0n });
  });

  it('exactly at the limit is 100% and not over', () => {
    const r = homeSpending(nov(1000n), [budget(1000n)], '2026-11', 'INR').budget;
    expect(r).toMatchObject({ percent: 100, over: 0n });
  });

  it('percent is uncapped past the limit and over is the excess', () => {
    const r = homeSpending(nov(3760n), [budget(1000n)], '2026-11', 'INR').budget;
    expect(r).toEqual({ limit: 1000n, percent: 376, over: 2760n });
  });

  it('a budget with no spend is 0%', () => {
    expect(homeSpending([], [budget(1000n)], '2026-11', 'INR').budget).toMatchObject({
      percent: 0,
      over: 0n,
    });
  });

  it('delta is positive when spending rose, negative when it fell', () => {
    const up = [txn('a', 500n, 'food', '2026-11-02'), txn('b', 200n, 'food', '2026-10-02')];
    const down = [txn('a', 100n, 'food', '2026-11-02'), txn('b', 400n, 'food', '2026-10-02')];
    expect(homeSpending(up, [], '2026-11', 'INR').delta).toBe(300n);
    expect(homeSpending(down, [], '2026-11', 'INR').delta).toBe(-300n);
  });

  it('delta is 0n (not null) when last month had spend but nothing changed', () => {
    const same = [txn('a', 200n, 'food', '2026-11-02'), txn('b', 200n, 'food', '2026-10-02')];
    expect(homeSpending(same, [], '2026-11', 'INR').delta).toBe(0n);
  });

  it('delta is null when last month is empty', () => {
    expect(homeSpending(nov(500n), [], '2026-11', 'INR').delta).toBeNull();
  });

  it('delta excludes invested money on both sides', () => {
    const t = [
      txn('a', 500n, 'food', '2026-11-02'),
      txn('b', 9000n, 'inv.mf', '2026-11-03'),
      txn('c', 200n, 'food', '2026-10-02'),
      txn('d', 4000n, 'inv.mf', '2026-10-03'),
    ];
    expect(homeSpending(t, [], '2026-11', 'INR').delta).toBe(300n);
  });

  it('invested money does not count toward the budget share', () => {
    const t = [txn('a', 500n, 'food', '2026-11-02'), txn('b', 9000n, 'inv.mf', '2026-11-03')];
    expect(homeSpending(t, [budget(1000n)], '2026-11', 'INR').budget?.percent).toBe(50);
  });

  it('ignores other currencies in the budget share', () => {
    const t = [
      txn('a', 500n, 'food', '2026-11-02'),
      txn('b', 99999n, 'food', '2026-11-02', { currency: 'USD' }),
    ];
    expect(homeSpending(t, [budget(1000n)], '2026-11', 'INR').budget?.percent).toBe(50);
  });
});

// The ring label rule lives inline in the card; pin the rule and the source line.
const ringLabel = (hidden: boolean, percent: number) => (hidden ? '••' : `${percent}%`);

describe('budget ring label', () => {
  it('hidden shows bullets, even over budget; otherwise the uncapped percent', () => {
    expect(ringLabel(true, 40)).toBe('••');
    expect(ringLabel(true, 376)).toBe('••');
    expect(ringLabel(false, 40)).toBe('40%');
    expect(ringLabel(false, 376)).toBe('376%');
  });

  it('the card still implements exactly this rule', () => {
    const src = readFileSync(
      new URL('../src/components/home/HomeSpendingCard.tsx', import.meta.url),
      'utf8',
    );
    expect(src).toContain("{hidden ? '••' : `${s.budget.percent}%`}");
    expect(src).toContain('const over = (s.budget?.over ?? 0n) > 0n;');
  });
});

const bill = (
  key: string,
  inDays: number,
  source: 'personal' | 'group' = 'personal',
): BillNeed => ({
  key,
  source,
  title: key,
  amount: 100n,
  currency: 'INR',
  inDays,
  date: '2026-11-21',
  ruleId: key,
});
const person = (key: string, amount: bigint): PersonNeed => ({
  key,
  name: key,
  amount,
  currency: 'INR',
  groupId: 'g',
  memberId: key,
  personKey: key,
});

describe('Home badge count equals the See-all list', () => {
  const seeAll = (n: ReturnType<typeof rankNeeds>['items']) =>
    attentionNeeds(n, Infinity).items.length;

  it('bills mode: total counts every due bill, ignoring the Home cap', () => {
    const ranked = rankNeeds(
      {
        bills: [
          bill('a', -2),
          bill('b', 0),
          bill('c', 1),
          bill('d', 3),
          bill('e', 2),
          bill('far', 9),
        ],
        owedToYou: [person('p', 50n)],
        youOwe: [],
        reviewCount: 2,
      },
      Infinity,
    ).items;
    const home = attentionNeeds(ranked);
    expect(home.items).toHaveLength(NEEDS_LIMIT);
    expect(home.total).toBe(5);
    expect(home.total).toBe(seeAll(ranked));
    expect(home.items.every((n) => n.bill)).toBe(true);
  });

  it('people mode: with no due bill, people and review fill the pool', () => {
    const ranked = rankNeeds(
      {
        bills: [bill('far', 10)],
        owedToYou: [person('a', 5n), person('b', 9n)],
        youOwe: [person('c', 1n), person('z', 0n)],
        reviewCount: 3,
      },
      Infinity,
    ).items;
    const home = attentionNeeds(ranked);
    expect(home.items.map((n) => n.key)).toEqual(['owed:b', 'owed:a', 'owe:c']);
    expect(home.total).toBe(4); // b, a, c, review; zero amount skipped
    expect(home.total).toBe(seeAll(ranked));
  });

  it('caps only on Home: the uncapped call never truncates', () => {
    const bills = Array.from({ length: 7 }, (_, i) => bill(`b${i}`, i % 4));
    const ranked = rankNeeds({ bills, owedToYou: [], youOwe: [], reviewCount: 0 }, Infinity).items;
    expect(ranked).toHaveLength(7);
    expect(attentionNeeds(ranked).items).toHaveLength(NEEDS_LIMIT);
    expect(attentionNeeds(ranked, Infinity).items).toHaveLength(7);
  });

  it('rankNeeds default cap is Home-only but total stays full', () => {
    const r = rankNeeds({
      bills: [bill('a', -1), bill('b', 0), bill('c', 1), bill('d', 2)],
      owedToYou: [],
      youOwe: [],
      reviewCount: 0,
    });
    expect(r.items).toHaveLength(NEEDS_LIMIT);
    expect(r.total).toBe(4);
  });

  it('is empty for empty data', () => {
    const r = rankNeeds({ bills: [], owedToYou: [], youOwe: [], reviewCount: 0 });
    expect(r).toEqual({ items: [], total: 0 });
    expect(attentionNeeds(r.items)).toEqual({ items: [], total: 0 });
  });

  it('negative and zero person amounts and review counts never qualify', () => {
    const r = rankNeeds({
      bills: [],
      owedToYou: [person('n', -5n), person('z', 0n)],
      youOwe: [person('m', -1n)],
      reviewCount: -1,
    });
    expect(r.total).toBe(0);
  });

  it('overdue sorts before soon, then by days, ties by key', () => {
    const ranked = rankNeeds(
      {
        bills: [bill('b', 1), bill('a', 1), bill('o', -5), bill('s', 0)],
        owedToYou: [],
        youOwe: [],
        reviewCount: 0,
      },
      Infinity,
    ).items;
    expect(ranked.map((n) => n.key)).toEqual(['o', 's', 'a', 'b']);
    expect(ranked.map((n) => n.kind)).toEqual(['overdue', 'soon', 'soon', 'soon']);
  });
});
