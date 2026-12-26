import { describe, expect, it } from 'vitest';

import { marketOrderDraft, rankMarketQuotes, type MarketQuote, type MarketRequest } from '../src';

const quote = (id: string, total: number, prices: (number | null)[], over = {}): MarketQuote => ({
  id,
  sellerId: `s-${id}`,
  sellerName: `Seller ${id}`,
  sellerCity: null,
  verified: true,
  lines: prices.map((unitPrice, i) => ({
    lineId: `l${i}`,
    unitPrice,
    gstPct: 18,
    cannotSupply: unitPrice === null,
  })),
  total,
  gst: 0,
  gstIncluded: false,
  validUntil: null,
  leadTimeDays: null,
  notes: null,
  ...over,
});
const request = (quotes: MarketQuote[]): MarketRequest => ({
  id: 'r',
  title: 't',
  status: 'matched',
  createdAt: '',
  sellers: 1,
  city: null,
  lines: [
    { id: 'l0', name: 'Cement', quantity: 200, unit: 'bags' },
    { id: 'l1', name: 'Sand', quantity: 2, unit: 'loads' },
  ],
  quotes,
  awards: [],
});

describe('marketplace orders', () => {
  const award = { orderId: 'o', quoteId: 'a', sellerId: 's-a' };

  it('turns an accepted quote into the same order every time', () => {
    const r = request([quote('a', 100, [38500, 90000])]);
    const draft = marketOrderDraft('g', r, award)!;
    expect(draft.items).toEqual([
      { name: 'Cement', qty: '200', unit: 'bags', unitPrice: 38500n },
      { name: 'Sand (loads)', qty: '2', unit: 'other', unitPrice: 90000n },
    ]);
    expect(marketOrderDraft('g', r, award)).toEqual(draft);
    const elsewhere = marketOrderDraft('g2', r, award)!;
    expect(elsewhere.vendorId).not.toBe(draft.vendorId);
    expect(elsewhere.orderId).not.toBe(draft.orderId);
  });

  it('orders only the lines the seller priced', () => {
    const r = request([quote('a', 100, [38500, null])]);
    expect(marketOrderDraft('g', r, award)!.items).toHaveLength(1);
    expect(marketOrderDraft('g', request([quote('a', 0, [null, null])]), award)).toBeNull();
    expect(marketOrderDraft('g', request([]), award)).toBeNull();
  });

  it('puts fuller quotes first, then cheaper ones, and drops the expired', () => {
    const r = request([
      quote('part', 10, [1, null]),
      quote('dear', 300, [1, 1]),
      quote('cheap', 200, [1, 1]),
      quote('late', 1, [1, 1], { validUntil: '2027-01-01' }),
    ]);
    expect(rankMarketQuotes(r, '2027-01-02').map((q) => q.id)).toEqual(['cheap', 'dear', 'part']);
  });
});
