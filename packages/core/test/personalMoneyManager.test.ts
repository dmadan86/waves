/**
 * Reading Realbyte Money Manager's Excel export into the private ledger.
 *
 * The real layout is known second-hand, so these pin the behaviour that makes
 * a slightly different file still read: headers found by synonym on whichever
 * row has them, translated headers and type labels, real and text dates,
 * decimal commas, summary rows, and ids that make a re-import a no-op.
 */

import { describe, expect, it } from 'vitest';

import {
  decodeTxn,
  encodeTxn,
  importSourceFor,
  importSourceOf,
  MM_MAX_ROWS,
  mmCategoryGroups,
  mmEntryType,
  mmNote,
  mmPaymentMethod,
  mmRecords,
  parseMoneyManagerRows,
  suggestMmCategory,
  type MmCell,
  type MmRow,
} from '../src';

const HEADER = [
  'Period',
  'Accounts',
  'Category',
  'Subcategory',
  'Note',
  'INR',
  'Income/Expense',
  'Description',
  'Amount',
  'Currency',
  'Accounts',
];

const OPTIONS = { fallbackCurrency: 'USD' as const, idSeed: 'owner-1', today: '2026-12-11' };

/** 2024-01-15 as an Excel serial. */
const JAN_15_2024 = 45306;

function sheet(...rows: MmCell[][]): MmCell[][] {
  return [HEADER, ...rows];
}

function ok(result: ReturnType<typeof parseMoneyManagerRows>) {
  if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
  return result;
}

