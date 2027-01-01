import { describe, expect, it } from 'vitest';

import { e2ee, Frequency, type Goal } from '@waves/core';

import { recurringPayEn } from '../src/i18n/recurringPay';
import { frequencyParam } from '../src/lib/frequencyLabel';
import { decodeGoal, encodeGoal, goalRatio, goalsByDate, rebaseGoal } from '../src/lib/goals';
import { newRuleDraft } from '../src/lib/groupRecurringEdit';
import { BRAND_MARKS } from '../src/lib/recurringPayments/brandMarks';
import { popularServices, serviceNamed, SERVICES } from '../src/lib/recurringPayments/catalog';
import { LENDERS, LOAN_CHOICES, loanMark, PLATFORMS } from '../src/lib/recurringPayments/lenders';
import {
  fold,
  offeredIn,
  pickFrom,
  type Choice,
  type Labels,
} from '../src/lib/recurringPayments/marks';
import { personalPayments, spacePayments } from '../src/lib/recurringPayments/summary';

const labels = recurringPayEn.services;

describe('the catalogs', () => {
  const all: readonly (readonly [string, readonly Choice[], Labels])[] = [
    ['payments', SERVICES, labels],
    ['loan kinds', LOAN_CHOICES, recurringPayEn.loans.kinds],
    ['lenders', LENDERS, {}],
    ['platforms', PLATFORMS, {}],
  ];

  it.each(all)('%s: unique ids and names, valid countries, drawable marks', (_, choices, names) => {
    expect(new Set(choices.map((c) => c.id)).size).toBe(choices.length);
    const shown = choices.map((c) => fold(c.name ?? names[c.id] ?? ''));
    expect(shown.every(Boolean)).toBe(true);
    expect(new Set(shown).size).toBe(choices.length);
    for (const c of choices) {
      for (const code of [...(c.only ?? []), ...(c.except ?? [])])
        expect(code).toMatch(/^[A-Z]{2}$/);
      if (c.mark.kind === 'brand') expect(BRAND_MARKS[c.mark.brand]?.path, c.id).toMatch(/^[Mm]/);
      if (c.mark.kind === 'text') {
        expect([...c.mark.text].length).toBeLessThanOrEqual(5);
        expect(c.mark.bg + c.mark.fg).toMatch(/^(#[0-9A-F]{6}){2}$/);
      }
    }
  });

  it('ships no mark that nothing draws', () => {
    const used = new Set(
      all.flatMap(([, choices]) =>
        choices.flatMap((c) => (c.mark.kind === 'brand' ? [c.mark.brand as string] : [])),
      ),
    );
    expect(Object.keys(BRAND_MARKS).filter((k) => !used.has(k))).toEqual([]);
  });

  it('browses what is sold here', () => {
    const ids = (c: string | null) => pickFrom(SERVICES, c, '', labels).map((s) => s.id);
    expect(ids('IN')).toContain('jio');
    expect(ids('IN')).not.toContain('hulu');
    expect(ids('us')).toContain('hulu');
    // Nobody knows the country: nothing that is missing somewhere.
    for (const c of pickFrom(SERVICES, null, '', labels))
      expect(c.only ?? c.except).toBeUndefined();
    expect(ids('US')).not.toContain('jio');
    expect(ids(null)).toContain('netflix');
    expect(ids(null)).not.toContain('jio');
  });

  it('searches the whole world, this country first, accents ignored', () => {
    const find = (q: string, c: string) => pickFrom(SERVICES, c, q, labels).map((s) => s.id);
    expect(find(' NETF ', 'IN')).toEqual(['netflix']);
    expect(find('jio', 'US')).toContain('jio');
    expect(find('smart', 'BR')[0]).toBe('smartfit');
    expect(find('zzz', 'IN')).toEqual([]);
    expect(pickFrom(LENDERS, 'GB', 'itau', {}).map((l) => l.id)).toEqual(['itau']);
  });

  it.each(['IN', 'US', 'GB', 'DE', 'FR', 'BR', 'AE', 'NG', 'JP', 'ID', 'AU', 'CN', 'IS', null])(
    'shows twelve different services on the first page in %s',
    (country) => {
      const popular = popularServices(country);
      expect(new Set(popular.map((s) => s.id)).size).toBe(12);
      expect(popular.every((s) => offeredIn(s, country))).toBe(true);
    },
  );

  it("keeps the first page's local places for this country", () => {
    const ids = (c: string) => popularServices(c).map((s) => s.id);
    expect(ids('IN')).toEqual(expect.arrayContaining(['jiohotstar', 'jio', 'airtel']));
    expect(ids('US')).toEqual(expect.arrayContaining(['hulu', 'verizon', 'tmobile']));
  });

  it('recognises a rule by its exact name only', () => {
    expect(serviceNamed(' netflix ', labels)?.id).toBe('netflix');
    expect(serviceNamed('Rent', labels)?.id).toBe('rent');
    expect(serviceNamed('Rent a car', labels)).toBeNull();
    expect(serviceNamed(null, labels)).toBeNull();
  });

  it('gives a loan its lender, else its kind, else nothing', () => {
    expect(loanMark({ counterpart: 'hsbc', kind: 'bank' })).toEqual({
      kind: 'brand',
      brand: 'hsbc',
    });
    expect(loanMark({ counterpart: 'My bank', kind: 'bank', loanType: 'home' })).toEqual({
      kind: 'icon',
      icon: 'home-outline',
    });
    expect(loanMark({ counterpart: 'Sam' })).toEqual({ kind: 'icon', icon: 'people-outline' });
    expect(loanMark({ counterpart: 'My bank', kind: 'bank' })).toBeNull();
  });
});

describe('what the Home card reads', () => {
  const rule = (id: string, nextDate: string, over: object = {}) =>
    ({
      id,
      nextDate,
      active: true,
      txnKind: 'expense',
      note: id,
      category: null,
      ...over,
    }) as never;
  it('lists active payments, soonest first, never income', () => {
    const rows = personalPayments([
      rule('b', '2027-01-09'),
      rule('a', '2027-01-03', { note: ' ' }),
      rule('pay', '2027-01-01', { txnKind: 'income' }),
      rule('off', '2027-01-01', { active: false }),
      rule('over', '2027-01-02', { endDate: '2027-01-01' }),
    ]);
    expect(rows.map((r) => [r.id, r.name])).toEqual([
      ['a', null],
      ['b', 'b'],
    ]);
  });
  it('leaves out a space bill that is paused or over', () => {
    const bill = (id: string, status: string, endDate: string | null = null) =>
      ({ id, status, endDate, nextDate: '2027-01-05', description: id, category: null }) as never;
    expect(
      spacePayments([
        bill('live', 'active'),
        bill('paused', 'paused'),
        bill('over', 'active', '2027-01-01'),
      ]).map((r) => r.id),
    ).toEqual(['live']);
  });
});

describe('goals', () => {
  const goal: Goal = {
    id: 'goal-1',
    name: 'Goa',
    currency: 'INR',
    target: 9_007_199_254_740_993n,
    saved: 3n,
    dueDate: '2027-06-01',
    startFrom: null,
    priority: null,
    icon: 'airplane-outline',
  };
  it('survives the shared record exactly, past what a float can hold', () => {
    expect(decodeGoal(goal.id, JSON.parse(JSON.stringify(encodeGoal(goal))))).toEqual(goal);
  });
  it("keeps somebody else's newer saving when only the name was edited", () => {
    const latest = { ...goal, saved: goal.saved + 500n };
    expect(rebaseGoal(goal, { ...goal, name: 'Renamed' }, latest)).toEqual({
      ...latest,
      name: 'Renamed',
    });
  });
  it('drops a record it cannot read', () => {
    expect(decodeGoal('x', { name: 'No target' })).toBeNull();
  });
  it('is a kind the encrypted store accepts', () => {
    const hlc = e2ee.tick(null, 1_700_000_000_000, 'clock-1');
    const fields = Object.fromEntries(
      Object.entries(encodeGoal(goal)).map(([k, v]) => [k, [v, hlc]]),
    );
    expect(
      e2ee.validateOp({
        op: 'put',
        id: goal.id,
        kind: 'goal',
        createdBy: 'm1',
        create: true,
        fields,
      }),
    ).toMatchObject({ ok: true });
  });
  it('orders by date and measures progress between 0 and 1', () => {
    const later = { ...goal, id: 'l', dueDate: '2028-01-01' };
    expect(goalsByDate([later, goal]).map((g) => g.id)).toEqual(['goal-1', 'l']);
    expect(goalRatio({ saved: 50n, target: 200n })).toBe(0.25);
    expect(goalRatio({ saved: 500n, target: 200n })).toBe(1);
    expect(goalRatio({ saved: 5n, target: 0n })).toBe(0);
  });
});

it('reads a frequency from a route, monthly when unknown', () => {
  expect(frequencyParam('yearly')).toBe(Frequency.Yearly);
  expect(frequencyParam('sometimes')).toBe(Frequency.Monthly);
  expect(frequencyParam(undefined)).toBe(Frequency.Monthly);
});

it('starts a new shared payment equal, from today, paid by the person adding it', () => {
  const draft = newRuleDraft({
    id: 'r1',
    groupId: 'g1',
    me: 'm1',
    members: ['m1', 'm2'],
    currency: 'INR',
    name: 'Netflix',
    category: 'entertainment',
    today: '2026-12-28',
  });
  expect(draft).toMatchObject({
    payers: { m1: 0n },
    participants: ['m1', 'm2'],
    splitParams: { kind: 'equal' },
    anchorDate: '2026-12-28',
  });
});
