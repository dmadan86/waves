/**
 * Company statements as a document: an employee's statement, or the admin's
 * summary, rendered to a PDF page (HTML) or an Excel workbook from one model.
 *
 * Pure. The model is built from `@waves/core`'s statement and summary maths over
 * the entries the viewer can read, and an employee's export is filtered to their
 * own member id a second time here, so it cannot carry anyone else's rows even if
 * a caller passed too many. No photo, path or URL is ever in the model.
 */

import {
  companyStatement,
  companySummary,
  format,
  toMajorString,
  type CompanyEntry,
  type CompanyStatementTotals,
  type CurrencyCode,
} from '@waves/core';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isRtlLocale(locale: string): boolean {
  return /^ar\b/i.test(locale) || locale.toLowerCase().startsWith('ar-');
}

/** A table cell: the text to print, and the number a spreadsheet should sum. */
export interface CompanyCell {
  readonly text: string;
  readonly value?: number;
  /** Money only: the exact major-unit string from the bigint (the number above can round). */
  readonly exact?: string;
}

export interface CompanyExportSection {
  readonly heading: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly CompanyCell[])[];
}

export interface CompanyExportModel {
  readonly title: string;
  readonly subtitle: string;
  readonly generatedOn: string;
  readonly headline: readonly (readonly [string, string])[];
  readonly sections: readonly CompanyExportSection[];
  readonly isRtl: boolean;
  readonly footer: string;
}

export interface CompanyExportLabels {
  readonly statement: string;
  readonly summary: string;
  readonly generatedOn: string;
  readonly balance: string;
  readonly companyOwesAll: string;
  readonly employeesOweAll: (amount: string) => string;
  readonly companyOwesYou: string;
  readonly youOweCompany: string;
  readonly settled: string;
  readonly totals: string;
  readonly byCategory: string;
  readonly employees: string;
  readonly entries: string;
  readonly pending: string;
  readonly brought: string;
  readonly colDate: string;
  readonly colType: string;
  readonly colMember: string;
  readonly colEmployeeId: string;
  readonly colPaidBy: string;
  readonly companyPayer: string;
  readonly colStatus: string;
  readonly colAmount: string;
  readonly colBalance: string;
  readonly colNote: string;
  readonly colReview: string;
  readonly colVendor: string;
  readonly colGstin: string;
  readonly colInvoice: string;
  readonly colGst: string;
  /** Mileage and reimbursed-on details printed with the note. */
  readonly detail: (entry: CompanyEntry, all: readonly CompanyEntry[]) => string;
  readonly none: string;
  readonly footer: string;
  /** Entry kind (and expense category) as printed. */
  readonly kind: (entry: CompanyEntry) => string;
  readonly category: (key: string) => string;
  readonly status: (entry: CompanyEntry) => string;
  /** Totals rows in print order. */
  readonly totalRows: (totals: CompanyStatementTotals) => readonly (readonly [string, bigint])[];
  /** Sentence for a closing balance (employee statement). */
}

export type CompanyExportInput =
  | {
      readonly scope: 'employee';
      readonly memberId: string;
      readonly employeeName: string;
    }
  | {
      readonly scope: 'admin';
      readonly names: ReadonlyMap<string, string>;
      readonly employeeIds?: ReadonlyMap<string, string | null | undefined>;
    };

