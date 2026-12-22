import { describe, expect, it } from 'vitest';
import type { MirrorCompanyDoc } from '@waves/core';
import { filterDocs, searchDocs, statusLabel, summarise } from '../src/data/companyBillsView';

const d = (o: Partial<MirrorCompanyDoc>) =>
  ({
    deleted: false,
    number: 1,
    customerName: 'X',
    paidMinor: 0n,
    status: 'unpaid',
    currency: 'INR',
    ...o,
  }) as MirrorCompanyDoc;
const docs = [
  d({ id: '1', docType: 'bill', totalMinor: 2400000n }),
  d({ id: '2', docType: 'estimate', totalMinor: 4500000n, status: 'sent' }),
  d({ id: '3', docType: 'bill', totalMinor: 1850000n, paidMinor: 1850000n, status: 'paid' }),
  d({ id: '4', docType: 'bill', totalMinor: 6000000n, paidMinor: 2500000n, status: 'part_paid' }),
];
const fmt = (v: bigint) => String(v / 100n);

describe('summarise', () => {
  it('counts bills only for all', () => {
    const s = summarise(filterDocs(docs, 'all'));
    expect(s.total).toEqual({ amount: 10250000n, count: 3 });
    expect(s.unpaid).toEqual({ amount: 2400000n + 3500000n, count: 2 });
    expect(s.paid).toEqual({ amount: 1850000n + 2500000n, count: 2 });
  });
  it('follows the filter', () => {
    expect(summarise(filterDocs(docs, 'estimate')).total.count).toBe(0);
    expect(summarise(filterDocs(docs, 'unpaid')).total.count).toBe(2);
  });
});

it('labels part paid with the balance', () => {
  expect(statusLabel(docs[3]!, { part_paid: 'Part paid' }, 'Balance due', fmt)).toBe(
    'Part paid · Balance due: 35000',
  );
  expect(statusLabel(docs[0]!, { unpaid: 'Unpaid' }, 'Balance due', fmt)).toBe('Unpaid');
});

it('searches amount', () => {
  expect(searchDocs(docs, '45000', fmt).map((x) => x.id)).toEqual(['2']);
  const yen = d({ id: 'y', docType: 'bill', totalMinor: 45000n, currency: 'JPY' });
  expect(searchDocs([yen], '45000', () => '¥45,000').map((x) => x.id)).toEqual(['y']);
});
