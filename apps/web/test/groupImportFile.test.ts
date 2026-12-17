import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';

import {
  GroupImportFileError,
  choiceForColumn,
  existingFromExpenses,
  foldName,
  layoutIsReadable,
  matchByName,
  remapColumn,
  tableFromBytes,
  tableFromRows,
} from '../src/lib/groupImport';

const bytes = (s: string) => new TextEncoder().encode(s);
const failure = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as GroupImportFileError).failure;
  }
  return null;
};

describe('tableFromRows', () => {
  it('drops blank lines but keeps the file numbering', () => {
    const t = tableFromRows([
      [' a ', 'b'],
      ['', ' '],
      ['c', 'd'],
    ]);
    expect(t.rows).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(t.lines).toEqual([1, 3]);
  });
});

describe('tableFromBytes', () => {
  it('reads a csv', () => {
    const { table, kind } = tableFromBytes(bytes('Date,Amount\n2026-01-02,10\n'), 'x.csv');
    expect(kind).toBe('csv');
    expect(table.rows[1]).toEqual(['2026-01-02', '10']);
  });

  it('refuses empty files and header-only nothing', () => {
    expect(failure(() => tableFromBytes(new Uint8Array(0), 'x.csv'))).toBe('empty');
    expect(failure(() => tableFromBytes(bytes('\n\n'), 'x.csv'))).toBe('empty');
  });

  it('refuses a file that is too large', () => {
    expect(failure(() => tableFromBytes(new Uint8Array(50 * 1024 * 1024), 'x.csv'))).toBe(
      'too_large',
    );
  });

  it('refuses a guessed encoding', () => {
    expect(
      failure(() =>
        tableFromBytes(new Uint8Array([0x44, 0x80, 0x81, 0xff, 0xfe, 0x0a, 0x31]), 'x.csv'),
      ),
    ).toBe('encoding');
  });

  it('reads the first non-empty sheet of a workbook, dates as days', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([]), 'Blank');
    // 46027 is Excel's serial for 2026-01-05; the format marks the cell as a date.
    const ws = XLSX.utils.aoa_to_sheet([
      ['Date', 'Amount'],
      [0, 12.5],
    ]);
    ws['A2'] = { t: 'n', v: 46027, z: 'dd/mm/yyyy' };
    XLSX.utils.book_append_sheet(wb, ws, 'Data');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx', cellDates: true }) as ArrayBuffer;
    const { table, kind } = tableFromBytes(new Uint8Array(out), 'x.xlsx');
    expect(kind).toBe('xlsx');
    expect(table.rows[1]![1]).toBe('12.5');
    expect(table.rows[1]![0]).toBe('2026-01-05');
  });
});

const layout = {
  headerRow: 0,
  columns: { date: 0, amount: 1 },
  personColumns: [{ name: 'Ana', column: 2 }],
} as never;

describe('columns', () => {
  it('names what a column is', () => {
    expect(choiceForColumn(layout, 0)).toBe('date');
    expect(choiceForColumn(layout, 2)).toBe('person');
    expect(choiceForColumn(layout, 9)).toBe('ignore');
  });

  it('remaps without mutating the old layout', () => {
    const next = remapColumn(layout, ['Date', 'Amt', 'Ana', 'Bob'], 3, 'person');
    expect(next.personColumns.map((p) => p.name)).toEqual(['Ana', 'Bob']);
    const moved = remapColumn(layout, ['Date', 'Amt', 'Ana'], 0, 'description');
    expect(moved.columns).toEqual({ amount: 1, description: 0 });
    expect(remapColumn(layout, [], 2, 'ignore').personColumns).toEqual([]);
    expect((layout as { columns: object }).columns).toEqual({ date: 0, amount: 1 });
  });

  it('is readable only with a header and an amount or people', () => {
    expect(layoutIsReadable(layout)).toBe(true);
    expect(layoutIsReadable({ headerRow: -1, columns: {}, personColumns: [] } as never)).toBe(
      false,
    );
    expect(layoutIsReadable({ headerRow: 0, columns: {}, personColumns: [] } as never)).toBe(false);
  });
});

describe('people', () => {
  it('folds accents, case and spacing', () => {
    expect(foldName('  Zoë   O’Neil ')).toBe('zoe o’neil');
  });

  it('matches only a unique name, once', () => {
    const members = [
      { id: 'm1', name: 'Zoë' },
      { id: 'm2', name: 'Bob' },
      { id: 'm3', name: 'bob' },
    ] as never;
    expect(matchByName(['zoe', 'Bob', 'Zoe '], members)).toEqual({ zoe: 'm1' });
  });
});

describe('existingFromExpenses', () => {
  it('keeps live rows with a readable amount', () => {
    const v = (amount: string) => ({
      expense_date: '2026-01-01',
      currency: 'INR',
      amount,
      description: 'd',
    });
    const rows = [
      { id: 'a', deleted_at: null, currentVersion: v('100') },
      { id: 'b', deleted_at: 'x', currentVersion: v('100') },
      { id: 'c', deleted_at: null, currentVersion: null },
      { id: 'd', deleted_at: null, currentVersion: v('1.5') },
    ] as never;
    expect(existingFromExpenses(rows).map((e) => e.id)).toEqual(['a']);
  });
});
