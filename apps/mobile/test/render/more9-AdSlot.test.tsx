import { describe, expect, it } from 'vitest';
import { AdSlot } from '@/components/AdSlot';
import { html } from './render';

describe('AdSlot gating branches', () => {
  const handle = {
    profileId: null,
    surface: 'settings',
    plan: { requestDelayMs: 0, inlineBanner: false, footerBanner: false, slots: [] },
    focusedAt: { current: 0 },
  } as never;
  it('keeps ineligible banner, native and explicitly hidden slots empty', () => {
    expect(html(<AdSlot handle={handle} format="inline_banner" slot={0} />)).toBe('');
    expect(html(<AdSlot handle={handle} format="native" slot={1} />)).toBe('');
    expect(html(<AdSlot handle={handle} format="inline_banner" slot={1} visible={false} />)).toBe(
      '',
    );
  });
});
