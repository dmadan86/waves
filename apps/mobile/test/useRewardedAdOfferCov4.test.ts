import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './support/fakeReact';

import { useRewardedAdOffer } from '../src/lib/useRewardedAdOffer';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());

const state = vi.hoisted(() => ({
  viewer: 'p1' as string | null,
  paid: false,
  focused: true,
  eligible: { eligible: true, usedToday: 0, costs: { voice: 6, scan: 6 }, perAd: 12 },
  credits: { canWatch: true, credits: 12, perAd: 12, costs: { voice: 6, scan: 6 } },
  readCredits: vi.fn(),
  readStatus: vi.fn(),
  listeners: new Map<string, () => void>(),
  invalidate: vi.fn(),
  watchAd: vi.fn(),
}));
vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  View: 'View',
}));
vi.mock('expo-router', () => ({
  useNavigation: () => ({
    isFocused: () => state.focused,
    addListener: (name: string, cb: () => void) => {
      state.listeners.set(name, cb);
      return () => state.listeners.delete(name);
    },
  }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({
    data: queryKey[0] === 'credits' ? state.credits : state.eligible,
    refetch: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
}));
vi.mock('@/components/home/HomeCreditsSheet', () => ({ HomeCreditsSheet: 'HomeCreditsSheet' }));
vi.mock('@/components/RewardedAdSheet', () => ({ RewardedAdSheet: 'RewardedAdSheet' }));
vi.mock('@/i18n', () => ({
  fill: (s: string) => s,
  useStrings: () => ({
    t: {
      rewardedAds: {
        creditedVoice: 'voice credited',
        creditedScan: 'scan credited',
        pending: 'pending',
        closedEarly: 'closed',
        noFill: 'no fill',
        offline: 'offline',
        consent: 'consent',
        unavailable: 'unavailable',
        error: 'error',
      },
    },
  }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => state.viewer }));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPaid: state.paid }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock('@/lib/adsSdk', () => ({
  readAdsStatus: (...a: unknown[]) => state.readStatus(...a),
  defaultRewardedAdDeps: () => ({}),
}));
vi.mock('@/lib/adCredits', () => ({
  queryCredits: vi.fn(),
  readCredits: (...a: unknown[]) => state.readCredits(...a),
}));
vi.mock('@/lib/watchCreditAd', () => ({ watchCreditAd: (...a: unknown[]) => state.watchAd(...a) }));
vi.mock('@/lib/adEvents', () => ({ logAdEvent: vi.fn() }));
vi.mock('@/lib/rewardedAd', () => ({ runRewardedAd: vi.fn() }));
vi.mock('@/lib/rewardedAdsPure', () => ({ rewardAmount: () => 2 }));

describe('useRewardedAdOffer eligibility and offer state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
    vi.clearAllMocks();
    state.viewer = 'p1';
    state.paid = false;
    state.focused = true;
    state.credits = { canWatch: true, credits: 12, perAd: 12, costs: { voice: 6, scan: 6 } };
    state.eligible = { eligible: true, usedToday: 0, costs: { voice: 6, scan: 6 }, perAd: 12 };
    state.readCredits.mockResolvedValue(state.credits);
    state.readStatus.mockResolvedValue(state.eligible);
    state.watchAd.mockResolvedValue('credited');
  });
  afterEach(() => vi.useRealTimers());

  it('reports wallet-backed eligibility and amount, then opens once after a valid read', async () => {
    const hook = renderHook(() => useRewardedAdOffer());
    expect(hook.result.current.canOffer('voice')).toBe(true);
    expect(hook.result.current.amount('voice')).toBe(2);
    await hook.result.current.offer('voice');
    expect(hook.result.current.canOffer('voice')).toBe(false);
    expect(hook.result.current.creditsKnown).toBe(true);
    expect((hook.result.current.sheet as { props: { visible: boolean } }).props.visible).toBe(true);
    const sheet = hook.result.current.sheet as {
      props: { onWatch: () => void; state: { step: string; message?: string } };
    };
    sheet.props.onWatch();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(state.watchAd).toHaveBeenCalledWith('p1', 'voice', 'quota_rewarded');
    expect((hook.result.current.sheet as typeof sheet).props.state).toMatchObject({
      step: 'result',
      done: true,
    });
    hook.unmount();
  });

  it('does not show for paid or blurred accounts, while explicit offers bypass the decline quiet period', async () => {
    state.paid = true;
    const paid = renderHook(() => useRewardedAdOffer());
    expect(paid.result.current.canOffer('voice')).toBe(false);
    paid.unmount();
    state.paid = false;
    state.focused = false;
    const blurred = renderHook(() => useRewardedAdOffer());
    expect(blurred.result.current.canOffer('voice', { userInitiated: true })).toBe(false);
    state.focused = true;
    state.listeners.get('focus')?.();
    expect(blurred.result.current.canOffer('voice', { userInitiated: true })).toBe(true);
    blurred.unmount();
  });
});
