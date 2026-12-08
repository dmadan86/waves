import { describe, expect, it } from 'vitest';

import { emptyMirror, reconcile, rowsFor, SyncTable, type SyncChange } from '../src';

const change = (table: SyncTable, groupId: string, seq: number, id: string): SyncChange => ({
  table,
  groupId,
  seq,
  row: { id, group_id: groupId },
});
const base = reconcile(emptyMirror(), [
  change(SyncTable.Expenses, 'a', 1, 'e1'),
  change(SyncTable.Expenses, 'b', 2, 'e2'),
  change(SyncTable.Expenses, 'a', 3, 'e3'),
  change(SyncTable.GroupMembers, 'a', 4, 'm1'),
]).state;

describe('rowsFor group cache', () => {
  it('matches a plain filter, and returns a copy callers may sort', () => {
    const first = rowsFor(base, SyncTable.Expenses, 'a');
    expect(first.map((r) => r.id)).toEqual(['e1', 'e3']);
    first.reverse();
    expect(rowsFor(base, SyncTable.Expenses, 'a').map((r) => r.id)).toEqual(['e1', 'e3']);
    expect(rowsFor(base, SyncTable.Expenses, 'zzz')).toEqual([]);
    expect(rowsFor(base, SyncTable.Expenses)).toHaveLength(3);
  });

  it('is unchanged for untouched tables after a reconcile and refreshes touched ones', () => {
    const before = rowsFor(base, SyncTable.GroupMembers, 'a');
    rowsFor(base, SyncTable.Expenses, 'a');
    const next = reconcile(base, [
      change(SyncTable.Expenses, 'a', 5, 'e4'),
      { ...change(SyncTable.Expenses, 'a', 6, 'e1'), deleted: true },
    ]).state;
    expect(next.tables[SyncTable.GroupMembers]).toBe(base.tables[SyncTable.GroupMembers]);
    expect(next.tables[SyncTable.Expenses]).not.toBe(base.tables[SyncTable.Expenses]);
    expect(rowsFor(next, SyncTable.GroupMembers, 'a')).toEqual(before);
    expect(rowsFor(next, SyncTable.Expenses, 'a').map((r) => r.id)).toEqual(['e3', 'e4']);
    expect(rowsFor(base, SyncTable.Expenses, 'a').map((r) => r.id)).toEqual(['e1', 'e3']);
  });
});
