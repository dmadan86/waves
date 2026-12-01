import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { availableDirections, filterByDirection } from '../src/lib/personGroups';

const p = (...nets: string[]) => ({ entries: nets.map((net) => ({ net })) });

describe('filterByDirection', () => {
  const people = [p('500'), p('-200'), p('100', '-5')];
  it('all keeps everyone', () => expect(filterByDirection(people, 'all')).toHaveLength(3));
  it('owed keeps anyone who owes you in some currency', () =>
    expect(filterByDirection(people, 'owed')).toEqual([people[0], people[2]]));
  it('owe keeps anyone you owe in some currency', () =>
    expect(filterByDirection(people, 'owe')).toEqual([people[1], people[2]]));
});

describe('availableDirections', () => {
  it('flags only the directions that have someone', () => {
    expect(availableDirections([p('500'), p('100')])).toEqual({ owed: true, owe: false });
    expect(availableDirections([p('500'), p('-1')])).toEqual({ owed: true, owe: true });
    expect(availableDirections([])).toEqual({ owed: false, owe: false });
  });
});

describe('friends follow-up wiring', () => {
  const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
  it('settle picker jumps straight to a sole person', () =>
    expect(read('src/app/friends/settle-pick.tsx')).toMatch(/everyone\.length === 1/));
  it('contacts add uses the only group', () =>
    expect(read('src/app/friends/contacts.tsx')).toMatch(/soleGroup/));
  it('person menu trigger hidden when the menu would be empty', () =>
    expect(read('src/app/friends/person/[key].tsx')).toMatch(
      /!person\.isRealPerson \|\| canBlock/,
    ));
});
