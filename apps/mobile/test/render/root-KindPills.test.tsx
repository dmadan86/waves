import { describe, expect, it, vi } from 'vitest';

import { KindPills } from '@/components/KindPills';
import { text } from './render';

describe('KindPills', () => {
  it('shows both transaction choices and keeps the selected expense label visible', () => {
    const out = text(
      <KindPills value="expense" expenseLabel="Expense" incomeLabel="Income" onChange={vi.fn()} />,
    );
    expect(out).toContain('Expense');
    expect(out).toContain('Income');
  });
});
