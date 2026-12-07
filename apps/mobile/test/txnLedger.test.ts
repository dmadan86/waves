import { describe, expect, it } from 'vitest';
import { format, money, type PersonalTxn } from '@waves/core';
import {
  dayNet,
  filterTxns,
  groupByDay,
  recategoriseRecord,
  rowsSummaries,
  rowsSummary,
  amountInRange,
  cleanBoundText,
} from '../src/lib/txnLedger';

function txn(id: string, overrides: Partial<PersonalTxn> = {}): PersonalTxn {
  return {
    id,
    kind: 'expense',
    amount: 10000n,
    currency: 'INR',
    category: 'food',
    note: null,
    date: '2026-10-25',
    loanId: null,
    recurringId: null,
    ...overrides,
  };
}
const expense = txn('expense', { note: 'Lunch' });
const income = txn('income', { kind: 'income', amount: 30000n });
const transfer = txn('transfer', { loanId: 'loan-1' });

describe('transaction ledger', () => {
  it('groups days with counts and rows in input order without mutation', () => {
    const older = txn('older', { date: '2026-10-24' });
    const rows = Object.freeze([expense, older, income]);
    expect(groupByDay(rows)).toEqual([
      { day: expense.date, count: 2, net: 20000n, currency: 'INR', rows: [expense, income] },
      { day: older.date, count: 1, net: -10000n, currency: 'INR', rows: [older] },
    ]);
    expect(groupByDay([])).toEqual([]);
  });
  it('subtracts expenses and adds income, including repayments', () => {
    expect(dayNet([expense, transfer])).toEqual({ net: -20000n, currency: 'INR' });
    expect(dayNet([expense, income])).toEqual({ net: 20000n, currency: 'INR' });
    expect(dayNet([expense, txn('refund', { kind: 'income' })]).net).toBe(0n);
    expect(dayNet([])).toEqual({ net: 0n, currency: '' });
  });
  it('suppresses mixed-currency totals', () => {
    const rows = [expense, txn('usd', { currency: 'USD' })];
    expect(dayNet(rows)).toEqual({ net: 0n, currency: '' });
    expect(groupByDay(rows)[0]).toMatchObject({ count: 2, net: 0n, currency: '' });
  });
  it('searches notes, category labels and formatted amounts', () => {
    const options = { tab: 'all' as const, locale: 'en', categoryLabel: () => 'Dining' };
    for (const needle of [
      ' LUNCH ',
      'dInInG',
      format(money(expense.amount, expense.currency), { locale: 'en' }),
    ]) {
      expect(filterTxns([expense], { ...options, needle })).toEqual([expense]);
    }
    expect(filterTxns([expense], { ...options, needle: 'missing' })).toEqual([]);
    expect(filterTxns([expense], { ...options, needle: '  ' })).toEqual([expense]);
  });
  it('filters tabs, retaining transfers under their expense or income kind', () => {
    const incoming = txn('incoming', { kind: 'income', loanId: '' });
    const rows = [expense, income, transfer, incoming];
    expect(filterTxns(rows, { tab: 'all', needle: '' })).toEqual(rows);
    expect(filterTxns(rows, { tab: 'expense', needle: '' })).toEqual([expense, transfer]);
    expect(filterTxns(rows, { tab: 'income', needle: '' })).toEqual([income, incoming]);
    expect(filterTxns(rows, { tab: 'transfer', needle: '' })).toEqual([transfer, incoming]);
  });
  it('combines category, month and inclusive date range filters', () => {
    const rows = [
      expense,
      txn('other', { category: 'travel' }),
      txn('old', { date: '2026-09-25' }),
    ];
    expect(
      filterTxns(rows, {
        tab: 'all',
        needle: '',
        categoryMatch: (category) => category === 'food',
        month: '2026-10',
        from: '2026-10-25',
        to: '2026-10-25',
      }),
    ).toEqual([expense]);
  });
});

describe('summary card follows the rows', () => {
  const salary = txn('salary', { kind: 'income', amount: 500000n, date: '2026-11-01' });
  const rent = txn('rent', { amount: 120000n, date: '2026-11-05' });
  it('totals the rows in their main currency, across months', () => {
    const old = txn('old', { kind: 'income', amount: 999n, date: '2026-10-31' });
    expect(rowsSummary([salary, rent, old])).toEqual({
      currency: 'INR',
      income: 500999n,
      expense: 120000n,
      net: 380999n,
      otherCurrencies: 0,
    });
  });
  it('shrinks with the rows: only the filtered entries are summed', () => {
    expect(rowsSummary([rent])).toMatchObject({ income: 0n, expense: 120000n, net: -120000n });
  });
  it('never sums currencies: the busiest one wins, the rest are counted', () => {
    const usd = txn('usd', { currency: 'USD', date: '2026-11-02' });
    expect(rowsSummary([usd, salary, rent])).toMatchObject({
      currency: 'INR',
      net: 380000n,
      otherCurrencies: 1,
    });
  });
  it('is null when there are no rows', () => {
    expect(rowsSummary([])).toBeNull();
  });
});

