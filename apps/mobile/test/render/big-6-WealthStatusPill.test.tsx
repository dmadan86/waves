import { describe, expect, it } from 'vitest';
import { StatusPill } from '@/components/wealth/parts';
import { text } from './render';

describe('wealth status pill', () => {
  it('renders each supplied status label', () => {
    expect(text(<StatusPill label="Tenant paid" tone="positive" />)).toContain('Tenant paid');
    expect(text(<StatusPill label="Overdue" tone="warning" />)).toContain('Overdue');
  });
});
