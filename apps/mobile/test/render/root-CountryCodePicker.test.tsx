import { describe, expect, it, vi } from 'vitest';

import { CountryCodePicker } from '@/components/CountryCodePicker';
import { html } from './render';

describe('CountryCodePicker', () => {
  it('shows the selected country flag and dialing prefix', () => {
    const out = html(<CountryCodePicker code="IN" onChange={vi.fn()} />);
    expect(out).toContain('+91');
    expect(out).toContain('🇮🇳');
  });
});