export function buildCompanyExport(
  input: CompanyExportInput & {
    readonly entries: readonly CompanyEntry[];
    readonly company: string;
    readonly currency: string;
    readonly locale: string;
    readonly from: string;
    readonly to: string;
    readonly generatedOn: string;
    /** The period as the person picked it ("This month"), printed under the title. */
    readonly periodLabel: string;
    readonly labels: CompanyExportLabels;
  },
): CompanyExportModel {
  const { labels, currency, locale } = input;
  const code = currency as CurrencyCode;
  const cell = (minor: bigint): CompanyCell => ({
    text: format({ minor, currency: code }, { locale }),
    value: Number(toMajorString({ minor, currency: code })),
    exact: toMajorString({ minor, currency: code }),
  });
  const text = (value: string | null | undefined): CompanyCell => ({ text: value ?? '' });
  const abs = (minor: bigint): bigint => (minor < 0n ? -minor : minor);
  // GST and vendor columns appear only when some entry carries them.
  const gstShown = input.entries.some(
    (e) => !e.deleted && (e.gstAmount !== null || e.vendor || e.gstin || e.invoiceNo),
  );
  const gstColumns = gstShown
    ? [labels.colVendor, labels.colGstin, labels.colInvoice, labels.colGst]
    : [];
  const gstCells = (entry: CompanyEntry): CompanyCell[] =>
    gstShown
      ? [
          text(entry.vendor),
          text(entry.gstin),
          text(entry.invoiceNo),
          entry.gstAmount !== null ? cell(entry.gstAmount) : text(''),
        ]
      : [];
  const noteOf = (entry: CompanyEntry): CompanyCell =>
    text([entry.note, labels.detail(entry, input.entries)].filter(Boolean).join(' · '));

  if (input.scope === 'employee') {
    // Own rows only, whatever the caller passed.
    const own = input.entries.filter(
      (entry) => !entry.paidByCompany && entry.memberId === input.memberId,
    );
    const statement = companyStatement(own, {
      memberId: input.memberId,
      from: input.from,
      to: input.to,
    });
    const side =
      statement.side === 'settled'
        ? labels.settled
        : statement.side === 'company_owes'
          ? labels.companyOwesYou
          : labels.youOweCompany;
    return {
      title: `${labels.statement} · ${input.employeeName}`,
      subtitle: `${input.company} · ${input.periodLabel}`,
      generatedOn: input.generatedOn,
      headline: [
        [
          labels.balance,
          `${format({ minor: abs(statement.closing), currency: code }, { locale })} · ${side}`,
        ],
      ],
      isRtl: isRtlLocale(locale),
      footer: labels.footer,
      sections: [
        {
          heading: labels.totals,
          columns: ['', labels.colAmount],
          rows: [
            ...(statement.opening !== 0n ? [[text(labels.brought), cell(statement.opening)]] : []),
            ...labels
              .totalRows(statement.totals)
              .filter(([, value]) => value !== 0n)
              .map(([label, value]) => [text(label), cell(value)]),
          ],
        },
        {
          heading: labels.entries,
          columns: [
            labels.colDate,
            labels.colType,
            labels.colNote,
            labels.colAmount,
            labels.colBalance,
            ...gstColumns,
          ],
          rows: statement.rows.map(({ entry, delta, running }) => [
            text(entry.occurredOn),
            text(labels.kind(entry)),
            noteOf(entry),
            cell(entry.kind === 'wages' ? entry.amount : delta),
            cell(running),
            ...gstCells(entry),
          ]),
        },
        {
          heading: labels.pending,
          columns: [
            labels.colDate,
            labels.colType,
            labels.colStatus,
            labels.colAmount,
            labels.colReview,
          ],
          rows: statement.pending.map((entry) => [
            text(entry.occurredOn),
            text(labels.kind(entry)),
            text(labels.status(entry)),
            cell(entry.amount),
            text(entry.reviewNote),
          ]),
        },
      ],
    };
  }

  const summary = companySummary(input.entries, { from: input.from, to: input.to });
  const name = (id: string): string => input.names.get(id) ?? '';
  const live = input.entries
    .filter(
      (entry) => !entry.deleted && entry.occurredOn >= input.from && entry.occurredOn <= input.to,
    )
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.id.localeCompare(b.id));
  const totals = { ...summary.totals, byCategory: { ...summary.totals.byCategory } };
  for (const entry of live) {
    if (
      !entry.paidByCompany ||
      entry.kind !== 'expense' ||
      (entry.status !== 'approved' && entry.status !== 'reimbursed')
    )
      continue;
    totals.expenses += entry.amount;
    totals.gst += entry.gstAmount ?? 0n;
    const key = entry.category ?? 'other';
    totals.byCategory[key] = (totals.byCategory[key] ?? 0n) + entry.amount;
  }
  return {
    title: `${labels.summary} · ${input.company}`,
    subtitle: input.periodLabel,
    generatedOn: input.generatedOn,
    headline: [
      [labels.companyOwesAll, format({ minor: summary.companyOwes, currency: code }, { locale })],
      [
        labels.employeesOweAll(format({ minor: summary.employeesOwe, currency: code }, { locale })),
        '',
      ],
    ],
    isRtl: isRtlLocale(locale),
    footer: labels.footer,
    sections: [
      {
        heading: labels.totals,
        columns: ['', labels.colAmount],
        rows: labels
          .totalRows(totals)
          .filter(([, value]) => value !== 0n)
          .map(([label, value]) => [text(label), cell(value)]),
      },
      {
        heading: labels.byCategory,
        columns: ['', labels.colAmount],
        rows: Object.entries(totals.byCategory).map(([key, value]) => [
          text(labels.category(key)),
          cell(value),
        ]),
      },
      {
        heading: labels.employees,
        columns: [labels.colMember, labels.colBalance, labels.colEmployeeId],
        rows: summary.rows.map((row) => [
          text(name(row.memberId)),
          cell(row.statement.closing),
          text(input.employeeIds?.get(row.memberId)),
        ]),
      },
      {
        heading: labels.entries,
        columns: [
          labels.colDate,
          labels.colMember,
          labels.colPaidBy,
          labels.colType,
          labels.colStatus,
          labels.colAmount,
          labels.colReview,
          ...gstColumns,
          labels.colEmployeeId,
        ],
        rows: live.map((entry) => [
          text(entry.occurredOn),
          text(entry.paidByCompany ? '' : name(entry.memberId)),
          text(entry.paidByCompany ? labels.companyPayer : name(entry.memberId)),
          text(labels.kind(entry)),
          text(labels.status(entry)),
          cell(entry.amount),
          text([entry.reviewNote, labels.detail(entry, input.entries)].filter(Boolean).join(' · ')),
          ...gstCells(entry),
          text(entry.paidByCompany ? '' : input.employeeIds?.get(entry.memberId)),
        ]),
      },
    ],
  };
}