describe('filter sheet filters', () => {
  const cash = txn('cash', { amount: 5000n, paymentMethod: 'cash' });
  const card = txn('card', { amount: 250000n, paymentMethod: 'card', reimbursable: true });
  const upi = txn('upi', { amount: 99950n, paymentMethod: 'upi', receiptKey: 'k' });
  const all = [cash, card, upi];
  const base = { tab: 'all' as const, needle: '' };
  it('matches a payment method, treating upi and instant_transfer as one', () => {
    expect(filterTxns(all, { ...base, method: 'cash' })).toEqual([cash]);
    expect(filterTxns(all, { ...base, method: 'instant_transfer' })).toEqual([upi]);
  });
  it('bounds the amount in major units, exactly, ignoring bad text', () => {
    expect(filterTxns(all, { ...base, minMajor: '999.50', maxMajor: '2500' })).toEqual([card, upi]);
    expect(filterTxns(all, { ...base, minMajor: 'abc', maxMajor: '50' })).toEqual([cash]);
  });
  it('narrows to reimbursable and to entries with a receipt', () => {
    expect(filterTxns(all, { ...base, reimbursable: true })).toEqual([card]);
    expect(filterTxns(all, { ...base, hasReceipt: true })).toEqual([upi]);
  });
});

describe('bounds across currency scales', () => {
  it('compares decimal bounds exactly for a currency with no minor units', () => {
    const yen = txn('yen', { currency: 'JPY', amount: 11n });
    expect(amountInRange(yen, '10.50', undefined)).toBe(true);
    expect(amountInRange(txn('y10', { currency: 'JPY', amount: 10n }), '10.50')).toBe(false);
    expect(amountInRange(yen, undefined, '10.50')).toBe(false);
  });
  it('keeps two-decimal currencies exact', () => {
    expect(amountInRange(txn('a', { amount: 1050n }), '10.5', '10.50')).toBe(true);
    expect(amountInRange(txn('b', { amount: 1051n }), undefined, '10.50')).toBe(false);
  });
});

describe('localised amount text', () => {
  it('reads Arabic-Indic digits and the Arabic decimal separator', () => {
    expect(cleanBoundText('\u0661\u0662\u066b\u0665')).toBe('12.5');
    expect(cleanBoundText('\u0967\u0968,\u096b')).toBe('12.5');
    expect(cleanBoundText('1,5x')).toBe('1.5');
  });
  it('filters by an Arabic-typed bound', () => {
    const rows = [txn('a', { amount: 5000n }), txn('b', { amount: 20000n })];
    expect(filterTxns(rows, { tab: 'all', needle: '', minMajor: '\u0661\u0660\u0660' })).toEqual([
      rows[1],
    ]);
  });
});

describe('bulk category change', () => {
  it('keeps the property, vehicle, investment and receipt links', () => {
    const linked = txn('l', {
      propertyId: 'p1',
      vehicleId: 'v1',
      vehicleKind: 'fuel',
      investmentId: 'i1',
      receiptKey: 'r1',
      reimbursable: true,
    } as Partial<PersonalTxn>);
    const record = recategoriseRecord(linked, 'travel');
    expect(record).toMatchObject({ recordId: 'l', recordKind: 'txn' });
    expect(record.data).toMatchObject({
      category: 'travel',
      propertyId: 'p1',
      vehicleId: 'v1',
      investmentId: 'i1',
      receiptKey: 'r1',
      reimbursable: true,
    });
  });
});

describe('summaries per currency', () => {
  it('does not count an investment withdrawal as income', () => {
    const rows = [
      txn('s', { kind: 'income', amount: 100000n, category: 'salary' }),
      txn('w', { kind: 'income', amount: 50000n, category: 'inv.fd' }),
      txn('e', { amount: 20000n }),
    ];
    expect(rowsSummaries(rows)[0]).toMatchObject({ income: 100000n, expense: -30000n });
  });
  it('lists each currency with the ledger rule', () => {
    const rows = [txn('a'), txn('b', { currency: 'USD', amount: 5n, kind: 'income' })];
    expect(rowsSummaries(rows).map((x) => [x.currency, x.income, x.expense])).toEqual([
      ['INR', 0n, 10000n],
      ['USD', 5n, 0n],
    ]);
  });
});
