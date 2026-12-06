import { describe, expect, it } from 'vitest';

import type { ExpenseRow } from '../src/data/types';
import { typedDuplicate } from '../src/lib/typedDuplicate';

const row = (id: string, description: string, amount: string, deleted = false): ExpenseRow =>
  ({
    id,
    group_id: 'g',
    deleted_at: deleted ? '2026-12-01' : null,
    created_at: '2026-12-01',
    currentVersion: { description, expense_date: '2026-12-01', currency: 'INR', amount },
  }) as unknown as ExpenseRow;

const typed = { date: '2026-12-01', currency: 'INR', amount: 120000n };

describe('typedDuplicate', () => {
  it('finds the same name, day and amount', () => {
    const rows = [row('a', ' dinner ', '120000')];
    expect(typedDuplicate({ rows, description: 'Dinner', ...typed })?.id).toBe('a');
  });

  it('ignores deleted rows, other amounts and nameless adds', () => {
    const rows = [row('a', 'Dinner', '120000', true), row('b', 'Dinner', '99900')];
    expect(typedDuplicate({ rows, description: 'Dinner', ...typed })).toBeNull();
    expect(
      typedDuplicate({ rows: [row('c', '', '120000')], description: '', ...typed }),
    ).toBeNull();
  });

  it('never matches the expense being saved, by id', () => {
    const rows = [row('a', 'Dinner', '120000')];
    expect(typedDuplicate({ rows, description: 'Dinner', ...typed, excludeId: 'a' })).toBeNull();
  });

  it('does not call 10.00 and 10.01 the same bill', () => {
    const rows = [row('a', 'Tea', '1001')];
    expect(typedDuplicate({ rows, description: 'Tea', ...typed, amount: 1000n })).toBeNull();
  });
});
