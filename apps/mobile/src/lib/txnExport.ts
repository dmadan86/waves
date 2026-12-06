/**
 * The shown transactions as a file: CSV for a spreadsheet, HTML for a PDF. Pure — the screen
 * resolves every word (category, method, headers) and does the writing and sharing.
 * Amounts stay bigint minor units until they are printed with `toMajorString`/`format`.
 */

import { format, money, toMajorString, type CurrencyCode, type PersonalTxn } from '@waves/core';

import { escapeHtml } from '@/data/groupExportHtml';

export interface TxnExportLabels {
  readonly title: string;
  readonly generatedOn: string;
  readonly date: string;
  readonly type: string;
  readonly amount: string;
  readonly currency: string;
  readonly category: string;
  readonly note: string;
  readonly method: string;
  readonly reimbursable: string;
  readonly income: string;
  readonly expense: string;
  readonly yes: string;
  /** Category id → words; `null` ids read as the caller's "other". */
  readonly categoryName: (id: string | null) => string;
  readonly methodName: (id: string) => string;
}

/** A spreadsheet runs a cell starting with these as a formula; a leading quote defuses it. */
const FORMULA = /^[=+\-@\t\r]/;

function csvCell(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function txnsToCsv(rows: readonly PersonalTxn[], labels: TxnExportLabels): string {
  const head = [
    labels.date,
    labels.type,
    labels.amount,
    labels.currency,
    labels.category,
    labels.note,
    labels.method,
    labels.reimbursable,
  ];
  const lines = rows.map((txn) =>
    [
      txn.date,
      txn.kind === 'income' ? labels.income : labels.expense,
      toMajorString(money(txn.amount, txn.currency)),
      txn.currency,
      labels.categoryName(txn.category),
      txn.note?.trim() ?? '',
      txn.paymentMethod ? labels.methodName(txn.paymentMethod) : '',
      txn.reimbursable ? labels.yes : '',
    ]
      .map(csvCell)
      .join(','),
  );
  // CRLF and a BOM, so Excel opens Tamil, Hindi and Arabic text as UTF-8.
  return `﻿${[head.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`;
}

/** Per-currency income and expense of the rows — never summed across currencies. */
export function txnTotals(
  rows: readonly PersonalTxn[],
): { currency: CurrencyCode; income: bigint; expense: bigint }[] {
  const totals = new Map<string, { currency: CurrencyCode; income: bigint; expense: bigint }>();
  for (const txn of rows) {
    const t = totals.get(txn.currency) ?? { currency: txn.currency, income: 0n, expense: 0n };
    if (txn.kind === 'income') t.income += txn.amount;
    else t.expense += txn.amount;
    totals.set(txn.currency, t);
  }
  return [...totals.values()];
}

export function txnsToHtml(
  rows: readonly PersonalTxn[],
  labels: TxnExportLabels,
  opts: { locale: string; generatedOn: string; dir: 'ltr' | 'rtl' },
): string {
  const fmt = (amount: bigint, currency: CurrencyCode): string =>
    format(money(amount, currency), { locale: opts.locale });
  const totals = txnTotals(rows)
    .map(
      (t) =>
        `<div>${escapeHtml(labels.income)} ${escapeHtml(fmt(t.income, t.currency))} · ` +
        `${escapeHtml(labels.expense)} ${escapeHtml(fmt(t.expense, t.currency))}</div>`,
    )
    .join('');
  const body = rows
    .map((txn) => {
      const what = [txn.note?.trim() || labels.categoryName(txn.category)]
        .concat(txn.paymentMethod ? [labels.methodName(txn.paymentMethod)] : [])
        .join(' · ');
      const sign = txn.kind === 'income' ? '+' : '-';
      return (
        `<tr><td>${escapeHtml(txn.date)}</td><td>${escapeHtml(what)}</td>` +
        `<td class="n">${escapeHtml(sign + fmt(txn.amount, txn.currency))}</td></tr>`
      );
    })
    .join('');
  return (
    `<!doctype html><html dir="${opts.dir}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><style>` +
    `body{font-family:-apple-system,Roboto,sans-serif;font-size:11px;color:#111;margin:24px}` +
    `h1{font-size:18px;margin:0 0 4px}.m{color:#555;margin-bottom:12px}` +
    `table{width:100%;border-collapse:collapse}td{padding:5px 4px;border-bottom:1px solid #ddd}` +
    `td.n{text-align:end;white-space:nowrap}tr{page-break-inside:avoid}` +
    `</style></head><body><h1>${escapeHtml(labels.title)}</h1>` +
    `<div class="m">${escapeHtml(labels.generatedOn)} ${escapeHtml(opts.generatedOn)}</div>` +
    `<div class="m">${totals}</div><table>${body}</table></body></html>`
  );
}
