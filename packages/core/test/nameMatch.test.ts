import { describe, expect, it } from 'vitest';

import {
  defaultMatchIndex,
  findKnownPeople,
  personNameKey,
  nameMatches,
  type KnownPerson,
} from '../src/people/nameMatch';

const people: KnownPerson[] = [
  { name: 'Joseph', from: 'Goa trip', phone: '+919500000001' },
  { name: 'Salath Joseph', profileId: 'p1', from: 'Office' },
  { name: 'Joseph Mathew', from: 'Home' },
  { name: 'Vivian Anthony', from: 'Goa trip' },
];

describe('nameMatches', () => {
  it('matches the full name or any one word of it', () => {
    expect(nameMatches('Joseph', 'Salath Joseph')).toBe(true);
    expect(nameMatches('salath  joseph', 'Salath Joseph')).toBe(true);
    expect(nameMatches('Joseph Mathew', 'Joseph')).toBe(false);
    expect(nameMatches('', 'Joseph')).toBe(false);
  });
  it('normalises', () => {
    expect(personNameKey('  A   B ')).toBe('a b');
  });
});

describe('findKnownPeople', () => {
  it('returns each distinct person with where from', () => {
    const found = findKnownPeople('Joseph', people);
    expect(found.map((p) => p.name)).toEqual(['Joseph', 'Salath Joseph', 'Joseph Mathew']);
    expect(found[0]?.phone).toBe('+919500000001');
  });
  it('prefers an account over a placeholder of the same name', () => {
    const found = findKnownPeople('Sam', [
      { name: 'Sam', from: 'A' },
      { name: 'Sam', profileId: 'p9', from: 'B' },
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]?.profileId).toBe('p9');
  });
  it('collapses one account seen in two groups', () => {
    const found = findKnownPeople('Sam', [
      { name: 'Sam', profileId: 'p9', from: 'A' },
      { name: 'Sam', profileId: 'p9', from: 'B' },
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]?.from).toBe('A');
  });
});

describe('defaultMatchIndex', () => {
  it('takes a full-name match or the only match, leaves loose ones undecided', () => {
    expect(defaultMatchIndex('Joseph', findKnownPeople('Joseph', people))).toBe(0);
    expect(defaultMatchIndex('Vivian', findKnownPeople('Vivian', people))).toBe(0);
    expect(defaultMatchIndex('Mathew', findKnownPeople('Mathew', people))).toBe(0);
    const loose = findKnownPeople('Joseph', people.slice(1));
    expect(defaultMatchIndex('Joseph', loose)).toBeNull();
  });
});
