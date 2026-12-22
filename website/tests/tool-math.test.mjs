// Self-check: node --experimental-strip-types website/tests/tool-math.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { settle } from '../src/lib/split-math.ts';
import { parseCsv, readSplitwise } from '../src/lib/splitwise-csv.ts';
import {
  convertMinor,
  coupleNet,
  crossRate,
  debtNet,
  familyTrip,
  fuelCost,
  litresUsed,
  splitFixedAndUsage,
  travelBudget,
  tripWrapped,
} from '../src/lib/tool-math.ts';

const sum = (a) => a.reduce((x, y) => x + y, 0);
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('family trip: children count for part of an adult and the balances sum to zero', () => {
  const r = familyTrip(
    [
      { adults: 2, kids: 2, paid: 90000 },
      { adults: 2, kids: 0, paid: 0 },
    ],
    50,
  );
  assert.deepEqual(r.shares, [54000, 36000]);
  assert.deepEqual(r.net, [36000, -36000]);
  const odd = familyTrip(
    [
      { adults: 1, kids: 1, paid: 1 },
      { adults: 1, kids: 0, paid: 0 },
      { adults: 1, kids: 0, paid: 0 },
    ],
    33,
  );
  assert.equal(sum(odd.shares), 1);
  assert.equal(sum(odd.net), 0);
  assert.equal(familyTrip([{ adults: 0, kids: 2, paid: 100 }], 0), null);
  const third = familyTrip(
    [
      { adults: 1, kids: 1, paid: 10000 },
      { adults: 1, kids: 0, paid: 0 },
    ],
    33.33,
  );
  assert.deepEqual(third.shares, [5714, 4286]);
});

test('fixed part is equal, the rest follows use, and nothing is lost', () => {
  assert.deepEqual(splitFixedAndUsage(12000, 3000, [30, 15, 15]), [5500, 3250, 3250]);
  assert.equal(sum(splitFixedAndUsage(10001, 1000, [1, 1, 1])), 10001);
  assert.deepEqual(splitFixedAndUsage(10000, 1000, [1, 0]), [9500, 500]);
  assert.equal(splitFixedAndUsage(100, 200, [1]), null);
  assert.equal(splitFixedAndUsage(100, 0, [0, 0]), null);
});

test('fuel: the four economy units agree with each other', () => {
  near(litresUsed(500, 8, 'l100km'), 40);
  near(litresUsed(500, 12.5, 'kml'), 40);
  near(litresUsed(500, 235.214583 / 8, 'mpgus'), 40, 1e-4);
  near(litresUsed(500, 282.480936 / 8, 'mpguk'), 40, 1e-4);
  assert.equal(litresUsed(500, 0, 'kml'), null);
  assert.equal(fuelCost(40, 150, 'litre'), 6000);
  assert.equal(fuelCost(3.785411784 * 10, 350, 'usgal'), 3500);
});

test('couple: what the first person is owed', () => {
  assert.equal(coupleNet([10000, 0], [50, 50]), 5000);
  assert.equal(coupleNet([10000, 0], [60, 40]), 4000);
  assert.equal(coupleNet([0, 10000], [60, 40]), -6000);
  assert.equal(coupleNet([1, 1], [0, 0]), null);
});

test('debts: a circle cancels out, a chain collapses', () => {
  const circle = [
    { from: 0, to: 1, amount: 1000 },
    { from: 1, to: 2, amount: 1000 },
    { from: 2, to: 0, amount: 1000 },
  ];
  assert.deepEqual(settle(debtNet(3, circle)), []);
  assert.deepEqual(settle(debtNet(3, circle.slice(0, 2))), [{ from: 0, to: 2, amount: 1000 }]);
  assert.deepEqual(debtNet(2, [{ from: 1, to: 1, amount: 5 }]), [0, 0]);
});

