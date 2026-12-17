import { describe, it, expect } from 'vitest';
import { expenseTitle } from '@/data/expenseTitle';
describe('expense title fallback', () => {
  const t = { categories: { food: 'Food' }, expense: { untitled: 'Expense' } };
  it('prefers trimmed descriptions, then custom or built-in category labels', () => {
    expect(expenseTitle('  Lunch ', 'food', t)).toBe('Lunch');
    expect(expenseTitle(' ', 'food', t)).toBe('Food');
    expect(expenseTitle('', 'custom', t, { label: 'Books' })).toBe('Books');
    expect(expenseTitle(null, null, t)).toBe('Expense');
  });
});
