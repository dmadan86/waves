import { describe, expect, it } from 'vitest';
import { filterByGrant, refuseOutsideGrant, type RecordState } from '../src/e2ee';

const rec = (id: string, at: number, deleted?: string): RecordState => ({
  id,
  kind: 'expense',
  createdBy: 'member',
  createdHlc: `${at}:0:device`,
  fields: { amount: [1, `${at}:0:device`] },
  ...(deleted ? { deleted } : {}),
});

describe('history grants', () => {
  const records = [rec('before', 99), rec('boundary', 100, '200:0:device'), rec('after', 101)];
  it('all keeps legacy history; none is bounded by join time including tombstones', () => {
    expect(filterByGrant(records, { mode: 'all' })).toEqual(records);
    expect(filterByGrant(records, { mode: 'none', since: 100 })).toEqual(records.slice(1));
  });
  it('from filters by creation wall time inclusively', () => {
    expect(filterByGrant(records, { mode: 'from', from: 101 }).map((r) => r.id)).toEqual(['after']);
  });
  it('detects any out of grant record', () => {
    expect(refuseOutsideGrant(records, { mode: 'none', since: 100 })).toBe(true);
    expect(refuseOutsideGrant(records.slice(1), { mode: 'none', since: 100 })).toBe(false);
  });
});
