import { describe, expect, it, vi } from 'vitest';

import { LocationField } from '@/components/LocationField';
import { text } from './render';

describe('LocationField', () => {
  it('is absent when location support is unavailable on the platform', () => {
    const out = text(<LocationField value={null} onChange={vi.fn()} />);
    expect(out).toBe('');
  });
});
