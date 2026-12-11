/**
 * Import from Money Manager, the phone's half: the owner's real export read
 * through SheetJS, the category step's starting answers, the chunked writer
 * (re-import is a no-op, cancel stops between chunks) and Undo.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  decodeTxn,
  mmCategoryGroups,
  mmRecords,
  parseMoneyManagerRows,
  type MmRecord,
} from '@waves/core';

import { isMmSpreadsheet, MmFileError, rowsFromWorkbook } from '@/lib/moneyManagerImport/file';
import {
  loadLastMmImport,
  saveLastMmImport,
  clearLastMmImport,
} from '@/lib/moneyManagerImport/lastImport';
import { initialTargets, mappingCounts, summarise } from '@/lib/moneyManagerImport/mapping';
import { undoMmImport, writeMmRecords } from '@/lib/moneyManagerImport/run';

/** Money Manager for Android v4.14.3, "Export data to Excel", made by the owner with test data. */
const FIXTURE = join(__dirname, 'fixtures/money-manager-export.xlsx');

const OPTIONS = { fallbackCurrency: 'INR' as const, idSeed: 'owner-1', today: '2026-12-11' };

const CHOICES = {
  expense: [
    { id: 'food', label: 'Food & drink' },
    { id: 'travel', label: 'Travel' },
    { id: 'other', label: 'Other' },
  ],
  income: [
    { id: 'inc.salary', label: 'Salary' },
    { id: 'inc.other', label: 'Other income' },
  ],
};

