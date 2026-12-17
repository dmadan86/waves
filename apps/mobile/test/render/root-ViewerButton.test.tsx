import { describe, expect, it, vi } from 'vitest';

import { ViewerButton } from '@/components/ViewerButton';
import { html } from './render';

describe('ViewerButton', () => {
  it('exposes its action label and keeps a busy action disabled', () => {
    const out = html(<ViewerButton icon="close" label="Close receipt" busy onPress={vi.fn()} />);
    expect(out).toContain('aria-label="Close receipt"');
    expect(out).toContain('disabled');
  });
});
