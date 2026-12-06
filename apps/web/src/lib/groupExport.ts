import { formatMinor } from '@waves/core';

export interface ExportInclude {
  expenses: boolean;
  balances: boolean;
  settlements: boolean;
}
export type ExportKind = 'expense' | 'balance' | 'settlement' | 'total';
export interface ExportRow {
  kind: ExportKind;
  section: string;
  date: string;
  description: string;
  currency: string;
  amount: string;
  from: string;
  to: string;
}
export interface ExportExpense {
  date: string;
  description: string;
  currency: string;
  amount: bigint | number | string;
}
export interface ExportSettlement {
  date: string;
  currency: string;
  amount: bigint | number | string;
  from: string;
  to: string;
}
export interface ExportBalance {
  currency: string;
  amount: bigint | number | string;
  member: string;
}

const SECTION = {
  expense: 'Expense',
  balance: 'Balance',
  settlement: 'Settlement',
  total: 'Total',
} as const;

/**
 * A spreadsheet runs a cell that starts with = + - @ tab or CR as a formula.
 * Prefixing a single quote makes it text in Excel, Sheets and Numbers alike.
 */
export function neutraliseCell(value: string): string {
  // A formatter-made negative amount is a number, not a formula.
  if (/^-[\d,]+(\.\d+)?$/.test(value)) return value;
  return /^\s*[=+\-@]|^[\t\r]/.test(value) ? `'${value}` : value;
}

/** One CSV field: formula-neutralised, then quoted. */
export function csvCell(value: string): string {
  return `"${neutraliseCell(value).replaceAll('"', '""')}"`;
}

/** The rows with every text cell neutralised, for CSV and Excel (JSON keeps the raw text). */
export function safeRows(rows: readonly ExportRow[]): ExportRow[] {
  return rows.map((row) => ({
    ...row,
    description: neutraliseCell(row.description),
    from: neutraliseCell(row.from),
    to: neutraliseCell(row.to),
    amount: neutraliseCell(row.amount),
    currency: neutraliseCell(row.currency),
    date: neutraliseCell(row.date),
  }));
}

const asBig = (value: bigint | number | string): bigint => BigInt(value);

/**
 * Every row stays in its own currency, with the ISO code beside it; a total per
 * currency closes the expenses and the settlements. Currencies are never added
 * together (ADR-003).
 */
export function buildGroupExportRows(input: {
  include: ExportInclude;
  expenses: ExportExpense[];
  balances: ExportBalance[];
  settlements: ExportSettlement[];
}): ExportRow[] {
  const rows: ExportRow[] = [];
  const row = (kind: ExportKind, over: Partial<ExportRow>): ExportRow => ({
    kind,
    section: SECTION[kind],
    date: '',
    description: '',
    currency: '',
    amount: '',
    from: '',
    to: '',
    ...over,
  });
  const totals = (kind: ExportKind, label: string, lines: readonly ExportExpense[]) => {
    const sums = new Map<string, bigint>();
    for (const line of lines)
      sums.set(line.currency, (sums.get(line.currency) ?? 0n) + asBig(line.amount));
    for (const [currency, sum] of [...sums].sort(([a], [b]) => a.localeCompare(b)))
      rows.push(
        row('total', {
          section: `${SECTION.total} ${SECTION[kind]}`,
          description: label,
          currency,
          amount: formatMinor(sum, currency),
        }),
      );
  };
  if (input.include.expenses) {
    for (const line of input.expenses)
      rows.push(
        row('expense', {
          date: line.date,
          description: line.description,
          currency: line.currency,
          amount: formatMinor(line.amount, line.currency),
        }),
      );
    totals('expense', 'Expenses', input.expenses);
  }
  if (input.include.balances)
    for (const line of input.balances)
      rows.push(
        row('balance', {
          description: line.member,
          currency: line.currency,
          amount: formatMinor(line.amount, line.currency),
        }),
      );
  if (input.include.settlements) {
    for (const line of input.settlements)
      rows.push(
        row('settlement', {
          date: line.date,
          currency: line.currency,
          amount: formatMinor(line.amount, line.currency),
          from: line.from,
          to: line.to,
        }),
      );
    totals(
      'settlement',
      'Settlements',
      input.settlements.map((line) => ({ ...line, date: line.date, description: '' })),
    );
  }
  return rows;
}

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export interface ExportHtmlLabels {
  title: string;
  generated: string;
  kinds: Record<ExportKind, string>;
  colDate: string;
  colDescription: string;
  colAmount: string;
  colFromTo: string;
}

/**
 * The printable statement. Printing to PDF from the browser shapes Tamil,
 * Devanagari and Arabic with the system's Noto-class fonts, which a hand-built
 * PDF with base-14 fonts cannot do (the same approach as the phone's export).
 */
export function renderExportHtml(
  rows: readonly ExportRow[],
  labels: ExportHtmlLabels,
  lang: string,
  rtl: boolean,
): string {
  const cell = (value: string, cls = '') =>
    `<td${cls ? ` class="${cls}"` : ''}>${escapeHtml(value)}</td>`;
  const body = rows
    .map(
      (row) =>
        `<tr class="${row.kind}">${cell(labels.kinds[row.kind])}${cell(row.date)}${cell(row.description)}${cell(
          row.from ? `${row.from} → ${row.to}` : '',
        )}${cell(`${row.amount} ${row.currency}`.trim(), 'num')}</tr>`,
    )
    .join('');
  return `<!doctype html><html lang="${escapeHtml(lang)}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escapeHtml(
    labels.title,
  )}</title><style>
body{font-family:'Noto Sans','Noto Sans Tamil','Noto Sans Devanagari','Noto Sans Arabic','Tamil Sangam MN','Devanagari Sangam MN',Arial,sans-serif;color:#111;margin:24px}
h1{font-size:20px;margin:0 0 4px}p{color:#555;margin:0 0 16px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:6px 8px;border-bottom:1px solid #ddd;text-align:start;vertical-align:top}
td.num{text-align:end;white-space:nowrap;unicode-bidi:plaintext}tr.total td{font-weight:700;background:#f4f4f4}
</style></head><body><h1>${escapeHtml(labels.title)}</h1><p>${escapeHtml(labels.generated)}</p><table><thead><tr><th></th><th>${escapeHtml(
    labels.colDate,
  )}</th><th>${escapeHtml(labels.colDescription)}</th><th>${escapeHtml(labels.colFromTo)}</th><th class="num">${escapeHtml(
    labels.colAmount,
  )}</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
}
