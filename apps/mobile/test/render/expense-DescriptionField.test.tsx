import { describe, expect, it } from 'vitest';
import { DescriptionField } from '@/components/expense/DescriptionField';
import { html } from './render';

describe('DescriptionField', () => {
  it('renders the current value and accessible name in the regular field', () => {
    const out = html(
      <DescriptionField
        value="Lunch"
        onChange={() => {}}
        placeholder="What was it for?"
        accessibilityLabel="Description"
      />,
    );
    expect(out).toContain('value="Lunch"');
    expect(out).toContain('aria-label="Description"');
  });

  it('supports the multiline card variant', () => {
    const out = html(
      <DescriptionField
        value=""
        onChange={() => {}}
        placeholder="Add a note"
        accessibilityLabel="Note"
        multiline
        card
      />,
    );
    expect(out).toContain('placeholder="Add a note"');
    expect(out).toContain('aria-label="Note"');
  });
});
