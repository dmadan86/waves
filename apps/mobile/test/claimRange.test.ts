import { describe, expect, it } from 'vitest';

import { claimFileName, claimRange } from '../src/lib/claim/claimRange';

describe('claimRange', () => {
  it('today, month and all', () => {
    expect(claimRange('today', '2026-12-12', 1)).toEqual({ from: '2026-12-12', to: '2026-12-12' });
    expect(claimRange('month', '2026-12-12', 1).from).toBe('2026-12-01');
    expect(claimRange('all', '2026-12-12', 1).from < '2000-01-01').toBe(true);
  });
  it('week starts on the region day', () => {
    // 2026-12-12 is a Saturday.
    expect(claimRange('week', '2026-12-12', 1).from).toBe('2026-12-07');
    expect(claimRange('week', '2026-12-12', 0).from).toBe('2026-12-06');
    expect(claimRange('week', '2026-12-12', 6).from).toBe('2026-12-12');
  });
});

describe('claimFileName', () => {
  it('uses the name, else the range, and strips path characters', () => {
    expect(claimFileName('Expense claim', 'Chennai trip', 'a', 'b')).toBe(
      'Expense claim - Chennai trip.pdf',
    );
    expect(claimFileName('Expense claim', '  ', '2026-12-01', '2026-12-05')).toBe(
      'Expense claim - 2026-12-01 to 2026-12-05.pdf',
    );
    expect(claimFileName('Expense claim', 'a/b:c', 'x', 'y')).toBe('Expense claim - a-b-c.pdf');
  });
});
