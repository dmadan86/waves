import { describe, expect, it } from 'vitest';

import { buildClaim, claimReference, type ClaimLine } from '../src/lib/claim/claim';

function line(id: string, overrides: Partial<ClaimLine> = {}): ClaimLine {
  return {
    id,
    date: '2026-12-01',
    capturedAt: null,
    description: `Line ${id}`,
    category: 'Travel',
    place: 'Office',
    amount: 100n,
    currency: 'USD',
    photos: ['file:///bill.jpg'],
    ...overrides,
  };
}

describe('buildClaim', () => {
  it('sums a single currency and counts missing bills and places', () => {
    const claim = buildClaim({
      claimant: '  Sam  ',
      employer: '  Acme ',
      generatedOn: '2026-12-12',
      lines: [
        line('a', { amount: 125n, photos: [], place: '  ' }),
        line('b', { amount: 50n, place: null }),
      ],
    });
    expect(claim.header.claimant).toBe('Sam');
    expect(claim.header.employer).toBe('Acme');
    expect(claim.totals).toEqual([{ currency: 'USD', total: 175n, count: 2 }]);
    expect(claim.missingBills).toBe(1);
    expect(claim.missingPlaces).toBe(2);
  });

  it('keeps currency subtotals separate in first appearance order', () => {
    const claim = buildClaim({
      claimant: 'Sam',
      generatedOn: '2026-12-12',
      lines: [
        line('eur', { currency: 'EUR', date: '2026-12-01', amount: 20n }),
        line('usd', { currency: 'USD', date: '2026-12-02', amount: 80n }),
        line('eur2', { currency: 'EUR', date: '2026-12-03', amount: 30n }),
      ],
    });
    expect(claim.totals).toEqual([
      { currency: 'EUR', total: 50n, count: 2 },
      { currency: 'USD', total: 80n, count: 1 },
    ]);
  });

  it('sorts date, capturedAt with null last, then id; trims employer and defaults period', () => {
    const claim = buildClaim({
      claimant: 'Sam',
      employer: '  ',
      generatedOn: '2026-12-12',
      lines: [
        line('z', { capturedAt: null }),
        line('b', { capturedAt: '2026-12-01T10:00:00Z' }),
        line('a', { capturedAt: '2026-12-01T10:00:00Z' }),
        line('old', { date: '2026-11-30' }),
      ],
    });
    expect(claim.lines.map((row) => row.id)).toEqual(['old', 'a', 'b', 'z']);
    expect(claim.header.employer).toBeNull();
    expect(claim.header.periodStart).toBe('2026-11-30');
    expect(claim.header.periodEnd).toBe('2026-12-01');
  });

  it('handles empty lines and creates stable formatted references', () => {
    const a = claimReference('2026-12-12', ['z', 'a']);
    expect(a).toMatch(/^C-20261212-[0-9A-Z]{4}$/);
    expect(claimReference('2026-12-12', ['a', 'z'])).toBe(a);
    const claim = buildClaim({ claimant: 'Sam', generatedOn: '2026-12-12', lines: [] });
    expect(claim.header.periodStart).toBe('2026-12-12');
    expect(claim.header.periodEnd).toBe('2026-12-12');
    expect(claim.lines).toEqual([]);
    expect(claim.totals).toEqual([]);
  });

  it('takes hand-picked lines from any dates, sorts them, and keeps a blank name null', () => {
    const claim = buildClaim({
      claimant: 'Sam',
      name: '   ',
      generatedOn: '2027-02-01',
      lines: [
        line('late', { date: '2027-01-20' }),
        line('early', { date: '2026-12-02' }),
        line('mid', { date: '2026-12-30' }),
      ],
    });
    expect(claim.lines.map((l) => l.id)).toEqual(['early', 'mid', 'late']);
    expect(claim.header.name).toBeNull();
    expect(claim.header.periodStart).toBe('2026-12-02');
    expect(claim.header.periodEnd).toBe('2027-01-20');
    expect(
      buildClaim({ claimant: 'S', name: ' Trip ', generatedOn: '2027-02-01', lines: [] }).header
        .name,
    ).toBe('Trip');
  });
});
