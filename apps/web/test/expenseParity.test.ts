/**
 * Batch 3 logic: several payers, adjustments, foreign-currency rates, receipts
 * and scans. The arithmetic itself is @waves/core's; these pin what the browser
 * feeds it and reads back.
 */

import { describe, expect, it, vi } from 'vitest';

// The helpers under test are pure; only their network seams need a client.
vi.mock('../src/lib/waves', () => ({ supabase: {}, waves: {} }));

import { computeShares, type ParsedReceipt } from '@waves/core';
import type { ExpenseVersion } from '@waves/api-client';

import { parseSignedAmountText } from '../src/lib/amount';
import { currencyOptions } from '../src/lib/currencies';
import { editorFromVersion } from '../src/lib/expenseEditor';
import { fitWithin, isAttachable } from '../src/lib/expenseAttachments';
import { convertedMinor, fxFromText, fxToText, pinnedFx, readFxReply } from '../src/lib/expenseFx';
import { payerProblemKey, resolvePayers } from '../src/lib/expensePayers';
import { formFromScan } from '../src/lib/receiptScan';
import { seedFromScan } from '../src/lib/scanSeed';

const seed = '00000000-0000-4000-8000-000000000001';

describe('several payers', () => {
  it('a lone payer carries the whole bill, whatever was typed', () => {
    const r = resolvePayers({
      amount: 10000n,
      selected: ['a'],
      typed: { a: '3' },
      currency: 'INR',
      seed,
    });
    expect([...r.payers]).toEqual([['a', 10000n]]);
    expect(r.problem).toBeNull();
  });

  it('a typed figure stands and the other payer takes what is left', () => {
    const r = resolvePayers({
      amount: 100000n,
      selected: ['a', 'b'],
      typed: { a: '600' },
      currency: 'INR',
      seed,
    });
    expect(r.payers.get('a')).toBe(60000n);
    expect(r.payers.get('b')).toBe(40000n);
    expect(r.problem).toBeNull();
  });

  it('with no figures typed the bill is shared evenly, odd paisa included', () => {
    const r = resolvePayers({
      amount: 10001n,
      selected: ['a', 'b'],
      typed: {},
      currency: 'INR',
      seed,
    });
    expect((r.payers.get('a') ?? 0n) + (r.payers.get('b') ?? 0n)).toBe(10001n);
  });

  it('says so when everyone typed and it does not add up', () => {
    const r = resolvePayers({
      amount: 100000n,
      selected: ['a', 'b'],
      typed: { a: '600', b: '300' },
      currency: 'INR',
      seed,
    });
    expect(r.problem && payerProblemKey(r.problem)).toBe('short');
    expect(r.problem?.delta).toBe(10000n);
    const over = resolvePayers({
      amount: 100000n,
      selected: ['a', 'b'],
      typed: { a: '700', b: '500' },
      currency: 'INR',
      seed,
    });
    expect(over.problem && payerProblemKey(over.problem)).toBe('over');
  });

  it('an unreadable figure is a problem, never quietly a blank', () => {
    const r = resolvePayers({
      amount: 10000n,
      selected: ['a', 'b'],
      typed: { a: '-5' },
      currency: 'INR',
      seed,
    });
    expect(r.unreadable).toBe(true);
    expect(r.problem && payerProblemKey(r.problem, r.unreadable)).toBe('unreadable');
  });

  it('nobody selected is a problem, not a crash', () => {
    expect(
      resolvePayers({ amount: 1n, selected: [], typed: {}, currency: 'INR', seed }).problem,
    ).not.toBeNull();
  });
});

describe('adjustment split', () => {
  it('reads a signed figure and a blank', () => {
    expect(parseSignedAmountText('-50', 'INR')).toBe(-5000n);
    expect(parseSignedAmountText('+12.5', 'INR')).toBe(1250n);
    expect(parseSignedAmountText('', 'INR')).toBe(0n);
    expect(parseSignedAmountText('abc', 'INR')).toBeNull();
  });

  it('applies the adjustment first and splits the rest equally (core)', () => {
    const shares = computeShares({
      amount: 100000n,
      currency: 'INR',
      params: { kind: 'adjustment', adjustments: { a: 12000n, b: 0n } },
      participants: ['a', 'b'],
      seed,
    });
    expect(shares.get('a')).toBe(56000n);
    expect(shares.get('b')).toBe(44000n);
  });

  it('opens a stored adjustment back into the editor', () => {
    const version = {
      currency: 'INR',
      split_params: { kind: 'adjustment', adjustments: { a: '12000', b: '-500' } },
    } as unknown as ExpenseVersion;
    const split = editorFromVersion(version);
    expect(split?.kind).toBe('adjustment');
    expect(split?.adjust).toEqual({ a: '120.00', b: '-5.00' });
  });

  it('refuses an itemised split rather than flattening it', () => {
    const version = {
      currency: 'INR',
      split_params: { kind: 'itemized', items: [{ total: '100' }], claims: { 0: ['a'] } },
    } as unknown as ExpenseVersion;
    expect(editorFromVersion(version)).toBeNull();
  });
});

