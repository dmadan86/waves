import { describe, expect, it } from 'vitest';

import { emptyMirror, materialiseGroups, SyncTable } from '../src';

describe('retired couple type', () => {
  it('reads a cached couple group as a Family (home), keeping its other fields', () => {
    const base = emptyMirror();
    const state = {
      ...base,
      tables: {
        ...base.tables,
        [SyncTable.Groups]: {
          g1: { id: 'g1', name: 'Us', type: 'couple', created_at: '2026-01-01T00:00:00Z' },
        },
      },
    } as never;
    const [group] = materialiseGroups(state, []);
    expect(group?.type).toBe('home');
    expect(group?.name).toBe('Us');
  });
});
