import { describe, expect, it } from 'vitest';
import type { PersonalTxn } from '@waves/core';

import { txnsToCsv, txnsToHtml, txnTotals, type TxnExportLabels } from '../src/lib/txnExport';

const labels: TxnExportLabels = {
  title: 'Transactions',
  generatedOn: 'Generated',
  date: 'Date',
  type: 'Type',
  amount: 'Amount',
  currency: 'Currency',
  category: 'Category',
  note: 'Note',
  method: 'Method',
  reimbursable: 'Reimbursable',
  income: 'Income',
  expense: 'Expense',
  yes: 'Yes',
  categoryName: (id) => id ?? 'Other',
  methodName: (id) => id.toUpperCase(),
};

function txn(id: string, o: Partial<PersonalTxn> = {}): PersonalTxn {
  return {
    id,
    kind: 'expense',
    amount: 12345n,
    currency: 'INR',
    category: 'food',
    note: null,
    date: '2026-11-02',
    loanId: null,
    recurringId: null,
    ...o,
  };
}

describe('txnsToCsv', () => {
  it('writes exact major-unit amounts, quotes commas and defuses formulas', () => {
    const csv = txnsToCsv(
      [
        txn('a', { note: 'Lunch, with "team"', paymentMethod: 'cash', reimbursable: true }),
        txn('b', { kind: 'income', amount: 5n, currency: 'USD', note: '=SUM(A1)' }),
      ],
      labels,
    );
    const lines = csv.replace('﻿', '').trimEnd().split('\r\n');
    expect(lines[0]).toBe('Date,Type,Amount,Currency,Category,Note,Method,Reimbursable');
    expect(lines[1]).toBe('2026-11-02,Expense,123.45,INR,food,"Lunch, with ""team""",CASH,Yes');
    expect(lines[2]).toBe("2026-11-02,Income,0.05,USD,food,'=SUM(A1),,");
  });
});

describe('txnTotals / txnsToHtml', () => {
  it('totals per currency without mixing them', () => {
    const rows = [
      txn('a'),
      txn('b', { kind: 'income', amount: 1000n }),
      txn('c', { currency: 'USD' }),
    ];
    expect(txnTotals(rows)).toEqual([
      { currency: 'INR', income: 1000n, expense: 12345n },
      { currency: 'USD', income: 0n, expense: 12345n },
    ]);
  });
  it('escapes markup in notes', () => {
    const html = txnsToHtml([txn('a', { note: '<b>x</b>' })], labels, {
      locale: 'en-IN',
      generatedOn: '6 Dec 2026',
      dir: 'ltr',
    });
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
  });
});
