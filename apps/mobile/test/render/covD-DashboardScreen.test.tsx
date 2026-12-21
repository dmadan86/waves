// @vitest-environment happy-dom
import { createElement as ce, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DashboardScreen } from '@/components/dashboard/DashboardScreen';

import { mount } from './covD-mount';

vi.mock('@/components/hero/ScenicScreen', () => ({
  ScenicScreen: (p: {
    children: ReactNode;
    header: (ink: string, solid: boolean) => ReactNode;
    card: (r: unknown) => ReactNode;
    background: (g: object) => ReactNode;
    list?: (parts: object) => ReactNode;
  }) =>
    ce(
      'div',
      null,
      p.background({}),
      p.header('#000', false),
      p.card({ current: null }),
      p.list?.({ top: null }),
      p.children,
    ),
}));
vi.mock('@/components/home/HomeHeroBackground', () => ({
  HomeHeroBackground: () => ce('i', null, 'bg'),
}));
vi.mock('@/lib/useHomeHero', () => ({ useHomeHero: () => ({}) }));
vi.mock('@/lib/pullRefresh', () => ({
  usePullRefresh: () => ({ refreshing: false, onRefresh: () => {} }),
}));

describe('DashboardScreen', () => {
  it('draws header, card, list, body and overlays; hidden keeps only overlays', async () => {
    const list = vi.fn(() => ce('span', null, 'list'));
    const m = await mount(
      <DashboardScreen
        header={() => 'HEAD'}
        card={() => 'CARD'}
        overlays={ce('span', null, 'OVER')}
        extraBottom={8}
        list={list}
      >
        BODY
      </DashboardScreen>,
    );
    expect(m.text()).toContain('HEAD');
    expect(m.text()).toContain('CARD');
    expect(m.text()).toContain('BODY');
    expect(m.text()).toContain('OVER');
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ refreshControl: expect.anything() }),
    );
    await m.rerender(
      <DashboardScreen hidden header={() => 'HEAD'} card={() => 'CARD'} overlays="OVER" />,
    );
    expect(m.text()).not.toContain('HEAD');
    expect(m.text()).toContain('OVER');
    await m.unmount();
  });
});
