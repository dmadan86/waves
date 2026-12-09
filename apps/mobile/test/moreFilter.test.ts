import { describe, expect, it } from 'vitest';

import { filterMoreGroups } from '../src/lib/moreFilter';

const groups = [
  { label: 'In', tiles: [{ name: 'Clients' }, { name: 'Follow-ups' }] },
  { label: 'Books', tiles: [{ name: 'Files' }] },
];

describe('filterMoreGroups', () => {
  it('keeps everything for blank text', () => {
    expect(filterMoreGroups(groups, '  ')).toEqual(groups);
  });
  it('keeps matching tiles, ignores case, drops empty groups', () => {
    const r = filterMoreGroups(groups, ' CLI');
    expect(r).toEqual([{ label: 'In', tiles: [{ name: 'Clients' }] }]);
  });
  it('returns nothing when no tile matches', () => {
    expect(filterMoreGroups(groups, 'zzz')).toEqual([]);
  });
});
