import { describe, expect, it } from 'vitest';
import { ExpenseBanner } from '@/components/expense/ExpenseBanner';
import { html } from './render';

describe('ExpenseBanner', () => {
  it('shows the expense context and a labelled way back', () => {
    const out = html(<ExpenseBanner title="Add expense" subtitle="Goa weekend" />);
    expect(out).toContain('Add expense');
    expect(out).toContain('Goa weekend');
    expect(out).toContain('Back');
  });
});
