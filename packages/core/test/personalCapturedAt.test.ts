import { describe, expect, it } from 'vitest';

import { decodeTxn, encodeTxn } from '../src/personal/types';

describe('capturedAt on a personal txn', () => {
  const base = {
    kind: 'expense' as const,
    amount: 500n,
    currency: 'USD',
    category: null,
    note: 'Taxi',
    date: '2026-12-01',
    loanId: null,
    recurringId: null,
  };

  it('round-trips, and an old blob without it decodes as before', () => {
    const blob = encodeTxn({ ...base, capturedAt: '2026-12-01T10:00:00.000Z' });
    expect(decodeTxn('t1', blob).capturedAt).toBe('2026-12-01T10:00:00.000Z');
    const old = encodeTxn(base);
    expect('capturedAt' in old).toBe(false);
    expect(decodeTxn('t2', old).capturedAt).toBeUndefined();
  });
});
