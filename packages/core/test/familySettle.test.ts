/**
 * Families settle as one (QA B5/B6): once the family settler has paid, nobody
 * in that family still owes the other family, and a new family's settler is
 * somebody who can confirm a payment.
 */

import { describe, expect, it } from 'vitest';

import { createFamily, familyTransfers } from '../src/group/families.js';
import { headOf, memberUnitBalance, type GroupUnits } from '../src/group/units.js';
import type { NetBalances } from '../src/balances/types.js';

const UNITS: GroupUnits = {
  a: { name: 'Family A', members: ['motherA', 'maya', 'qa'], head: 'maya' },
  b: { name: 'Family B', members: ['ravi', 'arjun', 'motherB', 'son2'], head: 'ravi' },
};
const usd = (entries: [string, bigint][]): NetBalances => new Map([['USD', new Map(entries)]]);

describe('a member after their family has settled', () => {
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

  it('sees the family debt before, and nothing to pay after', () => {
    expect(familyTransfers(before, UNITS, 'arjun')).toEqual([
      { from: 'arjun', to: 'maya', currency: 'USD', amount: 10384n },
    ]);
    expect(familyTransfers(after, UNITS, 'arjun')).toEqual([]);
    expect(familyTransfers(after, UNITS, 'qa')).toEqual([]);
  });

  it('reads as square in the header, though his own balance is not', () => {
    const balances = after.get('USD')!;
    expect(balances.get('arjun')).toBe(-7922n);
    expect(memberUnitBalance(balances, UNITS, 'arjun')).toBe(0n);
    expect(memberUnitBalance(before.get('USD')!, UNITS, 'arjun')).toBe(-10384n);
    // Someone in no family keeps their own balance.
    expect(memberUnitBalance(new Map([['zara', -5n]]), UNITS, 'zara')).toBe(-5n);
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
