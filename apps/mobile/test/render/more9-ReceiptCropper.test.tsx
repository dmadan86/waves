import { describe, expect, it } from 'vitest';
import './setup-extra-more9';
import { ReceiptCropper } from '@/components/ReceiptCropper';
import { html, text } from './render';

describe('ReceiptCropper states', () => {
  it('renders the receipt preview actions and a visible error', () => {
    const out = text(
      <ReceiptCropper
        uri="file:///receipt.jpg"
        saving={false}
        error="Could not crop receipt"
        onDismissError={() => {}}
        onCancel={() => {}}
        onSave={() => {}}
      />,
    );
    expect(out).toContain('Could not crop receipt');
    expect(out.replace('Could not crop receipt', '').toLowerCase()).toContain('adjust');
    const saving = html(
      <ReceiptCropper uri="file:///receipt.jpg" saving onCancel={() => {}} onSave={() => {}} />,
    );
    expect(saving).toContain('progressbar');
  });
});
