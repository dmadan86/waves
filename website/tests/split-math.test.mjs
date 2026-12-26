// Self-check: node --experimental-strip-types website/tests/split-math.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  currencyDigits,
  formatMinor,
  parseMinor,
  parsePercent,
  percentOf,
  restaurantSplitByFood,
  restaurantTotals,
  settle,
  splitEqual,
  splitExact,
  splitItems,
  splitPercent,
  splitWeighted,
  sumMinor,
  tripNet,
} from '../src/lib/split-math.ts';

const sum = (a) => a.reduce((x, y) => x + y, 0);

test('parse and format minor units without floats', () => {
  assert.equal(parseMinor('12.5'), 1250);
  assert.equal(parseMinor('1,234.05'), 123405);
  assert.equal(parseMinor('0.1') + parseMinor('0.2'), 30);
  assert.equal(parseMinor('abc'), null);
  assert.equal(parseMinor('1.234'), null);
  assert.equal(parseMinor('500', 0), 500);
  assert.equal(formatMinor(123405), '1234.05');
  assert.equal(formatMinor(-5), '-0.05');
  assert.equal(formatMinor(700, 0), '700');
  assert.equal(currencyDigits('JPY'), 0);
  assert.equal(currencyDigits('USD'), 2);
  assert.equal(currencyDigits('nope'), 2);
});

test('equal split hands leftover units to the first people, always summing to the total', () => {
  assert.deepEqual(splitEqual(10000, 3), [3334, 3333, 3333]);
  assert.deepEqual(splitEqual(100, 3, 1), [33, 34, 33]);
  for (let n = 1; n <= 9; n++)
    for (const t of [0, 1, 99, 10001, 12345]) assert.equal(sum(splitEqual(t, n)), t);
});

test('weighted split: shares sum exactly, largest remainder gets the extra unit', () => {
  assert.deepEqual(splitWeighted(10000, [200, 100, 100]), [5000, 2500, 2500]);
  assert.deepEqual(splitWeighted(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(splitWeighted(100, [0, 1, 1]), [0, 50, 50]);
  assert.equal(sum(splitWeighted(99999, [333, 333, 334, 1])), 99999);
});

test('percent split needs exactly 100%', () => {
  assert.equal(splitPercent(1000, [5000, 4000]), null);
  assert.deepEqual(splitPercent(1000, [5000, 3000, 2000]), [500, 300, 200]);
  assert.equal(sum(splitPercent(10001, [3333, 3333, 3334])), 10001);
  assert.equal(parsePercent('33.33'), 3333);
});

test('exact amounts report the gap', () => {
  assert.equal(splitExact(1000, [600, 300]).diff, 100);
  assert.equal(splitExact(1000, [600, 400]).diff, 0);
});

test('item-wise split adds up to the item total', () => {
  const out = splitItems(3, [
    { amount: 1000, people: [0, 1, 2] },
    { amount: 500, people: [1, 2] },
    { amount: 301, people: [0] },
  ]);
  assert.equal(sum(out), 1801);
  assert.deepEqual(out, [334 + 301, 333 + 250, 333 + 250]);
});

test('tax and tip', () => {
  const r = restaurantTotals({ subtotal: 10000, taxBp: 825, tipBp: 2000 });
  assert.deepEqual(r, { tax: 825, tip: 2000, total: 12825 });
  assert.equal(
    restaurantTotals({ subtotal: 10000, taxBp: 825, tipBp: 2000, tipOnTotal: true }).tip,
    2165,
  );
  assert.equal(
    restaurantTotals({ subtotal: 10000, taxBp: 0, taxMinor: 700, tipBp: 1000 }).total,
    11700,
  );
  assert.equal(percentOf(1, 5000), 1); // half up
  assert.equal(percentOf(999, 1000), 100);
  const each = restaurantSplitByFood([4000, 6000], 2825);
  assert.equal(sum(each), 12825);
});

test('trip: net sums to zero and payments settle everyone', () => {
  const expenses = [
    { paidBy: 0, amount: 9000, among: [0, 1, 2] },
    { paidBy: 1, amount: 3001, among: [0, 1, 2] },
    { paidBy: 2, amount: 1000, among: [1, 2] },
  ];
  const net = tripNet(3, expenses);
  assert.equal(sum(net), 0);
  const left = [...net];
  const pays = settle(net);
  assert.ok(pays.length <= 2);
  for (const p of pays) {
    assert.ok(p.amount > 0 && p.from !== p.to);
    left[p.from] += p.amount;
    left[p.to] -= p.amount;
  }
  assert.deepEqual(left, [0, 0, 0]);
  assert.deepEqual(settle([0, 0]), []);
});

test('sum typed amounts: blanks are nothing, junk is refused', () => {
  assert.equal(sumMinor(['1,200', '', ' ', '0.10', '0.20']), 120030);
  assert.equal(sumMinor(['1200', 'abc']), null);
  assert.equal(sumMinor(['', '']), 0);
  assert.equal(sumMinor(['500', '20'], 0), 520);
});
