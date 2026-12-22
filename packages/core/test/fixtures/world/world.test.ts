/** The shared test data must itself be sound: a wrong fixture makes every test using it lie. */

import { describe, expect, it } from 'vitest';

import { computeNetBalances } from '../../../src/balances/index.js';
import {
  fakeSupabase,
  generateExpenses,
  PEOPLE,
  snapshotsOf,
  WORLD,
  type TestExpense,
} from './index.js';

const sum = (map: Readonly<Record<string, bigint>>) =>
  Object.values(map).reduce((a, b) => a + b, 0n);

function expectSound(expenses: readonly TestExpense[], memberIds: readonly string[]) {
  for (const e of expenses) {
    expect(sum(e.shares), e.description).toBe(e.amount);
    expect(sum(e.payers), e.description).toBe(e.amount);
    for (const id of [...Object.keys(e.shares), ...Object.keys(e.payers)]) {
      expect(memberIds).toContain(id);
    }
  }
}

describe.each(Object.entries(WORLD))('the %s', (_name, group) => {
  it('adds up, bill by bill and over the group', () => {
    expectSound(
      group.expenses,
      group.members.map((m) => m.id),
    );
    const { expenses, settlements } = snapshotsOf(group);
    for (const [currency, net] of computeNetBalances(expenses, settlements)) {
      expect(
        [...net.values()].reduce((a, b) => a + b, 0n),
        currency,
      ).toBe(0n);
    }
  });
});

it('has the awkward cases tests come here for', () => {
  const groups = Object.values(WORLD);
  const expenses = groups.flatMap((g) => g.expenses);
  const currencies = new Set(expenses.map((e) => e.currency));
  for (const code of ['JPY', 'KWD', 'EUR', 'GBP', 'USD']) expect(currencies).toContain(code);
  expect(expenses.some((e) => e.deletedAt)).toBe(true);
  expect(expenses.some((e) => Object.keys(e.payers).length > 1)).toBe(true);
  expect(groups.flatMap((g) => g.members).some((m) => m.profileId === null)).toBe(true);
  const names = Object.values(PEOPLE)
    .map((p) => p.name)
    .join();
  for (const script of [/\p{Script=Arabic}/u, /\p{Script=Tamil}/u, /\p{Script=Devanagari}/u]) {
    expect(names).toMatch(script);
  }
});

it('has unique ids and no address anybody could own', () => {
  const ids = Object.values(WORLD).flatMap((g) => [
    g.id,
    ...g.members.map((m) => m.id),
    ...g.expenses.map((e) => e.id),
    ...g.settlements.map((s) => s.id),
  ]);
  expect(new Set(ids).size).toBe(ids.length);
  for (const { email } of Object.values(PEOPLE)) expect(email).toMatch(/@example\.com$/);
});

it('generates the same sound bills for the same seed', () => {
  const make = (seed: number) => generateExpenses(WORLD.trip, { seed, count: 200 });
  expect(make(7)).toEqual(make(7));
  expect(make(7)).not.toEqual(make(8));
  expectSound(
    make(7),
    WORLD.trip.members.map((m) => m.id),
  );
});

it('pages, upserts and refuses rows as the database does', async () => {
  const fake = fakeSupabase();
  fake.tables.things = [
    { id: 1, value: 1, kept: 'x' },
    { id: 2, value: 1 },
  ];
  const send = (query: string, body?: unknown, prefer = '') =>
    fake.fetch(`${fake.url}/rest/v1/things${query}`, {
      method: body ? 'POST' : 'GET',
      headers: { prefer },
      body: body ? JSON.stringify(body) : undefined,
    });

  const page = await send('?order=id.asc&offset=1&limit=1');
  expect(await page.json()).toEqual([{ id: 2, value: 1 }]);

  const merged = await send(
    '',
    [{ id: 1, value: 2 }],
    'resolution=merge-duplicates,return=representation',
  );
  expect(await merged.json()).toEqual([{ id: 1, value: 2, kept: 'x' }]);
  const ignored = await send(
    '',
    [{ id: 1, value: 9 }],
    'resolution=ignore-duplicates,return=representation',
  );
  expect(await ignored.json()).toEqual([]);

  expect((await send('', [{ id: 3 }, { id: 2 }])).status).toBe(409);
  expect(fake.tables.things.map((row) => row.id)).toEqual([1, 2]);
});
