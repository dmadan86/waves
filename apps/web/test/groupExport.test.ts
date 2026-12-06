import { describe, expect, it } from 'vitest';
import { buildGroupExportRows } from '../src/lib/groupExport';

describe('buildGroupExportRows', () => {
  it('respects section toggles and formats bigint minor units without precision loss', () => {
    const rows = buildGroupExportRows({
      include: { expenses: true, balances: false, settlements: false },
      expenses: [
        { date: '2026-12-07', description: 'Large', currency: 'INR', amount: 9007199254740993n },
      ],
      balances: [],
      settlements: [],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.amount).toBe('90,071,992,547,409.93');
  });
});
