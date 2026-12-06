import { describe, expect, it } from 'vitest';

import { knownSettlements, settlementIntentId } from '../src/settlement/intent';

const base = {
  groupId: 'g1',
  from: 'm1',
  to: 'm2',
  currency: 'INR',
  amount: 50_000n,
  paidAt: '2026-12-06',
  known: 0,
};

describe('settlementIntentId', () => {
  it('is the same on both phones for the same payment, and a valid v5 uuid', () => {
    const id = settlementIntentId(base);
    expect(settlementIntentId({ ...base })).toBe(id);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(settlementIntentId({ ...base, currency: 'inr' })).toBe(id);
  });

  it('differs for any difference in the payment, down to one minor unit', () => {
    const id = settlementIntentId(base);
    for (const change of [
      { groupId: 'g2' },
      { from: 'm2', to: 'm1' },
      { currency: 'USD' },
      { amount: 50_001n },
      { paidAt: '2026-12-07' },
      { known: 1 },
    ])
      expect(settlementIntentId({ ...base, ...change })).not.toBe(id);
  });

  it('exact for amounts beyond double precision', () => {
    expect(settlementIntentId({ ...base, amount: 9_007_199_254_740_993n })).not.toBe(
      settlementIntentId({ ...base, amount: 9_007_199_254_740_992n }),
    );
  });
});

describe('knownSettlements', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    group_id: 'g1',
    from_member_id: 'm1',
    to_member_id: 'm2',
    currency: 'INR',
    amount: '50000',
    paid_at: '2026-12-06',
    ...over,
  });
  const { known: _known, ...intent } = base;
  void _known;

  it('counts identical payments of any status and ignores the rest', () => {
    expect(
      knownSettlements(
        [
          row(),
          row({ status: 'cancelled' }),
          row({ amount: '50001' }),
          row({ paid_at: '2026-12-05' }),
          row({ from_member_id: 'm2' }),
        ],
        intent,
      ),
    ).toBe(2);
  });

  it('a second same-day payment after the first synced gets a different id', () => {
    const first = settlementIntentId({ ...base, known: knownSettlements([], intent) });
    const second = settlementIntentId({ ...base, known: knownSettlements([row()], intent) });
    expect(second).not.toBe(first);
  });
});
