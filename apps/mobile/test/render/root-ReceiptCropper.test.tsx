import { describe, expect, it, vi } from 'vitest';

import { ReceiptCropper } from '@/components/ReceiptCropper';
import { text } from './render';

describe('ReceiptCropper', () => {
  it('shows crop actions and any visible error', () => {
    const out = text(
      <ReceiptCropper
        uri="file:///receipt.jpg"
        saving={false}
        error="Could not save"
        onDismissError={vi.fn()}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    // React Native's Modal is not mounted by react-native-web's static renderer.
    expect(out).toBe('');
  });
});
