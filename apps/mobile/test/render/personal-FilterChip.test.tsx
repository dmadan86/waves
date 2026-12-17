import { describe, expect, it } from 'vitest';
import { FilterChip } from '@/components/personal/FilterChip';
import { html } from './render';

describe('FilterChip', () => {
  it('shows the active filter and its clear affordance accessibly', () => {
    const out = html(
      <FilterChip label="Last 30 days" clearLabel="Clear filter" onClear={() => {}} />,
    );
    expect(out).toContain('Last 30 days');
    expect(out).toContain('aria-label="Last 30 days, Clear filter"');
  });
});