describe('parseMoneyManagerRows', () => {
  it('reads the English export', () => {
    const result = ok(
      parseMoneyManagerRows(
        sheet(
          [
            JAN_15_2024,
            'Cash',
            'Food',
            'Lunch',
            'Biryani',
            250,
            'Exp.',
            'with team',
            250,
            'INR',
            250,
          ],
          [
            JAN_15_2024 + 1,
            'Bank Accounts',
            'Salary',
            '',
            '',
            85000.5,
            'Income',
            '',
            85000.5,
            'INR',
            85000.5,
          ],
        ),
        OPTIONS,
      ),
    );
    expect(result.rows).toHaveLength(2);
    const [lunch, salary] = result.rows as [MmRow, MmRow];
    expect(lunch).toMatchObject({
      line: 2,
      date: '2024-01-15',
      kind: 'expense',
      amount: 25000n,
      currency: 'INR',
      category: 'Food',
      subcategory: 'Lunch',
      account: 'Cash',
      note: 'Biryani',
      description: 'with team',
    });
    expect(salary).toMatchObject({ kind: 'income', amount: 8500050n, date: '2024-01-16' });
    expect(result.currency).toBe('INR');
    expect(result.dateRange).toEqual({ from: '2024-01-15', to: '2024-01-16' });
    expect(result.transfers).toBe(0);
    expect(result.unrecognised).toBe(0);
  });

  it('reads the real Android v4.14 export layout', () => {
    // As SheetJS hands over the owner's own test export (apps/mobile/test/fixtures).
    const serial = 46367.46372280092; // 2026-12-11 11:07:46
    const result = ok(
      parseMoneyManagerRows(
        [
          [
            'Date',
            'Account',
            'Category',
            'Subcategory',
            'Note',
            'USD',
            'Income/Expense',
            'Tag',
            'Description',
            'Amount',
            'Currency',
            'Account',
          ],
          [
            serial,
            'Accounts',
            'Cash',
            '',
            'ATM withdrawal',
            7000,
            'Transfer-Out',
            '',
            '',
            '7000.0',
            'USD',
            7000,
          ],
          [
            serial,
            'Accounts',
            '\uf4b0 Salary',
            '',
            'December salary',
            50000,
            'Income',
            '',
            '',
            '50000.0',
            'USD',
            50000,
          ],
          [
            serial,
            'Card',
            '\uf696 Transport',
            '',
            'Uber to airport',
            1200.5,
            'Expense',
            '',
            '',
            '1200.5',
            'USD',
            1200.5,
          ],
          [
            serial,
            'Cash',
            '🍜 Food',
            '',
            'Lunch at cafe',
            null,
            'Expense',
            '',
            'Team lunch desc',
            '250.0',
            'USD',
            250,
          ],
        ],
        { ...OPTIONS, fallbackCurrency: 'INR' },
      ),
    );
    expect(result.transfers).toBe(1);
    expect(result.unrecognised).toBe(0);
    expect(result.currency).toBe('USD');
    expect(
      result.rows.map((row) => [
        row.date,
        row.kind,
        row.category,
        row.account,
        row.amount,
        row.currency,
      ]),
    ).toEqual([
      ['2026-12-11', 'income', 'Salary', 'Accounts', 5000000n, 'USD'],
      ['2026-12-11', 'expense', 'Transport', 'Card', 120050n, 'USD'],
      // The USD cell is empty here, so the string "Amount" column stands in.
      ['2026-12-11', 'expense', 'Food', 'Cash', 25000n, 'USD'],
    ]);
  });

  it('counts transfers and skips them', () => {
    const result = ok(
      parseMoneyManagerRows(
        sheet(
          [JAN_15_2024, 'Cash', 'Food', '', '', 100, 'Exp.'],
          [JAN_15_2024, 'Bank Accounts', 'Cash', '', '', 5000, 'Transfer-Out'],
          [JAN_15_2024, 'Cash', 'Bank Accounts', '', '', 5000, 'Transfer-In'],
        ),
        OPTIONS,
      ),
    );
    expect(result.rows).toHaveLength(1);
    expect(result.transfers).toBe(2);
  });

  it('counts a dated row with a type nobody knows, and never guesses it', () => {
    const result = ok(
      parseMoneyManagerRows(
        sheet(
          [JAN_15_2024, 'Cash', 'Food', '', '', 100, 'Exp.'],
          [JAN_15_2024, 'Cash', 'Food', '', '', 100, 'Modified'],
        ),
        OPTIONS,
      ),
    );
    expect(result.rows).toHaveLength(1);
    expect(result.unrecognised).toBe(1);
  });

  it('ignores blank, heading and total rows without counting them', () => {
    const result = ok(
      parseMoneyManagerRows(
        sheet(
          [],
          ['', '', '', '', '', null, ''],
          [JAN_15_2024, 'Cash', 'Food', '', '', 100, 'Exp.'],
          ['Total', '', '', '', '', 100, ''],
        ),
        OPTIONS,
      ),
    );
    expect(result.rows).toHaveLength(1);
    expect(result.unrecognised).toBe(0);
  });

  it('finds the header below a title, and reads translated headers and labels', () => {
    const result = ok(
      parseMoneyManagerRows(
        [
          ['Money Manager'],
          ['Exportado 2024'],
          [
            'Período',
            'Cuentas',
            'Categoría',
            'Subcategoría',
            'Nota',
            'EUR',
            'Ingreso/Gasto',
            'Descripción',
          ],
          ['15/01/2024', 'Efectivo', 'Comida', '', 'Pan', '12,50', 'Gasto', ''],
          ['16/01/2024', 'Banco', 'Sueldo', '', '', '1.500,00', 'Ingreso', ''],
          ['17/01/2024', 'Banco', 'Efectivo', '', '', '100,00', 'Transferencia', ''],
        ],
        OPTIONS,
      ),
    );
    expect(
      result.rows.map((row) => [row.line, row.kind, row.amount, row.currency, row.date]),
    ).toEqual([
      [4, 'expense', 1250n, 'EUR', '2024-01-15'],
      [5, 'income', 150000n, 'EUR', '2024-01-16'],
    ]);
    expect(result.transfers).toBe(1);
  });

  it('reads Korean and Japanese headers and labels', () => {
    const korean = ok(
      parseMoneyManagerRows(
        [
          ['기간', '자산', '분류', '소분류', '메모', 'KRW', '수입/지출', '내용'],
          [JAN_15_2024, '현금', '식비', '', '', 9000, '지출', ''],
          [JAN_15_2024, '은행', '월급', '', '', 3000000, '수입', ''],
          [JAN_15_2024, '은행', '현금', '', '', 50000, '이체출금', ''],
        ],
        OPTIONS,
      ),
    );
    expect(korean.rows.map((row) => [row.kind, row.amount, row.currency])).toEqual([
      ['expense', 9000n, 'KRW'],
      ['income', 3000000n, 'KRW'],
    ]);
    expect(korean.transfers).toBe(1);
    expect(mmEntryType('支出')).toBe('expense');
    expect(mmEntryType('収入')).toBe('income');
    expect(mmEntryType('振替')).toBe('transfer');
  });

  it('reads text dates in either order, settled once for the column', () => {
    const dayFirst = ok(
      parseMoneyManagerRows(
        sheet(
          ['03/04/2024', 'Cash', 'Food', '', '', 10, 'Exp.'],
          ['25/04/2024 18:30', 'Cash', 'Food', '', '', 10, 'Exp.'],
        ),
        OPTIONS,
      ),
    );
    expect(dayFirst.rows.map((row) => row.date)).toEqual(['2024-04-03', '2024-04-25']);

    const monthFirst = ok(
      parseMoneyManagerRows(
        sheet(
          ['03/04/2024', 'Cash', 'Food', '', '', 10, 'Exp.'],
          ['04/25/2024 6:30 PM', 'Cash', 'Food', '', '', 10, 'Exp.'],
        ),
        OPTIONS,
      ),
    );
    expect(monthFirst.rows.map((row) => row.date)).toEqual(['2024-03-04', '2024-04-25']);

    const iso = ok(
      parseMoneyManagerRows(
        sheet(['2024-02-29 09:00:00', 'Cash', 'Food', '', '', 10, 'Exp.']),
        OPTIONS,
      ),
    );
    expect(iso.rows[0]!.date).toBe('2024-02-29');
  });

  it('reads a Date cell as the calendar day it shows', () => {
    const result = ok(
      parseMoneyManagerRows(
        sheet([new Date(2024, 0, 15, 23, 30), 'Cash', 'Food', '', '', 10, 'Exp.']),
        OPTIONS,
      ),
    );
    expect(result.rows[0]!.date).toBe('2024-01-15');
  });

  it('reads amounts exactly: decimal comma, thousands, minus and brackets, float noise', () => {
    const result = ok(
      parseMoneyManagerRows(
        sheet(
          [JAN_15_2024, 'Cash', 'A', '', '', '1.234,56', 'Exp.'],
          [JAN_15_2024, 'Cash', 'B', '', '', '1,234.56', 'Exp.'],
          [JAN_15_2024, 'Cash', 'C', '', '', '-45.10', 'Exp.'],
          [JAN_15_2024, 'Cash', 'D', '', '', '(12.00)', 'Exp.'],
          [JAN_15_2024, 'Cash', 'E', '', '', 0.1 + 0.2, 'Exp.'],
          [JAN_15_2024, 'Cash', 'F', '', '', 'abc', 'Exp.'],
          [JAN_15_2024, 'Cash', 'G', '', '', 0, 'Exp.'],
        ),
        OPTIONS,
      ),
    );
    expect(result.rows.map((row) => [row.category, row.amount])).toEqual([
      ['A', 123456n],
      ['B', 123456n],
      ['C', 4510n],
      ['D', 1200n],
      ['E', 30n],
    ]);
    expect(result.unrecognised).toBe(2);
  });

  it('uses the Currency column when no column is headed by a currency code', () => {
    const result = ok(
      parseMoneyManagerRows(
        [
          ['Date', 'Account', 'Category', 'Note', 'Amount', 'Type', 'Currency'],
          [JAN_15_2024, 'Card', 'Food', '', 100, 'Expense', 'JPY'],
          [JAN_15_2024, 'Card', 'Food', '', 2.5, 'Expense', ''],
        ],
        OPTIONS,
      ),
    );
    expect(result.rows.map((row) => [row.amount, row.currency])).toEqual([
      [100n, 'JPY'],
      [250n, 'USD'],
    ]);
  });

  it('falls back to the English positions when there is no header at all', () => {
    const result = ok(
      parseMoneyManagerRows(
        [
          [JAN_15_2024, 'Cash', 'Food', '', 'Tea', 20, 'Exp.', ''],
          [JAN_15_2024, 'Cash', 'Food', '', 'Coffee', 30, 'Exp.', ''],
        ],
        { ...OPTIONS, fallbackCurrency: 'INR' },
      ),
    );
    expect(result.rows.map((row) => [row.line, row.note, row.amount, row.currency])).toEqual([
      [1, 'Tea', 2000n, 'INR'],
      [2, 'Coffee', 3000n, 'INR'],
    ]);
  });

  it('refuses a file it cannot place, and an empty one', () => {
    expect(parseMoneyManagerRows([], OPTIONS)).toEqual({ ok: false, reason: 'empty' });
    expect(parseMoneyManagerRows([['', null]], OPTIONS)).toEqual({ ok: false, reason: 'empty' });
    expect(
      parseMoneyManagerRows(
        [
          ['Name', 'Phone'],
          ['Asha', '98400'],
        ],
        OPTIONS,
      ),
    ).toEqual({ ok: false, reason: 'unknown_layout' });
  });

  it(`refuses more than ${MM_MAX_ROWS} entries`, () => {
    const rows: MmCell[][] = [HEADER];
    for (let i = 0; i <= MM_MAX_ROWS; i += 1)
      rows.push([JAN_15_2024, 'Cash', 'Food', '', '', 1, 'Exp.']);
    expect(parseMoneyManagerRows(rows, OPTIONS)).toEqual({ ok: false, reason: 'too_many_rows' });
  });

  describe('ids', () => {
    const file = sheet(
      [JAN_15_2024, 'Cash', 'Food', '', 'Tea', 20, 'Exp.'],
      [JAN_15_2024, 'Cash', 'Food', '', 'Tea', 20, 'Exp.'],
      [JAN_15_2024, 'Cash', 'Food', '', 'Coffee', 20, 'Exp.'],
    );

    it('are the same on every parse of the same file', () => {
      const first = ok(parseMoneyManagerRows(file, OPTIONS)).rows.map((row) => row.id);
      const second = ok(parseMoneyManagerRows(file, OPTIONS)).rows.map((row) => row.id);
      expect(second).toEqual(first);
      expect(first[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    });

    it('tell identical rows apart by how many came before', () => {
      const ids = ok(parseMoneyManagerRows(file, OPTIONS)).rows.map((row) => row.id);
      expect(new Set(ids).size).toBe(3);
    });

    it('survive new entries added to the end of the export', () => {
      const before = ok(parseMoneyManagerRows(file, OPTIONS)).rows.map((row) => row.id);
      const longer = [...file, [JAN_15_2024 + 3, 'Cash', 'Food', '', 'Tea', 20, 'Exp.']];
      const after = ok(parseMoneyManagerRows(longer, OPTIONS)).rows.map((row) => row.id);
      expect(after.slice(0, 3)).toEqual(before);
    });

    it('differ between accounts', () => {
      const mine = ok(parseMoneyManagerRows(file, OPTIONS)).rows[0]!.id;
      const theirs = ok(parseMoneyManagerRows(file, { ...OPTIONS, idSeed: 'owner-2' })).rows[0]!.id;
      expect(theirs).not.toBe(mine);
    });
  });

  it('reads 20,000 rows quickly', () => {
    const rows: MmCell[][] = [HEADER];
    for (let i = 0; i < MM_MAX_ROWS; i += 1) {
      rows.push([
        JAN_15_2024 + (i % 2000),
        i % 3 === 0 ? 'Cash' : 'HDFC Card',
        ['Food', 'Transport', 'Household', 'Salary'][i % 4]!,
        'Sub',
        `note ${i % 50}`,
        (i % 997) + 0.5,
        i % 4 === 3 ? 'Income' : 'Exp.',
        '',
      ]);
    }
    const started = performance.now();
    const result = ok(parseMoneyManagerRows(rows, OPTIONS));
    const groups = mmCategoryGroups(result.rows);
    const targets = Object.fromEntries(
      groups.map((group) => [
        group.key,
        { kind: 'category' as const, id: suggestMmCategory(group.name, group.kind) },
      ]),
    );
    const { records } = mmRecords(result.rows, targets);
    const elapsed = performance.now() - started;
    expect(result.rows).toHaveLength(MM_MAX_ROWS);
    expect(records).toHaveLength(MM_MAX_ROWS);
    expect(new Set(result.rows.map((row) => row.id)).size).toBe(MM_MAX_ROWS);
    // Generous for a slow CI box; locally this is well under a second.
    expect(elapsed).toBeLessThan(3000);
  });
});

describe('categories', () => {
  const rows = ok(
    parseMoneyManagerRows(
      sheet(
        [JAN_15_2024, 'Cash', 'Food', '', '', 10, 'Exp.'],
        [JAN_15_2024, 'Cash', 'Food', '', '', 20, 'Exp.'],
        [JAN_15_2024, 'Cash', 'Pets', '', '', 5, 'Exp.'],
        [JAN_15_2024, 'Bank', 'Food', '', '', 7, 'Income'],
      ),
      OPTIONS,
    ),
  ).rows;

  it('groups by category, expense and income apart, most used first', () => {
    expect(
      mmCategoryGroups(rows).map((group) => [group.key, group.count, group.totals.INR]),
    ).toEqual([
      ['expense:Food', 2, 3000n],
      ['expense:Pets', 1, 500n],
      ['income:Food', 1, 700n],
    ]);
  });

  it("suggests from the person's own names first, then Money Manager's defaults", () => {
    expect(suggestMmCategory('Pets', 'expense', [{ id: 'tag-1', label: 'pets' }])).toBe('tag-1');
    expect(suggestMmCategory('Food', 'expense')).toBe('food');
    expect(suggestMmCategory('Social Life', 'expense')).toBe('entertainment');
    expect(suggestMmCategory('Transportation', 'expense')).toBe('travel');
    expect(suggestMmCategory('Household', 'expense')).toBe('home');
    expect(suggestMmCategory('Swiggy orders', 'expense')).toBe('food');
    expect(suggestMmCategory('Pets', 'expense')).toBe('other');
    expect(suggestMmCategory('Salary', 'income')).toBe('inc.salary');
    expect(suggestMmCategory('Year-end Bonus', 'income')).toBe('inc.bonus');
    expect(suggestMmCategory('Petty cash', 'income')).toBe('inc.other');
    expect(suggestMmCategory('', 'income')).toBe('inc.other');
  });
});

describe('notes and payment methods', () => {
  const row: MmRow = {
    line: 2,
    date: '2024-01-15',
    kind: 'expense',
    amount: 100n,
    currency: 'INR',
    category: 'Pets',
    subcategory: 'Vet',
    account: 'HDFC Credit Card',
    note: 'Bruno  checkup',
    description: 'annual',
    id: 'x',
  };

  it('joins note, subcategory and description', () => {
    expect(mmNote(row, { keepCategory: false, keepAccount: false })).toBe(
      'Bruno checkup · Vet · annual',
    );
    expect(mmNote(row, { keepCategory: true, keepAccount: true })).toBe(
      'Pets · Bruno checkup · Vet · annual · HDFC Credit Card',
    );
    expect(
      mmNote(
        { ...row, note: '', subcategory: '', description: '' },
        { keepCategory: false, keepAccount: false },
      ),
    ).toBeNull();
    expect(
      mmNote({ ...row, note: 'x'.repeat(900) }, { keepCategory: false, keepAccount: false })!
        .length,
    ).toBe(500);
  });

  it('reads the account as a payment method only when it clearly is one', () => {
    expect(mmPaymentMethod('Cash')).toEqual({ method: 'cash', bare: true });
    expect(mmPaymentMethod('Bank Accounts')).toEqual({ method: 'bank', bare: true });
    expect(mmPaymentMethod('HDFC Credit Card')).toEqual({ method: 'card', bare: false });
    expect(mmPaymentMethod('GPay')).toEqual({ method: 'instant_transfer', bare: true });
    expect(mmPaymentMethod('Mom')).toBeNull();
  });

  it('writes ledger records under the chosen categories, skipping what was skipped', () => {
    const rows: MmRow[] = [row, { ...row, id: 'y', category: 'Food', account: 'Cash' }];
    const { records, skipped } = mmRecords(rows, {
      'expense:Pets': { kind: 'category', id: 'other' },
      'expense:Food': { kind: 'skip' },
    });
    expect(skipped).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]!.recordId).toBe('x');
    const txn = decodeTxn('x', records[0]!.data);
    expect(txn).toMatchObject({
      kind: 'expense',
      amount: 100n,
      currency: 'INR',
      category: 'other',
      date: '2024-01-15',
      paymentMethod: 'card',
      note: 'Pets · Bruno checkup · Vet · annual · HDFC Credit Card',
    });
    // Tagged as imported, and the tag survives a decode/encode round trip (an edit).
    expect(importSourceOf(records[0]!.data)).toBe('money_manager');
    expect(importSourceOf(encodeTxn(txn))).toBe('money_manager');
    // A spreadsheet import carries its own tag; Waves' own export carries none.
    const sheet = mmRecords(rows, { 'expense:Pets': { kind: 'category', id: 'other' } }, 'ynab');
    expect(importSourceOf(sheet.records[0]!.data)).toBe('ynab');
    const own = mmRecords(rows, { 'expense:Pets': { kind: 'category', id: 'other' } }, null);
    expect(importSourceOf(own.records[0]!.data)).toBeNull();
  });

  it('names the import source for each kind of import', () => {
    expect(importSourceFor('mm', null)).toBe('money_manager');
    expect(importSourceFor('any', 'wallet')).toBe('wallet');
    expect(importSourceFor('any', null)).toBe('spreadsheet');
    expect(importSourceFor('any', 'waves')).toBeNull();
  });
});
