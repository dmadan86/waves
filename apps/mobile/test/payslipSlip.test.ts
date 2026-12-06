import { describe, expect, it } from 'vitest';

import { syncedSlip } from '../src/lib/payslipSlip';

const slip = (id: string, start: string, end: string) => ({ id, memberId: 'm', start, end });
const slips = new Map([
  ['p1', slip('p1', '2026-11-23', '2026-11-29')],
  ['p2', slip('p2', '2026-11-30', '2026-12-06')],
]);
const week2 = { start: '2026-11-30', end: '2026-12-06' };

describe('syncedSlip', () => {
  it('offers the slip of the period on screen, keyed to its own payment', () => {
    const entries = [{ id: 'p1' }, { id: 'p2' }];
    expect(syncedSlip(slips, 'm', week2, entries)?.id).toBe('p2');
    expect(syncedSlip(slips, 'm', { start: '2026-11-23', end: '2026-11-29' }, entries)?.id).toBe(
      'p1',
    );
    expect(
      syncedSlip(slips, 'm', { start: '2026-12-07', end: '2026-12-13' }, entries),
    ).toBeUndefined();
  });
  it('waits for the payment to sync, and drops a missing or deleted one', () => {
    expect(syncedSlip(slips, 'm', week2, [{ id: 'p2', pending: true }])).toBeUndefined();
    expect(syncedSlip(slips, 'm', week2, [])).toBeUndefined();
    expect(syncedSlip(slips, 'm', week2, [{ id: 'p2', deleted: true }])).toBeUndefined();
    expect(syncedSlip(slips, 'm', week2, [{ id: 'p2', pending: false }])?.id).toBe('p2');
  });
  it('is per person', () => {
    expect(syncedSlip(slips, 'other', week2, [{ id: 'p2' }])).toBeUndefined();
  });
});
