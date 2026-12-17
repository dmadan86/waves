import { describe, expect, it } from 'vitest';
import { Pick } from '@/components/wealth/parts';
import { text } from './render';

describe('wealth Pick', () => {
  it('renders plain selectable options when no tile icons are supplied', () => {
    const out = text(
      <Pick
        options={[
          { value: 'monthly', label: 'Monthly' },
          { value: 'yearly', label: 'Yearly' },
        ]}
        value="monthly"
        onPick={() => {}}
      />,
    );
    expect(out).toContain('Monthly');
    expect(out).toContain('Yearly');
  });
});
