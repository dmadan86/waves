/**
 * Import from another app or a spreadsheet, the phone's half: reading a CSV or a
 * workbook's sheets, remembering the person's columns, reading in slices, and
 * Waves' own export coming back in as it went out.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  detectLedgerMapping,
  ledgerEntryType,
  LEDGER_MAX_ROWS,
  parseLedgerRows,
  WAVES_EXPORT_HEADERS,
  type LedgerCell,
  type PersonalTxn,
} from '@waves/core';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { loadSavedColumns, parseInSlices, saveColumns } from '@/lib/moneyManagerImport/columns';
import {
  isCsvFile,
  MmFileError,
  rowsFromCsv,
  sheetsFromFile,
  sheetsFromWorkbook,
} from '@/lib/moneyManagerImport/file';
import { txnsToCsv, type TxnExportLabels } from '@/lib/txnExport';

const FIXTURE = join(__dirname, 'fixtures/money-manager-export.xlsx');
const OPTIONS = { fallbackCurrency: 'INR' as const, idSeed: 'owner-1', today: '2026-12-11' };
const LANGUAGES = ['en', 'ta', 'hi', 'ar'] as const;

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

async function workbook(sheets: Record<string, LedgerCell[][]>): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

describe('picking a file', () => {
  it('knows a CSV by its name or its type', () => {
    expect(isCsvFile('export.csv')).toBe(true);
    expect(isCsvFile('export.TSV')).toBe(true);
    expect(isCsvFile('download', 'text/csv')).toBe(true);
    expect(isCsvFile('export.xlsx')).toBe(false);
  });

  it('reads a CSV as one unnamed sheet', async () => {
    const sheets = await sheetsFromFile(
      utf8('Date;Amount;Note\r\n01/02/2024;-12,50;Coffee\r\n'),
      'bank.csv',
    );
    expect(sheets).toEqual([
      {
        name: '',
        rows: [
          ['Date', 'Amount', 'Note'],
          ['01/02/2024', '-12,50', 'Coffee'],
        ],
      },
    ]);
  });

  it('refuses a binary file renamed .csv, and an empty one', () => {
    const junk = new Uint8Array(400).map((_, i) => i % 9);
    expect(() => rowsFromCsv(junk)).toThrow(MmFileError);
    expect(() => rowsFromCsv(new Uint8Array())).toThrow(MmFileError);
  });

  it('lists every sheet that has something on it, so the person can choose', async () => {
    const bytes = await workbook({
      Notes: [['Kept by hand since 2019']],
      Empty: [],
      'FY 2024': [
        ['Date', 'Amount', 'Category'],
        ['2024-01-05', -40, 'Food'],
      ],
    });
    const sheets = await sheetsFromWorkbook(bytes);
    expect(sheets.map((sheet) => sheet.name)).toEqual(['Notes', 'FY 2024']);
  });

  it('works out Money Manager from its own export', async () => {
    const [sheet] = await sheetsFromFile(new Uint8Array(readFileSync(FIXTURE)), 'mm.xlsx');
    const detection = detectLedgerMapping(sheet!.rows);
    expect(detection.preset).toBe('moneyManager');
    const result = parseLedgerRows(sheet!.rows, detection.mapping, OPTIONS);
    expect(result.ok && result.rows.length).toBeGreaterThan(0);
  });
});

describe('the columns the person chose', () => {
  const rows: LedgerCell[][] = [
    ['When', 'Spent', 'What', 'Shop'],
    ['2024-03-01', '12.00', 'Lunch', 'Cafe'],
  ];

  it('are remembered for the same header row, and only for it', async () => {
    const detection = detectLedgerMapping(rows);
    expect(await loadSavedColumns(detection)).toBeNull();
    const chosen = {
      ...detection.mapping,
      amount: 1,
      debit: null,
      credit: null,
      notes: [3, 2],
      sign: 'allExpense' as const,
    };
    await saveColumns(detection, chosen);
    const again = await loadSavedColumns(detectLedgerMapping(rows));
    expect(again).toMatchObject({ notes: [3, 2], sign: 'allExpense', date: 0, amount: 1 });

    const other = detectLedgerMapping([
      ['Date', 'Amount'],
      ['2024-03-01', '5'],
    ]);
    expect(await loadSavedColumns(other)).toBeNull();
  });
});

describe('reading in slices', () => {
  it('lets the screen paint between slices and reports progress', async () => {
    const rows: LedgerCell[][] = [['Date', 'Amount', 'Note']];
    for (let i = 0; i < 5000; i += 1) rows.push(['2024-01-02', `-${(i % 90) + 1}`, `row ${i}`]);
    const detection = detectLedgerMapping(rows);
    let yields = 0;
    const progress: number[] = [];
    const result = await parseInSlices(rows, detection.mapping, OPTIONS, {
      yieldToUi: async () => {
        yields += 1;
      },
      onProgress: (done) => progress.push(done),
    });
    expect(result.ok && result.rows.length).toBe(5000);
    expect(yields).toBeGreaterThanOrEqual(4);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it(`stops at ${LEDGER_MAX_ROWS.toLocaleString('en')} rows rather than freezing`, () => {
    const lines = ['Date,Amount'];
    for (let i = 0; i < LEDGER_MAX_ROWS + 200; i += 1) lines.push('2024-01-02,5');
    expect(() => rowsFromCsv(utf8(lines.join('\n')))).toThrow(MmFileError);
  });
});

describe("Waves' own export", () => {
  const txns = [
    {
      id: 'a',
      date: '2024-06-01',
      kind: 'expense',
      amount: 12050n,
      currency: 'INR',
      category: 'food',
      note: 'Lunch, "office"',
      paymentMethod: null,
      reimbursable: true,
    },
    {
      id: 'b',
      date: '2024-06-02',
      kind: 'income',
      amount: 500000n,
      currency: 'USD',
      category: 'salary',
      note: '',
      paymentMethod: null,
      reimbursable: false,
    },
  ] as unknown as PersonalTxn[];

  for (const language of LANGUAGES) {
    it(`comes back in as it went out (${language})`, async () => {
      const x = STRINGS_BY_LANGUAGE[language].personalTools.exportTx;
      const labels: TxnExportLabels = {
        title: x.pdfTitle,
        generatedOn: x.generatedOn,
        date: x.date,
        type: x.type,
        amount: x.amount,
        currency: x.currency,
        category: x.category,
        note: x.note,
        method: x.method,
        reimbursable: x.reimbursable,
        income: x.income,
        expense: x.expense,
        yes: x.yes,
        categoryName: (id) => id ?? 'other',
        methodName: (id) => id,
      };
      // The preset matches the export's header row word for word.
      expect(WAVES_EXPORT_HEADERS).toContainEqual([
        x.date,
        x.type,
        x.amount,
        x.currency,
        x.category,
        x.note,
        x.method,
        x.reimbursable,
      ]);
      expect(ledgerEntryType(x.expense)).toBe('expense');
      expect(ledgerEntryType(x.income)).toBe('income');

      const [sheet] = await sheetsFromFile(utf8(txnsToCsv(txns, labels)), 'waves.csv');
      const detection = detectLedgerMapping(sheet!.rows);
      expect(detection.preset).toBe('waves');
      const result = parseLedgerRows(sheet!.rows, detection.mapping, OPTIONS);
      if (!result.ok) throw new Error(result.reason);
      expect(
        result.rows.map((row) => [
          row.date,
          row.kind,
          row.amount,
          row.currency,
          row.category,
          row.note,
          row.reimbursable,
        ]),
      ).toEqual([
        ['2024-06-01', 'expense', 12050n, 'INR', 'food', 'Lunch, "office"', true],
        ['2024-06-02', 'income', 500000n, 'USD', 'salary', '', false],
      ]);
    });
  }
});