describe('foreign currency and its rate', () => {
  it('turns a typed rate into an exact rational and back', () => {
    const fx = fxFromText('91.25', 'EUR', 'INR');
    expect(fx).toMatchObject({ num: '9125', den: '100', from: 'EUR', to: 'INR', source: 'manual' });
    expect(fxToText(fx!)).toBe('91.25');
    expect(fxFromText('91,25', 'EUR', 'INR')?.num).toBe('9125');
  });

  it('writes a small rate back without cutting it to two digits, or to zero', () => {
    const record = (num: string, den: string) => ({
      num,
      den,
      from: 'VND',
      to: 'USD',
      ts: '2026-12-01T00:00:00Z',
      source: 'ecb',
    });
    expect(fxToText(record('379123', '10000000000'))).toBe('0.0000379123');
    expect(fxToText(record('24', '100000000'))).toBe('0.00000024');
    expect(fxToText(record('9125123456', '100000000'))).toBe('91.251235');
  });

  it('refuses nonsense, zero and a same-currency rate', () => {
    expect(fxFromText('abc', 'EUR', 'INR')).toBeNull();
    expect(fxFromText('0', 'EUR', 'INR')).toBeNull();
    expect(fxFromText('-3', 'EUR', 'INR')).toBeNull();
    expect(fxFromText('1', 'INR', 'INR')).toBeNull();
  });

  it('converts in bigint across different minor units', () => {
    const fx = fxFromText('91.25', 'EUR', 'INR')!;
    expect(convertedMinor(5000n, 'EUR', fx)).toBe(456250n);
    const yen = fxFromText('0.55', 'JPY', 'INR')!;
    expect(convertedMinor(1000n, 'JPY', yen)).toBe(55000n);
  });

  it("uses the group's pinned rate for the pair", () => {
    const rates = {
      EUR: { num: '9000', den: '100', ts: '2026-12-01T00:00:00Z', source: 'manual' },
    };
    expect(pinnedFx(rates, 'EUR', 'INR')?.num).toBe('9000');
    expect(pinnedFx(rates, 'USD', 'INR')).toBeNull();
    expect(pinnedFx(null, 'EUR', 'INR')).toBeNull();
  });

  it('never applies a rate from another day unasked', () => {
    const record = { num: '1', den: '1', from: 'EUR', to: 'INR', ts: 't', source: 's' };
    expect(readFxReply(record).kind).toBe('fresh');
    expect(readFxReply({ ...record, stale: true, day: '2026-12-01' })).toMatchObject({
      kind: 'stale',
      day: '2026-12-01',
    });
    expect(readFxReply({ ...record, stale: true }).kind).toBe('none');
    expect(readFxReply(null).kind).toBe('none');
    const fresh = readFxReply({ ...record, stale: false });
    expect(fresh.kind === 'fresh' && 'stale' in fresh.record).toBe(false);
  });

  it('lists the group currency first, then every other', () => {
    const options = currencyOptions('en', ['INR', 'EUR']);
    expect(options.slice(0, 2).map((o) => o.code)).toEqual(['INR', 'EUR']);
    expect(options.length).toBeGreaterThan(20);
    expect(new Set(options.map((o) => o.code)).size).toBe(options.length);
  });
});

describe('receipts and scans', () => {
  it('only takes images under the ceiling', () => {
    expect(isAttachable({ type: 'image/jpeg', size: 1000 })).toBe(true);
    expect(isAttachable({ type: 'application/pdf', size: 1000 })).toBe(false);
    expect(isAttachable({ type: 'image/png', size: 16 * 1024 * 1024 })).toBe(false);
    expect(isAttachable({ type: 'image/png', size: 0 })).toBe(false);
  });

  it('shrinks the long edge to 2000 and never enlarges', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  const parsed: ParsedReceipt = {
    merchant: ' Cafe Blue ',
    date: '2026-12-05',
    currency: 'INR',
    items: [
      { label: 'Dosa', qty: 2, unitPrice: 6000, total: 12000, confidence: 0.9 },
      { label: 'Coffee', qty: 1, unitPrice: null, total: 8000, confidence: 0.9 },
    ],
    subtotal: 20000,
    taxes: [{ label: 'GST', amount: 1000 }],
    serviceCharge: 500,
    tip: null,
    discounts: [{ label: 'Promo', amount: -200 }],
    grandTotal: 21300,
  };

  it('fills the form from the printed total, in the receipt currency', () => {
    expect(formFromScan(parsed, 'INR')).toEqual({
      currency: 'INR',
      description: 'Cafe Blue',
      amountText: '213.00',
      date: '2026-12-05',
    });
    expect(formFromScan({ ...parsed, currency: 'JPY', grandTotal: 1200 }, 'INR')).toMatchObject({
      currency: 'JPY',
      amountText: '1200',
    });
    expect(formFromScan({ ...parsed, date: 'yesterday' }, 'INR').date).toBeNull();
  });

  it('seeds the itemiser, extras as positive figures, only in the group currency', () => {
    expect(seedFromScan(parsed, 'INR')).toEqual({
      description: 'Cafe Blue',
      lines: [
        { label: 'Dosa', amountText: '120.00' },
        { label: 'Coffee', amountText: '80.00' },
      ],
      extras: { taxes: '10.00', serviceCharge: '5.00', tip: '', discounts: '2.00' },
    });
    expect(seedFromScan(parsed, 'USD')).toBeNull();
    expect(seedFromScan({ ...parsed, items: [] }, 'INR')).toBeNull();
  });
});
