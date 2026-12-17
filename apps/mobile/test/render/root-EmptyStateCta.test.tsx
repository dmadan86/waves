import { describe, expect, it, vi } from 'vitest';

import { EmptyStateCta } from '@/components/EmptyStateCta';
import { text } from './render';

describe('EmptyStateCta', () => {
  it('presents the primary action and optional secondary route', () => {
    const out = text(
      <EmptyStateCta
        title="No bills yet"
        body="Add one to begin"
        action="Add a bill"
        onAdd={vi.fn()}
        secondary={{ label: 'Import bills', onPress: vi.fn() }}
      />,
    );
    for (const label of ['No bills yet', 'Add one to begin', 'Add a bill', 'Import bills'])
      expect(out).toContain(label);
  });
});
