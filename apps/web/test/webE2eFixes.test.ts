import { afterEach, describe, expect, it, vi } from 'vitest';

import { localIsoDate } from '../src/lib/localDate';
import { planTotalRows } from '../src/lib/planTotals';
import { pendingPairKey, receivedSettlement } from '../src/lib/settlementActions';
import { fetchFx } from '../src/lib/expenseFx';

const invoke = vi.fn();
vi.mock('../src/lib/waves', () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

afterEach(() => {
  vi.useRealTimers();
  invoke.mockReset();
});

describe('local dates', () => {
  it('is the viewer’s day, not the UTC day (IST early morning)', () => {
    const before = process.env.TZ;
    process.env.TZ = 'Asia/Kolkata';
    try {
      expect(localIsoDate(new Date('2026-12-06T20:40:00Z'))).toBe('2026-12-07');
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it('asks fx-rate for the latest when the local day is ahead of UTC', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T20:40:00Z'));
    invoke.mockResolvedValue({ data: null, error: null });
    await fetchFx('EUR', 'INR', '2026-12-07');
    expect(invoke.mock.calls[0]![0]).not.toContain('date=');
    await fetchFx('EUR', 'INR', '2026-12-05');
    expect(invoke.mock.calls[1]![0]).toContain('date=2026-12-05');
  });
});

describe('plan summary', () => {
  const cap = { amountMinor: 500000n, currency: 'INR' };
  it('has no budget until one is set, then reads spend against the overall budget', () => {
    expect(planTotalRows({}, { INR: 35000n }, { INR: 35000n }, null)[0]!.budget).toBe(0n);
    const [row] = planTotalRows({}, { INR: 35000n }, { INR: 35000n }, cap);
    expect(row).toMatchObject({ budget: 500000n, over: -465000n });
  });
  it('prefers the itemised plan when there is one, and shows a budget with no spend yet', () => {
    expect(planTotalRows({ INR: 1000n }, { INR: 1500n }, { INR: 500n }, cap)[0]).toMatchObject({
      budget: 1000n,
      over: 500n,
    });
    expect(planTotalRows({}, {}, {}, cap)).toHaveLength(1);
  });
});

describe('payee records a payment received', () => {
  it('is a settlement from the payer to me, keyed for retries', () => {
    expect(
      receivedSettlement('g', 'me', { from: 'them', amount: 500n, currency: 'INR', id: 'k' }),
    ).toEqual({
      groupId: 'g',
      fromMemberId: 'them',
      toMemberId: 'me',
      amount: 500n,
      rail: 'cash',
      currency: 'INR',
      clientMutationId: 'k',
    });
  });
});

describe('Received while a payment is already pending', () => {
  it('matches the pending line, so the button is replaced by the pending note', () => {
    const awaiting = new Set([pendingPairKey('them', 'me', 'INR')]);
    expect(awaiting.has(pendingPairKey('them', 'me', 'INR'))).toBe(true);
    expect(awaiting.has(pendingPairKey('them', 'me', 'USD'))).toBe(false);
  });
});