async function parsedFixture() {
  const rows = await rowsFromWorkbook(new Uint8Array(readFileSync(FIXTURE)));
  const result = parseMoneyManagerRows(rows, OPTIONS);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

describe('the real Money Manager export', () => {
  it('reads without surfacing the zip-size complaints SheetJS makes about it', async () => {
    const spy = vi.spyOn(console, 'error');
    await parsedFixture();
    expect(spy.mock.calls.filter((call) => /Bad uncompressed size/.test(String(call[0])))).toEqual(
      [],
    );
    spy.mockRestore();
  });

  it('gives three entries and one transfer skipped', async () => {
    const result = await parsedFixture();
    expect(result.transfers).toBe(1);
    expect(result.unrecognised).toBe(0);
    expect(result.currency).toBe('USD');
    expect(
      result.rows.map((row) => [
        row.date,
        row.kind,
        row.category,
        row.amount,
        row.currency,
        row.note,
      ]),
    ).toEqual([
      ['2026-12-11', 'income', 'Salary', 5000000n, 'USD', 'December salary'],
      ['2026-12-11', 'expense', 'Transport', 120050n, 'USD', 'Uber to airport'],
      ['2026-12-11', 'expense', 'Food', 25000n, 'USD', 'Lunch at cafe'],
    ]);
    expect(summarise(result.rows)).toEqual({
      expenses: 2,
      incomes: 1,
      spent: { USD: 145050n },
      earned: { USD: 5000000n },
    });
  });

  it('writes ledger entries with the description in the note', async () => {
    const result = await parsedFixture();
    const groups = mmCategoryGroups(result.rows);
    const targets = initialTargets(groups, CHOICES);
    expect(targets).toEqual({
      'expense:Transport': { kind: 'category', id: 'travel' },
      'expense:Food': { kind: 'category', id: 'food' },
      'income:Salary': { kind: 'category', id: 'inc.salary' },
    });
    const { records } = mmRecords(result.rows, targets);
    const lunch = decodeTxn(records[2]!.recordId, records[2]!.data);
    expect(lunch).toMatchObject({
      kind: 'expense',
      amount: 25000n,
      currency: 'USD',
      category: 'food',
      note: 'Lunch at cafe · Team lunch desc',
      paymentMethod: 'cash',
      date: '2026-12-11',
    });
    const salary = decodeTxn(records[0]!.recordId, records[0]!.data);
    expect(salary).toMatchObject({ category: 'inc.salary', paymentMethod: 'bank' });
  });

  it('gives the same ids on a second read of the same file', async () => {
    const first = (await parsedFixture()).rows.map((row) => row.id);
    const second = (await parsedFixture()).rows.map((row) => row.id);
    expect(second).toEqual(first);
  });
});

describe('reading a file', () => {
  it('takes .xlsx and .xls by name, and nothing else', () => {
    expect(isMmSpreadsheet('Money Manager.xlsx')).toBe(true);
    expect(isMmSpreadsheet('old.XLS')).toBe(true);
    expect(isMmSpreadsheet('backup.mmbak')).toBe(false);
    expect(isMmSpreadsheet('export.csv', 'application/vnd.ms-excel')).toBe(false);
    expect(
      isMmSpreadsheet(
        'document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    ).toBe(true);
  });

  it('refuses an empty or unreadable file', async () => {
    await expect(rowsFromWorkbook(new Uint8Array())).rejects.toBeInstanceOf(MmFileError);
    await expect(rowsFromWorkbook(new Uint8Array(20 * 1024 * 1024))).rejects.toMatchObject({
      failure: 'too_large',
    });
  });
});

describe('the category step', () => {
  it('counts what the answers import and leave out', () => {
    const groups = [
      { key: 'expense:Food', kind: 'expense' as const, name: 'Food', count: 3, totals: {} },
      { key: 'expense:Pets', kind: 'expense' as const, name: 'Pets', count: 2, totals: {} },
    ];
    expect(
      mappingCounts(groups, {
        'expense:Food': { kind: 'category', id: 'food' },
        'expense:Pets': { kind: 'skip' },
      }),
    ).toEqual({ importing: 3, skipping: 2 });
  });
});

const record = (id: string): MmRecord => ({ recordId: id, data: { id } });

describe('writing', () => {
  it('writes in chunks, yielding between them, and reports progress', async () => {
    const upserts: string[] = [];
    const progress: [number, number][] = [];
    const yieldToUi = vi.fn(async () => {});
    const result = await writeMmRecords(['a', 'b', 'c', 'd', 'e'].map(record), {
      existing: new Set(),
      upsert: async (r) => {
        upserts.push(r.recordId);
      },
      onProgress: (done, total) => progress.push([done, total]),
      yieldToUi,
      chunkSize: 2,
    });
    expect(upserts).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(result).toEqual({
      written: ['a', 'b', 'c', 'd', 'e'],
      alreadyThere: 0,
      cancelled: false,
    });
    expect(progress).toEqual([
      [0, 5],
      [2, 5],
      [4, 5],
      [5, 5],
    ]);
    expect(yieldToUi).toHaveBeenCalledTimes(3);
  });

  it('makes a re-import a no-op: ids already on the phone (deleted ones too) are left alone', async () => {
    const upsert = vi.fn(async () => {});
    const result = await writeMmRecords(['a', 'b', 'c'].map(record), {
      existing: new Set(['a', 'b', 'c']),
      upsert,
    });
    expect(upsert).not.toHaveBeenCalled();
    expect(result).toEqual({ written: [], alreadyThere: 3, cancelled: false });

    const partly = await writeMmRecords(['a', 'b', 'c'].map(record), {
      existing: new Set(['b']),
      upsert,
    });
    expect(partly.written).toEqual(['a', 'c']);
    expect(partly.alreadyThere).toBe(1);
  });

  it('stops between chunks when cancelled, keeping what it wrote', async () => {
    let cancelled = false;
    const result = await writeMmRecords(['a', 'b', 'c', 'd'].map(record), {
      existing: new Set(),
      upsert: async () => {
        cancelled = true;
      },
      isCancelled: () => cancelled,
      chunkSize: 2,
    });
    expect(result).toEqual({ written: ['a', 'b'], alreadyThere: 0, cancelled: true });
  });

  it('undo deletes exactly the ids it is given', async () => {
    const removed: string[] = [];
    const count = await undoMmImport(['a', 'c'], {
      remove: async (id) => {
        removed.push(id);
      },
      chunkSize: 1,
    });
    expect(count).toBe(2);
    expect(removed).toEqual(['a', 'c']);
  });
});

describe('the last import, kept for Undo', () => {
  it('round-trips per account and clears', async () => {
    await saveLastMmImport('owner-1', { at: '2026-12-11T10:00:00Z', ids: ['a', 'b'] });
    expect(await loadLastMmImport('owner-1')).toEqual({
      at: '2026-12-11T10:00:00Z',
      ids: ['a', 'b'],
    });
    expect(await loadLastMmImport('owner-2')).toBeNull();
    await clearLastMmImport('owner-1');
    expect(await loadLastMmImport('owner-1')).toBeNull();
  });

  it('keeps nothing for an import that wrote nothing', async () => {
    await saveLastMmImport('owner-3', { at: '2026-12-11T10:00:00Z', ids: [] });
    expect(await loadLastMmImport('owner-3')).toBeNull();
  });
});
