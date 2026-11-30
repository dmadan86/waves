import { describe, expect, it } from 'vitest';

import {
  ledgerDrillKey,
  ledgerDrillMatches,
  ledgerDrillRoute,
  parseLedgerDrill,
} from '../src/lib/ledgerDrill';

const e = (category: string | null, date: string, currency = 'INR') => ({
  category,
  date,
  currency,
});

describe('household ledger drill', () => {
  it('parses a category range and ignores malformed params', () => {
    expect(parseLedgerDrill({})).toBeNull();
    expect(
      parseLedgerDrill({ category: 'food', from: '2026-12-01', to: 'bad', currency: 'inr' }),
    ).toEqual({
      category: 'food',
      uncategorized: false,
      from: '2026-12-01',
      to: null,
      currency: null,
    });
  });

  it.each([
    ['week', '2026-11-30', '2026-12-06'],
    ['month', '2026-12-01', '2026-12-31'],
    ['year', '2026-01-01', '2026-12-31'],
  ])('keeps a category inside a %s range, ends inclusive', (_n, from, to) => {
    const d = parseLedgerDrill({ category: 'food', from, to })!;
    expect(ledgerDrillMatches(d, e('food', from))).toBe(true);
    expect(ledgerDrillMatches(d, e('food', to))).toBe(true);
    expect(ledgerDrillMatches(d, e('food', '2027-01-01'))).toBe(false);
    expect(ledgerDrillMatches(d, e('food', '2025-12-31'))).toBe(false);
    expect(ledgerDrillMatches(d, e('fuel', from))).toBe(false);
  });

  it('matches uncategorised entries and one currency', () => {
    const d = parseLedgerDrill({
      uncategorized: '1',
      from: '2026-12-01',
      to: '2026-12-31',
      currency: 'INR',
    })!;
    expect(ledgerDrillMatches(d, e(null, '2026-12-05'))).toBe(true);
    expect(ledgerDrillMatches(d, e('', '2026-12-05'))).toBe(true);
    expect(ledgerDrillMatches(d, e('food', '2026-12-05'))).toBe(false);
    expect(ledgerDrillMatches(d, e(null, '2026-12-05', 'USD'))).toBe(false);
  });

  it('builds the ledger route and a key that changes with each arrival', () => {
    const url = ledgerDrillRoute('g1', 'food', '2026-12-01', '2026-12-31', 'INR');
    expect(url).toBe(
      '/group/g1?view=ledger&nav=tab&category=food&from=2026-12-01&to=2026-12-31&currency=INR',
    );
    expect(ledgerDrillRoute('g1', null, 'a', 'b', 'INR')).toContain('uncategorized=1');
    expect(ledgerDrillKey(null)).toBe('');
    expect(ledgerDrillKey(parseLedgerDrill({ category: 'food' }))).not.toBe(
      ledgerDrillKey(parseLedgerDrill({ category: 'fuel' })),
    );
  });
});