const STYLE = `body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1c1b29;margin:28px}
h1{font-size:20px;margin:0}h2{font-size:14px;margin:22px 0 6px;color:#4a43c9}
.sub{color:#6b6a7a;font-size:12px;margin-top:4px}.head{margin:14px 0}.head b{font-size:18px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:5px 6px;border-bottom:1px solid #e6e5ee;vertical-align:top}
th{color:#6b6a7a;font-weight:600}.num{white-space:nowrap}.empty{color:#9b9aa8}footer{margin-top:24px;color:#9b9aa8;font-size:10px}`;

export function renderCompanyExportHtml(model: CompanyExportModel, noneLabel: string): string {
  const dir = model.isRtl ? 'rtl' : 'ltr';
  const moneyAlign = model.isRtl ? 'left' : 'right';
  const startAlign = model.isRtl ? 'right' : 'left';
  const body = model.sections
    .map((section) => {
      const head = section.columns
        .map(
          (c, i) =>
            `<th style="text-align:${i === 0 || !isMoneyColumn(section, i) ? startAlign : moneyAlign}">${escapeHtml(c)}</th>`,
        )
        .join('');
      const rows = section.rows.length
        ? section.rows
            .map(
              (r) =>
                `<tr>${r
                  .map((c) =>
                    c.value !== undefined
                      ? `<td class="num" style="text-align:${moneyAlign}">${escapeHtml(c.text)}</td>`
                      : `<td style="text-align:${startAlign}">${escapeHtml(c.text)}</td>`,
                  )
                  .join('')}</tr>`,
            )
            .join('')
        : `<tr><td class="empty" colspan="${section.columns.length}">${escapeHtml(noneLabel)}</td></tr>`;
      return `<h2>${escapeHtml(section.heading)}</h2><table><tr>${head}</tr>${rows}</table>`;
    })
    .join('');
  const headline = model.headline
    .map(
      ([label, value]) =>
        `<div class="head">${escapeHtml(label)}<br><b>${escapeHtml(value)}</b></div>`,
    )
    .join('');
  return `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${STYLE}</style></head><body><h1>${escapeHtml(model.title)}</h1><div class="sub">${escapeHtml(model.subtitle)} · ${escapeHtml(model.generatedOn)}</div>${headline}${body}<footer>${escapeHtml(model.footer)}</footer></body></html>`;
}

/** A column is numeric when every row's cell there carries a number. */
function isMoneyColumn(section: CompanyExportSection, index: number): boolean {
  return section.rows.length > 0 && section.rows.every((r) => r[index]?.value !== undefined);
}

/** A text cell that a spreadsheet would run as a formula is stored as text instead. */
export function safeCellText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** One CSV per section, joined by blank lines (xlsx is not a web dependency yet). */
export function buildCompanyExportCsv(model: CompanyExportModel): string {
  const q = (v: string | number): string => `"${String(v).replace(/"/g, '""')}"`;
  const line = (cells: readonly (string | number)[]): string => cells.map(q).join(',');
  const blocks: string[] = [
    [
      line([safeCellText(model.title)]),
      line([safeCellText(model.subtitle)]),
      line([model.generatedOn]),
      ...model.headline.map(([l, v]) => line([safeCellText(l), safeCellText(v)])),
    ].join('\n'),
  ];
  for (const section of model.sections) {
    blocks.push(
      [
        line([safeCellText(section.heading)]),
        line(section.columns.map(safeCellText)),
        ...section.rows.map((r) =>
          line(r.map((c) => (c.value !== undefined ? c.value : safeCellText(c.text)))),
        ),
      ].join('\n'),
    );
  }
  return `\uFEFF${blocks.join('\n\n')}\n`;
}

/** Workbook rows preserve every displayed amount as text, including values above 2^53. */
export function companyExportSheets(
  model: CompanyExportModel,
): { name: string; rows: string[][] }[] {
  const sheets = [
    {
      name: 'Summary',
      rows: [
        [model.title],
        [model.subtitle],
        [model.generatedOn],
        ...model.headline.map(([a, b]) => [a, b]),
      ],
    },
  ];
  // Two sections may share a heading, and a workbook refuses two sheets of one name (ignoring case).
  const taken = new Set(sheets.map((sheet) => sheet.name.toLowerCase()));
  const unique = (heading: string): string => {
    const base = heading.replace(/[\\/?*:[\]]/g, ' ').trim() || 'Report';
    let name = base.slice(0, 31);
    for (let n = 2; taken.has(name.toLowerCase()); n += 1) {
      const suffix = ` ${n}`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    taken.add(name.toLowerCase());
    return name;
  };
  for (const section of model.sections) {
    sheets.push({
      name: unique(section.heading),
      rows: [
        [section.heading],
        [...section.columns],
        ...section.rows.map((row) => row.map((cell) => cell.exact ?? cell.text)),
      ],
    });
  }
  return sheets;
}
