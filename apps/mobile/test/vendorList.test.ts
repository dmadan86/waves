import { describe, expect, it } from 'vitest';

import type { VendorRow } from '@waves/core';

import {
  filterByCategory,
  vendorCategoryIcon,
  vendorCategoryList,
  vendorKind,
  vendorKindCounts,
  vendorsToPayCount,
  vendorStanding,
} from '../src/lib/vendorList';

const row = (
  name: string,
  over: Partial<Omit<VendorRow, 'vendor'>> & { categories?: string[] } = {},
): VendorRow =>
  ({
    vendor: { id: name, name, categories: over.categories ?? [] },
    balance: 0n,
    overdue: 0n,
    toReview: 0,
    receipts: 0,
    status: 'settled',
    latest: null,
    ...over,
  }) as unknown as VendorRow;

describe('vendor list logic', () => {
  it('buckets vendors into pending, active and inactive', () => {
    expect(vendorKind(row('a', { toReview: 2, latest: {} as never }))).toBe('pending');
    expect(vendorKind(row('b', { latest: {} as never }))).toBe('active');
    expect(vendorKind(row('c'))).toBe('inactive');
    const rows = [row('a', { toReview: 1 }), row('b', { latest: {} as never }), row('c')];
    expect(vendorKindCounts(rows)).toEqual({ active: 1, pending: 1, inactive: 1 });
  });
  it('says to pay, settled or advance from the balance', () => {
    expect(vendorStanding(5n)).toBe('toPay');
    expect(vendorStanding(0n)).toBe('settled');
    expect(vendorStanding(-5n)).toBe('advance');
  });
  it('counts only vendors with money owed', () => {
    expect(
      vendorsToPayCount([row('a', { balance: 1n }), row('b'), row('c', { balance: -2n })]),
    ).toBe(1);
  });
  it('picks an icon by category, in English or the app language, with a fallback', () => {
    const labels = { transport: 'Transport', hardware: 'Hardware' };
    expect(vendorCategoryIcon('Transport', labels)).toBe('bus-outline');
    expect(vendorCategoryIcon('hardware', labels)).toBe('construct-outline');
    expect(vendorCategoryIcon('परिवहन', { transport: 'परिवहन' })).toBe('bus-outline');
    expect(vendorCategoryIcon('Refreshments', {})).toBe('cafe-outline');
    expect(vendorCategoryIcon('Electrical', {})).toBe('flash-outline');
    expect(vendorCategoryIcon('Whatever', {})).toBe('storefront-outline');
    expect(vendorCategoryIcon(undefined, {})).toBe('storefront-outline');
  });
  it('lists distinct categories and filters by one', () => {
    const rows = [
      row('a', { categories: ['Office', 'Misc'] }),
      row('b', { categories: ['office'] }),
      row('c'),
    ];
    expect(vendorCategoryList(rows)).toEqual(['Misc', 'Office']);
    expect(filterByCategory(rows, null)).toHaveLength(3);
    expect(filterByCategory(rows, 'Office').map((r) => r.vendor.name)).toEqual(['a', 'b']);
  });
});
