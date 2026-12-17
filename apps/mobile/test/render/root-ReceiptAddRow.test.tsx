import { describe, expect, it, vi } from 'vitest';

import { ReceiptAddRow } from '@/components/ReceiptAddRow';
import { html } from './render';

describe('ReceiptAddRow', () => {
  it('shows the caller supplied title and subtitle', () => {
    const out = html(
      <ReceiptAddRow
        title="Add a receipt"
        subtitle="Private to you"
        accessibilityLabel="Add receipt"
        onPress={vi.fn()}
      />,
    );
    expect(out).toContain('Add a receipt');
    expect(out).toContain('Private to you');
  });
});
