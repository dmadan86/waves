import { describe, expect, it, vi } from 'vitest';

import { ModalNotice } from '@/components/ModalNotice';
import { html } from './render';

describe('ModalNotice', () => {
  it('renders an actionable message and omits the notice when cleared', () => {
    expect(html(<ModalNotice message="Upload failed" onDismiss={vi.fn()} />)).toContain(
      'Upload failed',
    );
    expect(html(<ModalNotice message={null} onDismiss={vi.fn()} />)).toBe('');
  });
});
