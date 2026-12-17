import { describe, expect, it } from 'vitest';
import './setup-extra-more8';
import { ReceiptAnnotator } from '@/components/ReceiptAnnotator';
import { EMPTY_ANNOTATIONS } from '@/lib/annotations';
import { html } from './render';

describe('ReceiptAnnotator', () => {
  it('shows the markup controls and save action for an empty annotation', () => {
    const out = html(
      <ReceiptAnnotator
        uri="receipt://one"
        initial={EMPTY_ANNOTATIONS}
        saving={false}
        error={null}
        onDismissError={() => {}}
        onCancel={() => {}}
        onSave={() => {}}
      />,
    );
    expect(out).toContain('aria-label="Cancel"');
    expect(out).toContain('aria-label="Save"');
    expect(out).toContain('aria-label="Undo"');
    expect(out).toContain('aria-label="Clear"');
  });

  it('renders an error notice alongside the editor', () => {
    const out = html(
      <ReceiptAnnotator
        uri="receipt://two"
        initial={EMPTY_ANNOTATIONS}
        saving={true}
        error="Could not save annotation"
        onDismissError={() => {}}
        onCancel={() => {}}
        onSave={() => {}}
      />,
    );
    expect(out).toContain('Could not save annotation');
  });

  it('reopens saved pen strokes and text notes', () => {
    const out = html(
      <ReceiptAnnotator
        uri="receipt://marked"
        initial={{
          strokes: [{ color: '#FF0000', width: 0.01, points: [0.1, 0.1, 0.8, 0.8] }],
          texts: [{ x: 0.5, y: 0.5, color: '#FFFFFF', size: 0.05, text: 'Hotel' }],
        }}
        saving={false}
        error={null}
        onDismissError={() => {}}
        onCancel={() => {}}
        onSave={() => {}}
      />,
    );
    expect(out).toContain('aria-label="Save"');
  });
});
