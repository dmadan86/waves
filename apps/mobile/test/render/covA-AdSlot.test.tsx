// @vitest-environment happy-dom
import { act, createElement, useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdSlot } from '@/components/AdSlot';
import { cleanup, flush, mount, press } from './covA-dom';

const h = vi.hoisted(() => ({
  consent: vi.fn(async () => ({ canRequestAds: true })),
  log: vi.fn(),
  reserve: vi.fn(),
  release: vi.fn(),
  confirm: vi.fn(),
  noteFailure: vi.fn(),
  noteRemoveAds: vi.fn(),
  push: vi.fn(),
  createAd: vi.fn(),
  banner: {} as Record<string, (...a: unknown[]) => void>,
  listeners: {} as Record<string, (arg?: unknown) => void>,
  todayCount: vi.fn(() => 0),
}));

vi.mock('react-native', async (load) => {
  const actual = await load<typeof import('react-native')>();
  // A view that reports a layout once mounted (happy-dom has no layout).
  const View = (p: { onLayout?: (e: unknown) => void; children?: ReactNode }) => {
    const { onLayout } = p;
    useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { width: 320, height: 50, x: 0, y: 0 } } });
    }, [onLayout]);
    return createElement(actual.View, p as never);
  };
  return { ...actual, View };
});
vi.mock('expo-router', async () => {
  const React = await import('react');
  return {
    useFocusEffect: (cb: () => void | (() => void)) => React.useEffect(cb, [cb]),
  };
});
vi.mock('@/lib/navigation', () => ({ router: { push: h.push } }));
vi.mock('@/lib/adBudget', () => ({
  adBudget: {
    reserve: (...a: unknown[]) => {
      h.reserve(...a);
      return { release: h.release, confirm: h.confirm };
    },
    noteFailure: h.noteFailure,
    noteRemoveAds: h.noteRemoveAds,
    todayCount: h.todayCount,
    pendingCount: () => 0,
  },
}));
vi.mock('@/lib/adEvents', () => ({
  lastFailureText: () => 'E',
  logAdEvent: h.log,
  noteAdFailure: () => undefined,
}));
vi.mock('@/lib/adsSdk', () => ({
  loadAdsSdk: async () => ({
    MobileAds: () => ({
      setRequestConfiguration: async () => undefined,
      initialize: async () => undefined,
    }),
  }),
}));
vi.mock('@/lib/rewardedAd', () => ({ gatherConsentSafe: h.consent }));
vi.mock('react-native-google-mobile-ads', async () => {
  const rn = await import('react-native');
  return {
    NativeAdEventType: { IMPRESSION: 'imp', CLICKED: 'click', PAID: 'paid' },
    NativeAd: { createForAdRequest: h.createAd },
    NativeAdView: ({ children }: { children?: ReactNode }) => <rn.View>{children}</rn.View>,
    NativeAsset: ({ children }: { children?: ReactNode }) => <>{children}</>,
    NativeAssetType: { ICON: 'i', HEADLINE: 'h', BODY: 'b', CALL_TO_ACTION: 'c' },
    BannerAd: (p: Record<string, (...a: unknown[]) => void>) => {
      Object.assign(h.banner, p);
      return <rn.Text>banner-ad</rn.Text>;
    },
    BannerAdSize: { INLINE_ADAPTIVE_BANNER: 'IAB' },
  };
});

function handleFor(over: Record<string, unknown> = {}) {
  return {
    profileId: 'p1',
    surface: 'home_groups',
    plan: { requestDelayMs: 0, inlineBanner: true, footerBanner: false, slots: [1] },
    focusedAt: { current: 0 },
    canRequest: () => true,
    detail: (slot: number) => `slot=${slot}`,
    markShown: vi.fn(),
    nativeCap: null,
    ...over,
  } as never;
}

function nativeAd(over: Record<string, unknown> = {}) {
  return {
    headline: 'Buy shoes',
    body: 'Great shoes',
    callToAction: 'Shop',
    icon: { url: 'https://x/i.png' },
    mediaContent: null,
    addAdEventListener: (ev: string, cb: (arg?: unknown) => void) => {
      h.listeners[ev] = cb;
      return { remove: () => undefined };
    },
    destroy: vi.fn(),
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  (Platform as { OS: string }).OS = 'android';
  h.consent.mockResolvedValue({ canRequestAds: true });
});
afterEach(async () => {
  await cleanup();
  (Platform as { OS: string }).OS = 'web';
});