test('currency: cross rates and different decimals', () => {
  const rates = { USD: 1, EUR: 0.8, JPY: 160, KWD: 0.3 };
  assert.equal(crossRate(rates, 'EUR', 'JPY'), 200);
  assert.equal(crossRate(rates, 'EUR', 'XXX'), null);
  assert.equal(convertMinor(10000, 160, 2, 0), 16000); // 100.00 USD is 16000 yen
  assert.equal(convertMinor(16000, 1 / 160, 0, 2), 10000);
  assert.equal(convertMinor(10000, 0.3, 2, 3), 30000); // 30.000 dinars
  assert.equal(convertMinor(10000, 0.8, 2, 2, 300), 8240);
});

test('travel budget: rows add up and the per-person figure covers the total', () => {
  const r = travelBudget({
    travellers: 3,
    days: 5,
    nights: 4,
    getting: 20000,
    stay: 15000,
    food: 4000,
    local: 1000,
    fun: 2000,
    bufferBp: 1000,
  });
  assert.equal(r.total, 60000 + 60000 + 60000 + 15000 + 30000 + 22500);
  assert.ok(r.perPerson * 3 >= r.total);
});

test('trip wrapped: ties go to the first listed, empty is null', () => {
  const r = tripWrapped(2, [
    { what: 'Villa', kind: 'Stay', amount: 5000, paidBy: 1 },
    { what: 'Tacos', kind: 'Food', amount: 3000, paidBy: 0 },
    { what: 'Pizza', kind: 'Food', amount: 2000, paidBy: 0 },
  ]);
  assert.equal(r.total, 10000);
  assert.equal(r.topPayer, 0);
  assert.equal(r.mostOften, 0);
  assert.equal(r.biggest.what, 'Villa');
  assert.deepEqual(r.topKind, ['Stay', 5000]);
  assert.equal(tripWrapped(2, []), null);
});

const FILE = `\uFEFFDate,Description,Category,Cost,Currency,Ana,Ben

2026-01-05,"Dinner, drinks and ""taxi""",Dining out,30.00,USD,15.00,-15.00
2026-02-01,Hotel,Hotel,"1,200.00",USD,-600.00,600.00
2026-02-03,Ramen,Dining out,3000,JPY,1500,-1500
2026-02-09,Ana paid Ben,Payment,100.00,USD,100.00,-100.00
2026-02-10,Broken,General,abc,USD,1.00,-1.00

2026-02-11,Total balance, , ,USD,-485.00,485.00
Total balance,,,0.00,USD,-485.00,485.00
`;

test('splitwise file: an expense that is really called Total balance is kept', () => {
  const r = readSplitwise(
    'Date,Description,Category,Cost,Currency,Ana,Ben\n2026-03-01,Total balance,General,10.00,USD,5.00,-5.00\n',
  );
  assert.equal(r.books[0].spent, 1000);
  assert.deepEqual(r.books[0].balances, [500, -500]);
});

test('splitwise file: currencies apart, payments not spending, total row ignored', () => {
  const r = readSplitwise(FILE);
  assert.deepEqual(r.people, ['Ana', 'Ben']);
  assert.equal(r.skipped, 1);
  const usd = r.books.find((b) => b.currency === 'USD');
  assert.equal(usd.spent, 123000);
  assert.equal(usd.count, 2);
  assert.equal(usd.payments, 1);
  assert.deepEqual(usd.balances, [-48500, 48500]);
  assert.deepEqual(usd.months, [
    ['2026-01', 3000],
    ['2026-02', 120000],
  ]);
  assert.equal(usd.biggest[1].what, 'Dinner, drinks and "taxi"');
  assert.equal(r.books.find((b) => b.currency === 'JPY').spent, 3000);
});

test('splitwise file: anything else is refused, CRLF and quoted line breaks read', () => {
  assert.equal(readSplitwise('a,b,c\n1,2,3'), null);
  assert.equal(readSplitwise(''), null);
  assert.deepEqual(parseCsv('a,"b\nc"\r\nd,e'), [
    ['a', 'b\nc'],
    ['d', 'e'],
  ]);
});

test('splitwise file: currencies whose decimals browsers hide keep them', () => {
  const r = readSplitwise(
    'Date,Description,Category,Cost,Currency,Ana,Ben\n2026-03-01,Tea,Dining out,10.50,PKR,5.25,-5.25',
  );
  assert.equal(r.skipped, 0);
  assert.equal(r.books[0].spent, 1050);
});
