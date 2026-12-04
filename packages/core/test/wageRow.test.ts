import { describe, expect, it } from 'vitest';

import { buildWageRun, parseSignedMinor, payToSave, rowTerms, startingRow } from '../src';

const ctx = { currency: 'INR' as const, dailyRate: 800_00n, dueOutstanding: 0n };
const start = (saved = {}, dailyRate = 800_00n) =>
  startingRow({
    saved,
    dailyRate,
    currency: 'INR',
    daysText: '6',
    hoursText: '48',
    otHoursText: '3',
  });

describe('startingRow: prefill from the saved pay type', () => {
  it('no saved type: daily when there is a rate, else a typed amount', () => {
    expect(start().mode).toBe('days_rate');
    expect(start({}, 0n).mode).toBe('fixed_weekly');
  });
  it('monthly, hourly, piece and weekly carry their saved amounts', () => {
    const monthly = { payType: 'monthly' as const, payAmountMinor: '2200000' };
    // A week never prefills the whole monthly salary; a month-long period does.
    expect(start(monthly)).toMatchObject({ mode: 'fixed_monthly', fixed: '' });
    expect(
      startingRow({
        saved: monthly,
        dailyRate: 0n,
        currency: 'INR',
        daysText: '',
        hoursText: '',
        otHoursText: '',
        periodDays: 30,
      }).fixed,
    ).toBe('22000.00');
    expect(
      start({
        payType: 'hourly',
        payAmountMinor: '9000',
        hourlyRateMinor: '9000',
        otRateMinor: '12000',
      }),
    ).toMatchObject({
      mode: 'hours_rate',
      rate: '90.00',
      otRate: '120.00',
      hours: '48',
      otHours: '3',
    });
    expect(start({ payType: 'piece', payAmountMinor: '200' })).toMatchObject({
      mode: 'qty_rate',
      rate: '2.00',
    });
    expect(start({ payType: 'weekly', payAmountMinor: '500000' }).fixed).toBe('5000.00');
  });
});

describe('rowTerms', () => {
  it('days: the person daily rate; overtime needs a rate', () => {
    const r = rowTerms({ ...start(), otRate: '' }, ctx);
    expect(r.terms?.calcMode).toBe('days_rate');
    expect(r.invalid).toBe(true);
    const ok = rowTerms({ ...start(), otRate: '100' }, ctx);
    expect(ok.invalid).toBe(false);
    expect(ok.terms).toMatchObject({ otHours: '3', otRateMinor: 10000n });
  });
  it('daily with no rate set waits instead of paying zero', () => {
    expect(rowTerms(start({}, 0n), { ...ctx, dailyRate: 0n }).terms).toBeNull();
    expect(
      rowTerms({ ...start({}, 0n), mode: 'days_rate' }, { ...ctx, dailyRate: 0n }).terms,
    ).toBeNull();
  });
  it('missing main figure leaves the line out, not invalid', () => {
    expect(rowTerms({ ...start(), mode: 'qty_rate' }, ctx)).toEqual({
      terms: null,
      invalid: false,
    });
  });
  it('recovery, deductions, rounding, part pay and due map to terms', () => {
    const r = rowTerms(
      {
        ...start({ payType: 'piece', payAmountMinor: '200' }),
        qty: '1200',
        unit: 'bricks',
        recovery: '500',
        deductions: [
          { label: ' Tool ', amount: '100' },
          { label: '', amount: '' },
        ],
        rounding: '-0.5',
        payNow: '1000',
        includeDue: true,
        otHours: '',
      },
      { ...ctx, dueOutstanding: 600_00n },
    );
    expect(r.invalid).toBe(false);
    expect(r.terms).toMatchObject({
      calcMode: 'qty_rate',
      qty: '1200',
      unitLabel: 'bricks',
      rateMinor: 200n,
      recoveryMinor: 50000n,
      deductions: [{ label: 'Tool', amountMinor: 10000n }],
      roundingMinor: -50n,
      dueMinor: 60000n,
      paidMinor: 100000n,
    });
  });
  it('a deduction without a name or a round-off that is not a number is invalid', () => {
    expect(rowTerms({ ...start(), deductions: [{ label: '', amount: '5' }] }, ctx).invalid).toBe(
      true,
    );
    expect(rowTerms({ ...start(), rounding: 'abc' }, ctx).invalid).toBe(true);
  });
  it('feeds buildWageRun: the example from the spec, 1,200 bricks x 2 less tool and round off', () => {
    const { terms } = rowTerms(
      {
        ...start({ payType: 'piece', payAmountMinor: '200' }),
        qty: '1200',
        deductions: [{ label: 'Tool', amount: '0.5' }],
        rounding: '0.5',
      },
      ctx,
    );
    const [line] = buildWageRun([], new Map([['m', terms!]]), '2026-11-07', 100n);
    expect([line?.gross, line?.net]).toEqual([240000n, 240000n]);
  });
});

describe('parseSignedMinor and payToSave', () => {
  it('reads signs and refuses junk', () => {
    expect(parseSignedMinor('', 'INR')).toBe(0n);
    expect(parseSignedMinor('-1.5', 'INR')).toBe(-150n);
    expect(parseSignedMinor('−1', 'INR')).toBe(-100n);
    expect(parseSignedMinor('+2', 'INR')).toBe(200n);
    expect(parseSignedMinor('-', 'INR')).toBeNull();
    expect(parseSignedMinor('1x', 'INR')).toBeNull();
  });
  it('days saves nothing; the others save their type and amount', () => {
    expect(payToSave(start(), 'INR')).toBeNull();
    expect(payToSave({ ...start(), mode: 'fixed_monthly', fixed: '22000' }, 'INR')).toEqual({
      payType: 'monthly',
      payAmountMinor: '2200000',
    });
    expect(payToSave({ ...start(), mode: 'hours_rate', rate: '90' }, 'INR')).toEqual({
      payType: 'hourly',
      payAmountMinor: '9000',
      hourlyRateMinor: '9000',
    });
    expect(payToSave({ ...start(), mode: 'qty_rate', rate: '' }, 'INR')).toBeNull();
  });
});