describe('AdSlot banner', () => {
  it('loads a banner, logs its life cycle and links to remove ads', async () => {
    const handle = handleFor();
    const m = await mount(<AdSlot handle={handle} format="inline_banner" slot={0} />);
    await flush(5);
    expect(h.reserve).toHaveBeenCalledWith('p1');
    expect(m.text()).toContain('banner-ad');
    await act(async () => h.banner.onAdLoaded!());
    expect(m.text()).toContain('Ad');
    await act(async () => h.banner.onAdImpression!());
    expect(h.confirm).toHaveBeenCalled();
    await act(async () => h.banner.onAdImpression!());
    expect(h.reserve).toHaveBeenCalledTimes(2);
    expect(h.log).toHaveBeenCalledWith('p1', 'home_banner', 'shown', 'slot=0');
    await act(async () => h.banner.onAdClicked!());
    expect(h.log).toHaveBeenCalledWith('p1', 'home_banner', 'clicked', 'slot=0');
    await act(async () =>
      h.banner.onPaid!({ value: 0.01, currency: 'USD', precision: 1, valueMicros: null }),
    );
    expect(h.log).toHaveBeenCalledWith('p1', 'home_banner', 'paid', expect.any(String));
    await press('Remove ads');
    expect(h.noteRemoveAds).toHaveBeenCalledWith('p1');
    expect(h.push).toHaveBeenCalledWith('/settings/upgrade');
    await act(async () => h.banner.onAdFailedToLoad!(new Error('no fill')));
    expect(h.noteFailure).toHaveBeenCalledWith('home_groups');
    expect(m.text()).not.toContain('banner-ad');
  });

  it.each(['voice_idle', 'settings', 'activity'])('names the %s placement', async (surface) => {
    await mount(<AdSlot handle={handleFor({ surface })} format="inline_banner" slot={0} />);
    await flush(5);
    await act(async () => h.banner.onAdClicked!());
    const placement = h.log.mock.calls.at(-1)?.[1];
    expect(placement).toMatch(/_banner$/);
  });

  it('asks nothing without consent', async () => {
    h.consent.mockResolvedValue({ canRequestAds: false });
    const m = await mount(<AdSlot handle={handleFor()} format="inline_banner" slot={0} />);
    await flush(5);
    expect(h.reserve).not.toHaveBeenCalled();
    expect(m.text()).not.toContain('banner-ad');
  });

  it('logs a failure when the SDK throws', async () => {
    h.consent.mockRejectedValue(new Error('boom'));
    await mount(<AdSlot handle={handleFor()} format="inline_banner" slot={0} />);
    await flush(5);
    expect(h.log).toHaveBeenCalledWith('p1', 'home_banner', 'failed', expect.any(String));
  });
});

describe('AdSlot native', () => {
  it('renders a native row and logs impression, click and paid', async () => {
    const ad = nativeAd();
    h.createAd.mockResolvedValue(ad);
    const handle = handleFor({ surface: 'activity' });
    const m = await mount(
      <AdSlot handle={handle} format="native" slot={2} rowGap={8} precedingGap={2} />,
    );
    await flush(5);
    expect(m.text()).toContain('Buy shoes');
    expect(m.text()).toContain('Great shoes');
    expect(m.text()).toContain('Shop');
    h.listeners.imp!();
    h.listeners.imp!();
    expect(h.confirm).toHaveBeenCalledTimes(1);
    h.listeners.click!();
    h.listeners.paid!({ value: 1, currency: 'USD', precision: 0 });
    expect(h.log).toHaveBeenCalledWith('p1', 'native_list', 'shown', 'slot=2');
    expect(h.log).toHaveBeenCalledWith('p1', 'native_list', 'clicked', 'slot=2');
    await m.unmount();
    expect(ad.destroy).toHaveBeenCalled();
  });

  it('caches an unshown ad and reuses it for the next slot', async () => {
    const ad = nativeAd({ icon: null, images: [], callToAction: undefined });
    h.createAd.mockResolvedValue(ad);
    const handle = handleFor({ surface: 'cache_test' });
    const m = await mount(<AdSlot handle={handle} format="native" slot={1} />);
    await flush(5);
    expect(m.text()).toContain('Buy shoes');
    await m.unmount();
    expect(h.release).toHaveBeenCalled();
    h.createAd.mockClear();
    const m2 = await mount(<AdSlot handle={handle} format="native" slot={1} />);
    await flush(5);
    expect(h.createAd).not.toHaveBeenCalled();
    expect(m2.text()).toContain('Buy shoes');
  });

  it('drops a video ad and respects the native cap', async () => {
    const ad = nativeAd({ mediaContent: { hasVideoContent: true } });
    h.createAd.mockResolvedValue(ad);
    const m = await mount(
      <AdSlot handle={handleFor({ surface: 'video' })} format="native" slot={1} />,
    );
    await flush(5);
    expect(ad.destroy).toHaveBeenCalled();
    expect(m.text()).not.toContain('Buy shoes');
    h.todayCount.mockReturnValue(5);
    h.reserve.mockClear();
    await mount(
      <AdSlot handle={handleFor({ surface: 'cap', nativeCap: 3 })} format="native" slot={1} />,
    );
    await flush(5);
    expect(h.reserve).not.toHaveBeenCalled();
    h.todayCount.mockReturnValue(0);
  });

  it('logs a failed native request', async () => {
    h.createAd.mockRejectedValue(new Error('no fill'));
    await mount(<AdSlot handle={handleFor({ surface: 'fail' })} format="native" slot={1} />);
    await flush(5);
    expect(h.noteFailure).toHaveBeenCalledWith('fail');
    expect(h.release).toHaveBeenCalled();
  });

  it('stays empty when the plan says no', async () => {
    const m = await mount(
      <AdSlot
        handle={handleFor({ canRequest: () => false, surface: 'no' })}
        format="native"
        slot={1}
      />,
    );
    await flush(5);
    expect(h.createAd).not.toHaveBeenCalled();
    expect(m.el.textContent).toBe('');
  });
});
