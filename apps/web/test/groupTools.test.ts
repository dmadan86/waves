import { describe, expect, it } from 'vitest';

import { detectLayout, draftFromTable } from '@waves/core';
import type { Expense, GroupRow } from '@waves/api-client';

import { categoryBudgetRows } from '../src/lib/categoryBudgets';
import {
  ensureIds,
  importRows,
  matchByName,
  tableFromBytes,
  writeImport,
  type ReviewModel,
} from '../src/lib/groupImport';

describe('import', () => {
  it('matches a name to exactly one member, folding case and accents', () => {
    const members = [
      { id: 'm1', name: 'Zoë' },
      { id: 'm2', name: 'Ravi' },
      { id: 'm3', name: 'ravi' },
    ];
    expect(matchByName(['zoe', 'Ravi', 'Nobody'], members)).toEqual({ zoe: 'm1' });
  });

  it('sends amounts as strings and keeps chosen row ids on retry', () => {
    const model = {
      selected: [
        {
          kind: 'expense',
          key: 'k1',
          description: 'Dinner',
          category: null,
          date: '2026-01-02',
          currency: 'INR',
          amount: 9007199254740993n,
          payers: { A: 9007199254740993n },
          shares: { A: 4503599627370497n, B: 4503599627370496n },
        },
      ],
      equal: new Set<string>(),
    } as unknown as ReviewModel;
    const ids = ensureIds(['k1'], {}, () => 'id-1');
    expect(ensureIds(['k1', 'k2'], ids, () => 'id-2')).toEqual({ k1: 'id-1', k2: 'id-2' });
    const { expenses } = importRows(model, ids);
    expect(expenses[0]).toMatchObject({ clientMutationId: 'id-1', amount: '9007199254740993' });
  });

  it('writes in chunks under one batch and marks only the last as final', async () => {
    const calls: Record<string, unknown>[] = [];
    const client = {
      rpc: async (_name: string, params: Record<string, unknown>) => {
        calls.push(params);
        return { data: { totals: { expenses: 3, settlements: 0, ghosts: 0 } }, error: null };
      },
    };
    const progress: number[] = [];
    await writeImport(client, {
      groupId: 'g',
      batchId: 'b',
      source: 'csv',
      people: [],
      expenses: [{ n: 1 }, { n: 2 }, { n: 3 }],
      settlements: [],
      chunkSize: 2,
      onProgress: (done) => progress.push(done),
    });
    expect(calls.map((call) => call.p_final)).toEqual([false, true]);
    expect(new Set(calls.map((call) => call.p_batch_id))).toEqual(new Set(['b']));
    expect(progress).toEqual([2, 3]);
  });

  it('reads a CSV into a draft', () => {
    const csv = 'Date,Description,Amount,Paid by\n2026-01-02,Dinner,450.00,Asha\n';
    const { table } = tableFromBytes(new TextEncoder().encode(csv), 'x.csv');
    const layout = detectLayout(table, {});
    const draft = draftFromTable(table, layout, { defaultCurrency: 'INR' });
    expect(draft.rows).toHaveLength(1);
    expect(draft.rows[0]!.amount).toBe(45000n);
  });
});

describe('category budgets', () => {
  it('measures whole-expense spend against each cap, exactly', () => {
    const expense = (category: string, amount: string): Expense =>
      ({
        id: category + amount,
        deleted_at: null,
        currentVersion: { category, currency: 'INR', amount },
      }) as unknown as Expense;
    const group = {
      category_budgets: { food: { amountMinor: '9007199254740993', currency: 'INR' } },
    } as unknown as GroupRow;
    const [row] = categoryBudgetRows(group, [
      expense('food', '9007199254740990'),
      expense('food', '5'),
      expense('stay', '100'),
    ]);
    expect(row!.progress.spentMinor).toBe(9007199254740995n);
    expect(row!.progress.over).toBe(true);
    expect(row!.progress.remainingMinor).toBe(-2n);
  });
});
