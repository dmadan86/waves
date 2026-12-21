// @vitest-environment happy-dom
import { forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { IntroCards, Onboarding } from '@/components/Onboarding';
import { mount } from './covB-dom';

const env = vi.hoisted(() => ({
  goTo: vi.fn(),
  slide: null as ((i: number) => void) | null,
  progress: null as ((i: number) => void) | null,
}));

vi.mock('@/components/TourPager', () => ({
  TourPager: forwardRef(function Pager(
    p: {
      children: ReactNode;
      onSlideChange: (i: number) => void;
      onProgress: (i: number) => void;
    },
    ref,
  ) {
    env.slide = p.onSlideChange;
    env.progress = p.onProgress;
    useImperativeHandle(ref, () => ({ goTo: env.goTo }));
    return <div>{p.children}</div>;
  }),
}));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => vi.clearAllMocks());

describe('Onboarding', () => {
  it('shows every card, pages with Next, and finishes from the last card or Skip', async () => {
    const done = vi.fn();
    const m = await mount(<Onboarding onDone={done} />);
    for (const card of en.onboarding) expect(m.text()).toContain(card.title);
    await m.press(en.next);
    expect(env.goTo).toHaveBeenCalledWith(1);
    await act(async () => {
      env.progress?.(1.5);
      env.slide?.(2);
    });
    expect(m.byLabel(en.getStarted)).not.toBeNull();
    await m.press(en.getStarted);
    expect(done).toHaveBeenCalledTimes(1);
    await m.press(en.skip);
    expect(done).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('a single card uses its own ink and falls back to the first copy', async () => {
    const done = vi.fn();
    const slide = {
      key: 'one',
      bg: ['#fff', '#eee'] as const,
      ink: '#111',
      inkMuted: '#333',
      glow: '#ddd',
      art: 1,
    };
    const m = await mount(
      <IntroCards
        slides={[slide, { ...slide, key: 'two' }]}
        copy={[{ title: 'Only card', body: 'Body text' }]}
        skipLabel="Later"
        onDone={done}
      />,
    );
    expect(m.text().match(/Only card/g)?.length).toBe(2);
    await m.unmount();
    const one = await mount(
      <IntroCards
        slides={[slide]}
        copy={[{ title: 'Solo', body: 'B' }]}
        skipLabel="Later"
        onDone={done}
      />,
    );
    await one.press(en.getStarted);
    expect(done).toHaveBeenCalled();
    await one.unmount();
  });
});
