/**
 * Families settle as one, settler to settler (QA B5/B6 and the owner's rule):
 * only a family's settler carries its cross-family debt; everyone else in the
 * family is told who settles for them; once the settler pays, everyone is
 * square. A new family's settler is somebody who can confirm a payment, and a
 * settler with no account has their family confirm for them.
 */

import { describe, expect, it } from 'vitest';

import {
  createFamily,
  familyTransfers,
  intraFamilyTransfers,
  warningTransfers,
} from '../src/group/families.js';
import {
  confirmsFor,
  headOf,
  memberSettleBuckets,
  memberSettleView,
  type GroupUnits,
} from '../src/group/units.js';
import type { NetBalances } from '../src/balances/types.js';

const UNITS: GroupUnits = {
  a: { name: 'Family A', members: ['motherA', 'maya', 'qa'], head: 'maya' },
  b: { name: 'Family B', members: ['ravi', 'arjun', 'motherB', 'son2'], head: 'ravi' },
};
const usd = (entries: [string, bigint][]): NetBalances => new Map([['USD', new Map(entries)]]);
// Before: Family B owes Family A $103.84, $79.22 of it Arjun's own share.
const before = usd([
  ['maya', 10384n],
  ['ravi', -2462n],
  ['arjun', -7922n],
]);
// Ravi (the settler) pays Maya the whole $103.84.
const after = usd([
  ['maya', 0n],
  ['ravi', 7922n],
  ['arjun', -7922n],
]);

describe('who sees a family debt', () => {
  it('is only the two settlers, before; nobody, after', () => {
    expect(familyTransfers(before, UNITS)).toEqual([
      { from: 'ravi', to: 'maya', currency: 'USD', amount: 10384n },
    ]);
    expect(familyTransfers(after, UNITS)).toEqual([]);
  });

  it('the settler carries the family balance; the rest are told who settles', () => {
    const open = before.get('USD')!;
    expect(memberSettleView(open, UNITS, 'ravi')).toEqual({
      balance: -10384n,
      settler: null,
      forFamily: true,
    });
    expect(memberSettleView(open, UNITS, 'arjun')).toEqual({
      balance: 0n,
      settler: 'ravi',
      forFamily: false,
    });
    expect(memberSettleView(open, UNITS, 'maya')).toMatchObject({
      balance: 10384n,
      forFamily: true,
    });
    expect(memberSettleView(open, UNITS, 'qa')).toMatchObject({ balance: 0n, settler: 'maya' });
  });

  it('is square for everyone once the settler has paid, with no note', () => {
    const square = after.get('USD')!;
    // Arjun's own balance is still -$79.22; the family's is not.
    expect(square.get('arjun')).toBe(-7922n);
    for (const member of ['ravi', 'arjun', 'maya', 'qa']) {
      expect(memberSettleView(square, UNITS, member)).toMatchObject({ balance: 0n, settler: null });
    }
  });

  it('leaves someone in no family with their own balance', () => {
    expect(memberSettleView(new Map([['zara', -5n]]), UNITS, 'zara')).toEqual({
      balance: -5n,
      settler: null,
      forFamily: false,
    });
  });
});

describe('a new family’s settler', () => {
  const accounts = new Set(['maya', 'qa']);
  const hasAccount = (id: string): boolean => accounts.has(id);

  it('is the creator when they are in it', () => {
    const next = createFamily(null, 'a', 'Family A', ['motherA', 'maya', 'qa'], {
      creator: 'qa',
      hasAccount,
    });
    expect(headOf(next!.a!)).toBe('qa');
  });

  it('is the first member with an account, never one added by name only', () => {
    const next = createFamily(null, 'a', 'Family A', ['motherA', 'maya', 'qa'], {
      creator: 'someoneElse',
      hasAccount,
    });
    expect(next!.a).toEqual({ name: 'Family A', members: ['motherA', 'maya', 'qa'], head: 'maya' });
  });

  it('falls back to the first member when nobody has an account', () => {
    const next = createFamily(null, 'g', 'Guests', ['motherA', 'motherB'], { hasAccount });
    expect(next!.g!.head).toBeUndefined();
    expect(headOf(next!.g!)).toBe('motherA');
  });
});

describe('confirming for a settler with no account', () => {
  const ghostLed: GroupUnits = { a: { name: 'Family A', members: ['motherA', 'maya', 'qa'] } };
  const hasAccount = (id: string): boolean => id !== 'motherA';

  it('lets an account holder in the family confirm for them', () => {
    expect([...confirmsFor(ghostLed, 'maya', hasAccount)]).toEqual(['maya', 'motherA']);
  });

  it('does not reach a settler with an account, or anyone outside the family', () => {
    expect([...confirmsFor(UNITS, 'qa', hasAccount)]).toEqual(['qa']);
    expect([...confirmsFor(ghostLed, 'zara', hasAccount)]).toEqual(['zara']);
  });
});

describe('every currency, for Home and the group header', () => {
  // Square in USD, but Family B still owes Family A EUR 20 (Arjun's euro bill).
  const mixed: NetBalances = new Map([
    [
      'USD',
      new Map([
        ['maya', 0n],
        ['ravi', 7922n],
        ['arjun', -7922n],
      ]),
    ],
    [
      'EUR',
      new Map([
        ['maya', 2000n],
        ['arjun', -2000n],
      ]),
    ],
  ]);

  it('keeps a family open in another currency open, for the settler only', () => {
    expect(memberSettleBuckets(mixed, UNITS, 'ravi')).toEqual({
      balances: new Map([['EUR', -2000n]]),
      settler: null,
      forFamily: true,
    });
    // Arjun owes nothing himself and is told Ravi settles, though only EUR is open.
    expect(memberSettleBuckets(mixed, UNITS, 'arjun')).toEqual({
      balances: new Map(),
      settler: 'ravi',
      forFamily: false,
    });
  });

  it('is empty, with no note, once every currency is square', () => {
    expect(memberSettleBuckets(after, UNITS, 'arjun')).toEqual({
      balances: new Map(),
      settler: null,
      forFamily: false,
    });
    expect(memberSettleBuckets(after, UNITS, 'ravi').balances.size).toBe(0);
  });
});

describe('inside a family after its settler has paid', () => {
  it('owes the settler, not the other family, and the warning says the same', () => {
    const line = { from: 'arjun', to: 'ravi', currency: 'USD', amount: 7922n };
    expect(intraFamilyTransfers(after, UNITS)).toEqual([line]);
    expect(warningTransfers({ net: after }, UNITS)).toEqual([line]);
  });

  it('skips a malformed family entry instead of crashing', () => {
    const broken = { ...UNITS, junk: null } as unknown as GroupUnits;
    expect(intraFamilyTransfers(after, broken)).toEqual(intraFamilyTransfers(after, UNITS));
  });

  it('before it pays, the settler carries the family debt and the rest owe them', () => {
    expect(warningTransfers({ net: before }, UNITS)).toEqual([
      { from: 'ravi', to: 'maya', currency: 'USD', amount: 10384n },
      { from: 'arjun', to: 'ravi', currency: 'USD', amount: 7922n },
    ]);
  });
});
