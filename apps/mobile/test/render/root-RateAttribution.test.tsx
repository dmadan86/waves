import { describe, expect, it } from 'vitest';

import { RateAttribution } from '@/components/RateAttribution';
import { html } from './render';

describe('RateAttribution', () => {
  it('does not show a source credit for missing or manual rates', () => {
    expect(html(<RateAttribution fx={null} />)).toBe('');
    expect(html(<RateAttribution fx={{ source: 'manual' } as never} />)).toBe('');
  });
});
