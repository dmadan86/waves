import { describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import type { Expense } from '@waves/api-client';
import { detectLayout, draftFromTable } from '@waves/core';

import {
  GHOST,
  GroupImportFileError,
  ImportChunkError,
  buildReview,
  ensureIds,
  existingFromExpenses,
  importRows,
  importSourceFor,
  tableFromBytes,
  writeImport,
} from '../../../src/lib/groupImport';
import { EXPENSES } from '../fixtures';

const members = [
  { id: 'm1', name: 'Ana' },
  { id: 'm2', name: 'Bo' },
];

function review(csv: string, ticks: Record<string, boolean> = {}) {
  const { table } = tableFromBytes(new TextEncoder().encode(csv), 'f.csv');
  const layout = detectLayout(table, { members: ['Ana', 'Bo'], country: 'IN' });
  const draft = draftFromTable(table, layout, { country: 'IN', defaultCurrency: 'INR' });
  const mapping: Record<string, string> = {};
  for (const name of draft.people)
    mapping[name] = name === 'Ana' ? 'm1' : name === 'Bo' ? 'm2' : GHOST;
  return buildReview({
    draft,
    mapping,
    members,
    groupCurrency: 'INR',
    importerMemberId: 'm1',
    existing: existingFromExpenses(EXPENSES as unknown as Expense[]),
    ticks,
  });
}

const CSV = [
  'Date,Description,Amount,Currency,Paid by,Split,Type',
  '2026-01-03,Dinner at Zeta,900,INR,Ana,Ana;Bo,food',
  '2026-01-04,Hotel,50,USD,Bo,Ana;Bo,stay',
  '2026-01-05,Paid back,100,INR,Bo,Ana,payment',
  '2026-01-06,Mystery,,INR,Ana,Ana;Bo,food',
].join('\n');

describe('the import review', () => {
  it('marks a duplicate, a foreign currency, a payment and a row that will not import', () => {
    const model = review(CSV);
    const status = Object.fromEntries(model.rows.map((row) => [row.description, row.status]));
    expect(status['Dinner at Zeta']).toBe('duplicate');
    expect(status.Hotel).toBe('attention');
    expect(status.Mystery).toBe('wont');
    expect(model.rows.find((row) => row.description === 'Mystery')!.selectable).toBe(false);
    expect(model.rows.find((row) => row.kind === 'settlement')).toBeTruthy();
    // Only the INR expenses count toward the total; the payment is not an expense.
    const kinds = model.selected.map((row) => row.kind).sort();
    expect(kinds).toContain('settlement');
    expect(model.people.map((p) => p.name).sort()).toEqual(['Ana', 'Bo']);
  });

  it('builds wire rows with string amounts and keeps chosen ids', () => {
    const model = review(CSV, {});
    const ids = ensureIds(
      model.selected.map((row) => row.key),
      {},
      (() => {
        let n = 0;
        return () => `id${++n}`;
      })(),
    );
    const again = ensureIds(Object.keys(ids), ids, () => 'new');
    expect(again).toEqual(ids);
    const rows = importRows(model, ids);
    expect(rows.settlements[0]).toMatchObject({ method: 'other', status: 'confirmed' });
    expect(typeof rows.settlements[0]!.amount).toBe('string');
    for (const row of rows.expenses) expect(typeof row.amount).toBe('string');
  });

  it('names the source', () => {
    expect(importSourceFor('splitwise', 'csv')).toBe('splitwise');
    expect(importSourceFor('waves_csv', 'xlsx')).toBe('waves_csv');
    expect(importSourceFor('generic', 'xlsx')).toBe('xlsx');
    expect(importSourceFor('generic', 'csv')).toBe('csv');
  });
});

describe('writeImport', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ i }));

  it('sends chunks under one batch, the last one final, and reports progress', async () => {
    const rpc = vi.fn(async (_name: string, params: Record<string, unknown>) => ({
      data: { totals: { expenses: 3, settlements: 1, ghosts: 0, final: params.p_final } },
      error: null,
    }));
    const progress: number[] = [];
    const totals = await writeImport(
      { rpc },
      {
        groupId: 'g1',
        batchId: 'b1',
        source: 'csv',
        people: [],
        expenses: rows(3),
        settlements: rows(1),
        chunkSize: 2,
        onProgress: (done) => progress.push(done),
      },
    );
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.map((call) => call[1].p_final)).toEqual([false, true]);
    expect((rpc.mock.calls[1]![1].p_settlements as unknown[]).length).toBe(1);
    expect(progress).toEqual([2, 4]);
    expect(totals.expenses).toBe(3);
  });

  it('stops at a failed chunk with how far it got', async () => {
    let call = 0;
    const rpc = async () =>
      ++call === 2
        ? { data: null, error: { message: 'boom' } }
        : { data: { totals: { expenses: 1, settlements: 0, ghosts: 0 } }, error: null };
    const failure = await writeImport(
      { rpc },
      {
        groupId: 'g1',
        batchId: 'b1',
        source: 'csv',
        people: [],
        expenses: rows(4),
        settlements: [],
        chunkSize: 2,
      },
    ).catch((caught: unknown) => caught);
    expect(failure).toBeInstanceOf(ImportChunkError);
    expect((failure as ImportChunkError).done).toBe(2);
    expect((failure as ImportChunkError).total).toBe(4);
  });
});

describe('workbooks', () => {
  const book = (sheets: Record<string, unknown[][]>) => {
    const wb = XLSX.utils.book_new();
    for (const [name, data] of Object.entries(sheets)) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data, { cellDates: true }), name);
    }
    return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
  };

  it('refuses a workbook with only blank sheets', () => {
    expect(() => tableFromBytes(book({ A: [['', '']] }), 'x.xlsx')).toThrow(GroupImportFileError);
  });

  it('reads numbers, text and dates from cells', () => {
    const { table, kind } = tableFromBytes(
      book({
        A: [
          ['Date', 'Amount', 'Note'],
          [new Date(Date.UTC(2026, 0, 3)), 12.5, 'hi'],
        ],
      }),
      'x.xls',
    );
    expect(kind).toBe('xlsx');
    expect(table.rows[1]![1]).toBe('12.5');
    expect(table.rows[1]![2]).toBe('hi');
    expect(table.rows[1]![0]).toMatch(/^2026-01-0[23]$/);
  });
});
