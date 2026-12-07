import { describe, expect, it } from 'vitest';

import {
  defaultMatchIndex,
  findKnownPeople,
  personNameKey,
  nameMatches,
  bestNameMatch,
  nameMatchStrength,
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
  it('keeps two different accounts with the same name apart', () => {
    const found = findKnownPeople('Sam', [
      { name: 'Sam', profileId: 'p1', from: 'A' },
      { name: 'Sam', profileId: 'p2', from: 'B' },
      { name: 'Sam', from: 'C' },
    ]);
    expect(found.map((p) => p.profileId)).toEqual(['p1', 'p2']);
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
  it('takes only a full-name match; a first name for one longer name still asks', () => {
    expect(defaultMatchIndex('Joseph', findKnownPeople('Joseph', people))).toBe(0);
    expect(defaultMatchIndex('Vivian', findKnownPeople('Vivian', people))).toBeNull();
    expect(defaultMatchIndex('Mathew', findKnownPeople('Mathew', people))).toBeNull();
    expect(defaultMatchIndex('Vivian Anthony', findKnownPeople('Vivian Anthony', people))).toBe(0);
    const twins = findKnownPeople('Sam', [
      { name: 'Sam', profileId: 'p1', from: 'A' },
      { name: 'Sam', profileId: 'p2', from: 'B' },
    ]);
    expect(defaultMatchIndex('Sam', twins)).toBeNull();
    const loose = findKnownPeople('Joseph', people.slice(1));
    expect(defaultMatchIndex('Joseph', loose)).toBeNull();
  });
});

describe('name matching', () => {
  it('matches a contained name strongly', () => {
    expect(nameMatchStrength('Salath Joseph', 'Joseph')).toBe('strong');
    expect(nameMatchStrength('Joseph', 'Salath Joseph')).toBe('strong');
  });

  it('matches near spellings strongly', () => {
    expect(nameMatchStrength('Vivin Antony', 'Vivian Anthony')).toBe('strong');
    expect(nameMatchStrength('José', 'jose')).toBe('strong');
  });

  it('does not match a prefix as a strong name match', () => {
    expect(nameMatchStrength('Joseph', 'Josephine')).not.toBe('strong');
  });

  it('handles Tamil and Devanagari names without throwing', () => {
    expect(nameMatchStrength('ரவி', 'ரவி')).toBe('strong');
    expect(nameMatchStrength('रवि', 'रवि')).toBe('strong');
  });

  it('returns none for empty names', () => {
    expect(nameMatchStrength('', '')).toBe('none');
    expect(nameMatchStrength('', 'Joseph')).toBe('none');
  });

  it('picks the strongest unique candidate and refuses ties', () => {
    const candidates = [{ name: 'Joseph' }, { name: 'Mary' }];
    expect(bestNameMatch('Salath Joseph', candidates, (candidate) => candidate.name)).toBe(
      candidates[0],
    );

    const tied = [{ name: 'Joseph' }, { name: 'Joseph' }];
    expect(bestNameMatch('Joseph', tied, (candidate) => candidate.name)).toBeNull();
  });
});
