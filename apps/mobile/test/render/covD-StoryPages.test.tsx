// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { IntentStep } from '@/components/onboarding/IntentStep';
import { StoryPages } from '@/components/onboarding/StoryPages';
import type { StoryPage } from '@/lib/onboardingStory';

import { fakeClock } from './covD-F5-util';
import { mount } from './covD-mount';

const motion = vi.hoisted(() => ({ reduce: false, name: 'Asha Rao' as string | null }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => motion.reduce }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'USD' }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: motion.name ? { display_name: motion.name } : null }),
  useViewerId: () => 'u1',
}));

const ALL: StoryPage[] = ['add', 'ask', 'fewest', 'link', 'private', 'spaces'];

describe('StoryPages', () => {
  for (const reduce of [false, true]) {
    it(`walks every page forward and back (reduce=${reduce})`, async () => {
      const tick = fakeClock();
      motion.reduce = reduce;
      motion.name = reduce ? null : 'Asha Rao';
      const onBack = vi.fn();
      const onDone = vi.fn();
      const m = await mount(
        <StoryPages
          pages={ALL}
          workLead={reduce}
          showWork={reduce}
          onBack={onBack}
          onDone={onDone}
        />,
      );
      const seen = new Set<string>();
      for (let i = 0; i < ALL.length; i++) {
        seen.add(m.text());
        tick();
        await m.press(/^Continue$/);
      }
      expect(seen.size).toBe(ALL.length);
      expect(onDone).toHaveBeenCalledTimes(1);
      const back = m.byLabel(/^Back$/i)!;
      for (let i = 0; i < ALL.length; i++) {
        tick();
        await m.press(back.getAttribute('aria-label')!);
      }
      expect(onBack).toHaveBeenCalled();
      await m.unmount();
      vi.useRealTimers();
    });
  }

  it('starts at a clamped index and skip finishes', async () => {
    const onDone = vi.fn();
    const m = await mount(
      <StoryPages
        pages={['link', 'spaces']}
        workLead={false}
        showWork={false}
        initialIndex={9}
        onBack={vi.fn()}
        onDone={onDone}
      />,
    );
    expect(m.byLabel(/2/)).not.toBeNull();
    await m.press(/Skip/i);
    expect(onDone).toHaveBeenCalled();
    await m.unmount();
  });
});

describe('IntentStep', () => {
  it('toggles intents, continues, demo and back', async () => {
    const onToggle = vi.fn();
    const onContinue = vi.fn();
    const onDemo = vi.fn();
    const onBack = vi.fn();
    for (const picked of [[], ['trip']] as const) {
      const m = await mount(
        <IntentStep
          picked={picked as never}
          onToggle={onToggle}
          onContinue={onContinue}
          onDemo={onDemo}
          onBack={onBack}
        />,
      );
      const boxes = Array.from(m.el.querySelectorAll('[role="checkbox"]')) as HTMLElement[];
      expect(boxes.length).toBeGreaterThan(3);
      boxes[0]!.click();
      const btns = Array.from(m.el.querySelectorAll('[role="button"]')) as HTMLElement[];
      for (const b of btns) b.click();
      await m.unmount();
    }
    expect(onToggle).toHaveBeenCalledWith('trip');
    expect(onBack).toHaveBeenCalled();
    expect(onDemo).toHaveBeenCalled();
  });
});
