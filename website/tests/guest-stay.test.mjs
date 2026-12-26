// Self-check: node --experimental-strip-types website/tests/guest-stay.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  STAY_DEFAULTS,
  STAY_EXAMPLES,
  computeStay,
  groupAmount,
  parseAmount,
  parseCount,
  stayMessage,
  stayMoney,
  stayOutcome,
} from '../src/lib/guest-stay.ts';
import { findCurrency } from '../src/lib/calc-format.ts';
import { currencyDigits } from '../src/lib/split-math.ts';

const cases = JSON.parse(
  readFileSync(new URL('./fixtures/guest-stay-cases.json', import.meta.url), 'utf8'),
);
const stay = (patch) => computeStay({ ...STAY_DEFAULTS, ...patch });

for (const c of cases) {
  test(`case: ${c.currency}, ${c.room}, ${c.nights} nights`, () => {
    const { result: r, errors } = computeStay({
      currency: c.currency,
      residents: String(c.residents),
      nights: String(c.nights),
      room: c.room,
      rent: String(c.monthlyRent),
      utilities: String(c.monthlyUtilities),
      groceries: String(c.dailyGroceries),
    });
    assert.deepEqual(errors, {});
    const minor = (x) => Math.round(x * 10 ** currencyDigits(c.currency));
    assert.equal(r.rent, minor(c.expected.rent));
    assert.equal(r.utilities, minor(c.expected.utilities));
    assert.equal(r.groceries, minor(c.expected.groceries));
    assert.equal(r.total, minor(c.expected.total));
    assert.equal(r.utilitiesOnly, minor(c.expected.withoutRent));
    assert.equal(r.total, r.rent + r.utilities + r.groceries);
  });
}

test('defaults and nightly figure', () => {
  const { result } = stay({});
  assert.equal(stayMoney(result.total, 'USD'), '$108.33');
  assert.equal(stayMoney(result.perNight, 'USD'), '$21.67');
});

test('the room changes rent only', () => {
  const [own, shared, sofa] = ['own', 'shared', 'sofa'].map((room) => stay({ room }).result);
  assert.deepEqual([own.rent, shared.rent, sofa.rent], [10000, 5000, 2500]);
  assert.equal(new Set([own, shared, sofa].map((r) => r.utilitiesOnly)).size, 1);
});

test('bad input is refused with a message, never a number', () => {
  const bad = [
    ['rent', ''],
    ['rent', '-5'],
    ['rent', 'abc'],
    ['rent', '1,50'],
    ['rent', '1.234'],
    ['utilities', ' '],
    ['groceries', 'x'],
    ['nights', '0'],
    ['nights', '2.5'],
    ['nights', '366'],
    ['nights', ''],
    ['residents', '-1'],
    ['residents', '100'],
  ];
  for (const [field, value] of bad) {
    const { result, errors } = stay({ [field]: value });
    assert.equal(result, null, `${field}=${value}`);
    assert.ok(errors[field], `${field}=${value}`);
  }
  assert.equal(stay({ rent: '90071992547409.91', nights: '365', residents: '1' }).result, null);
});

test('a huge amount is called too large', () => {
  assert.match(stay({ rent: '18009999999999999' }).errors.rent, /too large/);
  // Too many decimals is said first: the size is fine.
  assert.match(stay({ rent: '12345678901234.567' }).errors.rent, /up to 2 decimals/);
  // Only the sum is too large, so no field is blamed.
  const over = { rent: '0', utilities: '0', groceries: '90071992547409.91', residents: '1' };
  const o = { ...STAY_DEFAULTS, ...over, nights: '365' };
  assert.deepEqual(computeStay(o).errors, {});
  assert.match(stayOutcome(o).sub, /too large/);
});

test('blank groceries are zero, and precision follows the currency', () => {
  assert.equal(stay({ groceries: '' }).result.groceries, 0);
  assert.ok(stay({ rent: '1800.50' }).result);
  assert.ok(stay({ rent: '1800.50', currency: 'JPY' }).errors.rent);
  assert.ok(stay({ rent: '1800.505', currency: 'KWD' }).result);
});

test('reading and grouping amounts', () => {
  assert.equal(parseAmount('1,800.50', 2), 180050);
  assert.equal(parseAmount('1,80,000', 2), 18000000);
  assert.equal(parseAmount('1.800,50', 2), null);
  assert.equal(groupAmount('1234567.5', 2), '1,234,567.5');
  assert.equal(groupAmount('1,50', 2), '1,50');
  assert.equal(groupAmount('', 2), '');
  assert.equal(groupAmount('0001234', 2), '1,234');
  assert.equal(groupAmount('000', 2), '0');
  assert.equal(groupAmount('0.5', 2), '0.5');
  assert.equal(parseCount('007', 365), 7);
});

test('dollars other than US are marked', () => {
  assert.equal(stayMoney(10833, 'CAD'), 'CA$108.33');
  assert.equal(stayMoney(10833, 'JPY'), '¥10,833');
  assert.equal(stayMoney(6623, 'KWD'), 'KWD 6.623');
});

test('the message has the shares and none of the household bills', () => {
  const o = {
    ...STAY_DEFAULTS,
    rent: '1777',
    utilities: '159',
    groceries: '13',
    residents: '4',
    nights: '3',
  };
  const text = stayMessage(o, computeStay(o).result);
  for (const s of [
    '3 nights',
    'own room',
    'USD',
    'Rent:',
    'Utilities:',
    'Groceries:',
    'Total:',
    'Without rent:',
  ]) {
    assert.ok(text.includes(s), s);
  }
  assert.doesNotMatch(text, /1,?777|159|\$13\b|resident|people/);
  const one = { ...o, nights: '1' };
  assert.match(stayMessage(one, computeStay(one).result), /1 night,/);
});

test('every example computes', () => {
  assert.deepEqual(
    STAY_EXAMPLES.map((e) => computeStay(e).result.total),
    [10833, 5833, 5333],
  );
});

test('a currency is found by code or name before three letters are taken as a code', () => {
  const list = Intl.supportedValuesOf('currency').map((c) => [
    c,
    new Intl.DisplayNames(['en'], { type: 'currency' }).of(c) ?? c,
  ]);
  assert.equal(findCurrency('yen', list), 'JPY');
  assert.equal(findCurrency('usd', list), 'USD');
  assert.equal(findCurrency('Indian Rupee', list), 'INR');
  assert.equal(findCurrency('dollar', list), null);
  assert.equal(findCurrency('qqq', list), 'QQQ');
  assert.equal(findCurrency('usd', []), 'USD');
  assert.equal(findCurrency(' ', list), null);
});
