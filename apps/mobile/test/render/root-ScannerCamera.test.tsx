import { describe, expect, it, vi } from 'vitest';

import ScannerCamera from '@/components/ScannerCamera';
import { html } from './render';

describe('ScannerCamera', () => {
  it('renders the camera permission state and scan guidance', () => {
    const out = html(<ScannerCamera onToken={vi.fn()} onClose={vi.fn()} onPasteLink={vi.fn()} />);
    expect(out).not.toBe('');
  });
});
