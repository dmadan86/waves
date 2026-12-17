import { describe, expect, it } from 'vitest';

import { AdSlot } from '@/components/AdSlot';
import { html } from './render';

describe('AdSlot', () => {
  it('does not draw a banner without an eligible profile or plan slot', () => {
    const handle = {
      profileId: null,
      surface: 'settings',
      plan: { requestDelayMs: 0, inlineBanner: false, footerBanner: false, slots: [] },
      focusedAt: { current: 0 },
    } as never;
    expect(html(<AdSlot handle={handle} format="inline_banner" slot={0} />)).toBe('');
  });
});
