import { describe, expect, it } from 'vitest';

import { ActionButton } from '@/components/home/ActionButton';

import { html } from './render';

describe('ActionButton', () => {
  it('shows its label and badge in the accessible name', () => {
    const out = html(<ActionButton label="Add" icon="add" onPress={() => {}} badge={3} primary />);
    expect(out).toContain('Add (3)');
  });
  it('icon-only variant keeps the label as aria-label', () => {
    const out = html(
      <ActionButton label="More" icon="ellipsis-horizontal" onPress={() => {}} iconOnly />,
    );
    expect(out).toContain('aria-label="More"');
  });
});
