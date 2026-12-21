import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReviewHeroBackground } from '@/components/ReviewHeroBackground';
import {
  FeedSkeleton,
  GroupSkeleton,
  HomeSkeleton,
  InboxSkeleton,
  InsightsSkeleton,
  ListScreenSkeleton,
  PeopleSkeleton,
  SkeletonCover,
  SkeletonList,
} from '@/components/Skeletons';
import { Donut, MonthBars, Sparkline } from '@/components/SpendingCharts';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

let reduced = false;
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => reduced }));

describe('ReviewHeroBackground', () => {
  beforeEach(() => H.reset());

  it('renders nothing without a size and the scene photo with one', () => {
    expect(html(<ReviewHeroBackground moment="night" width={0} height={200} />)).toBe('');
    for (const m of ['morning', 'midday', 'sunset', 'night'] as const)
      expect(html(<ReviewHeroBackground moment={m} width={400} height={180} />)).not.toBe('');
  });

  it('cross-fades to a new moment, or snaps when motion is reduced', async () => {
    // First useState(moment) keeps 'morning' so the prop 'night' differs from what is shown.
    let first = true;
    H.stateRules.push((init) => {
      if (init === 'night' && first) {
        first = false;
        return 'morning';
      }
      return H.NONE;
    });
    first = false;
    const single = html(<ReviewHeroBackground moment="night" width={400} height={180} />).length;
    first = true;
    const out = html(<ReviewHeroBackground moment="night" width={400} height={180} />);
    expect(out.length).toBeGreaterThan(single);
    await H.runEffects();
    H.reset();
    reduced = true;
    first = true;
    H.stateRules.push((init) => {
      if (init === 'night' && first) {
        first = false;
        return 'morning';
      }
      return H.NONE;
    });
    expect(html(<ReviewHeroBackground moment="night" width={400} height={180} />)).not.toBe('');
    await H.runEffects();
    reduced = false;
  });
});

describe('Skeletons', () => {
  beforeEach(() => H.reset());

  it('labels every loading region as progress', () => {
    for (const el of [
      <HomeSkeleton key="h" />,
      <GroupSkeleton key="g" />,
      <ListScreenSkeleton key="l" rows={2} trailing={false} />,
      <PeopleSkeleton key="p" />,
      <FeedSkeleton key="f" rows={2} />,
      <InboxSkeleton key="i" />,
      <InsightsSkeleton key="in" />,
    ])
      expect(html(el)).toContain('progressbar');
    expect(html(<SkeletonList rows={1} trailing={false} />)).not.toBe('');
  });

  it('covers while loading and lets go after the fade', async () => {
    vi.useFakeTimers();
    expect(html(<SkeletonCover covering />)).toContain('progressbar');
    H.reset();
    // Not covering: shown until the timer marks it gone.
    expect(html(<SkeletonCover covering={false} />)).toBe('');
    H.stateRules.push((init) => (init === true ? false : H.NONE));
    expect(html(<SkeletonCover covering={false} />)).toContain('progressbar');
    for (const fx of H.effects) {
      const clean = fx();
      vi.runAllTimers();
      if (typeof clean === 'function') clean();
    }
    H.reset();
    html(<SkeletonCover covering />);
    for (const fx of H.effects) fx();
    vi.useRealTimers();
  });
});

describe('SpendingCharts', () => {
  beforeEach(() => H.reset());

  it('draws a sparkline once it knows its width', async () => {
    expect(html(<Sparkline values={[1, 2]} />)).not.toBe('');
    H.stateRules.push((init) => (init === 0 ? 300 : H.NONE));
    const out = html(<Sparkline values={[3, 8, 2, 9]} height={80} />);
    expect(out).not.toBe('');
    await H.fire(undefined, { keys: /^onLayout$/ });
    html(<Sparkline values={[5]} />);
  });

  it('labels big slices, draws a full ring as a circle and skips the rest slice', () => {
    const out = text(
      <Donut
        centre="₹1,200"
        caption="this month"
        slices={[
          { item: { key: 'food', color: '#f00' }, value: 6, start: 0, end: 3, percent: 50 },
          { item: { key: 'tiny', color: '#0f0' }, value: 1, start: 3, end: 3.2, percent: 3 },
          { item: { key: 'rest', color: null }, value: 5, start: 3.2, end: 6.28, percent: 47 },
        ]}
      />,
    );
    expect(out).toContain('50%');
    expect(out).not.toContain('47%');
    expect(out).toContain('₹1,200');
    expect(
      html(
        <Donut
          centre="1"
          caption="c"
          size={100}
          slices={[
            { item: { key: 'all', color: '#f00' }, value: 1, start: 0, end: 7, percent: 100 },
          ]}
        />,
      ),
    ).toContain('100%');
  });

  it('selects a month bar when tapped', async () => {
    const onSelect = vi.fn();
    const out = html(
      <MonthBars
        symbol="₹"
        selected="sep"
        onSelect={onSelect}
        data={[
          { key: 'aug', label: 'Aug', value: 0, description: 'Aug: 0' },
          { key: 'sep', label: 'Sep', value: 112009, description: 'Sep: ₹112,009' },
        ]}
      />,
    );
    expect(out).toContain('Sep: ₹112,009');
    await H.fire('Sep');
    expect(onSelect).toHaveBeenCalledWith('sep');
    html(<MonthBars symbol="$" selected="x" onSelect={onSelect} data={[]} />);
  });
});
