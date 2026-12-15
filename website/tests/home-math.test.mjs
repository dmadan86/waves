// Self-check: node --experimental-strip-types website/tests/home-math.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contentsInsurance, furniturePrice, guestContribution, noiseCost } from '../src/lib/home-math.ts';

test('furniture: straight line, condition factor, 10% floor', () => {
  const a = furniturePrice(100000, 5, 'sofa', 'good');
  assert.equal(a.fair, 42500);
  assert.equal(furniturePrice(100000, 40, 'sofa', 'worn').fair, 10000);
  assert.equal(furniturePrice(100000, 0, 'sofa', 'new').high, 100000);
});

test('guest: utilities, groceries and room fraction', () => {
  const g = guestContribution({ rent: 120000, utilities: 30000, groceriesPerDay: 0, people: 2, nights: 3, room: 'own' });
  assert.equal(g.utilities, 1000);
  assert.equal(g.rent, 4000);
  assert.equal(g.total, 5000);
  assert.equal(guestContribution({ rent: 120000, utilities: 30000, groceriesPerDay: 900, people: 2, nights: 3, room: 'sofa' }).rent, 1000);
});

test('noise: hours and value', () => {
  const n = noiseCost({ nightsPerWeek: 3, hoursPerNight: 2, hourly: 1500, months: 1 });
  assert.ok(Math.abs(n.hours - 26) < 1e-9);
  assert.equal(n.value, 39000);
});

test('insurance: expected loss, payout, break-even', () => {
  const r = contentsInsurance({ belongings: 1000000, premium: 10000, excess: 50000, chance: 'medium' });
  assert.equal(r.claim, 250000);
  assert.equal(r.expectedLoss, 12500);
  assert.equal(r.expectedPayout, 10000);
  assert.equal(r.worth, true);
  assert.equal(r.breakEven, 0.05);
});
