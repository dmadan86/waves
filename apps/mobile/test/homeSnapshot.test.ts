import { describe, expect, it } from 'vitest';

import {
  paintsStored,
  parseSnapshot,
  serialiseSnapshot,
  snapshotKey,
  type HomeSnapshot,
} from '../src/lib/homeSnapshot';

const row = {
  key: 'g1',
  title: 'Goa',
  memberLabel: '3 people',
  amountText: '₹10',
  directionLabel: 'owed',
};
const snap = (viewerId: string): HomeSnapshot => ({
  v: 2,
  viewerId,
  headline: {
    currency: 'INR',
    net: '-500',
    owed: '100',
    owing: '600',
    owedGroups: 1,
    owingGroups: 2,
  },
  needs: [],
  needsTotal: 0,
  comingUp: [],
  personal: row,
  groups: [row],
  companyIds: [],
  reviewCount: 0,
});

describe('home snapshot', () => {
  it('round-trips for the same account', () => {
    expect(parseSnapshot(serialiseSnapshot(snap('a')), 'a')).toEqual(snap('a'));
  });
  it("never yields another account's snapshot", () => {
    expect(parseSnapshot(serialiseSnapshot(snap('a')), 'b')).toBeNull();
  });
  it('keys storage per account', () => {
    expect(snapshotKey('a')).not.toBe(snapshotKey('b'));
    expect(snapshotKey('a')).toContain('a');
  });
  it('rejects malformed input', () => {
    expect(parseSnapshot(null, 'a')).toBeNull();
    expect(parseSnapshot('{', 'a')).toBeNull();
    const bad = { ...snap('a'), headline: { ...snap('a').headline, net: 'x' } };
    expect(parseSnapshot(JSON.stringify(bad), 'a')).toBeNull();
    expect(parseSnapshot(JSON.stringify({ ...snap('a'), groups: [{}] }), 'a')).toBeNull();
  });
});

describe('home snapshot validation', () => {
  it('rejects a bad balance string', () => {
    const bad = { ...snap('a'), groups: [{ ...row, balance: 'bad' }] };
    expect(parseSnapshot(JSON.stringify(bad), 'a')).toBeNull();
  });
  it('rejects wrong field types and non-finite numbers', () => {
    const t = { ...snap('a'), groups: [{ ...row, title: 5 }] };
    expect(parseSnapshot(JSON.stringify(t), 'a')).toBeNull();
    const n = snap('a');
    const raw = JSON.stringify(n).replace('"owedGroups":1', '"owedGroups":null');
    expect(parseSnapshot(raw, 'a')).toBeNull();
  });
});

describe('home snapshot v2', () => {
  it('round-trips the cold-start extras', () => {
    const s = { ...snap('a'), companyIds: ['c1'], reviewCount: 4 };
    expect(parseSnapshot(serialiseSnapshot(s), 'a')).toEqual(s);
  });
  it('ignores a v1 snapshot safely', () => {
    const { companyIds: _c, reviewCount: _r, ...rest } = snap('a');
    expect(parseSnapshot(JSON.stringify({ ...rest, v: 1 }), 'a')).toBeNull();
    expect(snapshotKey('a')).toContain(':v2:');
  });
  it('rejects bad extras', () => {
    expect(parseSnapshot(JSON.stringify({ ...snap('a'), companyIds: [1] }), 'a')).toBeNull();
    expect(parseSnapshot(JSON.stringify({ ...snap('a'), reviewCount: 'x' }), 'a')).toBeNull();
  });
  it('paints while hydrating only for the same viewer', () => {
    expect(paintsStored(snap('a'), 'a', true)).toBe(true);
    expect(paintsStored(snap('a'), 'b', true)).toBe(false);
    expect(paintsStored(snap('a'), null, true)).toBe(false);
    expect(paintsStored(null, 'a', true)).toBe(false);
    expect(paintsStored(snap('a'), 'a', false)).toBe(false);
  });
});
