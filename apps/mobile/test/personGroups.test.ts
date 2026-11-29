import { describe, expect, it } from 'vitest';

import { filterByDirection } from '../src/lib/personGroups';

const p = (...nets: string[]) => ({ entries: nets.map((net) => ({ net })) });

describe('filterByDirection', () => {
  const people = [p('500'), p('-200'), p('100', '-5')];
  it('all keeps everyone', () => expect(filterByDirection(people, 'all')).toHaveLength(3));
  it('owed keeps anyone who owes you in some currency', () =>
    expect(filterByDirection(people, 'owed')).toEqual([people[0], people[2]]));
  it('owe keeps anyone you owe in some currency', () =>
    expect(filterByDirection(people, 'owe')).toEqual([people[1], people[2]]));
});
