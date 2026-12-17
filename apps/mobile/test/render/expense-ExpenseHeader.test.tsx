import { describe, expect, it } from 'vitest';
import { ExpenseHeader } from '@/components/expense/ExpenseHeader';
import { html } from './render';

describe('ExpenseHeader', () => {
  it('renders the title, subtitle, and close affordance', () => {
    const out = html(<ExpenseHeader title="Add expense" subtitle="Weekend trip" />);
    expect(out).toContain('Add expense');
    expect(out).toContain('Weekend trip');
    expect(out).toContain('Close');
  });

  it('uses the back affordance for a pushed form', () => {
    expect(html(<ExpenseHeader title="Edit expense" leading="back" />)).toContain('Back');
  });
});
