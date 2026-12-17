import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './support/fakeReact';

import { useAdPlan } from '../src/lib/useAdPlan';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());
vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));

const state = vi.hoisted(() => ({
  profile: 'profile-1' as string | null,
  paid: false,
  variant: 'treatment' as string | null,
  enabled: true,
  network: { isConnected: true, isInternetReachable: true },
  firstValue: true,
  snapshot: {
    startedAt: 0,
    foregroundMs: 120_000,
    sessionsToday: 1,
    sessionCap: 10,
    impressionsSession: 0,
    impressionsToday: 0,
    impressionsVisit: 0,
    lastRewardedAt: 0,
    lastFailureAt: 0,
    removeAdsTappedAt: 0,
  },
  canRequestAds: vi.fn(async () => true),
  planAds: vi.fn(
    (input: { eligibility: { isPaid: boolean; online: boolean; variant: string | null } }) =>
      input.eligibility.isPaid || !input.eligibility.online || !input.eligibility.variant
        ? {
            slots: [],
            footerBanner: false,
            inlineBanner: false,
            requestDelayMs: 0,
            budgetLeft: 0,
            sessionCap: 5,
            reason: 'ineligible',
          }
        : {
            slots: [2],
            footerBanner: false,
            inlineBanner: true,
            requestDelayMs: 2500,
            budgetLeft: 3,
            sessionCap: 5,
            reason: 'ok',
          },
  ),
}));
vi.mock('expo-router', async () => {
  const fake = await import('./support/fakeReact');
  return { useFocusEffect: (fn: () => unknown) => fake.useEffect(fn as () => void, []) };
});
vi.mock('expo-network', () => ({ useNetworkState: () => state.network }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => state.profile }));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPaid: state.paid }) }));
vi.mock('@/lib/flags', () => ({ useFlagVariant: () => state.variant }));
vi.mock('@/lib/promptQueue', () => ({ usePromptFirstValue: () => state.firstValue }));
vi.mock('@/lib/adGateQuery', () => ({ adGateQuery: () => ({ queryKey: ['gate'] }) }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: state.enabled
      ? {
          enabled: true,
          bannerEligible: true,
          passiveToday: 0,
          createdAt: '2020-01-01',
          settings: { placements: null },
        }
      : null,
  }),
}));
vi.mock('@/lib/adBudget', () => ({
  adBudget: {
    snapshot: () => state.snapshot,
    setIdleSeconds: vi.fn(),
    hydrate: async () => undefined,
  },
}));
vi.mock('@/lib/adEvents', () => ({ adClocks: () => ({ lastRewardedAt: 0 }) }));
vi.mock('@/lib/adsSdk', () => ({ loadAdsSdk: vi.fn(async () => ({})) }));
vi.mock('@/lib/firstRun', () => ({ setOverlayBusy: vi.fn() }));
vi.mock('@/lib/rewardedAd', () => ({
  gatherConsentSafe: vi.fn(async () => ({ canRequestAds: true })),
}));
vi.mock('@/lib/voiceEnginePure', () => ({
  isOnline: (network: { isInternetReachable?: boolean }) => network.isInternetReachable === true,
}));
vi.mock('@/lib/nativeAdsPure', () => ({ nativeDailyCap: () => 4 }));
vi.mock('@waves/core', () => ({
  mergePlacements: () => ({
    session_idle_reset_seconds: 1800,
    surfaces: { home_groups: { gap_min: 4 } },
  }),
}));
vi.mock('@/lib/adPlanPure', () => ({
  planAds: (...args: unknown[]) => (state.planAds as (...a: unknown[]) => unknown)(...args),
  adDetail: (v: unknown) => JSON.stringify(v),
  tenureBucket: () => 'old',
}));

describe('useAdPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.profile = 'profile-1';
    state.paid = false;
    state.variant = 'treatment';
    state.enabled = true;
    state.network = { isConnected: true, isInternetReachable: true };
    state.firstValue = true;
    state.canRequestAds.mockResolvedValue(true);
    state.planAds.mockImplementation((input) =>
      input.eligibility.isPaid || !input.eligibility.online || !input.eligibility.variant
        ? {
            slots: [],
            footerBanner: false,
            inlineBanner: false,
            requestDelayMs: 0,
            budgetLeft: 0,
            sessionCap: 5,
            reason: 'ineligible',
          }
        : {
            slots: [2],
            footerBanner: false,
            inlineBanner: true,
            requestDelayMs: 2500,
            budgetLeft: 3,
            sessionCap: 5,
            reason: 'ok',
          },
    );
  });

  it('returns an empty plan without a profile and activates after eligibility hydrates', async () => {
    state.profile = null;
    const empty = renderHook(() => useAdPlan('home_groups', { rowCount: 8 }));
    expect(empty.result.current.plan).toMatchObject({ reason: 'ineligible', slots: [] });
    expect(empty.result.current.canRequest()).toBe(false);
    empty.unmount();

    state.profile = 'profile-1';
    const active = renderHook(() => useAdPlan('home_groups', { rowCount: 8, listKey: 'inbox' }));
    for (let i = 0; i < 8; i++) await Promise.resolve();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(active.result.current.plan).toMatchObject({ reason: 'ok', slots: [2] });
    expect(active.result.current.minGap).toBe(4);
    expect(active.result.current.nativeCap).toBe(4);
    expect(active.result.current.canRequest()).toBe(true);
    active.result.current.markShown();
    expect(active.result.current.detail(0)).toContain('"s":"home_groups"');
    active.unmount();
  });

  it('fails closed for paid, disabled variant, and disconnected states', () => {
    state.paid = true;
    const paid = renderHook(() => useAdPlan('home_groups'));
    expect(paid.result.current.plan.slots).toEqual([]);
    paid.unmount();
    state.paid = false;
    state.variant = null;
    const noVariant = renderHook(() => useAdPlan('home_groups'));
    expect(noVariant.result.current.canRequest()).toBe(false);
    noVariant.unmount();
    state.variant = 'treatment';
    state.network = { isConnected: false, isInternetReachable: false };
    const offline = renderHook(() => useAdPlan('home_groups'));
    expect(offline.result.current.plan.slots).toEqual([]);
    offline.unmount();
  });
});
